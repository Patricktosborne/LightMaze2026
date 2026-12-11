import * as THREE from 'three';

/**
 * Turns the live front-facing camera feed into a calibrated Half-Float HDRI
 * and extracts true room color temperature, brightness, and light direction:
 *  - Preserves warm/cool room color temperature accurately without washing to white
 *  - Balanced HDR exposure so wood never blows out while lamps/windows glint cleanly
 */
export class RoomLightSensor {
  constructor(videoEl) {
    this.video = videoEl;
    this.stream = null;
    this.active = false;

    // Equirectangular HDRI resolution (128x64)
    this.envW = 128;
    this.envH = 64;
    this.camCanvas = document.createElement('canvas');
    this.camCanvas.width = this.envW;
    this.camCanvas.height = this.envH / 2;
    this.camCtx = this.camCanvas.getContext('2d', { willReadFrequently: true });

    const pixelCount = this.envW * this.envH;
    this.hdrFloat = new Float32Array(pixelCount * 4);
    this.hdrHalf = new Uint16Array(pixelCount * 4);

    for (let i = 0; i < pixelCount; i++) {
      const idx = i * 4;
      this.hdrFloat[idx] = 0.16;
      this.hdrFloat[idx + 1] = 0.13;
      this.hdrFloat[idx + 2] = 0.10;
      this.hdrFloat[idx + 3] = 1.0;
    }

    this.envTexture = new THREE.DataTexture(
      this.hdrHalf,
      this.envW,
      this.envH,
      THREE.RGBAFormat,
      THREE.HalfFloatType
    );
    this.envTexture.mapping = THREE.EquirectangularReflectionMapping;
    this.envTexture.colorSpace = THREE.LinearSRGBColorSpace;
    this.envTexture.magFilter = THREE.LinearFilter;
    this.envTexture.minFilter = THREE.LinearFilter;
    this.envTexture.generateMipmaps = false;

    // Live blurred brushed-aluminum mirror reflection canvases (100% iOS Safari compatible)
    this.blurCanvas = document.createElement('canvas');
    this.blurCanvas.width = 24;
    this.blurCanvas.height = 36;
    this.blurCtx = this.blurCanvas.getContext('2d');
    this.blurCtx.imageSmoothingEnabled = true;

    this.mirrorCanvas = document.createElement('canvas');
    this.mirrorCanvas.width = 192;
    this.mirrorCanvas.height = 256;
    this.mirrorCtx = this.mirrorCanvas.getContext('2d');
    this.mirrorCtx.imageSmoothingEnabled = true;
    this.mirrorCtx.imageSmoothingQuality = 'high';
    this.mirrorCtx.fillStyle = '#aeb8c2';
    this.mirrorCtx.fillRect(0, 0, 192, 256);

    this.mirrorTexture = new THREE.CanvasTexture(this.mirrorCanvas);
    this.mirrorTexture.colorSpace = THREE.SRGBColorSpace;
    this.mirrorTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.mirrorTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.mirrorTexture.anisotropy = 8;

    this.grainOverlay = null;
    this.lastMirrorTime = 0;

    // Physically matched lighting outputs
    this.ambientColor = new THREE.Color(0xffe8cc);
    this.keyColor = new THREE.Color(0xfff0dd);
    this.brightness = 0.45;
    this.peakLuminance = 0.65;
    this.dirX = -0.3;
    this.dirY = -0.4;

    this.lastUpdateTime = 0;
  }

  async start() {
    if (this.active) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return false;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 160 },
          height: { ideal: 120 },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });
      this.video.srcObject = this.stream;
      this.video.setAttribute('playsinline', '');
      this.video.setAttribute('webkit-playsinline', '');
      this.video.muted = true;
      await this.video.play();
      this.active = true;
      return true;
    } catch (err) {
      console.warn('Front camera unavailable or denied:', err);
      this.active = false;
      return false;
    }
  }

  stop() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.video.srcObject = null;
    this.active = false;
  }

  /**
   * Computes a color-temperature-preserving RGB tint from raw RGB averages.
   * Boosts warm/cool chromaticity so tungsten vs. daylight rooms read unmistakably.
   */
  extractColorTemp(r, g, b, satBoost = 1.75) {
    const maxC = Math.max(r, g, b, 0.03);
    const nr = r / maxC;
    const ng = g / maxC;
    const nb = b / maxC;
    const mean = (nr + ng + nb) / 3;

    // Emphasize warm (R > B) vs cool (B > R) color temperature shift
    const tr = THREE.MathUtils.clamp(mean + (nr - mean) * satBoost, 0.22, 1.0);
    const tg = THREE.MathUtils.clamp(mean + (ng - mean) * satBoost, 0.22, 1.0);
    const tb = THREE.MathUtils.clamp(mean + (nb - mean) * satBoost, 0.22, 1.0);

    // Re-normalize peak channel to 1.0 so color carries pure hue/temp while intensity controls brightness
    const peak = Math.max(tr, tg, tb, 0.01);
    return new THREE.Color(tr / peak, tg / peak, tb / peak);
  }

  setGrainOverlay(grainCanvas) {
    this.grainOverlay = grainCanvas;
  }

  /**
   * Updates the live blurred brushed-aluminum mirror texture (~20 FPS).
   * Uses a tiny downscale + high-quality upscale with slight horizontal stretch
   * to emulate anisotropic brushed aluminum reflections smoothly on iPhone.
   */
  updateMirror(nowMs) {
    if (!this.active || this.video.readyState < 2 || this.video.videoWidth === 0) return false;
    if (nowMs - this.lastMirrorTime < 48) return false;
    this.lastMirrorTime = nowMs;

    const bw = this.blurCanvas.width;
    const bh = this.blurCanvas.height;
    const mw = this.mirrorCanvas.width;
    const mh = this.mirrorCanvas.height;

    // 1. Downscale mirrored camera frame into tiny blur buffer (overscanned 18% for tilt-glide room)
    this.blurCtx.save();
    this.blurCtx.translate(bw, 0);
    this.blurCtx.scale(-1, 1);
    this.blurCtx.drawImage(this.video, -bw * 0.09, -bh * 0.09, bw * 1.18, bh * 1.18);
    this.blurCtx.restore();

    // 2. Upscale smoothly onto mirrorCanvas with subtle temporal blending for liquid-smooth blur
    const ctx = this.mirrorCtx;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.55;
    ctx.drawImage(this.blurCanvas, 0, 0, mw, mh);

    // Subtle horizontal anisotropic brushed smear (shifts +-3px horizontally)
    ctx.globalAlpha = 0.22;
    ctx.drawImage(this.blurCanvas, -4, 0, mw + 8, mh);

    // Cool metallic aluminum tint so reflections feel unmistakably like satin metal
    ctx.globalAlpha = 0.26;
    ctx.fillStyle = '#c4ccd4';
    ctx.fillRect(0, 0, mw, mh);

    // Brushed aluminum micro-grain streaks overlaid directly into the reflection
    if (this.grainOverlay) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.58;
      ctx.drawImage(this.grainOverlay, 0, 0, mw, mh);
    }
    ctx.restore();

    this.mirrorTexture.needsUpdate = true;
    return true;
  }

  update(nowMs) {
    if (!this.active) return false;

    if (this.video.paused && this.stream) {
      this.video.play().catch(() => {});
    }
    if (this.video.readyState < 2 || this.video.videoWidth === 0) return false;

    this.updateMirror(nowMs);

    if (nowMs - this.lastUpdateTime < 100) return false;
    this.lastUpdateTime = nowMs;

    const w = this.envW;
    const halfH = this.envH / 2;

    this.camCtx.save();
    this.camCtx.translate(w, 0);
    this.camCtx.scale(-1, 1);
    this.camCtx.drawImage(this.video, 0, 0, w, halfH);
    this.camCtx.restore();

    const data = this.camCtx.getImageData(0, 0, w, halfH).data;

    let sumR = 0, sumG = 0, sumB = 0;
    let sumLum = 0;
    let peakLum = 0;
    let keyWeightSum = 0;
    let keyR = 0, keyG = 0, keyB = 0;
    let weightedX = 0, weightedY = 0;

    const smooth = 0.34;
    const toHalf = THREE.DataUtils.toHalfFloat;
    const oneHalf = toHalf(1.0);

    // 1. Upper Hemisphere: calibrated Linear HDR from live camera feed
    for (let y = 0; y < halfH; y++) {
      const ny = (y / (halfH - 1)) * 2 - 1;
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const sr = data[p] / 255;
        const sg = data[p + 1] / 255;
        const sb = data[p + 2] / 255;

        // Slightly boost saturation in the HDRI so room color temp shows richly in wood & chrome reflections
        const sLum = 0.299 * sr + 0.587 * sg + 0.114 * sb;
        const satR = THREE.MathUtils.clamp(sLum + (sr - sLum) * 1.35, 0, 1);
        const satG = THREE.MathUtils.clamp(sLum + (sg - sLum) * 1.35, 0, 1);
        const satB = THREE.MathUtils.clamp(sLum + (sb - sLum) * 1.35, 0, 1);

        // sRGB -> Linear (gamma ~2.2)
        const lr = Math.pow(satR, 2.2);
        const lg = Math.pow(satG, 2.2);
        const lb = Math.pow(satB, 2.2);
        const lum = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;

        sumR += sr;
        sumG += sg;
        sumB += sb;
        sumLum += sLum;
        if (sLum > peakLum) peakLum = sLum;

        // Controlled HDR curve: darker/midtones stay natural (0.65x), only true bright lights expand (>1.0)
        let hdrGain = 0.65;
        if (sLum > 0.70) {
          const excess = (sLum - 0.70) / 0.30;
          hdrGain += excess * excess * 3.2;
        }

        const hr = lr * hdrGain;
        const hg = lg * hdrGain;
        const hb = lb * hdrGain;

        const fr = this.hdrFloat[p] + (hr - this.hdrFloat[p]) * smooth;
        const fg = this.hdrFloat[p + 1] + (hg - this.hdrFloat[p + 1]) * smooth;
        const fb = this.hdrFloat[p + 2] + (hb - this.hdrFloat[p + 2]) * smooth;

        this.hdrFloat[p] = fr;
        this.hdrFloat[p + 1] = fg;
        this.hdrFloat[p + 2] = fb;
        this.hdrFloat[p + 3] = 1.0;

        this.hdrHalf[p] = toHalf(fr);
        this.hdrHalf[p + 1] = toHalf(fg);
        this.hdrHalf[p + 2] = toHalf(fb);
        this.hdrHalf[p + 3] = oneHalf;

        const kw = lum * lum * lum + 0.0002;
        const nx = (x / (w - 1)) * 2 - 1;
        weightedX += nx * kw;
        weightedY += ny * kw;
        keyR += sr * kw;
        keyG += sg * kw;
        keyB += sb * kw;
        keyWeightSum += kw;
      }
    }

    const total = w * halfH;
    const avgR = sumR / total;
    const avgG = sumG / total;
    const avgB = sumB / total;
    const avgLum = sumLum / total;

    // 2. Lower Hemisphere: subtle warm wooden-board bounce tinted by room color
    const bounceR = avgR * avgR * 0.28;
    const bounceG = avgG * avgG * 0.17;
    const bounceB = avgB * avgB * 0.09;

    for (let y = halfH; y < this.envH; y++) {
      const t = (y - halfH) / (halfH - 1);
      const falloff = 1.0 - t * 0.7;
      const hrHalf = toHalf(bounceR * falloff);
      const hgHalf = toHalf(bounceG * falloff);
      const hbHalf = toHalf(bounceB * falloff);

      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        this.hdrHalf[p] = hrHalf;
        this.hdrHalf[p + 1] = hgHalf;
        this.hdrHalf[p + 2] = hbHalf;
        this.hdrHalf[p + 3] = oneHalf;
      }
    }

    this.envTexture.needsUpdate = true;

    // 3. Extract vivid, accurate room color temperature (warm vs. cool)
    const targetAmb = this.extractColorTemp(avgR, avgG, avgB, 1.85);
    this.ambientColor.lerp(targetAmb, 0.25);

    const kR = keyR / keyWeightSum;
    const kG = keyG / keyWeightSum;
    const kB = keyB / keyWeightSum;
    const targetKey = this.extractColorTemp(kR, kG, kB, 1.65);
    this.keyColor.lerp(targetKey, 0.25);

    this.brightness += (THREE.MathUtils.clamp(avgLum, 0.06, 0.95) - this.brightness) * 0.25;
    this.peakLuminance += (THREE.MathUtils.clamp(peakLum, 0.12, 1.0) - this.peakLuminance) * 0.25;

    const targetDirX = THREE.MathUtils.clamp((weightedX / keyWeightSum) * 1.85, -1.0, 1.0);
    const targetDirY = THREE.MathUtils.clamp((weightedY / keyWeightSum) * 1.85, -1.0, 1.0);
    this.dirX += (targetDirX - this.dirX) * 0.22;
    this.dirY += (targetDirY - this.dirY) * 0.22;

    return true;
  }
}
