import * as THREE from 'three';
import { LavaBridgeTextures } from './textures';

export interface BridgeTile {
  row: number;
  col: number;
  x: number;
  z: number;
  safe: boolean;
  crumbled: boolean;
  shaking: number;
  mesh: THREE.Mesh;
  runeMesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  runeMat: THREE.MeshBasicMaterial;
}

export interface GemPickup {
  x: number;
  z: number;
  collected: boolean;
  mesh: THREE.Mesh;
}

export interface TempleBridgeArena {
  root: THREE.Group;
  lavaPlane: THREE.Mesh;
  tiles: BridgeTile[];
  gems: GemPickup[];
  totalRows: number;
  rowSpacing: number;
  colSpacing: number;
  finishZ: number;
  dispose: () => void;
}

export const BRIDGE_ROWS = 13;
export const BRIDGE_COLS = 3;
export const ROW_SPACING = 4.2;
export const COL_SPACING = 3.55;

export function createTempleBridgeArena(textures: LavaBridgeTextures): TempleBridgeArena {
  const root = new THREE.Group();
  const tiles: BridgeTile[] = [];
  const gems: GemPickup[] = [];

  const lavaMat = new THREE.MeshStandardMaterial({
    map: textures.lavaAlbedo,
    emissive: new THREE.Color('#ff5510'),
    emissiveMap: textures.lavaEmissive,
    emissiveIntensity: 1.45,
    roughness: 0.2,
    metalness: 0.08,
  });
  const lavaGeo = new THREE.PlaneGeometry(180, 220, 1, 1);
  lavaGeo.rotateX(-Math.PI / 2);
  const lavaPlane = new THREE.Mesh(lavaGeo, lavaMat);
  lavaPlane.position.set(0, -4.5, -BRIDGE_ROWS * ROW_SPACING * 0.5);
  root.add(lavaPlane);

  const stoneMatBase = new THREE.MeshStandardMaterial({
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.09,
    roughness: 0.85,
    metalness: 0.06,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    map: textures.goldAlbedo,
    roughness: 0.24,
    metalness: 0.9,
    emissive: new THREE.Color('#a16207'),
    emissiveIntensity: 0.25,
  });
  const darkStoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneAlbedo,
    color: new THREE.Color('#5a4b3d'),
    roughness: 0.9,
  });

  // Start temple terrace platform (z = 4 .. 0)
  const startDeck = new THREE.Mesh(new THREE.BoxGeometry(13.5, 2.2, 6.2), stoneMatBase);
  startDeck.position.set(0, -1.1, 3.8);
  startDeck.receiveShadow = true;
  root.add(startDeck);

  // Slim tapered side temple columns pushed clear of the starting slab and bridge sightlines
  for (let i = 1; i <= BRIDGE_ROWS + 1; i += 2) {
    const z = -i * ROW_SPACING;
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.92, 11.5, 6), darkStoneMat);
      pillar.position.set(side * 11.4, 0.4, z);
      root.add(pillar);

      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.46, 0.55, 8), goldMat);
      bowl.position.set(side * 11.4, 6.4, z);
      root.add(bowl);

      const flame = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.spark,
          color: 0xffaa33,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      flame.position.set(side * 11.4, 7.35, z);
      flame.scale.setScalar(1.85);
      root.add(flame);
    }
  }

  // Segmented memory/timing tile bridge (2 safe rune slabs + 1 fragile slab per row)
  const tileGeo = new THREE.BoxGeometry(3.12, 0.85, 3.6);
  const runeGeo = new THREE.RingGeometry(0.65, 1.0, 4).rotateX(-Math.PI / 2);
  const gemGeo = new THREE.OctahedronGeometry(0.45, 0);
  const gemMat = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x10b981,
    emissiveIntensity: 0.78,
    roughness: 0.2,
    metalness: 0.35,
  });

  for (let r = 0; r < BRIDGE_ROWS; r++) {
    const fragileCol = Math.floor(Math.random() * BRIDGE_COLS);
    const z = -r * ROW_SPACING - 1.5;

    for (let c = 0; c < BRIDGE_COLS; c++) {
      const x = (c - 1) * COL_SPACING;
      const safe = c !== fragileCol;
      const mat = stoneMatBase.clone();
      const mesh = new THREE.Mesh(tileGeo, mat);
      mesh.position.set(x, -0.425, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);

      const runeMat = new THREE.MeshBasicMaterial({
        color: safe ? 0x34d399 : 0xf97316,
        transparent: true,
        opacity: 0.2,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const runeMesh = new THREE.Mesh(runeGeo, runeMat);
      runeMesh.position.set(x, 0.04, z);
      root.add(runeMesh);

      tiles.push({
        row: r,
        col: c,
        x,
        z,
        safe,
        crumbled: false,
        shaking: 0,
        mesh,
        runeMesh,
        mat,
        runeMat,
      });
    }

    // Place a bonus emerald temple gem on a safe tile every 2 rows
    if (r % 2 === 1) {
      const safeCols = [0, 1, 2].filter((col) => col !== fragileCol);
      const gc = safeCols[Math.floor(Math.random() * safeCols.length)];
      const gx = (gc - 1) * COL_SPACING;
      const gemMesh = new THREE.Mesh(gemGeo, gemMat);
      gemMesh.position.set(gx, 1.1, z);
      root.add(gemMesh);
      gems.push({ x: gx, z, collected: false, mesh: gemMesh });
    }
  }

  // Golden Temple Altar Finish Platform & Arch
  const finishZ = -BRIDGE_ROWS * ROW_SPACING - 2.6;
  const finishDeck = new THREE.Mesh(new THREE.BoxGeometry(14.5, 2.2, 8.2), stoneMatBase);
  finishDeck.position.set(0, -1.1, finishZ - 1.5);
  finishDeck.receiveShadow = true;
  root.add(finishDeck);

  for (const sx of [-5.2, 5.2]) {
    const archCol = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.15, 7.5, 8), goldMat);
    archCol.position.set(sx, 3.75, finishZ);
    root.add(archCol);
  }
  const archTop = new THREE.Mesh(new THREE.BoxGeometry(12.6, 1.35, 1.65), goldMat);
  archTop.position.set(0, 7.6, finishZ);
  root.add(archTop);

  // Floating Golden Idol trophy hovering above altar
  const idol = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), goldMat);
  idol.position.set(0, 3.1, finishZ - 1.5);
  root.add(idol);

  return {
    root,
    lavaPlane,
    tiles,
    gems,
    totalRows: BRIDGE_ROWS,
    rowSpacing: ROW_SPACING,
    colSpacing: COL_SPACING,
    finishZ,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
        if (obj instanceof THREE.Sprite) (obj.material as THREE.SpriteMaterial).dispose();
      });
      lavaMat.dispose();
      stoneMatBase.dispose();
      goldMat.dispose();
      darkStoneMat.dispose();
      gemMat.dispose();
      for (const t of tiles) {
        t.mat.dispose();
        t.runeMat.dispose();
      }
    },
  };
}

export interface ExplorerRig {
  root: THREE.Group;
  body: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  scarf: THREE.Mesh;
  teamMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createExplorerRig(colorHex: string, textures: LavaBridgeTextures): ExplorerRig {
  const root = new THREE.Group();
  const teamColor = new THREE.Color(colorHex);
  const teamMat = new THREE.MeshStandardMaterial({
    color: teamColor,
    roughness: 0.34,
    metalness: 0.25,
    emissive: teamColor,
    emissiveIntensity: 0.14,
  });
  const gearMat = new THREE.MeshStandardMaterial({ color: 0x3a2f26, roughness: 0.72, metalness: 0.2 });

  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.0), shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  const ringMat = new THREE.MeshBasicMaterial({
    color: teamColor,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.82, 24).rotateX(-Math.PI / 2), ringMat);
  ring.position.y = 0.04;
  root.add(ring);

  const body = new THREE.Group();
  root.add(body);

  const legGeo = new THREE.CylinderGeometry(0.15, 0.14, 0.72, 8);
  const leftLeg = new THREE.Mesh(legGeo, gearMat);
  leftLeg.position.set(-0.2, 0.36, 0);
  leftLeg.castShadow = true;
  body.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, gearMat);
  rightLeg.position.set(0.2, 0.36, 0);
  rightLeg.castShadow = true;
  body.add(rightLeg);

  const torso = new THREE.Mesh(
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.01, 0.62),
        new THREE.Vector2(0.36, 0.68),
        new THREE.Vector2(0.45, 1.16),
        new THREE.Vector2(0.36, 1.48),
        new THREE.Vector2(0.01, 1.52),
      ],
      12
    ),
    teamMat
  );
  torso.castShadow = true;
  body.add(torso);

  // Backpack with glowing lantern core
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.56, 0.28), gearMat);
  pack.position.set(0, 1.14, 0.38);
  body.add(pack);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
  lamp.position.set(0, 1.1, 0.55);
  body.add(lamp);

  // Explorer hat/helmet
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), teamMat);
  head.position.set(0, 1.78, 0);
  head.castShadow = true;
  body.add(head);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.08, 16), gearMat);
  brim.position.set(0, 1.94, 0);
  body.add(brim);

  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.85), teamMat);
  scarf.position.set(0.1, 1.52, 0.55);
  body.add(scarf);

  return {
    root,
    body,
    leftLeg,
    rightLeg,
    scarf,
    teamMat,
    dispose: () => {
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
      teamMat.dispose();
      gearMat.dispose();
      shadowMat.dispose();
      ringMat.dispose();
    },
  };
}
