import * as THREE from 'three';

/**
 * Continuously samples the front-facing camera to estimate:
 *  - Vivid room color temperature (warm/cool RGB tint)
 *  - Ambient brightness
 *  - Dominant light direction (centroid of brightest pixels)
 *  - A live equirectangular reflection texture for the chrome marble
 */
export class RoomLightSensor {
  constructor(videoEl) {
    this.video = videoEl;
    this.stream = null;
    this.active = false;

    // Tiny sampling canvas for fast CPU pixel analysis
    this.sampleW = 32;
    this.sampleH = 24;
    this.sampleCanvas = document.createElement('canvas');
    this.sampleCanvas.width = this.sampleW;
    this.sampleCanvas.height = this.sampleH;
    this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true });

    // Smoothed equirectangular canvas for chrome marble environment map
    this.envCanvas = document.createElement('canvas');
    this.envCanvas.width = 128;
    this.envCanvas.height = 64;
    this.envCtx = this.envCanvas.getContext('2d');
    this.envTexture = new THREE.CanvasTexture(this.envCanvas);
    this.envTexture.mapping = THREE.EquirectangularReflectionMapping;
    this.envTexture.colorSpace = THREE.SRGBColorSpace;

    // Smoothed output state
    this.color = new THREE.Color(0xfff4e6);
    this.brightness = 0.7;
    this.dirX = -0.35; // -1 (left) to +1 (right)
    this.dirY = -0.45; // -1 (top) to +1 (bottom)
    this.lastSampleTime = 0;
    this.lastEnvTime = 0;
    this.frameCount = 0;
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

  update(nowMs) {
    if (!this.active) return false;

    // Keep iOS Safari video alive if it ever auto-pauses
    if (this.video.paused && this.stream) {
      this.video.play().catch(() => {});
    }
    if (this.video.readyState < 2 || this.video.videoWidth === 0) return false;

    // Sample room light ~10 times per second
    if (nowMs - this.lastSampleTime >= 100) {
      this.lastSampleTime = nowMs;
      this.frameCount++;
      this.sampleCtx.drawImage(this.video, 0, 0, this.sampleW, this.sampleH);
      const data = this.sampleCtx.getImageData(0, 0, this.sampleW, this.sampleH).data;

      let sumR = 0, sumG = 0, sumB = 0;
      let sumLum = 0;
      let weightSum = 0;
      let weightedX = 0;
      let weightedY = 0;
      const total = this.sampleW * this.sampleH;

      for (let y = 0; y < this.sampleH; y++) {
        const ny = (y / (this.sampleH - 1)) * 2 - 1; // -1 top .. +1 bottom
        for (let x = 0; x < this.sampleW; x++) {
          const i = (y * this.sampleW + x) * 4;
          const r = data[i] / 255;
          const g = data[i + 1] / 255;
          const b = data[i + 2] / 255;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;

          sumR += r;
          sumG += g;
          sumB += b;
          sumLum += lum;

          // Strongly weight bright light sources (windows, ceiling lamps)
          const w = lum * lum * lum * lum + 0.0005;
          // Mirror X because front camera faces the user
          const nx = -((x / (this.sampleW - 1)) * 2 - 1);
          weightedX += nx * w;
          weightedY += ny * w;
          weightSum += w;
        }
      }

      const avgR = sumR / total;
      const avgG = sumG / total;
      const avgB = sumB / total;
      const avgLum = sumLum / total;

      // Exaggerate warm/cool room color temperature so room lighting changes are clearly visible
      const maxC = Math.max(avgR, avgG, avgB, 0.04);
      const nr = avgR / maxC;
      const ng = avgG / maxC;
      const nb = avgB / maxC;
      const mean = (nr + ng + nb) / 3;
      const boost = 1.45; // amplify warm/cool difference
      const tintR = THREE.MathUtils.clamp(mean + (nr - mean) * boost, 0.35, 1.0);
      const tintG = THREE.MathUtils.clamp(mean + (ng - mean) * boost, 0.35, 1.0);
      const tintB = THREE.MathUtils.clamp(mean + (nb - mean) * boost, 0.35, 1.0);

      const targetColor = new THREE.Color(tintR, tintG, tintB);
      this.color.lerp(targetColor, 0.28);

      // Wider brightness dynamic range (dim room vs bright window)
      const targetBright = THREE.MathUtils.clamp(0.22 + avgLum * 1.65, 0.22, 1.35);
      this.brightness += (targetBright - this.brightness) * 0.24;

      const targetDirX = THREE.MathUtils.clamp((weightedX / weightSum) * 2.4, -1.2, 1.2);
      const targetDirY = THREE.MathUtils.clamp((weightedY / weightSum) * 2.4, -1.2, 1.2);
      this.dirX += (targetDirX - this.dirX) * 0.25;
      this.dirY += (targetDirY - this.dirY) * 0.25;
    }

    // Continuously update live room environment map (~6 FPS) for chrome marble reflections
    if (nowMs - this.lastEnvTime >= 160) {
      this.lastEnvTime = nowMs;
      const ctx = this.envCtx;
      const w = this.envCanvas.width;
      const h = this.envCanvas.height;

      // Warm wooden board bounce on lower hemisphere
      ctx.globalAlpha = 1.0;
      const grad = ctx.createLinearGradient(0, h * 0.46, 0, h);
      grad.addColorStop(0, '#734b2b');
      grad.addColorStop(1, '#2a180d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, h * 0.48, w, h * 0.52);

      // Blend mirrored live front-camera room view into upper hemisphere
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(this.video, 0, 0, w, h * 0.55);
      ctx.restore();

      this.envTexture.needsUpdate = true;
      return true;
    }

    return false;
  }
}
