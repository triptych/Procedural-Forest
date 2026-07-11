// ---------------------------------------------------------------
// Shared materials (chunks reuse these; disposal skips them) and
// shared geometries for instanced scatter (never disposed with chunks)
// ---------------------------------------------------------------
function shared(mat) { mat.userData.shared = true; return mat; }

export const MAT = {
  terrain: shared(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })),
  coniferTrunk: shared(new THREE.MeshStandardMaterial({ color: 0x5a4331, roughness: 1 })),
  coniferLeaf: shared(new THREE.MeshStandardMaterial({ roughness: 1 })),
  broadTrunk: shared(new THREE.MeshStandardMaterial({ color: 0xc9c2ae, roughness: 0.95 })),
  broadCanopy: shared(new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true })),
  grass: shared(new THREE.MeshStandardMaterial({ roughness: 1 })),
  fern: shared(new THREE.MeshStandardMaterial({ roughness: 1 })),
  flower: shared(new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide })),
  flowerCenter: shared(new THREE.MeshStandardMaterial({ color: 0xf0c33c, roughness: 0.8 })),
  animalFur: shared(new THREE.MeshStandardMaterial({ roughness: 1 })),
  fish: shared(new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.2 })),
  butterflyWing: shared(new THREE.MeshStandardMaterial({
    roughness: 0.6, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })),
  butterflyBody: shared(new THREE.MeshStandardMaterial({ color: 0x2b2318, roughness: 0.8 })),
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

export const GEO = {};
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
  GEO.flowerPetals = new THREE.PlaneGeometry(0.5, 0.5, 1, 1);
  GEO.flowerPetals.translate(0, 0.5, 0);
  GEO.flowerCenter = new THREE.SphereGeometry(0.07, 6, 5);
  GEO.flowerStem = new THREE.CylinderGeometry(0.015, 0.02, 0.5, 4);
  GEO.flowerStem.translate(0, 0.25, 0);

  GEO.rabbitBody = new THREE.SphereGeometry(0.16, 8, 6);
  GEO.rabbitBody.scale(1, 0.85, 1.3);
  GEO.rabbitHead = new THREE.SphereGeometry(0.1, 8, 6);
  GEO.rabbitEarL = new THREE.ConeGeometry(0.028, 0.16, 5);
  GEO.rabbitEarR = GEO.rabbitEarL.clone();
  GEO.rabbitTail = new THREE.SphereGeometry(0.05, 6, 5);

  GEO.deerBody = new THREE.SphereGeometry(0.34, 10, 8);
  GEO.deerBody.scale(1, 0.8, 1.7);
  GEO.deerHead = new THREE.ConeGeometry(0.14, 0.42, 6);
  GEO.deerHead.rotateX(-Math.PI / 2.4);
  GEO.deerLeg = new THREE.CylinderGeometry(0.035, 0.045, 0.62, 5);
  GEO.deerEarL = new THREE.ConeGeometry(0.05, 0.14, 4);
  GEO.deerEarR = GEO.deerEarL.clone();

  GEO.fishBody = new THREE.SphereGeometry(0.11, 8, 6);
  GEO.fishBody.scale(1, 0.7, 2.1);
  GEO.fishTail = new THREE.ConeGeometry(0.09, 0.16, 4);
  GEO.fishTail.rotateX(Math.PI / 2);

  GEO.butterflyBody = new THREE.CylinderGeometry(0.012, 0.012, 0.07, 5);
  GEO.butterflyWingL = new THREE.PlaneGeometry(0.09, 0.07, 1, 1);
  GEO.butterflyWingL.translate(0.045, 0, 0);
  GEO.butterflyWingR = GEO.butterflyWingL.clone();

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

// Shared geometries must survive chunk disposal
Object.values(GEO).forEach(g => {
  if (g.userData) g.userData.shared = true;
});
GEO.tiers.forEach(t => { t.g.userData.shared = true; });

// Every InstancedMesh that shares a material with color-instanced
// meshes MUST have an instanceColor buffer, even if its fill loop
// places zero items — otherwise r128 compiles the shared shader
// expecting the attribute and throws on every draw of the empty mesh.
export function withColors(mesh) {
  mesh.instanceColor = new THREE.InstancedBufferAttribute(
    new Float32Array(mesh.instanceMatrix.count * 3).fill(1), 3);
  return mesh;
}

// Scratch objects reused across chunk-building math (avoids per-call GC)
export const _m = new THREE.Matrix4();
export const _p = new THREE.Vector3();
export const _q = new THREE.Quaternion();
export const _q2 = new THREE.Quaternion();
export const _s = new THREE.Vector3();
export const _e = new THREE.Euler();
export const _c = new THREE.Color();
