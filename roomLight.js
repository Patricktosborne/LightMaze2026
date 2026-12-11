import * as THREE from 'three';

/**
 * Turns the live front-facing camera feed into a true Half-Float HDRI
 * (Equirectangular Reflection Map) and extracts physically matched light metrics:
 *  - Dominant light source color & 2D direction (from the brightest pixels)
 *  - Ambient room color & overall brightness
 *  - Live Half-Float HDRI DataTexture with inverse tone-mapping for bright lamps/windows
 */
export class RoomLightSensor {
  constructor(videoEl) {
    this.video = videoEl;
    this.stream = null;
    this.active = false;

    // Equirectangular HDRI resolution (128x64 = 8,192 pixels -> ~0.3ms per update on iPhone)
    this.envW = 128;
    this.envH = 64;
    this.camCanvas = document.createElement('canvas');
    this.camCanvas.width = this.envW;
    this.camCanvas.height = this.envH / 2; // Upper hemisphere (128x32)
    this.camCtx = this.camCanvas.getContext('2d', { willReadFrequently: true });

    // Smoothed linear HDR float buffer + Half-Float GPU DataTexture
    const pixelCount = this.envW * this.envH;
    this.hdrFloat = new Float32Array(pixelCount * 4);
    this.hdrHalf = new Uint16Array(pixelCount * 4);

    // Initialize with a neutral warm studio fallback so first frame is clean
    for (let i = 0; i < pixelCount; i++) {
      const idx = i * 4;
      this.hdrFloat[idx] = 0.25;
      this.hdrFloat[idx + 1] = 0.21;
      this.hdrFloat[idx + 2] = 0.17;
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

    // Physically matched lighting outputs
    this.ambientColor = new THREE.Color(0xfff4e6);
    this.keyColor = new THREE.Color(0xfff6ea);
    this.brightness = 0.65;
    this.peakLuminance = 0.85;
    this.dirX = -0.3; // -1 (left) to +1 (right)
    this.dirY = -0.4; // -1 (top) to +1 (bottom)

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
   * Captures a live camera frame, builds the Half-Float HDRI, and updates
   * room lighting metrics. Returns true whenever the HDRI texture changed.
   */
  update(nowMs) {
    if (!this.active) return false;

    // Keep iOS Safari video alive if WebKit ever auto-pauses it
    if (this.video.paused && this.stream) {
      this.video.play().catch(() => {});
    }
    if (this.video.readyState < 2 || this.video.videoWidth === 0) return false;

    // Update live HDRI & lighting metrics ~10 times per second
    if (nowMs - this.lastUpdateTime < 100) return false;
    this.lastUpdateTime = nowMs;

    const w = this.envW;
    const halfH = this.envH / 2;

    // Mirror horizontally so left/right in the room matches left/right on screen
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

    const smooth = 0.36; // Temporal smoothing for flicker-free live HDRI
    const toHalf = THREE.DataUtils.toHalfFloat;
    const oneHalf = toHalf(1.0);

    // 1. Upper Hemisphere: live camera feed expanded to true Linear HDR
    for (let y = 0; y < halfH; y++) {
      const ny = (y / (halfH - 1)) * 2 - 1; // -1 (top) .. +1 (horizon)
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const sr = data[p] / 255;
        const sg = data[p + 1] / 255;
        const sb = data[p + 2] / 255;

        // Approximate sRGB -> Linear
        const lr = sr * sr;
        const lg = sg * sg;
        const lb = sb * sb;
        const lum = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
        const sLum = 0.299 * sr + 0.587 * sg + 0.114 * sb;

        sumR += sr;
        sumG += sg;
        sumB += sb;
        sumLum += sLum;
        if (sLum > peakLum) peakLum = sLum;

        // Inverse tone-mapping: expand bright lamps/windows into true HDR (>1.0)
        let hdrGain = 1.15;
        if (sLum > 0.62) {
          const excess = (sLum - 0.62) / 0.38;
          hdrGain += excess * excess * 6.5;
        }

        const hr = lr * hdrGain;
        const hg = lg * hdrGain;
        const hb = lb * hdrGain;

        // Smooth into persistent float buffer & pack to Half-Float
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

        // Track brightest light source color & direction for shadow-casting keyLight
        const kw = lum * lum * lum + 0.0002;
        const nx = (x / (w - 1)) * 2 - 1; // already mirrored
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

    // 2. Lower Hemisphere: physically matched wooden board bounce lit by live room color
    const bounceR = avgR * avgR * 0.55;
    const bounceG = avgG * avgG * 0.34;
    const bounceB = avgB * avgB * 0.17;

    for (let y = halfH; y < this.envH; y++) {
      const t = (y - halfH) / (halfH - 1); // 0 at horizon -> 1 at nadir
      const falloff = 1.0 - t * 0.65;
      const br = bounceR * falloff;
      const bg = bounceG * falloff;
      const bb = bounceB * falloff;
      const hrHalf = toHalf(br);
      const hgHalf = toHalf(bg);
      const hbHalf = toHalf(bb);

      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        this.hdrHalf[p] = hrHalf;
        this.hdrHalf[p + 1] = hgHalf;
        this.hdrHalf[p + 2] = hbHalf;
        this.hdrHalf[p + 3] = oneHalf;
      }
    }

    this.envTexture.needsUpdate = true;

    // 3. Extract accurate room ambient color & dominant light source color
    const ambMax = Math.max(avgR, avgG, avgB, 0.04);
    const targetAmb = new THREE.Color(
      THREE.MathUtils.clamp(avgR / ambMax, 0.25, 1.0),
      THREE.MathUtils.clamp(avgG / ambMax, 0.25, 1.0),
      THREE.MathUtils.clamp(avgB / ambMax, 0.25, 1.0)
    );
    this.ambientColor.lerp(targetAmb, 0.25);

    const kR = keyR / keyWeightSum;
    const kG = keyG / keyWeightSum;
    const kB = keyB / keyWeightSum;
    const keyMax = Math.max(kR, kG, kB, 0.04);
    const targetKey = new THREE.Color(
      THREE.MathUtils.clamp(kR / keyMax, 0.3, 1.0),
      THREE.MathUtils.clamp(kG / keyMax, 0.3, 1.0),
      THREE.MathUtils.clamp(kB / keyMax, 0.3, 1.0)
    );
    this.keyColor.lerp(targetKey, 0.25);

    this.brightness += (THREE.MathUtils.clamp(avgLum, 0.08, 1.0) - this.brightness) * 0.25;
    this.peakLuminance += (THREE.MathUtils.clamp(peakLum, 0.15, 1.0) - this.peakLuminance) * 0.25;

    const targetDirX = THREE.MathUtils.clamp((weightedX / keyWeightSum) * 1.85, -1.0, 1.0);
    const targetDirY = THREE.MathUtils.clamp((weightedY / keyWeightSum) * 1.85, -1.0, 1.0);
    this.dirX += (targetDirX - this.dirX) * 0.22;
    this.dirY += (targetDirY - this.dirY) * 0.22;

    return true;
  }
}
