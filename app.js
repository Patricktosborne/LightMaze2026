import * as THREE from 'three';
import { BOARD, LEVELS } from './levels.js';
import { createWoodTextures, createContactShadowTexture, createWallAOTexture, createBrushedAluminumTextures } from './textures.js';
import { SoundEngine } from './audio.js';
import { RoomLightSensor } from './roomLight.js';

// DOM Elements
const container = document.getElementById('canvas-container');
const hudEl = document.getElementById('hud');
const levelBtn = document.getElementById('level-btn');
const timerEl = document.getElementById('timer');
const camBtn = document.getElementById('cam-btn');
const camLabel = document.getElementById('cam-label');
const lightDot = document.getElementById('light-dot');
const calBtn = document.getElementById('cal-btn');
const startOverlay = document.getElementById('start-overlay');
const startBtn = document.getElementById('start-btn');
const useCameraCheck = document.getElementById('use-camera-check');
const holeOverlay = document.getElementById('hole-overlay');
const winOverlay = document.getElementById('win-overlay');
const winTimeEl = document.getElementById('win-time');
const winSubEl = document.getElementById('win-sub');
const replayBtn = document.getElementById('replay-btn');
const nextBtn = document.getElementById('next-btn');
const videoEl = document.getElementById('room-video');

const sound = new SoundEngine();
const roomLight = new RoomLightSensor(videoEl);

// Dynamic board dimensions (adapts height to fill portrait phone screens edge-to-edge)
const BASE_HEIGHT = BOARD.height; // 15.0
const FRAME_W = 0.42;
let activeHeight = BASE_HEIGHT;
let scaleZ = 1.0;

function computeBoardDimensions() {
  const aspect = window.innerWidth / window.innerHeight;
  const totalW = BOARD.width + FRAME_W * 2;
  if (aspect < 0.82) {
    // Portrait phone: match the exact screen aspect ratio so the wooden frame hugs all 4 edges
    const targetTotalH = totalW / aspect;
    activeHeight = Math.max(12.0, Math.min(26.0, targetTotalH - FRAME_W * 2));
  } else {
    activeHeight = BASE_HEIGHT;
  }
  scaleZ = activeHeight / BASE_HEIGHT;
}
computeBoardDimensions();

// Renderer Setup
const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.86;
container.appendChild(renderer.domElement);

// Scene & Off-Axis Camera (strictly top-down orientation -> NEVER rotates compared to screen)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x16100c);

const CAM_Y = 20.0;
const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 80);
camera.rotation.set(-Math.PI / 2, 0, 0); // +X right, +Y up (-Z world), -Z forward (-Y world)

let smoothEyeX = 0;
let smoothEyeZ = 0;

/**
 * Off-axis asymmetric frustum projection:
 * Pins the outer wooden frame's top rim strictly to the 4 edges of the screen
 * while shifting the virtual eye position with tilt for dramatic 3D box parallax
 * and zero screen rotation.
 */
function updateOffAxisCamera(eyeX, eyeZ) {
  const aspect = window.innerWidth / window.innerHeight;
  const halfOuterW = BOARD.width / 2 + FRAME_W;
  const halfOuterH = activeHeight / 2 + FRAME_W;

  let viewHalfW;
  let viewHalfH;
  if (aspect <= halfOuterW / halfOuterH) {
    viewHalfW = halfOuterW;
    viewHalfH = halfOuterW / aspect;
  } else {
    viewHalfH = halfOuterH;
    viewHalfW = halfOuterH * aspect;
  }

  const rimY = BOARD.frameHeight;
  const distToRim = CAM_Y - rimY;
  const near = camera.near;
  const far = camera.far;
  const scale = near / distToRim;

  const left = (-viewHalfW - eyeX) * scale;
  const right = (viewHalfW - eyeX) * scale;
  const top = (viewHalfH + eyeZ) * scale;
  const bottom = (-viewHalfH + eyeZ) * scale;

  camera.position.set(eyeX, CAM_Y, eyeZ);
  camera.rotation.set(-Math.PI / 2, 0, 0);
  camera.projectionMatrix.makePerspective(left, right, top, bottom, near, far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
updateOffAxisCamera(0, 0);

// Environment Map (Studio fallback + live room-camera reflection)
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();

function createStudioEnvMap() {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x201812);

  const softbox = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({ color: 0xfff5e4, side: THREE.DoubleSide })
  );
  softbox.position.set(-3, 9, -2);
  softbox.lookAt(0, 0, 0);
  envScene.add(softbox);

  const windowLight = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 12),
    new THREE.MeshBasicMaterial({ color: 0xd8ecff, side: THREE.DoubleSide })
  );
  windowLight.position.set(10, 4, 3);
  windowLight.lookAt(0, 0, 0);
  envScene.add(windowLight);

  const rim = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 6),
    new THREE.MeshBasicMaterial({ color: 0xffc88a, side: THREE.DoubleSide })
  );
  rim.position.set(-8, 3, 8);
  rim.lookAt(0, 0, 0);
  envScene.add(rim);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.MeshBasicMaterial({ color: 0x7a4e2a, side: THREE.DoubleSide })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4;
  envScene.add(floor);

  return pmremGenerator.fromScene(envScene, 0.04);
}

const studioEnvRT = createStudioEnvMap();
let liveEnvRT = null;
scene.environment = studioEnvRT.texture;

// Lights
const hemiLight = new THREE.HemisphereLight(0xffe8cc, 0x2a180c, 0.28);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff0dd, 1.35);
keyLight.position.set(-5.5, 14, -6.5);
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
keyLight.shadow.radius = 6.5;
keyLight.shadow.blurSamples = 14;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xcfe4ff, 0.18);
fillLight.position.set(8, 9, 7);
scene.add(fillLight);

// Brushed Aluminum Rough Metallic Mirror Board (live blurred camera reflection + brushed grain)
const brushedAluminum = createBrushedAluminumTextures(512);
brushedAluminum.fallbackMap.repeat.set(0.14, 0.14);
brushedAluminum.bumpMap.repeat.set(0.18, 0.18);
brushedAluminum.roughnessMap.repeat.set(0.18, 0.18);
roomLight.setGrainOverlay(brushedAluminum.grainCanvas);

const deckMaterial = new THREE.MeshPhysicalMaterial({
  map: brushedAluminum.fallbackMap,
  bumpMap: brushedAluminum.bumpMap,
  bumpScale: 0.016,
  roughnessMap: brushedAluminum.roughnessMap,
  roughness: 1.0,
  metalness: 0.42,
  clearcoat: 0.42,
  clearcoatRoughnessMap: brushedAluminum.roughnessMap,
  clearcoatRoughness: 0.72,
  envMapIntensity: 1.45,
});

function syncMirrorUVs(tiltX = 0, tiltZ = 0) {
  roomLight.mirrorTexture.repeat.set(1 / BOARD.width, 1 / activeHeight);
  roomLight.mirrorTexture.offset.set(0.5 - tiltX * 0.06, 0.5 + tiltZ * 0.06);
}
syncMirrorUVs(0, 0);

const walnutWood = createWoodTextures({
  baseColor: [112, 68, 34],
  grainColor: [74, 40, 18],
  darkRing: [44, 22, 10],
  size: 512,
  grainScaleX: 14,
  grainScaleY: 3.0,
  seed: 7.4,
});

const wallMaterial = new THREE.MeshPhysicalMaterial({
  map: walnutWood.map,
  bumpMap: walnutWood.bumpMap,
  bumpScale: 0.028,
  roughnessMap: walnutWood.roughnessMap,
  roughness: 1.0,
  metalness: 0.04,
  clearcoat: 0.25,
  clearcoatRoughnessMap: walnutWood.roughnessMap,
  clearcoatRoughness: 0.85,
  envMapIntensity: 1.45,
  vertexColors: true,
});

// Ambient Occlusion material for wall-to-deck & frame-to-deck crevices
const wallAOMaterial = new THREE.MeshBasicMaterial({
  map: createWallAOTexture(),
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
});

/**
 * Adds baked vertical Ambient Occlusion via vertex colors to wall/frame boxes
 * so the bottom crevice meeting the wooden deck is naturally darkened.
 */
function applyVerticalAO(geo, bottomShade = 0.52) {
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

/**
 * Adds soft floor Ambient Occlusion strips around all 4 sides of a rectangular wall.
 */
function addWallFloorAO(parent, cx, cz, w, d, aoSpread = 0.38) {
  const y = 0.004;
  // +X side (U=0 at wall, U=1 outward)
  const rightStrip = new THREE.Mesh(new THREE.PlaneGeometry(aoSpread, d + aoSpread * 0.6), wallAOMaterial);
  rightStrip.rotation.x = -Math.PI / 2;
  rightStrip.position.set(cx + w / 2 + aoSpread / 2, y, cz);
  parent.add(rightStrip);

  // -X side
  const leftStrip = new THREE.Mesh(new THREE.PlaneGeometry(aoSpread, d + aoSpread * 0.6), wallAOMaterial);
  leftStrip.rotation.x = -Math.PI / 2;
  leftStrip.rotation.z = Math.PI;
  leftStrip.position.set(cx - w / 2 - aoSpread / 2, y, cz);
  parent.add(leftStrip);

  // +Z side
  const botStrip = new THREE.Mesh(new THREE.PlaneGeometry(aoSpread, w + aoSpread * 0.6), wallAOMaterial);
  botStrip.rotation.x = -Math.PI / 2;
  botStrip.rotation.z = -Math.PI / 2;
  botStrip.position.set(cx, y, cz + d / 2 + aoSpread / 2);
  parent.add(botStrip);

  // -Z side
  const topStrip = new THREE.Mesh(new THREE.PlaneGeometry(aoSpread, w + aoSpread * 0.6), wallAOMaterial);
  topStrip.rotation.x = -Math.PI / 2;
  topStrip.rotation.z = Math.PI / 2;
  topStrip.position.set(cx, y, cz - d / 2 - aoSpread / 2);
  parent.add(topStrip);
}

const holeInteriorMaterial = new THREE.MeshStandardMaterial({
  color: 0x1b1e22,
  roughness: 0.55,
  metalness: 0.5,
});

const brassMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xe6b85c,
  metalness: 0.92,
  roughness: 0.2,
  clearcoat: 0.7,
});

// Silver Chrome Marble
const marbleMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xf6f8fb,
  metalness: 1.0,
  roughness: 0.035,
  clearcoat: 1.0,
  clearcoatRoughness: 0.025,
  envMapIntensity: 1.65,
});

const marbleMesh = new THREE.Mesh(
  new THREE.SphereGeometry(BOARD.marbleRadius, 40, 32),
  marbleMaterial
);
marbleMesh.castShadow = true;
marbleMesh.receiveShadow = true;
scene.add(marbleMesh);

// Grounded Contact Shadow under the marble
const contactShadowMat = new THREE.MeshBasicMaterial({
  map: createContactShadowTexture(),
  transparent: true,
  depthWrite: false,
  opacity: 0.8,
});
const contactShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(BOARD.marbleRadius * 2.8, BOARD.marbleRadius * 2.8),
  contactShadowMat
);
contactShadow.rotation.x = -Math.PI / 2;
contactShadow.position.y = 0.008;
scene.add(contactShadow);

// Outer Wooden Frame & Sub-Box (rebuilt cleanly on resize)
let frameGroup = new THREE.Group();
scene.add(frameGroup);

function disposeGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
  });
  scene.remove(group);
}

function buildOuterFrame() {
  disposeGroup(frameGroup);
  frameGroup = new THREE.Group();
  scene.add(frameGroup);

  const fw = FRAME_W;
  const fh = BOARD.frameHeight;
  const hw = BOARD.width / 2;
  const hh = activeHeight / 2;
  const baseY = -BOARD.thickness;
  const totalH = fh + BOARD.thickness;

  // Top & Bottom rails
  const tbGeo = applyVerticalAO(new THREE.BoxGeometry(BOARD.width + fw * 2, totalH, fw), 0.5);
  const topRail = new THREE.Mesh(tbGeo, wallMaterial);
  topRail.position.set(0, baseY + totalH / 2, -(hh + fw / 2));
  topRail.castShadow = true;
  topRail.receiveShadow = true;
  frameGroup.add(topRail);

  const botRail = new THREE.Mesh(tbGeo, wallMaterial);
  botRail.position.set(0, baseY + totalH / 2, hh + fw / 2);
  botRail.castShadow = true;
  botRail.receiveShadow = true;
  frameGroup.add(botRail);

  // Left & Right rails
  const lrGeo = applyVerticalAO(new THREE.BoxGeometry(fw, totalH, activeHeight), 0.5);
  const leftRail = new THREE.Mesh(lrGeo, wallMaterial);
  leftRail.position.set(-(hw + fw / 2), baseY + totalH / 2, 0);
  leftRail.castShadow = true;
  leftRail.receiveShadow = true;
  frameGroup.add(leftRail);

  const rightRail = new THREE.Mesh(lrGeo, wallMaterial);
  rightRail.position.set(hw + fw / 2, baseY + totalH / 2, 0);
  rightRail.castShadow = true;
  rightRail.receiveShadow = true;
  frameGroup.add(rightRail);

  // Inner perimeter Ambient Occlusion along all 4 outer wooden rails
  const frameAO = 0.55;
  const aoY = 0.004;
  const topAO = new THREE.Mesh(new THREE.PlaneGeometry(frameAO, BOARD.width), wallAOMaterial);
  topAO.rotation.x = -Math.PI / 2;
  topAO.rotation.z = -Math.PI / 2;
  topAO.position.set(0, aoY, -hh + frameAO / 2);
  frameGroup.add(topAO);

  const botAO = new THREE.Mesh(new THREE.PlaneGeometry(frameAO, BOARD.width), wallAOMaterial);
  botAO.rotation.x = -Math.PI / 2;
  botAO.rotation.z = Math.PI / 2;
  botAO.position.set(0, aoY, hh - frameAO / 2);
  frameGroup.add(botAO);

  const leftAO = new THREE.Mesh(new THREE.PlaneGeometry(frameAO, activeHeight), wallAOMaterial);
  leftAO.rotation.x = -Math.PI / 2;
  leftAO.position.set(-hw + frameAO / 2, aoY, 0);
  frameGroup.add(leftAO);

  const rightAO = new THREE.Mesh(new THREE.PlaneGeometry(frameAO, activeHeight), wallAOMaterial);
  rightAO.rotation.x = -Math.PI / 2;
  rightAO.rotation.z = Math.PI;
  rightAO.position.set(hw - frameAO / 2, aoY, 0);
  frameGroup.add(rightAO);

  // Dark recessed cavity beneath the board so holes look genuinely deep
  const cavity = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD.width + 0.4, activeHeight + 0.4),
    new THREE.MeshStandardMaterial({ color: 0x090604, roughness: 0.95 })
  );
  cavity.rotation.x = -Math.PI / 2;
  cavity.position.y = -BOARD.thickness - 0.65;
  frameGroup.add(cavity);
}
buildOuterFrame();

// Level Geometry Container (scaled vertically to fill screen cleanly)
let levelGroup = new THREE.Group();
scene.add(levelGroup);
let currentLevelIndex = 0;
let activeLevel = null;
let goalRingMesh = null;

function buildScaledLevel(rawLevel) {
  return {
    name: rawLevel.name,
    subtitle: rawLevel.subtitle,
    start: { x: rawLevel.start.x, z: rawLevel.start.z * scaleZ },
    goal: { x: rawLevel.goal.x, z: rawLevel.goal.z * scaleZ },
    walls: rawLevel.walls.map((w) => ({
      x: w.x,
      z: w.z * scaleZ,
      w: w.w,
      // Stretch vertical walls proportionally; keep horizontal wall thickness constant
      d: w.d > w.w ? w.d * scaleZ : w.d,
    })),
    holes: rawLevel.holes.map((h) => ({
      x: h.x,
      z: h.z * scaleZ,
    })),
  };
}

function loadLevel(index) {
  currentLevelIndex = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
  activeLevel = buildScaledLevel(LEVELS[currentLevelIndex]);
  levelBtn.textContent = activeLevel.name;

  disposeGroup(levelGroup);
  levelGroup = new THREE.Group();
  scene.add(levelGroup);

  // 1. Extruded Wooden Board with Real Physical Holes
  const hw = BOARD.width / 2;
  const hh = activeHeight / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  for (const h of activeLevel.holes) {
    const holePath = new THREE.Path();
    holePath.absarc(h.x, -h.z, BOARD.holeRadius, 0, Math.PI * 2, true);
    shape.holes.push(holePath);
  }

  const deckGeo = new THREE.ExtrudeGeometry(shape, {
    depth: BOARD.thickness,
    bevelEnabled: false,
    curveSegments: 28,
  });
  const deckMesh = new THREE.Mesh(deckGeo, [deckMaterial, holeInteriorMaterial]);
  deckMesh.rotation.x = -Math.PI / 2;
  deckMesh.position.y = -BOARD.thickness;
  deckMesh.receiveShadow = true;
  levelGroup.add(deckMesh);

  // 2. Subtle dark chamfer rims around each hole
  const rimGeo = new THREE.TorusGeometry(BOARD.holeRadius + 0.015, 0.028, 10, 32);
  for (const h of activeLevel.holes) {
    const rim = new THREE.Mesh(rimGeo, holeInteriorMaterial);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(h.x, 0.002, h.z);
    rim.receiveShadow = true;
    levelGroup.add(rim);
  }

  // 3. Wooden Maze Walls with vertical vertex AO + floor crevice AO skirts
  const wallH = BOARD.wallHeight + 0.14;
  for (const w of activeLevel.walls) {
    const geo = applyVerticalAO(new THREE.BoxGeometry(w.w, wallH, w.d), 0.54);
    const mesh = new THREE.Mesh(geo, wallMaterial);
    mesh.position.set(w.x, wallH / 2, w.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    levelGroup.add(mesh);

    addWallFloorAO(levelGroup, w.x, w.z, w.w, w.d, 0.36);
  }

  // 4. Start Corner Inlay Ring
  const startRing = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.52, 32),
    new THREE.MeshStandardMaterial({
      color: 0x7c5634,
      roughness: 0.65,
      side: THREE.DoubleSide,
    })
  );
  startRing.rotation.x = -Math.PI / 2;
  startRing.position.set(activeLevel.start.x, 0.006, activeLevel.start.z);
  levelGroup.add(startRing);

  // 5. Brass Goal Ring & Recessed Dish
  goalRingMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.055, 14, 36),
    brassMaterial
  );
  goalRingMesh.rotation.x = Math.PI / 2;
  goalRingMesh.position.set(activeLevel.goal.x, 0.025, activeLevel.goal.z);
  goalRingMesh.castShadow = true;
  levelGroup.add(goalRingMesh);

  const goalCenter = new THREE.Mesh(
    new THREE.CircleGeometry(0.44, 32),
    new THREE.MeshStandardMaterial({
      color: 0x3b2612,
      roughness: 0.4,
      metalness: 0.25,
    })
  );
  goalCenter.rotation.x = -Math.PI / 2;
  goalCenter.position.set(activeLevel.goal.x, 0.005, activeLevel.goal.z);
  levelGroup.add(goalCenter);
}

// Handle Viewport Resizes (e.g. Safari URL bar show/hide)
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  const prevScaleZ = scaleZ;
  computeBoardDimensions();
  if (Math.abs(scaleZ - prevScaleZ) > 0.01) {
    buildOuterFrame();
    loadLevel(currentLevelIndex);
    state.z = (state.z / prevScaleZ) * scaleZ;
  }
  syncMirrorUVs(state.tiltX, state.tiltZ);
  updateOffAxisCamera(smoothEyeX, smoothEyeZ);
});

// Game & Physics State
const state = {
  phase: 'menu', // 'menu' | 'dropping' | 'playing' | 'falling' | 'in_hole' | 'won'
  x: 0,
  y: BOARD.marbleRadius,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  elapsed: 0,
  fallingHole: null,
  tiltX: 0,
  tiltZ: 0,
  hasDeviceTilt: false,
  rawBeta: 0,
  rawGamma: 0,
  zeroBeta: 20,
  zeroGamma: 0,
  needsAutoZero: true,
};

function dropMarbleAtStart() {
  state.phase = 'dropping';
  state.x = activeLevel.start.x;
  state.z = activeLevel.start.z;
  state.y = 3.2;
  state.vx = 0;
  state.vy = 0;
  state.vz = 0;
  state.elapsed = 0;
  state.fallingHole = null;
  marbleMesh.visible = true;
  holeOverlay.classList.add('hidden');
  winOverlay.classList.add('hidden');
  timerEl.textContent = '00.0s';
}

// Input Handling: iPhone DeviceOrientation + Desktop Keyboard & Drag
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

  const maxAngle = 22; // degrees for full tilt
  state.tiltX = THREE.MathUtils.clamp((e.gamma - state.zeroGamma) / maxAngle, -1, 1);
  state.tiltZ = THREE.MathUtils.clamp((e.beta - state.zeroBeta) / maxAngle, -1, 1);
}

const keys = new Set();
window.addEventListener('keydown', (e) => {
  keys.add(e.key.toLowerCase());
  if ((e.key === ' ' || e.key === 'Enter') && state.phase === 'in_hole') {
    dropMarbleAtStart();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

// Desktop mouse drag fallback for tilting
let dragging = false;
let dragStartX = 0;
let dragStartY = 0;
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (state.hasDeviceTilt || state.phase !== 'playing') return;
  dragging = true;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!dragging || state.hasDeviceTilt) return;
  state.tiltX = THREE.MathUtils.clamp((e.clientX - dragStartX) / 85, -1, 1);
  state.tiltZ = THREE.MathUtils.clamp((e.clientY - dragStartY) / 85, -1, 1);
});
window.addEventListener('pointerup', () => {
  if (!dragging) return;
  dragging = false;
  if (!state.hasDeviceTilt) {
    state.tiltX = 0;
    state.tiltZ = 0;
  }
});

function updateKeyboardTilt() {
  if (state.hasDeviceTilt || dragging) return;
  let kx = 0;
  let kz = 0;
  if (keys.has('arrowleft') || keys.has('a')) kx -= 1;
  if (keys.has('arrowright') || keys.has('d')) kx += 1;
  if (keys.has('arrowup') || keys.has('w')) kz -= 1;
  if (keys.has('arrowdown') || keys.has('s')) kz += 1;
  state.tiltX += (kx * 0.85 - state.tiltX) * 0.16;
  state.tiltZ += (kz * 0.85 - state.tiltZ) * 0.16;
}

// Physics Step (fixed sub-steps for rock-solid collision)
const ROLL_AXIS = new THREE.Vector3();
const ROLL_QUAT = new THREE.Quaternion();

function stepPhysics(dt) {
  const R = BOARD.marbleRadius;
  const hw = BOARD.width / 2 - R;
  const hh = activeHeight / 2 - R;

  if (state.phase === 'dropping') {
    state.vy -= 28 * dt;
    state.y += state.vy * dt;
    if (state.y <= R) {
      state.y = R;
      if (Math.abs(state.vy) > 1.4) {
        sound.playDropLand(Math.min(1, Math.abs(state.vy) / 10));
        state.vy = -state.vy * 0.34;
      } else {
        state.vy = 0;
        state.phase = 'playing';
      }
    }
    return;
  }

  if (state.phase === 'falling') {
    state.vy -= 26 * dt;
    state.y += state.vy * dt;
    state.x += state.vx * dt;
    state.z += state.vz * dt;

    if (state.fallingHole) {
      const dx = state.x - state.fallingHole.x;
      const dz = state.z - state.fallingHole.z;
      const dist = Math.hypot(dx, dz);
      const maxR = Math.max(0.02, BOARD.holeRadius - R * 0.85);
      if (dist > maxR) {
        const nx = dx / dist;
        const nz = dz / dist;
        state.x = state.fallingHole.x + nx * maxR;
        state.z = state.fallingHole.z + nz * maxR;
        const dot = state.vx * nx + state.vz * nz;
        if (dot > 0) {
          state.vx -= 1.35 * dot * nx;
          state.vz -= 1.35 * dot * nz;
        }
      }
    }

    if (state.y < -BOARD.thickness - 0.85) {
      state.phase = 'in_hole';
      marbleMesh.visible = false;
      holeOverlay.classList.remove('hidden');
    }
    return;
  }

  if (state.phase !== 'playing') return;

  state.elapsed += dt;

  // Apply tilt gravity acceleration
  const gravityAccel = 18.5;
  state.vx += state.tiltX * gravityAccel * dt;
  state.vz += state.tiltZ * gravityAccel * dt;

  // Realistic rolling friction
  const damping = Math.exp(-1.15 * dt);
  state.vx *= damping;
  state.vz *= damping;

  const speed = Math.hypot(state.vx, state.vz);
  const maxSpeed = 11.5;
  if (speed > maxSpeed) {
    state.vx = (state.vx / speed) * maxSpeed;
    state.vz = (state.vz / speed) * maxSpeed;
  }

  const prevX = state.x;
  const prevZ = state.z;
  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // Outer Frame Collisions
  const bounce = 0.36;
  if (state.x < -hw) {
    state.x = -hw;
    if (Math.abs(state.vx) > 0.7) sound.playWoodHit(Math.abs(state.vx) / 7);
    state.vx = Math.abs(state.vx) * bounce;
  } else if (state.x > hw) {
    state.x = hw;
    if (Math.abs(state.vx) > 0.7) sound.playWoodHit(Math.abs(state.vx) / 7);
    state.vx = -Math.abs(state.vx) * bounce;
  }
  if (state.z < -hh) {
    state.z = -hh;
    if (Math.abs(state.vz) > 0.7) sound.playWoodHit(Math.abs(state.vz) / 7);
    state.vz = Math.abs(state.vz) * bounce;
  } else if (state.z > hh) {
    state.z = hh;
    if (Math.abs(state.vz) > 0.7) sound.playWoodHit(Math.abs(state.vz) / 7);
    state.vz = -Math.abs(state.vz) * bounce;
  }

  // Maze Wall Collisions (circle vs AABB)
  for (const wall of activeLevel.walls) {
    const minX = wall.x - wall.w / 2;
    const maxX = wall.x + wall.w / 2;
    const minZ = wall.z - wall.d / 2;
    const maxZ = wall.z + wall.d / 2;

    const closestX = Math.max(minX, Math.min(state.x, maxX));
    const closestZ = Math.max(minZ, Math.min(state.z, maxZ));
    const dx = state.x - closestX;
    const dz = state.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < R * R && distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = R - dist;

      state.x += nx * overlap;
      state.z += nz * overlap;

      const vn = state.vx * nx + state.vz * nz;
      if (vn < 0) {
        if (-vn > 0.75) sound.playWoodHit(Math.min(1, -vn / 7));
        state.vx -= (1 + bounce) * vn * nx;
        state.vz -= (1 + bounce) * vn * nz;
      }
    }
  }

  // Hole Rim Pull & Fall Detection
  let dipY = 0;
  for (const hole of activeLevel.holes) {
    const dx = hole.x - state.x;
    const dz = hole.z - state.z;
    const dist = Math.hypot(dx, dz);

    if (dist < BOARD.holeRadius + R * 0.25) {
      if (dist > 0.001) {
        const pullFactor = 1 - dist / (BOARD.holeRadius + R * 0.25);
        const pull = pullFactor * 14.0 * dt;
        state.vx += (dx / dist) * pull;
        state.vz += (dz / dist) * pull;
      }

      if (dist < BOARD.holeRadius) {
        const ratio = Math.min(1, dist / BOARD.holeRadius);
        dipY = Math.max(dipY, (1 - ratio * ratio) * 0.16);
      }

      if (dist < BOARD.holeRadius * 0.72) {
        state.phase = 'falling';
        state.fallingHole = hole;
        state.vy = -1.2;
        state.vx *= 0.45;
        state.vz *= 0.45;
        sound.playHoleFall();
        return;
      }
    }
  }
  state.y = R - dipY;

  // Goal Check
  const gdx = activeLevel.goal.x - state.x;
  const gdz = activeLevel.goal.z - state.z;
  const gDist = Math.hypot(gdx, gdz);
  if (gDist < 0.48) {
    state.phase = 'won';
    state.x = activeLevel.goal.x;
    state.z = activeLevel.goal.z;
    state.y = R - 0.04;
    state.vx = 0;
    state.vz = 0;
    sound.playWin();
    winTimeEl.textContent = `${state.elapsed.toFixed(1)}s`;
    winSubEl.textContent = `${activeLevel.name} cleared — nice steady hands!`;
    winOverlay.classList.remove('hidden');
    return;
  }

  // Rotate marble mesh physically according to distance rolled
  const moveX = state.x - prevX;
  const moveZ = state.z - prevZ;
  const moveDist = Math.hypot(moveX, moveZ);
  if (moveDist > 1e-5) {
    ROLL_AXIS.set(moveZ, 0, -moveX).normalize();
    ROLL_QUAT.setFromAxisAngle(ROLL_AXIS, -moveDist / R);
    marbleMesh.quaternion.premultiply(ROLL_QUAT);
  }
}

// Continuous Live Camera HDRI + Physically Matched Lighting
function updateDynamicLighting(nowMs) {
  let baseLightX = -4.5;
  let baseLightZ = -5.5;
  let baseBright = 0.7;
  let peakBright = 0.85;

  if (roomLight.active) {
    const hdriUpdated = roomLight.update(nowMs);
    syncMirrorUVs(state.tiltX, state.tiltZ);
    if (deckMaterial.map !== roomLight.mirrorTexture) {
      deckMaterial.map = roomLight.mirrorTexture;
      deckMaterial.needsUpdate = true;
    }

    baseLightX = roomLight.dirX * 11.5;
    baseLightZ = roomLight.dirY * 12.5;
    baseBright = roomLight.brightness;
    peakBright = roomLight.peakLuminance;

    // Match direct shadow light to the camera's brightest light source color,
    // and ambient fill to the overall room color
    keyLight.color.copy(roomLight.keyColor);
    hemiLight.color.copy(roomLight.ambientColor);
    fillLight.color.copy(roomLight.ambientColor);

    const cssColor = `#${roomLight.keyColor.getHexString()}`;
    lightDot.style.background = cssColor;
    lightDot.style.boxShadow = `0 0 10px ${cssColor}`;

    // Rebuild PMREM HDRI cubemap directly from the live Half-Float camera HDRI
    if (hdriUpdated) {
      const nextRT = pmremGenerator.fromEquirectangular(roomLight.envTexture);
      if (liveEnvRT) liveEnvRT.dispose();
      liveEnvRT = nextRT;
      scene.environment = liveEnvRT.texture;
    }

    // Scale IBL intensity conservatively so wood never blows out and color temp reads clearly
    scene.environmentIntensity = THREE.MathUtils.clamp(0.42 + baseBright * 0.68, 0.35, 1.15);
  } else {
    scene.environmentIntensity = 0.85;
    lightDot.style.background = '#e8c494';
    lightDot.style.boxShadow = '0 0 6px rgba(232, 196, 148, 0.5)';
  }

  // Physically grounded tilt light shift (room light stays fixed in world space as you tilt the phone)
  const tiltMag = Math.min(1.0, Math.hypot(state.tiltX, state.tiltZ));
  const targetLightX = baseLightX - state.tiltX * 5.8;
  const targetLightZ = baseLightZ - state.tiltZ * 5.8;
  const targetLightY = Math.max(11.0, 15.5 + peakBright * 2.0 - tiltMag * 1.8);

  keyLight.position.x += (targetLightX - keyLight.position.x) * 0.14;
  keyLight.position.z += (targetLightZ - keyLight.position.z) * 0.14;
  keyLight.position.y += (targetLightY - keyLight.position.y) * 0.14;

  // Calibrated direct & ambient intensities so room color temperature and soft shadows shine
  if (roomLight.active) {
    keyLight.intensity = 0.48 + peakBright * 0.92;
    hemiLight.intensity = 0.08 + baseBright * 0.16;
    fillLight.intensity = 0.05 + baseBright * 0.10;
  } else {
    keyLight.intensity = 1.35;
    hemiLight.intensity = 0.28;
    fillLight.intensity = 0.18;
  }

  fillLight.position.set(-keyLight.position.x * 0.7, 10.5, -keyLight.position.z * 0.7);

  // Rotate live HDRI smoothly by the physical tilt angle so reflections match the tilted board
  if (scene.environmentRotation) {
    scene.environmentRotation.set(state.tiltZ * 0.38, 0, -state.tiltX * 0.38);
  }
}

// UI & Permission Handlers
async function enableRoomCamera() {
  const ok = await roomLight.start();
  if (ok) {
    camLabel.textContent = 'Room Light';
    camBtn.classList.add('active');
  } else {
    camLabel.textContent = 'Studio Light';
    scene.environment = studioEnvRT.texture;
  }
}

async function requestSensorsAndStart() {
  sound.unlock();

  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    try {
      const res = await DeviceOrientationEvent.requestPermission();
      if (res === 'granted') {
        window.addEventListener('deviceorientation', handleOrientation);
      }
    } catch (err) {
      console.warn('DeviceOrientation permission error:', err);
    }
  } else if ('DeviceOrientationEvent' in window) {
    window.addEventListener('deviceorientation', handleOrientation);
  }

  if (useCameraCheck.checked) {
    await enableRoomCamera();
  } else {
    camLabel.textContent = 'Studio Light';
  }

  if ('wakeLock' in navigator) {
    navigator.wakeLock.request('screen').catch(() => {});
  }

  startOverlay.classList.add('hidden');
  hudEl.classList.remove('hidden');
  state.needsAutoZero = true;
  dropMarbleAtStart();
}

startBtn.addEventListener('click', requestSensorsAndStart);

holeOverlay.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sound.unlock();
  if (state.phase === 'in_hole') {
    dropMarbleAtStart();
  }
});

replayBtn.addEventListener('click', () => {
  sound.unlock();
  dropMarbleAtStart();
});

nextBtn.addEventListener('click', () => {
  sound.unlock();
  loadLevel(currentLevelIndex + 1);
  dropMarbleAtStart();
});

levelBtn.addEventListener('click', () => {
  sound.unlock();
  loadLevel(currentLevelIndex + 1);
  dropMarbleAtStart();
});

calBtn.addEventListener('click', () => {
  if (state.hasDeviceTilt) {
    state.zeroBeta = state.rawBeta;
    state.zeroGamma = state.rawGamma;
  }
  calBtn.textContent = 'Zeroed!';
  setTimeout(() => (calBtn.textContent = 'Zero'), 900);
});

camBtn.addEventListener('click', async () => {
  if (roomLight.active) {
    roomLight.stop();
    scene.environment = studioEnvRT.texture;
    deckMaterial.map = brushedAluminum.fallbackMap;
    deckMaterial.needsUpdate = true;
    keyLight.color.setHex(0xfff4e2);
    hemiLight.color.setHex(0xfff5e8);
    fillLight.color.setHex(0xcfe4ff);
    camLabel.textContent = 'Studio Light';
  } else {
    await enableRoomCamera();
  }
});

// Initialize Level 1
loadLevel(0);
marbleMesh.position.set(activeLevel.start.x, BOARD.marbleRadius, activeLevel.start.z);

// Main Animation Loop
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const frameDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  updateKeyboardTilt();

  const subSteps = 4;
  const subDt = frameDt / subSteps;
  for (let i = 0; i < subSteps; i++) {
    stepPhysics(subDt);
  }

  // Sync marble & contact shadow transforms
  marbleMesh.position.set(state.x, state.y, state.z);

  const heightAboveBoard = Math.max(0, state.y - BOARD.marbleRadius);
  const inHoleFade = state.y < BOARD.marbleRadius - 0.08 ? Math.max(0, 1 - (BOARD.marbleRadius - state.y) * 4.5) : 1;
  contactShadow.position.set(state.x, 0.008, state.z);
  const shadowScale = 1 + heightAboveBoard * 0.25;
  contactShadow.scale.set(shadowScale, shadowScale, 1);
  contactShadowMat.opacity = 0.8 * Math.max(0, 1 - heightAboveBoard * 0.28) * inHoleFade;
  contactShadow.visible = marbleMesh.visible && contactShadowMat.opacity > 0.02;

  // Accurate off-axis 3D box parallax (outer wooden frame stays 100% locked to screen edges)
  const targetEyeX = -state.tiltX * 3.1;
  const targetEyeZ = -state.tiltZ * 3.1;
  smoothEyeX += (targetEyeX - smoothEyeX) * 0.14;
  smoothEyeZ += (targetEyeZ - smoothEyeZ) * 0.14;
  updateOffAxisCamera(smoothEyeX, smoothEyeZ);

  // Subtle pulse on brass goal ring
  if (goalRingMesh) {
    const s = 1 + Math.sin(now * 0.004) * 0.025;
    goalRingMesh.scale.set(s, s, 1);
  }

  if (state.phase === 'playing') {
    timerEl.textContent = `${state.elapsed.toFixed(1)}s`;
  }

  updateDynamicLighting(now);
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
