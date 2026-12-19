import * as THREE from 'three';

export interface TrainTextures {
  deckAlbedo: THREE.CanvasTexture;
  deckBump: THREE.CanvasTexture;
  canyonAlbedo: THREE.CanvasTexture;
  hazardStripe: THREE.CanvasTexture;
  goldCrate: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  steam: THREE.CanvasTexture;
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

function createTimberDeck(maxAniso: number) {
  const size = 256;
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  actx.fillStyle = '#734628';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, size, size);
  const planks = 6;
  const ph = size / planks;
  for (let i = 0; i < planks; i++) {
    actx.fillStyle = i % 2 === 0 ? '#8a5634' : '#7b4b2c';
    actx.fillRect(0, i * ph + 2, size, ph - 4);
    bctx.fillStyle = i % 2 === 0 ? '#c8c8c8' : '#b2b2b2';
    bctx.fillRect(0, i * ph + 2, size, ph - 4);
    // Plank grain lines
    actx.fillStyle = 'rgba(42,20,8,0.22)';
    for (let g = 0; g < 4; g++) {
      actx.fillRect(0, i * ph + 8 + g * 8, size, 1.5);
    }
    // Iron rivets on ends
    for (const rx of [14, size - 14]) {
      actx.fillStyle = '#334155';
      actx.beginPath();
      actx.arc(rx, i * ph + ph / 2, 4, 0, Math.PI * 2);
      actx.fill();
      bctx.fillStyle = '#ffffff';
      bctx.beginPath();
      bctx.arc(rx, i * ph + ph / 2, 4, 0, Math.PI * 2);
      bctx.fill();
    }
  }
  return {
    deckAlbedo: finalize(ac, true, 2, 1, maxAniso),
    deckBump: finalize(bc, false, 2, 1, maxAniso),
  };
}

function createCanyonFloor(maxAniso: number) {
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#b9653c';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < 8; y++) {
    ctx.fillStyle = y % 2 === 0 ? '#c97648' : '#a85733';
    ctx.fillRect(0, y * 32, size, 30);
    ctx.fillStyle = 'rgba(255,214,165,0.12)';
    ctx.fillRect(0, y * 32, size, 6);
  }
  return finalize(c, true, 12, 4, maxAniso);
}

function createHazardStripe(maxAniso: number) {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#b91c1c';
  for (let x = -size; x < size * 2; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 16 - size, size);
    ctx.lineTo(x - size, size);
    ctx.closePath();
    ctx.fill();
  }
  return finalize(c, true, 4, 1, maxAniso);
}

function createGoldCrate(maxAniso: number) {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, '#fde047');
  g.addColorStop(0.55, '#eab308');
  g.addColorStop(1, '#a16207');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#713f12';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, size - 16, size - 16);
  ctx.beginPath();
  ctx.moveTo(8, 8);
  ctx.lineTo(size - 8, size - 8);
  ctx.moveTo(size - 8, 8);
  ctx.lineTo(8, size - 8);
  ctx.stroke();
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

export function createTrainTextures(maxAniso = 4): TrainTextures {
  const { deckAlbedo, deckBump } = createTimberDeck(maxAniso);
  const canyonAlbedo = createCanyonFloor(maxAniso);
  const hazardStripe = createHazardStripe(maxAniso);
  const goldCrate = createGoldCrate(maxAniso);
  const contactShadow = createRadial(
    128,
    [
      [0, 'rgba(20,12,8,0.62)'],
      [0.6, 'rgba(20,12,8,0.22)'],
      [1, 'rgba(20,12,8,0)'],
    ],
    maxAniso
  );
  const steam = createRadial(
    128,
    [
      [0, 'rgba(255,250,240,0.85)'],
      [0.5, 'rgba(241,235,225,0.45)'],
      [1, 'rgba(241,235,225,0)'],
    ],
    maxAniso
  );
  const spark = createRadial(
    64,
    [
      [0, 'rgba(255,255,255,1)'],
      [0.4, 'rgba(253,224,71,0.9)'],
      [1, 'rgba(249,115,22,0)'],
    ],
    maxAniso
  );
  return {
    deckAlbedo,
    deckBump,
    canyonAlbedo,
    hazardStripe,
    goldCrate,
    contactShadow,
    steam,
    spark,
    dispose: () => {
      deckAlbedo.dispose();
      deckBump.dispose();
      canyonAlbedo.dispose();
      hazardStripe.dispose();
      goldCrate.dispose();
      contactShadow.dispose();
      steam.dispose();
      spark.dispose();
    },
  };
}
