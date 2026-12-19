import * as THREE from 'three';
import { CrystalHeistTextures } from './textures';

export interface GuardDrone {
  group: THREE.Group;
  angle: number;
  orbitR: number;
  speed: number;
  x: number;
  z: number;
}

export interface VaultPedestal {
  slotId: number;
  x: number;
  z: number;
  color: string;
}

export interface VaultArena {
  root: THREE.Group;
  drones: GuardDrone[];
  pedestals: VaultPedestal[];
  dispose: () => void;
}

export const VAULT_PILLARS: Array<{ x: number; z: number; r: number }> = [
  { x: -4.8, z: -3.6, r: 0.68 },
  { x: 4.8, z: -3.6, r: 0.68 },
  { x: -4.8, z: 3.6, r: 0.68 },
  { x: 4.8, z: 3.6, r: 0.68 },
];

export function createVaultArena(
  textures: CrystalHeistTextures,
  slotCoords: Array<{ slotId: number; x: number; z: number; color: string }>
): VaultArena {
  const root = new THREE.Group();
  const drones: GuardDrone[] = [];

  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.floorAlbedo,
    bumpMap: textures.floorBump,
    bumpScale: 0.08,
    roughness: 0.34,
    metalness: 0.28,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    map: textures.goldAlbedo,
    roughness: 0.24,
    metalness: 0.9,
  });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x0b1d22, roughness: 0.68, metalness: 0.38 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x263842, roughness: 0.36, metalness: 0.8 });
  const emeraldGlowMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
  const laneStripMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const floor = new THREE.Mesh(new THREE.BoxGeometry(25.6, 1.4, 21.6), floorMat);
  floor.position.y = -0.7;
  floor.receiveShadow = true;
  root.add(floor);

  // Recessed indoor bank vault back wall with vertical fluted ribs & sconces
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(26.8, 6.8, 1.1), wallMat);
  backWall.position.set(0, 3.4, -11.0);
  backWall.receiveShadow = true;
  root.add(backWall);

  const backCornice = new THREE.Mesh(new THREE.BoxGeometry(27.2, 0.42, 1.4), goldMat);
  backCornice.position.set(0, 6.9, -11.0);
  root.add(backCornice);

  for (let rx = -10; rx <= 10; rx += 5) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.9, 6.6, 0.55), steelMat);
    rib.position.set(rx, 3.3, -10.35);
    rib.castShadow = true;
    root.add(rib);
    if (rx !== 0) {
      const sconce = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.1, 0.28), emeraldGlowMat);
      sconce.position.set(rx, 4.4, -10.02);
      root.add(sconce);
    }
  }

  // Hero circular Bank Vault Blast Door centerpiece on back wall
  const blastOuter = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 0.7, 24).rotateX(Math.PI / 2), steelMat);
  blastOuter.position.set(0, 3.4, -10.35);
  root.add(blastOuter);
  const blastRing = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.24, 10, 32), goldMat);
  blastRing.position.set(0, 3.4, -9.98);
  root.add(blastRing);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.5, 12).rotateX(Math.PI / 2), goldMat);
  wheelHub.position.set(0, 3.4, -9.75);
  root.add(wheelHub);
  for (let s = 0; s < 6; s++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.4, 0.2), goldMat);
    spoke.position.set(0, 3.4, -9.78);
    spoke.rotation.z = (s / 6) * Math.PI;
    root.add(spoke);
  }

  // Tall armored side vault walls with buttress columns
  for (const sx of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(1.0, 4.4, 22.2), wallMat);
    sideWall.position.set(sx * 13.0, 2.2, 0);
    sideWall.castShadow = true;
    root.add(sideWall);
    const sideCap = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.28, 22.4), goldMat);
    sideCap.position.set(sx * 13.0, 4.45, 0);
    root.add(sideCap);
    for (const bz of [-7, 0, 7]) {
      const but = new THREE.Mesh(new THREE.BoxGeometry(0.75, 4.2, 1.0), steelMat);
      but.position.set(sx * 12.45, 2.1, bz);
      root.add(but);
    }
  }

  // Low front cutaway curb so the camera never loses sight of thieves
  const frontCurb = new THREE.Mesh(new THREE.BoxGeometry(26.6, 0.72, 0.8), wallMat);
  frontCurb.position.set(0, 0.36, 10.9);
  root.add(frontCurb);
  const frontCap = new THREE.Mesh(new THREE.BoxGeometry(26.8, 0.16, 0.9), goldMat);
  frontCap.position.set(0, 0.76, 10.9);
  root.add(frontCap);

  // 4 Interior fluted vault pillars framing indoor heist aisles
  for (const p of VAULT_PILLARS) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.42, 1.38), goldMat);
    plinth.position.set(p.x, 0.21, p.z);
    plinth.receiveShadow = true;
    root.add(plinth);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.56, 3.6, 8), steelMat);
    col.position.set(p.x, 2.1, p.z);
    col.castShadow = true;
    root.add(col);
    const glowBand = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.08, 8, 20).rotateX(Math.PI / 2), emeraldGlowMat);
    glowBand.position.set(p.x, 3.45, p.z);
    root.add(glowBand);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.28, 1.26), goldMat);
    cap.position.set(p.x, 3.92, p.z);
    root.add(cap);
  }

  // Distinct glowing aisle lane markers radiating from central gallery to corners
  for (let i = 0; i < 4; i++) {
    const sx = i % 2 === 0 ? -1 : 1;
    const sz = i < 2 ? 1 : -1;
    const len = 8.4;
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.42, len).rotateX(-Math.PI / 2), laneStripMat);
    strip.position.set(sx * 4.4, 0.04, sz * 3.4);
    strip.rotation.y = Math.atan2(sx * 8.8, sz * 6.8);
    root.add(strip);
  }

  // Tiered Central Crystal Gallery Pedestal with upward emerald display glow
  const daisLower = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 3.1, 0.28, 8), steelMat);
  daisLower.position.y = 0.14;
  daisLower.receiveShadow = true;
  root.add(daisLower);
  const daisUpper = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.25, 0.28, 8), goldMat);
  daisUpper.position.y = 0.42;
  daisUpper.receiveShadow = true;
  root.add(daisUpper);
  const daisHalo = new THREE.Mesh(new THREE.RingGeometry(2.75, 3.1, 32).rotateX(-Math.PI / 2), emeraldGlowMat);
  daisHalo.position.y = 0.05;
  root.add(daisHalo);

  // Corner player vault bases with glowing pedestals & safe doors
  for (const sc of slotCoords) {
    const col = new THREE.Color(sc.color);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.05, 0.32, 8), goldMat);
    base.position.set(sc.x, 0.16, sc.z);
    base.receiveShadow = true;
    root.add(base);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.92, 2.42, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    );
    ring.position.set(sc.x, 0.05, sc.z);
    root.add(ring);

    const safePillar = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.2, 8, 20), goldMat);
    safePillar.position.set(sc.x * 1.15, 1.65, sc.z * 1.15);
    safePillar.lookAt(0, 1.65, 0);
    root.add(safePillar);
  }

  // 2 Patrolling Guard Drones with sweeping laser search cones
  const droneMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.28, metalness: 0.9 });
  const laserMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < 2; i++) {
    const dg = new THREE.Group();
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 1), droneMat);
    body.position.y = 2.05;
    dg.add(body);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.1, 6, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
    ring.position.y = 2.05;
    dg.add(ring);
    const cone = new THREE.Mesh(new THREE.CircleGeometry(1.85, 20).rotateX(-Math.PI / 2), laserMat);
    cone.position.y = 0.06;
    dg.add(cone);
    root.add(dg);
    drones.push({ group: dg, angle: i * Math.PI, orbitR: 6.2, speed: i === 0 ? 0.92 : -1.08, x: 0, z: 0 });
  }

  return {
    root,
    drones,
    pedestals: slotCoords,
    dispose: () => {
      root.traverse((obj) => { if (obj instanceof THREE.Mesh) obj.geometry.dispose(); });
      floorMat.dispose();
      goldMat.dispose();
      wallMat.dispose();
      steelMat.dispose();
      emeraldGlowMat.dispose();
      laneStripMat.dispose();
      droneMat.dispose();
      laserMat.dispose();
    },
  };
}

export interface ThiefRig {
  root: THREE.Group;
  body: THREE.Group;
  lootCrystal: THREE.Mesh;
  teamMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createThiefRig(colorHex: string, textures: CrystalHeistTextures): ThiefRig {
  const root = new THREE.Group();
  const col = new THREE.Color(colorHex);
  const teamMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.3, metalness: 0.3, emissive: col, emissiveIntensity: 0.14 });
  const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65, metalness: 0.3 });

  const shadowMat = new THREE.MeshBasicMaterial({ map: textures.contactShadow, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.0).rotateX(-Math.PI / 2), shadowMat);
  sh.position.y = 0.03;
  root.add(sh);

  const ringMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const r = new THREE.Mesh(new THREE.RingGeometry(0.64, 0.84, 24).rotateX(-Math.PI / 2), ringMat);
  r.position.y = 0.04;
  root.add(r);

  const body = new THREE.Group();
  root.add(body);

  const torso = new THREE.Mesh(
    new THREE.LatheGeometry([new THREE.Vector2(0.01, 0.35), new THREE.Vector2(0.4, 0.45), new THREE.Vector2(0.48, 1.05), new THREE.Vector2(0.35, 1.48), new THREE.Vector2(0.01, 1.54)], 12),
    suitMat
  );
  torso.castShadow = true;
  body.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), teamMat);
  head.position.y = 1.76;
  head.castShadow = true;
  body.add(head);

  const mask = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.2), new THREE.MeshBasicMaterial({ color: 0x0f172a }));
  mask.position.set(0, 1.76, 0.28);
  body.add(mask);

  const lootCrystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.48, 0),
    new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 0.95, roughness: 0.12 })
  );
  lootCrystal.position.y = 2.65;
  lootCrystal.visible = false;
  body.add(lootCrystal);

  return {
    root,
    body,
    lootCrystal,
    teamMat,
    dispose: () => {
      root.traverse((obj) => { if (obj instanceof THREE.Mesh) obj.geometry.dispose(); });
      teamMat.dispose();
      suitMat.dispose();
      shadowMat.dispose();
      ringMat.dispose();
    },
  };
}
