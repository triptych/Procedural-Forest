// ---------------------------------------------------------------
// Sky: stars, sun disc, moon disc, clouds and birds (global, they
// follow the walker), plus the day/night cycle that drives them
// ---------------------------------------------------------------
import { MAT } from './materials.js';
import { chunks } from './chunks.js';

const DAY_LENGTH = 600; // seconds
const SKY_DAY = new THREE.Color(0x9fc4d8);
const SKY_DUSK = new THREE.Color(0xd88a5a);
const SKY_NIGHT = new THREE.Color(0x0a1020);
const FOG_DAY = new THREE.Color(0xa8c3b8);
const FOG_DUSK = new THREE.Color(0xc7906e);
const FOG_NIGHT = new THREE.Color(0x0d1622);
const SUN_DAY = new THREE.Color(0xffe3b0);
const SUN_LOW = new THREE.Color(0xff9a55);
const MOON_COL = new THREE.Color(0x93a7c9);
const WATER_DAY = new THREE.Color(0x2e6f86);
const WATER_NIGHT = new THREE.Color(0x0d2531);
const MOTE_DAY = new THREE.Color(0xfff2c8);
const MOTE_NIGHT = new THREE.Color(0x9fe8b5);
const CLOUD_DAY = new THREE.Color(0xffffff);
const CLOUD_NIGHT = new THREE.Color(0x2b3345);
const _sky = new THREE.Color(), _fog = new THREE.Color();

function mix3(out, cN, cT, cD, wN, wT, wD) {
  out.setRGB(
    cN.r * wN + cT.r * wT + cD.r * wD,
    cN.g * wN + cT.g * wT + cD.g * wD,
    cN.b * wN + cT.b * wT + cD.b * wD
  );
  return out;
}

export function createSky(scene) {
  let stars, starMat;
  {
    const N = 1800;
    const positions = new Float32Array(N * 3);
    const cols = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      // random point on the upper dome
      const a = Math.random() * Math.PI * 2;
      const e = Math.asin(Math.random() * 0.98 + 0.02);
      const r = 640;
      positions.set([
        Math.cos(a) * Math.cos(e) * r,
        Math.sin(e) * r,
        Math.sin(a) * Math.cos(e) * r,
      ], i * 3);
      const b = 0.4 + Math.random() * 0.6;
      const warm = Math.random() * 0.15;
      cols.set([b, b * (1 - warm * 0.3), b * (1 - warm)], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    starMat = new THREE.PointsMaterial({
      size: 1.7, sizeAttenuation: true, vertexColors: true,
      transparent: true, opacity: 0, depthWrite: false, fog: false,
    });
    stars = new THREE.Points(geo, starMat);
    scene.add(stars);
  }

  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(22, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff1c0, fog: false }));
  scene.add(sunDisc);
  const moonDisc = new THREE.Mesh(
    new THREE.SphereGeometry(13, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xdfe8f5, fog: false, transparent: true }));
  scene.add(moonDisc);

  // Clouds
  const cloudPuffs = [];
  let cloudMesh;
  {
    for (let c = 0; c < 16; c++) {
      const cx0 = (Math.random() * 2 - 1) * 700;
      const cz0 = (Math.random() * 2 - 1) * 700;
      const cy = 105 + Math.random() * 55;
      const speed = 2.0 + Math.random() * 2.5;
      const size = 14 + Math.random() * 22;
      const puffN = 5 + Math.floor(Math.random() * 5);
      for (let p = 0; p < puffN; p++) {
        cloudPuffs.push({
          x: cx0 + (Math.random() - 0.5) * size * 1.8,
          y: cy + (Math.random() - 0.5) * size * 0.35,
          z: cz0 + (Math.random() - 0.5) * size * 0.9,
          sx: size * (0.35 + Math.random() * 0.5),
          sy: size * (0.14 + Math.random() * 0.14),
          sz: size * (0.3 + Math.random() * 0.4),
          ry: Math.random() * Math.PI,
          speed,
        });
      }
    }
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0x8b939c, emissiveIntensity: 0.4,
      roughness: 1, transparent: true, opacity: 0.92, fog: false,
    });
    cloudMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), cloudMat, cloudPuffs.length);
    scene.add(cloudMesh);
  }

  // Birds
  const birdFlocks = [];
  {
    const bodyGeo = new THREE.ConeGeometry(0.16, 0.9, 5);
    bodyGeo.rotateX(Math.PI / 2);
    const wingL = new THREE.PlaneGeometry(1.3, 0.45);
    wingL.translate(0.65, 0, 0);
    const wingR = wingL.clone();
    wingR.translate(-1.3, 0, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x26262c, roughness: 1, side: THREE.DoubleSide });
    for (let f = 0; f < 3; f++) {
      const flock = {
        cx: (Math.random() * 2 - 1) * 150,
        cz: (Math.random() * 2 - 1) * 150,
        r: 25 + Math.random() * 35,
        h: 32 + Math.random() * 26,
        speed: 0.22 + Math.random() * 0.18,
        dir: Math.random() < 0.5 ? 1 : -1,
        birds: [],
      };
      const n = 5 + Math.floor(Math.random() * 4);
      for (let b = 0; b < n; b++) {
        const g = new THREE.Group();
        const lw = new THREE.Mesh(wingL, mat);
        const rw = new THREE.Mesh(wingR, mat);
        g.add(new THREE.Mesh(bodyGeo, mat), lw, rw);
        g.scale.setScalar(0.8 + Math.random() * 0.6);
        scene.add(g);
        flock.birds.push({
          g, lw, rw,
          phase: Math.random() * Math.PI * 2,
          flap: 7 + Math.random() * 4,
          ro: (Math.random() - 0.5) * 6,
          ho: (Math.random() - 0.5) * 6,
        });
      }
      birdFlocks.push(flock);
    }
  }

  const sunDir = new THREE.Vector3();

  function updateDayNight(t, walker, sun, hemi) {
    const phase = ((t / DAY_LENGTH) + 0.07) % 1;
    const ang = phase * Math.PI * 2;
    const elev = Math.sin(ang);

    const wD = Math.min(1, Math.max(0, elev * 4));
    const wN = Math.min(1, Math.max(0, -elev * 4));
    const wT = 1 - wD - wN;

    // sky and fog
    scene.background.copy(mix3(_sky, SKY_NIGHT, SKY_DUSK, SKY_DAY, wN, wT, wD));
    scene.fog.color.copy(mix3(_fog, FOG_NIGHT, FOG_DUSK, FOG_DAY, wN, wT, wD));
    scene.fog.density = 0.0085 * wD + 0.011 * wT + 0.006 * wN;

    // sun by day, moon by night: one directional light wearing two hats
    sunDir.set(Math.cos(ang), Math.sin(ang), 0.45).normalize();
    if (elev >= 0) {
      sun.position.set(walker.x, 0, walker.z).addScaledVector(sunDir, 190);
      sun.color.copy(SUN_LOW).lerp(SUN_DAY, wD);
      sun.intensity = 0.25 + 1.1 * Math.pow(wD, 0.7);
    } else {
      sun.position.set(walker.x - sunDir.x * 190, -sunDir.y * 190, walker.z - sunDir.z * 190);
      sun.color.copy(MOON_COL);
      sun.intensity = 0.05 + 0.15 * wN;
    }
    sun.target.position.set(walker.x, 0, walker.z);

    hemi.intensity = 0.1 + 0.65 * wD + 0.25 * wT;

    // celestial bodies ride a dome around the walker
    sunDisc.position.set(
      walker.x + sunDir.x * 620, sunDir.y * 620, walker.z + sunDir.z * 620);
    sunDisc.visible = elev > -0.08;
    moonDisc.position.set(
      walker.x - sunDir.x * 620, -sunDir.y * 620, walker.z - sunDir.z * 620);
    moonDisc.material.opacity = wN;
    moonDisc.visible = wN > 0.02;

    // stars wheel slowly overhead
    starMat.opacity = wN;
    stars.visible = wN > 0.01;
    stars.position.set(walker.x, 0, walker.z);
    stars.rotation.y = t * 0.006;

    // the world dims with the sky
    cloudMesh.material.color.copy(CLOUD_DAY).lerp(CLOUD_NIGHT, wN);
    cloudMesh.material.emissiveIntensity = 0.05 + 0.35 * wD;
    MAT.water.color.copy(WATER_DAY).lerp(WATER_NIGHT, wN);
    MAT.mote.color.copy(MOTE_DAY).lerp(MOTE_NIGHT, wN);
    MAT.mote.opacity = 0.55 + 0.3 * wN;          // fireflies after dark
    MAT.rune.emissiveIntensity = 0.7 + 1.1 * wN; // the runes wake at night
    for (const c of chunks.values()) {
      for (const g of c.glows) g.intensity = 0.4 + 1.5 * wN;
    }
  }

  const _cm = new THREE.Matrix4();
  const _cp = new THREE.Vector3();
  const _cq = new THREE.Quaternion();
  const _cs = new THREE.Vector3();
  const _ce = new THREE.Euler();

  function updateClouds(dt, walker) {
    cloudPuffs.forEach((p, i) => {
      p.x += p.speed * dt;
      if (p.x - walker.x > 780) p.x -= 1560;
      if (p.x - walker.x < -780) p.x += 1560;
      if (p.z - walker.z > 780) p.z -= 1560;
      if (p.z - walker.z < -780) p.z += 1560;
      _ce.set(0, p.ry, 0);
      _cq.setFromEuler(_ce);
      _cp.set(p.x, p.y, p.z);
      _cs.set(p.sx, p.sy, p.sz);
      _cm.compose(_cp, _cq, _cs);
      cloudMesh.setMatrixAt(i, _cm);
    });
    cloudMesh.instanceMatrix.needsUpdate = true;
  }

  function updateBirds(t, walker) {
    for (const fl of birdFlocks) {
      if (Math.hypot(fl.cx - walker.x, fl.cz - walker.z) > 320) {
        fl.cx = walker.x + (Math.random() - 0.5) * 260;
        fl.cz = walker.z + (Math.random() - 0.5) * 260;
      }
      for (const b of fl.birds) {
        const a = (t * fl.speed + b.phase) * fl.dir;
        const r = fl.r + b.ro + Math.sin(t * 0.4 + b.phase) * 2;
        b.g.position.set(
          fl.cx + Math.cos(a) * r,
          fl.h + b.ho + Math.sin(t * 0.7 + b.phase * 2) * 1.5,
          fl.cz + Math.sin(a) * r
        );
        b.g.rotation.y = Math.atan2(-Math.sin(a) * fl.dir, Math.cos(a) * fl.dir);
        const flap = Math.sin(t * b.flap + b.phase) * 0.7;
        b.lw.rotation.z = flap;
        b.rw.rotation.z = -flap;
      }
    }
  }

  return { updateDayNight, updateClouds, updateBirds };
}
