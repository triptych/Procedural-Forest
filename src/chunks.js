// ---------------------------------------------------------------
// Chunk streaming: the world exists as 3x3 tiles around you, and
// new ground is grown just before you step onto it
// ---------------------------------------------------------------
import { mulberry32, hash2, fbm, state as noiseState } from './noise.js';
import { CHUNK, WATER, terrainHeight, terrainSlope, forestDensity, pathAmount } from './terrain.js';
import { MAT, GEO, withColors, _m, _p, _q, _q2, _s, _e, _c } from './materials.js';
import { buildAnimalsChunk, buildFishChunk, buildButterfliesChunk } from './animals.js';

export const chunks = new Map();

function chunkKey(cx, cz) { return cx + ',' + cz; }

function chunkSeed(cx, cz) {
  let h = Math.imul(cx, 0x27d4eb2f) ^ Math.imul(cz, 0x165667b1) ^ noiseState.SEED;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
}

function buildTerrainChunk(group, ox, oz, chunk) {
  const SEGS = 96;
  const geo = new THREE.PlaneGeometry(CHUNK, CHUNK, SEGS, SEGS);
  geo.rotateX(-Math.PI / 2);
  geo.translate(ox + CHUNK / 2, 0, oz + CHUNK / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const normals = new Float32Array(pos.count * 3);
  const moss = new THREE.Color(0x3f6b34);
  const grass = new THREE.Color(0x577f3b);
  const dirt = new THREE.Color(0x5b4a33);
  const rock = new THREE.Color(0x6f7268);
  const sand = new THREE.Color(0x8d7c55);
  const path = new THREE.Color(0x8a7350);
  const tmp = new THREE.Color();
  const ne = 0.9;
  let minH = Infinity;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    if (h < minH) minH = h;

    // analytic normals from the height field: no seams between chunks
    const nx = terrainHeight(x - ne, z) - terrainHeight(x + ne, z);
    const nz = terrainHeight(x, z - ne) - terrainHeight(x, z + ne);
    const inv = 1 / Math.hypot(nx, 2 * ne, nz);
    normals[i * 3] = nx * inv;
    normals[i * 3 + 1] = 2 * ne * inv;
    normals[i * 3 + 2] = nz * inv;

    const slope = terrainSlope(x, z);
    const mottle = fbmMottle(x, z);
    tmp.copy(moss).lerp(grass, mottle);
    if (slope > 0.45) tmp.lerp(rock, Math.min(1, (slope - 0.45) * 2.2));
    else if (mottle < 0.38) tmp.lerp(dirt, 0.5);
    if (h < WATER + 1.4) tmp.lerp(sand, Math.min(1, (WATER + 1.4 - h) * 0.7));
    const onPath = pathAmount(x, z);
    if (onPath > 0 && h > WATER + 0.5) tmp.lerp(path, Math.min(1, onPath * 3));
    tmp.multiplyScalar(0.9 + hash2(Math.round(x * 10), Math.round(z * 10)) * 0.2);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));

  const mesh = new THREE.Mesh(geo, MAT.terrain);
  mesh.receiveShadow = true;
  group.add(mesh);
  chunk.minH = minH;
}

function fbmMottle(x, z) {
  return fbm(x * 0.09 + 7, z * 0.09 + 3, 3);
}

function buildTreesChunk(group, ox, oz, rng, nearSite) {
  // Conifers
  const cSpots = [];
  for (let a = 0; a < 100 * 12 && cSpots.length < 100; a++) {
    const x = ox + rng() * CHUNK, z = oz + rng() * CHUNK;
    if (forestDensity(x, z) < 0.42) continue;
    if (terrainSlope(x, z) > 0.85) continue;
    if (pathAmount(x, z) > 0.15) continue;
    const h = terrainHeight(x, z);
    if (h < WATER + 0.8) continue;
    if (nearSite(x, z, 3)) continue;
    cSpots.push({ x, z, h, s: 0.7 + rng() * 1.5, r: rng() * Math.PI * 2 });
  }
  if (cSpots.length) {
    const trunks = new THREE.InstancedMesh(GEO.coniferTrunk, MAT.coniferTrunk, cSpots.length);
    const tierMeshes = GEO.tiers.map(t => withColors(new THREE.InstancedMesh(t.g, MAT.coniferLeaf, cSpots.length)));
    const deep = new THREE.Color(0x1f4d2b);
    const bright = new THREE.Color(0x4d7a33);
    cSpots.forEach((t, i) => {
      _e.set((rng() - 0.5) * 0.06, t.r, (rng() - 0.5) * 0.06);
      _q.setFromEuler(_e);
      _p.set(t.x, t.h - 0.3, t.z);
      _s.setScalar(t.s);
      _m.compose(_p, _q, _s);
      trunks.setMatrixAt(i, _m);
      _c.copy(deep).lerp(bright, rng());
      const shade = 0.85 + rng() * 0.3;
      tierMeshes.forEach((tm, k) => {
        tm.setMatrixAt(i, _m);
        tm.setColorAt(i, _c.clone().multiplyScalar(shade * (1 + k * 0.05)));
      });
    });
    trunks.castShadow = true; trunks.receiveShadow = true;
    group.add(trunks);
    tierMeshes.forEach(tm => { tm.castShadow = true; tm.receiveShadow = true; group.add(tm); });
  }

  // Broadleaf along clearing edges
  const bSpots = [];
  for (let a = 0; a < 40 * 14 && bSpots.length < 40; a++) {
    const x = ox + rng() * CHUNK, z = oz + rng() * CHUNK;
    const d = forestDensity(x, z);
    if (d < 0.30 || d > 0.55) continue;
    if (terrainSlope(x, z) > 0.7) continue;
    if (pathAmount(x, z) > 0.15) continue;
    const h = terrainHeight(x, z);
    if (h < WATER + 0.8) continue;
    if (nearSite(x, z, 0)) continue;
    bSpots.push({ x, z, h, s: 0.8 + rng() * 1.2, r: rng() * Math.PI * 2 });
  }
  if (bSpots.length) {
    const trunks = new THREE.InstancedMesh(GEO.broadTrunk, MAT.broadTrunk, bSpots.length);
    const canopy = withColors(new THREE.InstancedMesh(GEO.broadCanopy, MAT.broadCanopy, bSpots.length));
    const gold = new THREE.Color(0x9aa93f);
    const green = new THREE.Color(0x5d8a3c);
    bSpots.forEach((t, i) => {
      _e.set((rng() - 0.5) * 0.1, t.r, (rng() - 0.5) * 0.1);
      _q.setFromEuler(_e);
      _p.set(t.x, t.h - 0.2, t.z);
      _s.set(t.s, t.s * (0.9 + rng() * 0.3), t.s);
      _m.compose(_p, _q, _s);
      trunks.setMatrixAt(i, _m);
      canopy.setMatrixAt(i, _m);
      canopy.setColorAt(i, _c.copy(green).lerp(gold, rng() * 0.7).multiplyScalar(0.85 + rng() * 0.3));
    });
    trunks.castShadow = true;
    canopy.castShadow = true; canopy.receiveShadow = true;
    group.add(trunks, canopy);
  }
}

function buildUndergrowthChunk(group, ox, oz, rng) {
  const G = 1600;
  const grassM = withColors(new THREE.InstancedMesh(GEO.blade, MAT.grass, G));
  const dry = new THREE.Color(0x7d8a3e);
  const lush = new THREE.Color(0x4a7a35);
  let i = 0;
  for (let a = 0; a < G * 4 && i < G; a++) {
    const x = ox + rng() * CHUNK, z = oz + rng() * CHUNK;
    if (terrainSlope(x, z) > 0.75) continue;
    if (pathAmount(x, z) > 0.1) continue;
    const h = terrainHeight(x, z);
    if (h < WATER + 0.3) continue;
    _e.set((rng() - 0.5) * 0.5, rng() * Math.PI * 2, (rng() - 0.5) * 0.5);
    _q.setFromEuler(_e);
    _p.set(x, h, z);
    const s = 0.5 + rng() * 1.1;
    _s.set(s, s * (0.7 + rng() * 0.8), s);
    _m.compose(_p, _q, _s);
    grassM.setMatrixAt(i, _m);
    grassM.setColorAt(i, _c.copy(lush).lerp(dry, rng()).multiplyScalar(0.8 + rng() * 0.4));
    i++;
  }
  grassM.count = i;
  grassM.receiveShadow = true;
  group.add(grassM);

  const F = 100;
  const ferns = withColors(new THREE.InstancedMesh(GEO.frond, MAT.fern, F));
  const fernC = new THREE.Color(0x2f6b38);
  let f = 0;
  for (let a = 0; a < F * 8 && f < F; a++) {
    const x = ox + rng() * CHUNK, z = oz + rng() * CHUNK;
    if (forestDensity(x, z) < 0.5) continue;
    const h = terrainHeight(x, z);
    if (h < WATER + 0.5) continue;
    _e.set((rng() - 0.5) * 0.9, rng() * Math.PI * 2, 0);
    _q.setFromEuler(_e);
    _p.set(x, h, z);
    _s.setScalar(0.6 + rng() * 1.0);
    _m.compose(_p, _q, _s);
    ferns.setMatrixAt(f, _m);
    ferns.setColorAt(f, _c.copy(fernC).multiplyScalar(0.75 + rng() * 0.5));
    f++;
  }
  ferns.count = f;
  group.add(ferns);

  return buildFlowersChunk(group, ox, oz, rng);
}

const FLOWER_HUES = [0xd94f6b, 0xe0d24a, 0xdedbe8, 0x9a6fd8, 0xe08a3c];

function buildFlowersChunk(group, ox, oz, rng) {
  const N = 70;
  const stems = withColors(new THREE.InstancedMesh(GEO.flowerStem, MAT.grass, N));
  const petalsA = withColors(new THREE.InstancedMesh(GEO.flowerPetals, MAT.flower, N));
  const petalsB = withColors(new THREE.InstancedMesh(GEO.flowerPetals, MAT.flower, N));
  const centers = new THREE.InstancedMesh(GEO.flowerCenter, MAT.flowerCenter, N);
  const stemC = new THREE.Color(0x4a7a35);
  const spots = [];
  let n = 0;
  for (let a = 0; a < N * 6 && n < N; a++) {
    const x = ox + rng() * CHUNK, z = oz + rng() * CHUNK;
    if (forestDensity(x, z) > 0.55) continue;
    if (terrainSlope(x, z) > 0.5) continue;
    if (pathAmount(x, z) > 0.1) continue;
    const h = terrainHeight(x, z);
    if (h < WATER + 0.4) continue;
    spots.push({ x, z, h });

    const s = 0.7 + rng() * 0.6;
    const yaw = rng() * Math.PI * 2;
    _e.set(0, yaw, 0);
    _q.setFromEuler(_e);
    _p.set(x, h, z);
    _s.setScalar(s);
    _m.compose(_p, _q, _s);
    stems.setMatrixAt(n, _m);
    stems.setColorAt(n, _c.copy(stemC).multiplyScalar(0.8 + rng() * 0.4));

    const topY = h + 0.5 * s;
    _e.set(-Math.PI / 2 + (rng() - 0.5) * 0.3, yaw, 0);
    _q.setFromEuler(_e);
    _p.set(x, topY, z);
    _s.setScalar(s);
    _m.compose(_p, _q, _s);
    petalsA.setMatrixAt(n, _m);
    _e.set(-Math.PI / 2 + (rng() - 0.5) * 0.3, yaw + Math.PI / 2, 0);
    _q.setFromEuler(_e);
    _m.compose(_p, _q, _s);
    petalsB.setMatrixAt(n, _m);
    const hue = FLOWER_HUES[Math.floor(rng() * FLOWER_HUES.length)];
    _c.setHex(hue).multiplyScalar(0.85 + rng() * 0.3);
    petalsA.setColorAt(n, _c);
    petalsB.setColorAt(n, _c);

    _p.set(x, topY + 0.02, z);
    _s.setScalar(s);
    _m.compose(_p, _q, _s);
    centers.setMatrixAt(n, _m);

    n++;
  }
  stems.count = n; petalsA.count = n; petalsB.count = n; centers.count = n;
  group.add(stems, petalsA, petalsB, centers);
  return spots;
}

function buildRocksChunk(group, ox, oz, rng) {
  const grey = new THREE.Color(0x77796f);
  const dark = new THREE.Color(0x4d5049);
  const mossy = new THREE.Color(0x5c6b48);
  const wet = new THREE.Color(0x555c58);

  const R = 30;
  const rocks = withColors(new THREE.InstancedMesh(GEO.rock, MAT.rock, R));
  for (let i = 0; i < R; i++) {
    const x = ox + rng() * CHUNK, z = oz + rng() * CHUNK;
    const h = terrainHeight(x, z);
    _e.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
    _q.setFromEuler(_e);
    _p.set(x, h + 0.1, z);
    _s.set(0.3 + rng() * 1.8, 0.25 + rng() * 1.0, 0.3 + rng() * 1.8);
    _m.compose(_p, _q, _s);
    rocks.setMatrixAt(i, _m);
    rocks.setColorAt(i, _c.copy(grey).lerp(dark, rng()));
  }
  rocks.castShadow = true; rocks.receiveShadow = true;
  group.add(rocks);

  const B = 8;
  const boulders = withColors(new THREE.InstancedMesh(GEO.boulder, MAT.rock, B));
  for (let i = 0; i < B; i++) {
    const x = ox + rng() * CHUNK, z = oz + rng() * CHUNK;
    const h = terrainHeight(x, z);
    const s = 1.6 + rng() * 3.4;
    _e.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
    _q.setFromEuler(_e);
    _p.set(x, h + s * 0.2, z);
    _s.set(s, s * (0.6 + rng() * 0.5), s);
    _m.compose(_p, _q, _s);
    boulders.setMatrixAt(i, _m);
    boulders.setColorAt(i, _c.copy(grey).lerp(mossy, rng() * 0.8).multiplyScalar(0.85 + rng() * 0.3));
  }
  boulders.castShadow = true; boulders.receiveShadow = true;
  group.add(boulders);

  const P = 60;
  const pebbles = withColors(new THREE.InstancedMesh(GEO.pebble, MAT.rock, P));
  let n = 0;
  for (let a = 0; a < P * 30 && n < P; a++) {
    const x = ox + rng() * CHUNK, z = oz + rng() * CHUNK;
    const h = terrainHeight(x, z);
    if (Math.abs(h - WATER) > 1.6) continue;
    _e.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
    _q.setFromEuler(_e);
    _p.set(x, h + 0.06, z);
    const s = 0.5 + rng() * 1.6;
    _s.set(s, s * 0.7, s);
    _m.compose(_p, _q, _s);
    pebbles.setMatrixAt(n, _m);
    pebbles.setColorAt(n, _c.copy(grey).lerp(wet, h < WATER + 0.4 ? 0.8 : rng() * 0.4));
    n++;
  }
  pebbles.count = n;
  pebbles.receiveShadow = true;
  group.add(pebbles);
}

// ---------------------------------------------------------------
// Ancient ruins: a chunk sometimes hosts one site, rolled from the
// chunk's own seed so it is always found in the same place
// ---------------------------------------------------------------
function buildRuinsChunk(group, sites, rng, chunk) {
  const stone = new THREE.Color(0x8b857a);
  const mossC = new THREE.Color(0x59684a);

  const MAXB = 420;
  const blocks = withColors(new THREE.InstancedMesh(GEO.block, MAT.stone, MAXB));
  let bi = 0;
  const drums = withColors(new THREE.InstancedMesh(GEO.drum, MAT.stone, 90));
  let di = 0;
  const shafts = withColors(new THREE.InstancedMesh(GEO.shaft, MAT.stone, 4));
  let si = 0;
  const caps = withColors(new THREE.InstancedMesh(GEO.cap, MAT.stone, 4));
  let ci = 0;
  const runes = new THREE.InstancedMesh(GEO.runeSlab, MAT.rune, 8);
  let ri = 0;

  function stoneColor(mossAmt) {
    return _c.copy(stone).lerp(mossC, mossAmt).multiplyScalar(0.82 + rng() * 0.3);
  }
  function addBlockQ(x, y, z, quat, sx, sy, sz, mossAmt) {
    if (bi >= MAXB) return;
    _p.set(x, y, z);
    _s.set(sx, sy, sz);
    _m.compose(_p, quat, _s);
    blocks.setMatrixAt(bi, _m);
    blocks.setColorAt(bi, stoneColor(mossAmt));
    bi++;
  }
  function addBlock(x, y, z, yaw, tilt, sx, sy, sz, mossAmt) {
    _e.set((rng() - 0.5) * 0.06 + (tilt || 0), yaw + (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.06);
    _q.setFromEuler(_e);
    addBlockQ(x, y, z, _q, sx, sy, sz, mossAmt);
  }

  function buildWall(cx, cz, yaw, len, maxRows) {
    const cosT = Math.cos(yaw), sinT = Math.sin(yaw);
    const BW = 1.7, BH = 0.9;
    const cols = Math.max(3, Math.round(len / BW));
    let profile = rng() * maxRows;
    for (let c = 0; c < cols; c++) {
      profile = Math.max(0, Math.min(maxRows, profile + (rng() - 0.5) * 1.7));
      const lx = (c - cols / 2) * BW;
      const wx = cx + lx * cosT, wz = cz + lx * sinT;
      const g = terrainHeight(wx, wz);
      const rows = Math.round(profile);
      for (let r = 0; r < rows; r++) {
        if (rng() < 0.07) continue;
        const mossAmt = Math.max(0, (1 - r / maxRows)) * (0.35 + rng() * 0.4);
        addBlock(wx + (rng() - 0.5) * 0.1, g - 0.25 + (r + 0.5) * BH, wz + (rng() - 0.5) * 0.1,
          yaw, 0, BW * 0.97, BH * 0.96, 0.9, mossAmt);
      }
    }
  }

  function buildArch(cx, cz, yaw, R, pillarH) {
    const cosT = Math.cos(yaw), sinT = Math.sin(yaw);
    const g0 = terrainHeight(cx, cz);
    const BH = 0.85;
    const intact = rng() < 0.3;
    const gapA = 0.3 + rng() * 0.25;
    const gapB = gapA + 0.18 + rng() * 0.3;

    for (const side of [-1, 1]) {
      const wx = cx + side * R * cosT, wz = cz + side * R * sinT;
      const g = terrainHeight(wx, wz);
      let rows = Math.ceil((g0 + pillarH - g) / BH);
      if (!intact && side > 0 && rng() < 0.5) rows = Math.ceil(rows * (0.4 + rng() * 0.4));
      for (let r = 0; r < rows; r++) {
        const mossAmt = Math.max(0, 1 - r / rows) * (0.3 + rng() * 0.35);
        addBlock(wx, g + (r + 0.5) * BH, wz, yaw, 0, 1.15, BH * 0.96, 1.15, mossAmt);
      }
    }

    const segs = 11;
    _e.set(0, yaw, 0);
    _q2.setFromEuler(_e);
    for (let i = 0; i < segs; i++) {
      const frac = (i + 0.5) / segs;
      if (!intact && frac > gapA && frac < gapB) continue;
      const a = Math.PI * frac;
      const lx = Math.cos(a) * R;
      const ly = pillarH + Math.sin(a) * R;
      _e.set(0, 0, a - Math.PI / 2);
      _q.setFromEuler(_e);
      _q.premultiply(_q2);
      addBlockQ(cx + lx * cosT, g0 + ly, cz + lx * sinT, _q, 0.72, 1.0, 1.0, rng() * 0.25);
    }
  }

  for (const site of sites) {
    const g0 = terrainHeight(site.x, site.z);

    const toppled = rng() < 0.3;
    const oScale = 0.8 + rng() * 0.7;
    if (toppled) {
      _e.set(Math.PI / 2 - 0.1 - rng() * 0.1, rng() * Math.PI * 2, 0);
      _q.setFromEuler(_e);
      _p.set(site.x, g0 + 0.7 * oScale, site.z);
      _s.setScalar(oScale);
      _m.compose(_p, _q, _s);
      shafts.setMatrixAt(si++, _m);
      shafts.setColorAt(si - 1, stoneColor(0.45 + rng() * 0.3));
      _e.set(rng() * 0.8, rng() * Math.PI * 2, rng() * 0.8);
      _q.setFromEuler(_e);
      _p.set(site.x + (rng() - 0.5) * 8, g0 + 0.2, site.z + (rng() - 0.5) * 8);
      _m.compose(_p, _q, _s);
      caps.setMatrixAt(ci++, _m);
      caps.setColorAt(ci - 1, stoneColor(0.5));
    } else {
      _e.set((rng() - 0.5) * 0.07, rng() * Math.PI * 2, (rng() - 0.5) * 0.07);
      _q.setFromEuler(_e);
      _p.set(site.x, g0 - 0.4, site.z);
      _s.setScalar(oScale);
      _m.compose(_p, _q, _s);
      shafts.setMatrixAt(si++, _m);
      shafts.setColorAt(si - 1, stoneColor(0.2 + rng() * 0.25));
      _p.y = g0 - 0.4 + 9 * oScale;
      _m.compose(_p, _q, _s);
      caps.setMatrixAt(ci++, _m);
      caps.setColorAt(ci - 1, stoneColor(0.15));
      addBlock(site.x, g0 + 0.25, site.z, rng() * Math.PI, 0, 3.2 * oScale, 0.6, 3.2 * oScale, 0.4);
    }

    if (rng() < 0.65) {
      const ringR = 8 + rng() * 5;
      const nStones = 7 + Math.floor(rng() * 4);
      for (let i = 0; i < nStones; i++) {
        if (rng() < 0.22) continue;
        const a = (i / nStones) * Math.PI * 2 + (rng() - 0.5) * 0.2;
        const sx = site.x + Math.cos(a) * ringR;
        const sz = site.z + Math.sin(a) * ringR;
        const g = terrainHeight(sx, sz);
        const hgt = 2.4 + rng() * 1.4;
        if (rng() < 0.25) {
          addBlock(sx + Math.cos(a) * hgt * 0.4, g + 0.45, sz + Math.sin(a) * hgt * 0.4,
            a + Math.PI / 2, Math.PI / 2 - 0.12, 1.1, hgt, 0.65, 0.6 + rng() * 0.3);
        } else {
          addBlock(sx, g + hgt / 2 - 0.3, sz, a + Math.PI / 2, 0, 1.1, hgt, 0.65, 0.3 + rng() * 0.4);
        }
      }
    }

    const nWalls = 2 + Math.floor(rng() * 2);
    for (let w = 0; w < nWalls; w++) {
      const a = rng() * Math.PI * 2;
      const d = 7 + rng() * (site.r - 9);
      buildWall(site.x + Math.cos(a) * d, site.z + Math.sin(a) * d,
        rng() * Math.PI, 8 + rng() * 9, 3 + Math.floor(rng() * 2));
    }

    const nArch = 1 + (rng() < 0.4 ? 1 : 0);
    for (let a0 = 0; a0 < nArch; a0++) {
      const a = rng() * Math.PI * 2;
      const d = 6 + rng() * (site.r - 10);
      buildArch(site.x + Math.cos(a) * d, site.z + Math.sin(a) * d,
        rng() * Math.PI, 2.2 + rng() * 1.0, 2.6 + rng() * 1.4);
    }

    if (rng() < 0.6) {
      const nCols = 2 + Math.floor(rng() * 3);
      for (let c0 = 0; c0 < nCols; c0++) {
        const a = rng() * Math.PI * 2;
        const d = 4 + rng() * (site.r - 8);
        const px = site.x + Math.cos(a) * d, pz = site.z + Math.sin(a) * d;
        const g = terrainHeight(px, pz);
        const full = 5 + Math.floor(rng() * 3);
        const standing = 1 + Math.floor(rng() * full);
        for (let k = 0; k < standing && di < 88; k++) {
          _e.set(0, rng() * Math.PI, 0);
          _q.setFromEuler(_e);
          _p.set(px + (rng() - 0.5) * 0.08, g + (k + 0.5) * 0.8, pz + (rng() - 0.5) * 0.08);
          _s.setScalar(1);
          _m.compose(_p, _q, _s);
          drums.setMatrixAt(di++, _m);
          drums.setColorAt(di - 1, stoneColor(Math.max(0, 0.5 - k * 0.12)));
        }
        for (let k = standing; k < full && di < 88; k++) {
          _e.set(0, rng() * Math.PI * 2, Math.PI / 2);
          _q.setFromEuler(_e);
          _p.set(px + (rng() - 0.5) * 6, g + 0.5, pz + (rng() - 0.5) * 6);
          _s.setScalar(1);
          _m.compose(_p, _q, _s);
          drums.setMatrixAt(di++, _m);
          drums.setColorAt(di - 1, stoneColor(0.4 + rng() * 0.4));
        }
      }
    }

    const nRubble = 16 + Math.floor(rng() * 12);
    for (let r0 = 0; r0 < nRubble; r0++) {
      const a = rng() * Math.PI * 2;
      const d = rng() * site.r * 0.9;
      const px = site.x + Math.cos(a) * d, pz = site.z + Math.sin(a) * d;
      addBlock(px, terrainHeight(px, pz) + 0.15, pz,
        rng() * Math.PI * 2, (rng() - 0.5) * 0.8,
        0.4 + rng() * 0.9, 0.25 + rng() * 0.5, 0.4 + rng() * 0.9, 0.4 + rng() * 0.5);
    }

    const nRunes = 2 + Math.floor(rng() * 3);
    for (let r0 = 0; r0 < nRunes && ri < 8; r0++) {
      const a = rng() * Math.PI * 2;
      const d = 2.5 + rng() * 6;
      const px = site.x + Math.cos(a) * d, pz = site.z + Math.sin(a) * d;
      _e.set((rng() - 0.5) * 0.35, rng() * Math.PI * 2, (rng() - 0.5) * 0.35);
      _q.setFromEuler(_e);
      _p.set(px, terrainHeight(px, pz) + 0.55, pz);
      _s.setScalar(0.8 + rng() * 0.6);
      _m.compose(_p, _q, _s);
      runes.setMatrixAt(ri++, _m);
    }

    const glow = new THREE.PointLight(0x5fe0bd, 0.85, 30, 2);
    glow.position.set(site.x, g0 + 3.5, site.z);
    group.add(glow);
    chunk.glows.push(glow);
  }

  blocks.count = bi;
  drums.count = di;
  shafts.count = si;
  caps.count = ci;
  runes.count = ri;
  [blocks, drums, shafts, caps].forEach(m => {
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });
  group.add(runes);
}

function buildWaterChunk(group, ox, oz, chunk) {
  const SEGS = 36;
  const geo = new THREE.PlaneGeometry(CHUNK, CHUNK, SEGS, SEGS);
  geo.rotateX(-Math.PI / 2);
  geo.translate(ox + CHUNK / 2, WATER, oz + CHUNK / 2);
  chunk.waterBase = geo.attributes.position.array.slice();
  const mesh = new THREE.Mesh(geo, MAT.water);
  mesh.receiveShadow = true;
  group.add(mesh);
  chunk.water = mesh;
}

function buildMotesChunk(group, ox, oz, rng, chunk) {
  const COUNT = 120;
  const positions = new Float32Array(COUNT * 3);
  const base = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) {
    const x = ox + rng() * CHUNK;
    const z = oz + rng() * CHUNK;
    const y = Math.max(terrainHeight(x, z), WATER) + 0.5 + rng() * 9;
    positions.set([x, y, z], i * 3);
    base.set([x, y, z], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  chunk.motes = new THREE.Points(geo, MAT.mote);
  chunk.moteBase = base;
  group.add(chunk.motes);
}

export function buildChunk(scene, cx, cz) {
  const key = chunkKey(cx, cz);
  if (chunks.has(key)) return;
  const rng = mulberry32(chunkSeed(cx, cz));
  const ox = cx * CHUNK, oz = cz * CHUNK;
  const group = new THREE.Group();
  const chunk = {
    cx, cz, group, glows: [], water: null, waterBase: null, motes: null, moteBase: null, minH: 0,
    animals: null, fish: null, butterflies: null,
  };

  // Roll for a ruin site, kept away from chunk borders so its own
  // clearing fully contains it
  const sites = [];
  if (rng() < 0.3) {
    const r = 18 + rng() * 10;
    const margin = r + 8;
    const sx = ox + margin + rng() * (CHUNK - margin * 2);
    const sz = oz + margin + rng() * (CHUNK - margin * 2);
    if (terrainHeight(sx, sz) >= WATER + 1.5 && terrainSlope(sx, sz) <= 0.4) {
      sites.push({ x: sx, z: sz, r });
    }
  }
  const nearSite = (x, z, pad) =>
    sites.some(s => Math.hypot(s.x - x, s.z - z) < s.r * 0.65 + pad);

  buildTerrainChunk(group, ox, oz, chunk);
  buildTreesChunk(group, ox, oz, rng, nearSite);
  const flowerSpots = buildUndergrowthChunk(group, ox, oz, rng);
  buildRocksChunk(group, ox, oz, rng);
  if (sites.length) buildRuinsChunk(group, sites, rng, chunk);
  if (chunk.minH < WATER + 1.0) {
    buildWaterChunk(group, ox, oz, chunk);
    buildFishChunk(group, ox, oz, rng, chunk);
  }
  buildMotesChunk(group, ox, oz, rng, chunk);
  buildAnimalsChunk(group, ox, oz, rng, chunk);
  buildButterfliesChunk(group, flowerSpots, rng, chunk);

  scene.add(group);
  chunks.set(key, chunk);
}

export function disposeChunk(scene, key) {
  const c = chunks.get(key);
  if (!c) return;
  c.group.traverse(obj => {
    if (obj.geometry && !obj.geometry.userData.shared) obj.geometry.dispose();
    if (obj.material && !obj.material.userData.shared) {
      (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach(m => m.dispose());
    }
  });
  scene.remove(c.group);
  chunks.delete(key);
}

// Grow the ground just ahead: build at most one missing chunk per
// frame (nearest first) so streaming never stutters the walk
export function updateChunks(scene, walker) {
  const ccx = Math.floor(walker.x / CHUNK);
  const ccz = Math.floor(walker.z / CHUNK);

  for (const [key, c] of chunks) {
    if (Math.max(Math.abs(c.cx - ccx), Math.abs(c.cz - ccz)) > 2) disposeChunk(scene, key);
  }

  let best = null, bestD = Infinity;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (chunks.has(chunkKey(ccx + dx, ccz + dz))) continue;
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = [ccx + dx, ccz + dz]; }
    }
  }
  if (best) buildChunk(scene, best[0], best[1]);
}

export function disposeAllChunks(scene) {
  for (const key of Array.from(chunks.keys())) disposeChunk(scene, key);
}
