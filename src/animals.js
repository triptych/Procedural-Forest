// ---------------------------------------------------------------
// Wildlife: rabbits and deer wander within their home chunk and
// startle away from the walker when it gets close; fish patrol
// underwater and butterflies flutter around flower clusters
// ---------------------------------------------------------------
import { terrainHeight, terrainSlope, forestDensity, WATER, CHUNK } from './terrain.js';
import { GEO, MAT } from './materials.js';

function makeRabbit(rng) {
  const g = new THREE.Group();
  const furA = new THREE.Color(0x8a7358).lerp(new THREE.Color(0xc9c2ae), rng() * 0.4);
  const mat = MAT.animalFur.clone();
  mat.color.copy(furA);
  mat.userData.shared = false;

  const body = new THREE.Mesh(GEO.rabbitBody, mat);
  body.position.y = 0.16;
  const head = new THREE.Mesh(GEO.rabbitHead, mat);
  head.position.set(0, 0.24, 0.16);
  const earL = new THREE.Mesh(GEO.rabbitEarL, mat);
  earL.position.set(-0.04, 0.36, 0.15);
  earL.rotation.x = -0.2;
  const earR = new THREE.Mesh(GEO.rabbitEarR, mat);
  earR.position.set(0.04, 0.36, 0.15);
  earR.rotation.x = -0.2;
  const tail = new THREE.Mesh(GEO.rabbitTail, mat);
  tail.position.set(0, 0.2, -0.2);

  g.add(body, head, earL, earR, tail);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.legPhase = rng() * Math.PI * 2;
  return g;
}

function makeDeer(rng) {
  const g = new THREE.Group();
  const furA = new THREE.Color(0x8c6a45).lerp(new THREE.Color(0xa9825a), rng() * 0.5);
  const mat = MAT.animalFur.clone();
  mat.color.copy(furA);
  mat.userData.shared = false;

  const body = new THREE.Mesh(GEO.deerBody, mat);
  body.position.y = 0.62;
  const head = new THREE.Mesh(GEO.deerHead, mat);
  head.position.set(0, 0.95, 0.5);
  const earL = new THREE.Mesh(GEO.deerEarL, mat);
  earL.position.set(-0.09, 1.05, 0.42);
  earL.rotation.z = 0.5;
  const earR = new THREE.Mesh(GEO.deerEarR, mat);
  earR.position.set(0.09, 1.05, 0.42);
  earR.rotation.z = -0.5;

  const legs = [];
  for (const [lx, lz] of [[-0.16, 0.28], [0.16, 0.28], [-0.16, -0.28], [0.16, -0.28]]) {
    const leg = new THREE.Mesh(GEO.deerLeg, mat);
    leg.position.set(lx, 0.31, lz);
    legs.push(leg);
    g.add(leg);
  }

  g.add(body, head, earL, earR);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.userData.legs = legs;
  g.userData.legPhase = rng() * Math.PI * 2;
  return g;
}

function makeFish(rng) {
  const g = new THREE.Group();
  const hueA = new THREE.Color(0xd9822b).lerp(new THREE.Color(0x6f9bd1), rng() * 0.6);
  const mat = MAT.fish.clone();
  mat.color.copy(hueA);
  mat.userData.shared = false;

  const body = new THREE.Mesh(GEO.fishBody, mat);
  const tail = new THREE.Mesh(GEO.fishTail, mat);
  tail.position.set(0, 0, -0.22);

  g.add(body, tail);
  g.traverse(o => { if (o.isMesh) o.castShadow = false; });
  g.userData.tail = tail;
  g.userData.swimPhase = rng() * Math.PI * 2;
  return g;
}

function makeButterfly(rng) {
  const g = new THREE.Group();
  const hues = [0xe8b23c, 0xd9506b, 0xdedbe8, 0x8fd166, 0x6fa8d8];
  const hue = hues[Math.floor(rng() * hues.length)];
  const wingMat = MAT.butterflyWing.clone();
  wingMat.color.setHex(hue);
  wingMat.userData.shared = false;

  const body = new THREE.Mesh(GEO.butterflyBody, MAT.butterflyBody);
  body.rotation.x = Math.PI / 2;
  const wingL = new THREE.Mesh(GEO.butterflyWingL, wingMat);
  const wingR = new THREE.Mesh(GEO.butterflyWingR, wingMat);
  wingR.scale.x = -1;

  g.add(body, wingL, wingR);
  g.userData.wingL = wingL;
  g.userData.wingR = wingR;
  g.userData.flapPhase = rng() * Math.PI * 2;
  g.userData.bobPhase = rng() * Math.PI * 2;
  return g;
}

// Finds a scatter of valid open-ground spots for an animal kind within a chunk
function pickSpots(ox, oz, rng, count, opts) {
  const spots = [];
  for (let a = 0; a < count * 20 && spots.length < count; a++) {
    const x = ox + rng() * CHUNK, z = oz + rng() * CHUNK;
    if (terrainSlope(x, z) > opts.maxSlope) continue;
    const h = terrainHeight(x, z);
    if (h < WATER + opts.minHeight) continue;
    if (forestDensity(x, z) > opts.maxDensity) continue;
    spots.push({ x, z, h });
  }
  return spots;
}

export function buildAnimalsChunk(group, ox, oz, rng, chunk) {
  chunk.animals = [];

  const rabbitSpots = rng() < 0.55 ? pickSpots(ox, oz, rng, 1 + Math.floor(rng() * 3), {
    maxSlope: 0.55, minHeight: 0.6, maxDensity: 0.62,
  }) : [];
  for (const spot of rabbitSpots) {
    const g = makeRabbit(rng);
    g.position.set(spot.x, spot.h, spot.z);
    g.rotation.y = rng() * Math.PI * 2;
    group.add(g);
    chunk.animals.push({
      kind: 'rabbit', g, home: { x: spot.x, z: spot.z },
      target: { x: spot.x, z: spot.z }, speed: 0, heading: g.rotation.y,
      wait: rng() * 2, fleeing: false,
    });
  }

  const deerSpots = rng() < 0.3 ? pickSpots(ox, oz, rng, 1 + Math.floor(rng() * 2), {
    maxSlope: 0.4, minHeight: 1.0, maxDensity: 0.5,
  }) : [];
  for (const spot of deerSpots) {
    const g = makeDeer(rng);
    g.position.set(spot.x, spot.h, spot.z);
    g.rotation.y = rng() * Math.PI * 2;
    group.add(g);
    chunk.animals.push({
      kind: 'deer', g, home: { x: spot.x, z: spot.z },
      target: { x: spot.x, z: spot.z }, speed: 0, heading: g.rotation.y,
      wait: rng() * 3, fleeing: false,
    });
  }
}

export function buildFishChunk(group, ox, oz, rng, chunk) {
  chunk.fish = [];
  if (rng() >= 0.8) return;
  const count = 3 + Math.floor(rng() * 5);
  for (let i = 0; i < count; i++) {
    const x = ox + rng() * CHUNK, z = oz + rng() * CHUNK;
    const depth = 0.4 + rng() * 1.6;
    const y = WATER - depth;
    const g = makeFish(rng);
    g.position.set(x, y, z);
    const heading = rng() * Math.PI * 2;
    g.rotation.y = heading;
    group.add(g);
    chunk.fish.push({
      g, home: { x, z }, depth,
      target: { x, z }, speed: 0, heading,
      wait: rng() * 2,
    });
  }
}

export function buildButterfliesChunk(group, flowerSpots, rng, chunk) {
  chunk.butterflies = [];
  if (!flowerSpots.length || rng() < 0.35) return;
  const clusterCount = Math.min(flowerSpots.length, 1 + Math.floor(rng() * 3));
  for (let c = 0; c < clusterCount; c++) {
    const spot = flowerSpots[Math.floor(rng() * flowerSpots.length)];
    const perCluster = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < perCluster; i++) {
      const g = makeButterfly(rng);
      const home = { x: spot.x + (rng() - 0.5) * 3, z: spot.z + (rng() - 0.5) * 3 };
      const baseY = spot.h + 0.6 + rng() * 0.8;
      g.position.set(home.x, baseY, home.z);
      group.add(g);
      chunk.butterflies.push({
        g, home, baseY,
        target: { x: home.x, z: home.z },
        heading: rng() * Math.PI * 2,
        wait: rng() * 2,
      });
    }
  }
}

const ROAM_R = { rabbit: 6, deer: 11 };
const WALK_SPEED = { rabbit: 1.6, deer: 2.4 };
const FLEE_SPEED = { rabbit: 4.5, deer: 6.5 };
const FLEE_RADIUS = { rabbit: 7, deer: 12 };
const FISH_ROAM_R = 6;
const FISH_SPEED = 1.1;
const FISH_FLEE_SPEED = 3.2;
const FISH_FLEE_RADIUS = 4;
const BUTTERFLY_ROAM_R = 2.2;
const BUTTERFLY_SPEED = 0.9;

function angleLerp(a, b, t) {
  let d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + d * t;
}

export function updateAnimals(dt, t, chunks, walker) {
  for (const c of chunks.values()) {
    if (!c.animals) continue;
    for (const a of c.animals) {
      const dxw = a.g.position.x - walker.x, dzw = a.g.position.z - walker.z;
      const distToWalker = Math.hypot(dxw, dzw);
      a.fleeing = distToWalker < FLEE_RADIUS[a.kind];

      if (a.fleeing) {
        const away = Math.atan2(dxw, dzw);
        a.target.x = a.home.x + Math.sin(away) * ROAM_R[a.kind] * 1.4;
        a.target.z = a.home.z + Math.cos(away) * ROAM_R[a.kind] * 1.4;
        a.wait = 0;
      } else if (a.wait > 0) {
        a.wait -= dt;
      } else {
        a.target.x = a.home.x + (Math.random() - 0.5) * 2 * ROAM_R[a.kind];
        a.target.z = a.home.z + (Math.random() - 0.5) * 2 * ROAM_R[a.kind];
        a.wait = 1.5 + Math.random() * 3.5;
      }

      const dx = a.target.x - a.g.position.x, dz = a.target.z - a.g.position.z;
      const dist = Math.hypot(dx, dz);
      const topSpeed = a.fleeing ? FLEE_SPEED[a.kind] : WALK_SPEED[a.kind];
      const moving = dist > 0.3;
      a.speed += ((moving ? topSpeed : 0) - a.speed) * Math.min(1, dt * 4);

      if (moving) {
        const heading = Math.atan2(dx, dz);
        a.heading = angleLerp(a.heading, heading, Math.min(1, dt * 5));
        a.g.position.x += Math.sin(a.heading) * a.speed * dt;
        a.g.position.z += Math.cos(a.heading) * a.speed * dt;
        a.g.rotation.y = a.heading;
      }
      const ground = terrainHeight(a.g.position.x, a.g.position.z);

      const bob = a.speed > 0.05 ? Math.abs(Math.sin(t * (a.kind === 'rabbit' ? 10 : 7) + a.g.userData.legPhase)) : 0;
      if (a.kind === 'rabbit') {
        a.g.position.y = ground + bob * 0.12;
      } else {
        a.g.position.y = ground;
      }
      if (a.g.userData.legs) {
        a.g.userData.legs.forEach((leg, i) => {
          leg.rotation.x = Math.sin(t * 6 + a.g.userData.legPhase + i * Math.PI / 2) * (a.speed > 0.05 ? 0.5 : 0);
        });
      }
    }
  }
}

export function updateFish(dt, t, chunks, walker) {
  for (const c of chunks.values()) {
    if (!c.fish) continue;
    for (const f of c.fish) {
      const dxw = f.g.position.x - walker.x, dzw = f.g.position.z - walker.z;
      const distToWalker = Math.hypot(dxw, dzw);
      const fleeing = distToWalker < FISH_FLEE_RADIUS;

      if (fleeing) {
        const away = Math.atan2(dxw, dzw);
        f.target.x = f.home.x + Math.sin(away) * FISH_ROAM_R * 1.4;
        f.target.z = f.home.z + Math.cos(away) * FISH_ROAM_R * 1.4;
        f.wait = 0;
      } else if (f.wait > 0) {
        f.wait -= dt;
      } else {
        f.target.x = f.home.x + (Math.random() - 0.5) * 2 * FISH_ROAM_R;
        f.target.z = f.home.z + (Math.random() - 0.5) * 2 * FISH_ROAM_R;
        f.wait = 1 + Math.random() * 3;
      }

      const dx = f.target.x - f.g.position.x, dz = f.target.z - f.g.position.z;
      const dist = Math.hypot(dx, dz);
      const topSpeed = fleeing ? FISH_FLEE_SPEED : FISH_SPEED;
      const moving = dist > 0.3;
      f.speed += ((moving ? topSpeed : 0) - f.speed) * Math.min(1, dt * 4);

      if (moving) {
        const heading = Math.atan2(dx, dz);
        f.heading = angleLerp(f.heading, heading, Math.min(1, dt * 4));
        f.g.position.x += Math.sin(f.heading) * f.speed * dt;
        f.g.position.z += Math.cos(f.heading) * f.speed * dt;
        f.g.rotation.y = f.heading;
      }

      f.g.position.y = WATER - f.depth + Math.sin(t * 0.6 + f.g.userData.swimPhase) * 0.15;
      f.g.userData.tail.rotation.y = Math.sin(t * 8 + f.g.userData.swimPhase) * 0.5;
    }
  }
}

export function updateButterflies(dt, t, chunks) {
  for (const c of chunks.values()) {
    if (!c.butterflies) continue;
    for (const b of c.butterflies) {
      if (b.wait > 0) {
        b.wait -= dt;
      } else {
        b.target.x = b.home.x + (Math.random() - 0.5) * 2 * BUTTERFLY_ROAM_R;
        b.target.z = b.home.z + (Math.random() - 0.5) * 2 * BUTTERFLY_ROAM_R;
        b.wait = 0.8 + Math.random() * 2;
      }

      const dx = b.target.x - b.g.position.x, dz = b.target.z - b.g.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.15) {
        const heading = Math.atan2(dx, dz);
        b.heading = angleLerp(b.heading, heading, Math.min(1, dt * 3));
        b.g.position.x += Math.sin(b.heading) * BUTTERFLY_SPEED * dt;
        b.g.position.z += Math.cos(b.heading) * BUTTERFLY_SPEED * dt;
        b.g.rotation.y = b.heading;
      }
      b.g.position.y = b.baseY + Math.sin(t * 1.3 + b.g.userData.bobPhase) * 0.25;

      const flap = Math.sin(t * 14 + b.g.userData.flapPhase) * 0.9;
      b.g.userData.wingL.rotation.y = flap;
      b.g.userData.wingR.rotation.y = -flap;
    }
  }
}
