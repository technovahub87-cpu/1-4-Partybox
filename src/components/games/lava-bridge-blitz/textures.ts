import * as THREE from 'three';

export interface LavaBridgeTextures {
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  lavaAlbedo: THREE.CanvasTexture;
  lavaEmissive: THREE.CanvasTexture;
  goldAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  spark: THREE.CanvasTexture;
  dispose: () => void;
}

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function finalize(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  rx: number,
  ry: number,
  maxAniso: number,
  wrap: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(rx, ry);
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createTempleStone(maxAniso: number) {
  const size = 256;
  const rand = seeded(3141);
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);

  actx.fillStyle = '#75624c';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#606060';
  bctx.fillRect(0, 0, size, size);

  // Carved sandstone block frame
  const grad = actx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#9e8462');
  grad.addColorStop(0.5, '#826b4e');
  grad.addColorStop(1, '#634f38');
  actx.fillStyle = grad;
  actx.fillRect(8, 8, size - 16, size - 16);

  // Recessed inner border rune frame
  actx.strokeStyle = 'rgba(255, 224, 150, 0.25)';
  actx.lineWidth = 4;
  actx.strokeRect(22, 22, size - 44, size - 44);
  actx.strokeStyle = 'rgba(40, 26, 14, 0.45)';
  actx.lineWidth = 6;
  actx.strokeRect(4, 4, size - 8, size - 8);

  bctx.fillStyle = '#c8c8c8';
  bctx.fillRect(10, 10, size - 20, size - 20);
  bctx.strokeStyle = '#303030';
  bctx.lineWidth = 10;
  bctx.strokeRect(22, 22, size - 44, size - 44);

  for (let i = 0; i < 240; i++) {
    actx.fillStyle = rand() > 0.5 ? 'rgba(255,240,205,0.12)' : 'rgba(38,24,12,0.18)';
    actx.fillRect(rand() * size, rand() * size, 3, 3);
  }

  return {
    stoneAlbedo: finalize(ac, true, 1, 1, maxAniso),
    stoneBump: finalize(bc, false, 1, 1, maxAniso),
  };
}

function createLava(maxAniso: number) {
  const size = 256;
  const rand = seeded(8842);
  const [ac, actx] = makeCanvas(size);
  const [ec, ectx] = makeCanvas(size);
  actx.fillStyle = '#b9260a';
  actx.fillRect(0, 0, size, size);
  ectx.fillStyle = '#991e06';
  ectx.fillRect(0, 0, size, size);

  for (let i = 0; i < 58; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = 20 + rand() * 32;
    const hot = rand() > 0.34;
    const ga = actx.createRadialGradient(cx, cy, 2, cx, cy, r);
    const ge = ectx.createRadialGradient(cx, cy, 2, cx, cy, r);
    if (hot) {
      ga.addColorStop(0, 'rgba(255,238,125,0.92)');
      ga.addColorStop(0.5, 'rgba(255,112,18,0.75)');
      ga.addColorStop(1, 'rgba(185,32,6,0)');
      ge.addColorStop(0, 'rgba(255,220,96,0.92)');
      ge.addColorStop(0.55, 'rgba(255,95,12,0.65)');
      ge.addColorStop(1, 'rgba(120,20,0,0)');
    } else {
      ga.addColorStop(0, 'rgba(56,18,16,0.86)');
      ga.addColorStop(1, 'rgba(120,24,8,0)');
      ge.addColorStop(0, 'rgba(10,4,2,0.85)');
      ge.addColorStop(1, 'rgba(10,4,2,0)');
    }
    actx.fillStyle = ga;
    ectx.fillStyle = ge;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        actx.beginPath();
        actx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
        actx.fill();
        ectx.beginPath();
        ectx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
        ectx.fill();
      }
    }
  }
  return {
    lavaAlbedo: finalize(ac, true, 6, 14, maxAniso),
    lavaEmissive: finalize(ec, true, 6, 14, maxAniso),
  };
}

function createGold(maxAniso: number) {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, '#ffe680');
  g.addColorStop(0.5, '#d99e28');
  g.addColorStop(1, '#facc15');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finalize(c, true, 1, 1, maxAniso);
}

function createRadial(stops: Array<[number, string]>, maxAniso: number) {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finalize(c, true, 1, 1, maxAniso, THREE.ClampToEdgeWrapping);
}

export function createLavaBridgeTextures(maxAniso: number): LavaBridgeTextures {
  const stone = createTempleStone(maxAniso);
  const lava = createLava(maxAniso);
  const goldAlbedo = createGold(maxAniso);
  const contactShadow = createRadial(
    [
      [0, 'rgba(10,4,4,0.7)'],
      [0.6, 'rgba(10,4,4,0.28)'],
      [1, 'rgba(10,4,4,0)'],
    ],
    maxAniso
  );
  const spark = createRadial(
    [
      [0, 'rgba(255,255,230,1)'],
      [0.35, 'rgba(255,196,64,0.9)'],
      [1, 'rgba(255,72,12,0)'],
    ],
    maxAniso
  );
  const all = [
    stone.stoneAlbedo,
    stone.stoneBump,
    lava.lavaAlbedo,
    lava.lavaEmissive,
    goldAlbedo,
    contactShadow,
    spark,
  ];
  return {
    ...stone,
    ...lava,
    goldAlbedo,
    contactShadow,
    spark,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
