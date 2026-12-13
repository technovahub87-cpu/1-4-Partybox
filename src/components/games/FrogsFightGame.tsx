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

interface PondFrog {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  hopTimer: number;
  tongueTimer: number;
  tongueCooldown: number;
  respawnTimer: number;
  score: number;
  fliesCaught: number;
  knockouts: number;
  streak: number;
  maxStreak: number;
}

interface PondFly {
  id: number;
  x: number;
  y: number;
  golden: boolean;
  phase: number;
}

interface LilyPad {
  cx: number;
  cy: number;
  r: number;
  notchAngle: number;
}

const ARENA_W = 880;
const ARENA_H = 560;
const MATCH_DURATION = 45;
const FEVER_THRESHOLD = 10;
const POND_RX = 392;
const POND_RY = 244;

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

export const FrogsFightGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<PondFrog[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padTongueQueueRef = useRef<Record<number, boolean>>({});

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

    const cx0 = ARENA_W / 2;
    const cy0 = ARENA_H / 2 + 6;

    const lilyPads: LilyPad[] = [
      { cx: cx0, cy: cy0, r: 146, notchAngle: 0.4 },
      { cx: cx0 - 210, cy: cy0 - 94, r: 124, notchAngle: 2.3 },
      { cx: cx0 + 210, cy: cy0 - 94, r: 124, notchAngle: -0.9 },
      { cx: cx0 - 210, cy: cy0 + 96, r: 124, notchAngle: 1.5 },
      { cx: cx0 + 210, cy: cy0 + 96, r: 124, notchAngle: -2.1 },
    ];

    const decoLotuses = [
      { x: 64, y: 82, scale: 1.18, phase: 0.2 },
      { x: ARENA_W - 64, y: 84, scale: 1.12, phase: 1.4 },
      { x: 68, y: ARENA_H - 72, scale: 1.14, phase: 2.3 },
      { x: ARENA_W - 68, y: ARENA_H - 74, scale: 1.2, phase: 3.1 },
    ];

    const total = playerCount === 1 ? 2 : playerCount;
    const spawns = [
      { x: cx0 - 185, y: cy0 + 88, face: -0.5 },
      { x: cx0 + 185, y: cy0 - 82, face: 2.6 },
      { x: cx0 - 185, y: cy0 - 82, face: 0.5 },
      { x: cx0 + 185, y: cy0 + 88, face: -2.6 },
    ];

    const players: PondFrog[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const sp = spawns[idx % spawns.length];
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        facing: sp.face,
        hopTimer: 0,
        tongueTimer: 0,
        tongueCooldown: 0,
        respawnTimer: 0,
        score: 0,
        fliesCaught: 0,
        knockouts: 0,
        streak: 0,
        maxStreak: 1,
      };
    });

    const isTeammate = (a: PondFrog, b: PondFrog) => {
      if (selectedMode !== '2v2') return false;
      return (a.id === 1 || a.id === 3) === (b.id === 1 || b.id === 3);
    };

    const flies: PondFly[] = [];
    let nextFlyId = 1;
    let flySpawnTimer = 0.45;
    let feverTriggered = false;
    let screenShake = 0;

    const ripples: Array<{ x: number; y: number; r: number; maxR: number; color: string; life: number }> = [];
    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      maxLife: number;
      size: number;
    }> = [];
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

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 120) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 75 + Math.random() * 230;
        const life = 0.42 + Math.random() * 0.36;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life,
          maxLife: life,
          size: 3.5 + Math.random() * 4.8,
        });
      }
    };

    const spawnRipple = (x: number, y: number, color: string, maxR = 96) => {
      if (ripples.length >= 24) ripples.shift();
      ripples.push({ x, y, r: 18, maxR, color, life: 0.45 });
    };

    const snapTongue = (p: PondFrog, isFinalTen: boolean) => {
      if (p.tongueCooldown > 0 || p.respawnTimer > 0) return;
      p.tongueTimer = 0.24;
      p.tongueCooldown = isFinalTen ? 0.36 : 0.42;
      const feverMult = isFinalTen ? 2 : 1;

      soundEngine.playFrogTongue();
      spawnRipple(p.x, p.y, 'rgba(134, 239, 172, 0.72)', 74);

      const tipMax = 186;
      const ux = Math.cos(p.facing);
      const uy = Math.sin(p.facing);

      for (let fi = flies.length - 1; fi >= 0; fi--) {
        const f = flies[fi];
        const dx = f.x - p.x;
        const dy = f.y - p.y;
        const proj = dx * ux + dy * uy;
        const perp = Math.abs(dx * -uy + dy * ux);
        if (proj > 6 && proj < tipMax + 24 && perp < 40) {
          p.fliesCaught += 1;
          p.streak += 1;
          const streakMult = Math.min(4, Math.max(1, p.streak));
          if (streakMult > p.maxStreak) p.maxStreak = streakMult;

          const base = f.golden ? 20 : 10;
          const pts = base * streakMult * feverMult;
          p.score += pts;

          soundEngine.playOrbEat(f.golden ? 'gold' : 'pearl');
          if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
          if (f.golden) screenShake = Math.max(screenShake, 0.24);

          spawnBurst(f.x, f.y, f.golden ? '#FACC15' : '#4ADE80', f.golden ? 22 : 16);
          spawnRipple(f.x, f.y, f.golden ? '#FDE047' : '#86EFAC', f.golden ? 96 : 72);
          if (callouts.length >= 16) callouts.shift();
          const multTag = streakMult >= 2 ? ` · x${streakMult}` : '';
          callouts.push({
            x: f.x,
            y: f.y - 24,
            text: f.golden ? `+${pts} GOLD FLY${multTag}!` : `+${pts}${multTag}`,
            color: f.golden ? '#FEF08A' : '#86EFAC',
            life: 0.95,
            scale: f.golden ? 1.24 : streakMult >= 3 ? 1.14 : 1.05,
          });
          flies.splice(fi, 1);
          syncHud();
          return;
        }
      }

      for (const other of players) {
        if (other.id === p.id || other.respawnTimer > 0 || isTeammate(p, other)) continue;
        const dx = other.x - p.x;
        const dy = other.y - p.y;
        const proj = dx * ux + dy * uy;
        const perp = Math.abs(dx * -uy + dy * ux);
        if (proj > 10 && proj < tipMax + 24 && perp < 44) {
          const shove = 480;
          other.vx += ux * shove;
          other.vy += uy * shove;
          const pts = 10 * feverMult;
          p.score += pts;
          screenShake = Math.max(screenShake, 0.26);
          soundEngine.playClash(1.2);
          spawnRipple(other.x, other.y, '#FB7185', 86);
          spawnBurst(other.x, other.y, '#FB7185', 16);
          if (callouts.length >= 16) callouts.shift();
          callouts.push({
            x: other.x,
            y: other.y - 28,
            text: `SLAP! +${pts}`,
            color: '#FDE047',
            life: 0.85,
            scale: 1.12,
          });

          const edgeCheck = Math.hypot((other.x + ux * 34 - cx0) / POND_RX, (other.y + uy * 34 - cy0) / POND_RY);
          if (edgeCheck > 0.96) {
            p.knockouts += 1;
            p.streak += 1;
            const streakMult = Math.min(4, Math.max(1, p.streak));
            if (streakMult > p.maxStreak) p.maxStreak = streakMult;

            const koPts = 25 * streakMult * feverMult;
            p.score += koPts;
            other.respawnTimer = 1.25;
            other.streak = 0;
            screenShake = Math.max(screenShake, 0.48);
            soundEngine.playFrogSplash();
            soundEngine.playStreakChime(streakMult);
            spawnRipple(other.x, other.y, '#38BDF8', 120);
            spawnBurst(other.x, other.y, '#38BDF8', 26);
            if (callouts.length >= 16) callouts.shift();
            callouts.push({
              x: other.x,
              y: other.y - 48,
              text: streakMult >= 2 ? `SPLASH KO x${streakMult}! +${koPts}` : `SPLASH KO! +${koPts}`,
              color: '#38BDF8',
              life: 1.15,
              scale: 1.28,
            });
          }
          syncHud();
          break;
        }
      }
    };

    const keyDown = (e: KeyboardEvent) => {
      const low = e.key.toLowerCase();
      if ((low === 'escape' || low === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      keysHeldRef.current.add(e.code);
      if (e.repeat || isPausedRef.current || finished || countdownTimer > 0) return;
      const isFinalTen = remaining <= FEVER_THRESHOLD;
      const code = e.code;
      if (code === 'Space') {
        e.preventDefault();
        const p1 = players.find((p) => p.id === 1 && !p.isAi);
        if (p1) snapTongue(p1, isFinalTen);
      } else if (code === 'Enter') {
        e.preventDefault();
        const p2 = players.find((p) => p.id === 2 && !p.isAi);
        if (p2) snapTongue(p2, isFinalTen);
      } else if (code === 'KeyU') {
        const p3 = players.find((p) => p.id === 3 && !p.isAi);
        if (p3) snapTongue(p3, isFinalTen);
      } else if (code === 'KeyR') {
        const p4 = players.find((p) => p.id === 4 && !p.isAi);
        if (p4) snapTongue(p4, isFinalTen);
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    const drawLotus = (x: number, y: number, sc: number, phase: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sc, sc);
      ctx.rotate(Math.sin(elapsed * 0.9 + phase) * 0.08);

      ctx.fillStyle = '#16A34A';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 36, 0.25, Math.PI * 2 - 0.25);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3);
        const pg = ctx.createRadialGradient(0, -10, 2, 0, -10, 15);
        pg.addColorStop(0, '#FDF2F8');
        pg.addColorStop(0.55, '#F472B6');
        pg.addColorStop(1, '#BE185D');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.ellipse(0, -13, 6.5, 11.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    };

    const drawFrog = (p: PondFrog) => {
      if (p.respawnTimer > 0) return;
      ctx.save();

      if (p.tongueTimer > 0) {
        const prog = Math.sin((p.tongueTimer / 0.24) * Math.PI);
        const reach = prog * 182;
        const tx = p.x + Math.cos(p.facing) * reach;
        const ty = p.y + Math.sin(p.facing) * reach;
        const sx = p.x + Math.cos(p.facing) * 18;
        const sy = p.y + Math.sin(p.facing) * 18;

        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 13.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.strokeStyle = '#FB7185';
        ctx.lineWidth = 8.2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.fillStyle = '#F43F5E';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(tx, ty, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.translate(p.x, p.y);
      ctx.rotate(p.facing);

      const hopStretch = 1 + Math.sin(p.hopTimer) * 0.09;
      ctx.scale(hopStretch * 1.88, (2 - hopStretch) * 1.88);

      ctx.fillStyle = 'rgba(2, 44, 34, 0.44)';
      ctx.beginPath();
      ctx.ellipse(-2, 5, 24, 19.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-6, side * 12);
        ctx.bezierCurveTo(-19, side * 25, -25, side * 14, -14, side * 8);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.ellipse(9, side * 16, 7.5, 4.5, side * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      const fg = ctx.createRadialGradient(-4, -5, 3, 0, 0, 22);
      fg.addColorStop(0, '#FFFFFF');
      fg.addColorStop(0.28, p.color);
      fg.addColorStop(1, '#0F172A');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.ellipse(0, 0, 21.5, 18.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.24)';
      ctx.beginPath();
      ctx.ellipse(-4, 0, 10, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(251, 113, 133, 0.65)';
      ctx.beginPath();
      ctx.arc(8, -11.5, 3.8, 0, Math.PI * 2);
      ctx.arc(8, 11.5, 3.8, 0, Math.PI * 2);
      ctx.fill();

      for (const ey of [-8.5, 8.5]) {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(10, ey, 6.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#090514';
        ctx.beginPath();
        ctx.arc(11.8, ey, 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(10.8, ey - 1.2, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      ctx.save();
      ctx.font = '900 14px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.5;
      const label = p.isAi ? 'AI' : `P${p.id}`;
      ctx.strokeText(label, p.x, p.y + 60);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, p.x, p.y + 60);
      ctx.restore();
    };

    const renderScene = () => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#042F2E';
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

      const pondBg = ctx.createRadialGradient(
        cx0,
        cy0,
        60,
        cx0,
        cy0,
        Math.max(vr - vl, vb - vt) * 0.65
      );
      pondBg.addColorStop(0, isFinalTen ? '#14B8A6' : '#0D9488');
      pondBg.addColorStop(0.55, '#0F766E');
      pondBg.addColorStop(1, '#042F2E');
      ctx.fillStyle = pondBg;
      tracePolygonPath(ctx, vl - 40, vt - 40, vr + 40, vb + 40);
      ctx.fill();

      ctx.strokeStyle = isFinalTen ? 'rgba(253, 224, 71, 0.16)' : 'rgba(153, 246, 228, 0.12)';
      ctx.lineWidth = 2.8;
      for (let k = 0.4; k <= 1.15; k += 0.25) {
        const wave = Math.sin(elapsed * 2 + k * 4) * 5;
        ctx.beginPath();
        ctx.ellipse(cx0, cy0, POND_RX * k + wave, POND_RY * k + wave, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (const dl of decoLotuses) {
        drawLotus(dl.x, dl.y, dl.scale, dl.phase);
      }

      ctx.strokeStyle = isFinalTen ? 'rgba(253, 224, 71, 0.65)' : 'rgba(153, 246, 228, 0.42)';
      ctx.lineWidth = 5;
      ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.ellipse(cx0, cy0, POND_RX, POND_RY, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const rp of ripples) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, rp.life * 2);
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = 3.8;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const pad of lilyPads) {
        ctx.save();
        ctx.translate(pad.cx, pad.cy);
        ctx.rotate(pad.notchAngle + Math.sin(elapsed * 1.2 + pad.cx) * 0.04);

        ctx.fillStyle = 'rgba(2, 44, 34, 0.45)';
        ctx.beginPath();
        ctx.arc(5, 8, pad.r, 0.22, Math.PI * 2 - 0.22);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();

        const lg = ctx.createRadialGradient(-22, -22, 16, 0, 0, pad.r);
        lg.addColorStop(0, '#4ADE80');
        lg.addColorStop(0.65, '#16A34A');
        lg.addColorStop(1, '#14532D');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(0, 0, pad.r, 0.22, Math.PI * 2 - 0.22);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.strokeStyle = 'rgba(187, 247, 208, 0.36)';
        ctx.lineWidth = 1.8;
        for (let a = 0.55; a < Math.PI * 2 - 0.45; a += 0.72) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * (pad.r * 0.84), Math.sin(a) * (pad.r * 0.84));
          ctx.stroke();
        }
        ctx.restore();
      }

      if (isFinalTen) {
        ctx.save();
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        const fText = 'POND FRENZY · 2X POINTS!';
        ctx.strokeText(fText, cx0, 28);
        ctx.fillStyle = '#FEF08A';
        ctx.fillText(fText, cx0, 28);
        ctx.restore();
      }

      for (const f of flies) {
        const bobX = f.x + Math.sin(elapsed * 5 + f.phase) * 7;
        const bobY = f.y + Math.cos(elapsed * 6 + f.phase) * 6;
        const wingBeat = Math.sin(elapsed * 32) * 3.5;

        ctx.save();
        ctx.translate(bobX, bobY);
        ctx.scale(1.58, 1.58);

        if (f.golden) {
          const aura = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
          aura.addColorStop(0, 'rgba(250, 204, 21, 0.6)');
          aura.addColorStop(1, 'rgba(250, 204, 21, 0)');
          ctx.fillStyle = aura;
          ctx.beginPath();
          ctx.arc(0, 0, 22, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = f.golden ? '#D97706' : '#0284C7';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(-9, 1, 7.5, 2.8, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
        ctx.beginPath();
        ctx.ellipse(-4, -6 + wingBeat * 0.3, 9.5, 4, -0.5, 0, Math.PI * 2);
        ctx.ellipse(5, -6 - wingBeat * 0.3, 9.5, 4, 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const fg = ctx.createRadialGradient(-2, -2, 1, 0, 0, 8);
        fg.addColorStop(0, '#FFFFFF');
        fg.addColorStop(0.45, f.golden ? '#FACC15' : '#4ADE80');
        fg.addColorStop(1, f.golden ? '#A16207' : '#15803D');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.ellipse(0, 0, 8.5, 5.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      players.forEach(drawFrog);

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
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
        scoreLabel: `${p.score} pts · ${p.knockouts} KO`,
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
            ? '2v2 Pond Draw!'
            : aWins
            ? 'Team A (P1 + P3) Rules the Pond!'
            : 'Team B (P2 + P4) Rules the Pond!';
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
          winners.length > 1 ? 'Co-Kings of the Lily Pond!' : `${winners[0].name} Rules the Pond!`;
        subline = `${topScore} pts · ${winners[0].fliesCaught} flies & ${winners[0].knockouts} splash KOs`;
      }

      const totalFlies = players.reduce((acc, p) => acc + p.fliesCaught, 0);
      const totalKos = players.reduce((acc, p) => acc + p.knockouts, 0);
      const bestStreak = Math.max(...players.map((p) => p.maxStreak), 1);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Flies Snagged: ${totalFlies}`,
          `Splash KOs: ${totalKos}`,
          `Peak Multiplier: x${bestStreak}`,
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

        for (let i = ripples.length - 1; i >= 0; i--) {
          const rp = ripples[i];
          rp.r += (rp.maxR - rp.r) * Math.min(1, dt * 10);
          rp.life -= dt;
          if (rp.life <= 0) ripples.splice(i, 1);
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

          if (isFinalTen && !feverTriggered) {
            feverTriggered = true;
            setIsFeverHud(true);
            screenShake = 0.52;
            soundEngine.playFrenzyAlert();
            spawnRipple(cx0, cy0, '#FACC15', 340);
            callouts.push({
              x: cx0,
              y: cy0 - 65,
              text: 'POND FRENZY · 2X!',
              color: '#FDE047',
              life: 1.5,
              scale: 1.42,
            });
          }

          flySpawnTimer -= dt;
          const maxFlies = isFinalTen ? 7 : 5;
          if (flySpawnTimer <= 0 && flies.length < maxFlies) {
            flySpawnTimer = isFinalTen ? 0.55 : 1.0;
            const ang = Math.random() * Math.PI * 2;
            const rad = 0.12 + Math.random() * 0.72;
            flies.push({
              id: nextFlyId++,
              x: cx0 + Math.cos(ang) * POND_RX * rad,
              y: cy0 + Math.sin(ang) * POND_RY * rad,
              golden: Math.random() < (isFinalTen ? 0.48 : 0.34),
              phase: Math.random() * Math.PI * 2,
            });
          }

          const keys = keysHeldRef.current;

          players.forEach((p, idx) => {
            if (p.tongueTimer > 0) p.tongueTimer = Math.max(0, p.tongueTimer - dt);
            if (p.tongueCooldown > 0) p.tongueCooldown = Math.max(0, p.tongueCooldown - dt);

            if (p.respawnTimer > 0) {
              p.respawnTimer -= dt;
              if (p.respawnTimer <= 0) {
                p.respawnTimer = 0;
                const sp = spawns[idx % spawns.length];
                p.x = sp.x;
                p.y = sp.y;
                p.vx = 0;
                p.vy = 0;
                spawnRipple(p.x, p.y, p.color, 82);
              }
              return;
            }

            if (padTongueQueueRef.current[p.id]) {
              padTongueQueueRef.current[p.id] = false;
              snapTongue(p, isFinalTen);
            }

            let ix = 0;
            let iy = 0;

            if (p.isAi) {
              const normEdge = Math.hypot((p.x - cx0) / POND_RX, (p.y - cy0) / POND_RY);
              if (normEdge > 0.82) {
                ix = cx0 - p.x;
                iy = cy0 - p.y;
              } else {
                let targetX = cx0;
                let targetY = cy0;
                let bestScore = Infinity;
                for (const f of flies) {
                  const d = Math.hypot(f.x - p.x, f.y - p.y) - (f.golden ? 85 : 0);
                  if (d < bestScore) {
                    bestScore = d;
                    targetX = f.x;
                    targetY = f.y;
                  }
                }
                const foe = players.find((o) => o.id !== p.id && o.respawnTimer <= 0 && !isTeammate(p, o));
                if (
                  foe &&
                  (flies.length === 0 ||
                    Math.hypot((foe.x - cx0) / POND_RX, (foe.y - cy0) / POND_RY) > 0.72)
                ) {
                  targetX = foe.x;
                  targetY = foe.y;
                }
                ix = targetX - p.x;
                iy = targetY - p.y;
                const d = Math.hypot(ix, iy);
                if (d < 175 && p.tongueCooldown <= 0) {
                  p.facing = Math.atan2(iy, ix);
                  snapTongue(p, isFinalTen);
                }
              }
            } else {
              const pad = padSteerRef.current[p.id] ?? { x: 0, y: 0 };
              ix += pad.x;
              iy += pad.y;
              if (p.id === 1) {
                if (keys.has('KeyA') || (playerCount === 1 && keys.has('ArrowLeft'))) ix -= 1;
                if (keys.has('KeyD') || (playerCount === 1 && keys.has('ArrowRight'))) ix += 1;
                if (keys.has('KeyW') || (playerCount === 1 && keys.has('ArrowUp'))) iy -= 1;
                if (keys.has('KeyS') || (playerCount === 1 && keys.has('ArrowDown'))) iy += 1;
              } else if (p.id === 2) {
                if (keys.has('ArrowLeft')) ix -= 1;
                if (keys.has('ArrowRight')) ix += 1;
                if (keys.has('ArrowUp')) iy -= 1;
                if (keys.has('ArrowDown')) iy += 1;
              } else if (p.id === 3) {
                if (keys.has('KeyJ')) ix -= 1;
                if (keys.has('KeyL')) ix += 1;
                if (keys.has('KeyI')) iy -= 1;
                if (keys.has('KeyK')) iy += 1;
              } else if (p.id === 4) {
                if (keys.has('KeyF')) ix -= 1;
                if (keys.has('KeyH')) ix += 1;
                if (keys.has('KeyT')) iy -= 1;
                if (keys.has('KeyG')) iy += 1;
              }
            }

            const mag = Math.hypot(ix, iy);
            if (mag > 0.08) {
              const nx = ix / mag;
              const ny = iy / mag;
              const accel = isFinalTen ? 960 : 880;
              p.vx += nx * accel * dt;
              p.vy += ny * accel * dt;
              p.facing = Math.atan2(ny, nx);
              p.hopTimer += dt * 15;
            }

            p.vx *= Math.pow(0.06, dt);
            p.vy *= Math.pow(0.06, dt);
            p.x += p.vx * dt;
            p.y += p.vy * dt;

            if (Math.hypot((p.x - cx0) / POND_RX, (p.y - cy0) / POND_RY) > 1.02) {
              p.respawnTimer = 1.2;
              p.streak = 0;
              p.score = Math.max(0, p.score - 10);
              screenShake = Math.max(screenShake, 0.32);
              soundEngine.playFrogSplash();
              spawnRipple(p.x, p.y, '#38BDF8', 105);
              spawnBurst(p.x, p.y, '#38BDF8', 20);
              if (callouts.length >= 16) callouts.shift();
              callouts.push({
                x: p.x,
                y: p.y - 24,
                text: 'SPLASH! -10',
                color: '#7DD3FC',
                life: 0.9,
                scale: 1.12,
              });
            }
          });

          for (let i = 0; i < players.length; i++) {
            for (let j = i + 1; j < players.length; j++) {
              const a = players[i];
              const b = players[j];
              if (a.respawnTimer > 0 || b.respawnTimer > 0) continue;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              if (dist < 54 && dist > 0.01) {
                const nx = dx / dist;
                const ny = dy / dist;
                const push = (54 - dist) * 0.5;
                a.x -= nx * push;
                a.y -= ny * push;
                b.x += nx * push;
                b.y += ny * push;
                a.vx -= nx * 155;
                a.vy -= ny * 155;
                b.vx += nx * 155;
                b.vy += ny * 155;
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
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    padTongueQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = {
      x: Math.max(-1, Math.min(1, (e.clientX - origin.x) / 26)),
      y: Math.max(-1, Math.min(1, (e.clientY - origin.y) / 26)),
    };
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const mult = Math.min(4, Math.max(1, hud.streak));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} hop and snap tongue`}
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
        title="Frogs Fight"
        subtitle="Drag pad / steer keys to hop across lily pads · Tap corner / Space to Snap Tongue & shove rivals!"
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
                  : 'border-emerald-400/50 bg-[#141824] text-emerald-200'
              }`}
            >
              <Timer className="h-3 w-3 text-emerald-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                FEVER 2X
              </span>
            )}
            {hudPlayers.map((p) => {
              const mult = Math.min(4, Math.max(1, p.streak));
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(34,197,94,0.85)]">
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
          gameTitle="Frogs Fight"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Frogs Fight"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
