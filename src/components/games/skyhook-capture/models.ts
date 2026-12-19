import * as THREE from 'three';
import { SkyhookTextures } from './textures';

export interface IslandDef {
  id: 'left' | 'center' | 'right';
  x: number;
  y: number;
  halfW: number;
  depth: number;
}

export interface AnchorRig {
  group: THREE.Group;
  x: number;
  y: number;
  rotor: THREE.Object3D;
  ring: THREE.Mesh;
}

export interface SkyRunnerRig {
  group: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  cape: THREE.Mesh;
  flagHalo: THREE.Mesh;
  shield: THREE.Mesh;
  shadow: THREE.Mesh;
  winchAnchor: THREE.Object3D;
}

export interface SkyWorld {
  group: THREE.Group;
  islands: IslandDef[];
  anchors: AnchorRig[];
  clouds: THREE.Group[];
  leftBeaconRing: THREE.Mesh;
  rightBeaconRing: THREE.Mesh;
  flagGroup: THREE.Group;
  flagBeam: THREE.Mesh;
  flagCloth: THREE.Mesh;
}

export const ISLAND_DEFS: IslandDef[] = [
  { id: 'left', x: -12.6, y: 0, halfW: 3.9, depth: 5.2 },
  { id: 'center', x: 0, y: 0.9, halfW: 3.2, depth: 4.8 },
  { id: 'right', x: 12.6, y: 0, halfW: 3.9, depth: 5.2 },
];

export const ANCHOR_POSITIONS: Array<[number, number]> = [
  [-7.2, 7.6],
  [-2.6, 9.6],
  [2.6, 9.6],
  [7.2, 7.6],
];

function buildIsland(def: IslandDef, tex: SkyhookTextures, accentHex: string): { group: THREE.Group; ring?: THREE.Mesh } {
  const g = new THREE.Group();
  g.position.set(def.x, def.y, 0);

  const grassMat = new THREE.MeshStandardMaterial({
    map: tex.grassAlbedo,
    bumpMap: tex.grassBump,
    bumpScale: 0.08,
    roughness: 0.78,
    metalness: 0.04,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: tex.stoneAlbedo,
    bumpMap: tex.stoneBump,
    bumpScale: 0.16,
    roughness: 0.85,
    metalness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#d6c7a9',
    roughness: 0.65,
    metalness: 0.1,
  });

  // Beveled turf cap
  const turf = new THREE.Mesh(new THREE.BoxGeometry(def.halfW * 2, 0.72, def.depth), grassMat);
  turf.position.y = -0.36;
  turf.receiveShadow = true;
  turf.castShadow = true;
  g.add(turf);

  // Decorative stone rim blocks along front lip
  const rim = new THREE.Mesh(new THREE.BoxGeometry(def.halfW * 2 + 0.25, 0.34, def.depth + 0.2), trimMat);
  rim.position.y = -0.85;
  rim.receiveShadow = true;
  rim.castShadow = true;
  g.add(rim);

  // Stratified tapering rock underside (no plain box!)
  const rockTop = new THREE.Mesh(new THREE.CylinderGeometry(def.halfW * 1.05, def.halfW * 0.76, 2.2, 9), stoneMat);
  rockTop.position.y = -2.0;
  rockTop.scale.set(1, 1, 0.62);
  rockTop.castShadow = true;
  g.add(rockTop);

  const rockTip = new THREE.Mesh(new THREE.ConeGeometry(def.halfW * 0.72, 4.4, 7), stoneMat);
  rockTip.rotation.x = Math.PI;
  rockTip.rotation.y = 0.4;
  rockTip.position.y = -5.1;
  rockTip.scale.set(1, 1, 0.56);
  g.add(rockTip);

  // Side crystal spikes dangling under outer islands
  const crystalMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.4,
  });
  for (const sx of [-1, 1]) {
    const spike = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), crystalMat);
    spike.scale.set(0.65, 1.9, 0.65);
    spike.position.set(sx * (def.halfW * 0.62), -2.4, def.depth * 0.28);
    spike.rotation.z = sx * 0.22;
    g.add(spike);
  }

  // Background stone arch pillars framing the island
  for (const px of [-def.halfW * 0.72, def.halfW * 0.72]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.65, def.id === 'center' ? 3.2 : 2.5, 0.65), trimMat);
    p.position.set(px, def.id === 'center' ? 1.6 : 1.25, -def.depth * 0.38);
    p.castShadow = true;
    p.receiveShadow = true;
    g.add(p);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.95), trimMat);
    cap.position.set(px, def.id === 'center' ? 3.25 : 2.55, -def.depth * 0.38);
    g.add(cap);
  }
  if (def.id === 'center') {
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(def.halfW * 1.62, 0.42, 0.8), trimMat);
    lintel.position.set(0, 3.55, -def.depth * 0.38);
    lintel.castShadow = true;
    g.add(lintel);
  }

  // Stylized pine-shrub clusters on back corners
  const leafMat = new THREE.MeshStandardMaterial({ color: '#228b3b', roughness: 0.72 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4226', roughness: 0.9 });
  const tx = def.id === 'left' ? -def.halfW + 0.7 : def.id === 'right' ? def.halfW - 0.7 : -def.halfW + 0.6;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.1, 7), trunkMat);
  trunk.position.set(tx, 0.55, -1.6);
  g.add(trunk);
  const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 0), leafMat);
  crown.position.set(tx, 1.45, -1.6);
  crown.scale.set(1, 0.85, 0.9);
  g.add(crown);

  let ring: THREE.Mesh | undefined;
  if (def.id !== 'center') {
    // Home Beacon platform + glowing ring
    const bx = def.id === 'left' ? -1.4 : 1.4;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.42, 0.26, 8), trimMat);
    base.position.set(bx, 0.13, 0);
    base.receiveShadow = true;
    g.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 2.9, 8), new THREE.MeshStandardMaterial({ map: tex.brassAlbedo, metalness: 0.75, roughness: 0.25 }));
    pole.position.set(bx, 1.55, -0.95);
    g.add(pole);

    const pennant = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.25, 4), new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.3, roughness: 0.38 }));
    pennant.rotation.z = def.id === 'left' ? -Math.PI / 2 : Math.PI / 2;
    pennant.position.set(bx + (def.id === 'left' ? 0.62 : -0.62), 2.55, -0.95);
    g.add(pennant);

    ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.15, 0.11, 10, 28),
      new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.95, roughness: 0.2 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(bx, 0.32, 0);
    g.add(ring);
  } else {
    // Central flag pedestal
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.2, 0.35, 8), trimMat);
    ped.position.set(0, 0.17, 0);
    ped.receiveShadow = true;
    g.add(ped);
  }

  return { group: g, ring };
}

function buildAnchorBuoy(x: number, y: number, tex: SkyhookTextures): AnchorRig {
  const group = new THREE.Group();
  group.position.set(x, y, 0);
  const brassMat = new THREE.MeshStandardMaterial({ map: tex.brassAlbedo, metalness: 0.82, roughness: 0.24 });
  const balloonMat = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.42, metalness: 0.12 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.45 });

  // Mini dirigible / sky-buoy floating above the brass ring
  const hull = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 10), balloonMat);
  hull.scale.set(1.25, 0.72, 0.72);
  hull.position.y = 1.65;
  hull.castShadow = true;
  group.add(hull);

  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.11, 8, 20), stripeMat);
  belt.rotation.y = Math.PI / 2;
  belt.position.y = 1.65;
  group.add(belt);

  // Gondola strut
  const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.2, 8), brassMat);
  strut.position.y = 0.68;
  group.add(strut);

  // Grapple brass anchor ring (glows brighter when targeted!)
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.14, 12, 24),
    new THREE.MeshStandardMaterial({
      color: '#fde047',
      emissive: '#f59e0b',
      emissiveIntensity: 0.7,
      metalness: 0.78,
      roughness: 0.22,
    })
  );
  group.add(ring);

  // Inner spinning propeller rotor
  const rotor = new THREE.Group();
  rotor.position.set(0, 2.52, 0);
  const b1 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.18), brassMat);
  const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 1.7), brassMat);
  rotor.add(b1, b2);
  group.add(rotor);

  return { group, x, y, rotor, ring };
}

export function createSkyWorld(tex: SkyhookTextures): SkyWorld {
  const group = new THREE.Group();
  const left = buildIsland(ISLAND_DEFS[0], tex, '#ff3b5c');
  const center = buildIsland(ISLAND_DEFS[1], tex, '#facc15');
  const right = buildIsland(ISLAND_DEFS[2], tex, '#2d8cff');
  group.add(left.group, center.group, right.group);

  // Distant floating silhouette islets for scenic depth
  const distStone = new THREE.MeshStandardMaterial({ color: '#7ea2be', roughness: 0.9 });
  const distTop = new THREE.MeshStandardMaterial({ color: '#61b184', roughness: 0.85 });
  for (const [dx, dy, dz, s] of [
    [-20, 4.5, -18, 2.4],
    [-8, 6.2, -26, 1.9],
    [10, 5.4, -24, 2.2],
    [22, 3.8, -19, 2.6],
  ]) {
    const islet = new THREE.Group();
    islet.position.set(dx, dy, dz);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(s, s * 2.2, 7), distStone);
    cone.rotation.x = Math.PI;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(s * 1.05, s, s * 0.35, 7), distTop);
    cap.position.y = s * 1.1;
    islet.add(cone, cap);
    group.add(islet);
  }

  // Drifting volumetric cloud banks below & behind
  const clouds: THREE.Group[] = [];
  const cloudMat = new THREE.MeshStandardMaterial({ color: '#f0f9ff', roughness: 0.95, metalness: 0 });
  for (let i = 0; i < 12; i++) {
    const cg = new THREE.Group();
    const x = -28 + (i * 5.2);
    const y = i % 2 === 0 ? -7.2 - (i % 3) * 1.2 : 11.5 - (i % 4) * 1.4;
    const z = i % 2 === 0 ? -5 - (i % 4) * 3 : -15 - (i % 3) * 4;
    cg.position.set(x, y, z);
    const puffs = 3 + (i % 2);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4 + (p % 2) * 0.55, 1), cloudMat);
      m.position.set((p - 1.2) * 1.65, (p % 2) * 0.45, 0);
      m.scale.set(1.25, 0.68, 0.85);
      cg.add(m);
    }
    clouds.push(cg);
    group.add(cg);
  }

  const anchors = ANCHOR_POSITIONS.map(([x, y]) => {
    const a = buildAnchorBuoy(x, y, tex);
    group.add(a.group);
    return a;
  });

  // Central Radiant Sky Flag
  const flagGroup = new THREE.Group();
  flagGroup.position.set(0, 1.3, 0);
  const flagPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 2.35, 8),
    new THREE.MeshStandardMaterial({ map: tex.brassAlbedo, metalness: 0.85, roughness: 0.2 })
  );
  flagPole.position.y = 1.15;
  flagGroup.add(flagPole);

  const finial = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 1.0 })
  );
  finial.position.y = 2.4;
  flagGroup.add(finial);

  const flagCloth = new THREE.Mesh(
    new THREE.BoxGeometry(1.25, 0.72, 0.08),
    new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#f59e0b', emissiveIntensity: 0.65, roughness: 0.35 })
  );
  flagCloth.position.set(0.62, 1.85, 0);
  flagGroup.add(flagCloth);

  const flagBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.9, 10, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
  );
  flagBeam.position.y = 5.1;
  flagGroup.add(flagBeam);
  group.add(flagGroup);

  return {
    group,
    islands: ISLAND_DEFS,
    anchors,
    clouds,
    leftBeaconRing: left.ring!,
    rightBeaconRing: right.ring!,
    flagGroup,
    flagBeam,
    flagCloth,
  };
}

export function createSkyRunnerRig(colorHex: string, tex: SkyhookTextures): SkyRunnerRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const teamMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.36, metalness: 0.18 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55, metalness: 0.35 });
  const brassMat = new THREE.MeshStandardMaterial({ map: tex.brassAlbedo, metalness: 0.8, roughness: 0.25 });
  const visorMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', emissive: '#0284c7', emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.85 });

  // Torso harness
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.78, 0.46), teamMat);
  torso.position.y = 0.98;
  torso.castShadow = true;
  body.add(torso);

  // Brass chest buckle
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.52), brassMat);
  buckle.position.y = 1.02;
  body.add(buckle);

  // Winch backpack
  const pack = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.42, 10), brassMat);
  pack.rotation.z = Math.PI / 2;
  pack.position.set(0, 1.08, -0.34);
  pack.castShadow = true;
  body.add(pack);
  const winchAnchor = new THREE.Object3D();
  winchAnchor.position.set(0, 1.28, 0);
  body.add(winchAnchor);

  // Head + aviator helmet + glowing goggles
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 1), new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.55 }));
  head.position.y = 1.66;
  head.castShadow = true;
  body.add(head);

  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.39, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), teamMat);
  helm.position.y = 1.69;
  body.add(helm);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.18, 0.22), visorMat);
  visor.position.set(0, 1.65, 0.29);
  body.add(visor);

  // Flowing scarf / cape
  const cape = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.82, 0.08), teamMat);
  cape.position.set(0, 0.88, -0.4);
  cape.rotation.x = 0.28;
  body.add(cape);

  // Articulated arms & legs
  const makeLimb = (ox: number, oy: number, w: number, h: number, mat: THREE.Material) => {
    const pivot = new THREE.Group();
    pivot.position.set(ox, oy, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
    mesh.position.y = -h * 0.45;
    mesh.castShadow = true;
    pivot.add(mesh);
    return pivot;
  };
  const leftArm = makeLimb(-0.44, 1.28, 0.2, 0.56, teamMat);
  const rightArm = makeLimb(0.44, 1.28, 0.2, 0.56, brassMat);
  const leftLeg = makeLimb(-0.2, 0.6, 0.22, 0.56, darkMat);
  const rightLeg = makeLimb(0.2, 0.6, 0.22, 0.56, darkMat);
  body.add(leftArm, rightArm, leftLeg, rightLeg);

  // Carrier crown halo
  const flagHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.08, 8, 22),
    new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.95 })
  );
  flagHalo.rotation.x = Math.PI / 2;
  flagHalo.position.y = 2.28;
  flagHalo.visible = false;
  group.add(flagHalo);

  // Respawn shield
  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(1.12, 12, 10),
    new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.25, wireframe: true })
  );
  shield.position.y = 1.05;
  shield.visible = false;
  group.add(shield);

  // Projected island contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 1.75),
    new THREE.MeshBasicMaterial({ map: tex.contactShadow, transparent: true, depthWrite: false, opacity: 0.55 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;

  return { group, body, leftArm, rightArm, leftLeg, rightLeg, cape, flagHalo, shield, shadow, winchAnchor };
}
