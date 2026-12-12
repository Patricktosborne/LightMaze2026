import * as THREE from 'three';
import { createWoodTextures, createContactShadowTexture, createWallAOTexture, createBrushedAluminumTextures } from './textures.js';
import { SoundEngine } from './audio.js';
import { RoomLightSensor } from './roomLight.js';

// DOM Elements
const container = document.getElementById('canvas-container');
const hudEl = document.getElementById('hud');
const scoreValEl = document.getElementById('score-val');
const bestValEl = document.getElementById('best-val');
const camBtn = document.getElementById('cam-btn');
const camLabel = document.getElementById('cam-label');
const lightDot = document.getElementById('light-dot');
const calBtn = document.getElementById('cal-btn');
const leftFlipZone = document.getElementById('flipper-left-zone');
const rightFlipZone = document.getElementById('flipper-right-zone');
const startOverlay = document.getElementById('start-overlay');
const startBtn = document.getElementById('start-btn');
const useCameraCheck = document.getElementById('use-camera-check');
const drainOverlay = document.getElementById('drain-overlay');
const drainScoreEl = document.getElementById('drain-score');
const videoEl = document.getElementById('room-video');

const sound = new SoundEngine();
const roomLight = new RoomLightSensor(videoEl);

// Table Dimensions (adapts height to fill portrait iPhone screens edge-to-edge)
const BOARD = {
  width: 9.0,
  baseHeight: 15.0,
  thickness: 0.75,
  frameWidth: 0.42,
  frameHeight: 0.95,
  ballRadius: 0.34,
};

let activeHeight = BOARD.baseHeight;

function computeBoardDimensions() {
  const aspect = window.innerWidth / window.innerHeight;
  const totalW = BOARD.width + BOARD.frameWidth * 2;
  if (aspect < 0.82) {
    const targetTotalH = totalW / aspect;
    activeHeight = Math.max(13.5, Math.min(25.0, targetTotalH - BOARD.frameWidth * 2));
  } else {
    activeHeight = BOARD.baseHeight;
  }
}
computeBoardDimensions();

// Renderer Setup
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.88;
container.appendChild(renderer.domElement);

// Scene & Off-Axis Top-Down Camera (never rotates compared to screen)
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14161a);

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

// Environment Map (Studio fallback + Live Half-Float Camera HDRI)
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();

function createStudioEnvMap() {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x181c22);

  const softbox = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({ color: 0xfff3e0, side: THREE.DoubleSide })
  );
  softbox.position.set(-3, 9, -2);
  softbox.lookAt(0, 0, 0);
  envScene.add(softbox);

  const windowLight = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 12),
    new THREE.MeshBasicMaterial({ color: 0xd0e8ff, side: THREE.DoubleSide })
  );
  windowLight.position.set(10, 4, 3);
  windowLight.lookAt(0, 0, 0);
  envScene.add(windowLight);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.MeshBasicMaterial({ color: 0x3b424d, side: THREE.DoubleSide })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4;
  envScene.add(floor);

  return pmremGenerator.fromScene(envScene, 0.04);
}

const studioEnvRT = createStudioEnvMap();
let liveEnvRT = null;
scene.environment = studioEnvRT.texture;
scene.environmentIntensity = 0.85;

// Lights
const hemiLight = new THREE.HemisphereLight(0xffe8cc, 0x20242c, 0.28);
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

const fillLight = new THREE.DirectionalLight(0xcfe4ff, 0.16);
fillLight.position.set(8, 9, 7);
scene.add(fillLight);

// Materials: Brushed Aluminum Mirror Board + Walnut Frame + Chrome Hardware
const brushedAluminum = createBrushedAluminumTextures(512);
brushedAluminum.fallbackMap.repeat.set(1, 1.8);
brushedAluminum.bumpMap.repeat.set(1.4, 2.5);
brushedAluminum.roughnessMap.repeat.set(1.4, 2.5);
roomLight.setGrainOverlay(brushedAluminum.grainCanvas);

const deckMaterial = new THREE.MeshPhysicalMaterial({
  map: brushedAluminum.fallbackMap,
  bumpMap: brushedAluminum.bumpMap,
  bumpScale: 0.015,
  roughnessMap: brushedAluminum.roughnessMap,
  roughness: 1.0,
  metalness: 0.42,
  clearcoat: 0.42,
  clearcoatRoughnessMap: brushedAluminum.roughnessMap,
  clearcoatRoughness: 0.72,
  envMapIntensity: 1.45,
});

function syncMirrorUVs(tiltX = 0, tiltZ = 0) {
  roomLight.mirrorTexture.repeat.set(1, 1);
  roomLight.mirrorTexture.offset.set(-tiltX * 0.05, tiltZ * 0.05);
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

const frameMaterial = new THREE.MeshPhysicalMaterial({
  map: walnutWood.map,
  bumpMap: walnutWood.bumpMap,
  bumpScale: 0.026,
  roughnessMap: walnutWood.roughnessMap,
  roughness: 1.0,
  metalness: 0.04,
  clearcoat: 0.28,
  clearcoatRoughnessMap: walnutWood.roughnessMap,
  clearcoatRoughness: 0.82,
  envMapIntensity: 1.35,
  vertexColors: true,
});

const chromeMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xf4f7fb,
  metalness: 1.0,
  roughness: 0.05,
  clearcoat: 1.0,
  clearcoatRoughness: 0.03,
  envMapIntensity: 1.65,
});

const flipperMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xf0c774,
  metalness: 0.9,
  roughness: 0.16,
  clearcoat: 0.8,
  clearcoatRoughness: 0.12,
  envMapIntensity: 1.5,
});

const railMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xd6dde6,
  metalness: 0.92,
  roughness: 0.18,
  clearcoat: 0.5,
  envMapIntensity: 1.4,
});

const wallAOMaterial = new THREE.MeshBasicMaterial({
  map: createWallAOTexture(),
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
});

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

// Silver Steel Pinball + Contact Shadow
const ballMesh = new THREE.Mesh(
  new THREE.SphereGeometry(BOARD.ballRadius, 36, 28),
  chromeMaterial
);
ballMesh.castShadow = true;
ballMesh.receiveShadow = true;
scene.add(ballMesh);

const contactShadowMat = new THREE.MeshBasicMaterial({
  map: createContactShadowTexture(),
  transparent: true,
  depthWrite: false,
  opacity: 0.78,
});
const contactShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(BOARD.ballRadius * 2.8, BOARD.ballRadius * 2.8),
  contactShadowMat
);
contactShadow.rotation.x = -Math.PI / 2;
contactShadow.position.y = 0.008;
scene.add(contactShadow);

// Pinball Table Entities (rebuilt cleanly on resize)
let tableGroup = new THREE.Group();
scene.add(tableGroup);

let bumpers = [];
let slingshots = [];
let wallSegments = [];
let rollovers = [];
let flippers = [];

function disposeGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
  });
  scene.remove(group);
}

/**
 * Helper to create a 3D wall/rail segment between (x1, z1) and (x2, z2).
 */
function addSegmentVisual(parent, x1, z1, x2, z2, radius, height, material, castShadow = true) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dz, dx);

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(len, height, radius * 2),
    material
  );
  mesh.position.set((x1 + x2) / 2, height / 2, (z1 + z2) / 2);
  mesh.rotation.y = -angle;
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);

  // Rounded end caps
  const capGeo = new THREE.CylinderGeometry(radius, radius, height, 14);
  for (const [cx, cz] of [[x1, z1], [x2, z2]]) {
    const cap = new THREE.Mesh(capGeo, material);
    cap.position.set(cx, height / 2, cz);
    cap.castShadow = castShadow;
    parent.add(cap);
  }
  return mesh;
}

function buildPinballTable() {
  disposeGroup(tableGroup);
  tableGroup = new THREE.Group();
  scene.add(tableGroup);

  bumpers = [];
  slingshots = [];
  wallSegments = [];
  rollovers = [];
  flippers = [];

  const hw = BOARD.width / 2;
  const hh = activeHeight / 2;
  const fw = BOARD.frameWidth;
  const fh = BOARD.frameHeight;
  const totalH = fh + BOARD.thickness;
  const baseY = -BOARD.thickness;

  // 1. Brushed Aluminum Mirror Playfield Deck
  const deckGeo = new THREE.PlaneGeometry(BOARD.width, activeHeight);
  const deckMesh = new THREE.Mesh(deckGeo, deckMaterial);
  deckMesh.rotation.x = -Math.PI / 2;
  deckMesh.position.y = 0;
  deckMesh.receiveShadow = true;
  tableGroup.add(deckMesh);

  // 2. Outer Walnut Wooden Frame
  const tbGeo = applyVerticalAO(new THREE.BoxGeometry(BOARD.width + fw * 2, totalH, fw), 0.5);
  const topRail = new THREE.Mesh(tbGeo, frameMaterial);
  topRail.position.set(0, baseY + totalH / 2, -(hh + fw / 2));
  topRail.castShadow = true;
  topRail.receiveShadow = true;
  tableGroup.add(topRail);

  const botRail = new THREE.Mesh(tbGeo, frameMaterial);
  botRail.position.set(0, baseY + totalH / 2, hh + fw / 2);
  botRail.castShadow = true;
  botRail.receiveShadow = true;
  tableGroup.add(botRail);

  const lrGeo = applyVerticalAO(new THREE.BoxGeometry(fw, totalH, activeHeight), 0.5);
  const leftRail = new THREE.Mesh(lrGeo, frameMaterial);
  leftRail.position.set(-(hw + fw / 2), baseY + totalH / 2, 0);
  leftRail.castShadow = true;
  leftRail.receiveShadow = true;
  tableGroup.add(leftRail);

  const rightRail = new THREE.Mesh(lrGeo, frameMaterial);
  rightRail.position.set(hw + fw / 2, baseY + totalH / 2, 0);
  rightRail.castShadow = true;
  rightRail.receiveShadow = true;
  tableGroup.add(rightRail);

  // Perimeter Ambient Occlusion along outer rails
  const frameAO = 0.55;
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

  // 3. Top Corner Arch Deflectors (so the ball curves smoothly around the top)
  const archOffset = 2.05;
  const archSegments = [
    { x1: -hw, z1: -hh + archOffset, x2: -hw + archOffset, z2: -hh },
    { x1: hw - archOffset, z1: -hh, x2: hw, z2: -hh + archOffset },
  ];
  for (const seg of archSegments) {
    addSegmentVisual(tableGroup, seg.x1, seg.z1, seg.x2, seg.z2, 0.16, 0.72, railMaterial);
    wallSegments.push({ ...seg, r: 0.16, bounce: 0.72 });
  }

  // 4. Top Rollover Light Lanes (3 glowing LED targets)
  const laneZ = -hh * 0.72;
  const laneXs = [-1.45, 0, 1.45];
  // Chrome dividers between lanes
  for (const divX of [-2.2, -0.72, 0.72, 2.2]) {
    const seg = { x1: divX, z1: laneZ - 0.65, x2: divX, z2: laneZ + 0.65, r: 0.11, bounce: 0.68 };
    addSegmentVisual(tableGroup, seg.x1, seg.z1, seg.x2, seg.z2, seg.r, 0.52, railMaterial);
    wallSegments.push(seg);
  }
  for (const lx of laneXs) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffc857,
      emissive: 0xffa822,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    const led = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.72, 6, 12), mat);
    led.rotation.x = Math.PI / 2;
    led.position.set(lx, 0.02, laneZ);
    tableGroup.add(led);
    rollovers.push({ x: lx, z: laneZ, r: 0.45, lit: false, mat, cooldown: 0 });
  }

  // 5. Glowing Pop Bumpers (3 main triangle bumpers with PointLights + 2 side mini-bumpers)
  const bumperSpecs = [
    { x: -1.78, z: -hh * 0.34, r: 0.66, color: 0xff9e2c, points: 100, pitch: 0, hasLight: true },
    { x: 1.78, z: -hh * 0.34, r: 0.66, color: 0x2cd8ff, points: 100, pitch: 1, hasLight: true },
    { x: 0.0, z: -hh * 0.04, r: 0.72, color: 0xff3d6e, points: 150, pitch: 2, hasLight: true },
    { x: -3.25, z: hh * 0.14, r: 0.46, color: 0x38f29c, points: 120, pitch: 3, hasLight: false },
    { x: 3.25, z: hh * 0.14, r: 0.46, color: 0xb86bff, points: 120, pitch: 3, hasLight: false },
  ];

  for (const b of bumperSpecs) {
    const group = new THREE.Group();
    group.position.set(b.x, 0, b.z);

    // Soft AO disc beneath bumper
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(b.r * 3.1, b.r * 3.1),
      contactShadowMat
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.y = 0.005;
    group.add(ao);

    // Machined chrome lower skirt
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(b.r * 0.96, b.r * 1.04, 0.28, 28),
      chromeMaterial
    );
    base.position.y = 0.14;
    base.castShadow = true;
    group.add(base);

    // Glowing neon acrylic bumper ring
    const glowMat = new THREE.MeshStandardMaterial({
      color: b.color,
      emissive: b.color,
      emissiveIntensity: 0.9,
      roughness: 0.18,
      metalness: 0.1,
    });
    const ring = new THREE.Mesh(
      new THREE.CylinderGeometry(b.r, b.r * 0.94, 0.32, 28),
      glowMat
    );
    ring.position.y = 0.44;
    ring.castShadow = true;
    group.add(ring);

    // Polished chrome dome cap
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(b.r * 0.62, b.r * 0.74, 0.14, 24),
      chromeMaterial
    );
    cap.position.y = 0.66;
    group.add(cap);

    let light = null;
    if (b.hasLight) {
      light = new THREE.PointLight(b.color, 1.4, 5.5, 2.0);
      light.position.set(0, 0.9, 0);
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

  // 6. Glowing Triangle Slingshots above the flippers
  const slingSpecs = [
    { x1: -3.25, z1: hh * 0.36, x2: -2.05, z2: hh * 0.56, color: 0xffb833 },
    { x1: 3.25, z1: hh * 0.36, x2: 2.05, z2: hh * 0.56, color: 0x33d4ff },
  ];
  for (const s of slingSpecs) {
    const mat = new THREE.MeshStandardMaterial({
      color: s.color,
      emissive: s.color,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    addSegmentVisual(tableGroup, s.x1, s.z1, s.x2, s.z2, 0.15, 0.56, mat);
    slingshots.push({ ...s, r: 0.15, mat, flash: 0 });
  }

  // 7. Side Funnel Guide Rails -> leading smoothly straight onto the flipper pivots!
  const flipperPivotX = 2.25;
  const flipperPivotZ = hh * 0.75;
  const guideRails = [
    { x1: -hw, z1: hh * 0.55, x2: -flipperPivotX, z2: flipperPivotZ },
    { x1: hw, z1: hh * 0.55, x2: flipperPivotX, z2: flipperPivotZ },
  ];
  for (const g of guideRails) {
    addSegmentVisual(tableGroup, g.x1, g.z1, g.x2, g.z2, 0.17, 0.64, railMaterial);
    wallSegments.push({ ...g, r: 0.17, bounce: 0.45 });
  }

  // 8. Left & Right 3D Flippers
  const flipperLen = 1.88;
  const flipperR = 0.20;

  function createFlipper(side) {
    // side = -1 (left), +1 (right)
    const pivotX = side * flipperPivotX;
    const pivotZ = flipperPivotZ;
    const restAngle = side === -1 ? 0.46 : Math.PI - 0.46;
    const activeAngle = side === -1 ? -0.54 : Math.PI + 0.54;

    const pivotGroup = new THREE.Group();
    pivotGroup.position.set(pivotX, 0, pivotZ);

    // Pivot chrome bolt
    const bolt = new THREE.Mesh(
      new THREE.CylinderGeometry(flipperR * 1.15, flipperR * 1.15, 0.58, 20),
      chromeMaterial
    );
    bolt.position.y = 0.29;
    bolt.castShadow = true;
    pivotGroup.add(bolt);

    // Flipper body extending along local +X from 0 to flipperLen
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(flipperLen, 0.48, flipperR * 1.75),
      flipperMaterial
    );
    body.position.set(flipperLen / 2, 0.26, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    pivotGroup.add(body);

    // Rounded chrome tip
    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(flipperR * 0.88, flipperR * 0.88, 0.48, 16),
      flipperMaterial
    );
    tip.position.set(flipperLen, 0.26, 0);
    tip.castShadow = true;
    pivotGroup.add(tip);

    pivotGroup.rotation.y = -restAngle;
    tableGroup.add(pivotGroup);

    return {
      side,
      pivotX,
      pivotZ,
      len: flipperLen,
      r: flipperR,
      restAngle,
      activeAngle,
      angle: restAngle,
      omega: 0,
      pressed: false,
      group: pivotGroup,
    };
  }

  flippers.push(createFlipper(-1));
  flippers.push(createFlipper(1));

  // Subtle dark drain well visual at bottom center
  const drainGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.8, 1.0),
    new THREE.MeshBasicMaterial({ color: 0x050608, transparent: true, opacity: 0.72 })
  );
  drainGlow.rotation.x = -Math.PI / 2;
  drainGlow.position.set(0, 0.003, hh - 0.35);
  tableGroup.add(drainGlow);
}

buildPinballTable();

// Resize handler
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  const prevH = activeHeight;
  computeBoardDimensions();
  if (Math.abs(activeHeight - prevH) > 0.1) {
    buildPinballTable();
    state.z = (state.z / prevH) * activeHeight;
  }
  syncMirrorUVs(state.tiltX, state.tiltZ);
  updateOffAxisCamera(smoothEyeX, smoothEyeZ);
});

// Game & Physics State
const state = {
  phase: 'menu', // 'menu' | 'playing' | 'drained'
  score: 0,
  best: Number(localStorage.getItem('lightpinball_best') || 0),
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

function addScore(pts) {
  state.score += pts;
  scoreValEl.textContent = state.score.toLocaleString();
  if (state.score > state.best) {
    state.best = state.score;
    bestValEl.textContent = state.best.toLocaleString();
    try { localStorage.setItem('lightpinball_best', String(state.best)); } catch {}
  }
}

function launchBall(resetScore = false) {
  if (resetScore) {
    state.score = 0;
    scoreValEl.textContent = '0';
    for (const r of rollovers) {
      r.lit = false;
      r.mat.emissiveIntensity = 0.35;
    }
  }
  const hh = activeHeight / 2;
  state.phase = 'playing';
  state.x = 3.55;
  state.z = -hh * 0.55;
  state.y = BOARD.ballRadius;
  // Crisp curved launch up into the top arch and bumpers!
  state.vx = -6.2 - Math.random() * 2.2;
  state.vz = -13.5 - Math.random() * 2.5;
  state.vy = 0;
  ballMesh.visible = true;
  drainOverlay.classList.add('hidden');
  sound.playFlipper(true);
}

// Multi-Touch Lower-Corner Flipper Controls
const activeLeftPointers = new Set();
const activeRightPointers = new Set();

function setFlipperPressed(sideIndex, pressed) {
  const f = flippers[sideIndex];
  if (!f) return;
  if (pressed && !f.pressed) {
    sound.playFlipper(true);
  } else if (!pressed && f.pressed) {
    sound.playFlipper(false);
  }
  f.pressed = pressed;
  const zone = sideIndex === 0 ? leftFlipZone : rightFlipZone;
  zone.classList.toggle('active', pressed);
}

function bindFlipperZone(el, sideIndex, pointerSet) {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sound.unlock();
    pointerSet.add(e.pointerId);
    el.setPointerCapture(e.pointerId);
    setFlipperPressed(sideIndex, true);
  });
  const release = (e) => {
    pointerSet.delete(e.pointerId);
    if (pointerSet.size === 0) {
      setFlipperPressed(sideIndex, false);
    }
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
}
bindFlipperZone(leftFlipZone, 0, activeLeftPointers);
bindFlipperZone(rightFlipZone, 1, activeRightPointers);

// Desktop Keyboard Controls (Left/Right Arrows or A/D for flippers, Space to relaunch)
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'arrowleft' || k === 'a' || k === 'z') {
    sound.unlock();
    setFlipperPressed(0, true);
  } else if (k === 'arrowright' || k === 'd' || k === '/') {
    sound.unlock();
    setFlipperPressed(1, true);
  } else if (k === ' ' || k === 'enter') {
    if (state.phase === 'drained') {
      launchBall(true);
    }
  }
});
window.addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'arrowleft' || k === 'a' || k === 'z') {
    setFlipperPressed(0, false);
  } else if (k === 'arrowright' || k === 'd' || k === '/') {
    setFlipperPressed(1, false);
  }
});

// Device Orientation (Tilt Nudge + Perspective + Lighting)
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

  const maxAngle = 22;
  state.tiltX = THREE.MathUtils.clamp((e.gamma - state.zeroGamma) / maxAngle, -1, 1);
  state.tiltZ = THREE.MathUtils.clamp((e.beta - state.zeroBeta) / maxAngle, -1, 1);
}

// Geometry Helper: closest point on line segment (x1,z1)-(x2,z2) to (px,pz)
function closestPointOnSegment(px, pz, x1, z1, x2, z2) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) return { x: x1, z: z1, t: 0 };
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  return { x: x1 + dx * t, z: z1 + dz * t, t };
}

// Pinball Physics Step (8 substeps per frame for rock-solid fast flipper collisions)
const ROLL_AXIS = new THREE.Vector3();
const ROLL_QUAT = new THREE.Quaternion();

function stepPhysics(dt) {
  // Update Flipper Angles & Angular Velocities
  for (const f of flippers) {
    const target = f.pressed ? f.activeAngle : f.restAngle;
    const speed = f.pressed ? 28.0 : 17.0;
    const diff = target - f.angle;
    const maxStep = speed * dt;
    const prevAngle = f.angle;
    if (Math.abs(diff) <= maxStep) {
      f.angle = target;
    } else {
      f.angle += Math.sign(diff) * maxStep;
    }
    f.omega = (f.angle - prevAngle) / Math.max(dt, 1e-5);
    f.group.rotation.y = -f.angle;
  }

  if (state.phase !== 'playing') return;

  const R = BOARD.ballRadius;
  const hw = BOARD.width / 2 - R;
  const hh = activeHeight / 2;

  // Classic sloped pinball gravity (+Z downward) + subtle iPhone tilt nudge
  const baseSlopeGravity = 12.2;
  state.vx += state.tiltX * 8.5 * dt;
  state.vz += (baseSlopeGravity + state.tiltZ * 3.8) * dt;

  // Minimal rolling resistance (fast, lively steel ball)
  const damping = Math.exp(-0.18 * dt);
  state.vx *= damping;
  state.vz *= damping;

  const speed = Math.hypot(state.vx, state.vz);
  const maxSpeed = 24.0;
  if (speed > maxSpeed) {
    state.vx = (state.vx / speed) * maxSpeed;
    state.vz = (state.vz / speed) * maxSpeed;
  }

  const prevX = state.x;
  const prevZ = state.z;
  state.x += state.vx * dt;
  state.z += state.vz * dt;

  // 1. Outer Walls (open drain at the bottom center between flippers)
  const wallBounce = 0.65;
  if (state.x < -hw) {
    state.x = -hw;
    if (Math.abs(state.vx) > 1.0) sound.playWallHit(Math.abs(state.vx) / 10);
    state.vx = Math.abs(state.vx) * wallBounce;
  } else if (state.x > hw) {
    state.x = hw;
    if (Math.abs(state.vx) > 1.0) sound.playWallHit(Math.abs(state.vx) / 10);
    state.vx = -Math.abs(state.vx) * wallBounce;
  }
  if (state.z < -(hh - R)) {
    state.z = -(hh - R);
    if (Math.abs(state.vz) > 1.0) sound.playWallHit(Math.abs(state.vz) / 10);
    state.vz = Math.abs(state.vz) * wallBounce;
  }

  // Drain check at bottom!
  if (state.z > hh + R * 0.4) {
    state.phase = 'drained';
    ballMesh.visible = false;
    sound.playDrain();
    drainScoreEl.textContent = `Score: ${state.score.toLocaleString()}`;
    drainOverlay.classList.remove('hidden');
    return;
  }

  // 2. Static Guide Rails & Arch Deflectors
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
        if (-vn > 1.2) sound.playWallHit(-vn / 10);
        state.vx -= (1 + seg.bounce) * vn * nx;
        state.vz -= (1 + seg.bounce) * vn * nz;
      }
    }
  }

  // 3. Glowing Slingshots (extra kick!)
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
        const kick = Math.max(12.5, -vn * 1.45);
        state.vx += nx * (kick - vn);
        state.vz += nz * (kick - vn);
        s.flash = 1.0;
        addScore(75);
        sound.playSlingshot();
      }
    }
  }

  // 4. Glowing Pop Bumpers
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
      const kickSpeed = Math.max(14.5, Math.hypot(state.vx, state.vz) * 1.12);
      state.vx = nx * kickSpeed;
      state.vz = nz * kickSpeed;
      b.flash = 1.0;
      addScore(b.points);
      sound.playBumper(b.pitch);
    }
  }

  // 5. Flippers (swept capsule + angular velocity launch impulse!)
  for (const f of flippers) {
    const x1 = f.pivotX;
    const z1 = f.pivotZ;
    const x2 = x1 + Math.cos(f.angle) * f.len;
    const z2 = z1 + Math.sin(f.angle) * f.len;

    const cp = closestPointOnSegment(state.x, state.z, x1, z1, x2, z2);
    const dx = state.x - cp.x;
    const dz = state.z - cp.z;
    const dist = Math.hypot(dx, dz);
    const minDist = R + f.r;

    if (dist < minDist && dist > 1e-6) {
      const nx = dx / dist;
      const nz = dz / dist;
      state.x += nx * (minDist - dist + 0.005);
      state.z += nz * (minDist - dist + 0.005);

      // Flipper tangential velocity at exact contact radius
      const rx = cp.x - x1;
      const rz = cp.z - z1;
      const vFlipX = -f.omega * rz;
      const vFlipZ = f.omega * rx;

      const relVx = state.vx - vFlipX;
      const relVz = state.vz - vFlipZ;
      const relVn = relVx * nx + relVz * nz;

      if (relVn < 0) {
        const restitution = Math.abs(f.omega) > 2.0 ? 0.78 : 0.42;
        state.vx -= (1 + restitution) * relVn * nx;
        state.vz -= (1 + restitution) * relVn * nz;

        // Extra crisp upward snap boost when actively flipping upward!
        const flippingUp = (f.side === -1 && f.omega < -4) || (f.side === 1 && f.omega > 4);
        if (flippingUp) {
          const lever = 0.55 + cp.t * 0.85;
          state.vx += nx * 4.5 * lever;
          state.vz += nz * 5.8 * lever - 2.5 * lever;
          sound.playWallHit(0.9);
        }
      }
    }
  }

  // 6. Top Rollover Light Lanes
  for (const r of rollovers) {
    if (r.cooldown > 0) r.cooldown -= dt;
    const dist = Math.hypot(state.x - r.x, state.z - r.z);
    if (dist < r.r && r.cooldown <= 0) {
      r.cooldown = 0.45;
      if (!r.lit) {
        r.lit = true;
        r.mat.emissiveIntensity = 2.4;
        addScore(50);
        sound.playRollover();

        // Check if all 3 lanes are lit -> +500 BONUS!
        if (rollovers.every((lane) => lane.lit)) {
          addScore(500);
          sound.playBonus();
          for (const b of bumpers) b.flash = 1.0;
          setTimeout(() => {
            for (const lane of rollovers) {
              lane.lit = false;
              lane.mat.emissiveIntensity = 0.35;
            }
          }, 900);
        }
      }
    }
  }

  // Physical ball roll rotation
  const moveX = state.x - prevX;
  const moveZ = state.z - prevZ;
  const moveDist = Math.hypot(moveX, moveZ);
  if (moveDist > 1e-5) {
    ROLL_AXIS.set(moveZ, 0, -moveX).normalize();
    ROLL_QUAT.setFromAxisAngle(ROLL_AXIS, -moveDist / R);
    ballMesh.quaternion.premultiply(ROLL_QUAT);
  }
}

// Live Half-Float Camera HDRI + Brushed Aluminum Mirror Reflection + Bumper Light Decay
function updateDynamicLighting(nowMs, dt) {
  // Decay bumper & slingshot hit flashes
  for (const b of bumpers) {
    if (b.flash > 0) {
      b.flash = Math.max(0, b.flash - dt * 4.8);
      const pop = 1 + b.flash * 0.16;
      b.group.scale.set(pop, 1 + b.flash * 0.12, pop);
      b.glowMat.emissiveIntensity = 0.9 + b.flash * 3.2;
      if (b.light) b.light.intensity = 1.4 + b.flash * 6.5;
    }
  }
  for (const s of slingshots) {
    if (s.flash > 0) {
      s.flash = Math.max(0, s.flash - dt * 5.2);
      s.mat.emissiveIntensity = 0.85 + s.flash * 2.8;
    }
  }

  let baseLightX = -4.5;
  let baseLightZ = -5.5;
  let baseBright = 0.55;
  let peakBright = 0.72;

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

    keyLight.color.copy(roomLight.keyColor);
    hemiLight.color.copy(roomLight.ambientColor);
    fillLight.color.copy(roomLight.ambientColor);

    const cssColor = `#${roomLight.keyColor.getHexString()}`;
    lightDot.style.background = cssColor;
    lightDot.style.boxShadow = `0 0 10px ${cssColor}`;

    if (hdriUpdated) {
      const nextRT = pmremGenerator.fromEquirectangular(roomLight.envTexture);
      if (liveEnvRT) liveEnvRT.dispose();
      liveEnvRT = nextRT;
      scene.environment = liveEnvRT.texture;
    }

    scene.environmentIntensity = THREE.MathUtils.clamp(0.42 + baseBright * 0.68, 0.35, 1.15);
  } else {
    scene.environmentIntensity = 0.85;
    lightDot.style.background = '#e8c494';
    lightDot.style.boxShadow = '0 0 6px rgba(232, 196, 148, 0.5)';
  }

  const tiltMag = Math.min(1.0, Math.hypot(state.tiltX, state.tiltZ));
  const targetLightX = baseLightX - state.tiltX * 5.8;
  const targetLightZ = baseLightZ - state.tiltZ * 5.8;
  const targetLightY = Math.max(11.0, 15.5 + peakBright * 2.0 - tiltMag * 1.8);

  keyLight.position.x += (targetLightX - keyLight.position.x) * 0.14;
  keyLight.position.z += (targetLightZ - keyLight.position.z) * 0.14;
  keyLight.position.y += (targetLightY - keyLight.position.y) * 0.14;

  if (roomLight.active) {
    keyLight.intensity = 0.48 + peakBright * 0.92;
    hemiLight.intensity = 0.08 + baseBright * 0.16;
    fillLight.intensity = 0.05 + baseBright * 0.10;
  } else {
    keyLight.intensity = 1.35;
    hemiLight.intensity = 0.28;
    fillLight.intensity = 0.16;
  }

  fillLight.position.set(-keyLight.position.x * 0.7, 10.5, -keyLight.position.z * 0.7);

  if (scene.environmentRotation) {
    scene.environmentRotation.set(state.tiltZ * 0.38, 0, -state.tiltX * 0.38);
  }
}

// UI & Permissions
async function enableRoomCamera() {
  const ok = await roomLight.start();
  if (ok) {
    camLabel.textContent = 'Room Light';
  } else {
    camLabel.textContent = 'Studio Light';
    scene.environment = studioEnvRT.texture;
    deckMaterial.map = brushedAluminum.fallbackMap;
    deckMaterial.needsUpdate = true;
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
  leftFlipZone.classList.remove('hidden');
  rightFlipZone.classList.remove('hidden');
  state.needsAutoZero = true;
  launchBall(true);
}

startBtn.addEventListener('click', requestSensorsAndStart);

drainOverlay.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  sound.unlock();
  if (state.phase === 'drained') {
    launchBall(true);
  }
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
    keyLight.color.setHex(0xfff0dd);
    hemiLight.color.setHex(0xffe8cc);
    fillLight.color.setHex(0xcfe4ff);
    camLabel.textContent = 'Studio Light';
  } else {
    await enableRoomCamera();
  }
});

// Initial ball rest position for background preview
ballMesh.position.set(0, BOARD.ballRadius, -activeHeight * 0.2);

// Main Animation Loop
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const frameDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  // 8 substeps per frame for fast, tunnel-free pinball & flipper physics
  const subSteps = 8;
  const subDt = frameDt / subSteps;
  for (let i = 0; i < subSteps; i++) {
    stepPhysics(subDt);
  }

  ballMesh.position.set(state.x, state.y, state.z);
  contactShadow.position.set(state.x, 0.008, state.z);
  contactShadow.visible = ballMesh.visible;

  // Accurate off-axis 3D box parallax (outer frame stays 100% locked to screen edges)
  const targetEyeX = -state.tiltX * 3.1;
  const targetEyeZ = -state.tiltZ * 3.1;
  smoothEyeX += (targetEyeX - smoothEyeX) * 0.14;
  smoothEyeZ += (targetEyeZ - smoothEyeZ) * 0.14;
  updateOffAxisCamera(smoothEyeX, smoothEyeZ);

  updateDynamicLighting(now, frameDt);
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
