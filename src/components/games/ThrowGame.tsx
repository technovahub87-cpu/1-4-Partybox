import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Disc, Flame, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface ThrowPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  metallicGradient: string;
  metallicRim: string;
  baseX: number;
  baseY: number;
  aimAngle: number;
  aimVel: number;
  manualAimTimer: number;
  power: number;
  charging: boolean;
  cooldown: number;
  score: number;
  streak: number;
  bestStreak: number;
  aiThinkTimer: number;
}

interface FlyingDisc {
  ownerId: 1 | 2 | 3 | 4;
  color: string;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  spin: number;
  trail: Array<{ x: number; y: number }>;
}

interface RangeTarget {
  id: number;
  lane: 0 | 1 | 2;
  kind: 'wood' | 'armored' | 'golden' | 'hazard';
  x: number;
  y: number;
  vx: number;
  radius: number;
  hitFlash: number;
  tilt: number;
}

interface ShardParticle {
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

const ARENA_W = 880;
const ARENA_H = 560;
const MATCH_DURATION = 45;

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 8;
  let padTop = 6;
  let padBot = cssW >= 640 ? 112 : 102;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 228);
    const wingH = Math.max(1, cssH - 12);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 110 : 100;
    const bandW = Math.max(1, cssW - 16);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 310 && sWing >= sBand) {
      padSide = cssW >= 640 ? 114 : 104;
      padTop = 6;
      padBot = 6;
    } else {
      padSide = 8;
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

export const ThrowGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<ThrowPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padHoldRef = useRef<Record<number, boolean>>({});
  const padSteerRef = useRef<Record<number, number>>({});
  const padOriginXRef = useRef<Record<number, { x: number; pointerId: number; maxDrag: number } | null>>({});
  const padDownTimeRef = useRef<Record<number, number>>({});
  const padTapThrowRef = useRef<Record<number, boolean>>({});
  const canvasTargetRef = useRef<{ x: number; y: number; fire: boolean } | null>(null);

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
    const players: ThrowPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const spreadX =
        total === 2
          ? idx === 0
            ? 270
            : 610
          : total === 3
            ? 180 + idx * 260
            : 145 + idx * 196;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        metallicGradient: slot.metallicGradient,
        metallicRim: slot.metallicRim,
        baseX: spreadX,
        baseY: 498,
        aimAngle: -Math.PI / 2,
        aimVel: 0,
        manualAimTimer: 0,
        power: 0.35,
        charging: false,
        cooldown: 0,
        score: 0,
        streak: 0,
        bestStreak: 0,
        aiThinkTimer: 0.4 + idx * 0.2,
      };
    });

    const laneYs = [135, 232, 330];
    const laneSpeeds = [205, -165, 130];
    let nextTargetId = 1;
    const makeTarget = (lane: 0 | 1 | 2, customX?: number): RangeTarget => {
      const roll = Math.random();
      const kind: RangeTarget['kind'] =
        roll < 0.16
          ? 'hazard'
          : lane === 0
            ? roll < 0.65
              ? 'golden'
              : 'armored'
            : lane === 1
              ? 'armored'
              : 'wood';
      return {
        id: nextTargetId++,
        lane,
        kind,
        x: customX ?? (laneSpeeds[lane] > 0 ? 85 : ARENA_W - 85),
        y: laneYs[lane],
        vx: laneSpeeds[lane] * (kind === 'golden' ? 1.18 : 1),
        radius: lane === 0 ? 35 : lane === 1 ? 39 : 43,
        hitFlash: 0,
        tilt: 0,
      };
    };

    const targets: RangeTarget[] = [
      makeTarget(0, 220),
      makeTarget(0, 620),
      makeTarget(1, 350),
      makeTarget(1, 710),
      makeTarget(2, 240),
      makeTarget(2, 590),
    ];

    const discs: FlyingDisc[] = [];
    const particles: ShardParticle[] = [];
    const shockwaves: Shockwave[] = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 2.1;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let screenShake = 0;
    let frenzyStarted = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 20) => {
      if (particles.length > 105) particles.splice(0, particles.length - 105);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 75 + Math.random() * 255;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 32,
          color,
          life: 0.45 + Math.random() * 0.35,
          size: 3.4 + Math.random() * 4.8,
        });
      }
    };

    const spawnWave = (x: number, y: number, color: string, maxRadius = 74) => {
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({
        x,
        y,
        radius: 10,
        maxRadius,
        color,
        life: 0.4,
        maxLife: 0.4,
      });
    };

    const readControls = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      let steer = padSteerRef.current[id] ?? 0;
      let hold = Boolean(padHoldRef.current[id]);
      if (id === 1) {
        if (k.has('a')) steer = -1;
        if (k.has('d')) steer = 1;
        if (k.has(' ')) hold = true;
      } else if (id === 2) {
        if (k.has('arrowleft')) steer = -1;
        if (k.has('arrowright')) steer = 1;
        if (k.has('enter')) hold = true;
      } else if (id === 3) {
        if (k.has('j')) steer = -1;
        if (k.has('l')) steer = 1;
        if (k.has('u')) hold = true;
      } else if (id === 4) {
        if (k.has('f')) steer = -1;
        if (k.has('h')) steer = 1;
        if (k.has('r')) hold = true;
      }
      return { steer, hold };
    };

    const hurlDisc = (p: ThrowPlayer, overrideTarget?: { x: number; y: number }) => {
      const dist = 165 + Math.max(0.22, p.power) * 265;
      const targetX = overrideTarget
        ? Math.max(60, Math.min(ARENA_W - 60, overrideTarget.x))
        : p.baseX + Math.cos(p.aimAngle) * dist;
      const targetY = overrideTarget
        ? Math.max(105, Math.min(370, overrideTarget.y))
        : Math.max(110, p.baseY + Math.sin(p.aimAngle) * dist);
      if (discs.length >= 18) discs.shift();
      discs.push({
        ownerId: p.id,
        color: p.color,
        startX: p.baseX,
        startY: p.baseY - 12,
        targetX,
        targetY,
        progress: 0,
        spin: 0,
        trail: [],
      });
      p.charging = false;
      p.power = 0.35;
      p.cooldown = 0.28;
      soundEngine.playDiscThrow();
    };

    const drawTarget = (t: RangeTarget) => {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.tilt);
      ctx.scale(1.6, 1.6);

      // Stand Bracket with bold dark outline
      ctx.fillStyle = '#64748B';
      traceCurvedBox(ctx, -7, t.radius * 0.68, 14, 22, 4);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      if (t.kind === 'hazard') {
        // Spiky Crimson Hazard Plate
        ctx.fillStyle = '#991B1B';
        ctx.beginPath();
        const spikes = 10;
        for (let i = 0; i < spikes * 2; i++) {
          const a = (i / (spikes * 2)) * Math.PI * 2;
          const r = i % 2 === 0 ? t.radius * 1.05 : t.radius * 0.8;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.stroke();

        const g = ctx.createRadialGradient(-6, -6, 2, 0, 0, t.radius * 0.78);
        g.addColorStop(0, '#FCA5A5');
        g.addColorStop(0.6, '#DC2626');
        g.addColorStop(1, '#7F1D1D');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius * 0.74, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-10, -10);
        ctx.lineTo(10, 10);
        ctx.moveTo(10, -10);
        ctx.lineTo(-10, 10);
        ctx.stroke();
      } else if (t.kind === 'golden') {
        const g = ctx.createRadialGradient(-8, -8, 2, 0, 0, t.radius);
        g.addColorStop(0, '#FEF9C3');
        g.addColorStop(0.55, '#FACC15');
        g.addColorStop(1, '#92400E');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = '#B91C1C';
        ctx.beginPath();
        ctx.arc(0, 0, t.radius * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.fillStyle = '#FEF08A';
        ctx.font = '900 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+7', 0, 0.5);
      } else {
        const outerColor = t.kind === 'armored' ? '#38BDF8' : '#FB923C';
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = outerColor;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(0, 0, t.radius * 0.68, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = outerColor;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();
    };

    const drawDisc = (x: number, y: number, r: number, spin: number, color: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(spin);

      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.55, color);
      g.addColorStop(1, '#0F172A');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.8;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.58, 0, Math.PI * 0.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.58, Math.PI, Math.PI * 1.75);
      ctx.stroke();

      ctx.restore();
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
            setCountdownText('THROW!');
            soundEngine.playCountdownTick(true);
            if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
          }
        } else if (!finished) {
          remaining = Math.max(0, remaining - dt);
          const isFever = remaining <= 10;
          if (isFever && !frenzyStarted) {
            frenzyStarted = true;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            screenShake = Math.max(screenShake, 7);
            callouts.push({
              x: ARENA_W / 2,
              y: ARENA_H / 2 - 40,
              text: 'SUNSET 2X!',
              color: '#FDE047',
              life: 1.2,
            });
          }

          const speedBoost = isFever ? 1.25 : 1;
          for (const t of targets) {
            t.x += t.vx * speedBoost * dt;
            t.tilt = Math.sin(elapsed * 4 + t.id) * 0.08;
            if (t.x < 78) {
              t.x = 78;
              t.vx = Math.abs(t.vx);
            } else if (t.x > ARENA_W - 78) {
              t.x = ARENA_W - 78;
              t.vx = -Math.abs(t.vx);
            }
          }

          for (const p of players) {
            p.cooldown = Math.max(0, p.cooldown - dt);
            if (p.isAi) {
              const prize = targets
                .filter((t) => t.kind !== 'hazard')
                .sort((a, b) => {
                  const scoreA = (a.kind === 'golden' ? 200 : 80) - Math.hypot(a.x - p.baseX, a.y - p.baseY) * 0.25;
                  const scoreB = (b.kind === 'golden' ? 200 : 80) - Math.hypot(b.x - p.baseX, b.y - p.baseY) * 0.25;
                  return scoreB - scoreA;
                })[0];
              if (prize) {
                const leadX = prize.x + prize.vx * speedBoost * 0.28;
                const aimA = Math.atan2(prize.y - p.baseY, leadX - p.baseX);
                p.aimAngle += (aimA - p.aimAngle) * Math.min(1, dt * 6);
                const d = Math.hypot(leadX - p.baseX, prize.y - p.baseY);
                p.power = Math.max(0.25, Math.min(0.95, (d - 165) / 265));
              }
              p.aiThinkTimer -= dt;
              if (p.aiThinkTimer <= 0 && p.cooldown <= 0) {
                hurlDisc(p);
                p.aiThinkTimer = isFever ? 0.45 + Math.random() * 0.25 : 0.6 + Math.random() * 0.4;
              }
            } else {
              p.manualAimTimer = Math.max(0, p.manualAimTimer - dt);
              if (playerCount === 1 && p.id === 1 && canvasTargetRef.current) {
                const ct = canvasTargetRef.current;
                const desiredAngle = Math.max(
                  -Math.PI + 0.32,
                  Math.min(-0.32, Math.atan2(ct.y - p.baseY, ct.x - p.baseX))
                );
                const diff = desiredAngle - p.aimAngle;
                p.aimAngle += diff * Math.min(1, dt * 8.5);
                p.aimVel = 0;
                p.manualAimTimer = 4.2;
                if (ct.fire && p.cooldown <= 0) {
                  canvasTargetRef.current = null;
                  hurlDisc(p, { x: ct.x, y: ct.y });
                  continue;
                }
                if (ct.fire) canvasTargetRef.current = null;
              }

              const ctrl = readControls(p.id);
              if (Math.abs(ctrl.steer) > 0.04) {
                const targetVel = ctrl.steer * 1.15;
                p.aimVel += (targetVel - p.aimVel) * Math.min(1, dt * 12);
                p.manualAimTimer = 4.2;
              } else {
                p.aimVel *= Math.pow(0.015, dt);
                if (!p.charging && p.manualAimTimer <= 0 && !canvasTargetRef.current) {
                  const idleSweep = -Math.PI / 2 + Math.sin(elapsed * 0.92 + p.id * 1.2) * 0.42;
                  p.aimAngle += (idleSweep - p.aimAngle) * Math.min(1, dt * 2.2);
                }
              }

              if (Math.abs(p.aimVel) > 0.002) {
                p.aimAngle = Math.max(
                  -Math.PI + 0.32,
                  Math.min(-0.32, p.aimAngle + p.aimVel * dt)
                );
              }

              if (padTapThrowRef.current[p.id]) {
                padTapThrowRef.current[p.id] = false;
                if (p.cooldown <= 0) {
                  p.power = 0.62;
                  hurlDisc(p);
                }
              } else if (ctrl.hold && p.cooldown <= 0) {
                p.charging = true;
                p.power = Math.min(1, p.power + dt * 1.05);
                if (p.power >= 0.99) hurlDisc(p);
              } else if (p.charging) {
                hurlDisc(p);
              }
            }
          }

          for (let i = discs.length - 1; i >= 0; i--) {
            const d = discs[i];
            d.progress = Math.min(1, d.progress + dt * 2.55);
            d.spin += dt * 24;
            const t = d.progress;
            const arcLift = Math.sin(t * Math.PI) * 52;
            const cx = d.startX + (d.targetX - d.startX) * t;
            const cy = d.startY + (d.targetY - d.startY) * t - arcLift;
            d.trail.push({ x: cx, y: cy });
            if (d.trail.length > 10) d.trail.shift();

            if (d.progress >= 1) {
              let hitTarget: RangeTarget | null = null;
              let bestDist = 999;
              for (const tg of targets) {
                const dist = Math.hypot(d.targetX - tg.x, d.targetY - tg.y);
                if (dist <= tg.radius * 1.48 + 22 && dist < bestDist) {
                  bestDist = dist;
                  hitTarget = tg;
                }
              }

              const owner = players.find((p) => p.id === d.ownerId);
              if (hitTarget && owner) {
                if (hitTarget.kind === 'hazard') {
                  owner.streak = 0;
                  owner.score = Math.max(0, owner.score - 3);
                  screenShake = Math.max(screenShake, 8);
                  spawnBurst(hitTarget.x, hitTarget.y, '#EF4444', 24);
                  spawnWave(hitTarget.x, hitTarget.y, '#EF4444', 76);
                  callouts.push({
                    x: hitTarget.x,
                    y: hitTarget.y - 18,
                    text: '-3 DECOY!',
                    color: '#FB7185',
                    life: 0.95,
                  });
                  soundEngine.playBuzzWrong();
                } else {
                  const isBullseye = bestDist < hitTarget.radius * 0.55;
                  owner.streak = Math.min(4, owner.streak + 1);
                  owner.bestStreak = Math.max(owner.bestStreak, owner.streak);
                  const basePts =
                    hitTarget.kind === 'golden' ? 7 : hitTarget.kind === 'armored' ? 4 : 2;
                  const streakBonus = owner.streak >= 2 ? owner.streak : 0;
                  const pts = (basePts + (isBullseye ? 2 : 0) + streakBonus) * (isFever ? 2 : 1);
                  owner.score += pts;
                  screenShake = Math.max(screenShake, isBullseye ? 7 : 4);
                  spawnBurst(hitTarget.x, hitTarget.y, d.color, 24);
                  spawnWave(hitTarget.x, hitTarget.y, hitTarget.kind === 'golden' ? '#FDE047' : d.color, 72);
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: hitTarget.x,
                    y: hitTarget.y - 18,
                    text: isBullseye
                      ? `+${pts} BULLSEYE!`
                      : owner.streak >= 2
                        ? `+${pts} (x${owner.streak})`
                        : `+${pts}`,
                    color: hitTarget.kind === 'golden' ? '#FDE047' : d.color,
                    life: 1.0,
                  });
                  soundEngine.playTargetSmash(isBullseye);
                  if (owner.streak >= 2) soundEngine.playStreakChime(owner.streak);
                }
                const idx = targets.indexOf(hitTarget);
                targets[idx] = makeTarget(hitTarget.lane);
                syncHud();
              } else {
                if (owner) owner.streak = 0;
                spawnBurst(d.targetX, d.targetY, '#94A3B8', 8);
              }
              discs.splice(i, 1);
            }
          }

          hudSyncTimer += dt;
          if (hudSyncTimer >= 0.2) {
            hudSyncTimer = 0;
            setTimeLeft(Math.ceil(remaining));
            syncHud();
          }

          if (remaining <= 0) {
            finished = true;
            setTimeLeft(0);
            const topScore = Math.max(...players.map((p) => p.score));
            const winners = players.filter((p) => p.score === topScore);
            let headline =
              winners.length === 1
                ? `${winners[0].name} Wins Throw Range!`
                : 'Disc Range Tie Match!';
            let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
            let isTeamWinner = (p: ThrowPlayer) => p.score === topScore;

            if (selectedMode === '2v2') {
              const teamA = players
                .filter((p) => p.id === 1 || p.id === 3)
                .reduce((s, p) => s + p.score, 0);
              const teamB = players
                .filter((p) => p.id === 2 || p.id === 4)
                .reduce((s, p) => s + p.score, 0);
              if (teamA > teamB) {
                headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
                winningHumanIds = [1, 3];
                isTeamWinner = (p) => p.id === 1 || p.id === 3;
              } else if (teamB > teamA) {
                headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
                winningHumanIds = [2, 4];
                isTeamWinner = (p) => p.id === 2 || p.id === 4;
              } else {
                headline = `2v2 Range Draw (${teamA}-${teamB})!`;
                winningHumanIds = [1, 2, 3, 4];
                isTeamWinner = () => true;
              }
            }

            const peakStreak = Math.max(...players.map((p) => p.bestStreak));
            const matchResult: MatchResult = {
              headline,
              subline: '45-Second Aero-Disc Target Showdown complete.',
              highlights: [`Peak Streak: x${Math.max(1, peakStreak)}`],
              winningHumanIds,
              entries: players.map((p) => ({
                slotId: p.id,
                name: p.name,
                isAi: p.isAi,
                colorHex: p.color,
                scoreLabel: `${p.score} PTS`,
                numericScore: p.score,
                isWinner: isTeamWinner(p),
              })),
            };
            soundEngine.playVictory();
            setResult(matchResult);
            onMatchComplete(matchResult);
          }
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          sw.life -= dt;
          const t = 1 - Math.max(0, sw.life / sw.maxLife);
          sw.radius = 10 + (sw.maxRadius - 10) * t;
          if (sw.life <= 0) shockwaves.splice(i, 1);
        }
        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 260 * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }
        for (let i = callouts.length - 1; i >= 0; i--) {
          const c = callouts[i];
          c.y -= 34 * dt;
          c.life -= dt;
          if (c.life <= 0) callouts.splice(i, 1);
        }
        screenShake = Math.max(0, screenShake - dt * 26);
      }

      // Render Full-Bleed Sunset Range + Safe Stage
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const deckStartY = cssH * 0.44;
      const sky = ctx.createLinearGradient(0, 0, 0, deckStartY);
      sky.addColorStop(0, '#1E0B14');
      sky.addColorStop(0.55, '#591C1B');
      sky.addColorStop(1, '#B45309');
      ctx.fillStyle = sky;
      tracePolygonPath(ctx, 0, 0, cssW, deckStartY + 4);
      ctx.fill();

      // Setting sun glow across full sky
      const sun = ctx.createRadialGradient(
        cssW * 0.5,
        deckStartY * 0.55,
        12,
        cssW * 0.5,
        deckStartY * 0.55,
        Math.min(cssW, cssH) * 0.25
      );
      sun.addColorStop(0, '#FEF08A');
      sun.addColorStop(0.45, '#F97316');
      sun.addColorStop(1, 'rgba(249,115,22,0)');
      ctx.fillStyle = sun;
      ctx.beginPath();
      ctx.arc(cssW * 0.5, deckStartY * 0.55, Math.min(cssW, cssH) * 0.25, 0, Math.PI * 2);
      ctx.fill();

      // Layered canyon mountain silhouettes
      ctx.fillStyle = '#311011';
      ctx.beginPath();
      ctx.moveTo(0, deckStartY);
      ctx.quadraticCurveTo(cssW * 0.16, deckStartY * 0.62, cssW * 0.34, deckStartY);
      ctx.quadraticCurveTo(cssW * 0.52, deckStartY * 0.68, cssW * 0.7, deckStartY);
      ctx.quadraticCurveTo(cssW * 0.86, deckStartY * 0.58, cssW, deckStartY);
      ctx.closePath();
      ctx.fill();

      // Timber Target Range Deck full-bleed bottom
      const deck = ctx.createLinearGradient(0, deckStartY, 0, cssH);
      deck.addColorStop(0, '#451A03');
      deck.addColorStop(0.5, '#2C1206');
      deck.addColorStop(1, '#140804');
      ctx.fillStyle = deck;
      tracePolygonPath(ctx, 0, deckStartY, cssW, cssH);
      ctx.fill();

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

      // Brass Mechanical Target Rails
      for (const y of laneYs) {
        ctx.fillStyle = '#0F172A';
        traceCurvedBox(ctx, 20, y + 40, ARENA_W - 40, 10, 5);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#F59E0B';
        traceCurvedBox(ctx, 24, y + 43, ARENA_W - 48, 3.2, 1.6);
        ctx.fill();
      }

      for (const t of targets) drawTarget(t);

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife) * 0.85;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Player Pedestal Launchers & Crescent Power Gauges
      for (const p of players) {
        const len = 165 + p.power * 265;
        const tx = p.baseX + Math.cos(p.aimAngle) * len;
        const ty = Math.max(110, p.baseY + Math.sin(p.aimAngle) * len);

        if (!p.isAi) {
          ctx.save();
          ctx.strokeStyle = p.charging ? '#FACC15' : p.color;
          ctx.globalAlpha = p.charging ? 0.82 : 0.36;
          ctx.lineWidth = p.charging ? 3.6 : 2.5;
          ctx.setLineDash([8, 7]);
          ctx.beginPath();
          ctx.moveTo(p.baseX, p.baseY - 6);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(tx, ty, 20, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (p.charging) {
          ctx.save();
          ctx.strokeStyle = 'rgba(9, 5, 20, 0.72)';
          ctx.lineWidth = 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(p.baseX, p.baseY - 4, 34, -Math.PI * 0.9, -Math.PI * 0.1);
          ctx.stroke();
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.arc(
            p.baseX,
            p.baseY - 4,
            34,
            -Math.PI * 0.9,
            -Math.PI * 0.9 + Math.PI * 0.8 * p.power
          );
          ctx.stroke();
          ctx.restore();
        }

        // Sculpted Pedestal Launcher (curved capsule, zero roundRect)
        ctx.fillStyle = '#0F172A';
        traceCurvedBox(ctx, p.baseX - 38, p.baseY - 20, 76, 42, 18);
        ctx.fill();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3.4;
        ctx.stroke();

        drawDisc(p.baseX, p.baseY - 4, 24, elapsed * 3, p.color);
      }

      // Flying Discs & Ribbons
      for (const d of discs) {
        for (let i = 0; i < d.trail.length; i++) {
          ctx.save();
          ctx.globalAlpha = ((i + 1) / d.trail.length) * 0.45;
          ctx.fillStyle = d.color;
          ctx.beginPath();
          ctx.arc(d.trail[i].x, d.trail[i].y, 11 * (1 - d.progress * 0.25), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const curX = d.startX + (d.targetX - d.startX) * d.progress;
        const curY =
          d.startY + (d.targetY - d.startY) * d.progress - Math.sin(d.progress * Math.PI) * 52;
        const rad = 28 - d.progress * 6;
        drawDisc(curX, curY, rad, d.spin, d.color);
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 1.6);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 21px "Outfit", sans-serif';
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
    const keyPressTime: Record<string, number> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      if (!e.repeat && (k === ' ' || k === 'enter' || k === 'u' || k === 'r')) {
        keyPressTime[k] = performance.now();
      }
      keysHeldRef.current.add(k);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keysHeldRef.current.delete(k);
      const t0 = keyPressTime[k];
      if (t0 && performance.now() - t0 < 150) {
        const slot = k === ' ' ? 1 : k === 'enter' ? 2 : k === 'u' ? 3 : k === 'r' ? 4 : 0;
        if (slot) padTapThrowRef.current[slot] = true;
      }
      delete keyPressTime[k];
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [togglePause]);

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>, fire: boolean) => {
    if (playerCount !== 1) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    soundEngine.unlockNow();
    const rect = canvas.getBoundingClientRect();
    const { scaleView, offsetX, offsetY } = computeSafeStage(rect.width, rect.height, playerCount);
    const x = (e.clientX - rect.left - offsetX) / scaleView;
    const y = (e.clientY - rect.top - offsetY) / scaleView;
    canvasTargetRef.current = { x, y, fire };
  };

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padHoldRef.current[slotId] = true;
    padDownTimeRef.current[slotId] = performance.now();
    padOriginXRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId, maxDrag: 0 };
    padSteerRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginXRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    origin.maxDrag = Math.max(origin.maxDrag, Math.abs(dx));
    padSteerRef.current[slotId] = Math.abs(dx) > 14 ? Math.max(-1, Math.min(1, dx / 68)) : 0;
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4, fireTap: boolean) => {
    const origin = padOriginXRef.current[slotId];
    const wasHeld = Boolean(padHoldRef.current[slotId]);
    const heldMs = performance.now() - (padDownTimeRef.current[slotId] ?? 0);
    if (fireTap && wasHeld && heldMs < 160 && (!origin || origin.maxDrag < 22)) {
      padTapThrowRef.current[slotId] = true;
    }
    padHoldRef.current[slotId] = false;
    padSteerRef.current[slotId] = 0;
    padOriginXRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId, true)}
        onPointerCancel={() => endRoundPad(slotId, false)}
        aria-label={`${slot.label} charge and throw disc`}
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
          <Disc className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {pressed ? 'Release!' : `${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Throw"
        subtitle="Hold & release to hurl spinning discs at moving bullseyes · Dodge red decoys!"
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
                  ? 'border-amber-400 bg-orange-950 text-amber-300 animate-pulse'
                  : 'border-orange-500/45 bg-[#141824] text-orange-200'
              }`}
            >
              {isFeverHud ? (
                <Zap className="h-3 w-3 text-amber-300" />
              ) : (
                <Timer className="h-3 w-3 text-orange-400" />
              )}
              {isFeverHud ? `SUNSET 2X · ${timeLeft}s` : `${timeLeft}s`}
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
                {p.streak >= 2 && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                    <Flame className="h-3 w-3 text-amber-300" />x{p.streak}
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
          onPointerDown={(e) => handleCanvasPointer(e, false)}
          onPointerMove={(e) => {
            if (e.buttons === 1) handleCanvasPointer(e, false);
          }}
          onPointerUp={(e) => handleCanvasPointer(e, true)}
          className={`block h-full w-full ${playerCount === 1 ? 'cursor-crosshair' : ''}`}
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(251,146,60,0.85)]">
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
          gameTitle="Throw"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Throw"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
