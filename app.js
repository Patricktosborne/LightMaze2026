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
} from './textures.js?v=dragon1';
import { SoundEngine } from './audio.js?v=dragon1';

// DOM Elements
const container = document.getElementById('canvas-container');
const hudEl = document.getElementById('hud');
const scoreValEl = document.getElementById('score-val');
const bestValEl = document.getElementById('best-val');
const ballValEl = document.getElementById('ball-val');
const multPillEl = document.getElementById('mult-pill');
const multValEl = document.getElementById('mult-val');
const calloutEl = document.getElementById('callout');
const leftFlipZone = document.getElementById('flipper-left-zone');
const rightFlipZone = document.getElementById('flipper-right-zone');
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
  miniBallRadius: 0.21,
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

// Renderer Setup (Crisp Photorealistic ACES Filmic + Soft VSM Shadows + Subtle Bloom)
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.94;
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

// Reduced, Subtle Optical Bloom (keeps metal & playfield razor-sharp while sparks & eyes glint)
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.20, // reduced strength
  0.24, // tighter radius
  0.92  // high threshold: only bright sparks, dragon eyes & hit flashes bloom
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Photorealistic Arcade Studio HDRI Environment Map
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();

function createArcadeEnvMap() {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x070c13);

  const marquee = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 4),
    new THREE.MeshBasicMaterial({ color: 0xebf6ff, side: THREE.DoubleSide })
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
scene.environmentIntensity = 1.1;

// Studio Arcade Lights
const hemiLight = new THREE.HemisphereLight(0xaadfff, 0x0a141c, 0.45);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xf2f8ff, 1.65);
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

const rimLight = new THREE.DirectionalLight(0x39ff88, 0.28);
rimLight.position.set(7, 8, 8);
scene.add(rimLight);

// PBR Photorealistic Materials (toned-down emissives for realistic contrast)
const playfieldTex = createAlienPlayfieldTextures();
const playfieldMaterial = new THREE.MeshPhysicalMaterial({
  map: playfieldTex.map,
  emissive: new THREE.Color(0xffffff),
  emissiveMap: playfieldTex.emissiveMap,
  emissiveIntensity: 0.35,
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
  metalness: 0.80,
  clearcoat: 0.35,
  clearcoatRoughness: 0.28,
  envMapIntensity: 1.25,
  vertexColors: true,
});

const dragonArmorMaterial = new THREE.MeshPhysicalMaterial({
  color: 0x1b222c,
  roughnessMap: darkMetalTex.roughnessMap,
  roughness: 0.55,
  metalness: 0.88,
  clearcoat: 0.65,
  clearcoatRoughness: 0.18,
  envMapIntensity: 1.5,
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

const flipperBodyMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xe6eef6,
  metalness: 0.92,
  roughness: 0.14,
  clearcoat: 0.8,
  envMapIntensity: 1.5,
});

const flipperAccentMaterial = new THREE.MeshStandardMaterial({
  color: 0x2de872,
  emissive: 0x2de872,
  emissiveIntensity: 0.65,
  roughness: 0.25,
});

const contactShadowTex = createContactShadowTexture();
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
// 3D INCANDESCENT METAL-ON-METAL SPARK PARTICLE SYSTEM
// ============================================================================
const MAX_SPARKS = 260;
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
  type: 'metal',
}));
let sparkCursor = 0;

function spawnSparks(x, z, nx, nz, count = 14, speed = 8.0, type = 'metal') {
  for (let i = 0; i < count; i++) {
    const s = sparks[sparkCursor];
    sparkCursor = (sparkCursor + 1) % MAX_SPARKS;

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
    s.maxLife = 0.22 + Math.random() * 0.30;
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
      sparkPositions[pIdx + 1] = sparkPositions[pIdx + 4] = -10;
      continue;
    }

    anyActive = true;
    s.life -= dt;
    if (s.life <= 0) {
      s.active = false;
      sparkPositions[pIdx + 1] = sparkPositions[pIdx + 4] = -10;
      continue;
    }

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

    const t = s.life / s.maxLife;
    const tailScale = 0.035 + 0.02 * t;

    sparkPositions[pIdx] = s.x;
    sparkPositions[pIdx + 1] = s.y;
    sparkPositions[pIdx + 2] = s.z;
    sparkPositions[pIdx + 3] = s.x - s.vx * tailScale;
    sparkPositions[pIdx + 4] = Math.max(0.02, s.y - s.vy * tailScale);
    sparkPositions[pIdx + 5] = s.z - s.vz * tailScale;

    let hr, hg, hb;
    if (s.type === 'dragon') {
      hr = (2.6 + 1.4 * t) * t;
      hg = (0.35 + 1.4 * t * t) * t;
      hb = (0.8 + 1.2 * t) * t;
    } else {
      hr = (2.4 + 1.6 * t) * t;
      hg = (0.75 + 2.2 * t * t) * t;
      hb = (0.15 + 1.8 * t * t * t) * t;
    }

    sparkColors[pIdx] = hr;
    sparkColors[pIdx + 1] = hg;
    sparkColors[pIdx + 2] = hb;
    sparkColors[pIdx + 3] = hr * 0.28;
    sparkColors[pIdx + 4] = hg * 0.20;
    sparkColors[pIdx + 5] = hb * 0.14;
  }

  if (anyActive) {
    sparkGeo.attributes.position.needsUpdate = true;
    sparkGeo.attributes.color.needsUpdate = true;
  }
}

// ============================================================================
// MULTI-BALL SYSTEM (Full Steel Balls + Sliced Mini Chrome Balls)
// ============================================================================
const fullBallGeo = new THREE.SphereGeometry(BOARD.ballRadius, 36, 28);
const miniBallGeo = new THREE.SphereGeometry(BOARD.miniBallRadius, 28, 22);
const ballShadowGeo = new THREE.PlaneGeometry(1, 1);
const ballShadowMat = new THREE.MeshBasicMaterial({
  map: contactShadowTex,
  transparent: true,
  depthWrite: false,
  opacity: 0.82,
});

const balls = [];
const MAX_BALLS = 6;

function createBall({ x, z, vx, vz, isMini = false }) {
  const r = isMini ? BOARD.miniBallRadius : BOARD.ballRadius;
  const mesh = new THREE.Mesh(isMini ? miniBallGeo : fullBallGeo, chromeMaterial);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set(x, r, z);
  scene.add(mesh);

  const shadow = new THREE.Mesh(ballShadowGeo, ballShadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(r * 2.85, r * 2.85, 1);
  shadow.position.set(x, 0.008, z);
  scene.add(shadow);

  const ball = {
    x,
    y: r,
    z,
    vx,
    vz,
    r,
    mass: isMini ? 0.35 : 1.0,
    isMini,
    sliceCooldown: isMini ? 0.6 : 0.25,
    dragonCooldown: 0,
    mesh,
    shadow,
  };
  balls.push(ball);
  return ball;
}

function removeBall(index) {
  const b = balls[index];
  scene.remove(b.mesh);
  scene.remove(b.shadow);
  balls.splice(index, 1);
}

function clearAllBalls() {
  while (balls.length > 0) removeBall(0);
}

// ============================================================================
// PINBALL TABLE HARDWARE: BUMPERS, BLADE SLICER, HUNGRY CYBER DRAGON, FLIPPERS
// ============================================================================
let tableGroup = new THREE.Group();
scene.add(tableGroup);

let bumpers = [];
let bladeBumper = null;
let slingshots = [];
let wallSegments = [];
let rollovers = [];
let shieldTargets = [];
let flippers = [];
let sideStripMats = [];
let coreRingMat = null;

// Cyberpunk Hungry-Hippo Mecha-Dragon State
const dragon = {
  baseX: 0,
  baseZ: 0,
  lunge: 0,          // 0 (retracted) -> 1.75 (lunged forward!)
  jawOpen: 0.15,     // 0 (closed) -> 1.0 (wide open)
  yaw: 0,            // slight head tracking angle
  mode: 'idle',      // 'idle' | 'lunging' | 'chomping' | 'chewing' | 'spitting' | 'retracting'
  timer: 0,
  cooldown: 0,
  eatenMini: false,
  headGroup: null,
  neckGroup: null,
  upperSkull: null,
  lowerJaw: null,
  eyeMat: null,
  throatMat: null,
  mouthLight: null,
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

function buildCyberDragon(parent, x, z) {
  dragon.baseX = x;
  dragon.baseZ = z;
  dragon.lunge = 0;
  dragon.jawOpen = 0.15;
  dragon.yaw = 0;
  dragon.mode = 'idle';
  dragon.timer = 0;
  dragon.cooldown = 0;

  const anchor = new THREE.Group();
  anchor.position.set(x, 0, z);
  parent.add(anchor);

  // Segmented cybernetic extendable neck (stretches along +Z as dragon lunges!)
  const neckGroup = new THREE.Group();
  anchor.add(neckGroup);
  dragon.neckGroup = neckGroup;

  const spineMat = new THREE.MeshStandardMaterial({
    color: 0x00d9ff,
    emissive: 0x00d9ff,
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });

  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.92 - i * 0.08, 0.44, 0.52), dragonArmorMaterial);
    seg.position.set(0, 0.34, -0.35 + i * 0.36);
    seg.castShadow = true;
    neckGroup.add(seg);

    // Glowing cyan hydraulic side pistons
    for (const s of [-1, 1]) {
      const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.42, 8), spineMat);
      piston.rotation.x = Math.PI / 2;
      piston.position.set(s * 0.50, 0.30, -0.30 + i * 0.36);
      neckGroup.add(piston);
    }
  }

  // Articulated Dragon Head Group (lunges forward in +Z!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.46, 0.45);
  anchor.add(headGroup);
  dragon.headGroup = headGroup;

  // Cyber-optic crimson visor eyes & plasma throat materials
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xff1f5a,
    emissive: 0xff1f5a,
    emissiveIntensity: 1.45,
    roughness: 0.15,
  });
  dragon.eyeMat = eyeMat;

  const throatMat = new THREE.MeshStandardMaterial({
    color: 0xff3388,
    emissive: 0xff2266,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });
  dragon.throatMat = throatMat;

  // Inner Glowing Plasma Throat Core
  const throat = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.28, 0.65), throatMat);
  throat.position.set(0, -0.05, 0.28);
  headGroup.add(throat);

  const mouthLight = new THREE.PointLight(0xff2266, 1.2, 4.8, 2.0);
  mouthLight.position.set(0, 0.25, 0.55);
  headGroup.add(mouthLight);
  dragon.mouthLight = mouthLight;

  // LOWER JAW (pivots downward/forward when opening to chomp!)
  const lowerJaw = new THREE.Group();
  lowerJaw.position.set(0, -0.18, 0.05);
  headGroup.add(lowerJaw);
  dragon.lowerJaw = lowerJaw;

  const jawPlate = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.18, 1.05), dragonArmorMaterial);
  jawPlate.position.set(0, -0.04, 0.52);
  jawPlate.castShadow = true;
  lowerJaw.add(jawPlate);

  // Lower chrome fangs
  const fangGeo = new THREE.ConeGeometry(0.075, 0.26, 6);
  for (const fx of [-0.36, -0.14, 0.14, 0.36]) {
    const fang = new THREE.Mesh(fangGeo, chromeMaterial);
    fang.position.set(fx, 0.12, 0.88);
    lowerJaw.add(fang);
  }

  // UPPER ARMORED SKULL (hinges upward when lunging like a Hungry Hungry Hippo!)
  const upperSkull = new THREE.Group();
  upperSkull.position.set(0, 0.08, 0.0);
  headGroup.add(upperSkull);
  dragon.upperSkull = upperSkull;

  // Main cranium
  const cranium = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.36, 0.86), dragonArmorMaterial);
  cranium.position.set(0, 0.16, 0.26);
  cranium.castShadow = true;
  upperSkull.add(cranium);

  // Tapered armored snout
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.28, 0.82), dragonArmorMaterial);
  snout.position.set(0, 0.10, 0.88);
  snout.castShadow = true;
  upperSkull.add(snout);

  // Central chrome nose ridge crest
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 1.32), chromeMaterial);
  crest.position.set(0, 0.34, 0.58);
  upperSkull.add(crest);

  // Twin glowing cyberpunk visor eyes
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.28), eyeMat);
    eye.position.set(s * 0.44, 0.22, 0.62);
    eye.rotation.y = s * -0.25;
    upperSkull.add(eye);
  }

  // Swept-back cybernetic chrome horns
  const hornGeo = new THREE.ConeGeometry(0.13, 0.95, 6);
  for (const s of [-1, 1]) {
    const horn = new THREE.Mesh(hornGeo, chromeMaterial);
    horn.position.set(s * 0.68, 0.38, -0.18);
    horn.rotation.x = -1.15;
    horn.rotation.z = s * 0.45;
    horn.castShadow = true;
    upperSkull.add(horn);
  }

  // Upper razor chrome fangs pointing down
  for (const fx of [-0.34, -0.14, 0.14, 0.34]) {
    const uFang = new THREE.Mesh(fangGeo, chromeMaterial);
    uFang.rotation.x = Math.PI;
    uFang.position.set(fx, -0.10, 1.16);
    upperSkull.add(uFang);
  }
}

function buildBladeBumper(parent, x, z) {
  const radius = 0.74;
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  // Contact AO disc
  const ao = new THREE.Mesh(new THREE.PlaneGeometry(radius * 3.1, radius * 3.1), ballShadowMat);
  ao.rotation.x = -Math.PI / 2;
  ao.position.y = 0.005;
  group.add(ao);

  // Stationary lower pedestal
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.24, 20), dragonArmorMaterial);
  base.position.y = 0.12;
  base.castShadow = true;
  group.add(base);

  // Spinning Saw-Blade Assembly
  const spinner = new THREE.Group();
  spinner.position.y = 0.36;
  group.add(spinner);

  // Machined metallic saw disc
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.78, radius * 0.78, 0.08, 24), chromeMaterial);
  disc.castShadow = true;
  spinner.add(disc);

  // 6 Sharp Angled Titanium Saw Teeth
  const toothGeo = new THREE.BoxGeometry(0.36, 0.06, 0.18);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const tooth = new THREE.Mesh(toothGeo, chromeMaterial);
    tooth.position.set(Math.cos(ang) * (radius * 0.84), 0, Math.sin(ang) * (radius * 0.84));
    tooth.rotation.y = -ang + 0.38;
    tooth.castShadow = true;
    spinner.add(tooth);
  }

  // Subtle glowing plasma-red cutting edge ring
  const edgeMat = new THREE.MeshStandardMaterial({
    color: 0xff4422,
    emissive: 0xff3311,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });
  const edgeRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.78, 0.032, 8, 32), edgeMat);
  edgeRing.rotation.x = Math.PI / 2;
  spinner.add(edgeRing);

  // Chrome top hub bolt
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.18, 16), dragonArmorMaterial);
  hub.position.y = 0.08;
  spinner.add(hub);

  parent.add(group);
  bladeBumper = {
    x,
    z,
    r: radius,
    group,
    spinner,
    edgeMat,
    flash: 0,
  };
}

function buildPinballTable() {
  disposeGroup(tableGroup);
  tableGroup = new THREE.Group();
  scene.add(tableGroup);

  bumpers = [];
  bladeBumper = null;
  slingshots = [];
  wallSegments = [];
  rollovers = [];
  shieldTargets = [];
  flippers = [];
  sideStripMats = [];

  const hw = BOARD.width / 2;
  const hh = activeHeight / 2;
  const fw = BOARD.frameWidth;
  const fh = BOARD.frameHeight;
  const totalH = fh + BOARD.thickness;
  const baseY = -BOARD.thickness;

  // 1. High-Gloss Lacquered Alien/Cyberpunk Playfield Deck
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

  // Subtle Under-Rail Neon Accent Strips (toned down for crisp photorealism)
  for (const [side, col] of [[-1, 0x2de872], [1, 0x00d4ff]]) {
    const stripMat = new THREE.MeshStandardMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });
    sideStripMats.push(stripMat);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, activeHeight * 0.88), stripMat);
    strip.position.set(side * (hw - 0.025), 0.22, 0);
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
    wallSegments.push({ ...seg, r: 0.16, bounce: 0.75 });
  }

  // 4. HUNGRY CYBERPUNK MECHA-DRAGON HEAD AT TOP CENTER!
  buildCyberDragon(tableGroup, 0, -hh + 0.55);

  // 5. Flanking Warp Rollover Lanes (Left & Right of the Dragon!)
  const laneZ = -hh * 0.62;
  for (const lx of [-2.85, 2.85]) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x00d9ff,
      emissive: 0x00d9ff,
      emissiveIntensity: 0.45,
      roughness: 0.2,
    });
    const led = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.74, 6, 12), mat);
    led.rotation.x = Math.PI / 2;
    led.position.set(lx, 0.02, laneZ);
    tableGroup.add(led);
    rollovers.push({ x: lx, z: laneZ, r: 0.5, lit: false, mat, cooldown: 0 });
  }

  // 6. Center Pulsing Reactor Ring Insert
  coreRingMat = new THREE.MeshStandardMaterial({
    color: 0x2de872,
    emissive: 0x2de872,
    emissiveIntensity: 0.55,
    roughness: 0.25,
  });
  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.04, 10, 36), coreRingMat);
  coreRing.rotation.x = Math.PI / 2;
  coreRing.position.set(0, 0.015, hh * 0.22);
  tableGroup.add(coreRing);

  // 7. SPINNING BLADE BUMPER (slices full balls into 2 little chrome balls!)
  buildBladeBumper(tableGroup, -2.05, -hh * 0.08);

  // 8. 2 Glowing UFO Pop Bumpers (Upper-Right & Lower-Center-Right, balancing the Blade Bumper)
  const bumperSpecs = [
    { x: 1.95, z: -hh * 0.30, r: 0.66, color: 0x00d9ff, points: 100, pitch: 0, isUFO: true },
    { x: -1.75, z: -hh * 0.38, r: 0.62, color: 0x2de872, points: 100, pitch: 1, isUFO: true },
    { x: 0.45, z: -hh * 0.04, r: 0.68, color: 0xff2e93, points: 150, pitch: 2, isUFO: true },
  ];

  for (const b of bumperSpecs) {
    const group = new THREE.Group();
    group.position.set(b.x, 0, b.z);

    const ao = new THREE.Mesh(new THREE.PlaneGeometry(b.r * 3.1, b.r * 3.1), ballShadowMat);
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
      emissiveIntensity: 0.72,
      roughness: 0.18,
      metalness: 0.12,
    });
    const saucerRim = new THREE.Mesh(
      new THREE.CylinderGeometry(b.r * 1.04, b.r * 0.92, 0.24, 28),
      glowMat
    );
    saucerRim.position.y = 0.36;
    saucerRim.castShadow = true;
    group.add(saucerRim);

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

    const light = new THREE.PointLight(b.color, 1.2, 5.2, 2.0);
    light.position.set(0, 0.92, 0);
    group.add(light);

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

  // 9. 3 Alien Shield Standup Targets along Left Wall (triggers OVERDRIVE 2X!)
  const targetCoords = [
    { x: -hw + 0.18, z: -hh * 0.32 },
    { x: -hw + 0.18, z: -hh * 0.10 },
    { x: -hw + 0.18, z: hh * 0.12 },
  ];
  for (const t of targetCoords) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xff2e93,
      emissive: 0xff2e93,
      emissiveIntensity: 0.72,
      roughness: 0.22,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.54, 0.80), mat);
    mesh.position.set(t.x, 0.27, t.z);
    mesh.castShadow = true;
    tableGroup.add(mesh);
    shieldTargets.push({ x: t.x, z: t.z, halfZ: 0.42, mat, hit: false, flash: 0 });
  }

  // 10. Glowing Plasma Slingshots above Bottom Paddles
  const slingSpecs = [
    { x1: -3.25, z1: hh * 0.36, x2: -2.05, z2: hh * 0.56, color: 0x2de872 },
    { x1: 3.25, z1: hh * 0.36, x2: 2.05, z2: hh * 0.56, color: 0x00d9ff },
  ];
  for (const s of slingSpecs) {
    const mat = new THREE.MeshStandardMaterial({
      color: s.color,
      emissive: s.color,
      emissiveIntensity: 0.75,
      roughness: 0.22,
    });
    addSegmentVisual(tableGroup, s.x1, s.z1, s.x2, s.z2, 0.15, 0.54, mat);
    slingshots.push({ ...s, r: 0.15, mat, flash: 0 });
  }

  // 11. Stainless Steel Funnel Guide Rails -> Bottom Paddles + Upper-Mid Flipper Feed Ramp!
  const flipperPivotX = 2.25;
  const flipperPivotZ = hh * 0.75;
  const midFlipperX = 3.55;
  const midFlipperZ = hh * 0.12;

  const guideRails = [
    { x1: -hw, z1: hh * 0.55, x2: -flipperPivotX, z2: flipperPivotZ },
    { x1: hw, z1: hh * 0.55, x2: flipperPivotX, z2: flipperPivotZ },
    // Short feed ramp into the higher mid flipper on the right wall!
    { x1: hw, z1: hh * 0.01, x2: midFlipperX, z2: midFlipperZ },
  ];
  for (const g of guideRails) {
    addSegmentVisual(tableGroup, g.x1, g.z1, g.x2, g.z2, 0.17, 0.62, railMaterial);
    wallSegments.push({ ...g, r: 0.17, bounce: 0.48 });
  }

  // 12. FLIPPERS: Bottom Left + Bottom Right + HIGHER MID FLIPPER (Right Side!)
  function createFlipper(side, pivotX, pivotZ, len, r) {
    const restAngle = side === -1 ? 0.46 : Math.PI - 0.46;
    const activeAngle = side === -1 ? -0.54 : Math.PI + 0.54;

    const pivotGroup = new THREE.Group();
    pivotGroup.position.set(pivotX, 0, pivotZ);

    const bolt = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.18, r * 1.18, 0.56, 22),
      chromeMaterial
    );
    bolt.position.y = 0.28;
    bolt.castShadow = true;
    pivotGroup.add(bolt);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(len, 0.44, r * 1.55),
      flipperBodyMaterial
    );
    body.position.set(len / 2, 0.24, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    pivotGroup.add(body);

    const accentStrip = new THREE.Mesh(
      new THREE.BoxGeometry(len * 0.86, 0.07, r * 0.55),
      flipperAccentMaterial
    );
    accentStrip.position.set(len * 0.5, 0.48, 0);
    pivotGroup.add(accentStrip);

    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.85, r * 0.85, 0.44, 16),
      flipperBodyMaterial
    );
    tip.position.set(len, 0.24, 0);
    tip.castShadow = true;
    pivotGroup.add(tip);

    pivotGroup.rotation.y = -restAngle;
    tableGroup.add(pivotGroup);

    return {
      side, // -1 = controlled by Left tap, +1 = controlled by Right tap
      pivotX,
      pivotZ,
      len,
      r,
      restAngle,
      activeAngle,
      angle: restAngle,
      omega: 0,
      pressed: false,
      group: pivotGroup,
    };
  }

  // Bottom Left & Right Paddles
  flippers.push(createFlipper(-1, -flipperPivotX, flipperPivotZ, 1.90, 0.20));
  flippers.push(createFlipper(1, flipperPivotX, flipperPivotZ, 1.90, 0.20));
  // Higher Mid Flipper (fires with Right paddle!)
  flippers.push(createFlipper(1, midFlipperX, midFlipperZ, 1.62, 0.18));

  // Dark drain well at bottom center
  const drainWell = new THREE.Mesh(
    new THREE.PlaneGeometry(2.9, 1.1),
    new THREE.MeshBasicMaterial({ color: 0x020408, transparent: true, opacity: 0.84 })
  );
  drainWell.rotation.x = -Math.PI / 2;
  drainWell.position.set(0, 0.003, hh - 0.35);
  tableGroup.add(drainWell);
}

buildPinballTable();

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);

  const prevH = activeHeight;
  computeBoardDimensions();
  if (Math.abs(activeHeight - prevH) > 0.1) {
    buildPinballTable();
    for (const b of balls) b.z = (b.z / prevH) * activeHeight;
  }
  updateOffAxisCamera(smoothEyeX, smoothEyeZ);
});

// Game State
const state = {
  phase: 'menu', // 'menu' | 'playing' | 'drained' | 'gameover'
  score: 0,
  best: Number(localStorage.getItem('cyberdragon_best') || 0),
  ballNum: 1,
  maxBalls: 3,
  multiplier: 1,
  overdriveTimer: 0,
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
    try { localStorage.setItem('cyberdragon_best', String(state.best)); } catch {}
  }
}

function resetTableTargets() {
  for (const r of rollovers) {
    r.lit = false;
    r.mat.emissiveIntensity = 0.45;
  }
  for (const t of shieldTargets) {
    t.hit = false;
    t.mat.color.setHex(0xff2e93);
    t.mat.emissive.setHex(0xff2e93);
    t.mat.emissiveIntensity = 0.72;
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
  clearAllBalls();
  const hh = activeHeight / 2;
  state.phase = 'playing';
  createBall({
    x: 3.55,
    z: -hh * 0.50,
    vx: -5.8 - Math.random() * 2.2,
    vz: -13.2 - Math.random() * 2.2,
    isMini: false,
  });
  drainOverlay.classList.add('hidden');
  sound.playFlipper(true);
}

// ============================================================================
// MULTI-TOUCH LOWER-CORNER PADDLE CONTROLS (Right also fires Upper-Mid Flipper!)
// ============================================================================
const activeLeftPointers = new Set();
const activeRightPointers = new Set();

function setSideFlippersPressed(side, pressed) {
  let playedSound = false;
  for (const f of flippers) {
    if (f.side !== side) continue;
    if (pressed && !f.pressed && !playedSound) {
      sound.playFlipper(true);
      playedSound = true;
    } else if (!pressed && f.pressed && !playedSound) {
      sound.playFlipper(false);
      playedSound = true;
    }
    f.pressed = pressed;
  }
  const zone = side === -1 ? leftFlipZone : rightFlipZone;
  zone.classList.toggle('active', pressed);
}

function bindFlipperZone(el, side, pointerSet) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sound.unlock();
    pointerSet.add(e.pointerId);
    el.setPointerCapture(e.pointerId);
    setSideFlippersPressed(side, true);
  });
  const release = (e) => {
    pointerSet.delete(e.pointerId);
    if (pointerSet.size === 0) setSideFlippersPressed(side, false);
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
}
bindFlipperZone(leftFlipZone, -1, activeLeftPointers);
bindFlipperZone(rightFlipZone, 1, activeRightPointers);

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'arrowleft' || k === 'a' || k === 'z') {
    sound.unlock();
    setSideFlippersPressed(-1, true);
  } else if (k === 'arrowright' || k === 'd' || k === '/') {
    sound.unlock();
    setSideFlippersPressed(1, true);
  } else if (k === ' ' || k === 'enter') {
    if (state.phase === 'drained') launchBall();
    else if (state.phase === 'gameover') startNewGame();
  }
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'arrowleft' || k === 'a' || k === 'z') setSideFlippersPressed(-1, false);
  else if (k === 'arrowright' || k === 'd' || k === '/') setSideFlippersPressed(1, false);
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

// ============================================================================
// HUNGRY-HUNGRY-HIPPO CYBER DRAGON AI & ANIMATION
// ============================================================================
function updateDragon(dt) {
  const hh = activeHeight / 2;
  if (dragon.cooldown > 0) dragon.cooldown -= dt;

  // Find nearest ball to stalk
  let nearestBall = null;
  let nearestDist = Infinity;
  const mouthBaseZ = dragon.baseZ + 1.0;
  for (const b of balls) {
    const d = Math.hypot(b.x - dragon.baseX, b.z - mouthBaseZ);
    if (d < nearestDist) {
      nearestDist = d;
      nearestBall = b;
    }
  }

  // Subtle cyber-eye head tracking toward nearest ball
  if (nearestBall && (dragon.mode === 'idle' || dragon.mode === 'lunging')) {
    const targetYaw = THREE.MathUtils.clamp((nearestBall.x - dragon.baseX) * 0.10, -0.34, 0.34);
    dragon.yaw += (targetYaw - dragon.yaw) * Math.min(1, dt * 8);
  } else {
    dragon.yaw += (0 - dragon.yaw) * Math.min(1, dt * 5);
  }

  if (dragon.mode === 'idle') {
    dragon.lunge += (0 - dragon.lunge) * Math.min(1, dt * 8);
    dragon.jawOpen += (0.14 - dragon.jawOpen) * Math.min(1, dt * 6);

    // Trigger Hungry-Hippo lunge when a ball enters the upper zone!
    if (nearestBall && dragon.cooldown <= 0 && nearestBall.z < -hh * 0.22 && Math.abs(nearestBall.x) < 2.6 && nearestBall.dragonCooldown <= 0) {
      dragon.mode = 'lunging';
      dragon.timer = 0;
    }
  } else if (dragon.mode === 'lunging') {
    dragon.lunge = Math.min(1.85, dragon.lunge + dt * 7.8);
    dragon.jawOpen = Math.min(1.0, dragon.jawOpen + dt * 6.5);
    if (dragon.lunge >= 1.80) {
      dragon.mode = 'chomping';
      dragon.timer = 0;
      sound.playDragonChomp();

      // Check if any ball is inside the dragon's jaws!
      const mouthX = dragon.baseX + Math.sin(dragon.yaw) * 1.1;
      const mouthZ = dragon.baseZ + 0.95 + dragon.lunge;
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        const dist = Math.hypot(b.x - mouthX, b.z - mouthZ);
        if (dist < 1.25 + b.r) {
          // CHOMPED!!
          dragon.eatenMini = b.isMini;
          removeBall(i);
          spawnSparks(mouthX, mouthZ, 0, 1, 24, 10.5, 'dragon');
          addScore(dragon.eatenMini ? 250 : 350);
          showCallout(dragon.eatenMini ? 'DRAGON SNACK +250!' : 'DRAGON CHOMP +350!');
          dragon.mode = 'chewing';
          dragon.timer = 0;
          break;
        }
      }
    }
  } else if (dragon.mode === 'chomping') {
    dragon.jawOpen = Math.max(0, dragon.jawOpen - dt * 11.0);
    dragon.timer += dt;
    if (dragon.timer > 0.22) {
      dragon.mode = 'retracting';
      dragon.cooldown = 1.15;
    }
  } else if (dragon.mode === 'chewing') {
    // Retract back to top wall while mechanically chomping/chewing the eaten ball!
    dragon.lunge = Math.max(0, dragon.lunge - dt * 4.5);
    dragon.timer += dt;
    dragon.jawOpen = 0.08 + Math.abs(Math.sin(dragon.timer * 18)) * 0.35;
    if (dragon.timer > 0.92) {
      dragon.mode = 'spitting';
      dragon.timer = 0;
      sound.playDragonSpit();

      // Spit the ball back out supercharged like fiery dragon breath!
      const spitX = dragon.baseX + (Math.random() - 0.5) * 0.4;
      const spitZ = dragon.baseZ + 1.45;
      const newBall = createBall({
        x: spitX,
        z: spitZ,
        vx: (Math.random() - 0.5) * 6.5,
        vz: 14.5 + Math.random() * 2.5,
        isMini: dragon.eatenMini && balls.length > 0, // if it was the last ball, spit back a full ball!
      });
      newBall.dragonCooldown = 1.4;
      spawnSparks(spitX, spitZ, 0, 1, 26, 12.0, 'dragon');
    }
  } else if (dragon.mode === 'spitting') {
    dragon.jawOpen = Math.min(0.95, dragon.jawOpen + dt * 10);
    dragon.timer += dt;
    if (dragon.timer > 0.28) {
      dragon.mode = 'retracting';
      dragon.cooldown = 1.4;
    }
  } else if (dragon.mode === 'retracting') {
    dragon.lunge = Math.max(0, dragon.lunge - dt * 5.2);
    dragon.jawOpen = Math.max(0.14, dragon.jawOpen - dt * 4.5);
    if (dragon.lunge <= 0.02) {
      dragon.lunge = 0;
      dragon.mode = 'idle';
    }
  }

  // Apply transforms to 3D Dragon meshes
  if (dragon.headGroup) {
    dragon.headGroup.position.z = 0.45 + dragon.lunge;
    dragon.headGroup.rotation.y = dragon.yaw;
  }
  if (dragon.neckGroup) {
    dragon.neckGroup.scale.z = 1.0 + dragon.lunge * 1.15;
  }
  if (dragon.upperSkull) {
    dragon.upperSkull.rotation.x = -dragon.jawOpen * 0.52;
  }
  if (dragon.lowerJaw) {
    dragon.lowerJaw.rotation.x = dragon.jawOpen * 0.42;
  }
  if (dragon.throatMat && dragon.mouthLight) {
    const activeGlow = (dragon.mode === 'chewing' || dragon.mode === 'spitting' || dragon.mode === 'lunging') ? 1.8 : 0.7;
    dragon.throatMat.emissiveIntensity = activeGlow;
    dragon.mouthLight.intensity = activeGlow * 1.8;
  }
}

// ============================================================================
// 8-SUBSTEP MULTI-BALL PINBALL PHYSICS WITH BLADE SLICING & METAL SPARKS
// ============================================================================
const ROLL_AXIS = new THREE.Vector3();
const ROLL_QUAT = new THREE.Quaternion();

function stepPhysics(dt) {
  // Update all 3 Flippers (Bottom Left, Bottom Right, Higher Mid Flipper)
  for (const f of flippers) {
    const target = f.pressed ? f.activeAngle : f.restAngle;
    const speed = f.pressed ? 29.0 : 17.5;
    const diff = target - f.angle;
    const maxStep = speed * dt;
    const prevAngle = f.angle;
    if (Math.abs(diff) <= maxStep) f.angle = target;
    else f.angle += Math.sign(diff) * maxStep;
    f.omega = (f.angle - prevAngle) / Math.max(dt, 1e-5);
    f.group.rotation.y = -f.angle;
  }

  if (state.phase !== 'playing') return;

  const hh = activeHeight / 2;
  const newlySliced = [];

  for (let bi = balls.length - 1; bi >= 0; bi--) {
    const b = balls[bi];
    const R = b.r;
    const hw = BOARD.width / 2 - R;

    if (b.sliceCooldown > 0) b.sliceCooldown -= dt;
    if (b.dragonCooldown > 0) b.dragonCooldown -= dt;

    // Classic sloped pinball gravity + gentle tilt nudge
    b.vx += state.tiltX * 6.5 * dt;
    b.vz += (12.2 + state.tiltZ * 3.0) * dt;

    const damping = Math.exp(-0.16 * dt);
    b.vx *= damping;
    b.vz *= damping;

    const speed = Math.hypot(b.vx, b.vz);
    const maxSpeed = 24.5;
    if (speed > maxSpeed) {
      b.vx = (b.vx / speed) * maxSpeed;
      b.vz = (b.vz / speed) * maxSpeed;
    }

    const prevX = b.x;
    const prevZ = b.z;
    b.x += b.vx * dt;
    b.z += b.vz * dt;

    // 1. Outer Titanium Cabinet Walls (sparks on hard hits!)
    const wallBounce = 0.66;
    if (b.x < -hw) {
      b.x = -hw;
      const imp = Math.abs(b.vx);
      if (imp > 1.2) sound.playWallHit(imp / 10);
      if (imp > 3.5) spawnSparks(-hw - R * 0.4, b.z, 1, 0, Math.min(16, Math.floor(imp * 1.3)), imp * 0.85, 'metal');
      b.vx = imp * wallBounce;
    } else if (b.x > hw) {
      b.x = hw;
      const imp = Math.abs(b.vx);
      if (imp > 1.2) sound.playWallHit(imp / 10);
      if (imp > 3.5) spawnSparks(hw + R * 0.4, b.z, -1, 0, Math.min(16, Math.floor(imp * 1.3)), imp * 0.85, 'metal');
      b.vx = -imp * wallBounce;
    }
    if (b.z < -(hh - R)) {
      b.z = -(hh - R);
      const imp = Math.abs(b.vz);
      if (imp > 1.2) sound.playWallHit(imp / 10);
      if (imp > 3.5) spawnSparks(b.x, -(hh - R * 0.4), 0, 1, Math.min(16, Math.floor(imp * 1.3)), imp * 0.85, 'metal');
      b.vz = imp * wallBounce;
    }

    // Drain check (remove this ball; lose life only when ALL balls drain & dragon isn't holding one!)
    if (b.z > hh + R * 0.45) {
      removeBall(bi);
      continue;
    }

    // 2. Dragon Skull Collision (when jaw is closed / not lunging to eat)
    if (dragon.mode === 'idle' || dragon.mode === 'retracting') {
      const dx = b.x - dragon.baseX;
      const dz = b.z - (dragon.baseZ + 0.85 + dragon.lunge);
      const dist = Math.hypot(dx, dz);
      const dragonR = 0.78;
      if (dist < R + dragonR && dist > 1e-6) {
        const nx = dx / dist;
        const nz = dz / dist;
        b.x = dragon.baseX + nx * (R + dragonR + 0.01);
        b.z = (dragon.baseZ + 0.85 + dragon.lunge) + nz * (R + dragonR + 0.01);
        const vn = b.vx * nx + b.vz * nz;
        if (vn < 0) {
          const kick = Math.max(11.0, -vn * 1.2);
          b.vx += nx * (kick - vn);
          b.vz += nz * (kick - vn);
          spawnSparks(b.x - nx * R, b.z - nz * R, nx, nz, 16, 9.5, 'dragon');
          addScore(150);
          sound.playWallHit(0.9);
        }
      }
    }

    // 3. SPINNING BLADE BUMPER -> SLICES FULL BALLS INTO 2 LITTLE BALLS!
    if (bladeBumper) {
      const dx = b.x - bladeBumper.x;
      const dz = b.z - bladeBumper.z;
      const dist = Math.hypot(dx, dz);
      const minDist = R + bladeBumper.r;
      if (dist < minDist && dist > 1e-6) {
        const nx = dx / dist;
        const nz = dz / dist;
        bladeBumper.flash = 1.0;

        if (!b.isMini && b.sliceCooldown <= 0 && balls.length + newlySliced.length < MAX_BALLS) {
          // SLICE FULL BALL INTO TWO LITTLE CHROME BALLS!!
          sound.playBladeSlice();
          addScore(200);
          showCallout('BALL SLICED!');
          spawnSparks(bladeBumper.x + nx * bladeBumper.r, bladeBumper.z + nz * bladeBumper.r, nx, nz, 28, 12.5, 'metal');

          const baseAngle = Math.atan2(nz, nx);
          const launchSpd = Math.max(12.5, Math.hypot(b.vx, b.vz) * 1.05);
          const a1 = baseAngle + 0.52;
          const a2 = baseAngle - 0.52;

          // Shrink current ball into mini-ball #1
          b.isMini = true;
          b.r = BOARD.miniBallRadius;
          b.mass = 0.35;
          b.sliceCooldown = 0.7;
          b.mesh.geometry = miniBallGeo;
          b.shadow.scale.set(b.r * 2.85, b.r * 2.85, 1);
          b.x = bladeBumper.x + Math.cos(a1) * (bladeBumper.r + b.r + 0.08);
          b.z = bladeBumper.z + Math.sin(a1) * (bladeBumper.r + b.r + 0.08);
          b.y = b.r;
          b.vx = Math.cos(a1) * launchSpd;
          b.vz = Math.sin(a1) * launchSpd;

          // Queue mini-ball #2
          newlySliced.push({
            x: bladeBumper.x + Math.cos(a2) * (bladeBumper.r + b.r + 0.08),
            z: bladeBumper.z + Math.sin(a2) * (bladeBumper.r + b.r + 0.08),
            vx: Math.cos(a2) * launchSpd,
            vz: Math.sin(a2) * launchSpd,
            isMini: true,
          });
        } else {
          // Mini ball ricochets off the spinning saw blade with sparks!
          b.x = bladeBumper.x + nx * (minDist + 0.02);
          b.z = bladeBumper.z + nz * (minDist + 0.02);
          const kickSpd = Math.max(14.0, Math.hypot(b.vx, b.vz) * 1.1);
          b.vx = nx * kickSpd;
          b.vz = nz * kickSpd;
          spawnSparks(bladeBumper.x + nx * bladeBumper.r, bladeBumper.z + nz * bladeBumper.r, nx, nz, 18, 10.5, 'metal');
          addScore(100);
          sound.playBladeSlice();
        }
      }
    }

    // 4. Stainless Steel Guide Rails & Arch Deflectors
    for (const seg of wallSegments) {
      const cp = closestPointOnSegment(b.x, b.z, seg.x1, seg.z1, seg.x2, seg.z2);
      const dx = b.x - cp.x;
      const dz = b.z - cp.z;
      const dist = Math.hypot(dx, dz);
      const minDist = R + seg.r;
      if (dist < minDist && dist > 1e-6) {
        const nx = dx / dist;
        const nz = dz / dist;
        b.x += nx * (minDist - dist);
        b.z += nz * (minDist - dist);
        const vn = b.vx * nx + b.vz * nz;
        if (vn < 0) {
          const imp = -vn;
          if (imp > 1.1) sound.playWallHit(imp / 9);
          if (imp > 2.6) spawnSparks(cp.x + nx * seg.r, cp.z + nz * seg.r, nx, nz, Math.min(18, Math.floor(imp * 1.5)), imp * 0.9, 'metal');
          b.vx -= (1 + seg.bounce) * vn * nx;
          b.vz -= (1 + seg.bounce) * vn * nz;
        }
      }
    }

    // 5. Alien Shield Standup Targets
    for (const t of shieldTargets) {
      const dx = b.x - t.x;
      const dz = Math.max(-t.halfZ, Math.min(t.halfZ, b.z - t.z));
      const nearZ = t.z + dz;
      const dist = Math.hypot(dx, b.z - nearZ);
      if (dist < R + 0.14) {
        t.flash = 1.0;
        spawnSparks(t.x, nearZ, Math.sign(dx) || 1, 0, 12, 8.0, 'metal');
        if (!t.hit) {
          t.hit = true;
          t.mat.color.setHex(0x2de872);
          t.mat.emissive.setHex(0x2de872);
          t.mat.emissiveIntensity = 1.6;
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
            for (const bp of bumpers) bp.flash = 1.0;
            setTimeout(() => {
              for (const st of shieldTargets) {
                st.hit = false;
                st.mat.color.setHex(0xff2e93);
                st.mat.emissive.setHex(0xff2e93);
                st.mat.emissiveIntensity = 0.72;
              }
            }, 1200);
          }
        }
      }
    }

    // 6. Glowing Plasma Slingshots
    for (const s of slingshots) {
      const cp = closestPointOnSegment(b.x, b.z, s.x1, s.z1, s.x2, s.z2);
      const dx = b.x - cp.x;
      const dz = b.z - cp.z;
      const dist = Math.hypot(dx, dz);
      const minDist = R + s.r;
      if (dist < minDist && dist > 1e-6) {
        const nx = dx / dist;
        const nz = dz / dist;
        b.x += nx * (minDist - dist);
        b.z += nz * (minDist - dist);
        const vn = b.vx * nx + b.vz * nz;
        if (vn < 0) {
          const kick = Math.max(13.0, -vn * 1.45);
          b.vx += nx * (kick - vn);
          b.vz += nz * (kick - vn);
          s.flash = 1.0;
          spawnSparks(cp.x + nx * s.r, cp.z + nz * s.r, nx, nz, 15, 9.5, 'metal');
          addScore(75);
          sound.playSlingshot();
        }
      }
    }

    // 7. UFO Pop Bumpers
    for (const bp of bumpers) {
      const dx = b.x - bp.x;
      const dz = b.z - bp.z;
      const dist = Math.hypot(dx, dz);
      const minDist = R + bp.r;
      if (dist < minDist && dist > 1e-6) {
        const nx = dx / dist;
        const nz = dz / dist;
        b.x = bp.x + nx * (minDist + 0.01);
        b.z = bp.z + nz * (minDist + 0.01);
        const kickSpeed = Math.max(14.5, Math.hypot(b.vx, b.vz) * 1.12);
        b.vx = nx * kickSpeed;
        b.vz = nz * kickSpeed;
        bp.flash = 1.0;
        spawnSparks(bp.x + nx * bp.r, bp.z + nz * bp.r, nx, nz, 20, 11.0, 'metal');
        addScore(bp.points);
        sound.playUFOBumper(bp.pitch);
      }
    }

    // 8. All 3 Flippers (Bottom Left, Bottom Right, Higher Mid Flipper)
    for (const f of flippers) {
      const x1 = f.pivotX;
      const z1 = f.pivotZ;
      const x2 = x1 + Math.cos(f.angle) * f.len;
      const z2 = z1 + Math.sin(f.angle) * f.len;

      const cp = closestPointOnSegment(b.x, b.z, x1, z1, x2, z2);
      const dx = b.x - cp.x;
      const dz = b.z - cp.z;
      const dist = Math.hypot(dx, dz);
      const minDist = R + f.r;

      if (dist < minDist && dist > 1e-6) {
        const nx = dx / dist;
        const nz = dz / dist;
        b.x += nx * (minDist - dist + 0.005);
        b.z += nz * (minDist - dist + 0.005);

        const rx = cp.x - x1;
        const rz = cp.z - z1;
        const vFlipX = -f.omega * rz;
        const vFlipZ = f.omega * rx;

        const relVx = b.vx - vFlipX;
        const relVz = b.vz - vFlipZ;
        const relVn = relVx * nx + relVz * nz;

        if (relVn < 0) {
          const restitution = Math.abs(f.omega) > 2.0 ? 0.8 : 0.42;
          b.vx -= (1 + restitution) * relVn * nx;
          b.vz -= (1 + restitution) * relVn * nz;

          const flippingUp = (f.side === -1 && f.omega < -4) || (f.side === 1 && f.omega > 4);
          if (flippingUp) {
            const lever = 0.55 + cp.t * 0.85;
            b.vx += nx * 5.0 * lever;
            b.vz += nz * 6.2 * lever - 2.6 * lever;
            spawnSparks(cp.x + nx * f.r, cp.z + nz * f.r, nx, nz, 12, 9.0, 'metal');
            sound.playWallHit(0.9);
          }
        }
      }
    }

    // 9. Warp Rollover Lanes
    for (const r of rollovers) {
      if (r.cooldown > 0) r.cooldown -= dt;
      const dist = Math.hypot(b.x - r.x, b.z - r.z);
      if (dist < r.r && r.cooldown <= 0) {
        r.cooldown = 0.45;
        if (!r.lit) {
          r.lit = true;
          r.mat.emissiveIntensity = 1.9;
          addScore(50);
          sound.playRollover();

          if (rollovers.every((lane) => lane.lit)) {
            addScore(500);
            sound.playBonus();
            showCallout('WARP BONUS +500!');
            for (const bp of bumpers) bp.flash = 1.0;
            setTimeout(() => {
              for (const lane of rollovers) {
                lane.lit = false;
                lane.mat.emissiveIntensity = 0.45;
              }
            }, 950);
          }
        }
      }
    }

    // Physical roll rotation
    const moveX = b.x - prevX;
    const moveZ = b.z - prevZ;
    const moveDist = Math.hypot(moveX, moveZ);
    if (moveDist > 1e-5) {
      ROLL_AXIS.set(moveZ, 0, -moveX).normalize();
      ROLL_QUAT.setFromAxisAngle(ROLL_AXIS, -moveDist / R);
      b.mesh.quaternion.premultiply(ROLL_QUAT);
    }
  }

  // Spawn any newly sliced mini-balls
  for (const nb of newlySliced) createBall(nb);

  // 10. Elastic Ball-vs-Ball Chrome Collisions (with sparks!)
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i];
      const b = balls[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      const minDist = a.r + b.r;
      if (dist < minDist && dist > 1e-6) {
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minDist - dist;
        const totalMass = a.mass + b.mass;
        a.x -= nx * overlap * (b.mass / totalMass);
        a.z -= nz * overlap * (b.mass / totalMass);
        b.x += nx * overlap * (a.mass / totalMass);
        b.z += nz * overlap * (a.mass / totalMass);

        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const velAlongNormal = rvx * nx + rvz * nz;
        if (velAlongNormal < 0) {
          const e = 0.88;
          const impulse = (-(1 + e) * velAlongNormal) / (1 / a.mass + 1 / b.mass);
          a.vx -= (impulse / a.mass) * nx;
          a.vz -= (impulse / a.mass) * nz;
          b.vx += (impulse / b.mass) * nx;
          b.vz += (impulse / b.mass) * nz;
          if (-velAlongNormal > 2.2) {
            spawnSparks((a.x + b.x) / 2, (a.z + b.z) / 2, nx, nz, 10, -velAlongNormal * 0.8, 'metal');
            sound.playWallHit(Math.min(1, -velAlongNormal / 10));
          }
        }
      }
    }
  }

  // Check if ALL balls have drained (and dragon isn't currently chewing one!)
  if (balls.length === 0 && dragon.mode !== 'chewing') {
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
  }
}

// Dynamic Lights, Spinning Blade & Overdrive Decay
function updateArcadeLights(nowMs, dt) {
  if (state.overdriveTimer > 0) {
    state.overdriveTimer = Math.max(0, state.overdriveTimer - dt);
    if (state.overdriveTimer === 0) {
      state.multiplier = 1;
      multPillEl.classList.add('hidden');
    }
  }

  const pulse = Math.sin(nowMs * 0.005) * 0.5 + 0.5;
  const overdriveBoost = state.overdriveTimer > 0 ? 0.6 : 0;

  if (bladeBumper) {
    if (bladeBumper.flash > 0) bladeBumper.flash = Math.max(0, bladeBumper.flash - dt * 4.5);
    bladeBumper.spinner.rotation.y += dt * (7.5 + bladeBumper.flash * 14.0);
    bladeBumper.edgeMat.emissiveIntensity = 0.85 + bladeBumper.flash * 2.5;
  }

  if (coreRingMat) {
    coreRingMat.emissiveIntensity = 0.45 + pulse * 0.45 + overdriveBoost;
  }
  for (let i = 0; i < sideStripMats.length; i++) {
    const wave = Math.sin(nowMs * 0.004 + i * Math.PI) * 0.5 + 0.5;
    sideStripMats[i].emissiveIntensity = 0.55 + wave * 0.35 + overdriveBoost * 0.5;
  }

  for (const b of bumpers) {
    if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4.8);
    const pop = 1 + b.flash * 0.15;
    b.group.scale.set(pop, 1 + b.flash * 0.12, pop);
    b.glowMat.emissiveIntensity = 0.65 + pulse * 0.2 + b.flash * 2.6 + overdriveBoost * 0.4;
    if (b.light) b.light.intensity = 1.1 + pulse * 0.3 + b.flash * 5.2 + overdriveBoost * 0.8;
  }

  for (const s of slingshots) {
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt * 5.0);
    s.mat.emissiveIntensity = 0.7 + s.flash * 2.2;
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
  leftFlipZone.classList.remove('hidden');
  rightFlipZone.classList.remove('hidden');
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

  // Sync all multi-ball meshes & shadows
  for (const b of balls) {
    b.mesh.position.set(b.x, b.y, b.z);
    b.shadow.position.set(b.x, 0.008, b.z);
  }

  updateDragon(frameDt);

  const targetEyeX = -state.tiltX * 2.8;
  const targetEyeZ = -state.tiltZ * 2.8;
  smoothEyeX += (targetEyeX - smoothEyeX) * 0.14;
  smoothEyeZ += (targetEyeZ - smoothEyeZ) * 0.14;
  updateOffAxisCamera(smoothEyeX, smoothEyeZ);

  updateSparks(frameDt);
  updateArcadeLights(now, frameDt);
  composer.render();
}

requestAnimationFrame(animate);
