import * as THREE from 'three';
import { PortalPanicTextures } from './textures';

export interface PortalNode {
  id: number;
  pairId: number; // 0: cyan, 1: magenta, 2: gold
  linkedId: number;
  x: number;
  z: number;
  color: number;
  vortex: THREE.Mesh;
}

export interface HazardDrone {
  mesh: THREE.Group;
  orbitR: number;
  angle: number;
  speed: number;
  x: number;
  z: number;
}

export interface RiftArena {
  root: THREE.Group;
  reactorGyroA: THREE.Mesh;
  reactorGyroB: THREE.Mesh;
  reactorCore: THREE.Mesh;
  portals: PortalNode[];
  drones: HazardDrone[];
  dispose: () => void;
}

const PORTAL_COLORS = [0x06b6d4, 0xec4899, 0xfacc15];

export function createRiftArena(textures: PortalPanicTextures): RiftArena {
  const root = new THREE.Group();
  const portals: PortalNode[] = [];
  const drones: HazardDrone[] = [];

  const marbleMat = new THREE.MeshStandardMaterial({
    map: textures.marbleAlbedo,
    bumpMap: textures.marbleBump,
    bumpScale: 0.06,
    roughness: 0.34,
    metalness: 0.25,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xe3b859,
    roughness: 0.28,
    metalness: 0.9,
  });

  // Floating sky-citadel hexagonal platform
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(12.8, 12.2, 1.4, 24), marbleMat);
  deck.position.y = -0.7;
  deck.receiveShadow = true;
  root.add(deck);

  // Under-island crystalline spire base
  const spire = new THREE.Mesh(
    new THREE.ConeGeometry(11.6, 12, 12).rotateX(Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x1e1840, roughness: 0.85, metalness: 0.2 })
  );
  spire.position.y = -7.2;
  root.add(spire);

  // Brass perimeter rail ring
  const rail = new THREE.Mesh(new THREE.TorusGeometry(12.75, 0.24, 10, 48).rotateX(Math.PI / 2), brassMat);
  rail.position.y = 0.2;
  root.add(rail);

  // Central Rift Reactor Core (score drop-off!)
  const reactorBase = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.35, 0.4, 16), brassMat);
  reactorBase.position.y = 0.2;
  root.add(reactorBase);

  const dropRing = new THREE.Mesh(
    new THREE.RingGeometry(2.0, 2.45, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  dropRing.position.y = 0.05;
  root.add(dropRing);

  const reactorGyroA = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.12, 8, 24), brassMat);
  reactorGyroA.position.y = 1.9;
  root.add(reactorGyroA);

  const reactorGyroB = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.1, 8, 20), brassMat);
  reactorGyroB.position.y = 1.9;
  root.add(reactorGyroB);

  const reactorCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.68, 0),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.1,
      roughness: 0.15,
      metalness: 0.2,
    })
  );
  reactorCore.position.y = 1.9;
  root.add(reactorCore);

  // 3 Color-Linked Swirling Portal Pairs around the courtyard
  const portalCoords = [
    { id: 0, pairId: 0, linkedId: 1, x: -9.4, z: -3.2 },
    { id: 1, pairId: 0, linkedId: 0, x: 9.4, z: 3.2 },
    { id: 2, pairId: 1, linkedId: 3, x: -3.2, z: 9.4 },
    { id: 3, pairId: 1, linkedId: 2, x: 3.2, z: -9.4 },
    { id: 4, pairId: 2, linkedId: 5, x: -7.8, z: 6.2 },
    { id: 5, pairId: 2, linkedId: 4, x: 7.8, z: -6.2 },
  ];

  for (const pc of portalCoords) {
    const col = PORTAL_COLORS[pc.pairId];
    const g = new THREE.Group();
    g.position.set(pc.x, 0, pc.z);
    g.lookAt(0, 0, 0);

    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.2, 8, 20, Math.PI), brassMat);
    arch.position.y = 1.15;
    g.add(arch);

    const pMat = new THREE.MeshBasicMaterial({
      map: textures.vortexTex,
      color: col,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const vortex = new THREE.Mesh(new THREE.CircleGeometry(1.22, 24), pMat);
    vortex.position.y = 1.25;
    g.add(vortex);

    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(1.15, 1.48, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    );
    floorRing.position.y = 0.05;
    g.add(floorRing);

    root.add(g);
    portals.push({ id: pc.id, pairId: pc.pairId, linkedId: pc.linkedId, x: pc.x, z: pc.z, color: col, vortex });
  }

  // 3 Patrolling Arcane Saw-Orb Hazards orbiting mid-ring
  const droneMat = new THREE.MeshStandardMaterial({ color: 0x3b2832, roughness: 0.35, metalness: 0.85 });
  const hazardGlow = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
  for (let i = 0; i < 3; i++) {
    const dg = new THREE.Group();
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), droneMat);
    core.position.y = 0.95;
    dg.add(core);
    const blade = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.12, 6, 12).rotateX(Math.PI / 2), hazardGlow);
    blade.position.y = 0.95;
    dg.add(blade);
    const warn = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.15, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.55, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    );
    warn.position.y = 0.05;
    dg.add(warn);
    root.add(dg);
    drones.push({
      mesh: dg,
      orbitR: i === 2 ? 4.8 : 6.4,
      angle: (i / 3) * Math.PI * 2,
      speed: i % 2 === 0 ? 1.05 : -1.2,
      x: 0,
      z: 0,
    });
  }

  return {
    root,
    reactorGyroA,
    reactorGyroB,
    reactorCore,
    portals,
    drones,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      marbleMat.dispose();
      brassMat.dispose();
      droneMat.dispose();
      hazardGlow.dispose();
    },
  };
}

export interface CourierRig {
  root: THREE.Group;
  body: THREE.Group;
  cargoShard: THREE.Mesh;
  teamMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createCourierRig(colorHex: string, textures: PortalPanicTextures): CourierRig {
  const root = new THREE.Group();
  const col = new THREE.Color(colorHex);
  const teamMat = new THREE.MeshStandardMaterial({
    color: col,
    roughness: 0.28,
    metalness: 0.35,
    emissive: col,
    emissiveIntensity: 0.18,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.6, metalness: 0.4 });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.0).rotateX(-Math.PI / 2), shadowMat);
  shadow.position.y = 0.03;
  root.add(shadow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: col,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.86, 24).rotateX(-Math.PI / 2), ringMat);
  ring.position.y = 0.04;
  root.add(ring);

  const body = new THREE.Group();
  root.add(body);

  const torso = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0.35),
        new THREE.Vector2(0.42, 0.48),
        new THREE.Vector2(0.5, 1.05),
        new THREE.Vector2(0.36, 1.48),
        new THREE.Vector2(0.01, 1.54),
      ],
      12
    ),
    darkMat
  );
  torso.castShadow = true;
  body.add(torso);

  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), teamMat);
  hood.position.y = 1.76;
  hood.castShadow = true;
  body.add(hood);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.16, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
  );
  visor.position.set(0, 1.76, 0.3);
  body.add(visor);

  // Floating carried Energy Shard hovering above courier when carrying!
  const cargoShard = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.44, 0),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.0,
      roughness: 0.12,
    })
  );
  cargoShard.position.y = 2.65;
  cargoShard.visible = false;
  body.add(cargoShard);

  return {
    root,
    body,
    cargoShard,
    teamMat,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      teamMat.dispose();
      darkMat.dispose();
      shadowMat.dispose();
      ringMat.dispose();
    },
  };
}
