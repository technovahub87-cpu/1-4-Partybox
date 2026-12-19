import * as THREE from 'three';

export interface ShadowTagTextureSet {
  slateAlbedo: THREE.CanvasTexture;
  slateBump: THREE.CanvasTexture;
  brickAlbedo: THREE.CanvasTexture;
  brickBump: THREE.CanvasTexture;
  woodAlbedo: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  ironAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  smoke: THREE.CanvasTexture;
  spark: THREE.CanvasTexture;
  searchlight: THREE.CanvasTexture;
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

function createSlateTextures(maxAniso: number) {
  const size = 256;
  const rand = seededRandom(7123);
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);

  actx.fillStyle = '#1b2436';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#383838';
  bctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 6;
  const rw = size / cols;
  const rh = size / rows;

  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (rw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * rw + off + 1;
      const y = r * rh + 1;
      const w = rw - 2;
      const h = rh - 2;
      const v = 38 + Math.floor(rand() * 24);
      const blueBias = 14 + Math.floor(rand() * 14);
      const grad = actx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, `rgb(${v + 14}, ${v + 20}, ${v + blueBias + 18})`);
      grad.addColorStop(0.75, `rgb(${v}, ${v + 6}, ${v + blueBias})`);
      grad.addColorStop(1, `rgb(${Math.max(0, v - 14)}, ${Math.max(0, v - 8)}, ${v + 4})`);
      actx.fillStyle = grad;
      actx.fillRect(x, y, w, h);

      // Moonlit edge sheen on bottom lip of each shingle
      actx.fillStyle = 'rgba(155, 195, 255, 0.16)';
      actx.fillRect(x + 1, y + h - 3, w - 2, 2);

      // Moss flecks
      if (rand() > 0.72) {
        actx.fillStyle = 'rgba(56, 98, 76, 0.34)';
        actx.fillRect(x + rand() * w * 0.5, y + rand() * h * 0.6, 7 + rand() * 8, 4 + rand() * 4);
      }

      const bv = 165 + Math.floor((rand() - 0.5) * 45);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    }
  }

  return {
    slateAlbedo: finalize(ac, true, 3, 3, maxAniso),
    slateBump: finalize(bc, false, 3, 3, maxAniso),
  };
}

function createBrickTextures(maxAniso: number) {
  const size = 256;
  const rand = seededRandom(4421);
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);

  actx.fillStyle = '#252936';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#262626';
  bctx.fillRect(0, 0, size, size);

  const rows = 6;
  const cols = 3;
  const rw = size / cols;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (rw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * rw + off + 2;
      const y = r * rh + 2;
      const w = rw - 4;
      const h = rh - 4;
      const base = 66 + Math.floor((rand() - 0.5) * 24);
      actx.fillStyle = `rgb(${base + 12}, ${base + 4}, ${base + 12})`;
      actx.fillRect(x, y, w, h);
      actx.strokeStyle = 'rgba(190, 210, 245, 0.12)';
      actx.lineWidth = 1.5;
      actx.strokeRect(x + 1, y + 1, w - 2, h - 2);

      const bv = 178 + Math.floor((rand() - 0.5) * 40);
      bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    }
  }

  return {
    brickAlbedo: finalize(ac, true, 1, 1, maxAniso),
    brickBump: finalize(bc, false, 1, 1, maxAniso),
  };
}

function createDarkWoodTextures(maxAniso: number) {
  const size = 256;
  const rand = seededRandom(8181);
  const [ac, actx] = makeCanvas(size);
  const [bc, bctx] = makeCanvas(size);

  actx.fillStyle = '#362724';
  actx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  for (let p = 0; p < 5; p++) {
    const y0 = p * (size / 5);
    const h = size / 5 - 2;
    const tone = (rand() - 0.5) * 18;
    actx.fillStyle = `rgb(${68 + tone}, ${48 + tone * 0.7}, ${42 + tone * 0.6})`;
    actx.fillRect(0, y0, size, h);
    for (let g = 0; g < 22; g++) {
      const gy = y0 + rand() * h;
      actx.strokeStyle = `rgba(22, 14, 12, ${0.14 + rand() * 0.18})`;
      actx.beginPath();
      actx.moveTo(0, gy);
      actx.lineTo(size, gy + (rand() - 0.5) * 3);
      actx.stroke();
      bctx.strokeStyle = 'rgba(200,200,200,0.22)';
      bctx.beginPath();
      bctx.moveTo(0, gy);
      bctx.lineTo(size, gy);
      bctx.stroke();
    }
  }

  return {
    woodAlbedo: finalize(ac, true, 2, 1, maxAniso),
    woodBump: finalize(bc, false, 2, 1, maxAniso),
  };
}

function createIronTexture(maxAniso: number) {
  const size = 128;
  const rand = seededRandom(3347);
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#262d3d';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 200; i++) {
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(155,180,220,0.1)' : 'rgba(10,12,18,0.18)';
    const y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rand() - 0.5) * 2);
    ctx.stroke();
  }
  return finalize(c, true, 1, 1, maxAniso);
}

function createRadialSoft(
  stops: Array<[number, string]>,
  maxAniso: number
): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finalize(c, true, 1, 1, maxAniso, THREE.ClampToEdgeWrapping);
}

function createSearchlightTexture(maxAniso: number) {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const g = ctx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0, 'rgba(255, 240, 175, 0.55)');
  g.addColorStop(0.55, 'rgba(215, 232, 255, 0.22)');
  g.addColorStop(1, 'rgba(190, 218, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finalize(c, true, 1, 1, maxAniso, THREE.ClampToEdgeWrapping);
}

export function createShadowTagTextures(maxAniso: number): ShadowTagTextureSet {
  const slate = createSlateTextures(maxAniso);
  const brick = createBrickTextures(maxAniso);
  const wood = createDarkWoodTextures(maxAniso);
  const ironAlbedo = createIronTexture(maxAniso);
  const contactShadow = createRadialSoft(
    [
      [0, 'rgba(4, 6, 16, 0.72)'],
      [0.58, 'rgba(4, 6, 16, 0.34)'],
      [1, 'rgba(4, 6, 16, 0)'],
    ],
    maxAniso
  );
  const smoke = createRadialSoft(
    [
      [0, 'rgba(130, 138, 178, 0.78)'],
      [0.5, 'rgba(72, 78, 118, 0.42)'],
      [1, 'rgba(32, 36, 62, 0)'],
    ],
    maxAniso
  );
  const spark = createRadialSoft(
    [
      [0, 'rgba(255, 255, 240, 1)'],
      [0.32, 'rgba(255, 214, 102, 0.9)'],
      [0.7, 'rgba(255, 145, 56, 0.32)'],
      [1, 'rgba(255, 110, 20, 0)'],
    ],
    maxAniso
  );
  const searchlight = createSearchlightTexture(maxAniso);

  const all = [
    slate.slateAlbedo,
    slate.slateBump,
    brick.brickAlbedo,
    brick.brickBump,
    wood.woodAlbedo,
    wood.woodBump,
    ironAlbedo,
    contactShadow,
    smoke,
    spark,
    searchlight,
  ];

  return {
    ...slate,
    ...brick,
    ...wood,
    ironAlbedo,
    contactShadow,
    smoke,
    spark,
    searchlight,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
