import * as THREE from 'three';
import { TrainTextures } from './textures';

export interface CarDef {
  x: number;
  halfW: number;
  deckY: number;
}

export interface HopperRig {
  group: THREE.Group;
  body: THREE.Group;
  hat: THREE.Mesh;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  shield: THREE.Mesh;
  shadow: THREE.Mesh;
}

export interface TrainWorld {
  group: THREE.Group;
  cars: CarDef[];
  carGroups: THREE.Group[];
  wheels: THREE.Object3D[];
  mesas: THREE.Group[];
  railTies: THREE.Group;
  smokestackPos: THREE.Vector3;
}

export const TRAIN_CARS: CarDef[] = [
  { x: -12.6, halfW: 2.05, deckY: 1.55 },
  { x: -7.0, halfW: 2.05, deckY: 1.55 },
  { x: -1.4, halfW: 2.05, deckY: 1.55 },
  { x: 4.2, halfW: 2.05, deckY: 1.55 },
  { x: 9.8, halfW: 2.05, deckY: 1.55 },
];

export function createTrainWorld(tex: TrainTextures): TrainWorld {
  const group = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({
    map: tex.deckAlbedo,
    bumpMap: tex.deckBump,
    bumpScale: 0.1,
    roughness: 0.8,
  });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.72, roughness: 0.36 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#eab308', metalness: 0.84, roughness: 0.22 });
  const locoRedMat = new THREE.MeshStandardMaterial({ color: '#991b1b', roughness: 0.42, metalness: 0.25 });
  const canyonMat = new THREE.MeshStandardMaterial({ map: tex.canyonAlbedo, roughness: 0.94 });

  // Canyon floor & trestle rails
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 60), canyonMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -4.2;
  ground.receiveShadow = true;
  group.add(ground);

  // Two continuous steel rails
  for (const rz of [-1.25, 1.25]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(100, 0.22, 0.18), ironMat);
    rail.position.set(0, 0.08, rz);
    group.add(rail);
  }

  // Scrolling wooden trestle ties + support beams
  const railTies = new THREE.Group();
  const tieMat = new THREE.MeshStandardMaterial({ color: '#4a2c16', roughness: 0.92 });
  for (let i = -24; i <= 24; i++) {
    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 3.6), tieMat);
    tie.position.set(i * 1.4, -0.1, 0);
    railTies.add(tie);
    if (i % 4 === 0) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.48, 4.4, 3.2), tieMat);
      post.position.set(i * 1.4, -2.3, 0);
      railTies.add(post);
    }
  }
  group.add(railTies);

  // Red-rock sandstone mesas scrolling in background
  const mesas: THREE.Group[] = [];
  const mesaMat = new THREE.MeshStandardMaterial({ color: '#b4532a', roughness: 0.92 });
  const mesaCapMat = new THREE.MeshStandardMaterial({ color: '#d97745', roughness: 0.88 });
  for (let i = 0; i < 10; i++) {
    const mg = new THREE.Group();
    const w = 6 + (i % 3) * 3.5;
    const h = 5 + (i % 4) * 3.0;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.65, w * 0.95, h, 7), mesaMat);
    body.position.y = h / 2 - 4.2;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.68, w * 0.62, 0.8, 7), mesaCapMat);
    cap.position.y = h - 4.0;
    mg.add(body, cap);
    mg.position.set(-40 + i * 9.5, 0, -14 - (i % 3) * 6);
    mesas.push(mg);
    group.add(mg);
  }

  const wheels: THREE.Object3D[] = [];
  const carGroups: THREE.Group[] = [];

  // 5 Cargo Flatcars with distinct trim & bogie wheels
  for (let idx = 0; idx < TRAIN_CARS.length; idx++) {
    const def = TRAIN_CARS[idx];
    const cg = new THREE.Group();
    cg.position.set(def.x, 0, 0);

    // Flatbed timber deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(def.halfW * 2, 0.42, 3.35), deckMat);
    deck.position.y = def.deckY - 0.21;
    deck.castShadow = true;
    deck.receiveShadow = true;
    cg.add(deck);

    // Iron frame chassis
    const frame = new THREE.Mesh(new THREE.BoxGeometry(def.halfW * 2 - 0.12, 0.34, 2.95), ironMat);
    frame.position.y = def.deckY - 0.56;
    cg.add(frame);

    // Side rails & wooden stakes
    for (const sz of [-1.56, 1.56]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(def.halfW * 2, 0.14, 0.14), ironMat);
      rail.position.set(0, def.deckY + 0.12, sz);
      cg.add(rail);
      for (const sx of [-def.halfW + 0.25, 0, def.halfW - 0.25]) {
        const stake = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.55, 0.18), idx % 2 === 0 ? locoRedMat : brassMat);
        stake.position.set(sx, def.deckY + 0.16, sz);
        cg.add(stake);
      }
    }

    // Coupler bars linking to next car
    if (idx < TRAIN_CARS.length - 1) {
      const coupler = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.26), ironMat);
      coupler.position.set(def.halfW + 0.75, def.deckY - 0.56, 0);
      cg.add(coupler);
    }

    // Spinning flanged wheelsets
    for (const wx of [-1.25, 1.25]) {
      const axle = new THREE.Group();
      axle.position.set(wx, 0.48, 0);
      for (const wz of [-1.25, 1.25]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.22, 12), ironMat);
        w.rotation.x = Math.PI / 2;
        w.position.z = wz;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.1, 0.26), brassMat);
        spoke.position.z = wz;
        axle.add(w, spoke);
      }
      wheels.push(axle);
      cg.add(axle);
    }

    // Glowing corner lantern on front car end
    const lantern = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#f59e0b', emissiveIntensity: 1.0 })
    );
    lantern.position.set(def.halfW - 0.18, def.deckY + 0.52, -1.55);
    cg.add(lantern);

    carGroups.push(cg);
    group.add(cg);
  }

  // Hero Steam Locomotive at front (x = 15.2)
  const loco = new THREE.Group();
  loco.position.set(14.8, 0, 0);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.9, 3.1), locoRedMat);
  cab.position.set(-1.3, 2.35, 0);
  cab.castShadow = true;
  loco.add(cab);

  const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.26, 3.4), ironMat);
  cabRoof.position.set(-1.3, 3.85, 0);
  loco.add(cabRoof);

  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.12, 3.6, 16), ironMat);
  boiler.rotation.z = Math.PI / 2;
  boiler.position.set(1.3, 2.05, 0);
  boiler.castShadow = true;
  loco.add(boiler);

  // Brass boiler bands
  for (const bx of [0.2, 1.4, 2.5]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(1.14, 0.07, 8, 22), brassMat);
    band.rotation.y = Math.PI / 2;
    band.position.set(bx, 2.05, 0);
    loco.add(band);
  }

  // Smokestack
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.28, 1.5, 10), ironMat);
  stack.position.set(2.35, 3.55, 0);
  loco.add(stack);

  // Brass cowcatcher wedge
  const catcher = new THREE.Mesh(new THREE.ConeGeometry(1.4, 1.5, 4), brassMat);
  catcher.rotation.z = -Math.PI / 2;
  catcher.rotation.x = Math.PI / 4;
  catcher.position.set(3.55, 0.85, 0);
  loco.add(catcher);

  // Headlamp
  const lamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 10, 10),
    new THREE.MeshStandardMaterial({ color: '#fef9c3', emissive: '#fde047', emissiveIntensity: 1.5 })
  );
  lamp.position.set(3.15, 2.55, 0);
  loco.add(lamp);

  for (const wx of [-1.2, 0.8, 2.2]) {
    const axle = new THREE.Group();
    axle.position.set(wx, 0.65, 0);
    for (const wz of [-1.35, 1.35]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.24, 14), locoRedMat);
      w.rotation.x = Math.PI / 2;
      w.position.z = wz;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.12, 0.28), brassMat);
      spoke.position.z = wz;
      axle.add(w, spoke);
    }
    wheels.push(axle);
    loco.add(axle);
  }
  group.add(loco);

  return {
    group,
    cars: TRAIN_CARS,
    carGroups,
    wheels,
    mesas,
    railTies,
    smokestackPos: new THREE.Vector3(17.15, 4.35, 0),
  };
}

export function createGantryHazard(tex: TrainTextures): THREE.Group {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.4 });
  const barMat = new THREE.MeshStandardMaterial({ map: tex.hazardStripe, roughness: 0.45, metalness: 0.2 });

  // Vertical posts outside rails
  for (const pz of [-2.4, 2.4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 6.2, 0.32), ironMat);
    post.position.set(0, 2.8, pz);
    g.add(post);
  }
  // Low clearance striped crossbeam (players must duck underneath!)
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.82, 5.1), barMat);
  beam.position.set(0, 2.95, 0);
  beam.castShadow = true;
  g.add(beam);

  const siren = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.28, 0),
    new THREE.MeshStandardMaterial({ color: '#ff3b5c', emissive: '#ff1f44', emissiveIntensity: 1.4 })
  );
  siren.position.set(0, 3.65, 0);
  g.add(siren);
  return g;
}

export function createHopperRig(colorHex: string, tex: TrainTextures): HopperRig {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);

  const coatMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.42, metalness: 0.14 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#facc15', metalness: 0.78, roughness: 0.25 });

  // Coat torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.78, 0.48), coatMat);
  torso.position.y = 0.96;
  torso.castShadow = true;
  body.add(torso);

  // Bandana & belt buckle
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.52), darkMat);
  belt.position.y = 0.68;
  body.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.55), goldMat);
  buckle.position.y = 0.68;
  body.add(buckle);

  // Head
  const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35, 1), new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.55 }));
  head.position.y = 1.62;
  head.castShadow = true;
  body.add(head);

  // Western brimmed hat in team color
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.58, 0.26, 10), coatMat);
  hat.position.y = 1.92;
  hat.castShadow = true;
  body.add(hat);

  const makeLimb = (ox: number, oy: number, w: number, h: number, mat: THREE.Material) => {
    const p = new THREE.Group();
    p.position.set(ox, oy, 0);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
    m.position.y = -h * 0.45;
    m.castShadow = true;
    p.add(m);
    return p;
  };
  const leftArm = makeLimb(-0.44, 1.24, 0.2, 0.52, coatMat);
  const rightArm = makeLimb(0.44, 1.24, 0.2, 0.52, coatMat);
  const leftLeg = makeLimb(-0.2, 0.58, 0.22, 0.54, darkMat);
  const rightLeg = makeLimb(0.2, 0.58, 0.22, 0.54, darkMat);
  body.add(leftArm, rightArm, leftLeg, rightLeg);

  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(1.05, 12, 10),
    new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.25, wireframe: true })
  );
  shield.position.y = 1.05;
  shield.visible = false;
  group.add(shield);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.55, 1.55),
    new THREE.MeshBasicMaterial({ map: tex.contactShadow, transparent: true, depthWrite: false, opacity: 0.58 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;

  return { group, body, hat, leftArm, rightArm, leftLeg, rightLeg, shield, shadow };
}
