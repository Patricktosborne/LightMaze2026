import * as THREE from 'three';

function hash2D(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x, y, octaves = 4) {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

/**
 * Generates procedural PBR wood maps (albedo, bump, roughness).
 */
export function createWoodTextures({
  baseColor = [212, 168, 114],
  grainColor = [166, 118, 68],
  darkRing = [125, 82, 42],
  size = 512,
  grainScaleX = 18,
  grainScaleY = 2.6,
  seed = 1.7,
} = {}) {
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = roughCanvas.width = size;
  colorCanvas.height = bumpCanvas.height = roughCanvas.height = size;

  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const ny = y / size;
    for (let x = 0; x < size; x++) {
      const nx = x / size;

      // Flowing wood grain rings warped by multi-octave noise
      const warp = fbm(nx * 3.5 + seed, ny * 2.2 + seed * 1.3, 4);
      const fine = fbm(nx * 28 + seed * 3, ny * 5 + seed, 3);
      const ringVal = Math.sin((nx * grainScaleX + warp * 4.5) * Math.PI * 2) * 0.5 + 0.5;
      const rings = Math.pow(ringVal, 1.8);

      // Subtle vertical pores / wood fibers
      const pores = valueNoise(nx * 140 + seed, ny * 18 + seed);
      const streak = Math.sin((ny * grainScaleY + warp * 1.4) * Math.PI) * 0.08;

      const mix = Math.min(1, Math.max(0, rings * 0.72 + fine * 0.28 + streak));
      const darkAccent = Math.pow(Math.max(0, 1 - ringVal), 5.0) * 0.45;
      const poreDark = pores > 0.88 ? 0.14 : 0;

      const r = Math.min(255, Math.max(0,
        baseColor[0] * (1 - mix) + grainColor[0] * mix - darkAccent * (baseColor[0] - darkRing[0]) - poreDark * 70
      ));
      const g = Math.min(255, Math.max(0,
        baseColor[1] * (1 - mix) + grainColor[1] * mix - darkAccent * (baseColor[1] - darkRing[1]) - poreDark * 55
      ));
      const b = Math.min(255, Math.max(0,
        baseColor[2] * (1 - mix) + grainColor[2] * mix - darkAccent * (baseColor[2] - darkRing[2]) - poreDark * 40
      ));

      const idx = (y * size + x) * 4;
      cImg.data[idx] = r;
      cImg.data[idx + 1] = g;
      cImg.data[idx + 2] = b;
      cImg.data[idx + 3] = 255;

      // Bump: smooth satin finish with subtle grain ridges and pores
      const bump = Math.min(255, Math.max(0, 145 + (rings - 0.5) * 42 + (fine - 0.5) * 28 - poreDark * 130));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      // Roughness: satin varnished wood (darker grain slightly rougher)
      const rough = Math.min(255, Math.max(0, 82 + mix * 38 + poreDark * 95));
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);

  map.colorSpace = THREE.SRGBColorSpace;
  for (const tex of [map, bumpMap, roughnessMap]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
  }

  return { map, bumpMap, roughnessMap };
}

/**
 * Soft radial shadow disc placed directly under the marble for grounded realism.
 */
export function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(10, 6, 3, 0.72)');
  grad.addColorStop(0.45, 'rgba(10, 6, 3, 0.34)');
  grad.addColorStop(0.78, 'rgba(10, 6, 3, 0.08)');
  grad.addColorStop(1, 'rgba(10, 6, 3, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
