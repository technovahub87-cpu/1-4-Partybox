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

export function createVaultArena(
  textures: CrystalHeistTextures,
  slotCoords: Array<{ slotId: number; x: number; z: number; color: string }>
): VaultArena {
  const root = new THREE.Group();
  const drones: GuardDrone[] = [];

  const floorMat = new THREE.MeshStandardMaterial({
    map: textures.floorAlbedo,
    bumpMap: textures.floorBump,
    bumpScale: 0.06,
    roughness: 0.36,
    metalness: 0.24,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    map: textures.goldAlbedo,
    roughness: 0.26,
    metalness: 0.9,
  });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x0c1e22, roughness: 0.72, metalness: 0.3 });

  const floor = new THREE.Mesh(new THREE.BoxGeometry(25, 1.4, 21), floorMat);
  floor.position.y = -0.7;
  floor.receiveShadow = true;
  root.add(floor);

  // Brass perimeter vault walls with riveted bank corners
  const walls = [
    { x: 0, z: -10.8, w: 26, d: 0.9 },
    { x: 0, z: 10.8, w: 26, d: 0.9 },
    { x: -12.8, z: 0, w: 0.9, d: 21.8 },
    { x: 12.8, z: 0, w: 0.9, d: 21.8 },
  ];
  for (const w of walls) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w.w, 1.8, w.d), wallMat);
    m.position.set(w.x, 0.8, w.z);
    m.castShadow = true;
    root.add(m);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w.w + 0.1, 0.2, w.d + 0.1), goldMat);
    cap.position.set(w.x, 1.75, w.z);
    root.add(cap);
  }

  // Central treasure dais & glowing vault ring
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.8, 0.32, 12), goldMat);
  dais.position.y = 0.16;
  dais.receiveShadow = true;
  root.add(dais);

  // Corner player vault bases with circular glowing drop-off rings
  for (const sc of slotCoords) {
    const col = new THREE.Color(sc.color);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.0, 0.26, 8), goldMat);
    base.position.set(sc.x, 0.13, sc.z);
    root.add(base);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.9, 2.35, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.82, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    );
    ring.position.set(sc.x, 0.05, sc.z);
    root.add(ring);

    // Ornate vault door frame behind corner
    const door = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.18, 8, 20), goldMat);
    door.position.set(sc.x * 1.15, 1.5, sc.z * 1.15);
    door.lookAt(0, 1.5, 0);
    root.add(door);
  }

  // 2 Patrolling Guard Drones with sweeping laser search cones
  const droneMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.88 });
  const laserMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  for (let i = 0; i < 2; i++) {
    const dg = new THREE.Group();
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 1), droneMat);
    body.position.y = 2.0;
    dg.add(body);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.1, 6, 16).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf43f5e }));
    ring.position.y = 2.0;
    dg.add(ring);
    const cone = new THREE.Mesh(new THREE.CircleGeometry(1.85, 20).rotateX(-Math.PI / 2), laserMat);
    cone.position.y = 0.06;
    dg.add(cone);
    root.add(dg);
    drones.push({ group: dg, angle: i * Math.PI, orbitR: 5.5, speed: i === 0 ? 0.92 : -1.08, x: 0, z: 0 });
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
