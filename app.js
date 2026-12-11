import * as THREE from 'three';
import { BOARD, LEVELS } from './levels.js';
import { createWoodTextures, createContactShadowTexture } from './textures.js';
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

// Renderer Setup
const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
container.appendChild(renderer.domElement);

// Scene & Camera
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x16100c);

const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.5, 80);
let baseCamY = 26;

function updateCameraFraming() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();

  const totalW = BOARD.width + BOARD.frameWidth * 2 + 0.5;
  const totalH = BOARD.height + BOARD.frameWidth * 2 + 1.4; // room for top HUD
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);

  const distH = (totalH / 2) / Math.tan(vFov / 2);
  const distW = (totalW / 2) / Math.tan(hFov / 2);
  baseCamY = Math.max(distH, distW);

  camera.position.set(0, baseCamY, 1.35);
  camera.lookAt(0, -0.2, 0);
}
updateCameraFraming();
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  updateCameraFraming();
});

// Environment Map (Studio fallback + live room-camera reflection)
const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();

function createStudioEnvMap() {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x201812);

  // Warm overhead softbox
  const softbox = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 14),
    new THREE.MeshBasicMaterial({ color: 0xfff5e4, side: THREE.DoubleSide })
  );
  softbox.position.set(-3, 9, -2);
  softbox.lookAt(0, 0, 0);
  envScene.add(softbox);

  // Cool side window highlight
  const windowLight = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 12),
    new THREE.MeshBasicMaterial({ color: 0xd8ecff, side: THREE.DoubleSide })
  );
  windowLight.position.set(10, 4, 3);
  windowLight.lookAt(0, 0, 0);
  envScene.add(windowLight);

  // Warm rim accent
  const rim = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 6),
    new THREE.MeshBasicMaterial({ color: 0xffc88a, side: THREE.DoubleSide })
  );
  rim.position.set(-8, 3, 8);
  rim.lookAt(0, 0, 0);
  envScene.add(rim);

  // Wood bounce floor
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.MeshBasicMaterial({ color: 0x7a4e2a, side: THREE.DoubleSide })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4;
  envScene.add(floor);

  const rt = pmremGenerator.fromScene(envScene, 0.04);
  return rt;
}

const studioEnvRT = createStudioEnvMap();
let liveEnvRT = null;
scene.environment = studioEnvRT.texture;

// Lights
const hemiLight = new THREE.HemisphereLight(0xfff5e8, 0x4a2f1a, 0.72);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff4e2, 2.35);
keyLight.position.set(-5.5, 16, -6.5);
keyLight.castShadow = true;
const shadowRes = isMobile ? 1024 : 2048;
keyLight.shadow.mapSize.set(shadowRes, shadowRes);
keyLight.shadow.camera.near = 4;
keyLight.shadow.camera.far = 36;
keyLight.shadow.camera.left = -7.5;
keyLight.shadow.camera.right = 7.5;
keyLight.shadow.camera.top = 10.5;
keyLight.shadow.camera.bottom = -10.5;
keyLight.shadow.bias = -0.0005;
keyLight.shadow.normalBias = 0.025;
keyLight.shadow.radius = 3.2;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xcfe4ff, 0.55);
fillLight.position.set(7, 10, 6);
scene.add(fillLight);

// Procedural PBR Wood Materials
const deckWood = createWoodTextures({
  baseColor: [216, 174, 122],
  grainColor: [176, 128, 76],
  darkRing: [132, 88, 46],
  size: 512,
  grainScaleX: 16,
  grainScaleY: 2.2,
  seed: 2.1,
});
deckWood.map.repeat.set(0.14, 0.14);
deckWood.bumpMap.repeat.set(0.14, 0.14);
deckWood.roughnessMap.repeat.set(0.14, 0.14);

const deckMaterial = new THREE.MeshPhysicalMaterial({
  map: deckWood.map,
  bumpMap: deckWood.bumpMap,
  bumpScale: 0.018,
  roughnessMap: deckWood.roughnessMap,
  roughness: 0.58,
  metalness: 0.02,
  clearcoat: 0.42,
  clearcoatRoughness: 0.28,
});

const walnutWood = createWoodTextures({
  baseColor: [118, 72, 38],
  grainColor: [82, 46, 22],
  darkRing: [54, 28, 12],
  size: 512,
  grainScaleX: 14,
  grainScaleY: 3.0,
  seed: 7.4,
});

const wallMaterial = new THREE.MeshPhysicalMaterial({
  map: walnutWood.map,
  bumpMap: walnutWood.bumpMap,
  bumpScale: 0.024,
  roughnessMap: walnutWood.roughnessMap,
  roughness: 0.52,
  metalness: 0.03,
  clearcoat: 0.35,
  clearcoatRoughness: 0.3,
});

const holeInteriorMaterial = new THREE.MeshStandardMaterial({
  color: 0x26160b,
  roughness: 0.9,
  metalness: 0.0,
});

const brassMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xe6b85c,
  metalness: 0.92,
  roughness: 0.22,
  clearcoat: 0.6,
});

// Silver Chrome Marble
const marbleMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xf4f7fa,
  metalness: 1.0,
  roughness: 0.045,
  clearcoat: 1.0,
  clearcoatRoughness: 0.03,
  envMapIntensity: 1.45,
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
  opacity: 0.78,
});
const contactShadow = new THREE.Mesh(
  new THREE.PlaneGeometry(BOARD.marbleRadius * 2.75, BOARD.marbleRadius * 2.75),
  contactShadowMat
);
contactShadow.rotation.x = -Math.PI / 2;
contactShadow.position.y = 0.008;
scene.add(contactShadow);

// Build Static Outer Wooden Frame & Dark Sub-box
const frameGroup = new THREE.Group();
scene.add(frameGroup);

function buildOuterFrame() {
  const fw = BOARD.frameWidth;
  const fh = BOARD.frameHeight;
  const hw = BOARD.width / 2;
  const hh = BOARD.height / 2;
  const baseY = -BOARD.thickness;
  const totalH = fh + BOARD.thickness;

  // Top & Bottom rails
  const tbGeo = new THREE.BoxGeometry(BOARD.width + fw * 2, totalH, fw);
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
  const lrGeo = new THREE.BoxGeometry(fw, totalH, BOARD.height);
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

  // Dark recessed cavity beneath the board so holes look genuinely deep
  const cavity = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD.width + 0.4, BOARD.height + 0.4),
    new THREE.MeshStandardMaterial({ color: 0x090604, roughness: 0.95 })
  );
  cavity.rotation.x = -Math.PI / 2;
  cavity.position.y = -BOARD.thickness - 0.55;
  frameGroup.add(cavity);
}
buildOuterFrame();

// Level Geometry Container
let levelGroup = new THREE.Group();
scene.add(levelGroup);
let currentLevelIndex = 0;
let currentLevel = LEVELS[0];
let goalRingMesh = null;

function disposeGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
  });
  scene.remove(group);
}

function loadLevel(index) {
  currentLevelIndex = ((index % LEVELS.length) + LEVELS.length) % LEVELS.length;
  currentLevel = LEVELS[currentLevelIndex];
  levelBtn.textContent = currentLevel.name;

  disposeGroup(levelGroup);
  levelGroup = new THREE.Group();
  scene.add(levelGroup);

  // 1. Extruded Wooden Board with Real Physical Holes
  const hw = BOARD.width / 2;
  const hh = BOARD.height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  for (const h of currentLevel.holes) {
    const holePath = new THREE.Path();
    // Shape Y maps to -World Z when rotated by -PI/2 around X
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
  const rimGeo = new THREE.TorusGeometry(BOARD.holeRadius + 0.015, 0.026, 10, 32);
  for (const h of currentLevel.holes) {
    const rim = new THREE.Mesh(rimGeo, holeInteriorMaterial);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(h.x, 0.002, h.z);
    rim.receiveShadow = true;
    levelGroup.add(rim);
  }

  // 3. Wooden Maze Walls
  for (const w of currentLevel.walls) {
    const geo = new THREE.BoxGeometry(w.w, BOARD.wallHeight, w.d);
    const mesh = new THREE.Mesh(geo, wallMaterial);
    mesh.position.set(w.x, BOARD.wallHeight / 2, w.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    levelGroup.add(mesh);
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
  startRing.position.set(currentLevel.start.x, 0.006, currentLevel.start.z);
  levelGroup.add(startRing);

  // 5. Brass Goal Ring & Recessed Dish
  goalRingMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.055, 14, 36),
    brassMaterial
  );
  goalRingMesh.rotation.x = Math.PI / 2;
  goalRingMesh.position.set(currentLevel.goal.x, 0.025, currentLevel.goal.z);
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
  goalCenter.position.set(currentLevel.goal.x, 0.005, currentLevel.goal.z);
  levelGroup.add(goalCenter);
}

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
  // Tilt input in normalized [-1, 1] range
  tiltX: 0,
  tiltZ: 0,
  // Raw device orientation
  hasDeviceTilt: false,
  rawBeta: 0,
  rawGamma: 0,
  zeroBeta: 20, // Comfortable default iPhone holding angle
  zeroGamma: 0,
  needsAutoZero: true,
};

function dropMarbleAtStart() {
  state.phase = 'dropping';
  state.x = currentLevel.start.x;
  state.z = currentLevel.start.z;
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
    // Auto-zero to the user's current comfortable holding posture (clamped to sane range)
    state.zeroBeta = Math.max(-25, Math.min(55, e.beta));
    state.zeroGamma = Math.max(-25, Math.min(25, e.gamma));
    state.needsAutoZero = false;
  }

  const maxAngle = 24; // degrees for full tilt
  const dx = THREE.MathUtils.clamp((e.gamma - state.zeroGamma) / maxAngle, -1, 1);
  const dz = THREE.MathUtils.clamp((e.beta - state.zeroBeta) / maxAngle, -1, 1);

  state.tiltX = dx;
  state.tiltZ = dz;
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
  state.tiltX = THREE.MathUtils.clamp((e.clientX - dragStartX) / 90, -1, 1);
  state.tiltZ = THREE.MathUtils.clamp((e.clientY - dragStartY) / 90, -1, 1);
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
  state.tiltX += (kx * 0.72 - state.tiltX) * 0.18;
  state.tiltZ += (kz * 0.72 - state.tiltZ) * 0.18;
}

// Physics Step (fixed sub-steps for rock-solid collision)
const ROLL_AXIS = new THREE.Vector3();
const ROLL_QUAT = new THREE.Quaternion();
const UP_VEC = new THREE.Vector3(0, 1, 0);

function stepPhysics(dt) {
  const R = BOARD.marbleRadius;
  const hw = BOARD.width / 2 - R;
  const hh = BOARD.height / 2 - R;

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

    // Keep falling marble inside the circular hole shaft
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

  // Cap max speed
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
  for (const wall of currentLevel.walls) {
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
  for (const hole of currentLevel.holes) {
    const dx = hole.x - state.x;
    const dz = hole.z - state.z;
    const dist = Math.hypot(dx, dz);

    if (dist < BOARD.holeRadius + R * 0.25) {
      // Gentle beveled rim pull toward the hole center
      if (dist > 0.001) {
        const pullFactor = 1 - dist / (BOARD.holeRadius + R * 0.25);
        const pull = pullFactor * 14.0 * dt;
        state.vx += (dx / dist) * pull;
        state.vz += (dz / dist) * pull;
      }

      // Slight visual dip as the ball rolls over the hole lip
      if (dist < BOARD.holeRadius) {
        const ratio = Math.min(1, dist / BOARD.holeRadius);
        dipY = Math.max(dipY, (1 - ratio * ratio) * 0.16);
      }

      // Past the tipping point -> drop through the hole!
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
  const gdx = currentLevel.goal.x - state.x;
  const gdz = currentLevel.goal.z - state.z;
  const gDist = Math.hypot(gdx, gdz);
  if (gDist < 0.48) {
    state.phase = 'won';
    state.x = currentLevel.goal.x;
    state.z = currentLevel.goal.z;
    state.y = R - 0.04;
    state.vx = 0;
    state.vz = 0;
    sound.playWin();
    winTimeEl.textContent = `${state.elapsed.toFixed(1)}s`;
    winSubEl.textContent = `${currentLevel.name} cleared — nice steady hands!`;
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

// Room Lighting Integration
function updateRoomLighting(nowMs) {
  if (!roomLight.active) {
    lightDot.style.background = '#e8c494';
    lightDot.style.boxShadow = '0 0 6px rgba(232, 196, 148, 0.5)';
    return;
  }

  const envUpdated = roomLight.update(nowMs);

  // Move directional key light based on room's brightest direction
  const targetX = roomLight.dirX * 11.5;
  const targetZ = roomLight.dirY * 12.5;
  keyLight.position.x += (targetX - keyLight.position.x) * 0.08;
  keyLight.position.z += (targetZ - keyLight.position.z) * 0.08;
  keyLight.position.y = 14.5 + roomLight.brightness * 3.0;

  // Apply warm/cool color tint & brightness
  keyLight.color.copy(roomLight.color);
  keyLight.intensity = 1.65 + roomLight.brightness * 1.45;
  hemiLight.color.copy(roomLight.color);
  hemiLight.intensity = 0.52 + roomLight.brightness * 0.45;

  // Update HUD indicator dot to show detected room light color
  const cssColor = `#${roomLight.color.getHexString()}`;
  lightDot.style.background = cssColor;
  lightDot.style.boxShadow = `0 0 9px ${cssColor}`;

  // Update chrome marble live environment map
  if (envUpdated) {
    const nextRT = pmremGenerator.fromEquirectangular(roomLight.envTexture);
    if (liveEnvRT) liveEnvRT.dispose();
    liveEnvRT = nextRT;
    scene.environment = liveEnvRT.texture;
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

  // iOS 13+ DeviceOrientation permission MUST be requested inside a click handler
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

  // Optional front-camera room lighting
  if (useCameraCheck.checked) {
    await enableRoomCamera();
  } else {
    camLabel.textContent = 'Studio Light';
  }

  // Keep iPhone screen awake while playing if supported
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
    keyLight.color.setHex(0xfff4e2);
    keyLight.intensity = 2.35;
    keyLight.position.set(-5.5, 16, -6.5);
    hemiLight.color.setHex(0xfff5e8);
    hemiLight.intensity = 0.72;
    camLabel.textContent = 'Studio Light';
  } else {
    await enableRoomCamera();
  }
});

// Initialize Level 1
loadLevel(0);
marbleMesh.position.set(currentLevel.start.x, BOARD.marbleRadius, currentLevel.start.z);

// Main Animation Loop
let lastTime = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const frameDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  updateKeyboardTilt();

  // Fixed-step sub-stepping for smooth, tunnel-free physics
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
  contactShadowMat.opacity = 0.78 * Math.max(0, 1 - heightAboveBoard * 0.28) * inHoleFade;
  contactShadow.visible = marbleMesh.visible && contactShadowMat.opacity > 0.02;

  // Subtle 3D parallax camera tilt so the board feels like a real physical box inside the phone
  const targetCamX = state.tiltX * 1.15;
  const targetCamZ = 1.35 + state.tiltZ * 1.15;
  camera.position.x += (targetCamX - camera.position.x) * 0.08;
  camera.position.z += (targetCamZ - camera.position.z) * 0.08;
  camera.position.y = baseCamY;
  camera.lookAt(0, -0.2, 0);

  // Subtle pulse on brass goal ring
  if (goalRingMesh) {
    const s = 1 + Math.sin(now * 0.004) * 0.025;
    goalRingMesh.scale.set(s, s, 1);
  }

  // Update timer HUD
  if (state.phase === 'playing') {
    timerEl.textContent = `${state.elapsed.toFixed(1)}s`;
  }

  updateRoomLighting(now);
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
