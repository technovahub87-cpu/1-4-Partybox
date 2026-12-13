import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, ShieldAlert, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface TrailGhost {
  x: number;
  y: number;
  facing: number;
  color: string;
  life: number;
}

interface WrestlerState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  radius: number;
  lungeTimer: number;
  lungeCooldown: number;
  stunTimer: number;
  outTimer: number;
  invulnTimer: number;
  champBeltTimer: number;
  lastHitBy: 1 | 2 | 3 | 4 | null;
  lastHitTimer: number;
  score: number;
  kos: number;
  ropeSaves: number;
  slams: number;
  streak: number;
  bestStreak: number;
  gaitPhase: number;
  ringScale: number;
  trail: TrailGhost[];
}

interface GoldBeltPickup {
  active: boolean;
  x: number;
  y: number;
  spawnTimer: number;
}

interface RingParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

interface Shockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

const ARENA_W = 860;
const ARENA_H = 560;
const MATCH_DURATION = 48;

const RING_L = 36;
const RING_R = 824;
const RING_T = 50;
const RING_B = 514;

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  const padCorner = cssW >= 640 ? 112 : 100;
  if (playerCount === 1) {
    const availW = Math.max(1, cssW - 14);
    const availH = Math.max(1, cssH - padCorner - 4);
    const scaleView = Math.min(availW / ARENA_W, availH / ARENA_H);
    const offsetX = 7 + (availW - ARENA_W * scaleView) * 0.5;
    const offsetY = 4 + (availH - ARENA_H * scaleView) * 0.5;
    return { scaleView, offsetX, offsetY };
  }

  const wingW = Math.max(1, cssW - padCorner * 2);
  const wingH = Math.max(1, cssH - 12);
  const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);

  const bandW = Math.max(1, cssW - 16);
  const bandH = Math.max(1, cssH - padCorner * 2);
  const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);

  if (wingW >= 260 && sWing >= sBand) {
    const offsetX = padCorner + (wingW - ARENA_W * sWing) * 0.5;
    const offsetY = 6 + (wingH - ARENA_H * sWing) * 0.5;
    return { scaleView: sWing, offsetX, offsetY };
  }

  const offsetX = 8 + (bandW - ARENA_W * sBand) * 0.5;
  const offsetY = padCorner + (bandH - ARENA_H * sBand) * 0.5;
  return { scaleView: sBand, offsetX, offsetY };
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

function traceCurvedBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const cr = Math.min(r, w * 0.4, h * 0.4);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

export const WrestleGame: React.FC<ActiveGameProps> = ({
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
  const [hudWrestlers, setHudWrestlers] = useState<WrestlerState[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padLungeQueueRef = useRef<Record<number, boolean>>({});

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
    const spawnSpots: Record<number, { x: number; y: number; facing: number }> = {
      1: { x: RING_L + 165, y: RING_B - 115, facing: -0.45 },
      2: { x: RING_R - 165, y: RING_T + 115, facing: Math.PI - 0.45 },
      3: { x: RING_L + 165, y: RING_T + 115, facing: 0.45 },
      4: { x: RING_R - 165, y: RING_B - 115, facing: Math.PI + 0.45 },
    };

    const wrestlers: WrestlerState[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const sp = spawnSpots[slot.id] ?? { x: ARENA_W / 2, y: ARENA_H / 2, facing: 0 };
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        facing: sp.facing,
        radius: 40,
        lungeTimer: 0,
        lungeCooldown: 0,
        stunTimer: 0,
        outTimer: 0,
        invulnTimer: 0,
        champBeltTimer: 0,
        lastHitBy: null,
        lastHitTimer: 0,
        score: 0,
        kos: 0,
        ropeSaves: 0,
        slams: 0,
        streak: 0,
        bestStreak: 0,
        gaitPhase: slot.id * 1.1,
        ringScale: 1,
        trail: [],
      };
    });

    const ropeFlex = { left: 0, right: 0, top: 0, bottom: 0 };
    const belt: GoldBeltPickup = {
      active: false,
      x: ARENA_W / 2,
      y: ARENA_H / 2,
      spawnTimer: 5.5,
    };

    const particles: RingParticle[] = [];
    const shockwaves: Shockwave[] = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];
    const cameraFlashes: Array<{ nx: number; ny: number; life: number }> = [];

    const crowdMembers: Array<{
      side: 0 | 1;
      row: number;
      col: number;
      color: string;
      phase: number;
    }> = [];
    const crowdPalette = ['#1E293B', '#334155', '#475569', '#312E81', '#4C1D95'];
    for (let i = 0; i < 64; i++) {
      crowdMembers.push({
        side: (i % 2) as 0 | 1,
        row: Math.floor(i / 2) % 3,
        col: Math.floor(i / 6),
        color: crowdPalette[i % crowdPalette.length],
        phase: i * 0.7,
      });
    }

    let countdownTimer = 2.0;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let screenShake = 0;
    let frenzyStarted = false;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudWrestlers(wrestlers.map((w) => ({ ...w })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 120) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 85 + Math.random() * 255;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.36 + Math.random() * 0.32,
          size: 3.5 + Math.random() * 4.8,
        });
      }
    };

    const spawnWave = (x: number, y: number, color: string, maxRadius = 100) => {
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({
        x,
        y,
        radius: 14,
        maxRadius,
        color,
        life: 0.42,
        maxLife: 0.42,
      });
    };

    const triggerLunge = (w: WrestlerState, overdrive: boolean) => {
      if (w.outTimer > 0 || w.lungeCooldown > 0) return;
      const speed = w.champBeltTimer > 0 ? 700 : 595;
      w.vx = Math.cos(w.facing) * speed;
      w.vy = Math.sin(w.facing) * speed;
      w.lungeTimer = 0.27;
      w.lungeCooldown = overdrive ? 0.36 : 0.54;
      spawnBurst(
        w.x - Math.cos(w.facing) * 24,
        w.y - Math.sin(w.facing) * 24,
        w.champBeltTimer > 0 ? '#FDE047' : '#CBD5E1',
        12
      );
      soundEngine.playWrestleSlam(false);
    };

    const isTeammate = (a: WrestlerState, b: WrestlerState) => {
      if (selectedMode !== '2v2') return false;
      const teamA = (id: number) => id === 1 || id === 3;
      return teamA(a.id) === teamA(b.id);
    };

    const drawFullBleedStadium = (overdrive: boolean, cssW: number, cssH: number) => {
      const bg = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.5,
        50,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.72
      );
      bg.addColorStop(0, overdrive ? '#4C0519' : '#1E1B4B');
      bg.addColorStop(0.58, '#0F172A');
      bg.addColorStop(1, '#030612');
      ctx.fillStyle = bg;
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      // Stadium crowd silhouettes along arena stands
      for (const cm of crowdMembers) {
        const bounce = Math.sin(elapsed * (overdrive ? 10.5 : 5.2) + cm.phase) * 3.5;
        const inset = 20 + cm.row * 32 + ((cm.col * 15) % 10);
        const cx = cm.side === 0 ? inset : cssW - inset;
        const cy = 44 + cm.col * ((cssH - 76) / 10) + (cm.row % 2) * 14;
        if (cx < cssW * 0.14 || cx > cssW * 0.86) {
          ctx.fillStyle = cm.color;
          ctx.beginPath();
          ctx.arc(cx, cy + bounce, 10, 0, Math.PI * 2);
          ctx.fill();
          traceCurvedBox(ctx, cx - 12, cy + 7 + bounce, 24, 18, 7);
          ctx.fill();
        }
      }

      for (const fl of cameraFlashes) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, fl.life * 2.5);
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(fl.nx * cssW, fl.ny * cssH, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const fracX of [0.26, 0.74]) {
        const beamX = cssW * fracX;
        const cone = ctx.createLinearGradient(beamX, 0, cssW * 0.5, cssH);
        cone.addColorStop(0, overdrive ? 'rgba(250,204,21,0.18)' : 'rgba(186,230,253,0.12)');
        cone.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(beamX - 30, 0);
        ctx.lineTo(beamX + 30, 0);
        ctx.lineTo(cssW * 0.5 + cssW * 0.25, cssH * 0.88);
        ctx.lineTo(cssW * 0.5 - cssW * 0.25, cssH * 0.88);
        ctx.closePath();
        ctx.fill();
      }
    };

    const drawWrestlingRing = (overdrive: boolean) => {
      // Deep drop shadow under championship ring apron
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      traceCurvedBox(ctx, RING_L - 18, RING_T - 8, RING_R - RING_L + 36, RING_B - RING_T + 46, 24);
      ctx.fill();

      // Padded Blue / Overdrive Crimson Ring Apron Skirt
      const apronGrad = ctx.createLinearGradient(0, RING_B - 10, 0, RING_B + 34);
      apronGrad.addColorStop(0, overdrive ? '#DC2626' : '#2563EB');
      apronGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = apronGrad;
      traceCurvedBox(ctx, RING_L - 10, RING_B - 12, RING_R - RING_L + 20, 42, 14);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Textured Canvas Wrestling Mat with bold #090514 border
      const matGrad = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        45,
        ARENA_W / 2,
        ARENA_H / 2,
        450
      );
      matGrad.addColorStop(0, '#FFFFFF');
      matGrad.addColorStop(0.68, '#E2E8F0');
      matGrad.addColorStop(1, '#CBD5E1');
      ctx.fillStyle = matGrad;
      traceCurvedBox(ctx, RING_L, RING_T, RING_R - RING_L, RING_B - RING_T, 20);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 5;
      ctx.stroke();

      // Inner mat trim border
      ctx.strokeStyle = overdrive ? 'rgba(220,38,38,0.45)' : 'rgba(37,99,235,0.35)';
      ctx.lineWidth = 3;
      traceCurvedBox(ctx, RING_L + 16, RING_T + 16, RING_R - RING_L - 32, RING_B - RING_T - 32, 14);
      ctx.stroke();

      // Center Championship Crest Emblem
      ctx.save();
      ctx.translate(ARENA_W / 2, (RING_T + RING_B) / 2);
      ctx.strokeStyle = overdrive ? 'rgba(220,38,38,0.32)' : 'rgba(37,99,235,0.24)';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(0, 0, 98, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = overdrive ? 'rgba(220,38,38,0.12)' : 'rgba(37,99,235,0.1)';
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = '900 22px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = overdrive ? 'rgba(185,28,28,0.48)' : 'rgba(30,58,138,0.38)';
      ctx.fillText('SHOWDOWN', 0, 0);
      ctx.restore();

      // Top Curved Status Plaque above Ring
      ctx.save();
      ctx.fillStyle = '#090514';
      traceCurvedBox(ctx, ARENA_W / 2 - 225, RING_T - 39, 450, 34, 16);
      ctx.fill();
      ctx.strokeStyle = overdrive ? '#FDE047' : '#38BDF8';
      ctx.lineWidth = 2.8;
      ctx.stroke();

      ctx.font = '900 15px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = overdrive ? '#FDE047' : '#F8FAFC';
      ctx.fillText(
        overdrive
          ? 'OVERDRIVE 2X · DOUBLE KO & SLAM POINTS!'
          : 'SLAM RIVALS OVER THE ROPES · GRAB GOLD BELT!',
        ARENA_W / 2,
        RING_T - 22
      );
      ctx.restore();
    };

    const drawRopesAndPosts = () => {
      const ropeColors = ['#EF4444', '#F8FAFC', '#2563EB'];
      ropeColors.forEach((rc, idx) => {
        const offset = (idx - 1) * 6.5;
        for (const pass of [
          { stroke: '#090514', width: 9.5 },
          { stroke: rc, width: 5.2 },
        ]) {
          ctx.strokeStyle = pass.stroke;
          ctx.lineWidth = pass.width;
          ctx.lineCap = 'round';

          ctx.beginPath();
          ctx.moveTo(RING_L, RING_T + offset);
          ctx.quadraticCurveTo(ARENA_W / 2, RING_T + offset - ropeFlex.top, RING_R, RING_T + offset);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(RING_L, RING_B + offset);
          ctx.quadraticCurveTo(ARENA_W / 2, RING_B + offset + ropeFlex.bottom, RING_R, RING_B + offset);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(RING_L + offset, RING_T);
          ctx.quadraticCurveTo(RING_L + offset - ropeFlex.left, ARENA_H / 2, RING_L + offset, RING_B);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(RING_R + offset, RING_T);
          ctx.quadraticCurveTo(RING_R + offset + ropeFlex.right, ARENA_H / 2, RING_R + offset, RING_B);
          ctx.stroke();
        }
      });

      const corners = [
        { x: RING_L, y: RING_T, color: PLAYER_SLOTS[2].hex },
        { x: RING_R, y: RING_T, color: PLAYER_SLOTS[3].hex },
        { x: RING_L, y: RING_B, color: PLAYER_SLOTS[0].hex },
        { x: RING_R, y: RING_B, color: PLAYER_SLOTS[1].hex },
      ];
      for (const c of corners) {
        ctx.fillStyle = '#090514';
        ctx.beginPath();
        ctx.arc(c.x, c.y, 22, 0, Math.PI * 2);
        ctx.fill();

        const padGrad = ctx.createRadialGradient(c.x - 4, c.y - 4, 2, c.x, c.y, 17);
        padGrad.addColorStop(0, '#FFFFFF');
        padGrad.addColorStop(0.4, c.color);
        padGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = padGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    };

    const drawGoldBelt = () => {
      if (!belt.active) return;
      const bob = Math.sin(elapsed * 5.5) * 5;
      ctx.save();
      ctx.translate(belt.x, belt.y + bob);
      ctx.scale(1.18, 1.18);

      ctx.strokeStyle = `rgba(250,204,21,${0.5 + Math.sin(elapsed * 8) * 0.25})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 34 + Math.sin(elapsed * 6) * 4, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#1E1B18';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.2;
      traceCurvedBox(ctx, -30, -10, 60, 20, 7);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.2;
      traceCurvedBox(ctx, -27, -8, 54, 16, 5);
      ctx.stroke();

      const goldGrad = ctx.createLinearGradient(-15, -14, 15, 14);
      goldGrad.addColorStop(0, '#FEF08A');
      goldGrad.addColorStop(0.5, '#F59E0B');
      goldGrad.addColorStop(1, '#92400E');
      ctx.fillStyle = goldGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 16, 13.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawWrestler = (w: WrestlerState) => {
      if (w.invulnTimer > 0 && Math.floor(elapsed * 18) % 2 === 0) return;

      for (const tg of w.trail) {
        ctx.save();
        ctx.translate(tg.x, tg.y);
        ctx.rotate(tg.facing);
        ctx.globalAlpha = Math.max(0, tg.life * 2.1);
        ctx.fillStyle = tg.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, 26, 34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(w.x, w.y);

      const renderScale = w.ringScale * 2.05;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
      ctx.beginPath();
      ctx.ellipse(0, 21 * renderScale, 28 * renderScale, 13 * renderScale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(renderScale, renderScale);

      if (w.champBeltTimer > 0) {
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 35 + Math.sin(elapsed * 14) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(w.facing);

      const stride = Math.sin(w.gaitPhase) * 5.2;
      const armReach = w.lungeTimer > 0 ? 30 : 20 + Math.abs(stride) * 0.4;

      // Wrestling boots with bold dark outline
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(-11 + stride * 0.6, -15, 9, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-11 - stride * 0.6, 15, 9, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Articulated muscular biceps/forearms + #090514 outline
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(4, -19);
      ctx.lineTo(armReach, -14);
      ctx.moveTo(4, 19);
      ctx.lineTo(armReach, 14);
      ctx.stroke();

      ctx.strokeStyle = '#FDBA74';
      ctx.lineWidth = 9;
      ctx.stroke();

      // Player-colored wrist tape & taped fists
      ctx.fillStyle = w.color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(armReach + 2, -14, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(armReach + 2, 14, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Broad sculpted muscular torso / wrestling singlet
      const torsoGrad = ctx.createLinearGradient(-16, -24, 16, 24);
      torsoGrad.addColorStop(0, '#FFFFFF');
      torsoGrad.addColorStop(0.28, w.color);
      torsoGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = torsoGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 19, 25, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Championship belt / trim sash across singlet
      ctx.strokeStyle = w.champBeltTimer > 0 ? '#FDE047' : 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(-6, -20);
      ctx.lineTo(6, 20);
      ctx.stroke();

      // Distinct Headgear Fins / Horns / Crown Crest per Luchador
      ctx.fillStyle = '#FDE047';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      if (w.id === 1 || w.id === 3) {
        // Swept flame / wing fins
        ctx.beginPath();
        ctx.moveTo(-2, -12);
        ctx.lineTo(-15, -21);
        ctx.lineTo(5, -8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-2, 12);
        ctx.lineTo(-15, 21);
        ctx.lineTo(5, 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Bold bull / crown horns
        ctx.beginPath();
        ctx.moveTo(4, -12);
        ctx.quadraticCurveTo(-4, -24, 12, -21);
        ctx.lineTo(9, -11);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(4, 12);
        ctx.quadraticCurveTo(-4, 24, 12, 21);
        ctx.lineTo(9, 11);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Expressive Sculpted Luchador Mask Head
      const maskGrad = ctx.createRadialGradient(4, -4, 2, 4, 0, 16);
      maskGrad.addColorStop(0, '#FFFFFF');
      maskGrad.addColorStop(0.45, w.color);
      maskGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = maskGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-9, -8);
      ctx.quadraticCurveTo(-5, -16, 6, -14.5);
      ctx.quadraticCurveTo(18, -11, 19, 0);
      ctx.quadraticCurveTo(18, 11, 6, 14.5);
      ctx.quadraticCurveTo(-5, 16, -9, 8);
      ctx.quadraticCurveTo(-12, 0, -9, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Mask eye cutouts & fierce pupils
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(11, -5.2, 4, 3, 0.25, 0, Math.PI * 2);
      ctx.ellipse(11, 5.2, 4, 3, -0.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = w.stunTimer > 0 ? '#EF4444' : '#090514';
      ctx.beginPath();
      ctx.arc(12, -5.2, 1.8, 0, Math.PI * 2);
      ctx.arc(12, 5.2, 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(7.5, -9);
      ctx.lineTo(14, -3);
      ctx.moveTo(7.5, 9);
      ctx.lineTo(14, 3);
      ctx.stroke();

      ctx.restore();

      if (w.stunTimer > 0 && w.outTimer <= 0) {
        ctx.save();
        for (let s = 0; s < 3; s++) {
          const sa = elapsed * 8 + (s * Math.PI * 2) / 3;
          const sx = w.x + Math.cos(sa) * 28;
          const sy = w.y - 40 + Math.sin(sa) * 7;
          ctx.fillStyle = '#FDE047';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(sx, sy, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Upright crisp curved tag
      ctx.save();
      ctx.font = '900 14px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#090514';
      traceCurvedBox(ctx, w.x - 23, w.y - 79, 46, 20, 8);
      ctx.fill();
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#F8FAFC';
      ctx.fillText(w.isAi ? 'AI' : `P${w.id}`, w.x, w.y - 69);
      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...wrestlers.map((w) => w.score));
      const winners = wrestlers.filter((w) => w.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Wins the Belt!` : 'Wrestle Ring Tie!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (w: WrestlerState) => w.score === topScore;

      if (selectedMode === '2v2') {
        const teamA = wrestlers
          .filter((w) => w.id === 1 || w.id === 3)
          .reduce((s, w) => s + w.score, 0);
        const teamB = wrestlers
          .filter((w) => w.id === 2 || w.id === 4)
          .reduce((s, w) => s + w.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (w) => w.id === 1 || w.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (w) => w.id === 2 || w.id === 4;
        } else {
          headline = `2v2 Tag Team Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const totalKOs = wrestlers.reduce((s, w) => s + w.kos, 0);
      const totalSaves = wrestlers.reduce((s, w) => s + w.ropeSaves, 0);
      const topSlams = Math.max(...wrestlers.map((w) => w.slams));

      const matchResult: MatchResult = {
        headline,
        subline: '48-Second Over-The-Top-Rope Battle Royal complete.',
        highlights: [
          `Ring-Out KOs: ${totalKOs}`,
          `Rope Saves: ${totalSaves}`,
          `Top Slams: ${topSlams}`,
        ],
        winningHumanIds,
        entries: wrestlers.map((w) => ({
          slotId: w.id,
          name: w.name,
          isAi: w.isAi,
          colorHex: w.color,
          scoreLabel: `${w.score} PTS · ${w.kos} KO`,
          numericScore: w.score,
          isWinner: isTeamWinner(w),
        })),
      };
      soundEngine.playVictory();
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (!isPausedRef.current) {
        elapsed += dt;

        if (countdownTimer > 0) {
          countdownTimer -= dt;
          const ceil = Math.ceil(countdownTimer);
          if (ceil !== lastCountdown && ceil > 0) {
            lastCountdown = ceil;
            setCountdownText(String(ceil));
            soundEngine.playCountdownTick(false);
          }
          if (countdownTimer <= 0) {
            setCountdownText('FIGHT!');
            soundEngine.playCountdownTick(true);
            if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
          }
        } else if (!finished) {
          remaining = Math.max(0, remaining - dt);
          const overdrive = remaining <= 10;
          if (overdrive && !frenzyStarted) {
            frenzyStarted = true;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            screenShake = Math.max(screenShake, 9);
            spawnWave(ARENA_W / 2, ARENA_H / 2, '#FDE047', 240);
          }
          const keys = keysHeldRef.current;

          if (!belt.active) {
            belt.spawnTimer -= dt;
            if (belt.spawnTimer <= 0) {
              belt.active = true;
              belt.x = RING_L + 160 + Math.random() * (RING_R - RING_L - 320);
              belt.y = RING_T + 120 + Math.random() * (RING_B - RING_T - 240);
              belt.spawnTimer = 10.5;
              spawnWave(belt.x, belt.y, '#FDE047', 84);
            }
          }

          ropeFlex.left = Math.max(0, ropeFlex.left - dt * 95);
          ropeFlex.right = Math.max(0, ropeFlex.right - dt * 95);
          ropeFlex.top = Math.max(0, ropeFlex.top - dt * 95);
          ropeFlex.bottom = Math.max(0, ropeFlex.bottom - dt * 95);

          for (const w of wrestlers) {
            w.lungeTimer = Math.max(0, w.lungeTimer - dt);
            w.lungeCooldown = Math.max(0, w.lungeCooldown - dt);
            w.stunTimer = Math.max(0, w.stunTimer - dt);
            w.invulnTimer = Math.max(0, w.invulnTimer - dt);
            w.champBeltTimer = Math.max(0, w.champBeltTimer - dt);
            w.lastHitTimer = Math.max(0, w.lastHitTimer - dt);
            if (w.lastHitTimer <= 0) w.lastHitBy = null;

            for (let ti = w.trail.length - 1; ti >= 0; ti--) {
              w.trail[ti].life -= dt;
              if (w.trail[ti].life <= 0) w.trail.splice(ti, 1);
            }
            if (w.lungeTimer > 0 && w.outTimer <= 0) {
              if (w.trail.length >= 6) w.trail.shift();
              w.trail.push({
                x: w.x,
                y: w.y,
                facing: w.facing,
                color: w.champBeltTimer > 0 ? '#FDE047' : w.color,
                life: 0.16,
              });
            }

            if (w.outTimer > 0) {
              w.outTimer -= dt;
              w.x += w.vx * dt;
              w.y += w.vy * dt;
              w.vx *= 0.92;
              w.vy *= 0.92;
              w.ringScale = Math.max(0.55, w.ringScale - dt * 1.1);
              if (w.outTimer <= 0) {
                w.x = Math.max(RING_L + 115, Math.min(RING_R - 115, w.x));
                w.y = Math.max(RING_T + 95, Math.min(RING_B - 95, w.y));
                w.vx = 0;
                w.vy = 0;
                w.ringScale = 1;
                w.invulnTimer = 1.1;
                spawnBurst(w.x, w.y, w.color, 14);
                spawnWave(w.x, w.y, w.color, 64);
              }
              continue;
            }

            let steerX = 0;
            let steerY = 0;

            if (w.isAi) {
              const target = belt.active
                ? { x: belt.x, y: belt.y, dist: Math.hypot(belt.x - w.x, belt.y - w.y), isRival: false }
                : (() => {
                    const rivals = wrestlers
                      .filter((o) => o.id !== w.id && o.outTimer <= 0)
                      .sort((a, b) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(b.x - w.x, b.y - w.y));
                    const r = rivals[0];
                    return r
                      ? { x: r.x, y: r.y, dist: Math.hypot(r.x - w.x, r.y - w.y), isRival: true }
                      : { x: ARENA_W / 2, y: ARENA_H / 2, dist: 0, isRival: false };
                  })();

              const nearEdge =
                w.x < RING_L + 75 || w.x > RING_R - 75 || w.y < RING_T + 65 || w.y > RING_B - 65;
              if (nearEdge) {
                const ca = Math.atan2(ARENA_H / 2 - w.y, ARENA_W / 2 - w.x);
                steerX = Math.cos(ca);
                steerY = Math.sin(ca);
                if (w.stunTimer > 0 && w.lungeCooldown <= 0) {
                  w.facing = ca;
                  triggerLunge(w, overdrive);
                }
              } else {
                const ta = Math.atan2(target.y - w.y, target.x - w.x);
                steerX = Math.cos(ta);
                steerY = Math.sin(ta);
                if (target.isRival && target.dist < 185 && w.lungeCooldown <= 0) {
                  w.facing = ta;
                  triggerLunge(w, overdrive);
                }
              }
            } else {
              let kx = 0;
              let ky = 0;
              if (w.id === 1) {
                if (keys.has('a')) kx -= 1;
                if (keys.has('d')) kx += 1;
                if (keys.has('w')) ky -= 1;
                if (keys.has('s')) ky += 1;
              } else if (w.id === 2) {
                if (keys.has('arrowleft')) kx -= 1;
                if (keys.has('arrowright')) kx += 1;
                if (keys.has('arrowup')) ky -= 1;
                if (keys.has('arrowdown')) ky += 1;
              } else if (w.id === 3) {
                if (keys.has('j')) kx -= 1;
                if (keys.has('l')) kx += 1;
                if (keys.has('i')) ky -= 1;
                if (keys.has('k')) ky += 1;
              } else if (w.id === 4) {
                if (keys.has('f')) kx -= 1;
                if (keys.has('h')) kx += 1;
                if (keys.has('t')) ky -= 1;
                if (keys.has('g')) ky += 1;
              }
              const padSteer = padSteerRef.current[w.id] ?? { x: 0, y: 0 };
              steerX = Math.abs(kx) > 0 ? kx : padSteer.x;
              steerY = Math.abs(ky) > 0 ? ky : padSteer.y;

              if (padLungeQueueRef.current[w.id]) {
                padLungeQueueRef.current[w.id] = false;
                triggerLunge(w, overdrive);
              }
            }

            const mag = Math.hypot(steerX, steerY);
            if (mag > 0.12 && w.lungeTimer <= 0) {
              const nx = steerX / Math.max(1, mag);
              const ny = steerY / Math.max(1, mag);
              const moveAccel = w.stunTimer > 0 ? 600 : 1540;
              w.vx += nx * moveAccel * dt;
              w.vy += ny * moveAccel * dt;
              w.facing = Math.atan2(ny, nx);
              w.gaitPhase += dt * 13;
            } else if (w.lungeTimer <= 0) {
              const nearest = wrestlers
                .filter((o) => o.id !== w.id && o.outTimer <= 0 && !isTeammate(w, o))
                .sort((a, b) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(b.x - w.x, b.y - w.y))[0];
              if (nearest) {
                w.facing = Math.atan2(nearest.y - w.y, nearest.x - w.x);
              }
            }

            w.x += w.vx * dt;
            w.y += w.vy * dt;
            const damp = w.lungeTimer > 0 ? 0.96 : 0.87;
            w.vx *= damp;
            w.vy *= damp;

            if (belt.active && Math.hypot(w.x - belt.x, w.y - belt.y) < w.radius + 26) {
              belt.active = false;
              w.champBeltTimer = 6.5;
              w.score += 15;
              spawnBurst(belt.x, belt.y, '#FDE047', 26);
              spawnWave(belt.x, belt.y, '#FDE047', 110);
              if (callouts.length >= 14) callouts.shift();
              callouts.push({
                x: w.x,
                y: w.y - 46,
                text: 'GOLD BELT POWER!',
                color: '#FDE047',
                life: 1.0,
              });
              soundEngine.playTrophy();
            }

            const hitLeft = w.x - w.radius < RING_L;
            const hitRight = w.x + w.radius > RING_R;
            const hitTop = w.y - w.radius < RING_T;
            const hitBottom = w.y + w.radius > RING_B;

            if (hitLeft || hitRight || hitTop || hitBottom) {
              const impactSpeed = Math.hypot(w.vx, w.vy);
              const knockedOver = w.stunTimer > 0 && impactSpeed > 235 && w.invulnTimer <= 0;

              if (knockedOver) {
                w.outTimer = 1.25;
                w.streak = 0;
                if (hitLeft) ropeFlex.left = 30;
                if (hitRight) ropeFlex.right = 30;
                if (hitTop) ropeFlex.top = 30;
                if (hitBottom) ropeFlex.bottom = 30;

                const killer = wrestlers.find((k) => k.id === w.lastHitBy);
                if (killer && !isTeammate(killer, w)) {
                  killer.streak = Math.min(4, killer.streak + 1);
                  killer.bestStreak = Math.max(killer.bestStreak, killer.streak);
                  const mult = killer.streak >= 2 ? killer.streak : 1;
                  const koPts = (overdrive ? 60 : 30) + (mult - 1) * 15;
                  killer.kos += 1;
                  killer.score += koPts;
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: w.x,
                    y: w.y - 38,
                    text: mult >= 2 ? `KO x${mult} +${koPts}!` : `RING-OUT KO +${koPts}!`,
                    color: killer.color,
                    life: 1.1,
                  });
                  if (mult >= 2) soundEngine.playStreakChime(mult);
                }
                screenShake = Math.max(screenShake, 12);
                cameraFlashes.push(
                  { nx: 0.08, ny: 0.2 + Math.random() * 0.6, life: 0.26 },
                  { nx: 0.92, ny: 0.2 + Math.random() * 0.6, life: 0.26 }
                );
                spawnBurst(w.x, w.y, '#FDE047', 28);
                spawnWave(w.x, w.y, '#FDE047', 120);
                soundEngine.playWrestleSlam(true);
              } else {
                if (hitLeft) {
                  w.x = RING_L + w.radius;
                  w.vx = Math.abs(w.vx) * 0.85 + 185;
                  ropeFlex.left = Math.max(ropeFlex.left, 22);
                }
                if (hitRight) {
                  w.x = RING_R - w.radius;
                  w.vx = -Math.abs(w.vx) * 0.85 - 185;
                  ropeFlex.right = Math.max(ropeFlex.right, 22);
                }
                if (hitTop) {
                  w.y = RING_T + w.radius;
                  w.vy = Math.abs(w.vy) * 0.85 + 185;
                  ropeFlex.top = Math.max(ropeFlex.top, 22);
                }
                if (hitBottom) {
                  w.y = RING_B - w.radius;
                  w.vy = -Math.abs(w.vy) * 0.85 - 185;
                  ropeFlex.bottom = Math.max(ropeFlex.bottom, 22);
                }
                if (w.stunTimer > 0) {
                  w.ropeSaves += 1;
                  w.score += 5;
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: w.x,
                    y: w.y - 38,
                    text: 'ROPE SAVE +5!',
                    color: '#38BDF8',
                    life: 0.8,
                  });
                }
                soundEngine.playRopeBounce();
              }
            }
          }

          for (let i = 0; i < wrestlers.length; i++) {
            const a = wrestlers[i];
            if (a.outTimer > 0) continue;
            for (let j = i + 1; j < wrestlers.length; j++) {
              const b = wrestlers[j];
              if (b.outTimer > 0) continue;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              const minD = a.radius + b.radius;
              if (dist < minD && dist > 0.01) {
                const nx = dx / dist;
                const ny = dy / dist;
                const overlap = minD - dist;
                a.x -= nx * overlap * 0.52;
                a.y -= ny * overlap * 0.52;
                b.x += nx * overlap * 0.52;
                b.y += ny * overlap * 0.52;

                if (isTeammate(a, b)) continue;

                const aPower = (a.lungeTimer > 0 ? 1.85 : 1) * (a.champBeltTimer > 0 ? 1.4 : 1);
                const bPower = (b.lungeTimer > 0 ? 1.85 : 1) * (b.champBeltTimer > 0 ? 1.4 : 1);

                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;

                if (aPower > bPower + 0.25 && b.invulnTimer <= 0) {
                  const kb = 470 * aPower;
                  b.vx = nx * kb;
                  b.vy = ny * kb;
                  b.stunTimer = 0.72;
                  b.lastHitBy = a.id;
                  b.lastHitTimer = 2.1;
                  a.slams += 1;
                  a.score += (a.champBeltTimer > 0 ? 10 : 5) * (overdrive ? 2 : 1);
                  screenShake = Math.max(screenShake, 6);
                  spawnWave(mx, my, a.color, 84);
                  spawnBurst(mx, my, a.color, 18);
                  soundEngine.playWrestleSlam(a.champBeltTimer > 0);
                } else if (bPower > aPower + 0.25 && a.invulnTimer <= 0) {
                  const kb = 470 * bPower;
                  a.vx = -nx * kb;
                  a.vy = -ny * kb;
                  a.stunTimer = 0.72;
                  a.lastHitBy = b.id;
                  a.lastHitTimer = 2.1;
                  b.slams += 1;
                  b.score += (b.champBeltTimer > 0 ? 10 : 5) * (overdrive ? 2 : 1);
                  screenShake = Math.max(screenShake, 6);
                  spawnWave(mx, my, b.color, 84);
                  spawnBurst(mx, my, b.color, 18);
                  soundEngine.playWrestleSlam(b.champBeltTimer > 0);
                } else {
                  a.vx -= nx * 225;
                  a.vy -= ny * 225;
                  b.vx += nx * 225;
                  b.vy += ny * 225;
                  spawnWave(mx, my, '#FFFFFF', 64);
                  soundEngine.playWrestleSlam(false);
                }
              }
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
            syncHud();
            finishMatch();
          }
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          sw.life -= dt;
          const t = 1 - Math.max(0, sw.life / sw.maxLife);
          sw.radius = 14 + (sw.maxRadius - 14) * t;
          if (sw.life <= 0) shockwaves.splice(i, 1);
        }
        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }
        for (let i = callouts.length - 1; i >= 0; i--) {
          const c = callouts[i];
          c.y -= 28 * dt;
          c.life -= dt;
          if (c.life <= 0) callouts.splice(i, 1);
        }
        for (let i = cameraFlashes.length - 1; i >= 0; i--) {
          cameraFlashes[i].life -= dt;
          if (cameraFlashes[i].life <= 0) cameraFlashes.splice(i, 1);
        }
        screenShake = Math.max(0, screenShake - dt * 28);
      }

      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const overdrive = remaining <= 10 && countdownTimer <= 0;
      drawFullBleedStadium(overdrive, cssW, cssH);

      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);
      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scaleView, scaleView);
      if (screenShake > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * screenShake,
          (Math.random() - 0.5) * screenShake
        );
      }

      drawWrestlingRing(overdrive);
      drawGoldBelt();

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife) * 0.85;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const w of wrestlers) drawWrestler(w);

      drawRopesAndPosts();

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 20px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      if (!e.repeat) {
        if (k === ' ') padLungeQueueRef.current[1] = true;
        if (k === 'enter') padLungeQueueRef.current[2] = true;
        if (k === 'u') padLungeQueueRef.current[3] = true;
        if (k === 'r') padLungeQueueRef.current[4] = true;
      }
      keysHeldRef.current.add(k);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padLungeQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (Math.hypot(dx, dy) < 8) {
      padSteerRef.current[slotId] = { x: 0, y: 0 };
      return;
    }
    padSteerRef.current[slotId] = {
      x: Math.max(-1, Math.min(1, dx / 44)),
      y: Math.max(-1, Math.min(1, dy / 44)),
    };
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudWrestlers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} move and lunge`}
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
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 font-mono text-[11px] font-extrabold tabular-nums opacity-95">
          {hud.score} pts
        </span>
        <span className="text-[10px] sm:text-[11px] font-bold opacity-90 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          Slam!
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Wrestle"
        subtitle="Drag to move · Tap corner / Space to Slam rivals over the ropes · Grab Gold Belt!"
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
                  : 'border-rose-500/45 bg-[#141824] text-rose-200'
              }`}
            >
              {isFeverHud ? (
                <Zap className="h-3 w-3 text-amber-300" />
              ) : (
                <Timer className="h-3 w-3 text-rose-300" />
              )}
              {isFeverHud ? `OVERDRIVE 2X · ${timeLeft}s` : `${timeLeft}s`}
            </span>
            {hudWrestlers.map((w) => (
              <div
                key={w.id}
                className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                style={{ borderColor: w.color }}
              >
                <span
                  className={`player-badge-round p${w.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: w.id === 4 ? '#422006' : w.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {w.isAi ? 'AI' : `P${w.id}`}
                </span>
                <span>{w.score}</span>
                {w.champBeltTimer > 0 && <Flame className="h-3 w-3 text-amber-300" />}
                {w.streak >= 2 && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                    x{w.streak}
                  </span>
                )}
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={() => soundEngine.unlockNow()}
          className="block h-full w-full"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(244,63,94,0.85)]">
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
          gameTitle="Wrestle"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Wrestle"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
