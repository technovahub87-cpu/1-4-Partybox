import * as THREE from 'three';
import { MagmaSumoTextureSet } from './textures';

export interface MagmaSumoMaterials {
  basalt: THREE.MeshStandardMaterial;
  basaltRing: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  lava: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createMagmaSumoMaterials(textures: MagmaSumoTextureSet): MagmaSumoMaterials {
  const basalt = new THREE.MeshStandardMaterial({
    map: textures.basaltAlbedo,
    bumpMap: textures.basaltBump,
    bumpScale: 0.1,
    emissive: new THREE.Color('#ff5514'),
    emissiveMap: textures.basaltEmissive,
    emissiveIntensity: 0.72,
    roughness: 0.86,
    metalness: 0.12,
  });

  const basaltRing = new THREE.MeshStandardMaterial({
    map: textures.basaltAlbedo,
    bumpMap: textures.basaltBump,
    bumpScale: 0.12,
    color: new THREE.Color('#665652'),
    emissive: new THREE.Color('#ff6a18'),
    emissiveMap: textures.basaltEmissive,
    emissiveIntensity: 0.9,
    roughness: 0.84,
    metalness: 0.16,
  });

  const iron = new THREE.MeshStandardMaterial({
    map: textures.ironAlbedo,
    roughness: 0.34,
    metalness: 0.88,
  });

  const brass = new THREE.MeshStandardMaterial({
    map: textures.brassAlbedo,
    roughness: 0.28,
    metalness: 0.9,
  });

  const lava = new THREE.MeshStandardMaterial({
    map: textures.lavaAlbedo,
    emissive: new THREE.Color('#ff5b10'),
    emissiveMap: textures.lavaEmissive,
    emissiveIntensity: 1.45,
    roughness: 0.22,
    metalness: 0.08,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const all: THREE.Material[] = [basalt, basaltRing, iron, brass, lava, contactShadow];
  return {
    basalt,
    basaltRing,
    iron,
    brass,
    lava,
    contactShadow,
    dispose: () => {
      for (const m of all) m.dispose();
    },
  };
}

export interface RingSlab {
  mesh: THREE.Mesh;
  wave: 1 | 2;
  baseY: number;
  dropped: boolean;
  warning: boolean;
  angle: number;
}

export interface FoundryArena {
  root: THREE.Group;
  lavaPlane: THREE.Mesh;
  dangerRing: THREE.Mesh;
  slabs: RingSlab[];
  dispose: () => void;
}

export function createFoundryArena(materials: MagmaSumoMaterials): FoundryArena {
  const root = new THREE.Group();
  const slabs: RingSlab[] = [];

  // Massive glowing molten lava sea stretching into volcanic caldera mist
  const lavaGeo = new THREE.PlaneGeometry(220, 220, 1, 1);
  lavaGeo.rotateX(-Math.PI / 2);
  const lavaPlane = new THREE.Mesh(lavaGeo, materials.lava);
  lavaPlane.position.y = -2.2;
  root.add(lavaPlane);

  // Core permanent volcanic basalt sumo ring (radius 6.6)
  const coreDisk = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 7.6, 2.5, 24), materials.basalt);
  coreDisk.position.y = -1.25;
  coreDisk.receiveShadow = true;
  root.add(coreDisk);

  // Carved glowing dohyo center circle & brass foundry inlay
  const centerTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd99e3f,
    roughness: 0.3,
    metalness: 0.88,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const innerCircle = new THREE.Mesh(
    new THREE.RingGeometry(2.4, 2.75, 36).rotateX(-Math.PI / 2),
    centerTrimMat
  );
  innerCircle.position.y = 0.025;
  root.add(innerCircle);

  const outerRim = new THREE.Mesh(
    new THREE.RingGeometry(6.25, 6.55, 36).rotateX(-Math.PI / 2),
    centerTrimMat
  );
  outerRim.position.y = 0.025;
  root.add(outerRim);

  // Glowing shrinking danger indicator ring
  const dangerMat = new THREE.MeshBasicMaterial({
    color: 0xff5a1f,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const dangerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.0, 48).rotateX(-Math.PI / 2),
    dangerMat
  );
  dangerRing.position.y = 0.055;
  dangerRing.scale.setScalar(11.4);
  root.add(dangerRing);

  // Wave 1 outer ring basalt slabs (radius 9.2 -> 11.4) & Wave 2 mid ring (radius 6.6 -> 9.2)
  const addRingSlabs = (count: number, innerR: number, outerR: number, wave: 1 | 2) => {
    const midR = (innerR + outerR) * 0.5;
    const radialDepth = outerR - innerR;
    const segArc = (Math.PI * 2) / count;
    const chordW = 2 * midR * Math.sin(segArc * 0.5) * 0.96;
    const localMat = materials.basaltRing.clone();

    for (let i = 0; i < count; i++) {
      const ang = i * segArc;
      const slabGeo = new THREE.BoxGeometry(chordW, 1.65, radialDepth);
      const slab = new THREE.Mesh(slabGeo, localMat);
      slab.position.set(Math.sin(ang) * midR, -0.825, Math.cos(ang) * midR);
      slab.rotation.y = ang;
      slab.castShadow = true;
      slab.receiveShadow = true;
      root.add(slab);
      slabs.push({
        mesh: slab,
        wave,
        baseY: -0.825,
        dropped: false,
        warning: false,
        angle: ang,
      });
    }
  };

  addRingSlabs(12, 6.6, 9.1, 2);
  addRingSlabs(16, 9.1, 11.5, 1);

  // 4 Heroic Industrial Foundry Pylons framed along the far/side caldera arc (keeps foreground camera completely unobstructed)
  const pylonCorners = [Math.PI * 1.04, Math.PI * 1.32, Math.PI * 1.68, Math.PI * 1.96];
  for (const ang of pylonCorners) {
    const px = Math.cos(ang) * 21.5;
    const pz = Math.sin(ang) * 21.5;

    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 2.0, 12.5, 6), materials.iron);
    tower.position.set(px, 2.2, pz);
    root.add(tower);

    const brazierCap = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.24, 8, 6).rotateX(Math.PI / 2), materials.brass);
    brazierCap.position.set(px, 8.2, pz);
    root.add(brazierCap);

    // Molten glowing crucible core atop pylon
    const core = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.9, 0),
      new THREE.MeshBasicMaterial({ color: 0xff8a1f })
    );
    core.position.set(px, 9.0, pz);
    root.add(core);
  }

  // Jagged obsidian caldera cliff pillars ringing the distance
  const pillarCount = 14;
  for (let i = 0; i < pillarCount; i++) {
    const a = (i / pillarCount) * Math.PI * 2 + 0.14;
    const dist = 29 + (i % 3) * 6;
    const h = 14 + (i % 4) * 6;
    const cliff = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6 + (i % 2) * 1.2, 5.4, h, 7),
      materials.basalt
    );
    cliff.position.set(Math.cos(a) * dist, -2.5 + h * 0.45, Math.sin(a) * dist);
    cliff.rotation.y = a * 2;
    root.add(cliff);
  }

  return {
    root,
    lavaPlane,
    dangerRing,
    slabs,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      centerTrimMat.dispose();
      dangerMat.dispose();
    },
  };
}

export interface SumoRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  sashTail: THREE.Mesh;
  chargeArrow: THREE.Mesh;
  chargeMat: THREE.MeshBasicMaterial;
  teamMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createSumoRig(colorHex: string, materials: MagmaSumoMaterials): SumoRig {
  const root = new THREE.Group();
  const teamColor = new THREE.Color(colorHex);

  const teamMat = new THREE.MeshStandardMaterial({
    color: teamColor,
    roughness: 0.3,
    metalness: 0.32,
    emissive: teamColor,
    emissiveIntensity: 0.16,
  });

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x26232a,
    roughness: 0.38,
    metalness: 0.78,
  });

  // Ground contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), materials.contactShadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  // Team ring around stance
  const ringMat = new THREE.MeshBasicMaterial({
    color: teamColor,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const teamRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.18, 28).rotateX(-Math.PI / 2), ringMat);
  teamRing.position.y = 0.04;
  root.add(teamRing);

  // Forward directional Charge Arrow indicator
  const chargeMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(-0.42, 0.9);
  arrowShape.lineTo(0.42, 0.9);
  arrowShape.lineTo(0.42, 1.85);
  arrowShape.lineTo(0.76, 1.85);
  arrowShape.lineTo(0, 2.75);
  arrowShape.lineTo(-0.76, 1.85);
  arrowShape.lineTo(-0.42, 1.85);
  arrowShape.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape);
  arrowGeo.rotateX(Math.PI / 2);
  const chargeArrow = new THREE.Mesh(arrowGeo, chargeMat);
  chargeArrow.position.y = 0.06;
  root.add(chargeArrow);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Heavy armored legs & greaves
  const legGeo = new THREE.CylinderGeometry(0.32, 0.3, 0.72, 10);
  const leftLeg = new THREE.Mesh(legGeo, armorMat);
  leftLeg.position.set(-0.44, 0.36, 0);
  leftLeg.castShadow = true;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, armorMat);
  rightLeg.position.set(0.44, 0.36, 0);
  rightLeg.castShadow = true;
  bodyGroup.add(rightLeg);

  // Stout broad-chested LatheGeometry sumo torso
  const torsoPts = [
    new THREE.Vector2(0.01, 0.54),
    new THREE.Vector2(0.76, 0.62),
    new THREE.Vector2(0.96, 1.05),
    new THREE.Vector2(0.92, 1.56),
    new THREE.Vector2(0.68, 1.88),
    new THREE.Vector2(0.01, 1.92),
  ];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 16), armorMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // Champion mawashi belt in vivid player color
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.2, 10, 20).rotateX(Math.PI / 2), teamMat);
  belt.position.y = 0.88;
  bodyGroup.add(belt);

  // Brass chest emblem & rear sash tail
  const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), materials.brass);
  emblem.position.set(0, 1.38, 0.86);
  emblem.scale.set(1.2, 1.1, 0.45);
  bodyGroup.add(emblem);

  const sashTail = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.44, 0.16), teamMat);
  sashTail.position.set(0, 0.86, -0.98);
  bodyGroup.add(sashTail);

  // Massive curved shoulder pauldrons
  for (const sx of [-0.94, 0.94]) {
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.46, 12, 10), teamMat);
    pauldron.scale.set(1.05, 0.88, 1.15);
    pauldron.position.set(sx, 1.58, 0);
    pauldron.castShadow = true;
    bodyGroup.add(pauldron);
  }

  // Beefy gauntlet forearms
  const armGeo = new THREE.CylinderGeometry(0.26, 0.34, 0.82, 10);
  const leftArm = new THREE.Mesh(armGeo, materials.brass);
  leftArm.position.set(-1.02, 1.12, 0.35);
  leftArm.rotation.x = Math.PI * 0.35;
  leftArm.castShadow = true;
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, materials.brass);
  rightArm.position.set(1.02, 1.12, 0.35);
  rightArm.rotation.x = Math.PI * 0.35;
  rightArm.castShadow = true;
  bodyGroup.add(rightArm);

  // Horned foundry sumo helmet + glowing visor
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), teamMat);
  head.position.set(0, 2.16, 0.05);
  head.castShadow = true;
  bodyGroup.add(head);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.18, 0.22),
    new THREE.MeshBasicMaterial({ color: 0xffe48f })
  );
  visor.position.set(0, 2.16, 0.44);
  bodyGroup.add(visor);

  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.56, 8), materials.brass);
    horn.position.set(side * 0.44, 2.52, 0.16);
    horn.rotation.z = side * -0.58;
    horn.rotation.x = 0.25;
    horn.castShadow = true;
    bodyGroup.add(horn);
  }

  return {
    root,
    bodyGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    sashTail,
    chargeArrow,
    chargeMat,
    teamMat,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      teamMat.dispose();
      armorMat.dispose();
      ringMat.dispose();
      chargeMat.dispose();
    },
  };
}
