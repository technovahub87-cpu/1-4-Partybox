import * as THREE from 'three';
import { CannonTextureSet } from './textures';

export type PowerUpKind = 'triple' | 'giant' | 'rapid' | 'repair';

export const POWERUP_META: Record<PowerUpKind, { color: number; label: string }> = {
  triple: { color: 0xf59e0b, label: 'TRIPLE' },
  giant: { color: 0xf97316, label: 'MEGA' },
  rapid: { color: 0x06b6d4, label: 'RAPID' },
  repair: { color: 0x22c55e, label: 'REPAIR' },
};

export interface SharedCannonMaterials {
  stone: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  ground: THREE.MeshStandardMaterial;
  cliff: THREE.MeshStandardMaterial;
  crate: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createSharedMaterials(
  textures: CannonTextureSet,
  isSoftwareGl: boolean
): SharedCannonMaterials {
  const stone = new THREE.MeshStandardMaterial({
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.08,
    roughnessMap: textures.stoneRoughness,
    roughness: 0.88,
    metalness: 0.04,
  });

  const stoneDark = new THREE.MeshStandardMaterial({
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.1,
    color: new THREE.Color('#9a9288'),
    roughness: 0.92,
    metalness: 0.06,
  });

  const wood = new THREE.MeshStandardMaterial({
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.045,
    roughness: 0.78,
    metalness: 0.05,
  });

  const iron = new THREE.MeshStandardMaterial({
    map: textures.metalAlbedo,
    bumpMap: textures.metalBump,
    bumpScale: 0.03,
    roughness: 0.36,
    metalness: 0.86,
  });

  const brass = new THREE.MeshStandardMaterial({
    map: textures.brassAlbedo,
    roughness: 0.28,
    metalness: 0.92,
  });

  const ground = new THREE.MeshStandardMaterial({
    map: textures.groundAlbedo,
    bumpMap: textures.groundBump,
    bumpScale: 0.07,
    roughness: 0.9,
    metalness: 0.02,
  });

  const cliff = new THREE.MeshStandardMaterial({
    map: textures.cliffAlbedo,
    bumpMap: textures.cliffBump,
    bumpScale: 0.12,
    roughness: 0.95,
    metalness: 0.03,
  });

  const crate = new THREE.MeshStandardMaterial({
    map: textures.crateAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.03,
    roughness: 0.74,
    metalness: 0.12,
  });

  const water = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#0f5e7a'),
    bumpMap: textures.waterBump,
    bumpScale: isSoftwareGl ? 0.04 : 0.12,
    roughness: 0.16,
    metalness: 0.28,
    envMapIntensity: 1.25,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const all: THREE.Material[] = [
    stone,
    stoneDark,
    wood,
    iron,
    brass,
    ground,
    cliff,
    crate,
    water,
    contactShadow,
  ];

  return {
    stone,
    stoneDark,
    wood,
    iron,
    brass,
    ground,
    cliff,
    crate,
    water,
    contactShadow,
    dispose: () => {
      for (const m of all) m.dispose();
    },
  };
}

export interface CannonRig {
  root: THREE.Group;
  turretGroup: THREE.Group;
  barrelGroup: THREE.Group;
  barrelPivot: THREE.Group;
  muzzleTip: THREE.Object3D;
  flagMesh: THREE.Mesh;
  flagBasePositions: Float32Array;
  chargeRing: THREE.Mesh;
  teamRing: THREE.Mesh;
  shieldDome: THREE.Mesh;
  baseMat: THREE.MeshStandardMaterial;
  teamMat: THREE.MeshStandardMaterial;
  chargeMat: THREE.MeshBasicMaterial;
  dispose: () => void;
}

function createSpokedWheel(
  radius: number,
  width: number,
  materials: SharedCannonMaterials
): THREE.Group {
  const wheel = new THREE.Group();

  // Outer forged iron tire
  const tireGeo = new THREE.TorusGeometry(radius, width * 0.24, 10, 22);
  tireGeo.rotateY(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, materials.iron);
  tire.castShadow = true;
  tire.receiveShadow = true;
  wheel.add(tire);

  // Inner wooden felloe ring
  const felloeGeo = new THREE.TorusGeometry(radius * 0.88, width * 0.22, 8, 20);
  felloeGeo.rotateY(Math.PI / 2);
  const felloe = new THREE.Mesh(felloeGeo, materials.wood);
  felloe.castShadow = true;
  wheel.add(felloe);

  // 8 tapered oak spokes
  const spokeGeo = new THREE.CylinderGeometry(width * 0.09, width * 0.12, radius * 1.62, 6);
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(spokeGeo, materials.wood);
    spoke.rotation.x = (i * Math.PI) / 4;
    spoke.castShadow = true;
    wheel.add(spoke);
  }

  // Brass axle hub & end cap
  const hubGeo = new THREE.CylinderGeometry(radius * 0.28, radius * 0.34, width * 1.35, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, materials.brass);
  hub.castShadow = true;
  wheel.add(hub);

  const pinGeo = new THREE.BoxGeometry(width * 1.65, radius * 0.16, radius * 0.14);
  const pin = new THREE.Mesh(pinGeo, materials.iron);
  wheel.add(pin);

  return wheel;
}

export function createCannonRig(
  colorHex: string,
  materials: SharedCannonMaterials
): CannonRig {
  const root = new THREE.Group();
  const teamColor = new THREE.Color(colorHex);

  const teamMat = new THREE.MeshStandardMaterial({
    color: teamColor,
    roughness: 0.34,
    metalness: 0.35,
    emissive: teamColor,
    emissiveIntensity: 0.12,
  });

  const baseMat = new THREE.MeshStandardMaterial({
    color: teamColor.clone().multiplyScalar(0.75),
    roughness: 0.45,
    metalness: 0.55,
  });

  const chargeMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const flagMat = new THREE.MeshStandardMaterial({
    color: teamColor,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
    emissive: teamColor,
    emissiveIntensity: 0.1,
  });

  // Ground contact shadow
  const shadowQuad = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), materials.contactShadow);
  shadowQuad.rotation.x = -Math.PI / 2;
  shadowQuad.position.y = 0.025;
  root.add(shadowQuad);

  // Octagonal beveled turntable plinth (sits firmly on y=0)
  const plinthGeo = new THREE.CylinderGeometry(1.48, 1.72, 0.24, 8);
  const plinth = new THREE.Mesh(plinthGeo, materials.stoneDark);
  plinth.position.y = 0.12;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  root.add(plinth);

  const trimRingGeo = new THREE.TorusGeometry(1.5, 0.065, 8, 24);
  trimRingGeo.rotateX(Math.PI / 2);
  const trimRing = new THREE.Mesh(trimRingGeo, materials.brass);
  trimRing.position.y = 0.23;
  root.add(trimRing);

  // Team emblem glow ring seated around plinth
  const teamRingGeo = new THREE.RingGeometry(1.66, 1.9, 32);
  teamRingGeo.rotateX(-Math.PI / 2);
  const teamRingMat = new THREE.MeshBasicMaterial({
    color: teamColor,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const teamRing = new THREE.Mesh(teamRingGeo, teamRingMat);
  teamRing.position.y = 0.04;
  root.add(teamRing);

  // Charge power halo ring around cannon base
  const chargeRingGeo = new THREE.RingGeometry(1.98, 2.28, 32);
  chargeRingGeo.rotateX(-Math.PI / 2);
  const chargeRing = new THREE.Mesh(chargeRingGeo, chargeMat);
  chargeRing.position.y = 0.05;
  root.add(chargeRing);

  // Rotating turret carriage (+Z is forward firing direction)
  const turretGroup = new THREE.Group();
  turretGroup.position.y = 0.24;
  root.add(turretGroup);

  // 4 Spoked Naval Wheels (front pair bigger, rear pair tighter)
  const frontWheelRadius = 0.5;
  const rearWheelRadius = 0.4;
  const wheelW = 0.2;

  const fl = createSpokedWheel(frontWheelRadius, wheelW, materials);
  fl.position.set(0.76, frontWheelRadius, 0.52);
  turretGroup.add(fl);

  const fr = createSpokedWheel(frontWheelRadius, wheelW, materials);
  fr.position.set(-0.76, frontWheelRadius, 0.52);
  turretGroup.add(fr);

  const rl = createSpokedWheel(rearWheelRadius, wheelW, materials);
  rl.position.set(0.76, rearWheelRadius, -0.66);
  turretGroup.add(rl);

  const rr = createSpokedWheel(rearWheelRadius, wheelW, materials);
  rr.position.set(-0.76, rearWheelRadius, -0.66);
  turretGroup.add(rr);

  // Beveled front & rear axletrees
  const frontAxle = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.22, 0.26), materials.wood);
  frontAxle.position.set(0, frontWheelRadius, 0.52);
  frontAxle.castShadow = true;
  turretGroup.add(frontAxle);

  const rearAxle = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.2, 0.24), materials.wood);
  rearAxle.position.set(0, rearWheelRadius, -0.66);
  rearAxle.castShadow = true;
  turretGroup.add(rearAxle);

  // Lower deck bed joining axles
  const deckBed = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.14, 1.56), materials.wood);
  deckBed.position.set(0, 0.46, -0.06);
  deckBed.castShadow = true;
  deckBed.receiveShadow = true;
  turretGroup.add(deckBed);

  // Extruded stepped naval carriage cheek plates (beveled!)
  const cheekShape = new THREE.Shape();
  cheekShape.moveTo(-0.92, 0);
  cheekShape.lineTo(0.86, 0);
  cheekShape.lineTo(0.86, 0.86);
  cheekShape.lineTo(0.32, 0.86);
  cheekShape.lineTo(0.22, 0.72); // trunnion saddle dip
  cheekShape.lineTo(0.02, 0.72);
  cheekShape.lineTo(-0.08, 0.8);
  cheekShape.lineTo(-0.28, 0.8);
  cheekShape.lineTo(-0.34, 0.58); // step 1
  cheekShape.lineTo(-0.62, 0.58);
  cheekShape.lineTo(-0.68, 0.36); // step 2
  cheekShape.lineTo(-0.92, 0.36);
  cheekShape.closePath();

  const cheekGeo = new THREE.ExtrudeGeometry(cheekShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  // Rotate so shape X runs along +Z forward and depth runs along X
  cheekGeo.rotateY(-Math.PI / 2);

  const leftCheek = new THREE.Mesh(cheekGeo, materials.wood);
  leftCheek.position.set(0.62, 0.44, 0);
  leftCheek.castShadow = true;
  leftCheek.receiveShadow = true;
  turretGroup.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, materials.wood);
  rightCheek.position.set(-0.44, 0.44, 0);
  rightCheek.castShadow = true;
  rightCheek.receiveShadow = true;
  turretGroup.add(rightCheek);

  // Team-colored enameled armor side-plates riveted onto cheeks
  const plateGeo = new THREE.BoxGeometry(0.055, 0.36, 0.92);
  const leftPlate = new THREE.Mesh(plateGeo, baseMat);
  leftPlate.position.set(0.66, 0.88, 0.12);
  turretGroup.add(leftPlate);

  const rightPlate = new THREE.Mesh(plateGeo, baseMat);
  rightPlate.position.set(-0.66, 0.88, 0.12);
  turretGroup.add(rightPlate);

  // Brass iron-strap rivets on side plates
  const rivetGeo = new THREE.SphereGeometry(0.042, 6, 6);
  for (const side of [-0.69, 0.69]) {
    for (const rz of [-0.26, 0.12, 0.5]) {
      const rivet = new THREE.Mesh(rivetGeo, materials.brass);
      rivet.position.set(side, 0.88, rz);
      turretGroup.add(rivet);
    }
  }

  // Front transom bolster & rear rope ring
  const frontTransom = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.36, 0.24), materials.wood);
  frontTransom.position.set(0, 0.7, 0.64);
  frontTransom.castShadow = true;
  turretGroup.add(frontTransom);

  const brassWheelGeo = new THREE.TorusGeometry(0.22, 0.032, 6, 14);
  brassWheelGeo.rotateY(Math.PI / 2);
  const elevWheel = new THREE.Mesh(brassWheelGeo, materials.brass);
  elevWheel.position.set(-0.74, 0.76, -0.34);
  turretGroup.add(elevWheel);

  // Barrel pivot (pitch & recoil assembly)
  const barrelPivot = new THREE.Group();
  barrelPivot.position.set(0, 1.24, 0.14);
  turretGroup.add(barrelPivot);

  const barrelGroup = new THREE.Group();
  barrelPivot.add(barrelGroup);

  // LatheGeometry multi-ring tapered cannon barrel (pointing along +Z)
  const lathePoints: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -1.06), // cascabel knob end
    new THREE.Vector2(0.14, -1.02),
    new THREE.Vector2(0.17, -0.92),
    new THREE.Vector2(0.09, -0.82), // cascabel neck
    new THREE.Vector2(0.38, -0.78), // breech face
    new THREE.Vector2(0.46, -0.68), // base ring
    new THREE.Vector2(0.42, -0.56),
    new THREE.Vector2(0.45, -0.46), // first reinforce astragal
    new THREE.Vector2(0.4, -0.38),
    new THREE.Vector2(0.37, 0.16),
    new THREE.Vector2(0.41, 0.24), // second reinforce ring
    new THREE.Vector2(0.35, 0.32),
    new THREE.Vector2(0.31, 1.24), // chase taper
    new THREE.Vector2(0.36, 1.32), // neck astragal
    new THREE.Vector2(0.31, 1.4),
    new THREE.Vector2(0.42, 1.56), // flared muzzle tulip swell
    new THREE.Vector2(0.43, 1.66), // muzzle crown rim
    new THREE.Vector2(0.31, 1.68),
    new THREE.Vector2(0.24, 1.62), // bore lip
    new THREE.Vector2(0.23, 1.05), // dark bore interior
    new THREE.Vector2(0.01, 1.02),
  ];

  const barrelGeo = new THREE.LatheGeometry(lathePoints, 20);
  barrelGeo.rotateX(Math.PI / 2); // Lathe Y axis -> +Z forward
  const barrelMesh = new THREE.Mesh(barrelGeo, materials.iron);
  barrelMesh.castShadow = true;
  barrelMesh.receiveShadow = true;
  barrelGroup.add(barrelMesh);

  // Dark matte bore plug so interior never catches light oddly
  const borePlug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.22, 0.08, 12).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x090a0d })
  );
  borePlug.position.z = 1.46;
  barrelGroup.add(borePlug);

  // Brass reinforce rings & muzzle crown collar
  const breechBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.43, 0.042, 8, 22),
    materials.brass
  );
  breechBand.position.z = -0.46;
  barrelGroup.add(breechBand);

  const midBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.38, 0.036, 8, 22),
    materials.brass
  );
  midBand.position.z = 0.24;
  barrelGroup.add(midBand);

  const muzzleBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.41, 0.038, 8, 22),
    materials.brass
  );
  muzzleBand.position.z = 1.56;
  barrelGroup.add(muzzleBand);

  // Team-colored enameled barrel crest collar
  const crestBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.41, 0.43, 0.26, 20, 1, true).rotateX(Math.PI / 2),
    teamMat
  );
  crestBand.position.z = -0.22;
  barrelGroup.add(crestBand);

  // Iron trunnion crossbar locking barrel into cheeks
  const trunnion = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 1.38, 10).rotateZ(Math.PI / 2),
    materials.iron
  );
  trunnion.position.set(0, -0.02, 0);
  trunnion.castShadow = true;
  barrelGroup.add(trunnion);

  // Rear sight blade (brass)
  const sight = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.08), materials.brass);
  sight.position.set(0, 0.48, -0.58);
  barrelGroup.add(sight);

  // Muzzle anchor for cannonball spawn & FX
  const muzzleTip = new THREE.Object3D();
  muzzleTip.position.set(0, 0, 1.72);
  barrelGroup.add(muzzleTip);

  // Rear brass pennant pole & waving player flag
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.25, 8), materials.brass);
  pole.position.set(-0.62, 1.48, -0.78);
  pole.castShadow = true;
  turretGroup.add(pole);

  const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), materials.brass);
  finial.position.set(-0.62, 2.66, -0.78);
  turretGroup.add(finial);

  const flagGeo = new THREE.PlaneGeometry(0.95, 0.56, 6, 2);
  flagGeo.translate(0.48, 0, 0);
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.set(-0.62, 2.3, -0.78);
  flagMesh.rotation.y = Math.PI * 0.5;
  turretGroup.add(flagMesh);

  const flagBasePositions = new Float32Array(
    (flagGeo.attributes.position as THREE.BufferAttribute).array
  );

  // Translucent shield / spawn protection dome (hidden unless active)
  const shieldMat = new THREE.MeshBasicMaterial({
    color: teamColor,
    transparent: true,
    opacity: 0.22,
    wireframe: false,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shieldDome = new THREE.Mesh(new THREE.SphereGeometry(2.15, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), shieldMat);
  shieldDome.visible = false;
  root.add(shieldDome);

  return {
    root,
    turretGroup,
    barrelGroup,
    barrelPivot,
    muzzleTip,
    flagMesh,
    flagBasePositions,
    chargeRing,
    teamRing,
    shieldDome,
    baseMat,
    teamMat,
    chargeMat,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
      teamMat.dispose();
      baseMat.dispose();
      chargeMat.dispose();
      flagMat.dispose();
      teamRingMat.dispose();
      shieldMat.dispose();
    },
  };
}

export interface FortressBastion {
  root: THREE.Group;
  position: THREE.Vector3;
  radius: number;
  maxHp: number;
  hp: number;
  destroyed: boolean;
  setDamageVisual: (ratio: number) => void;
  reset: () => void;
  dispose: () => void;
}

export function createFortressBastion(
  materials: SharedCannonMaterials,
  pos: THREE.Vector3,
  rotY: number,
  maxHp = 2
): FortressBastion {
  const root = new THREE.Group();
  root.position.copy(pos);
  root.rotation.y = rotY;

  const localMat = materials.stone.clone();

  // Contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 2.4), materials.contactShadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.024;
  root.add(shadow);

  // Stepped stone plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.3, 1.38), materials.stoneDark);
  plinth.position.y = 0.15;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  root.add(plinth);

  // Core ashlar bastion body
  const body = new THREE.Mesh(new THREE.BoxGeometry(2.55, 1.08, 1.08), localMat);
  body.position.y = 0.84;
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  // Timber & iron brace bands
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.14, 1.18), materials.wood);
  lintel.position.y = 1.4;
  lintel.castShadow = true;
  root.add(lintel);

  for (const bx of [-1.22, 1.22]) {
    const cornerIron = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.16, 1.16), materials.iron);
    cornerIron.position.set(bx, 0.84, 0);
    cornerIron.castShadow = true;
    root.add(cornerIron);
  }

  // 3 Crenellated merlons with sloped capstones
  const merlons: THREE.Group[] = [];
  for (const mx of [-0.9, 0, 0.9]) {
    const mg = new THREE.Group();
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.46, 0.94), localMat);
    block.position.y = 1.68;
    block.castShadow = true;
    block.receiveShadow = true;
    mg.add(block);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 1.04), materials.stoneDark);
    cap.position.y = 1.94;
    cap.castShadow = true;
    mg.add(cap);

    mg.position.x = mx;
    root.add(mg);
    merlons.push(mg);
  }

  const bastion: FortressBastion = {
    root,
    position: pos.clone(),
    radius: 1.45,
    maxHp,
    hp: maxHp,
    destroyed: false,
    setDamageVisual: (ratio: number) => {
      if (ratio <= 0) {
        bastion.destroyed = true;
        body.visible = false;
        lintel.visible = false;
        for (const m of merlons) m.visible = false;
        plinth.scale.y = 0.65;
        plinth.position.y = 0.08;
        localMat.color.setHex(0x6e665c);
      } else if (ratio < 0.75) {
        body.visible = true;
        lintel.visible = true;
        merlons[1].visible = false;
        merlons[0].rotation.z = 0.12;
        merlons[2].rotation.z = -0.1;
        localMat.color.setHex(0x9d9082);
        body.rotation.x = 0.05;
      } else {
        body.visible = true;
        lintel.visible = true;
        for (const m of merlons) {
          m.visible = true;
          m.rotation.z = 0;
        }
        plinth.scale.y = 1;
        plinth.position.y = 0.15;
        body.rotation.x = 0;
        localMat.color.setHex(0xffffff);
      }
    },
    reset: () => {
      bastion.hp = maxHp;
      bastion.destroyed = false;
      bastion.setDamageVisual(1);
    },
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      localMat.dispose();
    },
  };

  return bastion;
}

export interface IslandArena {
  root: THREE.Group;
  waterMesh: THREE.Mesh;
  brazierFlames: THREE.Mesh[];
  dispose: () => void;
}

export function createIslandArena(
  materials: SharedCannonMaterials,
  isSoftwareGl: boolean,
  sparkTexture: THREE.CanvasTexture
): IslandArena {
  const root = new THREE.Group();

  // Playable octagonal stone citadel deck (radius 13.6, top at y = 0)
  const deckGeo = new THREE.CylinderGeometry(13.6, 14.3, 1.4, 32);
  const deck = new THREE.Mesh(deckGeo, materials.ground);
  deck.position.y = -0.7;
  deck.receiveShadow = true;
  root.add(deck);

  // Subtle decorative brass compass rose rings in the center (offset Y >= 0.02 + polygonOffset)
  const centerRingOuterMat = new THREE.MeshStandardMaterial({
    color: 0xc99c43,
    roughness: 0.35,
    metalness: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const compassOuter = new THREE.Mesh(
    new THREE.RingGeometry(4.15, 4.45, 40).rotateX(-Math.PI / 2),
    centerRingOuterMat
  );
  compassOuter.position.y = 0.025;
  compassOuter.receiveShadow = true;
  root.add(compassOuter);

  const compassInner = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.32, 24).rotateX(-Math.PI / 2),
    centerRingOuterMat
  );
  compassInner.position.y = 0.025;
  root.add(compassInner);

  const compassStarGeo = new THREE.RingGeometry(2.15, 2.5, 4).rotateX(-Math.PI / 2);
  const compassStar = new THREE.Mesh(compassStarGeo, materials.stoneDark);
  compassStar.position.y = 0.022;
  root.add(compassStar);

  // Crosshair avenue lines toward the 4 quadrants
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 8.2), centerRingOuterMat);
    spoke.rotation.y = (i * Math.PI) / 4 + Math.PI / 4;
    spoke.position.y = 0.015;
    root.add(spoke);
  }

  // Deep rocky island cliff skirt plunging below ocean surface (y = -3.0)
  const cliffBase = new THREE.Mesh(
    new THREE.CylinderGeometry(14.3, 18.8, 4.2, 24),
    materials.cliff
  );
  cliffBase.position.y = -3.2;
  cliffBase.receiveShadow = true;
  root.add(cliffBase);

  // Perimeter stone parapet rim with crenellations
  const rimSegs = 24;
  const rimRadius = 13.75;
  for (let i = 0; i < rimSegs; i++) {
    const angle = (i / rimSegs) * Math.PI * 2;
    const isMajorCorner = i % 6 === 3;
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(2.75, isMajorCorner ? 1.15 : 0.72, 0.88),
      materials.stone
    );
    block.position.set(
      Math.cos(angle) * rimRadius,
      isMajorCorner ? 0.48 : 0.28,
      Math.sin(angle) * rimRadius
    );
    block.rotation.y = -angle + Math.PI / 2;
    block.castShadow = true;
    block.receiveShadow = true;
    root.add(block);

    // Every second block gets a crisp stone capstone merlon
    if (i % 2 === 0) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.96), materials.stoneDark);
      cap.position.set(
        Math.cos(angle) * rimRadius,
        isMajorCorner ? 1.24 : 0.82,
        Math.sin(angle) * rimRadius
      );
      cap.rotation.y = -angle + Math.PI / 2;
      cap.castShadow = true;
      root.add(cap);
    }
  }

  // 4 Heroic Corner Fortress Beacon Braziers
  const brazierFlames: THREE.Mesh[] = [];
  const flameMat = new THREE.MeshBasicMaterial({
    map: sparkTexture,
    color: 0xffb347,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const cornerAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
  for (const ang of cornerAngles) {
    const px = Math.cos(ang) * 14.35;
    const pz = Math.sin(ang) * 14.35;

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.25, 2.2, 8), materials.stoneDark);
    pillar.position.set(px, 0.9, pz);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    root.add(pillar);

    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.62, 0.62, 8), materials.iron);
    bowl.position.set(px, 2.25, pz);
    bowl.castShadow = true;
    root.add(bowl);

    const ember = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.55, 0),
      new THREE.MeshBasicMaterial({ color: 0xff6b1a })
    );
    ember.position.set(px, 2.58, pz);
    root.add(ember);

    const flame = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.1), flameMat);
    flame.position.set(px, 3.25, pz);
    root.add(flame);
    brazierFlames.push(flame);
  }

  // InstancedMesh shoreline boulders & sea rocks (±15% scale & tint jitter)
  const rockCount = isSoftwareGl ? 24 : 38;
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    map: materials.cliff.map,
    roughness: 0.92,
    metalness: 0.04,
  });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const dummy = new THREE.Object3D();
  const rockColor = new THREE.Color();
  for (let i = 0; i < rockCount; i++) {
    const ang = (i / rockCount) * Math.PI * 2 + Math.sin(i * 4.3) * 0.14;
    const dist = 16.4 + (i % 3) * 1.45 + Math.cos(i * 7.1) * 0.8;
    const sx = 1.0 + (i % 5) * 0.28;
    const sy = 0.72 + (i % 4) * 0.34;
    const sz = 0.95 + (i % 3) * 0.36;
    dummy.position.set(Math.cos(ang) * dist, -2.55 + sy * 0.35, Math.sin(ang) * dist);
    dummy.rotation.set(i * 0.3, ang * 1.7, i * 0.15);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);

    const tint = 0.72 + ((i * 17) % 10) * 0.04;
    rockColor.setRGB(tint, tint * 0.96, tint * 0.92);
    rocks.setColorAt(i, rockColor);
  }
  rocks.instanceMatrix.needsUpdate = true;
  if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  rocks.receiveShadow = true;
  root.add(rocks);

  // Distant coastal sea stacks rising from ocean mist for heroic horizon depth
  const stackPositions = [
    { x: -34, z: -26, r: 6.5, h: 16 },
    { x: 36, z: -32, r: 5.2, h: 19 },
    { x: 42, z: 22, r: 7.4, h: 13 },
    { x: -40, z: 28, r: 5.8, h: 11 },
    { x: 2, z: -46, r: 8.6, h: 22 },
  ];
  for (const s of stackPositions) {
    const spire = new THREE.Mesh(
      new THREE.CylinderGeometry(s.r * 0.42, s.r, s.h, 9),
      materials.cliff
    );
    spire.position.set(s.x, -3.2 + s.h * 0.42, s.z);
    spire.rotation.y = s.x * 0.2;
    root.add(spire);

    // Crown grass cap
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(s.r * 0.46, s.r * 0.5, 0.9, 9),
      new THREE.MeshStandardMaterial({ color: 0x4b6a41, roughness: 0.95 })
    );
    cap.position.set(s.x, -3.2 + s.h * 0.9, s.z);
    root.add(cap);
  }

  // Expansive ocean plane stretching into the warm sunset horizon fog
  const waterGeo = new THREE.PlaneGeometry(240, 240, 1, 1);
  waterGeo.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(waterGeo, materials.water);
  waterMesh.position.y = -2.9;
  waterMesh.receiveShadow = true;
  root.add(waterMesh);

  return {
    root,
    waterMesh,
    brazierFlames,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
        }
      });
      centerRingOuterMat.dispose();
      flameMat.dispose();
      rockMat.dispose();
    },
  };
}

export interface SupplyCrateActor {
  root: THREE.Group;
  gem: THREE.Mesh;
  beaconRing: THREE.Mesh;
  kind: PowerUpKind;
  position: THREE.Vector3;
  alive: boolean;
  age: number;
  dispose: () => void;
}

export function createSupplyCrate(
  kind: PowerUpKind,
  pos: THREE.Vector3,
  materials: SharedCannonMaterials
): SupplyCrateActor {
  const root = new THREE.Group();
  root.position.copy(pos);

  const meta = POWERUP_META[kind];
  const glowMat = new THREE.MeshStandardMaterial({
    color: meta.color,
    emissive: meta.color,
    emissiveIntensity: 0.72,
    roughness: 0.2,
    metalness: 0.35,
  });

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3), materials.contactShadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.024;
  root.add(shadow);

  const beaconMat = new THREE.MeshBasicMaterial({
    color: meta.color,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.18, 24).rotateX(-Math.PI / 2),
    beaconMat
  );
  beaconRing.position.y = 0.04;
  root.add(beaconRing);

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.18, 1.18), materials.crate);
  box.position.y = 0.59;
  box.castShadow = true;
  box.receiveShadow = true;
  root.add(box);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.06, 6, 16).rotateX(Math.PI / 2), materials.brass);
  collar.position.y = 1.24;
  root.add(collar);

  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), glowMat);
  gem.position.y = 1.65;
  root.add(gem);

  return {
    root,
    gem,
    beaconRing,
    kind,
    position: pos.clone(),
    alive: true,
    age: 0,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      glowMat.dispose();
      beaconMat.dispose();
    },
  };
}
