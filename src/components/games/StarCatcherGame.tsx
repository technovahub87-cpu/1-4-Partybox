import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Sparkles, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type SkyObjectKind = 'star' | 'comet' | 'magnet' | 'meteor';

interface FallingSkyObj {
  id: number;
  kind: SkyObjectKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  radius: number;
  trail: Array<{ x: number; y: number }>;
}

interface CatcherPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  dashTimer: number;
  dashCooldown: number;
  magnetTimer: number;
  stunTimer: number;
  score: number;
  starsCaught: number;
  cometsCaught: number;
  combo: number;
  maxCombo: number;
  trail: Array<{ x: number; y: number }>;
}

const ARENA_W = 880;
const ARENA_H = 580;
const MATCH_DURATION = 45;
const FEVER_THRESHOLD = 10;
const RAIL_Y = ARENA_H - 64;

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 10;
  let padTop = 8;
  let padBot = cssW >= 640 ? 124 : 114;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 244);
    const wingH = Math.max(1, cssH - 16);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 122 : 114;
    const bandW = Math.max(1, cssW - 20);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 320 && sWing >= sBand) {
      padSide = cssW >= 640 ? 124 : 114;
      padTop = 8;
      padBot = 8;
    } else {
      padSide = 10;
      padTop = bandTop;
      padBot = bandTop;
    }
  }
  const availW = Math.max(1, cssW - padSide * 2);
  const availH = Math.max(1, cssH - padTop - padBot);
  const scaleView = Math.min(availW / ARENA_W, availH / ARENA_H);
  const offsetX = padSide + (availW - ARENA_W * scaleView) * 0.5;
  const offsetY = padTop + (availH - ARENA_H * scaleView) * 0.5;
  return { scaleView, offsetX, offsetY };
}

function tracePolygonPath(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number
) {
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, bottom);
  ctx.lineTo(left, bottom);
  ctx.closePath();
}

export const StarCatcherGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [countdownText, setCountdownText] = useState<string>('3');
  const [timeLeft, setTimeLeft] = useState<number>(MATCH_DURATION);
  const [isFeverHud, setIsFeverHud] = useState(false);
  const [hudPlayers, setHudPlayers] = useState<CatcherPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, number>>({});
  const padOriginRef = useRef<Record<number, { x: number; pointerId: number } | null>>({});
  const padDashQueueRef = useRef<Record<number, boolean>>({});
  const canvasPointerXRef = useRef<{ active: boolean; x: number }>({ active: false, x: ARENA_W / 2 });

  const togglePause = useCallback(() => {
    if (resultRef.current) return;
    soundEngine.playClick();
    setIsPaused((prev) => {
      const next = !prev;
      isPausedRef.current = next;
      return next;
    });
  }, []);

  const resumeMatch = useCallback(() => {
    soundEngine.playClick();
    isPausedRef.current = false;
    setIsPaused(false);
  }, []);

  const handleRestart = useCallback(() => {
    soundEngine.playClick();
    isPausedRef.current = false;
    setIsPaused(false);
    setResult(null);
    setIsFeverHud(false);
    setCountdownText('3');
    setTimeLeft(MATCH_DURATION);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const total = playerCount === 1 ? 2 : playerCount;
    const players: CatcherPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const startX = ((idx + 1) / (total + 1)) * ARENA_W;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: startX,
        y: RAIL_Y + (idx % 2 === 0 ? 0 : -14),
        vx: 0,
        dashTimer: 0,
        dashCooldown: 0,
        magnetTimer: 0,
        stunTimer: 0,
        score: 0,
        starsCaught: 0,
        cometsCaught: 0,
        combo: 0,
        maxCombo: 1,
        trail: [],
      };
    });

    const skyObjects: FallingSkyObj[] = [];
    let nextObjId = 1;
    let spawnTimer = 0.25;
    let feverTriggered = false;
    let screenShake = 0;

    const bgStars = Array.from({ length: 76 }, (_, i) => ({
      x: ((i * 197) % (ARENA_W - 20)) + 10,
      y: ((i * 83) % (ARENA_H - 120)) + 12,
      r: 1.1 + (i % 3) * 0.9,
      phase: i * 0.65,
    }));

    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      maxLife: number;
      size: number;
      star: boolean;
    }> = [];
    const shockwaves: Array<{ x: number; y: number; r: number; maxR: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number; scale: number }> = [];

    let countdownTimer = 1.9;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p, trail: [] })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 18, withStars = true) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 120) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 80 + Math.random() * 250;
        const life = 0.42 + Math.random() * 0.36;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life,
          maxLife: life,
          size: 3.5 + Math.random() * 4.6,
          star: withStars && i % 2 === 0,
        });
      }
    };

    const spawnRing = (x: number, y: number, color: string, maxR = 92) => {
      if (shockwaves.length >= 20) shockwaves.shift();
      shockwaves.push({ x, y, r: 12, maxR, color, life: 0.36 });
    };

    const triggerDash = (p: CatcherPlayer) => {
      if (p.dashCooldown > 0 || p.stunTimer > 0) return;
      p.dashTimer = 0.26;
      p.dashCooldown = 0.95;
      soundEngine.playDash();
      spawnBurst(p.x, p.y, p.color, 12, true);
      spawnRing(p.x, p.y, p.color, 68);
    };

    const clientToSafeArenaX = (clientX: number) => {
      const rect = canvas.getBoundingClientRect();
      const { scaleView, offsetX } = computeSafeStage(rect.width, rect.height, playerCount);
      return (clientX - rect.left - offsetX) / scaleView;
    };

    const keyDown = (e: KeyboardEvent) => {
      const low = e.key.toLowerCase();
      if ((low === 'escape' || low === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      keysHeldRef.current.add(e.code);
      if (e.repeat || isPausedRef.current || finished || countdownTimer > 0) return;
      const code = e.code;
      if (code === 'Space') {
        e.preventDefault();
        const p1 = players.find((p) => p.id === 1 && !p.isAi);
        if (p1) triggerDash(p1);
      } else if (code === 'Enter') {
        e.preventDefault();
        const p2 = players.find((p) => p.id === 2 && !p.isAi);
        if (p2) triggerDash(p2);
      } else if (code === 'KeyU') {
        const p3 = players.find((p) => p.id === 3 && !p.isAi);
        if (p3) triggerDash(p3);
      } else if (code === 'KeyR') {
        const p4 = players.find((p) => p.id === 4 && !p.isAi);
        if (p4) triggerDash(p4);
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (playerCount !== 1 || countdownTimer > 0 || isPausedRef.current || finished) return;
      soundEngine.unlockNow();
      canvasPointerXRef.current = { active: true, x: clientToSafeArenaX(e.clientX) };
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      if (!canvasPointerXRef.current.active || playerCount !== 1) return;
      canvasPointerXRef.current.x = clientToSafeArenaX(e.clientX);
    };

    const onCanvasPointerUp = () => {
      canvasPointerXRef.current.active = false;
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointermove', onCanvasPointerMove);
    window.addEventListener('pointerup', onCanvasPointerUp);
    window.addEventListener('pointercancel', onCanvasPointerUp);

    const drawStarPoly = (cx: number, cy: number, outerR: number, innerR: number, pts = 5) => {
      ctx.beginPath();
      for (let i = 0; i < pts * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / pts - Math.PI / 2;
        if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.closePath();
    };

    const drawSkyObj = (obj: FallingSkyObj) => {
      if (obj.trail.length > 1) {
        const tCol =
          obj.kind === 'comet'
            ? '#38BDF8'
            : obj.kind === 'magnet'
            ? '#E879F9'
            : obj.kind === 'meteor'
            ? '#F97316'
            : '#FDE047';
        for (let i = 0; i < obj.trail.length - 1; i++) {
          ctx.strokeStyle = tCol;
          ctx.globalAlpha = ((i + 1) / obj.trail.length) * 0.56;
          ctx.lineWidth = (i + 1) * 2.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(obj.trail[i].x, obj.trail[i].y);
          ctx.lineTo(obj.trail[i + 1].x, obj.trail[i + 1].y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      ctx.save();
      ctx.translate(obj.x, obj.y);
      ctx.rotate(obj.rot);
      ctx.scale(1.42, 1.42);

      if (obj.kind === 'star' || obj.kind === 'comet') {
        const isComet = obj.kind === 'comet';
        const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, obj.radius * 1.5);
        aura.addColorStop(0, isComet ? 'rgba(56, 189, 248, 0.56)' : 'rgba(250, 204, 21, 0.52)');
        aura.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, obj.radius * 1.5, 0, Math.PI * 2);
        ctx.fill();

        if (isComet) {
          ctx.strokeStyle = '#7DD3FC';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.ellipse(0, 0, obj.radius * 1.25, obj.radius * 0.45, 0.4, 0, Math.PI * 2);
          ctx.stroke();
        }

        const sg = ctx.createRadialGradient(-4, -4, 2, 0, 0, obj.radius);
        sg.addColorStop(0, '#FFFFFF');
        sg.addColorStop(0.5, isComet ? '#38BDF8' : '#FACC15');
        sg.addColorStop(1, isComet ? '#0369A1' : '#B45309');
        ctx.fillStyle = sg;
        drawStarPoly(0, 0, obj.radius, obj.radius * 0.48, isComet ? 6 : 5);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(-4, -4, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (obj.kind === 'magnet') {
        const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, obj.radius * 1.55);
        aura.addColorStop(0, 'rgba(232, 121, 249, 0.58)');
        aura.addColorStop(1, 'rgba(232, 121, 249, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, obj.radius * 1.55, 0, Math.PI * 2);
        ctx.fill();

        const uGrad = ctx.createLinearGradient(-15, -14, 15, 14);
        uGrad.addColorStop(0, '#F43F5E');
        uGrad.addColorStop(0.5, '#D946EF');
        uGrad.addColorStop(1, '#701A75');

        ctx.fillStyle = uGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 2, 16, Math.PI, 0, false);
        ctx.lineTo(16, 13);
        ctx.lineTo(8, 13);
        ctx.lineTo(8, 2);
        ctx.arc(0, 2, 8, 0, Math.PI, true);
        ctx.lineTo(-8, 13);
        ctx.lineTo(-16, 13);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        for (const sx of [-16, 8]) {
          ctx.beginPath();
          ctx.moveTo(sx, 7);
          ctx.lineTo(sx + 8, 7);
          ctx.lineTo(sx + 8, 14);
          ctx.quadraticCurveTo(sx + 4, 16, sx, 14);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      } else {
        const flameAura = ctx.createRadialGradient(0, 0, 4, 0, 0, obj.radius * 1.45);
        flameAura.addColorStop(0, 'rgba(249, 115, 22, 0.65)');
        flameAura.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = flameAura;
        ctx.beginPath();
        ctx.arc(0, 0, obj.radius * 1.45, 0, Math.PI * 2);
        ctx.fill();

        const rg = ctx.createRadialGradient(-5, -5, 2, 0, 0, obj.radius);
        rg.addColorStop(0, '#FDE047');
        rg.addColorStop(0.35, '#EF4444');
        rg.addColorStop(0.75, '#7F1D1D');
        rg.addColorStop(1, '#1E293B');
        ctx.fillStyle = rg;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = obj.radius * (i % 2 === 0 ? 1.1 : 0.72);
          const a = (i * Math.PI) / 5;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.stroke();

        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(-4, -3, 4.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const drawVessel = (p: CatcherPlayer) => {
      if (p.trail.length > 1) {
        for (let i = 0; i < p.trail.length - 1; i++) {
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = ((i + 1) / p.trail.length) * (p.dashTimer > 0 ? 0.7 : 0.34);
          ctx.lineWidth = 7 + i * 1.8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.trail[i].x, p.trail[i].y + 8);
          ctx.lineTo(p.trail[i + 1].x, p.trail[i + 1].y + 8);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1.85, 1.85);
      if (p.stunTimer > 0) {
        ctx.globalAlpha = 0.65;
        ctx.rotate(Math.sin(elapsed * 28) * 0.18);
      } else {
        ctx.rotate(Math.max(-0.16, Math.min(0.16, p.vx * 0.00032)));
      }

      if (p.magnetTimer > 0) {
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.88)';
        ctx.lineWidth = 2.8;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, 56 + Math.sin(elapsed * 10) * 4, elapsed * 3, elapsed * 3 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      for (const tx of [-22, 22]) {
        ctx.fillStyle = p.dashTimer > 0 ? '#FEF08A' : '#38BDF8';
        ctx.beginPath();
        ctx.moveTo(tx - 7, 17);
        ctx.lineTo(tx, 34 + Math.sin(elapsed * 30 + tx) * 4 + (p.dashTimer > 0 ? 12 : 0));
        ctx.lineTo(tx + 7, 17);
        ctx.closePath();
        ctx.fill();
      }

      // Swept Star-Skiff Collector Wings & Nacelles
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dir * 30, -4);
        ctx.lineTo(dir * 62, -17);
        ctx.lineTo(dir * 52, 10);
        ctx.lineTo(dir * 26, 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Glass Star-Pilot Canopy Bubble beneath Rim
      const domeGrad = ctx.createRadialGradient(-4, -18, 2, 0, -14, 22);
      domeGrad.addColorStop(0, '#E0F2FE');
      domeGrad.addColorStop(0.6, '#38BDF8');
      domeGrad.addColorStop(1, '#0C4A6E');
      ctx.fillStyle = domeGrad;
      ctx.beginPath();
      ctx.moveTo(-18, -14);
      ctx.quadraticCurveTo(0, -34, 18, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const vg = ctx.createLinearGradient(-48, -18, 48, 22);
      vg.addColorStop(0, '#FFFFFF');
      vg.addColorStop(0.28, p.color);
      vg.addColorStop(1, '#0F172A');
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.moveTo(-48, -14);
      ctx.quadraticCurveTo(0, -8, 48, -14);
      ctx.bezierCurveTo(46, 2, 36, 18, 26, 20);
      ctx.quadraticCurveTo(0, 24, -26, 20);
      ctx.bezierCurveTo(-36, 18, -46, 2, -48, -14);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.8;
      ctx.stroke();

      const rim = ctx.createLinearGradient(-44, -22, 44, -10);
      rim.addColorStop(0, '#FEF08A');
      rim.addColorStop(0.5, '#FACC15');
      rim.addColorStop(1, '#D97706');
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.ellipse(0, -15, 44, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.2;
      ctx.font = '900 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = p.isAi ? 'AI' : `P${p.id}`;
      ctx.strokeText(label, 0, 5);
      ctx.fillText(label, 0, 5);

      ctx.restore();
    };

    const renderScene = () => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#07051A';
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scaleView, scaleView);
      if (screenShake > 0) {
        const mag = screenShake * 11;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const vl = -offsetX / scaleView;
      const vt = -offsetY / scaleView;
      const vr = (cssW - offsetX) / scaleView;
      const vb = (cssH - offsetY) / scaleView;
      const isFinalTen = remaining <= FEVER_THRESHOLD && countdownTimer <= 0;

      const sky = ctx.createLinearGradient(0, vt, 0, vb);
      sky.addColorStop(0, '#07051A');
      sky.addColorStop(0.55, isFinalTen ? '#3B0764' : '#171342');
      sky.addColorStop(1, isFinalTen ? '#701A75' : '#2E1065');
      ctx.fillStyle = sky;
      tracePolygonPath(ctx, vl - 40, vt - 40, vr + 40, vb + 40);
      ctx.fill();

      // Ringed Cosmic Planet in upper-left sky for vertical depth
      ctx.save();
      ctx.translate(ARENA_W * 0.16, 108);
      const plGrad = ctx.createRadialGradient(-16, -16, 6, 0, 0, 48);
      plGrad.addColorStop(0, '#A855F7');
      plGrad.addColorStop(0.65, '#4C1D95');
      plGrad.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = plGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(216, 180, 254, 0.45)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, 4, 72, 18, -0.22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const aurora = ctx.createLinearGradient(vl, 50, vr, 280);
      aurora.addColorStop(0, isFinalTen ? 'rgba(250, 204, 21, 0.16)' : 'rgba(56, 189, 248, 0.12)');
      aurora.addColorStop(0.5, isFinalTen ? 'rgba(236, 72, 153, 0.28)' : 'rgba(168, 85, 247, 0.20)');
      aurora.addColorStop(1, 'rgba(244, 63, 94, 0.12)');
      ctx.fillStyle = aurora;
      ctx.beginPath();
      ctx.moveTo(vl - 40, 140 + Math.sin(elapsed) * 18);
      ctx.bezierCurveTo(280, 35, 620, 255, vr + 40, 110 + Math.cos(elapsed) * 18);
      ctx.lineTo(vr + 40, 275);
      ctx.bezierCurveTo(600, 335, 300, 155, vl - 40, 240);
      ctx.closePath();
      ctx.fill();

      for (const s of bgStars) {
        const alpha = 0.35 + 0.65 * Math.abs(Math.sin(elapsed * 2.2 + s.phase));
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#0B0822';
      ctx.beginPath();
      ctx.moveTo(vl - 40, vb + 40);
      ctx.lineTo(vl - 40, ARENA_H - 76);
      ctx.lineTo(150, ARENA_H - 140);
      ctx.lineTo(310, ARENA_H - 86);
      ctx.lineTo(470, ARENA_H - 156);
      ctx.lineTo(650, ARENA_H - 92);
      ctx.lineTo(790, ARENA_H - 138);
      ctx.lineTo(vr + 40, ARENA_H - 78);
      ctx.lineTo(vr + 40, vb + 40);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = isFinalTen ? 'rgba(253, 224, 71, 0.5)' : 'rgba(125, 211, 252, 0.38)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(vl + 20, RAIL_Y + 24);
      ctx.quadraticCurveTo(ARENA_W * 0.5, RAIL_Y + 28, vr - 20, RAIL_Y + 24);
      ctx.stroke();

      if (isFinalTen) {
        ctx.save();
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        const fText = 'STARLIGHT FEVER · 2X POINTS!';
        ctx.strokeText(fText, ARENA_W * 0.5, 34);
        ctx.fillStyle = '#FEF08A';
        ctx.fillText(fText, ARENA_W * 0.5, 34);
        ctx.restore();
      }

      skyObjects.forEach(drawSkyObj);

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2.4);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4.8;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      players.forEach(drawVessel);

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (pt.star) {
          for (let i = 0; i < 8; i++) {
            const rad = i % 2 === 0 ? pt.size * 1.45 : pt.size * 0.55;
            const ang = (i * Math.PI) / 4;
            if (i === 0) ctx.moveTo(pt.x + Math.cos(ang) * rad, pt.y + Math.sin(ang) * rad);
            else ctx.lineTo(pt.x + Math.cos(ang) * rad, pt.y + Math.sin(ang) * rad);
          }
          ctx.closePath();
        } else {
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.5);
        ctx.translate(c.x, c.y);
        ctx.scale(c.scale, c.scale);
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, 0, 0);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, 0, 0);
        ctx.restore();
      }

      ctx.restore();
    };

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      const is2v2 = selectedMode === '2v2';
      let headline = '';
      let subline = '';
      let entries = players.map((p) => ({
        slotId: p.id,
        name: p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `${p.score} pts · ${p.starsCaught} stars`,
        numericScore: p.score,
        isWinner: false,
      }));
      let winningHumanIds: Array<1 | 2 | 3 | 4> = [];

      if (is2v2) {
        const teamA = (players[0]?.score ?? 0) + (players[2]?.score ?? 0);
        const teamB = (players[1]?.score ?? 0) + (players[3]?.score ?? 0);
        const aWins = teamA >= teamB;
        const bWins = teamB >= teamA;
        headline =
          teamA === teamB
            ? '2v2 Cosmic Draw!'
            : aWins
            ? 'Team A (P1 + P3) Rules the Skies!'
            : 'Team B (P2 + P4) Rules the Skies!';
        subline = `Team A ${teamA} pts vs Team B ${teamB} pts`;
        entries = entries.map((e) => {
          const isA = e.slotId === 1 || e.slotId === 3;
          return { ...e, isWinner: isA ? aWins : bWins };
        });
        winningHumanIds = entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId);
      } else {
        const topScore = Math.max(...players.map((p) => p.score));
        const winners = players.filter((p) => p.score === topScore);
        entries = entries.map((e) => ({ ...e, isWinner: e.numericScore === topScore }));
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        headline =
          winners.length > 1 ? 'Co-Starlight Champions!' : `${winners[0].name} Owns the Cosmos!`;
        subline = `${topScore} pts · ${winners[0].starsCaught} stars caught`;
      }

      const totalStars = players.reduce((acc, p) => acc + p.starsCaught, 0);
      const totalComets = players.reduce((acc, p) => acc + p.cometsCaught, 0);
      const peakCombo = Math.max(...players.map((p) => p.maxCombo), 1);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Stars Caught: ${totalStars}`,
          `Comets Snagged: ${totalComets}`,
          `Peak Multiplier: x${peakCombo}`,
        ],
        winningHumanIds,
        entries,
      };
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        elapsed += dt;
        if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 2.4);

        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 11);
          sw.life -= dt;
          if (sw.life <= 0) shockwaves.splice(i, 1);
        }

        for (let i = callouts.length - 1; i >= 0; i--) {
          callouts[i].y -= 30 * dt;
          callouts[i].life -= dt;
          if (callouts[i].life <= 0) callouts.splice(i, 1);
        }

        if (countdownTimer > 0) {
          countdownTimer -= dt;
          const step = Math.ceil(countdownTimer * 1.45);
          if (step !== lastCountdown && step >= 1 && step <= 3) {
            lastCountdown = step;
            setCountdownText(String(step));
            soundEngine.playCountdownTick(false);
          }
          if (countdownTimer <= 0) {
            setCountdownText('GO!');
            soundEngine.playCountdownTick(true);
            if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          const isFinalTen = remaining <= FEVER_THRESHOLD;
          const feverMult = isFinalTen ? 2 : 1;

          if (isFinalTen && !feverTriggered) {
            feverTriggered = true;
            setIsFeverHud(true);
            screenShake = 0.55;
            soundEngine.playFrenzyAlert();
            spawnRing(ARENA_W * 0.5, ARENA_H * 0.45, '#FACC15', 340);
            callouts.push({
              x: ARENA_W * 0.5,
              y: ARENA_H * 0.36,
              text: 'METEOR SHOWER FEVER · 2X!',
              color: '#FDE047',
              life: 1.5,
              scale: 1.38,
            });
          }

          spawnTimer -= dt;
          if (spawnTimer <= 0) {
            spawnTimer = isFinalTen ? 0.24 : 0.4;
            const roll = Math.random();
            let kind: SkyObjectKind = 'star';
            let radius = 23;
            let vy = (isFinalTen ? 255 : 225) + Math.random() * 95;
            let vx = (Math.random() - 0.5) * 85;
            if (roll < 0.16) {
              kind = 'meteor';
              radius = 24;
              vy = (isFinalTen ? 280 : 250) + Math.random() * 110;
            } else if (roll < 0.26) {
              kind = 'magnet';
              radius = 21;
              vy = 215;
            } else if (roll < (isFinalTen ? 0.54 : 0.42)) {
              kind = 'comet';
              radius = 25;
              vy = 305 + Math.random() * 85;
              vx = (Math.random() - 0.5) * 165;
            }

            if (skyObjects.length >= 30) skyObjects.shift();
            skyObjects.push({
              id: nextObjId++,
              kind,
              x: 68 + Math.random() * (ARENA_W - 136),
              y: -32,
              vx,
              vy,
              rot: Math.random() * Math.PI * 2,
              vRot: (Math.random() - 0.5) * 3.8,
              radius,
              trail: [],
            });
          }

          const keys = keysHeldRef.current;

          players.forEach((p) => {
            if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
            if (p.dashTimer > 0) p.dashTimer = Math.max(0, p.dashTimer - dt);
            if (p.magnetTimer > 0) p.magnetTimer = Math.max(0, p.magnetTimer - dt);
            if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);

            if (padDashQueueRef.current[p.id]) {
              padDashQueueRef.current[p.id] = false;
              triggerDash(p);
            }

            let ix = 0;

            if (p.isAi) {
              let bestTarget: FallingSkyObj | null = null;
              let bestVal = -Infinity;
              for (const obj of skyObjects) {
                if (obj.kind === 'meteor') continue;
                const val =
                  (obj.kind === 'comet' ? 190 : obj.kind === 'magnet' ? 155 : 95) -
                  Math.abs(obj.x - p.x) * 0.45 -
                  Math.abs(p.y - obj.y) * 0.24;
                if (val > bestVal) {
                  bestVal = val;
                  bestTarget = obj;
                }
              }
              if (bestTarget) {
                ix = Math.sign(bestTarget.x - p.x) * (Math.abs(bestTarget.x - p.x) > 10 ? 1 : 0);
                if (Math.abs(bestTarget.x - p.x) > 155 && bestTarget.y > p.y - 160 && p.dashCooldown <= 0) {
                  triggerDash(p);
                }
              }
              for (const m of skyObjects) {
                if (m.kind === 'meteor' && m.y > p.y - 145 && m.y < p.y + 18 && Math.abs(m.x - p.x) < 66) {
                  ix = p.x >= m.x ? 1 : -1;
                  if (p.dashCooldown <= 0) triggerDash(p);
                }
              }
            } else if (playerCount === 1 && canvasPointerXRef.current.active) {
              const dx = canvasPointerXRef.current.x - p.x;
              if (Math.abs(dx) > 6) ix = Math.max(-1, Math.min(1, dx / 40));
            } else {
              ix += padSteerRef.current[p.id] ?? 0;
              if (p.id === 1) {
                if (keys.has('KeyA') || (playerCount === 1 && keys.has('ArrowLeft'))) ix -= 1;
                if (keys.has('KeyD') || (playerCount === 1 && keys.has('ArrowRight'))) ix += 1;
              } else if (p.id === 2) {
                if (keys.has('ArrowLeft')) ix -= 1;
                if (keys.has('ArrowRight')) ix += 1;
              } else if (p.id === 3) {
                if (keys.has('KeyJ')) ix -= 1;
                if (keys.has('KeyL')) ix += 1;
              } else if (p.id === 4) {
                if (keys.has('KeyF')) ix -= 1;
                if (keys.has('KeyH')) ix += 1;
              }
            }

            if (p.stunTimer <= 0 && Math.abs(ix) > 0.08) {
              const spd = 455 * (p.dashTimer > 0 ? 1.85 : 1);
              p.vx = Math.max(-1, Math.min(1, ix)) * spd;
            } else {
              p.vx *= 0.82;
            }

            p.x = Math.max(66, Math.min(ARENA_W - 66, p.x + p.vx * dt));
            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 7) p.trail.shift();
          });

          for (let i = skyObjects.length - 1; i >= 0; i--) {
            const obj = skyObjects[i];

            if (obj.kind !== 'meteor') {
              for (const p of players) {
                if (p.magnetTimer > 0) {
                  const dx = p.x - obj.x;
                  const dy = p.y - obj.y;
                  const dist = Math.hypot(dx, dy);
                  if (dist < 260 && dist > 1) {
                    obj.x += (dx / dist) * 310 * dt;
                    obj.y += (dy / dist) * 200 * dt;
                  }
                }
              }
            }

            obj.x += obj.vx * dt;
            obj.y += obj.vy * dt;
            obj.rot += obj.vRot * dt;
            if (obj.x < 35 || obj.x > ARENA_W - 35) obj.vx *= -1;

            obj.trail.push({ x: obj.x, y: obj.y });
            if (obj.trail.length > 7) obj.trail.shift();

            let caught = false;
            for (const p of players) {
              const dx = Math.abs(obj.x - p.x);
              const dy = Math.abs(obj.y - p.y);
              if (dx < 58 + obj.radius * 0.55 && dy < 30 + obj.radius * 0.55) {
                caught = true;
                if (obj.kind === 'meteor') {
                  p.score = Math.max(0, p.score - 16);
                  p.combo = 0;
                  p.stunTimer = 0.55;
                  screenShake = Math.max(screenShake, 0.45);
                  soundEngine.playMeteorHit();
                  spawnBurst(obj.x, obj.y, '#EF4444', 22, true);
                  spawnRing(obj.x, obj.y, '#EF4444', 96);
                  if (callouts.length >= 16) callouts.shift();
                  callouts.push({
                    x: obj.x,
                    y: obj.y - 26,
                    text: 'METEOR! -16',
                    color: '#FCA5A5',
                    life: 0.95,
                    scale: 1.15,
                  });
                } else if (obj.kind === 'magnet') {
                  p.magnetTimer = 5.5;
                  p.score += 12 * feverMult;
                  soundEngine.playPowerUp();
                  spawnBurst(obj.x, obj.y, '#E879F9', 20, true);
                  spawnRing(obj.x, obj.y, '#E879F9', 96);
                  if (callouts.length >= 16) callouts.shift();
                  callouts.push({
                    x: obj.x,
                    y: obj.y - 26,
                    text: 'STAR MAGNET!',
                    color: '#F5D0FE',
                    life: 1.0,
                    scale: 1.15,
                  });
                } else {
                  const isComet = obj.kind === 'comet';
                  p.starsCaught += 1;
                  if (isComet) p.cometsCaught += 1;
                  p.combo += 1;
                  const streakMult = Math.min(4, Math.max(1, p.combo));
                  if (streakMult > p.maxCombo) p.maxCombo = streakMult;
                  const base = isComet ? 24 : 10;
                  const pts = base * streakMult * feverMult;
                  p.score += pts;

                  soundEngine.playStarCatch(isComet);
                  if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
                  if (isComet) screenShake = Math.max(screenShake, 0.25);

                  spawnBurst(obj.x, obj.y, isComet ? '#38BDF8' : '#FACC15', isComet ? 24 : 16, true);
                  spawnRing(obj.x, obj.y, isComet ? '#38BDF8' : '#FDE047', isComet ? 98 : 74);
                  if (callouts.length >= 16) callouts.shift();
                  const multTag = streakMult >= 2 ? ` · x${streakMult}` : '';
                  callouts.push({
                    x: obj.x,
                    y: obj.y - 26,
                    text: isComet ? `+${pts} COMET${multTag}!` : `+${pts}${multTag}`,
                    color: isComet ? '#BAE6FD' : '#FEF08A',
                    life: 0.9,
                    scale: isComet ? 1.24 : streakMult >= 3 ? 1.14 : 1.04,
                  });
                }
                syncHud();
                break;
              }
            }

            if (caught || obj.y > ARENA_H + 50) {
              skyObjects.splice(i, 1);
            }
          }

          hudSyncTimer += dt;
          if (hudSyncTimer >= 0.14) {
            hudSyncTimer = 0;
            setTimeLeft(Math.ceil(remaining));
            syncHud();
          }

          if (remaining <= 0) {
            setTimeLeft(0);
            finalizeMatch();
          }
        }
      }

      renderScene();
      if (!finished) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('pointermove', onCanvasPointerMove);
      window.removeEventListener('pointerup', onCanvasPointerUp);
      window.removeEventListener('pointercancel', onCanvasPointerUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padSteerRef.current[slotId] = 0;
    padDashQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = Math.max(-1, Math.min(1, (e.clientX - origin.x) / 26));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const mult = Math.min(4, Math.max(1, hud.combo));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} steer left/right and star dash`}
        style={{
          ...(pressed
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 36px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Star Catcher"
        subtitle="Drag pad / keys Left-Right to catch stars & comets · Tap corner / Space to Dash · Dodge meteors!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums shadow-xs ${
                isFeverHud
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-amber-400/50 bg-[#141824] text-amber-200'
              }`}
            >
              <Timer className="h-3 w-3 text-amber-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                FEVER 2X
              </span>
            )}
            {hudPlayers.map((p) => {
              const mult = Math.min(4, Math.max(1, p.combo));
              return (
                <div
                  key={p.id}
                  className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                  style={{ borderColor: p.color }}
                >
                  <span
                    className={`player-badge-round p${p.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                    style={{
                      color: p.id === 4 ? '#422006' : p.id === 3 ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {p.isAi ? 'AI' : `P${p.id}`}
                  </span>
                  <span>{p.score}</span>
                  {mult >= 2 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                      <Flame className="h-3 w-3" />x{mult}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.85)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderRoundCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderRoundCorner(2, 'absolute top-2.5 right-2.5')}
          </>
        ) : (
          <>
            {renderRoundCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderRoundCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderRoundCorner(3, 'absolute top-2.5 left-2.5')}
            {renderRoundCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Star Catcher"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Star Catcher"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
