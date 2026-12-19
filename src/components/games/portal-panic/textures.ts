import * as THREE from 'three';

export interface PortalPanicTextures {
  marbleAlbedo: THREE.CanvasTexture;
  marbleBump: THREE.CanvasTexture;
  vortexTex: THREE.CanvasTexture;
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

function createMarble(maxAniso: number) {
  const size = 256;
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);
  actx.fillStyle = '#1e193b';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#505050';
  bctx.fillRect(0, 0, size, size);

  const n = 4;
  const step = size / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dark = (x + y) % 2 === 0;
      actx.fillStyle = dark ? '#262148' : '#312b5c';
      actx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
      actx.strokeStyle = 'rgba(186, 158, 255, 0.22)';
      actx.lineWidth = 2;
      actx.strokeRect(x * step + 3, y * step + 3, step - 6, step - 6);

      bctx.fillStyle = '#d0d0d0';
      bctx.fillRect(x * step + 2, y * step + 2, step - 4, step - 4);
    }
  }
  return {
    marbleAlbedo: finalize(ac, true, 5, 5, maxAniso),
    marbleBump: finalize(bc, false, 5, 5, maxAniso),
  };
}

function createVortex(maxAniso: number) {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const cx = size / 2;
  const cy = size / 2;
  const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, cx);
  g.addColorStop(0, 'rgba(255,255,255,0.98)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.68)');
  g.addColorStop(0.85, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 5;
  for (let i = 0; i < 4; i++) {
    const start = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    for (let t = 0; t <= 16; t++) {
      const f = t / 16;
      const r = f * (cx - 10);
      const a = start + f * 3.0;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (t === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  return finalize(c, true, 1, 1, maxAniso, THREE.ClampToEdgeWrapping);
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

export function createPortalPanicTextures(maxAniso: number): PortalPanicTextures {
  const marble = createMarble(maxAniso);
  const vortexTex = createVortex(maxAniso);
  const contactShadow = createRadial(
    [
      [0, 'rgba(6,4,18,0.72)'],
      [0.6, 'rgba(6,4,18,0.32)'],
      [1, 'rgba(6,4,18,0)'],
    ],
    maxAniso
  );
  const spark = createRadial(
    [
      [0, 'rgba(255,255,255,1)'],
      [0.35, 'rgba(167,139,250,0.9)'],
      [1, 'rgba(56,189,248,0)'],
    ],
    maxAniso
  );
  const all = [marble.marbleAlbedo, marble.marbleBump, vortexTex, contactShadow, spark];
  return {
    ...marble,
    vortexTex,
    contactShadow,
    spark,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
