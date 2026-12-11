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
 * Darker wood grain bands have LOW roughness so they reflect the live camera HDRI
 * much more sharply than the matte-satin lighter wood.
 */
export function createWoodTextures({
  baseColor = [206, 162, 112],
  grainColor = [154, 106, 58],
  darkRing = [98, 60, 28],
  size = 512,
  grainScaleX = 16,
  grainScaleY = 2.4,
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
      const rings = Math.pow(ringVal, 1.7);

      // Subtle vertical pores / wood fibers
      const pores = valueNoise(nx * 140 + seed, ny * 18 + seed);
      const streak = Math.sin((ny * grainScaleY + warp * 1.4) * Math.PI) * 0.08;

      // Darkness factor: 0 = light wood, 1 = dark grain band
      const mix = Math.min(1, Math.max(0, rings * 0.72 + fine * 0.28 + streak));
      const darkAccent = Math.pow(Math.max(0, 1 - ringVal), 3.2) * 0.65;
      const grainDarkness = Math.min(1, Math.max(0, mix * 0.55 + darkAccent * 0.85));
      const poreDark = pores > 0.88 ? 0.16 : 0;

      const r = Math.min(255, Math.max(0,
        baseColor[0] * (1 - mix) + grainColor[0] * mix - darkAccent * (baseColor[0] - darkRing[0]) - poreDark * 65
      ));
      const g = Math.min(255, Math.max(0,
        baseColor[1] * (1 - mix) + grainColor[1] * mix - darkAccent * (baseColor[1] - darkRing[1]) - poreDark * 50
      ));
      const b = Math.min(255, Math.max(0,
        baseColor[2] * (1 - mix) + grainColor[2] * mix - darkAccent * (baseColor[2] - darkRing[2]) - poreDark * 36
      ));

      const idx = (y * size + x) * 4;
      cImg.data[idx] = r;
      cImg.data[idx + 1] = g;
      cImg.data[idx + 2] = b;
      cImg.data[idx + 3] = 255;

      // Bump: subtle grain ridges and pores
      const bump = Math.min(255, Math.max(0, 145 + (rings - 0.5) * 45 + (fine - 0.5) * 30 - poreDark * 130));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      // Roughness channel: INVERTED for dark grain!
      // Light wood = matte-satin (~215 = 0.84 roughness)
      // Darker grain bands = glossy/reflective (~26 = 0.10 roughness) so they clearly reflect the live camera HDRI
      const rough = Math.min(240, Math.max(20, 218 - grainDarkness * 190 - poreDark * 40));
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
 * Soft radial shadow/AO disc placed directly under the marble.
 */
export function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(8, 4, 2, 0.82)');
  grad.addColorStop(0.38, 'rgba(8, 4, 2, 0.44)');
  grad.addColorStop(0.72, 'rgba(8, 4, 2, 0.12)');
  grad.addColorStop(1, 'rgba(8, 4, 2, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Linear falloff Ambient Occlusion gradient texture for wall-to-deck crevices.
 * U = 0 is against the wall (darkest AO), U = 1 fades smoothly to transparent.
 */
export function createWallAOTexture() {
  const w = 64;
  const h = 4;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, 'rgba(12, 6, 2, 0.62)');
  grad.addColorStop(0.3, 'rgba(12, 6, 2, 0.30)');
  grad.addColorStop(0.68, 'rgba(12, 6, 2, 0.08)');
  grad.addColorStop(1, 'rgba(12, 6, 2, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates procedural brushed aluminum PBR maps + a grain overlay canvas
 * used to turn the live blurred camera feed into a rough brushed-metal mirror.
 */
export function createBrushedAluminumTextures(size = 512) {
  const fallbackCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  const grainCanvas = document.createElement('canvas');

  fallbackCanvas.width = bumpCanvas.width = roughCanvas.width = size;
  fallbackCanvas.height = bumpCanvas.height = roughCanvas.height = size;
  grainCanvas.width = 192;
  grainCanvas.height = 256;

  const fCtx = fallbackCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const gCtx = grainCanvas.getContext('2d');

  // Fallback brushed silver base
  const grad = fCtx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#c8d0d8');
  grad.addColorStop(0.5, '#aeb8c2');
  grad.addColorStop(1, '#8d98a4');
  fCtx.fillStyle = grad;
  fCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Base satin aluminum roughness (~0.26 = 66/255)
  rCtx.fillStyle = 'rgb(68, 68, 68)';
  rCtx.fillRect(0, 0, size, size);

  // Neutral mid-gray for overlay grain canvas
  gCtx.fillStyle = 'rgb(128, 128, 128)';
  gCtx.fillRect(0, 0, grainCanvas.width, grainCanvas.height);

  // Fine horizontal machined brushed streaks
  for (let y = 0; y < size; y++) {
    const rowJitter = (hash2D(y * 0.73, 4.1) - 0.5) * 28;
    const fine = (hash2D(y * 3.1, 11.7) - 0.5) * 18;
    const delta = rowJitter + fine;

    // Fallback metallic sheen
    const fVal = Math.min(255, Math.max(0, 185 + delta));
    fCtx.fillStyle = `rgba(${fVal}, ${fVal + 3}, ${fVal + 8}, 0.22)`;
    fCtx.fillRect(0, y, size, 1);

    // Bump micro-grooves
    const bVal = Math.min(255, Math.max(0, 128 + delta * 1.6));
    bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
    bCtx.fillRect(0, y, size, 1);

    // Roughness streaks (0.16 to 0.36)
    const rVal = Math.min(105, Math.max(38, 68 - delta * 0.9));
    rCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
    rCtx.fillRect(0, y, size, 1);
  }

  // Add subtle broken micro-scratches for realistic brushed aluminum texture
  for (let i = 0; i < 900; i++) {
    const x = hash2D(i, 1.3) * size;
    const y = hash2D(i, 5.7) * size;
    const len = 35 + hash2D(i, 9.2) * 140;
    const bright = hash2D(i, 13.4) > 0.5;
    bCtx.fillStyle = bright ? 'rgba(210,210,210,0.22)' : 'rgba(55,55,55,0.22)';
    bCtx.fillRect(x, y, len, 1);
    rCtx.fillStyle = bright ? 'rgba(42,42,42,0.35)' : 'rgba(98,98,98,0.35)';
    rCtx.fillRect(x, y, len, 1);
  }

  // Build brushed grain overlay for the live mirror canvas
  for (let y = 0; y < grainCanvas.height; y++) {
    const d = (hash2D(y * 1.9, 8.3) - 0.5) * 46;
    const v = Math.min(255, Math.max(0, 128 + d));
    gCtx.fillStyle = `rgb(${v}, ${v}, ${v})`;
    gCtx.fillRect(0, y, grainCanvas.width, 1);
  }
  for (let i = 0; i < 320; i++) {
    const x = hash2D(i, 2.7) * grainCanvas.width;
    const y = hash2D(i, 6.1) * grainCanvas.height;
    const len = 24 + hash2D(i, 10.4) * 70;
    const bright = hash2D(i, 14.2) > 0.5;
    gCtx.fillStyle = bright ? 'rgba(215,222,230,0.24)' : 'rgba(62,68,75,0.24)';
    gCtx.fillRect(x, y, len, 1);
  }

  const fallbackMap = new THREE.CanvasTexture(fallbackCanvas);
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);

  fallbackMap.colorSpace = THREE.SRGBColorSpace;
  for (const tex of [fallbackMap, bumpMap, roughnessMap]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
  }

  return { fallbackMap, bumpMap, roughnessMap, grainCanvas };
}
