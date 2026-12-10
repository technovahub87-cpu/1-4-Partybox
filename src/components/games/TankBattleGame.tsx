import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

interface TankEntity {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  hullAngle: number;
  turretAngle: number;
  treadPhase: number;
  recoil: number;
  muzzleFlash: number;
  hp: number;
  alive: boolean;
  eliminatedAt: number;
  fireCooldown: number;
  aiTimer: number;
  aiTurnDir: number;
}

interface ShellProjectile {
  ownerId: 1 | 2 | 3 | 4;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bouncesLeft: number;
  age: number;
  trail: Array<{ x: number; y: number }>;
}

interface Barricade {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'bunker' | 'crate';
}

interface BattleParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
}

const ARENA_W = 840;
const ARENA_H = 540;
const TANK_RADIUS = 26;
const MATCH_DURATION = 45;

const BARRICADES: Barricade[] = [
  { x: 245, y: 150, w: 68, h: 68, kind: 'crate' },
  { x: 527, y: 150, w: 68, h: 68, kind: 'crate' },
  { x: 245, y: 322, w: 68, h: 68, kind: 'crate' },
  { x: 527, y: 322, w: 68, h: 68, kind: 'crate' },
  { x: 378, y: 224, w: 84, h: 92, kind: 'bunker' },
];

function resolveCircleRect(
  cx: number,
  cy: number,
  r: number,
  rect: Barricade
): { hit: boolean; nx: number; ny: number; px: number; py: number } {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= r * r) {
    return { hit: false, nx: 0, ny: 0, px: cx, py: cy };
  }
  const dist = Math.sqrt(distSq);
  if (dist > 0.0001) {
    const nx = dx / dist;
    const ny = dy / dist;
    const pen = r - dist;
    return { hit: true, nx, ny, px: cx + nx * pen, py: cy + ny * pen };
  }
  // Inside center fallback
  const left = cx - rect.x;
  const right = rect.x + rect.w - cx;
  const top = cy - rect.y;
  const bottom = rect.y + rect.h - cy;
  const minSide = Math.min(left, right, top, bottom);
  if (minSide === left) return { hit: true, nx: -1, ny: 0, px: rect.x - r, py: cy };
  if (minSide === right) return { hit: true, nx: 1, ny: 0, px: rect.x + rect.w + r, py: cy };
  if (minSide === top) return { hit: true, nx: 0, ny: -1, px: cx, py: rect.y - r };
  return { hit: true, nx: 0, ny: 1, px: cx, py: rect.y + rect.h + r };
}

export const TankBattleGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [countdownText, setCountdownText] = useState('3');
  const [hpStatus, setHpStatus] = useState<Array<{ id: 1 | 2 | 3 | 4; hp: number; isAi: boolean; color: string }>>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const stickVecRef = useRef<Record<number, { dx: number; dy: number }>>({});
  const fireReqRef = useRef<Record<number, boolean>>({});
  const stickStartRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const [stickVisuals, setStickVisuals] = useState<Record<number, { x: number; y: number }>>({});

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
    setTimeLeft(MATCH_DURATION);
    setCountdownText('3');
    fireReqRef.current = {};
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const totalParticipants = playerCount === 1 ? 4 : playerCount;
    const spawns = [
      { x: 96, y: ARENA_H - 92, angle: -Math.PI * 0.25 },
      { x: ARENA_W - 96, y: ARENA_H - 92, angle: -Math.PI * 0.75 },
      { x: 96, y: 92, angle: Math.PI * 0.25 },
      { x: ARENA_W - 96, y: 92, angle: Math.PI * 0.75 },
    ];

    const tanks: TankEntity[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const sp = spawns[i];
      tanks.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: sp.x,
        y: sp.y,
        hullAngle: sp.angle,
        turretAngle: sp.angle,
        treadPhase: 0,
        recoil: 0,
        muzzleFlash: 0,
        hp: 3,
        alive: true,
        eliminatedAt: 0,
        fireCooldown: 0,
        aiTimer: 0.4 + Math.random() * 0.5,
        aiTurnDir: Math.random() < 0.5 ? 1 : -1,
      });
    }

    setHpStatus(tanks.map((t) => ({ id: t.id, hp: t.hp, isAi: t.isAi, color: t.color })));

    const shells: ShellProjectile[] = [];
    const particles: BattleParticle[] = [];
    const scorchMarks: Array<{ x: number; y: number; r: number }> = [];

    let elapsed = 0;
    let remaining = MATCH_DURATION;
    let countdown = 2.4;
    let lastCountInt = 3;
    let lastSecondTick = MATCH_DURATION;
    let shake = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count: number, speed = 220) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = (0.3 + Math.random() * 0.8) * speed;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          color,
          size: 2.5 + Math.random() * 4,
          life: 0.28 + Math.random() * 0.28,
        });
      }
    };

    const fireShell = (t: TankEntity) => {
      if (t.fireCooldown > 0 || !t.alive) return;
      t.fireCooldown = 0.62;
      t.recoil = 1;
      t.muzzleFlash = 0.14;
      const muzzleDist = 30;
      const sx = t.x + Math.cos(t.turretAngle) * muzzleDist;
      const sy = t.y + Math.sin(t.turretAngle) * muzzleDist;
      shells.push({
        ownerId: t.id,
        color: t.color,
        x: sx,
        y: sy,
        vx: Math.cos(t.turretAngle) * 410,
        vy: Math.sin(t.turretAngle) * 410,
        bouncesLeft: 2,
        age: 0,
        trail: [],
      });
      spawnBurst(sx, sy, '#FDE047', 6, 120);
      soundEngine.playCannonFire();
    };

    const getMoveInput = (slotId: 1 | 2 | 3 | 4) => {
      const keys = keysHeldRef.current;
      let dx = stickVecRef.current[slotId]?.dx ?? 0;
      let dy = stickVecRef.current[slotId]?.dy ?? 0;
      let fire = Boolean(fireReqRef.current[slotId]);
      fireReqRef.current[slotId] = false;

      if (slotId === 1) {
        if (keys.has('w')) dy -= 1;
        if (keys.has('s')) dy += 1;
        if (keys.has('a')) dx -= 1;
        if (keys.has('d')) dx += 1;
        if (keys.has(' ')) fire = true;
      } else if (slotId === 2) {
        if (keys.has('arrowup')) dy -= 1;
        if (keys.has('arrowdown')) dy += 1;
        if (keys.has('arrowleft')) dx -= 1;
        if (keys.has('arrowright')) dx += 1;
        if (keys.has('enter')) fire = true;
      } else if (slotId === 3) {
        if (keys.has('i')) dy -= 1;
        if (keys.has('k')) dy += 1;
        if (keys.has('j')) dx -= 1;
        if (keys.has('l')) dx += 1;
        if (keys.has('u')) fire = true;
      } else if (slotId === 4) {
        if (keys.has('t')) dy -= 1;
        if (keys.has('g')) dy += 1;
        if (keys.has('f')) dx -= 1;
        if (keys.has('h')) dx += 1;
        if (keys.has('r')) fire = true;
      }
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      return { dx, dy, fire };
    };

    const drawBarricade = (b: Barricade) => {
      ctx.save();
      // Drop shadow
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.roundRect(b.x + 5, b.y + 7, b.w, b.h, 10);
      ctx.fill();

      // Beveled Steel Base
      const grad = ctx.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
      if (b.kind === 'bunker') {
        grad.addColorStop(0, '#64748B');
        grad.addColorStop(0.5, '#334155');
        grad.addColorStop(1, '#0F172A');
      } else {
        grad.addColorStop(0, '#B45309');
        grad.addColorStop(0.5, '#78350F');
        grad.addColorStop(1, '#451A03');
      }
      ctx.fillStyle = grad;
      ctx.strokeStyle = b.kind === 'bunker' ? '#94A3B8' : '#F59E0B';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 10);
      ctx.fill();
      ctx.stroke();

      // Inner Armor Plate + Cross Braces
      ctx.strokeStyle = b.kind === 'bunker' ? 'rgba(226,232,240,0.28)' : 'rgba(253,224,71,0.3)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(b.x + 8, b.y + 8, b.w - 16, b.h - 16, 6);
      ctx.moveTo(b.x + 11, b.y + 11);
      ctx.lineTo(b.x + b.w - 11, b.y + b.h - 11);
      ctx.moveTo(b.x + b.w - 11, b.y + 11);
      ctx.lineTo(b.x + 11, b.y + b.h - 11);
      ctx.stroke();

      // Corner Rivets
      ctx.fillStyle = '#E2E8F0';
      [
        [b.x + 7, b.y + 7],
        [b.x + b.w - 7, b.y + 7],
        [b.x + 7, b.y + b.h - 7],
        [b.x + b.w - 7, b.y + b.h - 7],
      ].forEach(([rx, ry]) => {
        ctx.beginPath();
        ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.restore();
    };

    const drawTank = (t: TankEntity) => {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.scale(1.42, 1.42);

      // Ground Shadow
      ctx.save();
      ctx.rotate(t.hullAngle);
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.roundRect(-22, -18, 48, 42, 8);
      ctx.fill();

      // Left & Right Caterpillar Treads with Animated Cleats
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-22, -21, 44, 10, 4);
      ctx.roundRect(-22, 11, 44, 10, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      for (let c = -18; c <= 16; c += 8) {
        const cx = ((c + t.treadPhase * 12 + 22) % 40) - 20;
        ctx.fillRect(cx, -20, 3.5, 8);
        ctx.fillRect(cx, 12, 3.5, 8);
      }

      // Armored Beveled Tank Hull
      const hullGrad = ctx.createLinearGradient(-18, -16, 18, 16);
      hullGrad.addColorStop(0, '#FFFFFF');
      hullGrad.addColorStop(0.28, t.color);
      hullGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = hullGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-19, -15, 38, 30, 7);
      ctx.fill();
      ctx.stroke();

      // Rear Exhaust Louvers
      ctx.fillStyle = '#1E293B';
      ctx.fillRect(-16, -9, 6, 18);
      ctx.restore();

      // Rotating Turret + Recoil Cannon Barrel
      ctx.save();
      ctx.rotate(t.turretAngle);
      const recoilOffset = t.recoil * 6;

      // Cannon Barrel + Muzzle Brake
      const barrelGrad = ctx.createLinearGradient(0, -5, 0, 5);
      barrelGrad.addColorStop(0, '#F1F5F9');
      barrelGrad.addColorStop(0.5, '#64748B');
      barrelGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = barrelGrad;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(6 - recoilOffset, -4, 24, 8, 2.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(27 - recoilOffset, -5.5, 6, 11, 2);
      ctx.fill();
      ctx.stroke();

      // Muzzle Flash Burst
      if (t.muzzleFlash > 0) {
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(36, 0, 10 * (t.muzzleFlash / 0.14), 0, Math.PI * 2);
        ctx.fill();
      }

      // Sculpted Turret Dome
      const turretGrad = ctx.createRadialGradient(-4, -4, 2, 0, 0, 14);
      turretGrad.addColorStop(0, '#FFFFFF');
      turretGrad.addColorStop(0.35, t.color);
      turretGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = turretGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-recoilOffset * 0.3, 0, 12.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Commander Hatch
      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.arc(-recoilOffset * 0.3 - 3, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();

      // HP Armor Pips + Label
      ctx.save();
      for (let p = 0; p < 3; p++) {
        ctx.fillStyle = p < t.hp ? '#22C55E' : 'rgba(255,255,255,0.18)';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(t.x - 16 + p * 11, t.y - 42, 9, 5, 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.font = '800 12px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(t.isAi ? 'AI' : `P${t.id}`, t.x, t.y - 48);
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.035, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (countdown > 0) {
        countdown -= dt;
        const ceil = Math.ceil(countdown);
        if (ceil !== lastCountInt && ceil > 0) {
          lastCountInt = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdown <= 0) {
          setCountdownText('FIRE!');
          soundEngine.playCountdownTick(true);
          window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        elapsed += dt;
        remaining = Math.max(0, remaining - dt);
        const ceilSec = Math.ceil(remaining);
        if (ceilSec !== lastSecondTick) {
          lastSecondTick = ceilSec;
          setTimeLeft(ceilSec);
          if (ceilSec <= 5 && ceilSec > 0) soundEngine.playCountdownTick(false);
        }

        for (const t of tanks) {
          if (!t.alive) continue;
          t.fireCooldown = Math.max(0, t.fireCooldown - dt);
          t.recoil = Math.max(0, t.recoil - dt * 5);
          t.muzzleFlash = Math.max(0, t.muzzleFlash - dt);

          if (t.isAi) {
            const enemies = tanks.filter((e) => e.alive && e.id !== t.id);
            if (enemies.length > 0) {
              enemies.sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y));
              const target = enemies[0];
              const aimAngle = Math.atan2(target.y - t.y, target.x - t.x);
              let diff = aimAngle - t.turretAngle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              t.turretAngle += Math.sign(diff) * Math.min(Math.abs(diff), dt * 3.8);

              t.aiTimer -= dt;
              if (t.aiTimer <= 0) {
                t.aiTimer = 0.8 + Math.random() * 1.0;
                t.aiTurnDir = Math.random() < 0.5 ? 1 : -1;
              }
              const strafeAngle = aimAngle + t.aiTurnDir * 0.85;
              t.hullAngle = strafeAngle;
              t.x += Math.cos(strafeAngle) * 115 * dt;
              t.y += Math.sin(strafeAngle) * 115 * dt;
              t.treadPhase += dt * 4;

              if (t.fireCooldown <= 0 && Math.abs(diff) < 0.25) {
                fireShell(t);
              }
            }
          } else {
            const { dx, dy, fire } = getMoveInput(t.id);
            if (Math.hypot(dx, dy) > 0.14) {
              const desired = Math.atan2(dy, dx);
              t.hullAngle = desired;
              t.turretAngle = desired;
              t.x += dx * 165 * dt;
              t.y += dy * 165 * dt;
              t.treadPhase += dt * 5.5;
            }
            if (fire) fireShell(t);
          }

          // Arena Walls & Barricade Collisions for Tank
          t.x = Math.max(36, Math.min(ARENA_W - 36, t.x));
          t.y = Math.max(36, Math.min(ARENA_H - 36, t.y));
          for (const b of BARRICADES) {
            const res = resolveCircleRect(t.x, t.y, TANK_RADIUS, b);
            if (res.hit) {
              t.x = res.px;
              t.y = res.py;
            }
          }
        }

        // Update Bouncing Shells
        let hpChanged = false;
        for (let si = shells.length - 1; si >= 0; si--) {
          const s = shells[si];
          s.age += dt;
          s.trail.push({ x: s.x, y: s.y });
          if (s.trail.length > 8) s.trail.shift();

          s.x += s.vx * dt;
          s.y += s.vy * dt;

          let bounced = false;
          if (s.x < 22 || s.x > ARENA_W - 22) {
            s.vx *= -1;
            s.x = Math.max(22, Math.min(ARENA_W - 22, s.x));
            bounced = true;
          }
          if (s.y < 22 || s.y > ARENA_H - 22) {
            s.vy *= -1;
            s.y = Math.max(22, Math.min(ARENA_H - 22, s.y));
            bounced = true;
          }

          for (const b of BARRICADES) {
            const res = resolveCircleRect(s.x, s.y, 7, b);
            if (res.hit) {
              s.x = res.px;
              s.y = res.py;
              const dot = s.vx * res.nx + s.vy * res.ny;
              s.vx -= 2 * dot * res.nx;
              s.vy -= 2 * dot * res.ny;
              bounced = true;
              break;
            }
          }

          if (bounced) {
            if (s.bouncesLeft <= 0) {
              spawnBurst(s.x, s.y, '#FDE047', 8, 150);
              shells.splice(si, 1);
              continue;
            }
            s.bouncesLeft -= 1;
            spawnBurst(s.x, s.y, '#FFFFFF', 5, 130);
            soundEngine.playClash(0.45);
          }

          // Tank Hit Check
          let destroyed = false;
          for (const t of tanks) {
            if (!t.alive) continue;
            if (t.id === s.ownerId && s.age < 0.25) continue;
            if (Math.hypot(s.x - t.x, s.y - t.y) < TANK_RADIUS + 7) {
              t.hp -= 1;
              hpChanged = true;
              shake = Math.max(shake, t.hp <= 0 ? 15 : 8);
              spawnBurst(s.x, s.y, t.hp <= 0 ? '#F97316' : '#FDE047', t.hp <= 0 ? 28 : 14, 280);
              soundEngine.playBombHit();

              if (t.hp <= 0) {
                t.alive = false;
                t.eliminatedAt = elapsed;
                scorchMarks.push({ x: t.x, y: t.y, r: 28 });
                soundEngine.playEliminate();
              }
              destroyed = true;
              break;
            }
          }
          if (destroyed) shells.splice(si, 1);
        }

        if (hpChanged) {
          setHpStatus(tanks.map((t) => ({ id: t.id, hp: t.hp, isAi: t.isAi, color: t.color })));
        }

        const alive = tanks.filter((t) => t.alive);
        if (alive.length <= 1 || remaining <= 0) {
          finished = true;
          const maxHp = Math.max(...tanks.map((t) => t.hp));
          const winners = alive.length === 1 ? [alive[0]] : tanks.filter((t) => t.hp === maxHp);
          const entries = tanks.map((t) => ({
            slotId: t.id,
            name: t.name,
            isAi: t.isAi,
            colorHex: t.color,
            scoreLabel: t.alive ? `${t.hp} HP Left` : `KO ${t.eliminatedAt.toFixed(1)}s`,
            numericScore: t.alive ? 1000 + t.hp * 100 : t.eliminatedAt,
            isWinner: winners.some((w) => w.id === t.id),
          }));

          const matchResult: MatchResult = {
            headline: winners.length === 1 ? `${winners[0].name} Wins!` : 'Armored Stalemate!',
            subline:
              alive.length === 1
                ? 'Last armored tank rolling in the bunker.'
                : `Battle timer expired with ${maxHp} armor HP leading.`,
            winningHumanIds: winners.filter((w) => !w.isAi).map((w) => w.id),
            entries,
          };
          soundEngine.playVictory();
          setResult(matchResult);
          onMatchComplete(matchResult);
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.93;
        pt.vy *= 0.93;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }

      shake *= Math.pow(0.02, dt);

      // Render Arena
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#1E293B',
        mid: '#15202E',
        bottom: '#0F172A',
        glow: 'rgba(245, 158, 11, 0.12)',
        gridColor: 'rgba(148,163,184,0.08)',
        gridStep: 60,
      });
      ctx.save();
      if (shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      // Armored Steel Floor across entire visible stage
      const floorGrad = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        40,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      floorGrad.addColorStop(0, '#334155');
      floorGrad.addColorStop(0.65, '#1E293B');
      floorGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Floor Plating Grid across entire visible stage
      ctx.strokeStyle = 'rgba(148,163,184,0.12)';
      ctx.lineWidth = 1.5;
      for (let gx = Math.floor(stage.visibleLeft / 60) * 60; gx <= stage.visibleRight; gx += 60) {
        ctx.beginPath();
        ctx.moveTo(gx, stage.visibleTop);
        ctx.lineTo(gx, stage.visibleBottom);
        ctx.stroke();
      }
      for (let gy = Math.floor(stage.visibleTop / 60) * 60; gy <= stage.visibleBottom; gy += 60) {
        ctx.beginPath();
        ctx.moveTo(stage.visibleLeft, gy);
        ctx.lineTo(stage.visibleRight, gy);
        ctx.stroke();
      }

      // Hazard Perimeter Frame
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, ARENA_W - 20, ARENA_H - 20);

      // Scorch Marks
      for (const sc of scorchMarks) {
        const sg = ctx.createRadialGradient(sc.x, sc.y, 2, sc.x, sc.y, sc.r);
        sg.addColorStop(0, 'rgba(9,5,20,0.85)');
        sg.addColorStop(1, 'rgba(9,5,20,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, sc.r, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const b of BARRICADES) drawBarricade(b);

      // Shells & Trails
      for (const s of shells) {
        if (s.trail.length > 1) {
          for (let i = 1; i < s.trail.length; i++) {
            ctx.strokeStyle = s.color;
            ctx.globalAlpha = (i / s.trail.length) * 0.55;
            ctx.lineWidth = (i / s.trail.length) * 6;
            ctx.beginPath();
            ctx.moveTo(s.trail[i - 1].x, s.trail[i - 1].y);
            ctx.lineTo(s.trail[i].x, s.trail[i].y);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      for (const t of tanks) {
        if (t.alive) drawTank(t);
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2.2);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [matchSeed, playerCount, onMatchComplete]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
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

  const handleStickDown = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickStartRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  };

  const handleStickMove = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLDivElement>) => {
    const start = stickStartRef.current[slotId];
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const maxR = 40;
    const dist = Math.hypot(dx, dy);
    const clamped = dist > maxR ? maxR / dist : 1;
    const vx = (dx * clamped) / maxR;
    const vy = (dy * clamped) / maxR;
    stickVecRef.current[slotId] = { dx: vx, dy: vy };
    setStickVisuals((prev) => ({ ...prev, [slotId]: { x: vx * 26, y: vy * 26 } }));
  };

  const handleStickUp = (slotId: 1 | 2 | 3 | 4) => {
    stickStartRef.current[slotId] = null;
    stickVecRef.current[slotId] = { dx: 0, dy: 0 };
    setStickVisuals((prev) => ({ ...prev, [slotId]: { x: 0, y: 0 } }));
  };

  const renderTouchCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    if (playerCount === 1 && slotId > 1) return null;
    if (playerCount > 1 && slotId > playerCount) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const status = hpStatus.find((h) => h.id === slotId);
    const alive = (status?.hp ?? 3) > 0;
    const offset = stickVisuals[slotId] ?? { x: 0, y: 0 };
    const isRight = slotId === 2 || slotId === 4;

    return (
      <div
        key={slotId}
        className={`${posClass} z-20 flex items-center gap-2 transition-opacity ${
          alive ? 'opacity-100' : 'opacity-30 grayscale pointer-events-none'
        }`}
        style={{ touchAction: 'none' }}
      >
        {isRight && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              soundEngine.unlockNow();
              fireReqRef.current[slotId] = true;
            }}
            style={{
              color: slot.id === 4 ? '#422006' : '#FFFFFF',
              touchAction: 'none',
            }}
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center font-display text-[10px] sm:text-xs font-extrabold active:scale-95 cursor-pointer`}
          >
            <Crosshair className="h-4 w-4" aria-hidden="true" />
            <span>FIRE</span>
          </button>
        )}

        <div
          onPointerDown={(e) => handleStickDown(slotId, e)}
          onPointerMove={(e) => handleStickMove(slotId, e)}
          onPointerUp={() => handleStickUp(slotId)}
          onPointerCancel={() => handleStickUp(slotId)}
          aria-label={`${slot.label} tank drive stick`}
          className="relative flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] items-center justify-center rounded-full border-3 bg-[#090D16]/75 shadow-[0_10px_24px_rgba(0,0,0,0.65)] backdrop-blur-md cursor-grab active:cursor-grabbing"
          style={{ borderColor: slot.metallicRim, touchAction: 'none' }}
        >
          <span
            className={`corner-pad-round p${slotId} flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center font-display text-xs sm:text-sm font-extrabold transition-transform duration-75`}
            style={{
              color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            }}
          >
            {slot.label}
          </span>
        </div>

        {!isRight && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              soundEngine.unlockNow();
              fireReqRef.current[slotId] = true;
            }}
            style={{
              color: slot.id === 3 ? '#052E16' : '#FFFFFF',
              touchAction: 'none',
            }}
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center font-display text-[10px] sm:text-xs font-extrabold active:scale-95 cursor-pointer`}
          >
            <Crosshair className="h-4 w-4" aria-hidden="true" />
            <span>FIRE</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Tank Battle"
        subtitle="Bounce ricochet shells off barricades · 3 Armor HP each"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex items-center gap-2.5">
            <span
              className={`rounded-full bg-[#141824] px-3 py-0.5 font-mono text-sm sm:text-base font-extrabold tabular-nums shadow-xs ${
                timeLeft <= 7 ? 'text-rose-400 animate-pulse' : 'text-amber-300'
              }`}
            >
              {timeLeft}s
            </span>
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-6xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.75)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderTouchCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : (
          <>
            {renderTouchCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderTouchCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderTouchCorner(3, 'absolute top-2.5 left-2.5')}
            {renderTouchCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Tank Battle"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Tank Battle"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
