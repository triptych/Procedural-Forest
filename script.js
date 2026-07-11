(() => {
  'use strict';

  // ---------------------------------------------------------------
  // Seeded randomness + 2D value noise with fractal Brownian motion
  // ---------------------------------------------------------------
  let SEED = (Math.random() * 0xffffffff) >>> 0;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(x, y) {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + SEED;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function smooth(t) { return t * t * (3 - 2 * t); }

  function valueNoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const a = hash2(xi, yi), b = hash2(xi + 1, yi);
    const c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
    const u = smooth(xf), v = smooth(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  function fbm(x, y, octaves = 5, lacunarity = 2.0, gain = 0.5) {
    let amp = 0.5, freq = 1.0, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * valueNoise(x * freq, y * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }

  // ---------------------------------------------------------------
  // Infinite terrain field: pure functions of world coordinates, so
  // every chunk that samples them agrees perfectly at the seams
  // ---------------------------------------------------------------
  const SCALE = 420;            // horizontal noise scale
  const WATER = -7.5;           // lakes flood every basin below this
  const CHUNK = 140;            // streamed world tiles are CHUNK x CHUNK

  function terrainHeight(x, z) {
    const nx = x / SCALE, nz = z / SCALE;
    let h = fbm(nx * 4 + 13.7, nz * 4 + 71.3, 5) * 26.0;      // rolling hills
    h += fbm(nx * 14 + 5.1, nz * 14 + 9.9, 4) * 4.0;          // mid detail
    h += fbm(nx * 42 + 2.2, nz * 42 + 3.3, 3) * 0.9;          // fine texture
    // low-frequency valley bands wander across the whole world
    const v = fbm(nx * 1.3 + 311.1, nz * 1.3 + 97.7, 3);
    h -= Math.exp(-Math.pow((v - 0.5) * 6, 2)) * 7.0;
    return h - 14;
  }

  function terrainSlope(x, z) {
    const e = 1.2;
    const dx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
    const dz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
    return Math.sqrt(dx * dx + dz * dz) / (2 * e);
  }

  function forestDensity(x, z) {
    return fbm(x / SCALE * 6 + 91.7, z / SCALE * 6 + 43.1, 4);
  }

  // ---------------------------------------------------------------
  // Renderer / scene / camera
  // ---------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const coarse = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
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

  // ---------------------------------------------------------------
  // Shared materials (chunks reuse these; disposal skips them)
  // ---------------------------------------------------------------
  function shared(mat) { mat.userData.shared = true; return mat; }
  const MAT = {
    terrain: shared(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })),
    coniferTrunk: shared(new THREE.MeshStandardMaterial({ color: 0x5a4331, roughness: 1 })),
    coniferLeaf: shared(new THREE.MeshStandardMaterial({ roughness: 1 })),
    broadTrunk: shared(new THREE.MeshStandardMaterial({ color: 0xc9c2ae, roughness: 0.95 })),
    broadCanopy: shared(new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true })),
    grass: shared(new THREE.MeshStandardMaterial({ roughness: 1 })),
    fern: shared(new THREE.MeshStandardMaterial({ roughness: 1 })),
    rock: shared(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true })),
    stone: shared(new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true })),
    rune: shared(new THREE.MeshStandardMaterial({
      color: 0x18211e, emissive: 0x5fe0bd, emissiveIntensity: 1.1, roughness: 0.5 })),
    water: shared(new THREE.MeshStandardMaterial({
      color: 0x2e6f86, roughness: 0.22, metalness: 0.15, transparent: true, opacity: 0.8 })),
    mote: shared(new THREE.PointsMaterial({
      color: 0xfff2c8, size: 0.14, sizeAttenuation: true,
      transparent: true, opacity: 0.55, depthWrite: false })),
  };

  // Shared geometries for instanced scatter (never disposed with chunks)
  const GEO = {};
  {
    GEO.coniferTrunk = new THREE.CylinderGeometry(0.22, 0.42, 6, 7);
    GEO.coniferTrunk.translate(0, 3, 0);
    GEO.tiers = [
      { g: new THREE.ConeGeometry(2.6, 4.6, 8), y: 4.2 },
      { g: new THREE.ConeGeometry(2.0, 4.0, 8), y: 6.8 },
      { g: new THREE.ConeGeometry(1.3, 3.4, 8), y: 9.2 },
    ];
    GEO.tiers.forEach(t => t.g.translate(0, t.y, 0));
    GEO.broadTrunk = new THREE.CylinderGeometry(0.18, 0.34, 4.6, 6);
    GEO.broadTrunk.translate(0, 2.3, 0);
    GEO.broadCanopy = new THREE.IcosahedronGeometry(2.4, 1);
    GEO.broadCanopy.translate(0, 5.6, 0);
    GEO.blade = new THREE.ConeGeometry(0.16, 1.1, 3);
    GEO.blade.translate(0, 0.55, 0);
    GEO.frond = new THREE.ConeGeometry(0.5, 1.6, 4);
    GEO.frond.translate(0, 0.8, 0);
    GEO.frond.scale(1, 1, 0.25);
    GEO.rock = new THREE.DodecahedronGeometry(1, 0);
    GEO.boulder = new THREE.DodecahedronGeometry(1, 1);
    GEO.pebble = new THREE.DodecahedronGeometry(0.28, 0);
    GEO.block = new THREE.BoxGeometry(1, 1, 1);
    GEO.drum = new THREE.CylinderGeometry(0.55, 0.62, 0.8, 10);
    GEO.shaft = new THREE.CylinderGeometry(0.42, 0.95, 9, 4);
    GEO.shaft.rotateY(Math.PI / 4);
    GEO.shaft.translate(0, 4.5, 0);
    GEO.cap = new THREE.ConeGeometry(0.62, 1.1, 4);
    GEO.cap.rotateY(Math.PI / 4);
    GEO.cap.translate(0, 0.55, 0);
    GEO.runeSlab = new THREE.BoxGeometry(0.5, 1.5, 0.2);
  }

  // Every InstancedMesh that shares a material with color-instanced
  // meshes MUST have an instanceColor buffer, even if its fill loop
  // places zero items — otherwise r128 compiles the shared shader
  // expecting the attribute and throws on every draw of the empty mesh.
  function withColors(mesh) {
    mesh.instanceColor = new THREE.InstancedBufferAttribute(
      new Float32Array(mesh.instanceMatrix.count * 3).fill(1), 3);
    return mesh;
  }

  const _m = new THREE.Matrix4();
  const _p = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _q2 = new THREE.Quaternion();
  const _s = new THREE.Vector3();
  const _e = new THREE.Euler();
  const _c = new THREE.Color();

  // ---------------------------------------------------------------
  // Chunk streaming: the world exists as 3x3 tiles around you, and
  // new ground is grown just before you step onto it
  // ---------------------------------------------------------------
  const chunks = new Map();

  function chunkKey(cx, cz) { return cx + ',' + cz; }

  function chunkSeed(cx, cz) {
    let h = Math.imul(cx, 0x27d4eb2f) ^ Math.imul(cz, 0x165667b1) ^ SEED;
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
      const mottle = fbm(x * 0.09 + 7, z * 0.09 + 3, 3);
      tmp.copy(moss).lerp(grass, mottle);
      if (slope > 0.45) tmp.lerp(rock, Math.min(1, (slope - 0.45) * 2.2));
      else if (mottle < 0.38) tmp.lerp(dirt, 0.5);
      if (h < WATER + 1.4) tmp.lerp(sand, Math.min(1, (WATER + 1.4 - h) * 0.7));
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

  function buildTreesChunk(group, ox, oz, rng, nearSite) {
    // Conifers
    const cSpots = [];
    for (let a = 0; a < 100 * 12 && cSpots.length < 100; a++) {
      const x = ox + rng() * CHUNK, z = oz + rng() * CHUNK;
      if (forestDensity(x, z) < 0.42) continue;
      if (terrainSlope(x, z) > 0.85) continue;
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

  function buildChunk(cx, cz) {
    const key = chunkKey(cx, cz);
    if (chunks.has(key)) return;
    const rng = mulberry32(chunkSeed(cx, cz));
    const ox = cx * CHUNK, oz = cz * CHUNK;
    const group = new THREE.Group();
    const chunk = { cx, cz, group, glows: [], water: null, waterBase: null, motes: null, moteBase: null, minH: 0 };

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
    buildUndergrowthChunk(group, ox, oz, rng);
    buildRocksChunk(group, ox, oz, rng);
    if (sites.length) buildRuinsChunk(group, sites, rng, chunk);
    if (chunk.minH < WATER + 1.0) buildWaterChunk(group, ox, oz, chunk);
    buildMotesChunk(group, ox, oz, rng, chunk);

    scene.add(group);
    chunks.set(key, chunk);
  }

  function disposeChunk(key) {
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

  // Shared geometries must survive chunk disposal
  Object.values(GEO).forEach(g => {
    if (g.userData) g.userData.shared = true;
    if (Array.isArray(g)) g.forEach(t => { t.g.userData.shared = true; });
  });
  GEO.tiers.forEach(t => { t.g.userData.shared = true; });

  // Grow the ground just ahead: build at most one missing chunk per
  // frame (nearest first) so streaming never stutters the walk
  function updateChunks() {
    const ccx = Math.floor(walker.x / CHUNK);
    const ccz = Math.floor(walker.z / CHUNK);

    for (const [key, c] of chunks) {
      if (Math.max(Math.abs(c.cx - ccx), Math.abs(c.cz - ccz)) > 2) disposeChunk(key);
    }

    let best = null, bestD = Infinity;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (chunks.has(chunkKey(ccx + dx, ccz + dz))) continue;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = [ccx + dx, ccz + dz]; }
      }
    }
    if (best) buildChunk(best[0], best[1]);
  }

  // ---------------------------------------------------------------
  // Sky: stars, sun disc, moon disc (global, they follow the walker)
  // ---------------------------------------------------------------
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

  // ---------------------------------------------------------------
  // Clouds and birds (global; they drift with and around the walker)
  // ---------------------------------------------------------------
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

  // ---------------------------------------------------------------
  // Day/night cycle: a full day every ten minutes
  // ---------------------------------------------------------------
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

  const sunDir = new THREE.Vector3();

  function updateDayNight(t) {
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

  // ---------------------------------------------------------------
  // First-person walker
  // ---------------------------------------------------------------
  const EYE = 2.0;
  const walker = { x: 0, y: 0, z: 0 };
  let yaw = 0, pitch = 0;
  const keys = {};
  let locked = false;

  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') renderer.domElement.requestPointerLock();
  });
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === renderer.domElement;
  });
  document.addEventListener('mousemove', (e) => {
    if (!locked) return;
    yaw -= e.movementX * 0.0022;
    pitch -= e.movementY * 0.0022;
    pitch = Math.max(-1.35, Math.min(1.35, pitch));
  });
  window.addEventListener('keydown', e => { keys[e.code] = true; });
  window.addEventListener('keyup', e => { keys[e.code] = false; });

  // ---------------------------------------------------------------
  // Touch controls: left joystick to walk, drag the scene to look
  // ---------------------------------------------------------------
  const joy = { x: 0, y: 0, active: false };
  let lastTouchInput = -Infinity;

  const joyEl = document.getElementById('joystick');
  const knobEl = document.getElementById('knob');
  const JOY_R = 44;

  function enableTouchUI() {
    joyEl.style.display = 'block';
    document.getElementById('controlsHint').innerHTML =
      'Left stick to walk — push to the edge to run. Drag the scene to look around.';
  }
  if (coarse) enableTouchUI();
  window.addEventListener('touchstart', enableTouchUI, { once: true });

  let joyId = null, joyCenter = null;
  function setKnob(dx, dy) {
    knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }
  joyEl.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (joyId !== null) return;
    const t = e.changedTouches[0];
    joyId = t.identifier;
    const r = joyEl.getBoundingClientRect();
    joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    joy.active = true;
    lastTouchInput = performance.now();
  }, { passive: false });
  joyEl.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier !== joyId) continue;
      let dx = t.clientX - joyCenter.x;
      let dy = t.clientY - joyCenter.y;
      const d = Math.hypot(dx, dy);
      if (d > JOY_R) { dx = dx / d * JOY_R; dy = dy / d * JOY_R; }
      setKnob(dx, dy);
      joy.x = dx / JOY_R;
      joy.y = dy / JOY_R;
      lastTouchInput = performance.now();
    }
  }, { passive: false });
  function joyEnd(e) {
    for (const t of e.changedTouches) {
      if (t.identifier !== joyId) continue;
      joyId = null;
      joy.x = 0; joy.y = 0; joy.active = false;
      setKnob(0, 0);
    }
  }
  joyEl.addEventListener('touchend', joyEnd);
  joyEl.addEventListener('touchcancel', joyEnd);

  let lookId = null, lookLast = null;
  renderer.domElement.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (lookId === null) {
      const t = e.changedTouches[0];
      lookId = t.identifier;
      lookLast = { x: t.clientX, y: t.clientY };
    }
    lastTouchInput = performance.now();
  }, { passive: false });
  renderer.domElement.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier !== lookId) continue;
      yaw -= (t.clientX - lookLast.x) * 0.005;
      pitch -= (t.clientY - lookLast.y) * 0.005;
      pitch = Math.max(-1.35, Math.min(1.35, pitch));
      lookLast = { x: t.clientX, y: t.clientY };
      lastTouchInput = performance.now();
    }
  }, { passive: false });
  function lookEnd(e) {
    for (const t of e.changedTouches) {
      if (t.identifier === lookId) lookId = null;
    }
  }
  renderer.domElement.addEventListener('touchend', lookEnd);
  renderer.domElement.addEventListener('touchcancel', lookEnd);

  // ---------------------------------------------------------------
  // World generation / regeneration
  // ---------------------------------------------------------------
  function generate() {
    for (const key of Array.from(chunks.keys())) disposeChunk(key);
    walker.x = 10; walker.z = 10;
    const ccx = Math.floor(walker.x / CHUNK);
    const ccz = Math.floor(walker.z / CHUNK);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) buildChunk(ccx + dx, ccz + dz);
    }
    walker.y = terrainHeight(walker.x, walker.z) + EYE;
    yaw = Math.PI * 0.25;
    pitch = -0.05;
    document.getElementById('seedLabel').textContent = 'seed ' + SEED.toString(16);
  }

  document.getElementById('regen').addEventListener('click', (e) => {
    SEED = (Math.random() * 0xffffffff) >>> 0;
    generate();
    e.target.blur();
  });

  // ---------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------
  const clock = new THREE.Clock();
  let idleTime = 0;

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    const joyMag = Math.hypot(joy.x, joy.y);
    const touchRecent = (performance.now() - lastTouchInput) < 4000;

    if (locked || joyMag > 0.05 || touchRecent) {
      idleTime = 0;
      let fx = 0, fz = 0;
      let run = false;
      if (locked) {
        run = !!(keys['ShiftLeft'] || keys['ShiftRight']);
        if (keys['KeyW']) fz += 1;
        if (keys['KeyS']) fz -= 1;
        if (keys['KeyA']) fx -= 1;
        if (keys['KeyD']) fx += 1;
      }
      if (joyMag > 0.05) {
        fx += joy.x;
        fz += -joy.y;
        if (joyMag > 0.85) run = true;
      }
      const speed = run ? 22 : 9;
      const len = Math.max(Math.hypot(fx, fz), 1);
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      walker.x += ((fx * cos - fz * sin) / len) * speed * dt;
      walker.z += ((-fx * sin - fz * cos) / len) * speed * dt;
    } else {
      idleTime += dt;
      const drift = Math.min(idleTime / 3, 1);
      yaw += dt * 0.03 * drift;
      walker.x += Math.sin(yaw + Math.PI / 2) * dt * 1.2 * drift;
      walker.z += Math.cos(yaw + Math.PI / 2) * dt * 1.2 * drift;
    }

    updateChunks();

    // Wade, don't sink, when crossing water
    const groundY = Math.max(terrainHeight(walker.x, walker.z), WATER - 0.9) + EYE;
    walker.y += (groundY - walker.y) * Math.min(1, dt * 8);

    camera.position.set(walker.x, walker.y, walker.z);
    camera.rotation.set(0, 0, 0);
    camera.rotateY(yaw);
    camera.rotateX(pitch);

    updateDayNight(t);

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

    // Clouds wrap around the walker so the sky never runs out
    cloudPuffs.forEach((p, i) => {
      p.x += p.speed * dt;
      if (p.x - walker.x > 780) p.x -= 1560;
      if (p.x - walker.x < -780) p.x += 1560;
      if (p.z - walker.z > 780) p.z -= 1560;
      if (p.z - walker.z < -780) p.z += 1560;
      _e.set(0, p.ry, 0);
      _q.setFromEuler(_e);
      _p.set(p.x, p.y, p.z);
      _s.set(p.sx, p.sy, p.sz);
      _m.compose(_p, _q, _s);
      cloudMesh.setMatrixAt(i, _m);
    });
    cloudMesh.instanceMatrix.needsUpdate = true;

    // Flocks circle; any flock left too far behind rejoins ahead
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

    renderer.render(scene, camera);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  generate();
  animate();
})();
