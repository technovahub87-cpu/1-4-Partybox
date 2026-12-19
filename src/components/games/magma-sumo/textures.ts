import * as THREE from 'three';

export interface MagmaSumoTextureSet {
  basaltAlbedo: THREE.CanvasTexture;
  basaltBump: THREE.CanvasTexture;
  basaltEmissive: THREE.CanvasTexture;
  lavaAlbedo: THREE.CanvasTexture;
  lavaEmissive: THREE.CanvasTexture;
  ironAlbedo: THREE.CanvasTexture;
  brassAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  spark: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRandom(seed: number): () => number {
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

function createBasaltTextures(maxAniso: number) {
  const size = 256;
  const rand = seededRandom(9012);
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  const [ec, ectx] = makeCanvas(size);

  actx.fillStyle = '#2d282c';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#b0b0b0';
  bctx.fillRect(0, 0, size, size);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  // Subtle volcanic plate speckles
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.5;
    const tone = 34 + Math.floor(rand() * 28);
    actx.fillStyle = `rgb(${tone + 6}, ${tone}, ${tone + 4})`;
    actx.fillRect(x, y, r, r);
  }

  // Cracked molten fissure veins
  for (let c = 0; c < 11; c++) {
    let x = rand() * size;
    let y = rand() * size;
    let ang = rand() * Math.PI * 2;
    for (let step = 0; step < 7; step++) {
      const nx = x + Math.cos(ang) * (18 + rand() * 22);
      const ny = y + Math.sin(ang) * (18 + rand() * 22);

      actx.strokeStyle = '#181316';
      actx.lineWidth = 4.5;
      actx.beginPath();
      actx.moveTo(x, y);
      actx.lineTo(nx, ny);
      actx.stroke();

      bctx.strokeStyle = '#181818';
      bctx.lineWidth = 5;
      bctx.beginPath();
      bctx.moveTo(x, y);
      bctx.lineTo(nx, ny);
      bctx.stroke();

      // Glowing ember fissure inside crack
      ectx.strokeStyle = step % 2 === 0 ? '#ff6a1a' : '#ffae34';
      ectx.lineWidth = 2.0;
      ectx.beginPath();
      ectx.moveTo(x, y);
      ectx.lineTo(nx, ny);
      ectx.stroke();

      x = nx;
      y = ny;
      ang += (rand() - 0.5) * 1.1;
    }
  }

  return {
    basaltAlbedo: finalize(ac, true, 2, 2, maxAniso),
    basaltBump: finalize(bc, false, 2, 2, maxAniso),
    basaltEmissive: finalize(ec, true, 2, 2, maxAniso),
  };
}

function createLavaTextures(maxAniso: number) {
  const size = 256;
  const rand = seededRandom(5227);
  const [ac, actx] = makeCanvas(size);
  const [ec, ectx] = makeCanvas(size);

  actx.fillStyle = '#c2290a';
  actx.fillRect(0, 0, size, size);
  ectx.fillStyle = '#b82a06';
  ectx.fillRect(0, 0, size, size);

  // Swirling hot magma blobs & cooling crust islands
  for (let i = 0; i < 64; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = 18 + rand() * 34;
    const hot = rand() > 0.35;
    const grad = actx.createRadialGradient(cx, cy, 2, cx, cy, r);
    const eGrad = ectx.createRadialGradient(cx, cy, 2, cx, cy, r);
    if (hot) {
      grad.addColorStop(0, 'rgba(255, 240, 128, 0.92)');
      grad.addColorStop(0.45, 'rgba(255, 118, 18, 0.78)');
      grad.addColorStop(1, 'rgba(180, 32, 6, 0)');

      eGrad.addColorStop(0, 'rgba(255, 232, 110, 0.95)');
      eGrad.addColorStop(0.5, 'rgba(255, 105, 12, 0.7)');
      eGrad.addColorStop(1, 'rgba(120, 20, 0, 0)');
    } else {
      grad.addColorStop(0, 'rgba(54, 18, 16, 0.85)');
      grad.addColorStop(0.7, 'rgba(72, 22, 14, 0.5)');
      grad.addColorStop(1, 'rgba(140, 28, 8, 0)');

      eGrad.addColorStop(0, 'rgba(12, 4, 2, 0.9)');
      eGrad.addColorStop(1, 'rgba(12, 4, 2, 0)');
    }
    actx.fillStyle = grad;
    ectx.fillStyle = eGrad;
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
    lavaAlbedo: finalize(ac, true, 6, 6, maxAniso),
    lavaEmissive: finalize(ec, true, 6, 6, maxAniso),
  };
}

function createMetalTexture(base: string, sheen: string, maxAniso: number) {
  const size = 128;
  const rand = seededRandom(1103);
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 190; i++) {
    ctx.strokeStyle = rand() > 0.5 ? sheen : 'rgba(10,8,8,0.16)';
    const y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rand() - 0.5) * 3);
    ctx.stroke();
  }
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

export function createMagmaSumoTextures(maxAniso: number): MagmaSumoTextureSet {
  const basalt = createBasaltTextures(maxAniso);
  const lava = createLavaTextures(maxAniso);
  const ironAlbedo = createMetalTexture('#353942', 'rgba(180,190,210,0.12)', maxAniso);
  const brassAlbedo = createMetalTexture('#c9943d', 'rgba(255,240,180,0.18)', maxAniso);
  const contactShadow = createRadial(
    [
      [0, 'rgba(12, 4, 4, 0.72)'],
      [0.58, 'rgba(12, 4, 4, 0.34)'],
      [1, 'rgba(12, 4, 4, 0)'],
    ],
    maxAniso
  );
  const spark = createRadial(
    [
      [0, 'rgba(255, 255, 232, 1)'],
      [0.3, 'rgba(255, 198, 72, 0.94)'],
      [0.65, 'rgba(255, 92, 16, 0.45)'],
      [1, 'rgba(255, 42, 0, 0)'],
    ],
    maxAniso
  );

  const all = [
    basalt.basaltAlbedo,
    basalt.basaltBump,
    basalt.basaltEmissive,
    lava.lavaAlbedo,
    lava.lavaEmissive,
    ironAlbedo,
    brassAlbedo,
    contactShadow,
    spark,
  ];
  return {
    ...basalt,
    ...lava,
    ironAlbedo,
    brassAlbedo,
    contactShadow,
    spark,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
