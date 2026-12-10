export interface StageBackdrop {
  top: string;
  mid?: string;
  bottom: string;
  glow?: string;
  gridColor?: string;
  gridStep?: number;
}

export interface StageFrame {
  cssW: number;
  cssH: number;
  dpr: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  /** Visible world bounds in logical arena coordinates — extend backgrounds to these bounds for zero seams. */
  visibleLeft: number;
  visibleTop: number;
  visibleRight: number;
  visibleBottom: number;
  visibleW: number;
  visibleH: number;
}

/**
 * Keeps the backing bitmap synchronized with the rendered full-viewport canvas CSS size.
 */
export function syncCanvasBitmap(canvas: HTMLCanvasElement): {
  cssW: number;
  cssH: number;
  dpr: number;
} {
  const cssW = Math.max(1, Math.round(canvas.clientWidth || canvas.width || 640));
  const cssH = Math.max(1, Math.round(canvas.clientHeight || canvas.height || 480));
  const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  return { cssW, cssH, dpr };
}

/**
 * Fills the entire viewport canvas and sets up centered contain-scaled logical arena coordinates,
 * returning visible world bounds so games can paint skies/floors/arenas edge-to-edge cleanly.
 */
export function beginFullStage(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  arenaW: number,
  arenaH: number,
  backdrop?: StageBackdrop | string,
): StageFrame {
  const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (typeof backdrop === 'string') {
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, cssW, cssH);
  } else if (backdrop) {
    const grad = ctx.createLinearGradient(0, 0, 0, cssH);
    grad.addColorStop(0, backdrop.top);
    if (backdrop.mid) grad.addColorStop(0.5, backdrop.mid);
    grad.addColorStop(1, backdrop.bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cssW, cssH);

    if (backdrop.glow) {
      const rg = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.48,
        Math.min(cssW, cssH) * 0.04,
        cssW * 0.5,
        cssH * 0.48,
        Math.max(cssW, cssH) * 0.62,
      );
      rg.addColorStop(0, backdrop.glow);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, cssW, cssH);
    }

    if (backdrop.gridColor) {
      const step = backdrop.gridStep ?? 44;
      ctx.strokeStyle = backdrop.gridColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = (cssW % step) * 0.5; x < cssW; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, cssH);
      }
      for (let y = (cssH % step) * 0.5; y < cssH; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(cssW, y);
      }
      ctx.stroke();
    }
  }

  const scale = Math.min(cssW / arenaW, cssH / arenaH);
  const offsetX = (cssW - arenaW * scale) * 0.5;
  const offsetY = (cssH - arenaH * scale) * 0.5;

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  const visibleLeft = -offsetX / scale;
  const visibleTop = -offsetY / scale;
  const visibleRight = (cssW - offsetX) / scale;
  const visibleBottom = (cssH - offsetY) / scale;

  return {
    cssW,
    cssH,
    dpr,
    scale,
    offsetX,
    offsetY,
    visibleLeft,
    visibleTop,
    visibleRight,
    visibleBottom,
    visibleW: visibleRight - visibleLeft,
    visibleH: visibleBottom - visibleTop,
  };
}

export function endFullStage(ctx: CanvasRenderingContext2D): void {
  ctx.restore();
}

/**
 * Converts client pointer coordinates to logical arena coordinates accounting for full-stage scaling.
 */
export function clientToArena(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
  arenaW: number,
  arenaH: number,
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, rect.width);
  const h = Math.max(1, rect.height);
  const scale = Math.min(w / arenaW, h / arenaH);
  const offsetX = (w - arenaW * scale) * 0.5;
  const offsetY = (h - arenaH * scale) * 0.5;
  return {
    x: (clientX - rect.left - offsetX) / scale,
    y: (clientY - rect.top - offsetY) / scale,
  };
}
