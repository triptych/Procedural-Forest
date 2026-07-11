import { state as noiseState } from './noise.js';
import { CHUNK, WATER, terrainHeight } from './terrain.js';
import { buildChunk, updateChunks, disposeAllChunks, chunks } from './chunks.js';
import { createSky } from './sky.js';
import { windUniform } from './materials.js';
import { updateAnimals, updateFish, updateButterflies } from './animals.js';
import {
  EYE, walker, view, isCoarsePointer, setupKeyboardMouse, setupTouch, stepWalker,
} from './controls.js';

// ---------------------------------------------------------------
// Renderer / scene / camera
// ---------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
const coarse = isCoarsePointer();
renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.75 : 2.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc4d8);
scene.fog = new THREE.FogExp2(0xa8c3b8, 0.0085);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 900);

const hemi = new THREE.HemisphereLight(0xbcd8e8, 0x2e3d26, 0.75);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffe3b0, 1.35);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.camera.near = 10;
sun.shadow.camera.far = 500;
sun.shadow.camera.left = -160;
sun.shadow.camera.right = 160;
sun.shadow.camera.top = 160;
sun.shadow.camera.bottom = -160;
sun.shadow.bias = -0.0006;
scene.add(sun);
scene.add(sun.target);

const sky = createSky(scene);

setupKeyboardMouse(renderer);
setupTouch(renderer, coarse);

// ---------------------------------------------------------------
// World generation / regeneration
// ---------------------------------------------------------------
function generate() {
  disposeAllChunks(scene);
  walker.x = 10; walker.z = 10;
  const ccx = Math.floor(walker.x / CHUNK);
  const ccz = Math.floor(walker.z / CHUNK);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) buildChunk(scene, ccx + dx, ccz + dz);
  }
  walker.y = terrainHeight(walker.x, walker.z) + EYE;
  view.yaw = Math.PI * 0.25;
  view.pitch = -0.05;
  document.getElementById('seedLabel').textContent = 'seed ' + noiseState.SEED.toString(16);
}

document.getElementById('regen').addEventListener('click', (e) => {
  noiseState.SEED = (Math.random() * 0xffffffff) >>> 0;
  generate();
  e.target.blur();
});

// ---------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  stepWalker(dt);
  updateChunks(scene, walker);
  windUniform.value = t;

  // Wade, don't sink, when crossing water
  const groundY = Math.max(terrainHeight(walker.x, walker.z), WATER - 0.9) + EYE;
  walker.y += (groundY - walker.y) * Math.min(1, dt * 8);

  camera.position.set(walker.x, walker.y, walker.z);
  camera.rotation.set(0, 0, 0);
  camera.rotateY(view.yaw);
  camera.rotateX(view.pitch);

  sky.updateDayNight(t, walker, sun, hemi);

  // Ripple every loaded water tile; drift every chunk's motes
  for (const c of chunks.values()) {
    if (c.water) {
      const wpos = c.water.geometry.attributes.position;
      const base = c.waterBase;
      for (let i = 0; i < wpos.count; i++) {
        const x = base[i * 3], z = base[i * 3 + 2];
        wpos.setY(i, WATER +
          Math.sin(x * 0.22 + t * 1.1) * 0.09 +
          Math.cos(z * 0.19 + x * 0.05 + t * 0.8) * 0.09);
      }
      wpos.needsUpdate = true;
      c.water.geometry.computeVertexNormals();
    }
    if (c.motes) {
      const pos = c.motes.geometry.attributes.position;
      const base = c.moteBase;
      for (let i = 0; i < pos.count; i++) {
        pos.setX(i, base[i * 3] + Math.sin(t * 0.3 + i) * 0.8);
        pos.setY(i, base[i * 3 + 1] + Math.sin(t * 0.5 + i * 1.7) * 0.5);
        pos.setZ(i, base[i * 3 + 2] + Math.cos(t * 0.25 + i * 0.9) * 0.8);
      }
      pos.needsUpdate = true;
    }
  }

  sky.updateClouds(dt, walker);
  sky.updateBirds(t, walker);
  updateAnimals(dt, t, chunks, walker);
  updateFish(dt, t, chunks, walker);
  updateButterflies(dt, t, chunks);

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

generate();
animate();
