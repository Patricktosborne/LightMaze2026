import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  createAlienPlayfieldTextures,
  createDarkMetalTextures,
  createContactShadowTexture,
  createWallAOTexture,
} from './textures.js';
import { SoundEngine } from './audio.js';

// DOM Elements
const container = document.getElementById('canvas-container');
const hudEl = document.getElementById('hud');
const scoreValEl = document.getElementById('score-val');
const bestValEl = document.getElementById('best-val');
const ballValEl = document.getElementById('ball-val');
const multPillEl = document.getElementById('mult-pill');
const multValEl = document.getElementById('mult-val');
const calloutEl = document.getElementById('callout');
const startOverlay = document.getElementById('start-overlay');
const startBtn = document.getElementById('start-btn');
const drainOverlay = document.getElementById('drain-overlay');
const drainTitleEl = document.getElementById('drain-title');
const drainScoreEl = document.getElementById('drain-score');
const drainSubEl = document.getElementById('drain-sub');

const sound = new SoundEngine();

// Table Dimensions (adapts height to fill portrait iPhone screens edge-to-edge)
const BOARD = {
  width: 9.0,
  baseHeight: 15.6,
  thickness: 0.75,
  frameWidth: 0.42,
  frameHeight: 0.96,
  ballRadius: 0.34,
};

let activeHeight = BOARD.baseHeight;

function computeBoardDimensions() {
  const aspect = window.innerWidth / window.innerHeight;
  const totalW = BOARD.width + BOARD.frameWidth * 2;
  if (aspect < 0.82) {
    const targetTotalH = totalW / aspect;
    activeHeight = Math.max(13.8, Math.min(25.0, targetTotalH - BOARD.frameWidth * 2));
  } else {
    activeHeight = BOARD.baseHeight;
  }
}
computeBoardDimensions();

// Renderer Setup (Photorealistic ACES Filmic + VSM Soft Shadows + UnrealBloomPass)
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.96;
container.appendChild(renderer.domElement);

// Scene & Locked Top-Down Off-Axis Camera (zero rotation compared to screen)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05080d);

const CAM_Y = 20.0;
const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 80);
camera.rotation.set(-Math.PI / 2, 0, 0);

let smoothEyeX = 0;
let smoothEyeZ = 0;

function updateOffAxisCamera(eyeX, eyeZ) {
  const aspect = window.innerWidth / window.innerHeight;
  const halfOuterW = BOARD.width / 2 + BOARD.frameWidth;
  const halfOuterH = activeHeight / 2 + BOARD.frameWidth;

  let viewHalfW;
  let viewHalfH;
  if (aspect <= halfOuterW / halfOuterH) {
    viewHalfW = halfOuterW;
    viewHalfH = halfOuterW / aspect;
  } else {
    viewHalfH = halfOuterH;
    viewHalfW = halfOuterH * aspect;
  }

  const distToRim = CAM_Y - BOARD.frameHeight;
  const scale = camera.near / distToRim;

  const left = (-viewHalfW - eyeX) * scale;
  const right = (viewHalfW - eyeX) * scale;
  const top = (viewHalfH + eyeZ) * scale;
  const bottom = (-viewHalfH + eyeZ) * scale;

  camera.position.set(eyeX, CAM_Y, eyeZ);
  camera.rotation.set(-Math.PI / 2, 0, 0);
  camera.projectionMatrix.makePerspective(left, right, top, bottom, camera.near, camera.far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
updateOffAxisCamera(0, 0);

// Post-Processing: Optical Neon Glow & Spark Bloom
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.58, // strength
  0.46, // radius
  0.70  // threshold
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Photorealistic Arcade Studio HDRI Environment Map
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();

function createArcadeEnvMap() {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x060b12);

  const marquee = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 4),
    new THREE.MeshBasicMaterial({ color: 0xe6f8ff, side: THREE.DoubleSide })
  );
  marquee.position.set(0, 10, -5);
  marquee.lookAt(0, 0, 0);
  envScene.add(marquee);

  const leftNeon = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 3),
    new THREE.MeshBasicMaterial({ color: 0x39ff88, side: THREE.DoubleSide })
  );
  leftNeon.position.set(-10, 5, 0);
  leftNeon.lookAt(0, 0, 0);
  envScene.add(leftNeon);

  const rightNeon = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 3),
    new THREE.MeshBasicMaterial({ color: 0x00d9ff, side: THREE.DoubleSide })
  );
  rightNeon.position.set(10, 5, -2);
  rightNeon.lookAt(0, 0, 0);
  envScene.add(rightNeon);

  const backAccent = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 4),
    new THREE.MeshBasicMaterial({ color: 0xff2e93, side: THREE.DoubleSide })
  );
  backAccent.position.set(2, 6, 10);
  backAccent.lookAt(0, 0, 0);
  envScene.add(backAccent);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.MeshBasicMaterial({ color: 0x0b1620, side: THREE.DoubleSide })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4;
  envScene.add(floor);

  return pmremGenerator.fromScene(envScene, 0.035);
}

const arcadeEnvRT = createArcadeEnvMap();
scene.environment = arcadeEnvRT.texture;
scene.environmentIntensity = 1.15;

// Studio Arcade Lights
const hemiLight = new THREE.HemisphereLight(0x9be7ff, 0x0a141c, 0.42);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xeef8ff, 1.55);
keyLight.position.set(-4.5, 16, -6.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(512, 512);
keyLight.shadow.camera.near = 4;
keyLight.shadow.camera.far = 34;
keyLight.shadow.camera.left = -8.5;
keyLight.shadow.camera.right = 8.5;
keyLight.shadow.camera.top = 14.5;
keyLight.shadow.camera.bottom = -14.5;
keyLight.shadow.bias = -0.0002;
keyLight.shadow.normalBias = 0.015;
keyLight.shadow.radius = 6.0;
keyLight.shadow.blurSamples = 14;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x39ff88, 0.38);
rimLight.position.set(7, 8, 8);
scene.add(rimLight);

// Dynamic Laser Impact Flash PointLight
const impactLight = new THREE.PointLight(0x66ffee, 0, 7.5, 1.8);
impactLight.position.set(0, 0.8, 0);
scene.add(impactLight);

// PBR Photorealistic Materials
const playfieldTex = createAlienPlayfieldTextures();
const playfieldMaterial = new THREE.MeshPhysicalMaterial({
  map: playfieldTex.map,
  emissive: new THREE.Color(0xffffff),
  emissiveMap: playfieldTex.emissiveMap,
  emissiveIntensity: 0.72,
  roughnessMap: playfieldTex.roughnessMap,
  roughness: 1.0,
  metalness: 0.14,
  clearcoat: 1.0,
  clearcoatRoughness: 0.07,
  envMapIntensity: 1.35,
});

const darkMetalTex = createDarkMetalTextures(512);
const cabinetMaterial = new THREE.MeshPhysicalMaterial({
  map: darkMetalTex.map,
  roughnessMap: darkMetalTex.roughnessMap,
  roughness: 1.0,
  metalness: 0.78,
  clearcoat: 0.35,
  clearcoatRoughness: 0.28,
  envMapIntensity: 1.25,
  vertexColors: true,
});

const chromeMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xf6f9fc,
  metalness: 1.0,
  roughness: 0.035,
  clearcoat: 1.0,
  clearcoatRoughness: 0.02,
  envMapIntensity: 1.75,
});

const railMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xd9e4ee,
  metalness: 0.96,
  roughness: 0.12,
  clearcoat: 0.6,
  envMapIntensity: 1.5,
});

const wallAOMaterial = new THREE.MeshBasicMaterial({
  map: createWallAOTexture(),
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
});

function applyVerticalAO(geo, bottomShade = 0.45) {
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const shade = pos.getY(i) < 0 ? bottomShade : 1.0;
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

// ============================================================================
// 3D INCANDESCENT METAL-ON-METAL SPARK PARTICLE SYSTEM (Zero-GC LineSegments)
// ============================================================================
const MAX_SPARKS = 240;
const sparkPositions = new Float32Array(MAX_SPARKS * 2 * 3);
const sparkColors = new Float32Array(MAX_SPARKS * 2 * 3);
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColors, 3));
const sparkMat = new THREE.LineBasicMaterial({
  vertexColors: true,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const sparkLines = new THREE.LineSegments(sparkGeo, sparkMat);
sparkLines.frustumCulled = false;
scene.add(sparkLines);

const sparks = Array.from({ length: MAX_SPARKS }, () => ({
  active: false,
  x: 0, y: 0, z: 0,
  vx: 0, vy: 0, vz: 0,
  life: 0, maxLife: 0.4,
  type: 'metal', // 'metal' (white-gold-orange) | 'plasma' (white-cyan-green)
}));
let sparkCursor = 0;

function spawnSparks(x, z, nx, nz, count = 14, speed = 8.0, type = 'metal') {
  for (let i = 0; i < count; i++) {
    const s = sparks[sparkCursor];
    sparkCursor = (sparkCursor + 1) % MAX_SPARKS;

    // Fan out along collision normal + random tangential spray
    const spreadAngle = (Math.random() - 0.5) * 1.9;
    const cosA = Math.cos(spreadAngle);
    const sinA = Math.sin(spreadAngle);
    const dirX = nx * cosA - nz * sinA;
    const dirZ = nx * sinA + nz * cosA;
    const spd = speed * (0.35 + Math.random() * 1.15);

    s.active = true;
    s.x = x + (Math.random() - 0.5) * 0.08;
    s.y = 0.22 + Math.random() * 0.25;
    s.z = z + (Math.random() - 0.5) * 0.08;
    s.vx = dirX * spd;
    s.vy = 2.6 + Math.random() * 5.2;
    s.vz = dirZ * spd;
    s.maxLife = 0.22 + Math.random() * 0.32;
    s.life = s.maxLife;
    s.type = type;
  }
}

function updateSparks(dt) {
  let anyActive = false;
  for (let i = 0; i < MAX_SPARKS; i++) {
    const s = sparks[i];
    const pIdx = i * 6;
    if (!s.active) {
      sparkPositions[pIdx] = sparkPositions[pIdx + 3] = 0;
      sparkPositions[pIdx + 1] = sparkPositions[pIdx + 4] = -10;
      sparkPositions[pIdx + 2] = sparkPositions[pIdx + 5] = 0;
      continue;
    }

    anyActive = true;
    s.life -= dt;
    if (s.life <= 0) {
      s.active = false;
      sparkPositions[pIdx + 1] = sparkPositions[pIdx + 4] = -10;
      continue;
    }

    // Ballistic spark physics with playfield bounce
    s.vy -= 22.0 * dt;
    const drag = Math.exp(-2.4 * dt);
    s.vx *= drag;
    s.vz *= drag;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;

    if (s.y < 0.03) {
      s.y = 0.03;
      s.vy = Math.abs(s.vy) * 0.42;
      s.vx *= 0.8;
      s.vz *= 0.8;
    }

    const t = s.life / s.maxLife; // 1 -> 0
    const tailScale = 0.035 + 0.02 * t;

    // Head
    sparkPositions[pIdx] = s.x;
    sparkPositions[pIdx + 1] = s.y;
    sparkPositions[pIdx + 2] = s.z;
    // Velocity-stretched glowing tail
    sparkPositions[pIdx + 3] = s.x - s.vx * tailScale;
    sparkPositions[pIdx + 4] = Math.max(0.02, s.y - s.vy * tailScale);
    sparkPositions[pIdx + 5] = s.z - s.vz * tailScale;

    // HDR blackbody cooling colors (>1.0 triggers UnrealBloomPass!)
    let hr, hg, hb;
    if (s.type === 'plasma') {
      hr = (0.4 + 2.2 * t * t) * t;
      hg = (2.4 + 1.2 * t) * t;
      hb = (2.2 + 1.4 * t) * t;
    } else {
      // Welding metal spark: incandescent white-yellow -> molten amber -> cherry red
      hr = (2.2 + 1.8 * t) * t;
      hg = (0.65 + 2.4 * t * t) * t;
      hb = (0.1 + 1.9 * t * t * t) * t;
    }

    sparkColors[pIdx] = hr;
    sparkColors[pIdx + 1] = hg;
    sparkColors[pIdx + 2] = hb;
    sparkColors[pIdx + 3] = hr * 0.3;
    sparkColors[pIdx + 4] = hg * 0.22;
    sparkColors[pIdx + 5] = hb * 0.15;
  }

  if (anyActive) {
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.color.needsUpdate = true;
  }
}

// ============================================================================
// BLOOMING LASER BEAM VISUALS
// ============================================================================
const activeBeams = [];
const beamCoreGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 8);
beamCoreGeo.rotateX(Math.PI / 2); // Align along +Z for lookAt
const beamGlowGeo = new THREE.CylinderGeometry(0.16, 0.16, 1, 10);
beamGlowGeo.rotateX(Math.PI / 2);

function spawnLaserBeam(x1, z1, x2, z2, hitBall) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.max(0.2, Math.hypot(dx, dz));
  const y = 0.38;

  const group = new THREE.Group();
  group.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
  group.lookAt(x2, y, z2);

  const coreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.8, 3.6, 3.2), // HDR white-cyan core
    transparent: true,
    opacity: 1.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowColor = hitBall ? new THREE.Color(0.4, 3.2, 1.8) : new THREE.Color(0.2, 2.4, 2.8);
  const glowMat = new THREE.MeshBasicMaterial({
    color: glowColor,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const core = new THREE.Mesh(beamCoreGeo, coreMat);
  core.scale.set(1, 1, len);
  group.add(core);

  const glow = new THREE.Mesh(beamGlowGeo, glowMat);
  glow.scale.set(1, 1, len);
  group.add(glow);

  scene.add(group);
  activeBeams.push({ group, coreMat, glowMat, life: 0.16, maxLife: 0.16 });
}

function updateLaserBeams(dt) {
  for (let i = activeBeams.length - 1; i >= 0; i--) {
    const b = activeBeams[i];
    b.life -= dt;
    if (b.life <= 0) {
      scene.remove(b.group);
      b.coreMat.dispose();
      b.glowMat.dispose();
      activeBeams.splice(i, 1);
    } else {
      const t = b.life / b.maxLife;
      b.coreMat.opacity = t;
      b.glowMat.opacity = t * 0.72;
      b.group.scale.x = 0.4 + t * 0.85;
      b.group.scale.y = 0.4 + t * 0.85;
    }
  }
}

// Mirror-Polished Steel Pinball + Contact Shadow
const ballMesh = new THREE.Mesh(
  new THREE.SphereGeometry(BOARD.ballRadius, 40, 32),
  chromeMaterial
);
ballMesh.castShadow = true;
ballMesh.receiveShadow = true;
scene.add(ballMesh);

const contactShadowMat = new THREE.MeshBasicMaterial({
  map: createContactShadowTexture(),
  transparent: true,
  depthWrite: false,
  opacity: 0.85,
});
const contactShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(BOARD.ballRadius * 2.85, BOARD.ballRadius * 2.85),
  contactShadowMat
);
contactShadow.rotation.x = -Math.PI / 2;
contactShadow.position.y = 0.008;
scene.add(contactShadow);

// Pinball Table Entities
let tableGroup = new THREE.Group();
scene.add(tableGroup);

let bumpers = [];
let slingshots = [];
let wallSegments = [];
let rollovers = [];
let shieldTargets = [];
let sideStripMats = [];
let coreRingMat = null;

// Stationary Bottom Laser Cannon State
const cannon = {
  x: 0,
  z: 0,
  baseRadius: 0.68,
  aimAngle: -Math.PI / 2, // pointing straight up (-Z)
  targetAngle: -Math.PI / 2,
  recoil: 0,
  muzzleFlash: 0,
  lastFireTime: 0,
  turretGroup: null,
  barrelGroup: null,
  coreMat: null,
  muzzleLight: null,
};

function disposeGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
  });
  scene.remove(group);
}

function addSegmentVisual(parent, x1, z1, x2, z2, radius, height, material, castShadow = true) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dz, dx);

  const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, height, radius * 2), material);
  mesh.position.set((x1 + x2) / 2, height / 2, (z1 + z2) / 2);
  mesh.rotation.y = -angle;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);

  const capGeo = new THREE.CylinderGeometry(radius, radius, height, 14);
  for (const [cx, cz] of [[x1, z1], [x2, z2]]) {
    const cap = new THREE.Mesh(capGeo, chromeMaterial);
    cap.position.set(cx, height / 2, cz);
    cap.castShadow = castShadow;
    parent.add(cap);
  }
  return mesh;
}

function buildAlienPinballTable() {
  disposeGroup(tableGroup);
  tableGroup = new THREE.Group();
  scene.add(tableGroup);

  bumpers = [];
  slingshots = [];
  wallSegments = [];
  rollovers = [];
  shieldTargets = [];
  sideStripMats = [];

  const hw = BOARD.width / 2;
  const hh = activeHeight / 2;
  const fw = BOARD.frameWidth;
  const fh = BOARD.frameHeight;
  const totalH = fh + BOARD.thickness;
  const baseY = -BOARD.thickness;

  // 1. High-Gloss Lacquered Alien Playfield Deck
  const deckMesh = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.width, activeHeight), playfieldMaterial);
  deckMesh.rotation.x = -Math.PI / 2;
  deckMesh.receiveShadow = true;
  tableGroup.add(deckMesh);

  // 2. Dark Brushed Titanium Outer Cabinet Rails
  const tbGeo = applyVerticalAO(new THREE.BoxGeometry(BOARD.width + fw * 2, totalH, fw), 0.45);
  const topRail = new THREE.Mesh(tbGeo, cabinetMaterial);
  topRail.position.set(0, baseY + totalH / 2, -(hh + fw / 2));
  topRail.castShadow = true;
  topRail.receiveShadow = true;
  tableGroup.add(topRail);

  const botRail = new THREE.Mesh(tbGeo, cabinetMaterial);
  botRail.position.set(0, baseY + totalH / 2, hh + fw / 2);
  botRail.castShadow = true;
  botRail.receiveShadow = true;
  tableGroup.add(botRail);

  const lrGeo = applyVerticalAO(new THREE.BoxGeometry(fw, totalH, activeHeight), 0.45);
  const leftRail = new THREE.Mesh(lrGeo, cabinetMaterial);
  leftRail.position.set(-(hw + fw / 2), baseY + totalH / 2, 0);
  leftRail.castShadow = true;
  leftRail.receiveShadow = true;
  tableGroup.add(leftRail);

  const rightRail = new THREE.Mesh(lrGeo, cabinetMaterial);
  rightRail.position.set(hw + fw / 2, baseY + totalH / 2, 0);
  rightRail.castShadow = true;
  rightRail.receiveShadow = true;
  tableGroup.add(rightRail);

  // Glowing Neon Under-Cabinet LED Strips
  for (const [side, col] of [[-1, 0x39ff6a], [1, 0x00e5ff]]) {
    const stripMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 1.65,
      roughness: 0.2,
    });
    sideStripMats.push(stripMat);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, activeHeight * 0.88), stripMat);
    strip.position.set(side * (hw - 0.03), 0.24, 0);
    tableGroup.add(strip);
  }

  // Perimeter Ambient Occlusion
  const frameAO = 0.58;
  const aoY = 0.004;
  const topAO = new THREE.Mesh(new THREE.PlaneGeometry(frameAO, BOARD.width), wallAOMaterial);
  topAO.rotation.set(-Math.PI / 2, 0, -Math.PI / 2);
  topAO.position.set(0, aoY, -hh + frameAO / 2);
  tableGroup.add(topAO);

  const botAO = new THREE.Mesh(new THREE.PlaneGeometry(frameAO, BOARD.width), wallAOMaterial);
  botAO.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  botAO.position.set(0, aoY, hh - frameAO / 2);
  tableGroup.add(botAO);

  const leftAO = new THREE.Mesh(new THREE.PlaneGeometry(frameAO, activeHeight), wallAOMaterial);
  leftAO.rotation.x = -Math.PI / 2;
  leftAO.position.set(-hw + frameAO / 2, aoY, 0);
  tableGroup.add(leftAO);

  const rightAO = new THREE.Mesh(new THREE.PlaneGeometry(frameAO, activeHeight), wallAOMaterial);
  rightAO.rotation.set(-Math.PI / 2, 0, Math.PI);
  rightAO.position.set(hw - frameAO / 2, aoY, 0);
  tableGroup.add(rightAO);

  // 3. Top Corner Stainless Steel Arch Deflectors
  const archOffset = 2.05;
  const archSegments = [
    { x1: -hw, z1: -hh + archOffset, x2: -hw + archOffset, z2: -hh },
    { x1: hw - archOffset, z1: -hh, x2: hw, z2: -hh + archOffset },
  ];
  for (const seg of archSegments) {
    addSegmentVisual(tableGroup, seg.x1, seg.z1, seg.x2, seg.z2, 0.16, 0.72, railMaterial);
    wallSegments.push({ ...seg, r: 0.16, bounce: 0.78 });
  }

  // 4. Top Glowing Warp Rollover Lanes
  const laneZ = -hh * 0.73;
  const laneXs = [-1.45, 0, 1.45];
  for (const divX of [-2.2, -0.72, 0.72, 2.2]) {
    const seg = { x1: divX, z1: laneZ - 0.65, x2: divX, z2: laneZ + 0.65, r: 0.11, bounce: 0.72 };
    addSegmentVisual(tableGroup, seg.x1, seg.z1, seg.x2, seg.z2, seg.r, 0.52, railMaterial);
    wallSegments.push(seg);
  }
  for (const lx of laneXs) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: 0x00e5ff,
      emissiveIntensity: 0.55,
      roughness: 0.2,
    });
    const led = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.74, 6, 12), mat);
    led.rotation.x = Math.PI / 2;
    led.position.set(lx, 0.02, laneZ);
    tableGroup.add(led);
    rollovers.push({ x: lx, z: laneZ, r: 0.45, lit: false, mat, cooldown: 0 });
  }

  // 5. Center Pulsing Mothership Reactor Ring Insert
  coreRingMat = new THREE.MeshStandardMaterial({
    color: 0x39ff6a,
    emissive: 0x39ff6a,
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });
  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.045, 10, 36), coreRingMat);
  coreRing.rotation.x = Math.PI / 2;
  coreRing.position.set(0, 0.015, hh * 0.20);
  tableGroup.add(coreRing);

  // 6. 3 Classic Alien Flying-Saucer UFO Pop Bumpers (+ 2 side plasma pods)
  const bumperSpecs = [
    { x: -1.80, z: -hh * 0.34, r: 0.68, color: 0x39ff6a, points: 100, pitch: 0, isUFO: true },
    { x: 1.80, z: -hh * 0.34, r: 0.68, color: 0x00e5ff, points: 100, pitch: 1, isUFO: true },
    { x: 0.0, z: -hh * 0.04, r: 0.74, color: 0xff2e93, points: 150, pitch: 2, isUFO: true },
    { x: -3.28, z: hh * 0.14, r: 0.46, color: 0x9b5cff, points: 120, pitch: 3, isUFO: false },
    { x: 3.28, z: hh * 0.14, r: 0.46, color: 0x39ff6a, points: 120, pitch: 3, isUFO: false },
  ];

  for (const b of bumperSpecs) {
    const group = new THREE.Group();
    group.position.set(b.x, 0, b.z);

    const ao = new THREE.Mesh(new THREE.PlaneGeometry(b.r * 3.2, b.r * 3.2), contactShadowMat);
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.005;
    group.add(ao);

    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(b.r * 0.82, b.r * 1.0, 0.24, 28),
      chromeMaterial
    );
    skirt.position.y = 0.12;
    skirt.castShadow = true;
    group.add(skirt);

    const glowMat = new THREE.MeshStandardMaterial({
      color: b.color,
      emissive: b.color,
      emissiveIntensity: 1.55,
      roughness: 0.15,
      metalness: 0.1,
    });
    const saucerRim = new THREE.Mesh(
      new THREE.CylinderGeometry(b.r * 1.04, b.r * 0.92, 0.24, 28),
      glowMat
    );
    saucerRim.position.y = 0.36;
    saucerRim.castShadow = true;
    group.add(saucerRim);

    if (b.isUFO) {
      const upperDisc = new THREE.Mesh(
        new THREE.CylinderGeometry(b.r * 0.56, b.r * 0.98, 0.16, 28),
        chromeMaterial
      );
      upperDisc.position.y = 0.56;
      group.add(upperDisc);

      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(b.r * 0.44, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
        glowMat
      );
      dome.position.y = 0.62;
      group.add(dome);
    } else {
      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(b.r * 0.62, b.r * 0.78, 0.14, 24),
        chromeMaterial
      );
      cap.position.y = 0.55;
      group.add(cap);
    }

    let light = null;
    if (b.isUFO) {
      light = new THREE.PointLight(b.color, 2.6, 6.2, 1.8);
      light.position.set(0, 0.95, 0);
      group.add(light);
    }

    tableGroup.add(group);
    bumpers.push({
      x: b.x,
      z: b.z,
      r: b.r,
      points: b.points,
      pitch: b.pitch,
      group,
      glowMat,
      light,
      flash: 0,
    });
  }

  // 7. 3 Alien Shield Standup Targets
  const targetCoords = [
    { x: -hw + 0.18, z: -hh * 0.36 },
    { x: -hw + 0.18, z: -hh * 0.14 },
    { x: hw - 0.18, z: -hh * 0.25 },
  ];
  for (const t of targetCoords) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xff2e93,
      emissive: 0xff2e93,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.56, 0.85), mat);
    mesh.position.set(t.x, 0.28, t.z);
    mesh.castShadow = true;
    tableGroup.add(mesh);
    shieldTargets.push({ x: t.x, z: t.z, halfZ: 0.45, mat, hit: false, flash: 0 });
  }

  // 8. Glowing Plasma Slingshots
  const slingSpecs = [
    { x1: -3.35, z1: hh * 0.36, x2: -2.20, z2: hh * 0.55, color: 0x39ff6a },
    { x1: 3.35, z1: hh * 0.36, x2: 2.20, z2: hh * 0.55, color: 0x00e5ff },
  ];
  for (const s of slingSpecs) {
    const mat = new THREE.MeshStandardMaterial({
      color: s.color,
      emissive: s.color,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    addSegmentVisual(tableGroup, s.x1, s.z1, s.x2, s.z2, 0.15, 0.56, mat);
    slingshots.push({ ...s, r: 0.15, mat, flash: 0 });
  }

  // 9. Lower Side Funnel Rails (leaving two drain chutes on left & right of the laser cannon)
  const guideRails = [
    { x1: -hw, z1: hh * 0.56, x2: -2.65, z2: hh * 0.82 },
    { x1: hw, z1: hh * 0.56, x2: 2.65, z2: hh * 0.82 },
  ];
  for (const g of guideRails) {
    addSegmentVisual(tableGroup, g.x1, g.z1, g.x2, g.z2, 0.17, 0.64, railMaterial);
    wallSegments.push({ ...g, r: 0.17, bounce: 0.62 });
  }

  // 10. STATIONARY BOTTOM 3D ALIEN LASER CANNON
  cannon.x = 0;
  cannon.z = hh - 0.55;
  const cannonRoot = new THREE.Group();
  cannonRoot.position.set(cannon.x, 0, cannon.z);

  // Armored octagonal chrome/titanium pedestal
  const pedAO = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), contactShadowMat);
  pedAO.rotation.x = -Math.PI / 2;
  pedAO.position.y = 0.006;
  cannonRoot.add(pedAO);

  const basePedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.84, 0.34, 8),
    cabinetMaterial
  );
  basePedestal.position.y = 0.17;
  basePedestal.castShadow = true;
  basePedestal.receiveShadow = true;
  cannonRoot.add(basePedestal);

  const cannonRingMat = new THREE.MeshStandardMaterial({
    color: 0x39ff6a,
    emissive: 0x39ff6a,
    emissiveIntensity: 1.8,
    roughness: 0.2,
  });
  cannon.coreMat = cannonRingMat;
  const baseGlowRing = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.045, 10, 28), cannonRingMat);
  baseGlowRing.rotation.x = Math.PI / 2;
  baseGlowRing.position.y = 0.35;
  cannonRoot.add(baseGlowRing);

  // Swiveling Turret Head (rotates to aim where you tap!)
  const turretGroup = new THREE.Group();
  turretGroup.position.y = 0.42;
  cannonRoot.add(turretGroup);
  cannon.turretGroup = turretGroup;

  const turretHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.52, 0.34, 16),
    chromeMaterial
  );
  turretHousing.castShadow = true;
  turretGroup.add(turretHousing);

  // Recoiling Twin-Rail Plasma Barrel (aligned along local +X so rotation.y = -aimAngle points directly at target)
  const barrelGroup = new THREE.Group();
  turretGroup.add(barrelGroup);
  cannon.barrelGroup = barrelGroup;

  const plasmaCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 1.05, 14),
    cannonRingMat
  );
  plasmaCore.rotation.z = -Math.PI / 2;
  plasmaCore.position.set(0.55, 0.04, 0);
  barrelGroup.add(plasmaCore);

  // Twin chrome outer rails flanking the plasma core
  for (const offsetZ of [-0.17, 0.17]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.14, 0.08), chromeMaterial);
    rail.position.set(0.58, 0.04, offsetZ);
    rail.castShadow = true;
    barrelGroup.add(rail);
  }

  // Muzzle tip collar
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.14, 14), chromeMaterial);
  muzzle.rotation.z = -Math.PI / 2;
  muzzle.position.set(1.12, 0.04, 0);
  barrelGroup.add(muzzle);

  // Subtle holographic aiming laser sightline
  const sightMat = new THREE.MeshBasicMaterial({
    color: 0x39ff6a,
    transparent: true,
    opacity: 0.14,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sightLine = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.02, 0.025), sightMat);
  sightLine.position.set(4.9, 0.04, 0);
  barrelGroup.add(sightLine);

  const muzzleLight = new THREE.PointLight(0x39ff88, 1.5, 6.5, 1.8);
  muzzleLight.position.set(1.2, 0.35, 0);
  turretGroup.add(muzzleLight);
  cannon.muzzleLight = muzzleLight;

  turretGroup.rotation.y = -cannon.aimAngle;
  tableGroup.add(cannonRoot);

  // Dark Drain Chutes on Left & Right of the Cannon
  for (const side of [-1, 1]) {
    const drainWell = new THREE.Mesh(
      new THREE.PlaneGeometry(1.85, 1.05),
      new THREE.MeshBasicMaterial({ color: 0x020408, transparent: true, opacity: 0.85 })
    );
    drainWell.rotation.x = -Math.PI / 2;
    drainWell.position.set(side * 1.75, 0.003, hh - 0.38);
    tableGroup.add(drainWell);
  }
}

buildAlienPinballTable();

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);

  const prevH = activeHeight;
  computeBoardDimensions();
  if (Math.abs(activeHeight - prevH) > 0.1) {
    buildAlienPinballTable();
    state.z = (state.z / prevH) * activeHeight;
  }
  updateOffAxisCamera(smoothEyeX, smoothEyeZ);
});

// Game & Physics State
const state = {
  phase: 'menu', // 'menu' | 'playing' | 'drained' | 'gameover'
  score: 0,
  best: Number(localStorage.getItem('xenopinball_best') || 0),
  ballNum: 1,
  maxBalls: 3,
  multiplier: 1,
  overdriveTimer: 0,
  x: 0,
  y: BOARD.ballRadius,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  tiltX: 0,
  tiltZ: 0,
  hasDeviceTilt: false,
  rawBeta: 0,
  rawGamma: 0,
  zeroBeta: 22,
  zeroGamma: 0,
  needsAutoZero: true,
};
bestValEl.textContent = state.best.toLocaleString();

let calloutTimeout = null;
function showCallout(text) {
  calloutEl.textContent = text;
  calloutEl.classList.remove('hidden');
  calloutEl.style.animation = 'none';
  void calloutEl.offsetWidth;
  calloutEl.style.animation = '';
  clearTimeout(calloutTimeout);
  calloutTimeout = setTimeout(() => calloutEl.classList.add('hidden'), 1250);
}

function addScore(pts) {
  state.score += pts * state.multiplier;
  scoreValEl.textContent = state.score.toLocaleString();
  if (state.score > state.best) {
    state.best = state.score;
    bestValEl.textContent = state.best.toLocaleString();
    try { localStorage.setItem('xenopinball_best', String(state.best)); } catch {}
  }
}

function resetTableTargets() {
  for (const r of rollovers) {
    r.lit = false;
    r.mat.emissiveIntensity = 0.55;
  }
  for (const t of shieldTargets) {
    t.hit = false;
    t.mat.color.setHex(0xff2e93);
    t.mat.emissive.setHex(0xff2e93);
    t.mat.emissiveIntensity = 1.4;
  }
}

function startNewGame() {
  state.score = 0;
  state.ballNum = 1;
  state.multiplier = 1;
  state.overdriveTimer = 0;
  scoreValEl.textContent = '0';
  ballValEl.textContent = `1/${state.maxBalls}`;
  multPillEl.classList.add('hidden');
  resetTableTargets();
  launchBall();
}

function launchBall() {
  const hh = activeHeight / 2;
  state.phase = 'playing';
  state.x = 3.55;
  state.z = -hh * 0.54;
  state.y = BOARD.ballRadius;
  state.vx = -6.2 - Math.random() * 2.2;
  state.vz = -13.5 - Math.random() * 2.4;
  state.vy = 0;
  ballMesh.visible = true;
  drainOverlay.classList.add('hidden');
  sound.playLaserFire(false);
}

// ============================================================================
// CLICK / TAP ANYWHERE TO FIRE STATIONARY LASER CANNON
// ============================================================================
const raycaster = new THREE.Raycaster();
const playfieldPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BOARD.ballRadius);
const rayHitPt = new THREE.Vector3();

function screenToBoardPoint(clientX, clientY) {
  const ndcX = (clientX / window.innerWidth) * 2 - 1;
  const ndcY = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  if (raycaster.ray.intersectPlane(playfieldPlane, rayHitPt)) {
    return { x: rayHitPt.x, z: rayHitPt.z };
  }
  return { x: 0, z: 0 };
}

function fireLaserAt(targetX, targetZ) {
  const now = performance.now();
  if (now - cannon.lastFireTime < 95) return; // crisp rapid-fire cap
  cannon.lastFireTime = now;

  // Aim direction from stationary cannon at bottom center toward tapped point
  let dx = targetX - cannon.x;
  let dz = targetZ - cannon.z;
  // Clamp upward so tapping near the very bottom still fires into the playfield
  if (dz > -0.35) dz = -0.35;
  const len = Math.hypot(dx, dz);
  const dirX = dx / len;
  const dirZ = dz / len;

  cannon.targetAngle = Math.atan2(dirZ, dirX);
  cannon.aimAngle = cannon.targetAngle;
  if (cannon.turretGroup) cannon.turretGroup.rotation.y = -cannon.aimAngle;
  cannon.recoil = 0.30;
  cannon.muzzleFlash = 1.0;

  const muzzleX = cannon.x + dirX * 1.15;
  const muzzleZ = cannon.z + dirZ * 1.15;

  // Find where the laser ray hits the cabinet boundary
  const hw = BOARD.width / 2;
  const hh = activeHeight / 2;
  let tWall = 40;
  if (dirX > 1e-4) tWall = Math.min(tWall, (hw - muzzleX) / dirX);
  else if (dirX < -1e-4) tWall = Math.min(tWall, (-hw - muzzleX) / dirX);
  if (dirZ < -1e-4) tWall = Math.min(tWall, (-hh - muzzleZ) / dirZ);

  // Check ray intersection against the chrome steel ball (generous responsive hit window!)
  const toBallX = state.x - muzzleX;
  const toBallZ = state.z - muzzleZ;
  const proj = toBallX * dirX + toBallZ * dirZ;
  let hitBall = false;
  let endX = muzzleX + dirX * tWall;
  let endZ = muzzleZ + dirZ * tWall;

  if (state.phase === 'playing' && proj > -0.4 && proj < tWall) {
    const closestX = muzzleX + dirX * Math.max(0, proj);
    const closestZ = muzzleZ + dirZ * Math.max(0, proj);
    const perpDist = Math.hypot(state.x - closestX, state.z - closestZ);
    const hitRadius = BOARD.ballRadius + 0.62;

    if (perpDist <= hitRadius) {
      hitBall = true;
      endX = state.x - dirX * BOARD.ballRadius * 0.85;
      endZ = state.z - dirZ * BOARD.ballRadius * 0.85;

      // Directional physics blast impulse!
      // Aiming slightly left/right of the ball steers it cleanly across the table.
      const offsetX = (state.x - closestX) * 1.4;
      const blastDirX = dirX + offsetX;
      const blastDirZ = dirZ;
      const bLen = Math.hypot(blastDirX, blastDirZ) || 1;
      const bnx = blastDirX / bLen;
      const bnz = blastDirZ / bLen;

      // Stronger kick when saving the ball close to the bottom!
      const closeness = THREE.MathUtils.clamp(1 - proj / (activeHeight * 0.9), 0.25, 1.0);
      const blastImpulse = 15.0 + closeness * 7.5;

      // Cancel downward fall velocity and launch sharply along the laser vector
      if (state.vz > 0) state.vz *= 0.15;
      state.vx = state.vx * 0.35 + bnx * blastImpulse;
      state.vz = Math.min(state.vz, 0) * 0.35 + bnz * blastImpulse;

      // Shower of blazing plasma + incandescent metal sparks off the steel ball!
      spawnSparks(endX, endZ, -dirX, -dirZ, 18, 9.5, 'plasma');
      spawnSparks(endX, endZ, bnx, bnz, 14, 11.5, 'metal');

      impactLight.color.setHex(0x5dffaa);
      impactLight.position.set(endX, 0.7, endZ);
      impactLight.intensity = 10.0;

      addScore(25);
      sound.playLaserFire(true);
    }
  }

  if (!hitBall) {
    // Laser scorches the metal cabinet wall with sizzling sparks!
    spawnSparks(endX, endZ, -dirX, -dirZ, 12, 7.5, 'plasma');
    impactLight.color.setHex(0x00e5ff);
    impactLight.position.set(endX, 0.6, endZ);
    impactLight.intensity = 5.5;
    sound.playLaserFire(false);
  }

  spawnLaserBeam(muzzleX, muzzleZ, endX, endZ, hitBall);
}

// Pointer / Touch Listeners on Canvas
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (state.phase !== 'playing') return;
  e.preventDefault();
  sound.unlock();
  const pt = screenToBoardPoint(e.clientX, e.clientY);
  fireLaserAt(pt.x, pt.z);
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (state.phase !== 'playing') return;
  const pt = screenToBoardPoint(e.clientX, e.clientY);
  let dx = pt.x - cannon.x;
  let dz = pt.z - cannon.z;
  if (dz > -0.35) dz = -0.35;
  cannon.targetAngle = Math.atan2(dz, dx);
});

window.addEventListener('keydown', (e) => {
  if (e.key === ' ' || e.key === 'Enter') {
    if (state.phase === 'drained') launchBall();
    else if (state.phase === 'gameover') startNewGame();
    else if (state.phase === 'playing') fireLaserAt(state.x, state.z);
  }
});

// Gentle iPhone Tilt Nudge + Subtle 3D Box Parallax
function handleOrientation(e) {
  if (e.beta === null || e.gamma === null) return;
  state.hasDeviceTilt = true;
  state.rawBeta = e.beta;
  state.rawGamma = e.gamma;

  if (state.needsAutoZero) {
    state.zeroBeta = Math.max(-25, Math.min(55, e.beta));
    state.zeroGamma = Math.max(-25, Math.min(25, e.gamma));
    state.needsAutoZero = false;
  }

  const maxAngle = 24;
  state.tiltX = THREE.MathUtils.clamp((e.gamma - state.zeroGamma) / maxAngle, -1, 1);
  state.tiltZ = THREE.MathUtils.clamp((e.beta - state.zeroBeta) / maxAngle, -1, 1);
}

function closestPointOnSegment(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) return { x: x1, z: z1, t: 0 };
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  return { x: x1 + dx * t, z: z1 + dz * t, t };
}

// 8-Substep Pinball Physics with Metal-on-Metal Sparks!
const ROLL_AXIS = new THREE.Vector3();
const ROLL_QUAT = new THREE.Quaternion();

function stepPhysics(dt) {
  if (state.phase !== 'playing') return;

  const R = BOARD.ballRadius;
  const hw = BOARD.width / 2 - R;
  const hh = activeHeight / 2;

  // Classic pinball slope gravity + gentle tilt nudge
  state.vx += state.tiltX * 6.5 * dt;
  state.vz += (11.6 + state.tiltZ * 3.0) * dt;

  const damping = Math.exp(-0.15 * dt);
  state.vx *= damping;
  state.vz *= damping;

  const speed = Math.hypot(state.vx, state.vz);
  const maxSpeed = 25.0;
  if (speed > maxSpeed) {
    state.vx = (state.vx / speed) * maxSpeed;
    state.vz = (state.vz / speed) * maxSpeed;
  }

  const prevX = state.x;
  const prevZ = state.z;
  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // 1. Outer Titanium Cabinet Walls (sparks on hard metal hits!)
  const wallBounce = 0.68;
  if (state.x < -hw) {
    state.x = -hw;
    const impact = Math.abs(state.vx);
    if (impact > 1.2) {
      sound.playWallHit(impact / 10);
      if (impact > 3.2) spawnSparks(-hw - R * 0.5, state.z, 1, 0, Math.min(18, Math.floor(impact * 1.4)), impact * 0.9, 'metal');
    }
    state.vx = impact * wallBounce;
  } else if (state.x > hw) {
    state.x = hw;
    const impact = Math.abs(state.vx);
    if (impact > 1.2) {
      sound.playWallHit(impact / 10);
      if (impact > 3.2) spawnSparks(hw + R * 0.5, state.z, -1, 0, Math.min(18, Math.floor(impact * 1.4)), impact * 0.9, 'metal');
    }
    state.vx = -impact * wallBounce;
  }
  if (state.z < -(hh - R)) {
    state.z = -(hh - R);
    const impact = Math.abs(state.vz);
    if (impact > 1.2) {
      sound.playWallHit(impact / 10);
      if (impact > 3.2) spawnSparks(state.x, -(hh - R * 0.5), 0, 1, Math.min(18, Math.floor(impact * 1.4)), impact * 0.9, 'metal');
    }
    state.vz = impact * wallBounce;
  }

  // Drain check (bottom left & right chutes past the laser cannon)
  if (state.z > hh + R * 0.35) {
    ballMesh.visible = false;
    sound.playDrain();
    if (state.ballNum < state.maxBalls) {
      state.phase = 'drained';
      state.ballNum++;
      ballValEl.textContent = `${state.ballNum}/${state.maxBalls}`;
      drainTitleEl.textContent = `Ball ${state.ballNum - 1} Lost`;
      drainScoreEl.textContent = `Score: ${state.score.toLocaleString()}`;
      drainSubEl.textContent = `Tap anywhere to launch Ball ${state.ballNum}`;
    } else {
      state.phase = 'gameover';
      drainTitleEl.textContent = 'Game Over';
      drainScoreEl.textContent = `Final Score: ${state.score.toLocaleString()}`;
      drainSubEl.textContent = 'Tap anywhere to play again';
    }
    drainOverlay.classList.remove('hidden');
    return;
  }

  // 2. Stationary Laser Cannon Base Collision (armored chrome deflection + sparks!)
  {
    const dx = state.x - cannon.x;
    const dz = state.z - cannon.z;
    const dist = Math.hypot(dx, dz);
    const minDist = R + cannon.baseRadius;
    if (dist < minDist && dist > 1e-6) {
      const nx = dx / dist;
      const nz = dz / dist;
      state.x = cannon.x + nx * (minDist + 0.01);
      state.z = cannon.z + nz * (minDist + 0.01);
      const vn = state.vx * nx + state.vz * nz;
      if (vn < 0) {
        const impact = -vn;
        sound.playWallHit(impact / 8);
        spawnSparks(cannon.x + nx * cannon.baseRadius, cannon.z + nz * cannon.baseRadius, nx, nz, Math.min(20, Math.floor(impact * 1.6) + 5), Math.max(5, impact * 0.9), 'metal');
        state.vx -= 1.55 * vn * nx;
        state.vz -= 1.55 * vn * nz;
      }
    }
  }

  // 3. Stainless Steel Guide Rails & Arch Deflectors (metal-on-metal sparks!)
  for (const seg of wallSegments) {
    const cp = closestPointOnSegment(state.x, state.z, seg.x1, seg.z1, seg.x2, seg.z2);
    const dx = state.x - cp.x;
    const dz = state.z - cp.z;
    const dist = Math.hypot(dx, dz);
    const minDist = R + seg.r;
    if (dist < minDist && dist > 1e-6) {
      const nx = dx / dist;
      const nz = dz / dist;
      state.x += nx * (minDist - dist);
      state.z += nz * (minDist - dist);
      const vn = state.vx * nx + state.vz * nz;
      if (vn < 0) {
        const impact = -vn;
        if (impact > 1.0) sound.playWallHit(impact / 9);
        if (impact > 2.5) {
          spawnSparks(cp.x + nx * seg.r, cp.z + nz * seg.r, nx, nz, Math.min(20, Math.floor(impact * 1.6)), impact * 0.95, 'metal');
        }
        state.vx -= (1 + seg.bounce) * vn * nx;
        state.vz -= (1 + seg.bounce) * vn * nz;
      }
    }
  }

  // 4. Alien Shield Standup Targets
  for (const t of shieldTargets) {
    const dx = state.x - t.x;
    const dz = Math.max(-t.halfZ, Math.min(t.halfZ, state.z - t.z));
    const nearZ = t.z + dz;
    const dist = Math.hypot(dx, state.z - nearZ);
    if (dist < R + 0.14) {
      t.flash = 1.0;
      spawnSparks(t.x, nearZ, Math.sign(dx) || 1, 0, 12, 8.0, 'metal');
      if (!t.hit) {
        t.hit = true;
        t.mat.color.setHex(0x39ff6a);
        t.mat.emissive.setHex(0x39ff6a);
        t.mat.emissiveIntensity = 2.6;
        addScore(150);
        sound.playTarget();

        if (shieldTargets.every((st) => st.hit)) {
          state.multiplier = 2;
          state.overdriveTimer = 15.0;
          multValEl.textContent = '2X';
          multPillEl.classList.remove('hidden');
          addScore(400);
          sound.playBonus();
          showCallout('OVERDRIVE 2X!');
          for (const b of bumpers) b.flash = 1.0;
          setTimeout(() => {
            for (const st of shieldTargets) {
              st.hit = false;
              st.mat.color.setHex(0xff2e93);
              st.mat.emissive.setHex(0xff2e93);
              st.mat.emissiveIntensity = 1.4;
            }
          }, 1200);
        }
      }
    }
  }

  // 5. Glowing Plasma Slingshots (with metal sparks!)
  for (const s of slingshots) {
    const cp = closestPointOnSegment(state.x, state.z, s.x1, s.z1, s.x2, s.z2);
    const dx = state.x - cp.x;
    const dz = state.z - cp.z;
    const dist = Math.hypot(dx, dz);
    const minDist = R + s.r;
    if (dist < minDist && dist > 1e-6) {
      const nx = dx / dist;
      const nz = dz / dist;
      state.x += nx * (minDist - dist);
      state.z += nz * (minDist - dist);
      const vn = state.vx * nx + state.vz * nz;
      if (vn < 0) {
        const kick = Math.max(13.0, -vn * 1.45);
        state.vx += nx * (kick - vn);
        state.vz += nz * (kick - vn);
        s.flash = 1.0;
        spawnSparks(cp.x + nx * s.r, cp.z + nz * s.r, nx, nz, 16, 10.0, 'metal');
        addScore(75);
        sound.playSlingshot();
      }
    }
  }

  // 6. Glowing UFO Pop Bumpers (shower of metal-on-metal sparks!)
  for (const b of bumpers) {
    const dx = state.x - b.x;
    const dz = state.z - b.z;
    const dist = Math.hypot(dx, dz);
    const minDist = R + b.r;
    if (dist < minDist && dist > 1e-6) {
      const nx = dx / dist;
      const nz = dz / dist;
      state.x = b.x + nx * (minDist + 0.01);
      state.z = b.z + nz * (minDist + 0.01);
      const kickSpeed = Math.max(14.8, Math.hypot(state.vx, state.vz) * 1.12);
      state.vx = nx * kickSpeed;
      state.vz = nz * kickSpeed;
      b.flash = 1.0;
      spawnSparks(b.x + nx * b.r, b.z + nz * b.r, nx, nz, 22, 11.5, 'metal');
      addScore(b.points);
      sound.playUFOBumper(b.pitch);
    }
  }

  // 7. Top Warp Rollover Lanes
  for (const r of rollovers) {
    if (r.cooldown > 0) r.cooldown -= dt;
    const dist = Math.hypot(state.x - r.x, state.z - r.z);
    if (dist < r.r && r.cooldown <= 0) {
      r.cooldown = 0.45;
      if (!r.lit) {
        r.lit = true;
        r.mat.emissiveIntensity = 3.0;
        addScore(50);
        sound.playRollover();

        if (rollovers.every((lane) => lane.lit)) {
          addScore(500);
          sound.playBonus();
          showCallout('WARP BONUS +500!');
          for (const b of bumpers) b.flash = 1.0;
          setTimeout(() => {
            for (const lane of rollovers) {
              lane.lit = false;
              lane.mat.emissiveIntensity = 0.55;
            }
          }, 950);
        }
      }
    }
  }

  // Physical steel ball roll rotation
  const moveX = state.x - prevX;
  const moveZ = state.z - prevZ;
  const moveDist = Math.hypot(moveX, moveZ);
  if (moveDist > 1e-5) {
    ROLL_AXIS.set(moveZ, 0, -moveX).normalize();
    ROLL_QUAT.setFromAxisAngle(ROLL_AXIS, -moveDist / R);
    ballMesh.quaternion.premultiply(ROLL_QUAT);
  }
}

// Dynamic Arcade Lights, Cannon Recoil & Impact Flash
function updateArcadeLights(nowMs, dt) {
  if (state.overdriveTimer > 0) {
    state.overdriveTimer = Math.max(0, state.overdriveTimer - dt);
    if (state.overdriveTimer === 0) {
      state.multiplier = 1;
      multPillEl.classList.add('hidden');
    }
  }

  const pulse = Math.sin(nowMs * 0.005) * 0.5 + 0.5;
  const overdriveBoost = state.overdriveTimer > 0 ? 1.15 : 0;

  // Smooth cannon turret tracking, recoil recovery & muzzle flash decay
  if (cannon.turretGroup) {
    const diff = cannon.targetAngle - cannon.aimAngle;
    cannon.aimAngle += diff * Math.min(1, dt * 18);
    cannon.turretGroup.rotation.y = -cannon.aimAngle;
  }
  if (cannon.recoil > 0) {
    cannon.recoil = Math.max(0, cannon.recoil - dt * 2.4);
  }
  if (cannon.barrelGroup) {
    cannon.barrelGroup.position.x = -cannon.recoil;
  }
  if (cannon.muzzleFlash > 0) {
    cannon.muzzleFlash = Math.max(0, cannon.muzzleFlash - dt * 7.5);
  }
  if (cannon.muzzleLight) {
    cannon.muzzleLight.intensity = 1.4 + pulse * 0.4 + cannon.muzzleFlash * 10.0;
  }
  if (cannon.coreMat) {
    cannon.coreMat.emissiveIntensity = 1.5 + pulse * 0.5 + cannon.muzzleFlash * 3.5;
  }

  if (impactLight.intensity > 0) {
    impactLight.intensity = Math.max(0, impactLight.intensity - dt * 42);
  }

  if (coreRingMat) {
    coreRingMat.emissiveIntensity = 0.95 + pulse * 0.9 + overdriveBoost;
  }
  for (let i = 0; i < sideStripMats.length; i++) {
    const wave = Math.sin(nowMs * 0.004 + i * Math.PI) * 0.5 + 0.5;
    sideStripMats[i].emissiveIntensity = 1.25 + wave * 0.7 + overdriveBoost * 0.8;
  }

  for (const b of bumpers) {
    if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4.6);
    const pop = 1 + b.flash * 0.16;
    b.group.scale.set(pop, 1 + b.flash * 0.12, pop);
    b.glowMat.emissiveIntensity = 1.35 + pulse * 0.35 + b.flash * 3.8 + overdriveBoost * 0.6;
    if (b.light) b.light.intensity = 2.4 + pulse * 0.6 + b.flash * 8.0 + overdriveBoost * 1.4;
  }

  for (const s of slingshots) {
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 5.0);
    s.mat.emissiveIntensity = 1.3 + s.flash * 3.2;
  }

  if (scene.environmentRotation) {
    scene.environmentRotation.set(state.tiltZ * 0.35, 0, -state.tiltX * 0.35);
  }
  keyLight.position.set(-4.5 - state.tiltX * 4.5, 16, -6.5 - state.tiltZ * 4.5);
}

// Start & Drain Handlers
async function handleStart() {
  sound.unlock();

  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    try {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res === 'granted') {
        window.addEventListener('deviceorientation', handleOrientation);
      }
    } catch {}
  } else if ('DeviceOrientationEvent' in window) {
    window.addEventListener('deviceorientation', handleOrientation);
  }

  if ('wakeLock' in navigator) {
    navigator.wakeLock.request('screen').catch(() => {});
  }

  startOverlay.classList.add('hidden');
  hudEl.classList.remove('hidden');
  state.needsAutoZero = true;
  startNewGame();
}

startBtn.addEventListener('click', handleStart);

drainOverlay.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sound.unlock();
  if (state.phase === 'drained') launchBall();
  else if (state.phase === 'gameover') startNewGame();
});

// Preview ball position behind start overlay
ballMesh.position.set(0, BOARD.ballRadius, activeHeight * 0.1);

// Main 60fps Animation Loop
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const frameDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  const subSteps = 8;
  const subDt = frameDt / subSteps;
  for (let i = 0; i < subSteps; i++) {
    stepPhysics(subDt);
  }

  ballMesh.position.set(state.x, state.y, state.z);
  contactShadow.position.set(state.x, 0.008, state.z);
  contactShadow.visible = ballMesh.visible;

  const targetEyeX = -state.tiltX * 2.8;
  const targetEyeZ = -state.tiltZ * 2.8;
  smoothEyeX += (targetEyeX - smoothEyeX) * 0.14;
  smoothEyeZ += (targetEyeZ - smoothEyeZ) * 0.14;
  updateOffAxisCamera(smoothEyeX, smoothEyeZ);

  updateSparks(frameDt);
  updateLaserBeams(frameDt);
  updateArcadeLights(now, frameDt);
  composer.render();
}

requestAnimationFrame(animate);
