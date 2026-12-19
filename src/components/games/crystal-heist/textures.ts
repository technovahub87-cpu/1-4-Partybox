import * as THREE from 'three';

export interface CrystalHeistTextures {
  floorAlbedo: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  goldAlbedo: THREE.CanvasTexture;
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

function createVaultFloor(maxAniso: number) {
  const size = 256;
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  actx.fillStyle = '#0f2428';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#404040';
  bctx.fillRect(0, 0, size, size);
  const n = 4;
  const s = size / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      actx.fillStyle = (x + y) % 2 === 0 ? '#153438' : '#1b4044';
      actx.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
      actx.strokeStyle = 'rgba(234,179,8,0.28)';
      actx.lineWidth = 2;
      actx.strokeRect(x * s + 3, y * s + 3, s - 6, s - 6);
      bctx.fillStyle = '#d0d0d0';
      bctx.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
    }
  }
  return { floorAlbedo: finalize(ac, true, 5, 5, maxAniso), floorBump: finalize(bc, false, 5, 5, maxAniso) };
}

function createGold(maxAniso: number) {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, '#ffe68a');
  g.addColorStop(0.5, '#c98e27');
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

export function createCrystalHeistTextures(maxAniso: number): CrystalHeistTextures {
  const fl = createVaultFloor(maxAniso);
  const goldAlbedo = createGold(maxAniso);
  const contactShadow = createRadial([[0, 'rgba(4,12,12,0.72)'], [0.6, 'rgba(4,12,12,0.3)'], [1, 'rgba(4,12,12,0)']], maxAniso);
  const spark = createRadial([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(52,211,153,0.9)'], [1, 'rgba(16,185,129,0)']], maxAniso);
  const all = [fl.floorAlbedo, fl.floorBump, goldAlbedo, contactShadow, spark];
  return { ...fl, goldAlbedo, contactShadow, spark, dispose: () => { for (const t of all) t.dispose(); } };
}
