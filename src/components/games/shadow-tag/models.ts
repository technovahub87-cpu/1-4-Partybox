import * as THREE from 'three';
import { ShadowTagTextureSet } from './textures';

export interface ShadowTagMaterials {
  slate: THREE.MeshStandardMaterial;
  slateLight: THREE.MeshStandardMaterial;
  brick: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  lanternGlow: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createShadowTagMaterials(textures: ShadowTagTextureSet): ShadowTagMaterials {
  const slate = new THREE.MeshStandardMaterial({
    map: textures.slateAlbedo,
    bumpMap: textures.slateBump,
    bumpScale: 0.08,
    roughness: 0.72,
    metalness: 0.14,
  });

  const slateLight = new THREE.MeshStandardMaterial({
    map: textures.slateAlbedo,
    bumpMap: textures.slateBump,
    bumpScale: 0.06,
    color: new THREE.Color('#788ab0'),
    roughness: 0.65,
    metalness: 0.18,
  });

  const brick = new THREE.MeshStandardMaterial({
    map: textures.brickAlbedo,
    bumpMap: textures.brickBump,
    bumpScale: 0.09,
    roughness: 0.88,
    metalness: 0.05,
  });

  const wood = new THREE.MeshStandardMaterial({
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.05,
    roughness: 0.82,
    metalness: 0.04,
  });

  const iron = new THREE.MeshStandardMaterial({
    map: textures.ironAlbedo,
    roughness: 0.34,
    metalness: 0.88,
  });

  const brass = new THREE.MeshStandardMaterial({
    color: 0xe3b859,
    roughness: 0.28,
    metalness: 0.9,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const lanternGlow = new THREE.MeshBasicMaterial({
    color: 0xffd166,
  });

  const all: THREE.Material[] = [
    slate,
    slateLight,
    brick,
    wood,
    iron,
    brass,
    contactShadow,
    lanternGlow,
  ];
  return {
    slate,
    slateLight,
    brick,
    wood,
    iron,
    brass,
    contactShadow,
    lanternGlow,
    dispose: () => {
      for (const m of all) m.dispose();
    },
  };
}

export interface ShadowZone {
  x: number;
  z: number;
  radius: number;
  ring: THREE.Mesh;
}

export interface ChimneyObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface SearchlightRig {
  pivot: THREE.Group;
  groundSpot: THREE.Mesh;
  angle: number;
  speed: number;
  radius: number;
  spotRadius: number;
  x: number;
  z: number;
}

export interface RooftopArena {
  root: THREE.Group;
  shadowZones: ShadowZone[];
  obstacles: ChimneyObstacle[];
  searchlights: SearchlightRig[];
  chimneyTops: THREE.Vector3[];
  lanternLights: THREE.PointLight[];
  dispose: () => void;
}

export function createRooftopArena(
  textures: ShadowTagTextureSet,
  materials: ShadowTagMaterials,
  isSoftwareGl: boolean
): RooftopArena {
  const root = new THREE.Group();
  const shadowZones: ShadowZone[] = [];
  const obstacles: ChimneyObstacle[] = [];
  const searchlights: SearchlightRig[] = [];
  const chimneyTops: THREE.Vector3[] = [];
  const lanternLights: THREE.PointLight[] = [];

  // Main elevated city rooftop complex (play area ~[-12.5..12.5, -9.5..9.5])
  const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(27, 2.2, 21), materials.slate);
  mainDeck.position.y = -1.1;
  mainDeck.receiveShadow = true;
  root.add(mainDeck);

  // Subtle raised central courtyard skylight terrace
  const skylightFrame = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.28, 4.8), materials.wood);
  skylightFrame.position.y = 0.08;
  skylightFrame.receiveShadow = true;
  root.add(skylightFrame);

  const skylightGlassMat = new THREE.MeshStandardMaterial({
    color: 0x3b638f,
    emissive: 0x162d52,
    emissiveIntensity: 0.72,
    roughness: 0.14,
    metalness: 0.55,
  });
  const skylightGlass = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.16, 4.0), skylightGlassMat);
  skylightGlass.position.y = 0.18;
  root.add(skylightGlass);

  // Mullion bars across skylight
  for (const mx of [-1.5, 0, 1.5]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, 4.2), materials.iron);
    bar.position.set(mx, 0.2, 0);
    root.add(bar);
  }
  const midBar = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.22, 0.14), materials.iron);
  midBar.position.set(0, 0.2, 0);
  root.add(midBar);

  // Deep lower building walls descending into misty alleys
  const lowerFacade = new THREE.Mesh(new THREE.BoxGeometry(26.6, 18, 20.6), materials.brick);
  lowerFacade.position.y = -11.2;
  root.add(lowerFacade);

  // Stepped stone perimeter parapet walls so rooftops feel heroic & enclosed
  const parapetConfigs = [
    { x: 0, z: -10.35, w: 27.6, d: 0.85 },
    { x: 0, z: 10.35, w: 27.6, d: 0.85 },
    { x: -13.35, z: 0, w: 0.85, d: 21.2 },
    { x: 13.35, z: 0, w: 0.85, d: 21.2 },
  ];
  for (const pc of parapetConfigs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(pc.w, 1.05, pc.d), materials.brick);
    wall.position.set(pc.x, 0.42, pc.z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    root.add(wall);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(pc.w + 0.18, 0.2, pc.d + 0.22), materials.slateLight);
    cap.position.set(pc.x, 1.0, pc.z);
    cap.castShadow = true;
    root.add(cap);
  }

  // Timber roof walk ridges around edges for visual richness
  for (const sx of [-10.2, 10.2]) {
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 19.6), materials.wood);
    ridge.position.set(sx, 0.04, 0);
    ridge.receiveShadow = true;
    root.add(ridge);
  }

  // Detailed brick chimney stacks (cover obstacles + smoke emitters)
  const chimneySpots = [
    { x: -6.4, z: -4.2 },
    { x: 6.4, z: -4.2 },
    { x: -6.4, z: 4.2 },
    { x: 6.4, z: 4.2 },
  ];
  for (const cs of chimneySpots) {
    const cg = new THREE.Group();
    cg.position.set(cs.x, 0, cs.z);

    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), materials.contactShadow);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    cg.add(shadow);

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.4, 1.9), materials.slateLight);
    base.position.y = 0.2;
    base.castShadow = true;
    cg.add(base);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.25, 1.5), materials.brick);
    shaft.position.y = 1.48;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    cg.add(shaft);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.26, 1.82), materials.slateLight);
    crown.position.y = 2.66;
    crown.castShadow = true;
    cg.add(crown);

    for (const ox of [-0.36, 0.36]) {
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.28, 0.72, 10),
        new THREE.MeshStandardMaterial({ color: 0x8d4c3b, roughness: 0.9 })
      );
      pot.position.set(ox, 3.12, 0);
      pot.castShadow = true;
      cg.add(pot);
    }

    root.add(cg);
    obstacles.push({ x: cs.x, z: cs.z, radius: 1.15 });
    chimneyTops.push(new THREE.Vector3(cs.x, 3.55, cs.z));
  }

  // 4 Corner wrought-iron rooftop lanterns with warm glowing contrast vs cool moonlight
  const lanternCorners = [
    { x: -12.6, z: -9.6 },
    { x: 12.6, z: -9.6 },
    { x: -12.6, z: 9.6 },
    { x: 12.6, z: 9.6 },
  ];
  for (const lc of lanternCorners) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 3.6, 8), materials.iron);
    post.position.set(lc.x, 1.8, lc.z);
    post.castShadow = true;
    root.add(post);

    const cage = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), materials.iron);
    cage.position.set(lc.x, 3.6, lc.z);
    cage.scale.set(0.9, 1.25, 0.9);
    root.add(cage);

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), materials.lanternGlow);
    core.position.set(lc.x, 3.6, lc.z);
    root.add(core);

    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.spark,
        color: 0xffc663,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.position.set(lc.x, 3.6, lc.z);
    halo.scale.setScalar(2.9);
    root.add(halo);

    if (!isSoftwareGl) {
      const pl = new THREE.PointLight(0xffb44c, 16, 15, 1.6);
      pl.position.set(lc.x, 3.7, lc.z);
      root.add(pl);
      lanternLights.push(pl);
    }
  }

  // 4 Shadow Hide Zones (dark indigo stealth alcoves marked with crisp mystic rings)
  const zoneMat = new THREE.MeshBasicMaterial({
    color: 0x3b1f63,
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const zoneRingMat = new THREE.MeshBasicMaterial({
    color: 0xa78bfa,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const zoneCoords = [
    { x: -10.2, z: 0 },
    { x: 10.2, z: 0 },
    { x: 0, z: -7.4 },
    { x: 0, z: 7.4 },
  ];
  for (const zc of zoneCoords) {
    const r = 2.05;
    const pool = new THREE.Mesh(new THREE.CircleGeometry(r, 24).rotateX(-Math.PI / 2), zoneMat);
    pool.position.set(zc.x, 0.035, zc.z);
    root.add(pool);

    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.14, r + 0.08, 28).rotateX(-Math.PI / 2), zoneRingMat);
    ring.position.set(zc.x, 0.045, zc.z);
    root.add(ring);

    // Timber canopy arch framing the hide alcove
    const archL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.8, 0.16), materials.wood);
    archL.position.set(zc.x - 1.5, 0.9, zc.z - 1.1);
    root.add(archL);
    const archR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.8, 0.16), materials.wood);
    archR.position.set(zc.x + 1.5, 0.9, zc.z - 1.1);
    root.add(archR);
    const cloth = new THREE.Mesh(
      new THREE.BoxGeometry(3.25, 0.12, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x261d40, roughness: 0.95 })
    );
    cloth.position.set(zc.x, 1.82, zc.z - 0.72);
    cloth.rotation.x = 0.22;
    cloth.castShadow = true;
    root.add(cloth);

    shadowZones.push({ x: zc.x, z: zc.z, radius: r, ring });
  }

  // 2 Sweeping Volumetric Watchtower Searchlights
  const coneGeo = new THREE.ConeGeometry(3.1, 14, 24, 1, true);
  coneGeo.translate(0, -7, 0);
  const coneMat = new THREE.MeshBasicMaterial({
    map: textures.searchlight,
    color: 0xfff0b3,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const spotMat = new THREE.MeshBasicMaterial({
    color: 0xffe89e,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  for (let i = 0; i < 2; i++) {
    const pivot = new THREE.Group();
    pivot.position.set(i === 0 ? -4.5 : 4.5, 11.5, i === 0 ? -2.0 : 2.0);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    pivot.add(cone);
    root.add(pivot);

    const groundSpot = new THREE.Mesh(new THREE.CircleGeometry(2.65, 24).rotateX(-Math.PI / 2), spotMat);
    groundSpot.position.set(0, 0.05, 0);
    root.add(groundSpot);

    searchlights.push({
      pivot,
      groundSpot,
      angle: i * Math.PI,
      speed: i === 0 ? 0.55 : -0.48,
      radius: i === 0 ? 7.2 : 6.4,
      spotRadius: 2.65,
      x: 0,
      z: 0,
    });
  }

  // Surrounding distant medieval spires & silhouetted rooftops descending into fog
  const spireData = [
    { x: -24, z: -18, w: 7, d: 7, h: 28, roof: true },
    { x: 25, z: -20, w: 8, d: 7, h: 32, roof: true },
    { x: -28, z: 8, w: 9, d: 9, h: 18, roof: false },
    { x: 28, z: 10, w: 8, d: 8, h: 21, roof: false },
    { x: -10, z: -26, w: 9, d: 8, h: 24, roof: true },
    { x: 12, z: -28, w: 10, d: 8, h: 26, roof: false },
    { x: 0, z: -38, w: 6, d: 6, h: 42, roof: true }, // gothic clocktower silhouette
  ];
  const skylineMat = new THREE.MeshStandardMaterial({
    color: 0x161f38,
    roughness: 0.94,
    metalness: 0.08,
  });
  for (const s of spireData) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(s.w, s.h, s.d), skylineMat);
    tower.position.set(s.x, -16 + s.h * 0.5, s.z);
    root.add(tower);
    if (s.roof) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(s.w * 0.68, s.w * 1.45, 4), materials.slate);
      spire.position.set(s.x, -16 + s.h + s.w * 0.72, s.z);
      spire.rotation.y = Math.PI / 4;
      root.add(spire);
    }
    // Warm lit distant window flecks
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffc766 });
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.3), winMat);
    win.position.set(s.x, Math.min(2, -12 + s.h * 0.68), s.z + s.d * 0.51);
    root.add(win);
  }

  return {
    root,
    shadowZones,
    obstacles,
    searchlights,
    chimneyTops,
    lanternLights,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
        if (obj instanceof THREE.Sprite) (obj.material as THREE.SpriteMaterial).dispose();
      });
      skylightGlassMat.dispose();
      zoneMat.dispose();
      zoneRingMat.dispose();
      coneMat.dispose();
      spotMat.dispose();
      skylineMat.dispose();
    },
  };
}

export interface ShinobiRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  capeMesh: THREE.Mesh;
  scarfMesh: THREE.Mesh;
  hunterCrown: THREE.Group;
  hunterRing: THREE.Mesh;
  stealthRing: THREE.Mesh;
  alertBadge: THREE.Sprite;
  teamMat: THREE.MeshStandardMaterial;
  cloakMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createShinobiRig(
  colorHex: string,
  materials: ShadowTagMaterials,
  sparkTex: THREE.CanvasTexture
): ShinobiRig {
  const root = new THREE.Group();
  const teamColor = new THREE.Color(colorHex);

  const teamMat = new THREE.MeshStandardMaterial({
    color: teamColor,
    roughness: 0.34,
    metalness: 0.25,
    emissive: teamColor,
    emissiveIntensity: 0.16,
    transparent: true,
    opacity: 1,
  });

  const cloakMat = new THREE.MeshStandardMaterial({
    color: 0x1b2234,
    roughness: 0.78,
    metalness: 0.1,
    transparent: true,
    opacity: 1,
  });

  // Ground contact shadow
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), materials.contactShadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  // Team ring on ground
  const stealthRingMat = new THREE.MeshBasicMaterial({
    color: teamColor,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const stealthRing = new THREE.Mesh(
    new THREE.RingGeometry(0.68, 0.88, 24).rotateX(-Math.PI / 2),
    stealthRingMat
  );
  stealthRing.position.y = 0.04;
  root.add(stealthRing);

  // Hunter pulsing golden-crimson danger ring (hidden unless Hunter)
  const hunterRingMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const hunterRing = new THREE.Mesh(
    new THREE.RingGeometry(1.1, 1.38, 28).rotateX(-Math.PI / 2),
    hunterRingMat
  );
  hunterRing.position.y = 0.055;
  hunterRing.visible = false;
  root.add(hunterRing);

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Boots & legs
  const legGeo = new THREE.CylinderGeometry(0.16, 0.14, 0.76, 8);
  const leftLeg = new THREE.Mesh(legGeo, cloakMat);
  leftLeg.position.set(-0.22, 0.38, 0);
  leftLeg.castShadow = true;
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, cloakMat);
  rightLeg.position.set(0.22, 0.38, 0);
  rightLeg.castShadow = true;
  bodyGroup.add(rightLeg);

  // Tapered armored shinobi tunic torso
  const torsoPts = [
    new THREE.Vector2(0.01, 0.62),
    new THREE.Vector2(0.38, 0.68),
    new THREE.Vector2(0.46, 1.05),
    new THREE.Vector2(0.54, 1.44),
    new THREE.Vector2(0.34, 1.56),
    new THREE.Vector2(0.01, 1.58),
  ];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 12), cloakMat);
  torso.castShadow = true;
  bodyGroup.add(torso);

  // Team-colored chest sash & shoulder pauldrons
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.18, 12), teamMat);
  belt.position.y = 0.88;
  bodyGroup.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.1), materials.brass);
  buckle.position.set(0, 0.88, 0.42);
  bodyGroup.add(buckle);

  for (const sx of [-0.52, 0.52]) {
    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), teamMat);
    pauldron.scale.set(1.15, 0.8, 1.05);
    pauldron.position.set(sx, 1.42, 0);
    pauldron.castShadow = true;
    bodyGroup.add(pauldron);
  }

  // Hooded head & glowing visor eyes
  const hood = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), teamMat);
  hood.scale.set(1.0, 1.08, 1.06);
  hood.position.set(0, 1.84, 0);
  hood.castShadow = true;
  bodyGroup.add(hood);

  const visorBand = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.2, 0.22),
    new THREE.MeshBasicMaterial({ color: 0x090b12 })
  );
  visorBand.position.set(0, 1.84, 0.28);
  bodyGroup.add(visorBand);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const ex of [-0.14, 0.14]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.06), eyeMat);
    eye.position.set(ex, 1.85, 0.38);
    bodyGroup.add(eye);
  }

  // Flowing rear cloak & dynamic scarf ribbon
  const capeGeo = new THREE.PlaneGeometry(0.76, 1.05, 3, 4);
  capeGeo.translate(0, -0.5, 0);
  const capeMesh = new THREE.Mesh(capeGeo, teamMat);
  capeMesh.position.set(0, 1.5, -0.36);
  capeMesh.rotation.x = 0.36;
  capeMesh.material.side = THREE.DoubleSide;
  bodyGroup.add(capeMesh);

  const scarfMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.92), teamMat);
  scarfMesh.position.set(0.1, 1.62, -0.62);
  bodyGroup.add(scarfMesh);

  // Hunter spiked lantern-mask halo crown (shown ONLY when this player is the Hunter!)
  const hunterCrown = new THREE.Group();
  const crownRing = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.07, 8, 16).rotateX(Math.PI / 2), materials.brass);
  crownRing.position.y = 2.34;
  hunterCrown.add(crownRing);

  const lanternOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
  lanternOrb.position.set(0, 2.75, 0);
  hunterCrown.add(lanternOrb);
  hunterCrown.visible = false;
  bodyGroup.add(hunterCrown);

  // Alert sprite (appears briefly on spotlight reveal / detection pulse)
  const alertMat = new THREE.SpriteMaterial({
    map: sparkTex,
    color: 0xfde047,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const alertBadge = new THREE.Sprite(alertMat);
  alertBadge.position.set(0, 2.65, 0);
  alertBadge.scale.setScalar(1.35);
  bodyGroup.add(alertBadge);

  return {
    root,
    bodyGroup,
    leftLeg,
    rightLeg,
    capeMesh,
    scarfMesh,
    hunterCrown,
    hunterRing,
    stealthRing,
    alertBadge,
    teamMat,
    cloakMat,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      teamMat.dispose();
      cloakMat.dispose();
      stealthRingMat.dispose();
      hunterRingMat.dispose();
      eyeMat.dispose();
      alertMat.dispose();
    },
  };
}
