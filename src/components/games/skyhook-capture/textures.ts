import * as THREE from 'three';

export interface SkyhookTextures {
  grassAlbedo: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  brassAlbedo: THREE.CanvasTexture;
  cloudPuff: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  spark: THREE.CanvasTexture;
  dispose: () => void;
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

function createGrass(maxAniso: number) {
  const size = 256;
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  actx.fillStyle = '#3ca84e';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i++) {
    const x = (i * 53) % size;
    const y = (i * 97) % size;
    const r = 6 + (i % 9);
    actx.fillStyle = i % 3 === 0 ? '#54c45f' : i % 3 === 1 ? '#2f8c3f' : '#74d158';
    actx.globalAlpha = 0.35;
    actx.beginPath();
    actx.arc(x, y, r, 0, Math.PI * 2);
    actx.fill();
    bctx.fillStyle = i % 2 === 0 ? '#b4b4b4' : '#5e5e5e';
    bctx.globalAlpha = 0.3;
    bctx.beginPath();
    bctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    bctx.fill();
  }
  actx.globalAlpha = 1;
  bctx.globalAlpha = 1;
  // Subtle paving accents
  actx.strokeStyle = 'rgba(255,255,255,0.08)';
  actx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    actx.strokeRect(i * 64 + 6, 12, 52, 232);
  }
  return {
    grassAlbedo: finalize(ac, true, 3, 2, maxAniso),
    grassBump: finalize(bc, false, 3, 2, maxAniso),
  };
}

function createStone(maxAniso: number) {
  const size = 256;
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  actx.fillStyle = '#6f7c8a';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#555555';
  bctx.fillRect(0, 0, size, size);
  const rows = 5;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const shade = r === 0 ? '#8c7a66' : r % 2 === 0 ? '#788591' : '#63717e';
    actx.fillStyle = shade;
    actx.fillRect(0, r * rh, size, rh - 3);
    actx.fillStyle = 'rgba(255,244,218,0.12)';
    actx.fillRect(0, r * rh, size, 8);
    bctx.fillStyle = r % 2 === 0 ? '#c8c8c8' : '#a8a8a8';
    bctx.fillRect(0, r * rh + 2, size, rh - 5);
    const cols = 3 + (r % 2);
    const cw = size / cols;
    for (let c = 0; c < cols; c++) {
      actx.fillStyle = 'rgba(30,41,59,0.28)';
      actx.fillRect(c * cw + (r % 2) * 18, r * rh, 3, rh);
    }
  }
  return {
    stoneAlbedo: finalize(ac, true, 2, 1.5, maxAniso),
    stoneBump: finalize(bc, false, 2, 1.5, maxAniso),
  };
}

function createBrass(maxAniso: number) {
  const [c, ctx] = makeCanvas(128);
  const g = ctx.createLinearGradient(0, 0, 128, 128);
  g.addColorStop(0, '#facc15');
  g.addColorStop(0.45, '#d9951e');
  g.addColorStop(0.75, '#f5d061');
  g.addColorStop(1, '#854d0e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(69,26,3,0.45)';
  ctx.lineWidth = 3;
  for (let i = 16; i < 128; i += 24) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
  }
  return finalize(c, true, 1, 1, maxAniso);
}

function createRadial(size: number, stops: Array<[number, string]>, maxAniso: number) {
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finalize(c, true, 1, 1, maxAniso, THREE.ClampToEdgeWrapping);
}

export function createSkyhookTextures(maxAniso = 4): SkyhookTextures {
  const { grassAlbedo, grassBump } = createGrass(maxAniso);
  const { stoneAlbedo, stoneBump } = createStone(maxAniso);
  const brassAlbedo = createBrass(maxAniso);
  const cloudPuff = createRadial(
    128,
    [
      [0, 'rgba(255,255,255,0.95)'],
      [0.55, 'rgba(232,246,255,0.7)'],
      [1, 'rgba(224,242,254,0)'],
    ],
    maxAniso
  );
  const contactShadow = createRadial(
    128,
    [
      [0, 'rgba(15,23,42,0.58)'],
      [0.55, 'rgba(15,23,42,0.22)'],
      [1, 'rgba(15,23,42,0)'],
    ],
    maxAniso
  );
  const spark = createRadial(
    64,
    [
      [0, 'rgba(255,255,255,1)'],
      [0.35, 'rgba(253,224,71,0.9)'],
      [1, 'rgba(251,146,60,0)'],
    ],
    maxAniso
  );
  return {
    grassAlbedo,
    grassBump,
    stoneAlbedo,
    stoneBump,
    brassAlbedo,
    cloudPuff,
    contactShadow,
    spark,
    dispose: () => {
      grassAlbedo.dispose();
      grassBump.dispose();
      stoneAlbedo.dispose();
      stoneBump.dispose();
      brassAlbedo.dispose();
      cloudPuff.dispose();
      contactShadow.dispose();
      spark.dispose();
    },
  };
}
