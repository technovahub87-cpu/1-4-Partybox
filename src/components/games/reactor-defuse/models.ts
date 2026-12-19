import * as THREE from 'three';
import { ReactorTextures } from './textures';

export interface ConsoleNode {
  index: number;
  label: string;
  colorHex: string;
  x: number;
  z: number;
  screen: THREE.Mesh;
  beacon: THREE.Mesh;
  targetRing: THREE.Mesh;
  cable: THREE.Mesh;
}

export interface VentNode {
  index: number;
  x: number;
  z: number;
  ring: THREE.Mesh;
  plume: THREE.Mesh;
}

export interface EngineerRig {
  group: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  zapRing: THREE.Mesh;
  stunHalo: THREE.Mesh;
  shadow: THREE.Mesh;
}

export interface ReactorArena {
  group: THREE.Group;
  plasmaCore: THREE.Mesh;
  coilUpper: THREE.Mesh;
  coilLower: THREE.Mesh;
  coreLight: THREE.PointLight;
  consoles: ConsoleNode[];
  vents: VentNode[];
}

const CONSOLE_DEFS = [
  { label: 'ALPHA', colorHex: '#ff3b5c', x: -8.6, z: -5.2 },
  { label: 'BETA', colorHex: '#2d8cff', x: 8.6, z: -5.2 },
  { label: 'GAMMA', colorHex: '#22c55e', x: 8.6, z: 5.0 },
  { label: 'DELTA', colorHex: '#facc15', x: -8.6, z: 5.0 },
];

export function createReactorArena(tex: ReactorTextures): ReactorArena {
  const group = new THREE.Group();
  const floorMat = new THREE.MeshStandardMaterial({
    map: tex.floorAlbedo,
    bumpMap: tex.floorBump,
    bumpScale: 0.1,
    metalness: 0.55,
    roughness: 0.42,
  });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.78, roughness: 0.34 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.72, roughness: 0.4 });
  const cautionMat = new THREE.MeshStandardMaterial({ map: tex.cautionStripe, roughness: 0.52, metalness: 0.15 });
  const cyanLampMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 1.25 });

  // Wide rectangular Industrial Reactor Control Deck (completely distinct from circular arenas!)
  const deck = new THREE.Mesh(new THREE.BoxGeometry(24.0, 1.2, 16.4), floorMat);
  deck.position.y = -0.6;
  deck.receiveShadow = true;
  group.add(deck);

  // Lower turbine under-chassis skirt overhanging the shaft
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(22.6, 2.2, 14.8), ironMat);
  chassis.position.y = -2.3;
  group.add(chassis);

  // Side cantilevered steel catwalk wings for unmistakable industrial silhouette
  for (const sx of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.5, 9.6), steelMat);
    wing.position.set(sx * 13.2, -0.35, 0);
    wing.castShadow = true;
    wing.receiveShadow = true;
    group.add(wing);

    const wingRail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 9.8), cautionMat);
    wingRail.position.set(sx * 14.5, 0.32, 0);
    group.add(wingRail);
  }

  // Straight caution-striped perimeter curb rails framing the command deck
  const curbs: Array<[number, number, number, number]> = [
    [0, -8.35, 24.4, 0.55],
    [0, 8.35, 24.4, 0.55],
    [-12.15, 0, 0.55, 16.8],
    [12.15, 0, 0.55, 16.8],
  ];
  for (const [cx, cz, w, d] of curbs) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, d), cautionMat);
    rail.position.set(cx, 0.16, cz);
    rail.receiveShadow = true;
    group.add(rail);
  }

  // Industrial Rear Bulkhead Wall with giant coolant silos & overhead exhaust pipes
  const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(25.2, 5.2, 1.2), ironMat);
  bulkhead.position.set(0, 2.6, -9.2);
  bulkhead.castShadow = true;
  group.add(bulkhead);

  const warningStrip = new THREE.Mesh(new THREE.BoxGeometry(24.0, 0.32, 0.25), cyanLampMat);
  warningStrip.position.set(0, 4.4, -8.52);
  group.add(warningStrip);

  for (const sx of [-9.4, 9.4]) {
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.05, 7.6, 16), steelMat);
    silo.position.set(sx, 3.6, -10.8);
    silo.castShadow = true;
    group.add(silo);
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.98, 0.18, 8, 22).rotateX(Math.PI / 2), cautionMat);
    band.position.set(sx, 5.1, -10.8);
    group.add(band);
    // Overhead curved pipe linking silo toward core cap
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 8.8, 10).rotateZ(Math.PI / 2), ironMat);
    pipe.position.set(sx * 0.48, 6.2, -5.2);
    pipe.rotation.y = sx > 0 ? 0.55 : -0.55;
    group.add(pipe);
  }

  // Corner bumper bollards with cyan beacon bulbs
  for (const bx of [-11.8, 11.8]) {
    for (const bz of [-8.0, 8.0]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.2, 0.85), ironMat);
      p.position.set(bx, 1.1, bz);
      group.add(p);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), cyanLampMat);
      b.position.set(bx, 2.35, bz);
      group.add(b);
    }
  }

  // Central Reactor Containment Core Tower on raised stepped gantry dais
  const coreBase = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.72, 5.2), ironMat);
  coreBase.position.y = 0.36;
  coreBase.receiveShadow = true;
  coreBase.castShadow = true;
  group.add(coreBase);

  const coreCollar = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.85, 0.5, 16), steelMat);
  coreCollar.position.y = 0.85;
  group.add(coreCollar);

  const coreBaseStripe = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.16, 8, 32), cautionMat);
  coreBaseStripe.rotation.x = Math.PI / 2;
  coreBaseStripe.position.y = 0.78;
  group.add(coreBaseStripe);

  // Plasma energy core column (color changes with stability!)
  const plasmaCore = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 5.4, 18),
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 1.45,
      roughness: 0.15,
      metalness: 0.1,
    })
  );
  plasmaCore.position.y = 3.5;
  group.add(plasmaCore);

  // Translucent glass containment sleeve
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(1.68, 1.68, 5.0, 20, 1, true),
    new THREE.MeshStandardMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.22,
      roughness: 0.08,
      metalness: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  glass.position.y = 3.5;
  group.add(glass);

  // Core cap & steel ribs
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.0, 0.72, 16), ironMat);
  cap.position.y = 6.3;
  group.add(cap);
  for (let r = 0; r < 4; r++) {
    const a = (r / 4) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.28, 5.6, 0.42), ironMat);
    rib.position.set(Math.cos(a) * 1.9, 3.5, Math.sin(a) * 1.9);
    rib.rotation.y = -a;
    group.add(rib);
  }

  // Spinning electromagnetic coil rings
  const coilMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.84, roughness: 0.2 });
  const coilLower = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.16, 10, 28), coilMat);
  coilLower.rotation.x = Math.PI / 2;
  coilLower.position.y = 2.2;
  group.add(coilLower);
  const coilUpper = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.16, 10, 28), coilMat);
  coilUpper.rotation.x = Math.PI / 2;
  coilUpper.position.y = 4.75;
  group.add(coilUpper);

  const coreLight = new THREE.PointLight('#38bdf8', 3.6, 26);
  coreLight.position.set(0, 4.0, 0);
  group.add(coreLight);

  // 4 Color-Coded Sequence Consoles positioned cleanly at the 4 deck corners
  const consoles: ConsoleNode[] = CONSOLE_DEFS.map((def, index) => {
    const { x, z } = def;
    const angle = Math.atan2(z, x);
    const dist = Math.hypot(x, z);
    const cg = new THREE.Group();
    cg.position.set(x, 0, z);
    cg.lookAt(0, 0, 0);

    // Beveled terminal desk
    const desk = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 1.35), ironMat);
    desk.position.y = 0.75;
    desk.castShadow = true;
    desk.receiveShadow = true;
    cg.add(desk);

    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.76, 0.16),
      new THREE.MeshStandardMaterial({ color: def.colorHex, emissive: def.colorHex, emissiveIntensity: 0.72, roughness: 0.2 })
    );
    screen.position.set(0, 1.24, 0.58);
    screen.rotation.x = -0.35;
    cg.add(screen);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.55, 8), ironMat);
    pole.position.set(0, 2.05, -0.35);
    cg.add(pole);

    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshStandardMaterial({ color: def.colorHex, emissive: def.colorHex, emissiveIntensity: 1.0, roughness: 0.2 })
    );
    beacon.position.set(0, 2.95, -0.35);
    cg.add(beacon);

    // Glowing floor target ring (pulses bright gold when active sequence lock!)
    const targetRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.05, 0.17, 10, 32),
      new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#f59e0b', emissiveIntensity: 0.2, roughness: 0.2 })
    );
    targetRing.rotation.x = Math.PI / 2;
    targetRing.position.set(0, 0.08, 0.5);
    cg.add(targetRing);

    group.add(cg);

    // Radial floor power cable linking core gantry to console
    const cable = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.12, dist - 3.0),
      new THREE.MeshStandardMaterial({ color: def.colorHex, emissive: def.colorHex, emissiveIntensity: 0.3, roughness: 0.35 })
    );
    const mid = (dist + 2.6) / 2;
    cable.position.set(Math.cos(angle) * mid, 0.04, Math.sin(angle) * mid);
    cable.rotation.y = -angle + Math.PI / 2;
    group.add(cable);

    return { index, label: def.label, colorHex: def.colorHex, x, z, screen, beacon, targetRing, cable };
  });

  // 4 Floor Steam Vent Overload Grates placed cleanly along cardinal lanes
  const vents: VentNode[] = [0, 1, 2, 3].map((index) => {
    const a = index * (Math.PI / 2);
    const x = Math.cos(a) * (index % 2 === 0 ? 7.6 : 5.2);
    const z = Math.sin(a) * (index % 2 === 0 ? 7.6 : 5.2);
    const vg = new THREE.Group();
    vg.position.set(x, 0.04, z);

    const grate = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.28, 0.16, 12), ironMat);
    vg.add(grate);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.22, 0.12, 8, 24),
      new THREE.MeshStandardMaterial({ color: '#475569', emissive: '#fb923c', emissiveIntensity: 0.0, roughness: 0.3 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.08;
    vg.add(ring);

    const plume = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 0.55, 5.2, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: '#fed7aa', transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false })
    );
    plume.position.y = 2.6;
    vg.add(plume);

    group.add(vg);
    return { index, x, z, ring, plume };
  });

  return { group, plasmaCore, coilUpper, coilLower, coreLight, consoles, vents };
}

export function createEngineerRig(colorHex: string, tex: ReactorTextures): EngineerRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const suitMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.34, metalness: 0.25 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.55, metalness: 0.4 });
  const visorMat = new THREE.MeshStandardMaterial({ color: '#7dd3fc', emissive: '#0284c7', emissiveIntensity: 0.7, roughness: 0.1, metalness: 0.9 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.82, 0.52), suitMat);
  torso.position.y = 0.98;
  torso.castShadow = true;
  body.add(torso);

  // Defuse tool backpack
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.6, 0.34), darkMat);
  pack.position.set(0, 1.05, -0.36);
  body.add(pack);
  const packGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.18, 0.12),
    new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0ea5e9', emissiveIntensity: 0.9 })
  );
  packGlow.position.set(0, 1.15, -0.52);
  body.add(packGlow);

  // Helmet + wide visor
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 1), suitMat);
  head.position.y = 1.66;
  head.castShadow = true;
  body.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.24, 0.26), visorMat);
  visor.position.set(0, 1.66, 0.28);
  body.add(visor);

  const makeLimb = (ox: number, oy: number, w: number, h: number, mat: THREE.Material) => {
    const p = new THREE.Group();
    p.position.set(ox, oy, 0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
    m.position.y = -h * 0.45;
    m.castShadow = true;
    p.add(m);
    return p;
  };
  const leftArm = makeLimb(-0.46, 1.28, 0.22, 0.54, suitMat);
  const rightArm = makeLimb(0.46, 1.28, 0.22, 0.54, suitMat);
  const leftLeg = makeLimb(-0.21, 0.58, 0.24, 0.54, darkMat);
  const rightLeg = makeLimb(0.21, 0.58, 0.24, 0.54, darkMat);
  body.add(leftArm, rightArm, leftLeg, rightLeg);

  // EMP sabotage ring
  const zapRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.8, 0.1, 8, 28),
    new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.0 })
  );
  zapRing.rotation.x = Math.PI / 2;
  zapRing.position.y = 0.7;
  group.add(zapRing);

  const stunHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.08, 8, 20),
    new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.9 })
  );
  stunHalo.rotation.x = Math.PI / 2;
  stunHalo.position.y = 2.25;
  stunHalo.visible = false;
  group.add(stunHalo);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 1.6),
    new THREE.MeshBasicMaterial({ map: tex.contactShadow, transparent: true, depthWrite: false, opacity: 0.58 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  group.add(shadow);

  return { group, body, leftArm, rightArm, leftLeg, rightLeg, zapRing, stunHalo, shadow };
}
