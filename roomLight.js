import * as THREE from 'three';

/**
 * Samples the front-facing camera to estimate:
 *  - Room color temperature (warm/cool RGB tint)
 *  - Ambient brightness
 *  - Dominant light direction (centroid of brightest pixels)
 *  - A smoothly blended live equirectangular reflection texture for the chrome marble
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
    this.brightness = 0.65;
    this.dirX = -0.35; // -1 (left) to +1 (right)
    this.dirY = -0.45; // -1 (top) to +1 (bottom)
    this.lastSampleTime = 0;
    this.lastEnvTime = 0;
    this.envDirty = false;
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
          frameRate: { ideal: 15, max: 30 },
        },
        audio: false,
      });
      this.video.srcObject = this.stream;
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
    if (!this.active || this.video.readyState < 2) return false;

    // Sample room light ~8 times per second
    if (nowMs - this.lastSampleTime >= 120) {
      this.lastSampleTime = nowMs;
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

          // Emphasize bright light sources (windows, lamps) for directionality
          const w = lum * lum * lum + 0.001;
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

      // Normalize RGB to extract warm/cool tint without crushing saturation or going black
      const maxC = Math.max(avgR, avgG, avgB, 0.05);
      const tintR = 0.55 + 0.45 * (avgR / maxC);
      const tintG = 0.55 + 0.45 * (avgG / maxC);
      const tintB = 0.55 + 0.45 * (avgB / maxC);

      const targetColor = new THREE.Color(tintR, tintG, tintB);
      this.color.lerp(targetColor, 0.22);

      const targetBright = Math.min(1.0, Math.max(0.28, avgLum * 1.45));
      this.brightness += (targetBright - this.brightness) * 0.2;

      const targetDirX = Math.max(-1, Math.min(1, (weightedX / weightSum) * 1.9));
      const targetDirY = Math.max(-1, Math.min(1, (weightedY / weightSum) * 1.9));
      this.dirX += (targetDirX - this.dirX) * 0.18;
      this.dirY += (targetDirY - this.dirY) * 0.18;
    }

    // Update blurred live room environment map ~4 times per second for chrome marble reflection
    if (nowMs - this.lastEnvTime >= 240) {
      this.lastEnvTime = nowMs;
      const ctx = this.envCtx;
      const w = this.envCanvas.width;
      const h = this.envCanvas.height;

      // Warm wooden floor bounce on the bottom half of the equirectangular sphere
      ctx.globalAlpha = 1.0;
      const grad = ctx.createLinearGradient(0, h * 0.48, 0, h);
      grad.addColorStop(0, '#5a3a22');
      grad.addColorStop(1, '#26160c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, h * 0.5, w, h * 0.5);

      // Blend mirrored front-camera room view into the upper hemisphere
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(this.video, 0, 0, w, h * 0.55);
      ctx.restore();

      this.envTexture.needsUpdate = true;
      this.envDirty = true;
      return true;
    }

    return false;
  }
}
