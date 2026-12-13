import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Sparkles, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface EmitterPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  x: number;
  y: number;
  baseAngle: number;
  aimAngle: number;
  aimSweepDir: number;
  aimSweepTimer: number;
  cooldown: number;
  maxCooldown: number;
  recoil: number;
  overloadTimer: number;
  score: number;
  hits: number;
  bestBounce: number;
  streak: number;
  aiThinkTimer: number;
}

interface MirrorSlab {
  id: number;
  x: number;
  y: number;
  halfLen: number;
  angle: number;
  angVel: number;
  flash: number;
  kind: 'silver' | 'prism';
}

interface CrystalTarget {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  kind: 'ruby' | 'sapphire' | 'gold' | 'mine';
  rot: number;
  rotSpeed: number;
  pulse: number;
  hitAnim: number;
}

interface BeamSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  bounceIdx: number;
}

interface ActiveBeam {
  ownerId: 1 | 2 | 3 | 4;
  color: string;
  segments: BeamSegment[];
  life: number;
  maxLife: number;
  totalPoints: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface ShockRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface CalloutText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const ARENA_W = 1040;
const ARENA_H = 620;
const MATCH_DURATION = 50;
const PLAY_L = 56;
const PLAY_R = ARENA_W - 56;
const PLAY_T = 46;
const PLAY_B = ARENA_H - 46;

function tracePoly(ctx: CanvasRenderingContext2D, pts: Array<[number, number]>) {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}

function traceCurvedCapsule(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const cr = Math.min(r, w * 0.45, h * 0.45);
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

function normalizeAngle(a: number): number {
  let res = a;
  while (res > Math.PI) res -= Math.PI * 2;
  while (res < -Math.PI) res += Math.PI * 2;
  return res;
}

function raySegmentIntersect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { t: number; x: number; y: number; nx: number; ny: number } | null {
  const sx = bx - ax;
  const sy = by - ay;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-6) return null;
  const qpx = ax - ox;
  const qpy = ay - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * dy - qpy * dx) / denom;
  if (t > 4 && u >= 0 && u <= 1) {
    const len = Math.hypot(sx, sy) || 1;
    let nx = -sy / len;
    let ny = sx / len;
    if (nx * dx + ny * dy > 0) {
      nx = -nx;
      ny = -ny;
    }
    return { t, x: ox + dx * t, y: oy + dy * t, nx, ny };
  }
  return null;
}

function rayCircleIntersect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  r: number
): { t: number; x: number; y: number } | null {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - 4 * c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) * 0.5;
  if (t1 > 6) {
    return { t: t1, x: ox + dx * t1, y: oy + dy * t1 };
  }
  const t2 = (-b + sqrtD) * 0.5;
  if (t2 > 6) {
    return { t: t2, x: ox + dx * t2, y: oy + dy * t2 };
  }
  return null;
}

export const LaserMirrorDuelGame: React.FC<ActiveGameProps> = ({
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
  const [isHyperHud, setIsHyperHud] = useState(false);
  const [hudPlayers, setHudPlayers] = useState<EmitterPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});
  const [showBanner, setShowBanner] = useState(true);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, number>>({});
  const padFireQueueRef = useRef<Record<number, boolean>>({});
  const padOriginRef = useRef<Record<number, { x: number; pointerId: number } | null>>({});
  const canvasAimRef = useRef<{ angle: number | null; fire: boolean }>({
    angle: null,
    fire: false,
  });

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
    setIsHyperHud(false);
    setCountdownText('3');
    setTimeLeft(MATCH_DURATION);
    setShowBanner(true);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    if (countdownText !== '') return;
    const t = window.setTimeout(() => setShowBanner(false), 3200);
    return () => window.clearTimeout(t);
  }, [countdownText, matchSeed]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const total = playerCount === 1 ? 2 : playerCount;

    const cornerPos = (id: 1 | 2 | 3 | 4): { x: number; y: number; baseAngle: number } => {
      if (total === 2) {
        return id === 1
          ? { x: 108, y: ARENA_H - 96, baseAngle: -0.52 }
          : { x: ARENA_W - 108, y: 96, baseAngle: Math.PI - 0.52 };
      }
      if (id === 1) return { x: 108, y: ARENA_H - 94, baseAngle: -0.54 };
      if (id === 2) return { x: ARENA_W - 108, y: ARENA_H - 94, baseAngle: -Math.PI + 0.54 };
      if (id === 3) return { x: 108, y: 94, baseAngle: 0.54 };
      return { x: ARENA_W - 108, y: 94, baseAngle: Math.PI - 0.54 };
    };

    const players: EmitterPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const pos = cornerPos(slot.id);
      return {
        id: slot.id,
        name: isAi ? `AI Prism` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        x: pos.x,
        y: pos.y,
        baseAngle: pos.baseAngle,
        aimAngle: pos.baseAngle,
        aimSweepDir: idx % 2 === 0 ? 1 : -1,
        aimSweepTimer: 0,
        cooldown: 0,
        maxCooldown: 0.44,
        recoil: 0,
        overloadTimer: 0,
        score: 0,
        hits: 0,
        bestBounce: 0,
        streak: 0,
        aiThinkTimer: 0.45 + idx * 0.12,
      };
    });

    const mirrors: MirrorSlab[] = [
      { id: 1, x: ARENA_W * 0.5, y: ARENA_H * 0.5, halfLen: 64, angle: 0.42, angVel: 0.34, flash: 0, kind: 'prism' },
      { id: 2, x: ARENA_W * 0.31, y: ARENA_H * 0.32, halfLen: 56, angle: -0.58, angVel: -0.28, flash: 0, kind: 'silver' },
      { id: 3, x: ARENA_W * 0.69, y: ARENA_H * 0.68, halfLen: 56, angle: -0.58, angVel: -0.28, flash: 0, kind: 'silver' },
      { id: 4, x: ARENA_W * 0.31, y: ARENA_H * 0.68, halfLen: 52, angle: 0.68, angVel: 0.25, flash: 0, kind: 'silver' },
      { id: 5, x: ARENA_W * 0.69, y: ARENA_H * 0.32, halfLen: 52, angle: 0.68, angVel: 0.25, flash: 0, kind: 'silver' },
    ];

    let nextCrystalId = 1;
    const makeCrystal = (forceGood = false): CrystalTarget => {
      const roll = Math.random();
      const kind: CrystalTarget['kind'] =
        !forceGood && roll < 0.14
          ? 'mine'
          : roll < 0.32
            ? 'gold'
            : roll < 0.62
              ? 'sapphire'
              : 'ruby';
      const angle = Math.random() * Math.PI * 2;
      const speed = kind === 'gold' ? 68 : 42;
      const cx = 240 + Math.random() * (ARENA_W - 480);
      const cy = 135 + Math.random() * (ARENA_H - 270);
      return {
        id: nextCrystalId++,
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: kind === 'gold' ? 24 : kind === 'mine' ? 21 : 23,
        kind,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() > 0.5 ? 1 : -1) * (1.2 + Math.random() * 1.1),
        pulse: Math.random() * Math.PI * 2,
        hitAnim: 0,
      };
    };

    const crystals: CrystalTarget[] = [
      makeCrystal(true),
      makeCrystal(true),
      makeCrystal(true),
      makeCrystal(true),
      makeCrystal(false),
      makeCrystal(true),
    ];

    const beams: ActiveBeam[] = [];
    const particles: BurstParticle[] = [];
    const shockRings: ShockRing[] = [];
    const callouts: CalloutText[] = [];

    const spawnParticles = (x: number, y: number, color: string, count: number) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 210;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color,
          size: 3 + Math.random() * 5,
          life: 0.48 + Math.random() * 0.25,
          maxLife: 0.72,
        });
      }
    };

    const fireBeam = (p: EmitterPlayer, hyper: boolean) => {
      if (p.cooldown > 0 || p.overloadTimer > 0) return;
      p.cooldown = hyper ? 0.34 : p.maxCooldown;
      p.recoil = 1;

      const barrelLen = 44;
      let ox = p.x + Math.cos(p.aimAngle) * barrelLen;
      let oy = p.y + Math.sin(p.aimAngle) * barrelLen;
      let dx = Math.cos(p.aimAngle);
      let dy = Math.sin(p.aimAngle);

      const segments: BeamSegment[] = [];
      let totalPts = 0;
      let hitMine = false;
      let hitCrystal = false;
      let bounces = 0;

      const walls: Array<[number, number, number, number]> = [
        [PLAY_L, PLAY_T, PLAY_R, PLAY_T],
        [PLAY_R, PLAY_T, PLAY_R, PLAY_B],
        [PLAY_R, PLAY_B, PLAY_L, PLAY_B],
        [PLAY_L, PLAY_B, PLAY_L, PLAY_T],
      ];

      for (let step = 0; step < 5; step++) {
        let bestT = Infinity;
        let bestType: 'mirror' | 'crystal' | 'wall' | null = null;
        let bestMirror: MirrorSlab | null = null;
        let bestCrystal: CrystalTarget | null = null;
        let hitX = ox + dx * 1200;
        let hitY = oy + dy * 1200;
        let hitNx = -dx;
        let hitNy = -dy;

        for (const m of mirrors) {
          const mx = Math.cos(m.angle) * m.halfLen;
          const my = Math.sin(m.angle) * m.halfLen;
          const hit = raySegmentIntersect(ox, oy, dx, dy, m.x - mx, m.y - my, m.x + mx, m.y + my);
          if (hit && hit.t < bestT) {
            bestT = hit.t;
            bestType = 'mirror';
            bestMirror = m;
            hitX = hit.x;
            hitY = hit.y;
            hitNx = hit.nx;
            hitNy = hit.ny;
          }
        }

        for (const c of crystals) {
          const hit = rayCircleIntersect(ox, oy, dx, dy, c.x, c.y, c.radius + 5);
          if (hit && hit.t < bestT) {
            bestT = hit.t;
            bestType = 'crystal';
            bestCrystal = c;
            hitX = hit.x;
            hitY = hit.y;
          }
        }

        for (const [wx1, wy1, wx2, wy2] of walls) {
          const hit = raySegmentIntersect(ox, oy, dx, dy, wx1, wy1, wx2, wy2);
          if (hit && hit.t < bestT) {
            bestT = hit.t;
            bestType = 'wall';
            hitX = hit.x;
            hitY = hit.y;
            hitNx = hit.nx;
            hitNy = hit.ny;
          }
        }

        segments.push({ x1: ox, y1: oy, x2: hitX, y2: hitY, bounceIdx: step });

        if (bestType === 'crystal' && bestCrystal) {
          hitCrystal = true;
          if (bestCrystal.kind === 'mine') {
            hitMine = true;
            p.score = Math.max(0, p.score - 10);
            p.streak = 0;
            p.overloadTimer = 0.85;
            soundEngine.playLaserZap();
            spawnParticles(bestCrystal.x, bestCrystal.y, '#EF4444', 18);
            shockRings.push({
              x: bestCrystal.x,
              y: bestCrystal.y,
              radius: 10,
              maxRadius: 72,
              color: '#EF4444',
              life: 0.36,
              maxLife: 0.36,
            });
            callouts.push({
              x: bestCrystal.x,
              y: bestCrystal.y - 16,
              vy: -42,
              text: '-10 OVERLOAD!',
              color: '#FCA5A5',
              life: 0.85,
              maxLife: 0.85,
            });
          } else {
            const baseVal =
              bestCrystal.kind === 'gold' ? 40 : bestCrystal.kind === 'sapphire' ? 25 : 15;
            const bounceMult = 1 + bounces;
            const hyperMult = hyper ? 2 : 1;
            const gained = baseVal * bounceMult * hyperMult;
            totalPts += gained;
            p.score += gained;
            p.hits += 1;
            p.streak += 1;
            p.bestBounce = Math.max(p.bestBounce, bounces);

            const gemColor =
              bestCrystal.kind === 'gold'
                ? '#FACC15'
                : bestCrystal.kind === 'sapphire'
                  ? '#38BDF8'
                  : '#FB7185';
            spawnParticles(bestCrystal.x, bestCrystal.y, gemColor, 18 + bounces * 5);
            shockRings.push({
              x: bestCrystal.x,
              y: bestCrystal.y,
              radius: 10,
              maxRadius: 58 + bounces * 16,
              color: gemColor,
              life: 0.38,
              maxLife: 0.38,
            });
            callouts.push({
              x: bestCrystal.x,
              y: bestCrystal.y - 18,
              vy: -48,
              text: bounces > 0 ? `+${gained} (${bounces + 1}x BANK!)` : `+${gained}`,
              color: bounces > 0 ? '#FDE047' : '#FFFFFF',
              life: 0.9,
              maxLife: 0.9,
            });
            if (bounces >= 1) {
              soundEngine.playMirrorBounce(bounces + 1);
            } else {
              soundEngine.playPrismShatter();
            }
          }

          const idx = crystals.findIndex((c) => c.id === bestCrystal!.id);
          if (idx >= 0) {
            crystals.splice(idx, 1, makeCrystal(Math.random() < 0.82));
          }
          break;
        }

        if (bestType === 'mirror' && bestMirror) {
          bounces += 1;
          bestMirror.flash = 1;
          const dot = dx * hitNx + dy * hitNy;
          dx = dx - 2 * dot * hitNx;
          dy = dy - 2 * dot * hitNy;
          ox = hitX + dx * 3;
          oy = hitY + dy * 3;
          spawnParticles(hitX, hitY, bestMirror.kind === 'prism' ? '#FACC15' : '#A5F3FC', 8);
          shockRings.push({
            x: hitX,
            y: hitY,
            radius: 6,
            maxRadius: 34,
            color: bestMirror.kind === 'prism' ? '#FACC15' : '#67E8F9',
            life: 0.24,
            maxLife: 0.24,
          });
          continue;
        }

        if (bestType === 'wall') {
          if (step === 0) {
            // Allow 1 wall crystal bank!
            bounces += 1;
            const dot = dx * hitNx + dy * hitNy;
            dx = dx - 2 * dot * hitNx;
            dy = dy - 2 * dot * hitNy;
            ox = hitX + dx * 3;
            oy = hitY + dy * 3;
            spawnParticles(hitX, hitY, p.color, 6);
            continue;
          }
          spawnParticles(hitX, hitY, p.color, 6);
          break;
        }
        break;
      }

      if (!hitCrystal && !hitMine) {
        p.streak = 0;
        soundEngine.playPrismBeam();
      }

      beams.push({
        ownerId: p.id,
        color: p.color,
        segments,
        life: 0.28,
        maxLife: 0.28,
        totalPoints: totalPts,
      });
    };

    const scoreBeamCandidate = (ox: number, oy: number, angle: number): number => {
      let cx = ox + Math.cos(angle) * 44;
      let cy = oy + Math.sin(angle) * 44;
      let dx = Math.cos(angle);
      let dy = Math.sin(angle);
      let bounces = 0;
      for (let step = 0; step < 3; step++) {
        let bestT = Infinity;
        let bestType: 'mirror' | 'crystal' | null = null;
        let bestMirror: MirrorSlab | null = null;
        let bestCrystal: CrystalTarget | null = null;
        let hitX = cx;
        let hitY = cy;
        let hitNx = 0;
        let hitNy = 0;

        for (const m of mirrors) {
          const mx = Math.cos(m.angle) * m.halfLen;
          const my = Math.sin(m.angle) * m.halfLen;
          const hit = raySegmentIntersect(cx, cy, dx, dy, m.x - mx, m.y - my, m.x + mx, m.y + my);
          if (hit && hit.t < bestT) {
            bestT = hit.t;
            bestType = 'mirror';
            bestMirror = m;
            hitX = hit.x;
            hitY = hit.y;
            hitNx = hit.nx;
            hitNy = hit.ny;
          }
        }
        for (const c of crystals) {
          const hit = rayCircleIntersect(cx, cy, dx, dy, c.x, c.y, c.radius + 3);
          if (hit && hit.t < bestT) {
            bestT = hit.t;
            bestType = 'crystal';
            bestCrystal = c;
          }
        }

        if (bestType === 'crystal' && bestCrystal) {
          if (bestCrystal.kind === 'mine') return -100;
          const base = bestCrystal.kind === 'gold' ? 40 : bestCrystal.kind === 'sapphire' ? 25 : 15;
          return base * (1 + bounces);
        }
        if (bestType === 'mirror' && bestMirror) {
          bounces += 1;
          const dot = dx * hitNx + dy * hitNy;
          dx = dx - 2 * dot * hitNx;
          dy = dy - 2 * dot * hitNy;
          cx = hitX + dx * 3;
          cy = hitY + dy * 3;
          continue;
        }
        break;
      }
      return 0;
    };

    let countdownTimer = 2.1;
    let countdownStep = 3;
    let matchTimer = MATCH_DURATION;
    let matchPhase: 'countdown' | 'playing' | 'ended' = 'countdown';
    let lastHyper = false;
    let hudSyncTimer = 0;
    let lastTime = performance.now();
    let rafId = 0;

    setHudPlayers([...players]);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        togglePause();
        return;
      }
      const k = e.key.toLowerCase();
      keysHeldRef.current.add(k);
      if (matchPhase !== 'playing' || isPausedRef.current) return;
      if (k === ' ' || k === 'w') padFireQueueRef.current[1] = true;
      if (k === 'enter' || k === 'arrowup') padFireQueueRef.current[2] = true;
      if (k === 'u' || k === 'i') padFireQueueRef.current[3] = true;
      if (k === 'r' || k === 't') padFireQueueRef.current[4] = true;
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const drawCrystalShape = (c: CrystalTarget, timeNow: number) => {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      const r = c.radius;

      if (c.kind === 'mine') {
        // Spiked crimson overload mine
        const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 1.45);
        aura.addColorStop(0, 'rgba(239, 68, 68, 0.45)');
        aura.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
        ctx.fill();

        const spikes = 8;
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
          const a = (i * Math.PI) / spikes;
          const rad = i % 2 === 0 ? r * 1.18 : r * 0.72;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        const mineGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, r);
        mineGrad.addColorStop(0, '#FCA5A5');
        mineGrad.addColorStop(0.55, '#DC2626');
        mineGrad.addColorStop(1, '#450A0A');
        ctx.fillStyle = mineGrad;
        ctx.fill();
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = '#090514';
        ctx.stroke();

        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(0, 0, 5.5 + Math.sin(timeNow * 10 + c.pulse) * 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      const palette =
        c.kind === 'gold'
          ? { glow: 'rgba(250, 204, 21, 0.42)', hi: '#FEF9C3', mid: '#FACC15', dark: '#B45309', pts: 6 }
          : c.kind === 'sapphire'
            ? { glow: 'rgba(56, 189, 248, 0.36)', hi: '#E0F2FE', mid: '#38BDF8', dark: '#0369A1', pts: 6 }
            : { glow: 'rgba(251, 113, 133, 0.36)', hi: '#FFE4E6', mid: '#FB7185', dark: '#9F1239', pts: 5 };

      const rg = ctx.createRadialGradient(0, 0, 4, 0, 0, r * 1.6);
      rg.addColorStop(0, palette.glow);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.6, 0, Math.PI * 2);
      ctx.fill();

      const sides = palette.pts;
      const pts: Array<[number, number]> = [];
      for (let i = 0; i < sides; i++) {
        const a = (i * Math.PI * 2) / sides;
        const rad = i % 2 === 0 ? r * 1.08 : r * 0.88;
        pts.push([Math.cos(a) * rad, Math.sin(a) * rad]);
      }
      tracePoly(ctx, pts);
      const cg = ctx.createLinearGradient(-r, -r, r, r);
      cg.addColorStop(0, palette.hi);
      cg.addColorStop(0.5, palette.mid);
      cg.addColorStop(1, palette.dark);
      ctx.fillStyle = cg;
      ctx.fill();
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#090514';
      ctx.stroke();

      // Inner facet highlight
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.55);
      ctx.lineTo(r * 0.45, 0);
      ctx.lineTo(0, r * 0.55);
      ctx.lineTo(-r * 0.45, 0);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.fill();
      ctx.restore();
    };

    const drawMirror = (m: MirrorSlab) => {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      const len = m.halfLen * 2;
      const thick = 16;

      if (m.flash > 0.05) {
        ctx.fillStyle = m.kind === 'prism' ? `rgba(250,204,21,${m.flash * 0.45})` : `rgba(103,232,249,${m.flash * 0.45})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, m.halfLen + 14, 22, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      traceCurvedCapsule(ctx, -m.halfLen, -thick * 0.5, len, thick, 8);
      const mg = ctx.createLinearGradient(0, -thick * 0.5, 0, thick * 0.5);
      if (m.kind === 'prism') {
        mg.addColorStop(0, '#FEF9C3');
        mg.addColorStop(0.5, '#FACC15');
        mg.addColorStop(1, '#92400E');
      } else {
        mg.addColorStop(0, '#ECFEFF');
        mg.addColorStop(0.5, '#38BDF8');
        mg.addColorStop(1, '#0F172A');
      }
      ctx.fillStyle = mg;
      ctx.fill();
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#090514';
      ctx.stroke();

      // Center pivot gem
      ctx.fillStyle = m.kind === 'prism' ? '#FDE047' : '#A5F3FC';
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#090514';
      ctx.stroke();
      ctx.restore();
    };

    const drawTurret = (p: EmitterPlayer, timeNow: number) => {
      ctx.save();
      ctx.translate(p.x, p.y);

      // Soft aim preview laser guide
      if (p.overloadTimer <= 0) {
        ctx.save();
        ctx.rotate(p.aimAngle);
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(42, 0);
        ctx.lineTo(240, 0);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // Base pedestal ring
      const baseGrad = ctx.createRadialGradient(-6, -8, 4, 0, 0, 36);
      baseGrad.addColorStop(0, '#475569');
      baseGrad.addColorStop(0.6, '#1E293B');
      baseGrad.addColorStop(1, '#090514');
      ctx.fillStyle = baseGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#090514';
      ctx.stroke();

      // Team trim halo
      ctx.strokeStyle = p.overloadTimer > 0 ? '#EF4444' : p.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 27, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating emitter barrel
      ctx.save();
      ctx.rotate(p.aimAngle);
      const kick = p.recoil * 8;
      traceCurvedCapsule(ctx, 8 - kick, -12, 38, 24, 9);
      const barGrad = ctx.createLinearGradient(0, -12, 0, 12);
      barGrad.addColorStop(0, '#FFFFFF');
      barGrad.addColorStop(0.35, p.color);
      barGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = barGrad;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#090514';
      ctx.stroke();

      // Focusing lens tip
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(43 - kick, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#090514';
      ctx.stroke();
      ctx.restore();

      // Core dome
      const coreGrad = ctx.createRadialGradient(-5, -6, 2, 0, 0, 20);
      coreGrad.addColorStop(0, '#FFFFFF');
      coreGrad.addColorStop(0.45, p.color);
      coreGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#090514';
      ctx.stroke();

      // Charge/Overload arc
      if (p.overloadTimer > 0) {
        ctx.strokeStyle = '#FCA5A5';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, 41, timeNow * 8, timeNow * 8 + Math.PI * 1.4);
        ctx.stroke();
      } else if (p.cooldown <= 0.02) {
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(0, -2, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const timeSec = now / 1000;

      if (!isPausedRef.current && matchPhase !== 'ended') {
        if (matchPhase === 'countdown') {
          countdownTimer -= dt;
          const nextStep = Math.ceil(countdownTimer / 0.7);
          if (nextStep !== countdownStep && nextStep >= 1) {
            countdownStep = nextStep;
            setCountdownText(String(nextStep));
            soundEngine.playCountdownTick(false);
          }
          if (countdownTimer <= 0) {
            matchPhase = 'playing';
            setCountdownText('GO!');
            soundEngine.playCountdownTick(true);
            window.setTimeout(() => setCountdownText(''), 520);
          }
        } else {
          matchTimer = Math.max(0, matchTimer - dt);
          const hyper = matchTimer <= 12;
          if (hyper && !lastHyper) {
            lastHyper = true;
            setIsHyperHud(true);
            soundEngine.playFrenzyAlert();
            callouts.push({
              x: ARENA_W * 0.5,
              y: ARENA_H * 0.25,
              vy: -16,
              text: 'HYPER PRISM RUSH · 2X POINTS!',
              color: '#FDE047',
              life: 1.4,
              maxLife: 1.4,
            });
          }

          // Animate mirrors & crystals
          for (const m of mirrors) {
            m.angle += m.angVel * (hyper ? 1.35 : 1) * dt;
            m.flash = Math.max(0, m.flash - dt * 3.5);
          }
          for (const c of crystals) {
            c.x += c.vx * dt;
            c.y += c.vy * dt;
            c.rot += c.rotSpeed * dt;
            if (c.x < 210 || c.x > ARENA_W - 210) c.vx = -c.vx;
            if (c.y < 115 || c.y > ARENA_H - 115) c.vy = -c.vy;
            c.x = Math.max(210, Math.min(ARENA_W - 210, c.x));
            c.y = Math.max(115, Math.min(ARENA_H - 115, c.y));
          }

          // Update players
          for (const p of players) {
            p.cooldown = Math.max(0, p.cooldown - dt);
            p.recoil = Math.max(0, p.recoil - dt * 4.5);
            p.overloadTimer = Math.max(0, p.overloadTimer - dt);

            if (p.isAi) {
              p.aiThinkTimer -= dt;
              if (p.aiThinkTimer <= 0) {
                p.aiThinkTimer = hyper ? 0.34 : 0.48 + Math.random() * 0.25;
                let bestAngle = p.aimAngle;
                let bestScore = -999;
                for (let s = 0; s < 24; s++) {
                  const testA = p.baseAngle - 1.15 + (2.3 * s) / 23;
                  const sc = scoreBeamCandidate(p.x, p.y, testA);
                  if (sc > bestScore) {
                    bestScore = sc;
                    bestAngle = testA;
                  }
                }
                p.aimAngle = bestAngle + (Math.random() - 0.5) * 0.08;
                if (bestScore > 0 && p.cooldown <= 0) {
                  fireBeam(p, hyper);
                }
              }
            } else {
              let steer = padSteerRef.current[p.id] ?? 0;
              if (p.id === 1) {
                if (keysHeldRef.current.has('a')) steer -= 1;
                if (keysHeldRef.current.has('d')) steer += 1;
                if (playerCount === 1 && canvasAimRef.current.angle !== null) {
                  const targetDiff = normalizeAngle(canvasAimRef.current.angle - p.aimAngle);
                  p.aimAngle += Math.max(-dt * 4.8, Math.min(dt * 4.8, targetDiff));
                }
              } else if (p.id === 2) {
                if (keysHeldRef.current.has('arrowleft')) steer -= 1;
                if (keysHeldRef.current.has('arrowright')) steer += 1;
              } else if (p.id === 3) {
                if (keysHeldRef.current.has('j')) steer -= 1;
                if (keysHeldRef.current.has('l')) steer += 1;
              } else if (p.id === 4) {
                if (keysHeldRef.current.has('f')) steer -= 1;
                if (keysHeldRef.current.has('h')) steer += 1;
              }

              if (Math.abs(steer) > 0.06) {
                p.aimAngle += steer * dt * 2.25;
                p.aimSweepTimer = 1.6;
              } else {
                p.aimSweepTimer = Math.max(0, p.aimSweepTimer - dt);
                if (p.aimSweepTimer <= 0 && !(playerCount === 1 && p.id === 1 && canvasAimRef.current.angle !== null)) {
                  // Gentle auto-oscillation so tapping alone feels great!
                  const rel = normalizeAngle(p.aimAngle - p.baseAngle);
                  if (rel > 0.85) p.aimSweepDir = -1;
                  if (rel < -0.85) p.aimSweepDir = 1;
                  p.aimAngle += p.aimSweepDir * dt * 0.92;
                }
              }

              const relClamp = normalizeAngle(p.aimAngle - p.baseAngle);
              const clampedRel = Math.max(-1.12, Math.min(1.12, relClamp));
              p.aimAngle = p.baseAngle + clampedRel;

              if (padFireQueueRef.current[p.id] || (p.id === 1 && canvasAimRef.current.fire)) {
                padFireQueueRef.current[p.id] = false;
                if (p.id === 1) canvasAimRef.current.fire = false;
                fireBeam(p, hyper);
              }
            }
          }

          if (matchTimer <= 0) {
            matchPhase = 'ended';
            soundEngine.playVictory();
            const ranked = [...players].sort((a, b) => b.score - a.score);
            const topScore = ranked[0].score;
            const winners = ranked.filter((p) => p.score === topScore);
            let headline =
              winners.length > 1
                ? 'Prism Draw!'
                : `${winners[0].name} Rules the Prism Vault!`;
            let subline = `Highest bounce-beam crystal score in ${MATCH_DURATION}s`;
            let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
            let isWinnerFn = (p: EmitterPlayer) => p.score === topScore;

            if (selectedMode === '2v2') {
              const teamA = players.filter((p) => p.id === 1 || p.id === 3).reduce((s, p) => s + p.score, 0);
              const teamB = players.filter((p) => p.id === 2 || p.id === 4).reduce((s, p) => s + p.score, 0);
              if (teamA > teamB) {
                headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
                winningHumanIds = [1, 3];
                isWinnerFn = (p) => p.id === 1 || p.id === 3;
              } else if (teamB > teamA) {
                headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
                winningHumanIds = [2, 4];
                isWinnerFn = (p) => p.id === 2 || p.id === 4;
              } else {
                headline = `2v2 Prism Draw (${teamA}-${teamB})!`;
                winningHumanIds = [1, 2, 3, 4];
                isWinnerFn = () => true;
              }
              subline = `Team A ${teamA} pts vs Team B ${teamB} pts`;
            }

            const res: MatchResult = {
              headline,
              subline,
              winningHumanIds,
              entries: ranked.map((p) => ({
                slotId: p.id,
                name: p.name,
                isAi: p.isAi,
                colorHex: p.color,
                scoreLabel: `${p.score} pts`,
                numericScore: p.score,
                isWinner: isWinnerFn(p),
              })),
            };
            setResult(res);
            onMatchComplete(res);
          }
        }
      }

      // Decay FX
      for (let i = beams.length - 1; i >= 0; i--) {
        beams[i].life -= dt;
        if (beams[i].life <= 0) beams.splice(i, 1);
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = shockRings.length - 1; i >= 0; i--) {
        const sr = shockRings[i];
        sr.life -= dt;
        const t = 1 - sr.life / sr.maxLife;
        sr.radius = sr.maxRadius * t;
        if (sr.life <= 0) shockRings.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const co = callouts[i];
        co.y += co.vy * dt;
        co.life -= dt;
        if (co.life <= 0) callouts.splice(i, 1);
      }

      hudSyncTimer += dt;
      if (hudSyncTimer >= 0.08) {
        hudSyncTimer = 0;
        setTimeLeft(Math.ceil(matchTimer));
        setHudPlayers(players.map((p) => ({ ...p })));
      }

      // Render full-viewport arena
      const frame = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#09061A',
        mid: '#140B33',
        bottom: '#0A132B',
        glow: lastHyper ? 'rgba(250, 204, 21, 0.22)' : 'rgba(56, 189, 248, 0.16)',
        gridColor: 'rgba(148, 163, 184, 0.06)',
        gridStep: 48,
      });

      // Extend reflective vault floor across full visible area
      const floorGrad = ctx.createRadialGradient(
        ARENA_W * 0.5,
        ARENA_H * 0.5,
        40,
        ARENA_W * 0.5,
        ARENA_H * 0.5,
        Math.max(frame.visibleW, frame.visibleH) * 0.65
      );
      floorGrad.addColorStop(0, 'rgba(30, 27, 75, 0.65)');
      floorGrad.addColorStop(1, 'rgba(9, 5, 20, 0.85)');
      ctx.fillStyle = floorGrad;
      ctx.beginPath();
      ctx.moveTo(frame.visibleLeft, frame.visibleTop);
      ctx.lineTo(frame.visibleRight, frame.visibleTop);
      ctx.lineTo(frame.visibleRight, frame.visibleBottom);
      ctx.lineTo(frame.visibleLeft, frame.visibleBottom);
      ctx.closePath();
      ctx.fill();

      // Octagonal vault boundary walls
      traceCurvedCapsule(ctx, PLAY_L, PLAY_T, PLAY_R - PLAY_L, PLAY_B - PLAY_T, 28);
      ctx.strokeStyle = lastHyper ? '#FACC15' : '#38BDF8';
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.strokeStyle = lastHyper ? '#FEF08A' : '#7DD3FC';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Central prismatic medallion
      ctx.save();
      ctx.translate(ARENA_W * 0.5, ARENA_H * 0.5);
      ctx.rotate(timeSec * 0.22);
      ctx.strokeStyle = lastHyper ? 'rgba(250,204,21,0.22)' : 'rgba(56,189,248,0.16)';
      ctx.lineWidth = 2.5;
      const hexPts: Array<[number, number]> = [];
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        hexPts.push([Math.cos(a) * 140, Math.sin(a) * 140]);
      }
      tracePoly(ctx, hexPts);
      ctx.stroke();
      ctx.restore();

      // Mirrors
      for (const m of mirrors) {
        drawMirror(m);
      }

      // Crystals
      for (const c of crystals) {
        drawCrystalShape(c, timeSec);
      }

      // Active laser beams
      for (const b of beams) {
        const alpha = Math.max(0, b.life / b.maxLife);
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = alpha;
        for (const seg of b.segments) {
          // Outer neon bloom
          ctx.strokeStyle = b.color;
          ctx.lineWidth = 13 + seg.bounceIdx * 2;
          ctx.beginPath();
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
          ctx.stroke();
          // White hot core
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.moveTo(seg.x1, seg.y1);
          ctx.lineTo(seg.x2, seg.y2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Turrets
      for (const p of players) {
        drawTurret(p, timeSec);
      }

      // Shockwaves & particles
      for (const sr of shockRings) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sr.life / sr.maxLife);
        ctx.strokeStyle = sr.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sr.x, sr.y, sr.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      for (const co of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, co.life / co.maxLife);
        ctx.font = '900 18px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#090514';
        ctx.strokeText(co.text, co.x, co.y);
        ctx.fillStyle = co.color;
        ctx.fillText(co.text, co.x, co.y);
        ctx.restore();
      }

      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [playerCount, selectedMode, matchSeed, togglePause, onMatchComplete]);

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (playerCount !== 1 || !canvasRef.current) return;
    const pt = clientToArena(canvasRef.current, e.clientX, e.clientY, ARENA_W, ARENA_H);
    canvasAimRef.current.angle = Math.atan2(pt.y - (ARENA_H - 96), pt.x - 108);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    if (playerCount === 1) {
      const pt = clientToArena(canvasRef.current, e.clientX, e.clientY, ARENA_W, ARENA_H);
      canvasAimRef.current.angle = Math.atan2(pt.y - (ARENA_H - 96), pt.x - 108);
      canvasAimRef.current.fire = true;
    }
  };

  const getPadPositionClass = (id: 1 | 2 | 3 | 4) => {
    const total = playerCount === 1 ? 2 : playerCount;
    if (total === 2) {
      return id === 1 ? 'bottom-3 left-3' : 'top-3 right-3';
    }
    if (id === 1) return 'bottom-3 left-3';
    if (id === 2) return 'bottom-3 right-3';
    if (id === 3) return 'top-3 left-3';
    return 'top-3 right-3';
  };

  const triggerFire = (id: 1 | 2 | 3 | 4) => {
    padFireQueueRef.current[id] = true;
    setPressedPads((prev) => ({ ...prev, [id]: true }));
    window.setTimeout(() => setPressedPads((prev) => ({ ...prev, [id]: false })), 130);
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-[#09061A] select-none touch-none">
      <GameTopBar
        title="Laser Mirror Duel"
        subtitle="Drag pad to aim · Tap to fire bounce beams off rotating mirrors!"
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
                isHyperHud
                  ? 'border-amber-400 bg-amber-950 text-amber-300 animate-pulse'
                  : 'border-cyan-400/50 bg-[#141824] text-cyan-200'
              }`}
            >
              {isHyperHud ? <Flame className="h-3 w-3 text-amber-300" /> : <Timer className="h-3 w-3 text-cyan-300" />}
              {isHyperHud ? `HYPER 2X · ${timeLeft}s` : `${timeLeft}s`}
            </span>
            {hudPlayers.map((p) => (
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
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerMove={handleCanvasPointerMove}
          onPointerDown={handleCanvasPointerDown}
          className="block h-full w-full cursor-crosshair"
        />

        {showBanner && countdownText === '' && !result && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2">
            <div className="flex items-center gap-2 rounded-2xl border border-cyan-400/40 bg-[#0F172A]/90 px-4 py-1.5 text-xs sm:text-sm font-bold text-cyan-100 shadow-lg backdrop-blur-md whitespace-nowrap">
              <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
              <span>Bounce beams off mirrors for 2x–4x Prism Ricochets! Avoid spiked mines.</span>
            </div>
          </div>
        )}

        {hudPlayers.map((p) => {
          if (p.isAi) {
            return (
              <div
                key={p.id}
                className={`pointer-events-none absolute z-20 ${getPadPositionClass(p.id)} flex items-center gap-2 rounded-2xl border-2 border-white/25 bg-[#0F172A]/85 px-3 py-2 shadow-xl backdrop-blur-md`}
              >
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-xl font-display text-xs font-black text-white"
                  style={{ background: p.color }}
                >
                  AI
                </span>
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">AI Prism</div>
                  <div className="font-mono text-base font-black text-white tabular-nums">{p.score}</div>
                </div>
              </div>
            );
          }

          const slot = PLAYER_SLOTS.find((s) => s.id === p.id)!;
          const isPressed = !!pressedPads[p.id];
          return (
            <div
              key={p.id}
              className={`absolute z-20 ${getPadPositionClass(p.id)} flex items-center gap-2`}
            >
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  soundEngine.unlockNow();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  padOriginRef.current[p.id] = { x: e.clientX, pointerId: e.pointerId };
                  triggerFire(p.id);
                }}
                onPointerMove={(e) => {
                  const orig = padOriginRef.current[p.id];
                  if (!orig || orig.pointerId !== e.pointerId) return;
                  const dx = e.clientX - orig.x;
                  padSteerRef.current[p.id] = Math.max(-1, Math.min(1, dx / 36));
                }}
                onPointerUp={(e) => {
                  const orig = padOriginRef.current[p.id];
                  if (orig && orig.pointerId === e.pointerId) {
                    padOriginRef.current[p.id] = null;
                    padSteerRef.current[p.id] = 0;
                  }
                }}
                onPointerCancel={() => {
                  padOriginRef.current[p.id] = null;
                  padSteerRef.current[p.id] = 0;
                }}
                style={{
                  color: p.id === 4 ? '#422006' : p.id === 3 ? '#052E16' : '#FFFFFF',
                  touchAction: 'none',
                }}
                className={`corner-pad-round p${p.id} flex h-[106px] w-[106px] sm:h-[116px] sm:w-[116px] flex-col items-center justify-center font-display font-extrabold transition-transform cursor-pointer ${
                  isPressed ? 'scale-95 brightness-110' : 'hover:scale-[1.03]'
                }`}
              >
                <Zap className="h-5 w-5 drop-shadow" />
                <span className="mt-0.5 text-xs sm:text-sm font-black tracking-wide drop-shadow">
                  {slot.label} FIRE
                </span>
                <span className="text-[10px] font-bold opacity-90">Drag to Aim</span>
              </button>

              <div className="pointer-events-none flex flex-col items-center rounded-xl border border-white/25 bg-[#0F172A]/88 px-2.5 py-1.5 shadow-lg backdrop-blur-md">
                <span className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: p.color }}>
                  {slot.label}
                </span>
                <span className="font-mono text-base font-black text-white tabular-nums">{p.score}</span>
                {p.streak >= 2 && (
                  <span className="text-[9px] font-extrabold text-amber-300">{p.streak}x HIT</span>
                )}
              </div>
            </div>
          );
        })}

        {countdownText !== '' && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-cyan-300 drop-shadow-[0_6px_28px_rgba(34,211,238,0.85)]">
              {countdownText}
            </div>
          </div>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Laser Mirror Duel"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Laser Mirror Duel"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
