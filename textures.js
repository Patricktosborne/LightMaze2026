import * as THREE from 'three';

function hash2D(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Generates a photorealistic, high-gloss lacquered classic Alien Pinball playfield:
 *  - map: rich space nebula, alien mothership silhouette, tractor beam rings, glyphs, lane arrows
 *  - emissiveMap: glowing under-glass neon circuits, chevrons & tractor-beam rings
 *  - roughnessMap: glossy clearcoat lacquer with subtle realistic steel-ball micro-wear
 */
export function createAlienPlayfieldTextures() {
  const W = 1024;
  const H = 1792;

  const colorCanvas = document.createElement('canvas');
  const emissiveCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  colorCanvas.width = emissiveCanvas.width = roughCanvas.width = W;
  colorCanvas.height = emissiveCanvas.height = roughCanvas.height = H;

  const c = colorCanvas.getContext('2d');
  const e = emissiveCanvas.getContext('2d');
  const r = roughCanvas.getContext('2d');

  // 1. Deep metallic cosmic playfield lacquer base
  const bg = c.createRadialGradient(W * 0.5, H * 0.44, 40, W * 0.5, H * 0.48, H * 0.65);
  bg.addColorStop(0, '#102830');
  bg.addColorStop(0.35, '#0a1824');
  bg.addColorStop(0.72, '#070e18');
  bg.addColorStop(1, '#04070d');
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);

  e.fillStyle = '#000000';
  e.fillRect(0, 0, W, H);

  // Glossy clearcoat roughness base (~0.15 = 38/255)
  r.fillStyle = 'rgb(38, 38, 38)';
  r.fillRect(0, 0, W, H);

  // 2. Nebula clouds (bioluminescent green, plasma cyan, magenta)
  const nebulae = [
    { x: W * 0.25, y: H * 0.28, rad: 340, col: 'rgba(24, 255, 130, 0.13)' },
    { x: W * 0.78, y: H * 0.30, rad: 320, col: 'rgba(0, 210, 255, 0.14)' },
    { x: W * 0.50, y: H * 0.48, rad: 360, col: 'rgba(255, 42, 140, 0.10)' },
    { x: W * 0.50, y: H * 0.72, rad: 300, col: 'rgba(30, 255, 145, 0.11)' },
  ];
  for (const n of nebulae) {
    const ng = c.createRadialGradient(n.x, n.y, 10, n.x, n.y, n.rad);
    ng.addColorStop(0, n.col);
    ng.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = ng;
    c.fillRect(0, 0, W, H);
  }

  // 3. Crisp starfield dots
  for (let i = 0; i < 420; i++) {
    const sx = hash2D(i, 1.1) * W;
    const sy = hash2D(i, 2.3) * H;
    const sr = 0.7 + hash2D(i, 3.7) * 2.1;
    const alpha = 0.22 + hash2D(i, 5.1) * 0.65;
    c.fillStyle = i % 7 === 0 ? `rgba(110, 255, 185, ${alpha})` : `rgba(215, 240, 255, ${alpha})`;
    c.beginPath();
    c.arc(sx, sy, sr, 0, Math.PI * 2);
    c.fill();
  }

  // 4. Subtle geometric alien circuit lines across the playfield
  c.strokeStyle = 'rgba(57, 255, 136, 0.16)';
  c.lineWidth = 3;
  e.strokeStyle = 'rgba(20, 140, 75, 0.35)';
  e.lineWidth = 2.5;
  for (const side of [-1, 1]) {
    for (const ctx of [c, e]) {
      ctx.beginPath();
      ctx.moveTo(W * 0.5 + side * 410, H * 0.16);
      ctx.lineTo(W * 0.5 + side * 320, H * 0.24);
      ctx.lineTo(W * 0.5 + side * 320, H * 0.54);
      ctx.lineTo(W * 0.5 + side * 220, H * 0.64);
      ctx.lineTo(W * 0.5 + side * 220, H * 0.78);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(W * 0.5 + side * 360, H * 0.34);
      ctx.lineTo(W * 0.5 + side * 255, H * 0.42);
      ctx.lineTo(W * 0.5 + side * 255, H * 0.50);
      ctx.stroke();
    }
  }

  // 5. Center Alien Mothership Emblem & Concentric Tractor-Beam Rings
  const cx = W * 0.5;
  const cy = H * 0.60;

  // Concentric tractor beam rings
  const rings = [
    { rad: 215, col: '#18ff88', w: 4, em: 0.45 },
    { rad: 168, col: '#00e5ff', w: 3, em: 0.55 },
    { rad: 122, col: '#ff2e93', w: 3, em: 0.5 },
    { rad: 78, col: '#5dff8a', w: 5, em: 0.85 },
  ];
  for (const ring of rings) {
    c.strokeStyle = ring.col;
    c.lineWidth = ring.w;
    c.globalAlpha = 0.55;
    c.beginPath();
    c.arc(cx, cy, ring.rad, 0, Math.PI * 2);
    c.stroke();

    e.strokeStyle = ring.col;
    e.lineWidth = ring.w;
    e.globalAlpha = ring.em;
    e.beginPath();
    e.arc(cx, cy, ring.rad, 0, Math.PI * 2);
    e.stroke();
  }
  c.globalAlpha = 1;
  e.globalAlpha = 1;

  // Stylized Alien Saucer Silhouette inside the tractor rings
  c.save();
  c.translate(cx, cy);
  // Saucer body
  const saucerGrad = c.createLinearGradient(-130, -30, 130, 30);
  saucerGrad.addColorStop(0, '#132833');
  saucerGrad.addColorStop(0.5, '#2b5866');
  saucerGrad.addColorStop(1, '#10222c');
  c.fillStyle = saucerGrad;
  c.strokeStyle = '#4bff9e';
  c.lineWidth = 4;
  c.beginPath();
  c.ellipse(0, 6, 132, 34, 0, 0, Math.PI * 2);
  c.fill();
  c.stroke();

  // Saucer glass dome
  const domeGrad = c.createRadialGradient(-16, -24, 6, 0, -14, 72);
  domeGrad.addColorStop(0, '#9dffcb');
  domeGrad.addColorStop(0.5, '#19c97b');
  domeGrad.addColorStop(1, '#093829');
  c.fillStyle = domeGrad;
  c.beginPath();
  c.ellipse(0, -12, 62, 36, 0, Math.PI, Math.PI * 2);
  c.fill();

  // Glowing saucer porthole lights
  for (let i = -3; i <= 3; i++) {
    const px = i * 34;
    const py = 8 + Math.abs(i) * 2.5;
    c.fillStyle = i % 2 === 0 ? '#5dff8a' : '#00e5ff';
    c.beginPath();
    c.arc(px, py, 7, 0, Math.PI * 2);
    c.fill();

    e.fillStyle = i % 2 === 0 ? '#5dff8a' : '#00e5ff';
    e.beginPath();
    e.arc(cx + px, cy + py, 7.5, 0, Math.PI * 2);
    e.fill();
  }
  c.restore();

  // 6. Arcade Playfield Typography ("XENO MOTHERSHIP" + lane callouts)
  c.save();
  c.textAlign = 'center';
  c.font = '900 44px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  c.fillStyle = '#5dff8a';
  c.fillText('MOTHERSHIP', cx, cy + 108);
  e.textAlign = 'center';
  e.font = '900 44px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  e.fillStyle = 'rgba(57, 255, 122, 0.72)';
  e.fillText('MOTHERSHIP', cx, cy + 108);

  c.font = '800 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  c.fillStyle = '#66e6ff';
  c.fillText('WARP LANES  •  500 BONUS', cx, H * 0.215);
  e.font = '800 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  e.fillStyle = 'rgba(0, 229, 255, 0.55)';
  e.fillText('WARP LANES  •  500 BONUS', cx, H * 0.215);
  c.restore();

  // 7. Glowing Arcade Arrow Chevrons pointing up the left, center, and right lanes
  function drawChevron(x, y, rot, col) {
    for (const ctx of [c, e]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.lineTo(22, 18);
      ctx.lineTo(0, 8);
      ctx.lineTo(-22, 18);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  drawChevron(W * 0.24, H * 0.52, -0.18, '#00e5ff');
  drawChevron(W * 0.50, H * 0.45, 0, '#ff2e93');
  drawChevron(W * 0.76, H * 0.52, 0.18, '#39ff6a');

  // 8. Realistic subtle ball-wear roughness variations along playfield lanes
  for (let i = 0; i < 1200; i++) {
    const rx = hash2D(i, 8.1) * W;
    const ry = hash2D(i, 9.4) * H;
    const rw = 2 + hash2D(i, 4.4) * 5;
    const rh = 18 + hash2D(i, 6.2) * 55;
    r.fillStyle = i % 3 === 0 ? 'rgba(65, 65, 65, 0.14)' : 'rgba(26, 26, 26, 0.14)';
    r.fillRect(rx, ry, rw, rh);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);

  map.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  for (const tex of [map, emissiveMap, roughnessMap]) {
    tex.anisotropy = 8;
    tex.needsUpdate = true;
  }

  return { map, emissiveMap, roughnessMap };
}

/**
 * Generates dark brushed titanium/anodized gunmetal maps for the pinball cabinet frame.
 */
export function createDarkMetalTextures(size = 512) {
  const mapCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  mapCanvas.width = roughCanvas.width = size;
  mapCanvas.height = roughCanvas.height = size;

  const mCtx = mapCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  mCtx.fillStyle = '#181e26';
  mCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(76, 76, 76)';
  rCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const d = (hash2D(y * 1.4, 3.2) - 0.5) * 16;
    const v = Math.max(12, Math.min(48, 26 + d));
    mCtx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 10})`;
    mCtx.fillRect(0, y, size, 1);

    const rv = Math.max(46, Math.min(110, 74 - d * 1.4));
    rCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
    rCtx.fillRect(0, y, size, 1);
  }

  const map = new THREE.CanvasTexture(mapCanvas);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const tex of [map, roughnessMap]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.needsUpdate = true;
  }
  return { map, roughnessMap };
}

/**
 * Soft radial shadow/AO disc placed directly under the steel ball & bumpers.
 */
export function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(2, 4, 8, 0.85)');
  grad.addColorStop(0.4, 'rgba(2, 4, 8, 0.45)');
  grad.addColorStop(0.74, 'rgba(2, 4, 8, 0.12)');
  grad.addColorStop(1, 'rgba(2, 4, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Linear falloff Ambient Occlusion gradient texture for cabinet wall crevices.
 */
export function createWallAOTexture() {
  const w = 64;
  const h = 4;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, 'rgba(2, 5, 10, 0.72)');
  grad.addColorStop(0.32, 'rgba(2, 5, 10, 0.34)');
  grad.addColorStop(0.7, 'rgba(2, 5, 10, 0.08)');
  grad.addColorStop(1, 'rgba(2, 5, 10, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}
