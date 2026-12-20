import * as THREE from 'three';

export interface RocketRelayTextures {
  trackAlbedo: THREE.CanvasTexture;
  chevronAlbedo: THREE.CanvasTexture;
  crowdAlbedo: THREE.CanvasTexture;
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

function createTrackTexture(maxAniso: number) {
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#1c2b48';
  ctx.fillRect(0, 0, size, size);

  // Fine athletic polymer texture flecks
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(130,175,235,0.08)' : 'rgba(8,14,28,0.16)';
    ctx.fillRect((i * 73) % size, (i * 139) % size, 3, 2);
  }
  // 4 distinct lane divider lines
  ctx.fillStyle = '#e2e8f0';
  for (let i = 0; i <= 4; i++) {
    const y = Math.round((i / 4) * (size - 6));
    ctx.fillRect(0, y, size, 6);
  }
  return finalize(c, true, 16, 1, maxAniso);
}

function createChevronTexture(maxAniso: number) {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const ox of [24, 68, 112]) {
    ctx.beginPath();
    ctx.moveTo(ox - 24, 24);
    ctx.lineTo(ox + 10, 64);
    ctx.lineTo(ox - 24, 104);
    ctx.stroke();
  }
  return finalize(c, true, 2, 1, maxAniso);
}

function createCrowdTexture(maxAniso: number) {
  const size = 256;
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#0f182e';
  ctx.fillRect(0, 0, size, size);
  for (let r = 0; r < 10; r++) {
    const shade = r % 2 === 0 ? '#162340' : '#1b2b4d';
    ctx.fillStyle = shade;
    ctx.fillRect(0, r * 25, size, 18);
    // Subtle muted horizontal stadium light strip every few rows
    if (r === 2 || r === 6) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.fillRect(0, r * 25 + 18, size, 3);
    }
    // Soft low-contrast spectator silhouettes
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    for (let x = 8; x < size; x += 22) {
      if ((r * 7 + x) % 3 === 0) continue;
      ctx.beginPath();
      ctx.arc(x + (r % 2) * 8, r * 25 + 10, 4.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return finalize(c, true, 8, 1, maxAniso);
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

export function createRocketRelayTextures(maxAniso: number): RocketRelayTextures {
  const trackAlbedo = createTrackTexture(maxAniso);
  const chevronAlbedo = createChevronTexture(maxAniso);
  const crowdAlbedo = createCrowdTexture(maxAniso);
  const contactShadow = createRadial(
    [
      [0, 'rgba(8,12,24,0.7)'],
      [0.6, 'rgba(8,12,24,0.3)'],
      [1, 'rgba(8,12,24,0)'],
    ],
    maxAniso
  );
  const spark = createRadial(
    [
      [0, 'rgba(255,255,255,1)'],
      [0.35, 'rgba(96,214,255,0.92)'],
      [0.7, 'rgba(249,115,22,0.45)'],
      [1, 'rgba(249,115,22,0)'],
    ],
    maxAniso
  );
  const all = [trackAlbedo, chevronAlbedo, crowdAlbedo, contactShadow, spark];
  return {
    trackAlbedo,
    chevronAlbedo,
    crowdAlbedo,
    contactShadow,
    spark,
    dispose: () => {
      for (const t of all) t.dispose();
    },
  };
}
