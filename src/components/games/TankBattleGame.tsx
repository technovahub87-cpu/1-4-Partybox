import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface TankEntity {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  team: 'A' | 'B';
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
  ownerTeam: 'A' | 'B';
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bouncesLeft: number;
  age: number;
  trail: Array<{ x: number; y: number }>;
}

interface OrganicCover {
  cx: number;
  cy: number;
  r: number;
  kind: 'bastion' | 'boulder';
  lobes: number[];
  rot: number;
}

interface BattleParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

const TANK_RADIUS = 34;
const MATCH_DURATION = 45;

function resolveCircleObstacle(
  x: number,
  y: number,
  r: number,
  cov: OrganicCover
): { hit: boolean; nx: number; ny: number; px: number; py: number } {
  const minDist = r + cov.r;
  const dx = x - cov.cx;
  const dy = y - cov.cy;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist) {
    return { hit: false, nx: 0, ny: 0, px: x, py: y };
  }
  const dist = Math.sqrt(distSq);
  if (dist > 0.001) {
    const nx = dx / dist;
    const ny = dy / dist;
    return {
      hit: true,
      nx,
      ny,
      px: cov.cx + nx * minDist,
      py: cov.cy + ny * minDist,
    };
  }
  return { hit: true, nx: 1, ny: 0, px: cov.cx + minDist, py: cov.cy };
}

export const TankBattleGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const [isPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth * 1.05 : false
  );
  const ARENA_W = isPortrait ? 600 : 940;
  const ARENA_H = isPortrait ? 840 : 580;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [countdownText, setCountdownText] = useState('3');
  const [hpStatus, setHpStatus] = useState<
    Array<{ id: 1 | 2 | 3 | 4; hp: number; isAi: boolean; color: string; team: 'A' | 'B' }>
  >([]);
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

    const covers: OrganicCover[] = isPortrait
      ? [
          {
            cx: ARENA_W * 0.28,
            cy: ARENA_H * 0.3,
            r: 42,
            kind: 'boulder',
            rot: 0.4,
            lobes: [1.04, 0.92, 1.08, 0.95, 1.03, 0.91, 1.06, 0.96],
          },
          {
            cx: ARENA_W * 0.72,
            cy: ARENA_H * 0.3,
            r: 42,
            kind: 'boulder',
            rot: 1.7,
            lobes: [0.95, 1.06, 0.91, 1.05, 0.96, 1.07, 0.93, 1.02],
          },
          {
            cx: ARENA_W * 0.28,
            cy: ARENA_H * 0.7,
            r: 42,
            kind: 'boulder',
            rot: 2.5,
            lobes: [1.05, 0.93, 1.02, 0.97, 1.07, 0.91, 1.04, 0.95],
          },
          {
            cx: ARENA_W * 0.72,
            cy: ARENA_H * 0.7,
            r: 42,
            kind: 'boulder',
            rot: 0.9,
            lobes: [0.94, 1.08, 0.93, 1.03, 0.95, 1.05, 0.92, 1.04],
          },
          {
            cx: ARENA_W / 2,
            cy: ARENA_H / 2,
            r: 58,
            kind: 'bastion',
            rot: 0,
            lobes: [1, 1, 1, 1, 1, 1, 1, 1],
          },
        ]
      : [
          {
            cx: ARENA_W * 0.28,
            cy: ARENA_H * 0.29,
            r: 46,
            kind: 'boulder',
            rot: 0.4,
            lobes: [1.04, 0.92, 1.08, 0.95, 1.03, 0.91, 1.06, 0.96],
          },
          {
            cx: ARENA_W * 0.72,
            cy: ARENA_H * 0.29,
            r: 46,
            kind: 'boulder',
            rot: 1.7,
            lobes: [0.95, 1.06, 0.91, 1.05, 0.96, 1.07, 0.93, 1.02],
          },
          {
            cx: ARENA_W * 0.28,
            cy: ARENA_H * 0.71,
            r: 46,
            kind: 'boulder',
            rot: 2.5,
            lobes: [1.05, 0.93, 1.02, 0.97, 1.07, 0.91, 1.04, 0.95],
          },
          {
            cx: ARENA_W * 0.72,
            cy: ARENA_H * 0.71,
            r: 46,
            kind: 'boulder',
            rot: 0.9,
            lobes: [0.94, 1.08, 0.93, 1.03, 0.95, 1.05, 0.92, 1.04],
          },
          {
            cx: ARENA_W / 2,
            cy: ARENA_H / 2,
            r: 62,
            kind: 'bastion',
            rot: 0,
            lobes: [1, 1, 1, 1, 1, 1, 1, 1],
          },
        ];

    const isTeamMode = selectedMode === '2v2' && playerCount === 4;
    const totalParticipants = playerCount === 1 ? 4 : playerCount;
    const spawns = [
      { x: 112, y: ARENA_H - 108, angle: -Math.PI * 0.25 },
      playerCount === 2
        ? { x: ARENA_W - 112, y: 108, angle: Math.PI * 0.75 }
        : { x: ARENA_W - 112, y: ARENA_H - 108, angle: -Math.PI * 0.75 },
      { x: 112, y: 108, angle: Math.PI * 0.25 },
      { x: ARENA_W - 112, y: 108, angle: Math.PI * 0.75 },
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
        team: slot.id === 1 || slot.id === 3 ? 'A' : 'B',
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

    setHpStatus(
      tanks.map((t) => ({ id: t.id, hp: t.hp, isAi: t.isAi, color: t.color, team: t.team }))
    );

    const shells: ShellProjectile[] = [];
    const particles: BattleParticle[] = [];
    const scorchMarks: Array<{ x: number; y: number; r: number }> = [];
    const pebbleSpecks = Array.from({ length: 48 }, (_, i) => ({
      x: ((i * 193) % (ARENA_W - 80)) + 40,
      y: ((i * 137) % (ARENA_H - 80)) + 40,
      r: 2.5 + (i % 4) * 1.4,
      alpha: 0.14 + (i % 3) * 0.06,
    }));

    let elapsed = 0;
    let remaining = MATCH_DURATION;
    let countdown = 2.4;
    let lastCountInt = 3;
    let lastSecondTick = MATCH_DURATION;
    let shake = 0;
    let smokeTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    soundEngine.playCountdownTick(false);

    const spawnBurst = (
      x: number,
      y: number,
      color: string,
      count: number,
      speed = 220,
      sizeBase = 3
    ) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 90) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const s = (0.3 + Math.random() * 0.8) * speed;
        const life = 0.28 + Math.random() * 0.3;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          color,
          size: sizeBase + Math.random() * 4.5,
          life,
          maxLife: life,
        });
      }
    };

    const fireShell = (t: TankEntity) => {
      if (t.fireCooldown > 0 || !t.alive) return;
      t.fireCooldown = 0.56;
      t.recoil = 1;
      t.muzzleFlash = 0.16;
      const muzzleDist = 42;
      const sx = t.x + Math.cos(t.turretAngle) * muzzleDist;
      const sy = t.y + Math.sin(t.turretAngle) * muzzleDist;
      shells.push({
        ownerId: t.id,
        ownerTeam: t.team,
        color: t.color,
        x: sx,
        y: sy,
        vx: Math.cos(t.turretAngle) * 440,
        vy: Math.sin(t.turretAngle) * 440,
        bouncesLeft: 2,
        age: 0,
        trail: [],
      });
      spawnBurst(sx, sy, '#FDE047', 7, 140, 2.5);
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

    const drawOrganicCover = (cov: OrganicCover) => {
      ctx.save();
      ctx.translate(cov.cx, cov.cy);

      if (cov.kind === 'bastion') {
        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        ctx.beginPath();
        ctx.arc(6, 9, cov.r + 4, 0, Math.PI * 2);
        ctx.fill();

        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const bx = Math.cos(a) * (cov.r - 10);
          const by = Math.sin(a) * (cov.r - 10);
          ctx.save();
          ctx.translate(bx, by);
          ctx.rotate(a + Math.PI / 2);
          const bagGrad = ctx.createLinearGradient(0, -10, 0, 10);
          bagGrad.addColorStop(0, '#D6B688');
          bagGrad.addColorStop(0.55, '#A18054');
          bagGrad.addColorStop(1, '#5C462A');
          ctx.fillStyle = bagGrad;
          ctx.strokeStyle = '#1E150B';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.ellipse(0, 0, 17, 10.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        const capGrad = ctx.createRadialGradient(-10, -12, 4, 0, 0, cov.r - 14);
        capGrad.addColorStop(0, '#94A3B8');
        capGrad.addColorStop(0.55, '#475569');
        capGrad.addColorStop(1, '#1E293B');
        ctx.fillStyle = capGrad;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, cov.r - 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, cov.r - 25, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const traceBoulder = (ox: number, oy: number, scale: number) => {
          const pts = cov.lobes.map((lobe, idx) => {
            const a = cov.rot + (idx / cov.lobes.length) * Math.PI * 2;
            const rad = cov.r * lobe * scale;
            return { x: ox + Math.cos(a) * rad, y: oy + Math.sin(a) * rad };
          });
          ctx.beginPath();
          const last = pts[pts.length - 1];
          const first = pts[0];
          ctx.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
          for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            const next = pts[(i + 1) % pts.length];
            ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2);
          }
          ctx.closePath();
        };

        traceBoulder(6, 9, 1.03);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fill();

        const rockGrad = ctx.createRadialGradient(-12, -14, 4, 0, 0, cov.r * 1.15);
        rockGrad.addColorStop(0, '#A8A29E');
        rockGrad.addColorStop(0.55, '#57534E');
        rockGrad.addColorStop(1, '#292524');
        traceBoulder(0, 0, 1);
        ctx.fillStyle = rockGrad;
        ctx.strokeStyle = '#1C1917';
        ctx.lineWidth = 3;
        ctx.fill();
        ctx.stroke();

        traceBoulder(-4, -5, 0.56);
        ctx.fillStyle = 'rgba(231, 229, 228, 0.24)';
        ctx.fill();
      }

      ctx.restore();
    };

    const drawTank = (t: TankEntity) => {
      const traceCurve = (x: number, y: number, w: number, h: number, r: number) => {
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
      };

      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.scale(1.94, 1.94);

      if (isTeamMode) {
        ctx.strokeStyle = t.team === 'A' ? 'rgba(56,189,248,0.85)' : 'rgba(251,113,133,0.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.save();
      ctx.rotate(t.hullAngle);

      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.ellipse(2, 4, 24, 19, 0, 0, Math.PI * 2);
      ctx.fill();

      // Organic armored caterpillar tracks
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      traceCurve(-22, -21, 44, 10, 5);
      ctx.fill();
      ctx.stroke();
      traceCurve(-22, 11, 44, 10, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      for (let c = -18; c <= 16; c += 7) {
        const cx = ((c + t.treadPhase * 12 + 22) % 40) - 20;
        traceCurve(cx, -19.5, 3.4, 7, 1.4);
        ctx.fill();
        traceCurve(cx, 12.5, 3.4, 7, 1.4);
        ctx.fill();
      }

      const hullGrad = ctx.createLinearGradient(-18, -16, 18, 16);
      hullGrad.addColorStop(0, '#FFFFFF');
      hullGrad.addColorStop(0.24, t.color);
      hullGrad.addColorStop(0.85, t.color);
      hullGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = hullGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(21, -10);
      ctx.lineTo(24, 0);
      ctx.lineTo(21, 10);
      ctx.lineTo(12, 15.5);
      ctx.lineTo(-17, 15.5);
      ctx.lineTo(-20, 9);
      ctx.lineTo(-20, -9);
      ctx.lineTo(-17, -15.5);
      ctx.lineTo(12, -15.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.68)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      traceCurve(9, -10, 8, 20, 2.5);
      ctx.fill();

      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(19.5, -10, 2, 0, Math.PI * 2);
      ctx.arc(19.5, 10, 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1E293B';
      traceCurve(-17, -9, 7, 18, 2.5);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.rotate(t.turretAngle);
      const recoilOffset = t.recoil * 6;

      // Flared heavy cannon barrel
      const barrelGrad = ctx.createLinearGradient(0, -5, 0, 5);
      barrelGrad.addColorStop(0, '#F8FAFC');
      barrelGrad.addColorStop(0.45, '#64748B');
      barrelGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = barrelGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(5 - recoilOffset, -5);
      ctx.lineTo(27 - recoilOffset, -4);
      ctx.lineTo(27 - recoilOffset, 4);
      ctx.lineTo(5 - recoilOffset, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Beveled Muzzle Brake
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(26 - recoilOffset, -6.2);
      ctx.lineTo(32.5 - recoilOffset, -5.2);
      ctx.lineTo(32.5 - recoilOffset, 5.2);
      ctx.lineTo(26 - recoilOffset, 6.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (t.muzzleFlash > 0) {
        const s = t.muzzleFlash / 0.16;
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(36, 0, 11 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(35, 0, 6 * s, 0, Math.PI * 2);
        ctx.fill();
      }

      const turretGrad = ctx.createRadialGradient(-4, -4, 2, -recoilOffset * 0.3, 0, 15);
      turretGrad.addColorStop(0, '#FFFFFF');
      turretGrad.addColorStop(0.32, t.color);
      turretGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = turretGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-recoilOffset * 0.3, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(-recoilOffset * 0.3 - 3, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.arc(-recoilOffset * 0.3 - 4.5, -1.5, 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      ctx.restore();

      ctx.save();
      for (let p = 0; p < 3; p++) {
        ctx.fillStyle = p < t.hp ? '#22C55E' : 'rgba(15,23,42,0.7)';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(t.x - 13 + p * 13, t.y - 52, 5.5, 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#090514';
      const tag = isTeamMode
        ? `P${t.id} · ${t.team}`
        : t.isAi
          ? 'AI'
          : `P${t.id}`;
      ctx.strokeText(tag, t.x, t.y - 60);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, t.x, t.y - 60);
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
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
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        elapsed += dt;
        smokeTimer += dt;
        remaining = Math.max(0, remaining - dt);
        const ceilSec = Math.ceil(remaining);
        if (ceilSec !== lastSecondTick) {
          lastSecondTick = ceilSec;
          setTimeLeft(ceilSec);
          if (ceilSec <= 5 && ceilSec > 0) soundEngine.playCountdownTick(false);
        }

        const emitDamageSmoke = smokeTimer >= 0.14;
        if (emitDamageSmoke) smokeTimer = 0;

        for (const t of tanks) {
          if (!t.alive) continue;
          t.fireCooldown = Math.max(0, t.fireCooldown - dt);
          t.recoil = Math.max(0, t.recoil - dt * 5);
          t.muzzleFlash = Math.max(0, t.muzzleFlash - dt);

          if (t.hp === 1 && emitDamageSmoke) {
            spawnBurst(t.x, t.y, '#64748B', 1, 35, 4);
          }

          if (t.isAi) {
            const enemies = tanks.filter(
              (e) => e.alive && e.id !== t.id && (!isTeamMode || e.team !== t.team)
            );
            if (enemies.length > 0) {
              enemies.sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y));
              const target = enemies[0];
              const aimAngle = Math.atan2(target.y - t.y, target.x - t.x);
              const rawDiff = aimAngle - t.turretAngle;
              const diff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
              t.turretAngle += Math.sign(diff) * Math.min(Math.abs(diff), dt * 3.8);

              t.aiTimer -= dt;
              if (t.aiTimer <= 0) {
                t.aiTimer = 0.75 + Math.random() * 0.9;
                t.aiTurnDir = Math.random() < 0.5 ? 1 : -1;
              }
              let moveX = Math.cos(aimAngle + t.aiTurnDir * 0.9);
              let moveY = Math.sin(aimAngle + t.aiTurnDir * 0.9);
              for (const cov of covers) {
                const dx = t.x - cov.cx;
                const dy = t.y - cov.cy;
                const d = Math.hypot(dx, dy);
                if (d > 0 && d < cov.r + 68) {
                  moveX += (dx / d) * 1.4;
                  moveY += (dy / d) * 1.4;
                }
              }
              const strafeAngle = Math.atan2(moveY, moveX);
              t.hullAngle = strafeAngle;
              t.x += Math.cos(strafeAngle) * 126 * dt;
              t.y += Math.sin(strafeAngle) * 126 * dt;
              t.treadPhase += dt * 4.5;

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
              t.x += dx * 180 * dt;
              t.y += dy * 180 * dt;
              t.treadPhase += dt * 5.8;
            }
            if (fire) fireShell(t);
          }

          t.x = Math.max(50, Math.min(ARENA_W - 50, t.x));
          t.y = Math.max(50, Math.min(ARENA_H - 50, t.y));
          for (const cov of covers) {
            const res = resolveCircleObstacle(t.x, t.y, TANK_RADIUS, cov);
            if (res.hit) {
              t.x = res.px;
              t.y = res.py;
            }
          }
        }

        for (let i = 0; i < tanks.length; i++) {
          for (let j = i + 1; j < tanks.length; j++) {
            const a = tanks[i];
            const b = tanks[j];
            if (!a.alive || !b.alive) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            const minD = TANK_RADIUS * 1.85;
            if (d > 0 && d < minD) {
              const nx = dx / d;
              const ny = dy / d;
              const push = (minD - d) * 0.5;
              a.x -= nx * push;
              a.y -= ny * push;
              b.x += nx * push;
              b.y += ny * push;
            }
          }
        }

        let hpChanged = false;
        for (let si = shells.length - 1; si >= 0; si--) {
          const s = shells[si];
          s.age += dt;
          s.trail.push({ x: s.x, y: s.y });
          if (s.trail.length > 9) s.trail.shift();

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

          for (const cov of covers) {
            const res = resolveCircleObstacle(s.x, s.y, 8, cov);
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

          let destroyed = false;
          for (const t of tanks) {
            if (!t.alive) continue;
            if (t.id === s.ownerId && s.age < 0.25) continue;
            if (isTeamMode && t.team === s.ownerTeam && t.id !== s.ownerId) continue;
            if (Math.hypot(s.x - t.x, s.y - t.y) < TANK_RADIUS + 8) {
              t.hp -= 1;
              hpChanged = true;
              shake = Math.max(shake, t.hp <= 0 ? 15 : 8);
              spawnBurst(
                s.x,
                s.y,
                t.hp <= 0 ? '#F97316' : '#FDE047',
                t.hp <= 0 ? 28 : 14,
                290
              );
              soundEngine.playBombHit();

              if (t.hp <= 0) {
                t.alive = false;
                t.eliminatedAt = elapsed;
                if (scorchMarks.length >= 24) scorchMarks.shift();
                scorchMarks.push({ x: t.x, y: t.y, r: 34 });
                soundEngine.playEliminate();
              }
              destroyed = true;
              break;
            }
          }
          if (destroyed) shells.splice(si, 1);
        }

        if (hpChanged) {
          setHpStatus(
            tanks.map((t) => ({ id: t.id, hp: t.hp, isAi: t.isAi, color: t.color, team: t.team }))
          );
        }

        const alive = tanks.filter((t) => t.alive);
        const aliveTeams = new Set(alive.map((t) => t.team));
        const matchOver = isTeamMode
          ? aliveTeams.size <= 1 || remaining <= 0
          : alive.length <= 1 || remaining <= 0;

        if (matchOver) {
          finished = true;
          let winners: TankEntity[] = [];
          let headline = 'Armored Stalemate!';
          let subline = 'Battle timer expired.';

          if (isTeamMode) {
            const teamAHp = tanks
              .filter((t) => t.team === 'A')
              .reduce((sum, t) => sum + Math.max(0, t.hp), 0);
            const teamBHp = tanks
              .filter((t) => t.team === 'B')
              .reduce((sum, t) => sum + Math.max(0, t.hp), 0);
            if (teamAHp > teamBHp) {
              winners = tanks.filter((t) => t.team === 'A');
              headline = `Team A (P1+P3) Wins ${teamAHp}-${teamBHp}!`;
              subline = 'Blue & Green Squadron dominates the canyon!';
            } else if (teamBHp > teamAHp) {
              winners = tanks.filter((t) => t.team === 'B');
              headline = `Team B (P2+P4) Wins ${teamBHp}-${teamAHp}!`;
              subline = 'Red & Gold Squadron dominates the canyon!';
            } else {
              winners = tanks;
              headline = `2v2 Tank Draw (${teamAHp}-${teamBHp})!`;
            }
          } else {
            const maxHp = Math.max(...tanks.map((t) => t.hp));
            winners = alive.length === 1 ? [alive[0]] : tanks.filter((t) => t.hp === maxHp);
            headline = winners.length === 1 ? `${winners[0].name} Wins!` : 'Armored Stalemate!';
            subline =
              alive.length === 1
                ? 'Last heavy tank rolling in the canyon.'
                : `Battle timer expired with ${maxHp} armor HP leading.`;
          }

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
            headline,
            subline,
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

      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let padSide = 14;
      let padTop = 14;
      let padBot = cssW >= 640 ? 140 : 130;
      if (playerCount >= 2) {
        const wingW = Math.max(1, cssW - 404);
        const wingH = Math.max(1, cssH - 28);
        const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
        const bandTop = cssW >= 640 ? 138 : 130;
        const bandW = Math.max(1, cssW - 28);
        const bandH = Math.max(1, cssH - bandTop * 2);
        const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
        if (wingW >= 280 && sWing >= sBand) {
          padSide = 202;
          padTop = 14;
          padBot = 14;
        } else {
          padSide = 14;
          padTop = bandTop;
          padBot = bandTop;
        }
      }
      const availW = Math.max(1, cssW - padSide * 2);
      const availH = Math.max(1, cssH - padTop - padBot);
      const scale = Math.min(availW / ARENA_W, availH / ARENA_H);
      const offsetX = padSide + (availW - ARENA_W * scale) * 0.5;
      const offsetY = padTop + (availH - ARENA_H * scale) * 0.5;
      const stage = {
        visibleLeft: -offsetX / scale,
        visibleTop: -offsetY / scale,
        visibleRight: (cssW - offsetX) / scale,
        visibleBottom: (cssH - offsetY) / scale,
        visibleW: cssW / scale,
        visibleH: cssH / scale,
      };

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);
      if (shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      const floorGrad = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        60,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.72
      );
      floorGrad.addColorStop(0, '#363D4A');
      floorGrad.addColorStop(0.65, '#1F2633');
      floorGrad.addColorStop(1, '#0F1520');
      ctx.fillStyle = floorGrad;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleBottom);
      ctx.lineTo(stage.visibleLeft, stage.visibleBottom);
      ctx.closePath();
      ctx.fill();

      for (const pb of pebbleSpecks) {
        ctx.fillStyle = `rgba(255,255,255,${pb.alpha})`;
        ctx.beginPath();
        ctx.arc(pb.x, pb.y, pb.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = 'rgba(245, 158, 11, 0.82)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(36, 10);
      ctx.lineTo(ARENA_W - 36, 10);
      ctx.quadraticCurveTo(ARENA_W - 10, 10, ARENA_W - 10, 36);
      ctx.lineTo(ARENA_W - 10, ARENA_H - 36);
      ctx.quadraticCurveTo(ARENA_W - 10, ARENA_H - 10, ARENA_W - 36, ARENA_H - 10);
      ctx.lineTo(36, ARENA_H - 10);
      ctx.quadraticCurveTo(10, ARENA_H - 10, 10, ARENA_H - 36);
      ctx.lineTo(10, 36);
      ctx.quadraticCurveTo(10, 10, 36, 10);
      ctx.closePath();
      ctx.stroke();

      for (const sc of scorchMarks) {
        const sg = ctx.createRadialGradient(sc.x, sc.y, 2, sc.x, sc.y, sc.r);
        sg.addColorStop(0, 'rgba(9,5,20,0.88)');
        sg.addColorStop(1, 'rgba(9,5,20,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, sc.r, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const cov of covers) drawOrganicCover(cov);

      for (const s of shells) {
        if (s.trail.length > 1) {
          for (let i = 1; i < s.trail.length; i++) {
            ctx.strokeStyle = s.color;
            ctx.globalAlpha = (i / s.trail.length) * 0.65;
            ctx.lineWidth = (i / s.trail.length) * 8;
            ctx.beginPath();
            ctx.moveTo(s.trail[i - 1].x, s.trail[i - 1].y);
            ctx.lineTo(s.trail[i].x, s.trail[i].y);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      for (const t of tanks) {
        if (t.alive) drawTank(t);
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

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
    };
  }, [ARENA_H, ARENA_W, isPortrait, matchSeed, playerCount, onMatchComplete, selectedMode]);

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
            className={`corner-pad-round p${slotId} flex flex-col h-12 w-12 sm:h-14 sm:w-14 items-center justify-center font-display leading-none font-extrabold transition-transform duration-75`}
            style={{
              color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            }}
          >
            <span className="text-xs sm:text-sm">{slot.label}</span>
            <span className="mt-0.5 text-[9px] font-mono opacity-90">{status?.hp ?? 3}HP</span>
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
        subtitle={
          selectedMode === '2v2' && playerCount === 4
            ? '2v2 Squadron Clash (P1+P3 vs P2+P4) · Ricochet shells off boulders!'
            : 'Bounce ricochet shells off rock cover · 3 Armor HP each'
        }
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex items-center gap-2">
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
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-6xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.75)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderTouchCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderTouchCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderTouchCorner(2, 'absolute top-2.5 right-2.5')}
          </>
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
