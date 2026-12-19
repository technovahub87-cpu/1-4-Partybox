import * as THREE from 'three';

export interface ReactorTextures {
  floorAlbedo: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  cautionStripe: THREE.CanvasTexture;
  steam: THREE.CanvasTexture;
  spark: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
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

function createSteelGrate(maxAniso: number) {
  const size = 256;
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  actx.fillStyle = '#142235';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, size, size);
  const n = 4;
  const s = size / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      actx.fillStyle = (x + y) % 2 === 0 ? '#1d324c' : '#18293f';
      actx.fillRect(x * s + 3, y * s + 3, s - 6, s - 6);
      actx.strokeStyle = 'rgba(56,189,248,0.18)';
      actx.lineWidth = 2;
      actx.strokeRect(x * s + 5, y * s + 5, s - 10, s - 10);
      bctx.fillStyle = '#c4c4c4';
      bctx.fillRect(x * s + 3, y * s + 3, s - 6, s - 6);
      // Diamond plate ticks
      actx.fillStyle = 'rgba(148,163,184,0.18)';
      for (let i = 14; i < s - 10; i += 14) {
        actx.fillRect(x * s + i, y * s + 12, 4, 8);
        actx.fillRect(x * s + i - 4, y * s + 32, 4, 8);
      }
    }
  }
  return {
    floorAlbedo: finalize(ac, true, 5, 5, maxAniso),
    floorBump: finalize(bc, false, 5, 5, maxAniso),
  };
}

function createCaution(maxAniso: number) {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#0f172a';
  for (let x = -size; x < size * 2; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 16 - size, size);
    ctx.lineTo(x - size, size);
    ctx.closePath();
    ctx.fill();
  }
  return finalize(c, true, 8, 1, maxAniso);
}

function createRadial(size: number, stops: Array<[number, string]>, maxAniso: number) {
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finalize(c, true, 1, 1, maxAniso, THREE.ClampToEdgeWrapping);
}

export function createReactorTextures(maxAniso = 4): ReactorTextures {
  const { floorAlbedo, floorBump } = createSteelGrate(maxAniso);
  const cautionStripe = createCaution(maxAniso);
  const steam = createRadial(
    128,
    [
      [0, 'rgba(241,245,249,0.92)'],
      [0.45, 'rgba(253,186,116,0.5)'],
      [1, 'rgba(251,146,60,0)'],
    ],
    maxAniso
  );
  const spark = createRadial(
    64,
    [
      [0, 'rgba(255,255,255,1)'],
      [0.4, 'rgba(56,189,248,0.9)'],
      [1, 'rgba(14,165,233,0)'],
    ],
    maxAniso
  );
  const contactShadow = createRadial(
    128,
    [
      [0, 'rgba(5,12,24,0.65)'],
      [0.58, 'rgba(5,12,24,0.24)'],
      [1, 'rgba(5,12,24,0)'],
    ],
    maxAniso
  );
  return {
    floorAlbedo,
    floorBump,
    cautionStripe,
    steam,
    spark,
    contactShadow,
    dispose: () => {
      floorAlbedo.dispose();
      floorBump.dispose();
      cautionStripe.dispose();
      steam.dispose();
      spark.dispose();
      contactShadow.dispose();
    },
  };
}
