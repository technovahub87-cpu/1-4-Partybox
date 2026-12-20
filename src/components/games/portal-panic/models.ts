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

  // Floating sky-citadel tiered platform with beveled stone rim
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(12.8, 11.8, 1.4, 24), marbleMat);
  deck.position.y = -0.7;
  deck.receiveShadow = true;
  root.add(deck);

  const subDeck = new THREE.Mesh(
    new THREE.CylinderGeometry(10.6, 8.8, 1.2, 12),
    new THREE.MeshStandardMaterial({ color: 0x261d4a, roughness: 0.72, metalness: 0.35 })
  );
  subDeck.position.y = -2.0;
  root.add(subDeck);

  // Under-island crystalline spire base
  const spire = new THREE.Mesh(
    new THREE.ConeGeometry(10.2, 11.5, 12).rotateX(Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x1e1840, roughness: 0.85, metalness: 0.2 })
  );
  spire.position.y = -8.0;
  root.add(spire);

  // Brass perimeter rail ring + decorative vertical stone fin pylons
  const rail = new THREE.Mesh(new THREE.TorusGeometry(12.75, 0.24, 10, 48).rotateX(Math.PI / 2), brassMat);
  rail.position.y = 0.2;
  root.add(rail);

  // 4 Detached floating satellite islands connected by elevated arched sky-bridges
  const satMat = new THREE.MeshStandardMaterial({ color: 0x2d2458, roughness: 0.76, metalness: 0.22 });
  const satPositions: Array<[number, number, number]> = [
    [-16.4, -0.8, -9.2],
    [16.4, 0.6, -9.2],
    [-16.2, -1.6, 8.8],
    [16.2, -0.2, 8.8],
  ];
  for (let i = 0; i < satPositions.length; i++) {
    const [sx, sy, sz] = satPositions[i];
    const sg = new THREE.Group();
    sg.position.set(sx, sy, sz);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 2.8, 0.9, 8), marbleMat);
    top.receiveShadow = true;
    sg.add(top);
    const under = new THREE.Mesh(new THREE.ConeGeometry(2.6, 5.2, 7).rotateX(Math.PI), satMat);
    under.position.y = -3.0;
    sg.add(under);
    // Floating obelisk tower for strong vertical silhouette
    const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.55, 3.8 + (i % 2) * 1.4, 6), satMat);
    ob.position.set(0, 2.1, -0.6);
    sg.add(ob);
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshBasicMaterial({ color: PORTAL_COLORS[i % 3] })
    );
    crystal.position.set(0, 4.4 + (i % 2) * 1.4, -0.6);
    sg.add(crystal);
    root.add(sg);

    // Arched glowing sky-bridge linking satellite island to main citadel deck
    const start = new THREE.Vector3(sx * 0.72, 0.05, sz * 0.72);
    const end = new THREE.Vector3(sx * 0.88, sy + 0.35, sz * 0.88);
    const mid = start.clone().lerp(end, 0.5);
    mid.y += 1.4;
    const bridgeCurve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const bridge = new THREE.Mesh(
      new THREE.TubeGeometry(bridgeCurve, 12, 0.55, 6, false),
      brassMat
    );
    root.add(bridge);
  }

  // Grand Rear Elevated Citadel Arch rising behind the arena for vertical framing
  const archMat = new THREE.MeshStandardMaterial({ color: 0x3b2f6e, roughness: 0.55, metalness: 0.4 });
  const rearArch = new THREE.Mesh(new THREE.TorusGeometry(9.2, 0.65, 8, 28, Math.PI), archMat);
  rearArch.position.set(0, 1.2, -13.2);
  root.add(rearArch);

  // Central Rift Reactor Core (score drop-off!)
  const reactorBase = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 2.55, 0.52, 12), brassMat);
  reactorBase.position.y = 0.26;
  root.add(reactorBase);

  const dropRing = new THREE.Mesh(
    new THREE.RingGeometry(2.15, 2.65, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  );
  dropRing.position.y = 0.05;
  root.add(dropRing);

  const reactorGyroA = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.14, 8, 24), brassMat);
  reactorGyroA.position.y = 2.15;
  root.add(reactorGyroA);

  const reactorGyroB = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.12, 8, 20), brassMat);
  reactorGyroB.position.y = 2.15;
  root.add(reactorGyroB);

  const reactorCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.76, 0),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.25,
      roughness: 0.15,
      metalness: 0.2,
    })
  );
  reactorCore.position.y = 2.15;
  root.add(reactorCore);

  // 3 Color-Linked Swirling Portal Pairs with tall Sky Beacons & linked energy arcs!
  const portalCoords = [
    { id: 0, pairId: 0, linkedId: 1, x: -9.4, z: -3.2 },
    { id: 1, pairId: 0, linkedId: 0, x: 9.4, z: 3.2 },
    { id: 2, pairId: 1, linkedId: 3, x: -3.2, z: 9.4 },
    { id: 3, pairId: 1, linkedId: 2, x: 3.2, z: -9.4 },
    { id: 4, pairId: 2, linkedId: 5, x: -7.8, z: 6.2 },
    { id: 5, pairId: 2, linkedId: 4, x: 7.8, z: -6.2 },
  ];

  // Elevated octagonal inner terrace around reactor core to break up flat circular silhouette
  const innerTerrace = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.75, 0.18, 8),
    satMat
  );
  innerTerrace.position.y = 0.08;
  innerTerrace.receiveShadow = true;
  root.add(innerTerrace);

  const innerTrim = new THREE.Mesh(
    new THREE.TorusGeometry(4.2, 0.1, 8, 8).rotateX(Math.PI / 2),
    brassMat
  );
  innerTrim.position.y = 0.18;
  root.add(innerTrim);

  // Raised radiating stone walkways connecting central reactor core to each portal plinth
  const walkwayMat = new THREE.MeshStandardMaterial({
    color: 0x3b2f6e,
    roughness: 0.48,
    metalness: 0.34,
  });
  const walkwayMats: THREE.Material[] = [walkwayMat];

  const beaconMats: THREE.Material[] = [];
  for (const pc of portalCoords) {
    const col = PORTAL_COLORS[pc.pairId];
    const dist = Math.hypot(pc.x, pc.z);
    const angle = Math.atan2(pc.x, pc.z);

    // Raised beveled causeway slab + flanking brass curbs + glowing recessed pair-color runner
    const causewayLen = Math.max(2.0, dist - 2.6);
    const cwGroup = new THREE.Group();
    cwGroup.rotation.y = angle;
    const cwSlab = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, causewayLen), walkwayMat);
    cwSlab.position.set(0, 0.07, dist * 0.5);
    cwSlab.receiveShadow = true;
    cwGroup.add(cwSlab);

    for (const side of [-0.88, 0.88]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, causewayLen + 0.1), brassMat);
      curb.position.set(side, 0.1, dist * 0.5);
      cwGroup.add(curb);
    }

    const runnerMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    walkwayMats.push(runnerMat);
    const runner = new THREE.Mesh(
      new THREE.PlaneGeometry(0.28, causewayLen - 0.3).rotateX(-Math.PI / 2),
      runnerMat
    );
    runner.position.set(0, 0.16, dist * 0.5);
    cwGroup.add(runner);
    root.add(cwGroup);

    const g = new THREE.Group();
    g.position.set(pc.x, 0, pc.z);
    g.lookAt(0, 0, 0);

    // Elevated portal plinth
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.85, 0.34, 8), satMat);
    plinth.position.y = 0.17;
    g.add(plinth);

    const arch = new THREE.Mesh(new THREE.TorusGeometry(1.42, 0.24, 10, 22, Math.PI), brassMat);
    arch.position.y = 1.25;
    g.add(arch);

    const pMat = new THREE.MeshBasicMaterial({
      map: textures.vortexTex,
      color: col,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const vortex = new THREE.Mesh(new THREE.CircleGeometry(1.32, 24), pMat);
    vortex.position.y = 1.35;
    g.add(vortex);

    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(1.22, 1.65, 24).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    );
    floorRing.position.y = 0.06;
    g.add(floorRing);

    // Tall translucent vertical Portal Beacon pillar so color pairs read immediately
    const bMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    beaconMats.push(bMat);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.95, 9.5, 12, 1, true), bMat);
    beacon.position.y = 5.0;
    g.add(beacon);

    // Glowing keystone diamond perched atop each portal arch
    const keystone = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshBasicMaterial({ color: col })
    );
    keystone.position.y = 3.15;
    g.add(keystone);

    root.add(g);
    portals.push({ id: pc.id, pairId: pc.pairId, linkedId: pc.linkedId, x: pc.x, z: pc.z, color: col, vortex });
  }

  // Paired overhead translucent energy tether arcs linking matching color portals
  for (let p = 0; p < 3; p++) {
    const a = portalCoords[p * 2];
    const b = portalCoords[p * 2 + 1];
    const p1 = new THREE.Vector3(a.x, 3.2, a.z);
    const p2 = new THREE.Vector3(b.x, 3.2, b.z);
    const mid = new THREE.Vector3(0, 6.2 + p * 0.95, 0);
    const tetherMat = new THREE.MeshBasicMaterial({
      color: PORTAL_COLORS[p],
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    beaconMats.push(tetherMat);
    const arc = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p1, mid, p2), 20, 0.08, 6, false),
      tetherMat
    );
    root.add(arc);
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
      satMat.dispose();
      archMat.dispose();
      droneMat.dispose();
      hazardGlow.dispose();
      for (const m of beaconMats) m.dispose();
      for (const m of walkwayMats) m.dispose();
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
