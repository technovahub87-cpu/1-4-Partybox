import * as THREE from 'three';

export interface CannonTextureSet {
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneRoughness: THREE.CanvasTexture;
  woodAlbedo: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  metalAlbedo: THREE.CanvasTexture;
  metalBump: THREE.CanvasTexture;
  brassAlbedo: THREE.CanvasTexture;
  groundAlbedo: THREE.CanvasTexture;
  groundBump: THREE.CanvasTexture;
  cliffAlbedo: THREE.CanvasTexture;
  cliffBump: THREE.CanvasTexture;
  waterBump: THREE.CanvasTexture;
  crateAlbedo: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  spark: THREE.CanvasTexture;
  smoke: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
  wrap: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function createStoneTextures(maxAnisotropy: number) {
  const size = 256;
  const rand = seededRandom(4109);
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);

  aCtx.fillStyle = '#5c554c';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e5e5e5';
  rCtx.fillRect(0, 0, size, size);

  const rows = 4;
  const rowH = size / rows;
  for (let r = 0; r < rows; r++) {
    const cols = 2 + (r % 2);
    const offset = r % 2 === 1 ? size / (cols * 2) : 0;
    const blockW = size / cols;
    for (let c = -1; c <= cols; c++) {
      const x = c * blockW + offset + 3;
      const y = r * rowH + 3;
      const w = blockW - 6;
      const h = rowH - 6;

      const shade = 112 + Math.floor((rand() - 0.5) * 34);
      const warm = Math.floor((rand() - 0.5) * 14);
      const red = Math.min(255, Math.max(0, shade + 10 + warm));
      const green = Math.min(255, Math.max(0, shade + 4 + Math.floor(warm * 0.6)));
      const blue = Math.min(255, Math.max(0, shade - 6));

      const grad = aCtx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, `rgb(${red + 18}, ${green + 15}, ${blue + 12})`);
      grad.addColorStop(0.5, `rgb(${red}, ${green}, ${blue})`);
      grad.addColorStop(1, `rgb(${red - 20}, ${green - 18}, ${blue - 16})`);
      aCtx.fillStyle = grad;
      aCtx.fillRect(x, y, w, h);

      // Subtle bevel edge highlight & shadow
      aCtx.strokeStyle = 'rgba(255, 245, 224, 0.16)';
      aCtx.lineWidth = 2;
      aCtx.strokeRect(x + 1, y + 1, w - 2, h - 2);

      // Mineral speckles
      for (let i = 0; i < 42; i++) {
        const sx = x + rand() * w;
        const sy = y + rand() * h;
        const sr = 1 + rand() * 2.4;
        aCtx.fillStyle = rand() > 0.45 ? 'rgba(42,38,34,0.22)' : 'rgba(225,214,195,0.16)';
        aCtx.fillRect(sx, sy, sr, sr);
      }

      // Mossy hint near bottom
      if (rand() > 0.55) {
        aCtx.fillStyle = 'rgba(78, 102, 58, 0.24)';
        aCtx.fillRect(x + rand() * w * 0.5, y + h - 8, w * (0.25 + rand() * 0.35), 8);
      }

      const bShade = 175 + Math.floor((rand() - 0.5) * 45);
      bCtx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
      bCtx.fillRect(x + 1, y + 1, w - 2, h - 2);

      const rShade = 195 + Math.floor((rand() - 0.5) * 38);
      rCtx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
      rCtx.fillRect(x, y, w, h);
    }
  }

  return {
    stoneAlbedo: finalizeTexture(albedoC, true, 1, 1, maxAnisotropy),
    stoneBump: finalizeTexture(bumpC, false, 1, 1, maxAnisotropy),
    stoneRoughness: finalizeTexture(roughC, false, 1, 1, maxAnisotropy),
  };
}

function createWoodTextures(maxAnisotropy: number) {
  const size = 256;
  const rand = seededRandom(8831);
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);

  aCtx.fillStyle = '#6f4222';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);

  const planks = 4;
  const plankH = size / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * plankH;
    const tone = (rand() - 0.5) * 26;
    const baseR = Math.floor(124 + tone);
    const baseG = Math.floor(76 + tone * 0.6);
    const baseB = Math.floor(40 + tone * 0.35);

    aCtx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    aCtx.fillRect(0, y0, size, plankH - 2);

    for (let g = 0; g < 38; g++) {
      const gy = y0 + rand() * (plankH - 3);
      const alpha = 0.08 + rand() * 0.16;
      aCtx.strokeStyle = rand() > 0.35 ? `rgba(52, 26, 10, ${alpha})` : `rgba(176, 120, 68, ${alpha * 0.8})`;
      aCtx.lineWidth = 1 + rand() * 1.8;
      aCtx.beginPath();
      aCtx.moveTo(0, gy);
      for (let x = 0; x <= size; x += 32) {
        const wave = Math.sin(x * 0.045 + g * 0.9) * 2.2;
        aCtx.lineTo(x, gy + wave);
      }
      aCtx.stroke();

      bCtx.strokeStyle = rand() > 0.5 ? 'rgba(220,220,220,0.2)' : 'rgba(60,60,60,0.24)';
      bCtx.lineWidth = 1.2;
      bCtx.beginPath();
      bCtx.moveTo(0, gy);
      bCtx.lineTo(size, gy);
      bCtx.stroke();
    }

    // Plank seam
    aCtx.fillStyle = 'rgba(34, 16, 6, 0.72)';
    aCtx.fillRect(0, y0 + plankH - 2, size, 2);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(0, y0 + plankH - 2, size, 2);

    // Subtle knot
    if (rand() > 0.45) {
      const kx = 28 + rand() * (size - 56);
      const ky = y0 + plankH * (0.28 + rand() * 0.44);
      aCtx.fillStyle = 'rgba(54, 24, 9, 0.45)';
      aCtx.beginPath();
      aCtx.ellipse(kx, ky, 9, 4, 0, 0, Math.PI * 2);
      aCtx.fill();
    }
  }

  return {
    woodAlbedo: finalizeTexture(albedoC, true, 1, 1, maxAnisotropy),
    woodBump: finalizeTexture(bumpC, false, 1, 1, maxAnisotropy),
  };
}

function createMetalTextures(maxAnisotropy: number) {
  const size = 256;
  const rand = seededRandom(3313);
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);

  const grad = aCtx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#444b55');
  grad.addColorStop(0.5, '#30363f');
  grad.addColorStop(1, '#3d434d');
  aCtx.fillStyle = grad;
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  // Brushed directional grain
  for (let i = 0; i < 420; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 18 + rand() * 68;
    aCtx.strokeStyle = rand() > 0.5 ? 'rgba(180, 195, 215, 0.08)' : 'rgba(16, 20, 26, 0.14)';
    aCtx.lineWidth = 1;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + len, y + (rand() - 0.5) * 1.5);
    aCtx.stroke();
  }

  // Slight bronze/rust patina flecks
  for (let i = 0; i < 55; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const r = 1.5 + rand() * 4;
    aCtx.fillStyle = 'rgba(128, 78, 42, 0.09)';
    aCtx.beginPath();
    aCtx.arc(px, py, r, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Rivet band along top and bottom edge
  for (let x = 16; x < size; x += 32) {
    for (const y of [16, size - 16]) {
      aCtx.fillStyle = 'rgba(20, 24, 30, 0.55)';
      aCtx.beginPath();
      aCtx.arc(x + 1, y + 1, 5, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.fillStyle = 'rgba(148, 162, 180, 0.45)';
      aCtx.beginPath();
      aCtx.arc(x, y, 4.2, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = '#e8e8e8';
      bCtx.beginPath();
      bCtx.arc(x, y, 4.5, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  return {
    metalAlbedo: finalizeTexture(albedoC, true, 1, 1, maxAnisotropy),
    metalBump: finalizeTexture(bumpC, false, 1, 1, maxAnisotropy),
  };
}

function createBrassTexture(maxAnisotropy: number) {
  const size = 128;
  const rand = seededRandom(9941);
  const [c, ctx] = makeCanvas(size);

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#e3be68');
  grad.addColorStop(0.45, '#be8f3a');
  grad.addColorStop(1, '#d8b25a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 180; i++) {
    ctx.strokeStyle = rand() > 0.5 ? 'rgba(255,244,205,0.12)' : 'rgba(92,58,14,0.14)';
    const y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + (rand() - 0.5) * 3);
    ctx.stroke();
  }

  return finalizeTexture(c, true, 1, 1, maxAnisotropy);
}

function createGroundTextures(maxAnisotropy: number) {
  const size = 512;
  const rand = seededRandom(1777);
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);

  // Warm sun-baked citadel sandstone & olive moss base
  aCtx.fillStyle = '#8b7b63';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, size, size);

  const grid = 8;
  const cell = size / grid;
  for (let y = 0; y < grid; y++) {
    const off = (y % 2) * (cell * 0.5);
    for (let x = -1; x <= grid; x++) {
      const px = x * cell + off + 2;
      const py = y * cell + 2;
      const w = cell - 4;
      const h = cell - 4;
      const rVar = Math.floor((rand() - 0.5) * 28);
      const isMossy = rand() > 0.72;
      if (isMossy) {
        aCtx.fillStyle = `rgb(${108 + rVar * 0.5}, ${126 + rVar * 0.6}, ${82 + rVar * 0.4})`;
      } else {
        aCtx.fillStyle = `rgb(${156 + rVar}, ${138 + rVar * 0.88}, ${108 + rVar * 0.75})`;
      }
      aCtx.fillRect(px, py, w, h);

      aCtx.strokeStyle = 'rgba(255, 240, 208, 0.14)';
      aCtx.lineWidth = 1.5;
      aCtx.strokeRect(px + 1, py + 1, w - 2, h - 2);

      // Grit / pebble dots
      for (let i = 0; i < 16; i++) {
        aCtx.fillStyle = rand() > 0.5 ? 'rgba(65,54,38,0.18)' : 'rgba(235,220,192,0.16)';
        aCtx.fillRect(px + rand() * w, py + rand() * h, 2, 2);
      }

      const bShade = 155 + Math.floor((rand() - 0.5) * 44);
      bCtx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
      bCtx.fillRect(px + 1, py + 1, w - 2, h - 2);
    }
  }

  return {
    groundAlbedo: finalizeTexture(albedoC, true, 4, 4, maxAnisotropy),
    groundBump: finalizeTexture(bumpC, false, 4, 4, maxAnisotropy),
  };
}

function createCliffTextures(maxAnisotropy: number) {
  const size = 256;
  const rand = seededRandom(6521);
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);

  aCtx.fillStyle = '#534942';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#606060';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 18; i++) {
    const y = (i / 18) * size;
    const h = 10 + rand() * 16;
    const tone = 68 + Math.floor(rand() * 44);
    aCtx.fillStyle = `rgb(${tone + 8}, ${tone + 2}, ${tone - 5})`;
    aCtx.fillRect(0, y, size, h);
    bCtx.fillStyle = `rgb(${tone + 60}, ${tone + 60}, ${tone + 60})`;
    bCtx.fillRect(0, y, size, h);
  }

  // Cracks
  for (let i = 0; i < 36; i++) {
    const sx = rand() * size;
    const sy = rand() * size;
    aCtx.strokeStyle = 'rgba(24, 18, 15, 0.35)';
    aCtx.lineWidth = 1.5;
    aCtx.beginPath();
    aCtx.moveTo(sx, sy);
    aCtx.lineTo(sx + (rand() - 0.5) * 42, sy + 20 + rand() * 45);
    aCtx.stroke();
  }

  return {
    cliffAlbedo: finalizeTexture(albedoC, true, 3, 1, maxAnisotropy),
    cliffBump: finalizeTexture(bumpC, false, 3, 1, maxAnisotropy),
  };
}

function createWaterBumpTexture(maxAnisotropy: number) {
  const size = 256;
  const rand = seededRandom(2027);
  const [c, ctx] = makeCanvas(size);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Seamless overlapping wave crests
  for (let i = 0; i < 140; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rx = 18 + rand() * 34;
    const ry = 6 + rand() * 12;
    const bright = rand() > 0.45 ? 215 : 42;
    const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, rx);
    grad.addColorStop(0, `rgba(${bright},${bright},${bright},0.35)`);
    grad.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = grad;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        ctx.save();
        ctx.translate(cx + ox, cy + oy);
        ctx.scale(1, ry / rx);
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  return finalizeTexture(c, false, 16, 16, maxAnisotropy);
}

function createCrateTexture(maxAnisotropy: number) {
  const size = 256;
  const [c, ctx] = makeCanvas(size);

  ctx.fillStyle = '#9a6331';
  ctx.fillRect(0, 0, size, size);

  // Horizontal planks
  for (let i = 0; i < 4; i++) {
    const y = i * 64;
    ctx.fillStyle = i % 2 === 0 ? '#a96e38' : '#905b2c';
    ctx.fillRect(0, y, size, 62);
    ctx.fillStyle = '#4a2a12';
    ctx.fillRect(0, y + 62, size, 2);
  }

  // Diagonal cross brace
  ctx.strokeStyle = '#6f431d';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.moveTo(22, 22);
  ctx.lineTo(size - 22, size - 22);
  ctx.moveTo(size - 22, 22);
  ctx.lineTo(22, size - 22);
  ctx.stroke();

  // Outer timber frame
  ctx.strokeStyle = '#5c3415';
  ctx.lineWidth = 26;
  ctx.strokeRect(13, 13, size - 26, size - 26);

  // Iron corner rivets
  ctx.fillStyle = '#383f4a';
  const corners = [
    [0, 0],
    [size - 34, 0],
    [0, size - 34],
    [size - 34, size - 34],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillRect(cx, cy, 34, 34);
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(cx + 17, cy + 17, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#383f4a';
  }

  return finalizeTexture(c, true, 1, 1, maxAnisotropy);
}

function createContactShadowTexture(maxAnisotropy: number) {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(15, 10, 8, 0.62)');
  grad.addColorStop(0.58, 'rgba(15, 10, 8, 0.30)');
  grad.addColorStop(1, 'rgba(15, 10, 8, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return finalizeTexture(c, true, 1, 1, maxAnisotropy, THREE.ClampToEdgeWrapping);
}

function createSparkTexture(maxAnisotropy: number) {
  const size = 128;
  const [c, ctx] = makeCanvas(size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 240, 1)');
  grad.addColorStop(0.28, 'rgba(255, 210, 96, 0.92)');
  grad.addColorStop(0.62, 'rgba(255, 110, 28, 0.45)');
  grad.addColorStop(1, 'rgba(255, 70, 10, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return finalizeTexture(c, true, 1, 1, maxAnisotropy, THREE.ClampToEdgeWrapping);
}

function createSmokeTexture(maxAnisotropy: number) {
  const size = 128;
  const rand = seededRandom(5519);
  const [c, ctx] = makeCanvas(size);
  ctx.clearRect(0, 0, size, size);
  for (let i = 0; i < 6; i++) {
    const cx = size * 0.5 + (rand() - 0.5) * 26;
    const cy = size * 0.5 + (rand() - 0.5) * 26;
    const r = 28 + rand() * 18;
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    grad.addColorStop(0, 'rgba(235, 232, 226, 0.65)');
    grad.addColorStop(0.6, 'rgba(182, 178, 172, 0.28)');
    grad.addColorStop(1, 'rgba(140, 136, 132, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  return finalizeTexture(c, true, 1, 1, maxAnisotropy, THREE.ClampToEdgeWrapping);
}

export function createCannonTextures(maxAnisotropy: number): CannonTextureSet {
  const stone = createStoneTextures(maxAnisotropy);
  const wood = createWoodTextures(maxAnisotropy);
  const metal = createMetalTextures(maxAnisotropy);
  const brassAlbedo = createBrassTexture(maxAnisotropy);
  const ground = createGroundTextures(maxAnisotropy);
  const cliff = createCliffTextures(maxAnisotropy);
  const waterBump = createWaterBumpTexture(maxAnisotropy);
  const crateAlbedo = createCrateTexture(maxAnisotropy);
  const contactShadow = createContactShadowTexture(maxAnisotropy);
  const spark = createSparkTexture(maxAnisotropy);
  const smoke = createSmokeTexture(maxAnisotropy);

  const all: THREE.Texture[] = [
    stone.stoneAlbedo,
    stone.stoneBump,
    stone.stoneRoughness,
    wood.woodAlbedo,
    wood.woodBump,
    metal.metalAlbedo,
    metal.metalBump,
    brassAlbedo,
    ground.groundAlbedo,
    ground.groundBump,
    cliff.cliffAlbedo,
    cliff.cliffBump,
    waterBump,
    crateAlbedo,
    contactShadow,
    spark,
    smoke,
  ];

  return {
    ...stone,
    ...wood,
    ...metal,
    brassAlbedo,
    ...ground,
    ...cliff,
    waterBump,
    crateAlbedo,
    contactShadow,
    spark,
    smoke,
    dispose: () => {
      for (const tex of all) {
        tex.dispose();
      }
    },
  };
}
