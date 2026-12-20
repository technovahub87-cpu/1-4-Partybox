import * as THREE from 'three';
import { RocketRelayTextures } from './textures';

export const TRACK_LENGTH = 116;
export const LANE_WIDTH = 3.0;
export const BATON_GATES = [28, 56, 84];

export interface BoostPad {
  x: number;
  lane: number;
  mesh: THREE.Mesh;
}

export interface StadiumArena {
  root: THREE.Group;
  boostPads: BoostPad[];
  gateMats: THREE.MeshBasicMaterial[];
  dispose: () => void;
}

export function createStadiumArena(textures: RocketRelayTextures): StadiumArena {
  const root = new THREE.Group();
  const boostPads: BoostPad[] = [];
  const gateMats: THREE.MeshBasicMaterial[] = [];

  // Track deck along +X from 0 to TRACK_LENGTH
  const trackMat = new THREE.MeshStandardMaterial({
    map: textures.trackAlbedo,
    roughness: 0.72,
    metalness: 0.14,
  });
  const track = new THREE.Mesh(new THREE.BoxGeometry(TRACK_LENGTH + 26, 1.0, LANE_WIDTH * 4 + 0.8), trackMat);
  track.position.set(TRACK_LENGTH * 0.5 + 4, -0.5, 0);
  track.receiveShadow = true;
  root.add(track);

  // Outer stadium apron floor extending cleanly into dusk fog
  const apronMat = new THREE.MeshStandardMaterial({ color: 0x0f1a33, roughness: 0.92, metalness: 0.1 });
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(240, 140).rotateX(-Math.PI / 2), apronMat);
  apron.position.set(TRACK_LENGTH * 0.5, -1.05, 0);
  root.add(apron);

  // Sleek beveled metallic curbs with continuous glowing LED track-edge rim strips
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x3b4d70, roughness: 0.35, metalness: 0.82 });
  const rimStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const farRimMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  for (const side of [-1, 1]) {
    const sz = side * (LANE_WIDTH * 2 + 0.65);
    // Low profile barrier so near-side runners and outer lanes are never occluded
    const curb = new THREE.Mesh(new THREE.BoxGeometry(TRACK_LENGTH + 28, side > 0 ? 0.34 : 0.72, 0.48), curbMat);
    curb.position.set(TRACK_LENGTH * 0.5 + 4, side > 0 ? 0.14 : 0.34, sz);
    curb.castShadow = side < 0;
    root.add(curb);

    const ledStrip = new THREE.Mesh(
      new THREE.BoxGeometry(TRACK_LENGTH + 28, 0.12, 0.16),
      side > 0 ? rimStripMat : farRimMat
    );
    ledStrip.position.set(TRACK_LENGTH * 0.5 + 4, side > 0 ? 0.32 : 0.74, sz - side * 0.22);
    root.add(ledStrip);

    // Subtle low track-edge distance bollard beacons
    for (let x = 0; x <= TRACK_LENGTH; x += 14) {
      const bollard = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 0.45), curbMat);
      bollard.position.set(x, 0.28, sz + side * 0.48);
      root.add(bollard);
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.14, 0.38),
        side > 0 ? rimStripMat : farRimMat
      );
      cap.position.set(x, 0.62, sz + side * 0.48);
      root.add(cap);
    }
  }

  // Far-side only calm tiered grandstand (keeps near camera clear and low-noise!)
  const crowdMat = new THREE.MeshStandardMaterial({
    map: textures.crowdAlbedo,
    color: 0x6b7fa3,
    roughness: 0.92,
    metalness: 0.08,
    emissive: new THREE.Color('#132240'),
    emissiveIntensity: 0.06,
  });
  const farStand = new THREE.Mesh(new THREE.BoxGeometry(TRACK_LENGTH + 32, 4.8, 5.0), crowdMat);
  farStand.position.set(TRACK_LENGTH * 0.5 + 4, 2.0, -16.8);
  farStand.rotation.x = 0.44;
  root.add(farStand);

  // Far-side floodlight towers casting clean stadium atmosphere without cluttering near lanes
  for (let x = 12; x <= TRACK_LENGTH; x += 26) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 15, 8), curbMat);
    pole.position.set(x, 7.2, -19.8);
    root.add(pole);
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 1.0, 0.5),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
    );
    lamp.position.set(x, 14.8, -19.5);
    root.add(lamp);
  }

  // Crisp glowing dashed lane dividers between the 4 lanes
  const dividerMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.72 });
  for (const lz of [-LANE_WIDTH, 0, LANE_WIDTH]) {
    for (let x = 2; x < TRACK_LENGTH; x += 6) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.14).rotateX(-Math.PI / 2), dividerMat);
      dash.position.set(x, 0.035, lz);
      root.add(dash);
    }
  }

  // 3 Glowing Baton-Pass Rhythm Timing Gates across the 4 lanes
  for (const gx of BATON_GATES) {
    const gMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    gateMats.push(gMat);

    const zoneFloor = new THREE.Mesh(new THREE.PlaneGeometry(7.2, LANE_WIDTH * 4).rotateX(-Math.PI / 2), gMat);
    zoneFloor.position.set(gx, 0.04, 0);
    root.add(zoneFloor);

    // Archway columns + overhead gantry beam
    for (const sz of [-(LANE_WIDTH * 2 + 1.0), LANE_WIDTH * 2 + 1.0]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.95, 7.6, 0.95), curbMat);
      col.position.set(gx, 3.8, sz);
      root.add(col);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, LANE_WIDTH * 4 + 2.9), gMat);
    beam.position.set(gx, 7.6, 0);
    root.add(beam);
  }

  // Slipstream chevron turbo pads along lanes
  const chevMat = new THREE.MeshBasicMaterial({
    map: textures.chevronAlbedo,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  for (let lane = 0; lane < 4; lane++) {
    const lz = (lane - 1.5) * LANE_WIDTH;
    for (const px of [16, 44, 72, 98]) {
      const off = ((lane * 3) % 5) - 2;
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.9).rotateX(-Math.PI / 2), chevMat);
      pad.position.set(px + off, 0.05, lz);
      root.add(pad);
      boostPads.push({ x: px + off, lane, mesh: pad });
    }
  }

  // Holographic Checkered Finish Arch at x = TRACK_LENGTH
  const finishMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const finishStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, LANE_WIDTH * 4 + 0.4).rotateX(-Math.PI / 2),
    finishMat
  );
  finishStrip.position.set(TRACK_LENGTH, 0.06, 0);
  root.add(finishStrip);
  for (const sz of [-(LANE_WIDTH * 2 + 1.0), LANE_WIDTH * 2 + 1.0]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(1.2, 9.2, 1.2), finishMat);
    col.position.set(TRACK_LENGTH, 4.6, sz);
    root.add(col);
  }
  const fBeam = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, LANE_WIDTH * 4 + 3.2), finishMat);
  fBeam.position.set(TRACK_LENGTH, 9.2, 0);
  root.add(fBeam);

  return {
    root,
    boostPads,
    gateMats,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      trackMat.dispose();
      apronMat.dispose();
      curbMat.dispose();
      crowdMat.dispose();
      rimStripMat.dispose();
      farRimMat.dispose();
      dividerMat.dispose();
      chevMat.dispose();
      finishMat.dispose();
      for (const m of gateMats) m.dispose();
    },
  };
}

export interface SprinterRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  flameL: THREE.Sprite;
  flameR: THREE.Sprite;
  baton: THREE.Mesh;
  teamMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createSprinterRig(colorHex: string, textures: RocketRelayTextures): SprinterRig {
  const root = new THREE.Group();
  const teamColor = new THREE.Color(colorHex);
  const teamMat = new THREE.MeshStandardMaterial({
    color: teamColor,
    roughness: 0.25,
    metalness: 0.38,
    emissive: teamColor,
    emissiveIntensity: 0.3,
  });
  const alloyMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.85 });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.7).rotateX(-Math.PI / 2), shadowMat);
  shadow.position.y = 0.03;
  root.add(shadow);

  const body = new THREE.Group();
  // Face along +X track direction
  body.rotation.y = Math.PI * 0.5;
  root.add(body);

  const legGeo = new THREE.CylinderGeometry(0.15, 0.13, 0.78, 8);
  const leftLeg = new THREE.Mesh(legGeo, alloyMat);
  leftLeg.position.set(-0.22, 0.39, 0);
  leftLeg.castShadow = true;
  body.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, alloyMat);
  rightLeg.position.set(0.22, 0.39, 0);
  rightLeg.castShadow = true;
  body.add(rightLeg);

  const torso = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0.68),
        new THREE.Vector2(0.36, 0.74),
        new THREE.Vector2(0.46, 1.2),
        new THREE.Vector2(0.38, 1.54),
        new THREE.Vector2(0.01, 1.58),
      ],
      12
    ),
    teamMat
  );
  torso.castShadow = true;
  body.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 10), teamMat);
  helmet.scale.set(0.95, 0.95, 1.25);
  helmet.position.set(0, 1.84, 0.06);
  helmet.castShadow = true;
  body.add(helmet);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.18, 0.25),
    new THREE.MeshBasicMaterial({ color: 0xbae6fd })
  );
  visor.position.set(0, 1.84, 0.38);
  body.add(visor);

  // Twin sculpted rocket jetpack thrusters
  const jetGeo = new THREE.CylinderGeometry(0.16, 0.22, 0.85, 10);
  const flameMatL = new THREE.SpriteMaterial({
    map: textures.spark,
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameMatR = flameMatL.clone();
  for (const sx of [-0.26, 0.26]) {
    const pod = new THREE.Mesh(jetGeo, alloyMat);
    pod.position.set(sx, 1.22, -0.44);
    pod.rotation.x = 0.25;
    body.add(pod);
  }
  const flameL = new THREE.Sprite(flameMatL);
  flameL.position.set(-0.26, 0.72, -0.68);
  flameL.scale.setScalar(0.9);
  body.add(flameL);

  const flameR = new THREE.Sprite(flameMatR);
  flameR.position.set(0.26, 0.72, -0.68);
  flameR.scale.setScalar(0.9);
  body.add(flameR);

  // Glowing golden Relay Baton held forward
  const baton = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.75, 8).rotateX(Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: 0xfde047 })
  );
  baton.position.set(0.56, 1.15, 0.45);
  body.add(baton);

  return {
    root,
    body,
    leftLeg,
    rightLeg,
    flameL,
    flameR,
    baton,
    teamMat,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      teamMat.dispose();
      alloyMat.dispose();
      shadowMat.dispose();
      flameMatL.dispose();
      flameMatR.dispose();
    },
  };
}
