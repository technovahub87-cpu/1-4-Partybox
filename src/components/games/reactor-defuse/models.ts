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
  { label: 'ALPHA', colorHex: '#ff3b5c', angle: -Math.PI * 0.75 },
  { label: 'BETA', colorHex: '#2d8cff', angle: -Math.PI * 0.25 },
  { label: 'GAMMA', colorHex: '#22c55e', angle: Math.PI * 0.25 },
  { label: 'DELTA', colorHex: '#facc15', angle: Math.PI * 0.75 },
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
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.75, roughness: 0.34 });
  const cautionMat = new THREE.MeshStandardMaterial({ map: tex.cautionStripe, roughness: 0.52, metalness: 0.15 });

  // Main circular industrial reactor deck
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.9, 1.0, 32), floorMat);
  deck.position.y = -0.5;
  deck.receiveShadow = true;
  group.add(deck);

  // Caution stripe outer bumper ring
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(12.15, 0.38, 10, 48), cautionMat);
  outerRing.rotation.x = Math.PI / 2;
  outerRing.position.y = 0.08;
  group.add(outerRing);

  // Raised perimeter guardrail struts
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.4, 0.9), ironMat);
    pillar.position.set(Math.cos(a) * 12.3, 1.2, Math.sin(a) * 12.3);
    pillar.castShadow = true;
    group.add(pillar);
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 1.0 })
    );
    bulb.position.set(Math.cos(a) * 12.3, 2.55, Math.sin(a) * 12.3);
    group.add(bulb);
  }

  // Central Reactor Containment Core Tower
  const coreBase = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 3.25, 0.75, 16), ironMat);
  coreBase.position.y = 0.38;
  coreBase.receiveShadow = true;
  coreBase.castShadow = true;
  group.add(coreBase);

  const coreBaseStripe = new THREE.Mesh(new THREE.TorusGeometry(2.95, 0.16, 8, 32), cautionMat);
  coreBaseStripe.rotation.x = Math.PI / 2;
  coreBaseStripe.position.y = 0.65;
  group.add(coreBaseStripe);

  // Plasma energy core column (color changes with stability!)
  const plasmaCore = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.15, 5.4, 18),
    new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0ea5e9',
      emissiveIntensity: 1.4,
      roughness: 0.15,
      metalness: 0.1,
    })
  );
  plasmaCore.position.y = 3.3;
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
  glass.position.y = 3.3;
  group.add(glass);

  // Core cap & steel ribs
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.0, 0.72, 16), ironMat);
  cap.position.y = 6.1;
  group.add(cap);
  for (let r = 0; r < 4; r++) {
    const a = (r / 4) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.28, 5.6, 0.42), ironMat);
    rib.position.set(Math.cos(a) * 1.9, 3.3, Math.sin(a) * 1.9);
    rib.rotation.y = -a;
    group.add(rib);
  }

  // Spinning electromagnetic coil rings
  const coilMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.84, roughness: 0.2 });
  const coilLower = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.16, 10, 28), coilMat);
  coilLower.rotation.x = Math.PI / 2;
  coilLower.position.y = 2.0;
  group.add(coilLower);
  const coilUpper = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.16, 10, 28), coilMat);
  coilUpper.rotation.x = Math.PI / 2;
  coilUpper.position.y = 4.55;
  group.add(coilUpper);

  const coreLight = new THREE.PointLight('#38bdf8', 3.4, 24);
  coreLight.position.set(0, 3.8, 0);
  group.add(coreLight);

  // 4 Color-Coded Sequence Consoles
  const consoles: ConsoleNode[] = CONSOLE_DEFS.map((def, index) => {
    const dist = 8.4;
    const x = Math.cos(def.angle) * dist;
    const z = Math.sin(def.angle) * dist;
    const cg = new THREE.Group();
    cg.position.set(x, 0, z);
    cg.lookAt(0, 0, 0);

    // Beveled terminal desk
    const desk = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.45, 1.25), ironMat);
    desk.position.y = 0.72;
    desk.castShadow = true;
    desk.receiveShadow = true;
    cg.add(desk);

    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.72, 0.16),
      new THREE.MeshStandardMaterial({ color: def.colorHex, emissive: def.colorHex, emissiveIntensity: 0.65, roughness: 0.2 })
    );
    screen.position.set(0, 1.2, 0.56);
    screen.rotation.x = -0.35;
    cg.add(screen);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.45, 8), ironMat);
    pole.position.set(0, 2.0, -0.35);
    cg.add(pole);

    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({ color: def.colorHex, emissive: def.colorHex, emissiveIntensity: 0.9, roughness: 0.2 })
    );
    beacon.position.set(0, 2.85, -0.35);
    cg.add(beacon);

    // Glowing floor target ring (pulses bright gold when active sequence lock!)
    const targetRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.0, 0.16, 10, 32),
      new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#f59e0b', emissiveIntensity: 0.2, roughness: 0.2 })
    );
    targetRing.rotation.x = Math.PI / 2;
    targetRing.position.set(0, 0.08, 0.5);
    cg.add(targetRing);

    group.add(cg);

    // Radial floor power cable linking core to console
    const cable = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.12, dist - 2.6),
      new THREE.MeshStandardMaterial({ color: def.colorHex, emissive: def.colorHex, emissiveIntensity: 0.25, roughness: 0.35 })
    );
    const mid = (dist + 2.4) / 2;
    cable.position.set(Math.cos(def.angle) * mid, 0.04, Math.sin(def.angle) * mid);
    cable.rotation.y = -def.angle + Math.PI / 2;
    group.add(cable);

    return { index, label: def.label, colorHex: def.colorHex, x, z, screen, beacon, targetRing, cable };
  });

  // 4 Floor Steam Vent Overload Grates placed at N, E, S, W between consoles
  const vents: VentNode[] = [0, 1, 2, 3].map((index) => {
    const a = index * (Math.PI / 2);
    const x = Math.cos(a) * 6.4;
    const z = Math.sin(a) * 6.4;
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
