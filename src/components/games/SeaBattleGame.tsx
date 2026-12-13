import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Anchor, Flame, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface NavalShip {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  baseY: number;
  patrolDir: number;
  turretAngle: number;
  aimCenter: number;
  aimSpan: number;
  power: number;
  charging: boolean;
  cooldown: number;
  hp: number;
  maxHp: number;
  score: number;
  hits: number;
  sinks: number;
  streak: number;
  bestStreak: number;
  hitTilt: number;
  respawnTimer: number;
  salvoCharge: number;
  aiTimer: number;
}

interface SupplyCrate {
  id: number;
  x: number;
  y: number;
  vy: number;
  active: boolean;
}

interface CannonShell {
  ownerId: 1 | 2 | 3 | 4;
  color: string;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  trail: Array<{ x: number; y: number; h: number }>;
}

interface SeaParticle {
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
const MATCH_DURATION = 50;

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

export const SeaBattleGame: React.FC<ActiveGameProps> = ({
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
  const [hudShips, setHudShips] = useState<NavalShip[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padHoldRef = useRef<Record<number, boolean>>({});
  const padSteerRef = useRef<Record<number, number>>({});
  const padOriginXRef = useRef<Record<number, { x: number; pointerId: number } | null>>({});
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
    const shipAnchors: Array<{ x: number; y: number; aimCenter: number }> =
      total === 2
        ? [
            { x: 148, y: 320, aimCenter: 0 },
            { x: 732, y: 320, aimCenter: Math.PI },
          ]
        : [
            { x: 156, y: 416, aimCenter: -0.35 },
            { x: 724, y: 416, aimCenter: -Math.PI + 0.35 },
            { x: 156, y: 186, aimCenter: 0.35 },
            { x: 724, y: 186, aimCenter: Math.PI - 0.35 },
          ];

    const ships: NavalShip[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const anchor = shipAnchors[idx];
      return {
        id: slot.id,
        name: isAi ? `Admiral AI` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: anchor.x,
        y: anchor.y,
        baseY: anchor.y,
        patrolDir: idx % 2 === 0 ? 1 : -1,
        turretAngle: anchor.aimCenter,
        aimCenter: anchor.aimCenter,
        aimSpan: total === 2 ? 0.65 : 0.75,
        power: 0,
        charging: false,
        cooldown: 0,
        hp: 3,
        maxHp: 3,
        score: 0,
        hits: 0,
        sinks: 0,
        streak: 0,
        bestStreak: 0,
        hitTilt: 0,
        respawnTimer: 0,
        salvoCharge: 0,
        aiTimer: 0.55 + idx * 0.2,
      };
    });

    const crates: SupplyCrate[] = [
      { id: 1, x: ARENA_W / 2, y: 215, vy: 38, active: true },
      { id: 2, x: ARENA_W / 2, y: 410, vy: -38, active: true },
    ];
    const shells: CannonShell[] = [];
    const particles: SeaParticle[] = [];
    const ripples: Array<{ x: number; y: number; r: number; color: string; life: number }> = [];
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
    const crateTimers = new Set<number>();
    let lastTime = performance.now();

    const syncHud = () => setHudShips(ships.map((s) => ({ ...s })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnSplash = (x: number, y: number, color: string, count = 20) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 110) particles.shift();
        const a = -Math.PI + Math.random() * Math.PI * 1.25;
        const sp = 75 + Math.random() * 235;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 75,
          color: i % 3 === 0 ? '#E0F2FE' : color,
          life: 0.45 + Math.random() * 0.35,
          size: 3.2 + Math.random() * 4.8,
        });
      }
      if (ripples.length >= 18) ripples.shift();
      ripples.push({ x, y, r: 12, color, life: 0.72 });
    };

    const spawnWave = (x: number, y: number, color: string, maxRadius = 78) => {
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({
        x,
        y,
        radius: 10,
        maxRadius,
        color,
        life: 0.44,
        maxLife: 0.44,
      });
    };

    const readControls = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      let steer = padSteerRef.current[id] ?? 0;
      let hold = Boolean(padHoldRef.current[id]);
      if (id === 1) {
        if (k.has('a') || k.has('w')) steer = -1;
        if (k.has('d') || k.has('s')) steer = 1;
        if (k.has(' ')) hold = true;
      } else if (id === 2) {
        if (k.has('arrowleft') || k.has('arrowup')) steer = -1;
        if (k.has('arrowright') || k.has('arrowdown')) steer = 1;
        if (k.has('enter')) hold = true;
      } else if (id === 3) {
        if (k.has('j') || k.has('i')) steer = -1;
        if (k.has('l') || k.has('k')) steer = 1;
        if (k.has('u')) hold = true;
      } else if (id === 4) {
        if (k.has('f') || k.has('t')) steer = -1;
        if (k.has('h') || k.has('g')) steer = 1;
        if (k.has('r')) hold = true;
      }
      return { steer, hold };
    };

    const isEnemy = (shooterId: 1 | 2 | 3 | 4, targetId: 1 | 2 | 3 | 4) => {
      if (selectedMode === '2v2') {
        return (shooterId === 1 || shooterId === 3) !== (targetId === 1 || targetId === 3);
      }
      return shooterId !== targetId;
    };

    const fireVolley = (ship: NavalShip, barrage: boolean, overrideTarget?: { x: number; y: number }) => {
      const dist = 220 + Math.max(0.15, ship.power) * 510;
      const angles =
        ship.salvoCharge > 0
          ? [ship.turretAngle - 0.14, ship.turretAngle, ship.turretAngle + 0.14]
          : [ship.turretAngle];
      if (ship.salvoCharge > 0) ship.salvoCharge -= 1;

      for (const ang of angles) {
        if (shells.length >= 26) shells.shift();
        const tx = overrideTarget
          ? Math.max(70, Math.min(ARENA_W - 70, overrideTarget.x))
          : Math.max(70, Math.min(ARENA_W - 70, ship.x + Math.cos(ang) * dist));
        const ty = overrideTarget
          ? Math.max(108, Math.min(ARENA_H - 55, overrideTarget.y))
          : Math.max(108, Math.min(ARENA_H - 55, ship.y + Math.sin(ang) * dist));
        shells.push({
          ownerId: ship.id,
          color: ship.color,
          startX: ship.x + Math.cos(ang) * 34,
          startY: ship.y + Math.sin(ang) * 16 - 10,
          targetX: tx,
          targetY: ty,
          progress: 0,
          trail: [],
        });
      }
      ship.charging = false;
      ship.power = 0;
      ship.cooldown = barrage ? 0.28 : 0.52;
      screenShake = Math.max(screenShake, 4);
      soundEngine.playNavalCannon();
    };

    const drawNavalCruiser = (ship: NavalShip) => {
      const bobY = Math.sin(elapsed * 3.2 + ship.id) * 4.5;
      const facing = ship.x < ARENA_W / 2 ? 1 : -1;

      ctx.save();
      ctx.translate(ship.x, ship.y + bobY);
      ctx.scale(1.68, 1.68);
      if (ship.respawnTimer > 0) {
        ctx.globalAlpha = 0.35;
        ctx.translate(0, (1 - ship.respawnTimer) * 16);
      }
      ctx.rotate(ship.hitTilt);

      // White wake foam around hull
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.58)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.ellipse(0, 11, 55, 14, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Armored Steel & Player-Painted Hull with bold #090514 outline
      const hullGrad = ctx.createLinearGradient(-46, -12, 46, 16);
      hullGrad.addColorStop(0, ship.color);
      hullGrad.addColorStop(0.5, '#334155');
      hullGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = hullGrad;
      ctx.beginPath();
      ctx.moveTo(-48 * facing, -4);
      ctx.lineTo(34 * facing, -9);
      ctx.lineTo(54 * facing, 2);
      ctx.lineTo(38 * facing, 16);
      ctx.lineTo(-42 * facing, 16);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Curved deck stripe
      ctx.strokeStyle = 'rgba(255,255,255,0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-36 * facing, 3);
      ctx.lineTo(42 * facing, 3);
      ctx.stroke();

      // Command Bridge (curved cabin, no roundRect)
      const bridgeGrad = ctx.createLinearGradient(0, -23, 0, -6);
      bridgeGrad.addColorStop(0, '#64748B');
      bridgeGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = bridgeGrad;
      traceCurvedBox(ctx, -15, -23, 30, 17, 5);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Radar mast
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, -23);
      ctx.lineTo(0, -35);
      ctx.moveTo(-9, -33);
      ctx.lineTo(9, -33);
      ctx.stroke();

      // Rotating Naval Gun Turret + Charging Crescent Arc
      ctx.save();
      ctx.translate(10 * facing, -9);
      if (ship.charging) {
        ctx.strokeStyle = 'rgba(9, 5, 20, 0.72)';
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, 17, ship.turretAngle - 0.7, ship.turretAngle + 0.7);
        ctx.stroke();

        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, 17, ship.turretAngle - 0.7, ship.turretAngle - 0.7 + 1.4 * ship.power);
        ctx.stroke();
      }
      ctx.rotate(ship.turretAngle);
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(27, 0);
      ctx.stroke();
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(26, 0);
      ctx.stroke();

      ctx.fillStyle = ship.color;
      ctx.beginPath();
      ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // Hull HP Armor Orbs above bridge
      for (let i = 0; i < ship.maxHp; i++) {
        ctx.fillStyle = i < ship.hp ? '#4ADE80' : 'rgba(15, 23, 42, 0.85)';
        ctx.beginPath();
        ctx.arc(-13 + i * 13, -44, 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...ships.map((s) => s.score));
      const winners = ships.filter((s) => s.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Rules the Seas!` : 'Naval Fleet Tie!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (s: NavalShip) => s.score === topScore;

      if (selectedMode === '2v2') {
        const teamA = ships
          .filter((s) => s.id === 1 || s.id === 3)
          .reduce((sum, s) => sum + s.score, 0);
        const teamB = ships
          .filter((s) => s.id === 2 || s.id === 4)
          .reduce((sum, s) => sum + s.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (s) => s.id === 1 || s.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (s) => s.id === 2 || s.id === 4;
        } else {
          headline = `2v2 Naval Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const totalHits = ships.reduce((s, sh) => s + sh.hits, 0);
      const totalSinks = ships.reduce((s, sh) => s + sh.sinks, 0);

      const matchResult: MatchResult = {
        headline,
        subline: '50-Second Naval Broadside Skirmish complete.',
        highlights: [`Direct Hits: ${totalHits}`, `Ships Sunk: ${totalSinks}`],
        winningHumanIds,
        entries: ships.map((s) => ({
          slotId: s.id,
          name: s.name,
          isAi: s.isAi,
          colorHex: s.color,
          scoreLabel: `${s.score} PTS · ${s.sinks} SUNK`,
          numericScore: s.score,
          isWinner: isTeamWinner(s),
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
            setCountdownText('FIRE!');
            soundEngine.playCountdownTick(true);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
          }
        } else if (!finished) {
          remaining = Math.max(0, remaining - dt);
          const barrage = remaining <= 10;
          if (barrage && !frenzyStarted) {
            frenzyStarted = true;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            screenShake = Math.max(screenShake, 7);
            callouts.push({
              x: ARENA_W / 2,
              y: ARENA_H / 2 - 40,
              text: 'BROADSIDE 2X!',
              color: '#FDE047',
              life: 1.2,
            });
          }

          for (const cr of crates) {
            if (!cr.active) continue;
            cr.y += cr.vy * dt;
            if (cr.y < 140 || cr.y > ARENA_H - 72) cr.vy *= -1;
          }

          for (const s of ships) {
            s.cooldown = Math.max(0, s.cooldown - dt);
            s.hitTilt *= Math.pow(0.08, dt);

            if (s.respawnTimer > 0) {
              s.respawnTimer = Math.max(0, s.respawnTimer - dt);
              if (s.respawnTimer <= 0) s.hp = s.maxHp;
              continue;
            }

            const patrolRange = total === 2 ? 132 : 66;
            s.y += s.patrolDir * 52 * dt;
            if (s.y > s.baseY + patrolRange) {
              s.y = s.baseY + patrolRange;
              s.patrolDir = -1;
            } else if (s.y < s.baseY - patrolRange) {
              s.y = s.baseY - patrolRange;
              s.patrolDir = 1;
            }

            if (s.isAi) {
              const enemies = ships.filter((o) => o.respawnTimer <= 0 && isEnemy(s.id, o.id));
              const target = enemies[0];
              if (target) {
                const leadY = target.y + target.patrolDir * 24;
                const aimA = Math.atan2(leadY - s.y, target.x - s.x);
                s.turretAngle += (aimA - s.turretAngle) * Math.min(1, dt * 4.5);
                s.aiTimer -= dt;
                if (s.aiTimer <= 0 && s.cooldown <= 0) {
                  const d = Math.hypot(target.x - s.x, leadY - s.y);
                  s.power = Math.max(0.15, Math.min(0.95, (d - 220) / 510 + (Math.random() - 0.5) * 0.14));
                  fireVolley(s, barrage);
                  s.aiTimer = barrage ? 0.52 + Math.random() * 0.3 : 0.8 + Math.random() * 0.45;
                }
              }
            } else {
              // Optional 1P direct canvas tap/drag aim & fire
              if (playerCount === 1 && s.id === 1 && canvasTargetRef.current) {
                const ct = canvasTargetRef.current;
                s.turretAngle = Math.atan2(ct.y - s.y, ct.x - s.x);
                if (ct.fire && s.cooldown <= 0) {
                  canvasTargetRef.current = null;
                  fireVolley(s, barrage, { x: ct.x, y: ct.y });
                  continue;
                }
                if (ct.fire) canvasTargetRef.current = null;
              }

              const ctrl = readControls(s.id);
              if (Math.abs(ctrl.steer) > 0.06) {
                s.turretAngle = Math.max(
                  s.aimCenter - s.aimSpan,
                  Math.min(s.aimCenter + s.aimSpan, s.turretAngle + ctrl.steer * dt * 1.28)
                );
              } else if (!s.charging && !canvasTargetRef.current) {
                s.turretAngle = s.aimCenter + Math.sin(elapsed * 1.32 + s.id * 1.1) * (s.aimSpan * 0.68);
              }

              if (ctrl.hold && s.cooldown <= 0) {
                s.charging = true;
                s.power = Math.min(1, s.power + dt * 1.22);
                if (s.power >= 0.99) fireVolley(s, barrage);
              } else if (s.charging) {
                fireVolley(s, barrage);
              }
            }
          }

          for (let i = shells.length - 1; i >= 0; i--) {
            const sh = shells[i];
            sh.progress = Math.min(1, sh.progress + dt * 1.68);
            const t = sh.progress;
            const gx = sh.startX + (sh.targetX - sh.startX) * t;
            const gy = sh.startY + (sh.targetY - sh.startY) * t;
            const h = Math.sin(t * Math.PI) * 140;
            sh.trail.push({ x: gx, y: gy, h });
            if (sh.trail.length > 12) sh.trail.shift();

            if (sh.progress >= 1) {
              const owner = ships.find((s) => s.id === sh.ownerId);
              let hitSomething = false;

              for (const target of ships) {
                if (target.respawnTimer > 0 || !isEnemy(sh.ownerId, target.id)) continue;
                if (Math.abs(sh.targetX - target.x) < 70 && Math.abs(sh.targetY - target.y) < 38) {
                  hitSomething = true;
                  target.hp -= 1;
                  target.hitTilt = target.x < ARENA_W / 2 ? -0.24 : 0.24;
                  screenShake = Math.max(screenShake, target.hp <= 0 ? 11 : 7);
                  if (owner) {
                    owner.hits += 1;
                    owner.streak = Math.min(4, owner.streak + 1);
                    owner.bestStreak = Math.max(owner.bestStreak, owner.streak);
                    const mult = barrage ? 2 : 1;
                    const pts = (25 + (owner.streak >= 2 ? (owner.streak - 1) * 8 : 0)) * mult;
                    owner.score += pts;
                    if (owner.streak >= 2) soundEngine.playStreakChime(owner.streak);
                    if (callouts.length >= 14) callouts.shift();
                    callouts.push({
                      x: target.x,
                      y: target.y - 46,
                      text:
                        target.hp <= 0
                          ? `+${pts + 20 * mult} SUNK!`
                          : owner.streak >= 2
                            ? `+${pts} (x${owner.streak})`
                            : `+${pts} HIT!`,
                      color: '#FDE047',
                      life: 1.0,
                    });
                    if (target.hp <= 0) {
                      owner.sinks += 1;
                      owner.score += 20 * mult;
                      target.respawnTimer = 1.4;
                    }
                  }
                  spawnSplash(target.x, target.y, '#FB923C', 30);
                  spawnWave(target.x, target.y, '#FB923C', target.hp <= 0 ? 95 : 70);
                  soundEngine.playShipExplosion();
                  syncHud();
                  break;
                }
              }

              if (!hitSomething) {
                for (const cr of crates) {
                  if (!cr.active) continue;
                  if (Math.hypot(sh.targetX - cr.x, sh.targetY - cr.y) < 42) {
                    hitSomething = true;
                    cr.active = false;
                    if (owner) {
                      owner.salvoCharge = 2;
                      owner.score += 15;
                      if (callouts.length >= 14) callouts.shift();
                      callouts.push({
                        x: cr.x,
                        y: cr.y - 26,
                        text: 'TRIPLE SALVO +15!',
                        color: '#38BDF8',
                        life: 1.05,
                      });
                    }
                    spawnSplash(cr.x, cr.y, '#FACC15', 24);
                    spawnWave(cr.x, cr.y, '#FACC15', 75);
                    soundEngine.playPowerUp();
                    const cTimer = window.setTimeout(() => {
                      crateTimers.delete(cTimer);
                      cr.x = ARENA_W / 2 + (Math.random() - 0.5) * 90;
                      cr.active = true;
                    }, 4200);
                    crateTimers.add(cTimer);
                    syncHud();
                    break;
                  }
                }
              }

              if (!hitSomething) {
                if (owner) owner.streak = 0;
                spawnSplash(sh.targetX, sh.targetY, '#BAE6FD', 15);
                soundEngine.playWaterGeyser();
              }

              shells.splice(i, 1);
            }
          }

          hudSyncTimer += dt;
          if (hudSyncTimer >= 0.2) {
            hudSyncTimer = 0;
            setTimeLeft(Math.ceil(remaining));
            syncHud();
          }

          if (remaining <= 0) {
            setTimeLeft(0);
            finishMatch();
          }
        }

        for (let i = ripples.length - 1; i >= 0; i--) {
          const rp = ripples[i];
          rp.r += 58 * dt;
          rp.life -= dt;
          if (rp.life <= 0) ripples.splice(i, 1);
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
          pt.vy += 320 * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }
        for (let i = callouts.length - 1; i >= 0; i--) {
          const c = callouts[i];
          c.y -= 30 * dt;
          c.life -= dt;
          if (c.life <= 0) callouts.splice(i, 1);
        }
        screenShake = Math.max(0, screenShake - dt * 28);
      }

      // Render Full-Bleed Ocean Scene + Safe Stage
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const barrage = remaining <= 10 && countdownTimer <= 0;
      const horizonY = cssH * 0.2;

      // Full-bleed twilight naval sky
      const sky = ctx.createLinearGradient(0, 0, 0, horizonY + 12);
      sky.addColorStop(0, '#020B18');
      sky.addColorStop(1, barrage ? '#2E1065' : '#0A2C4A');
      ctx.fillStyle = sky;
      tracePolygonPath(ctx, 0, 0, cssW, horizonY + 12);
      ctx.fill();

      // Glowing moon & horizon aura
      const moon = ctx.createRadialGradient(cssW * 0.5, horizonY * 0.45, 8, cssW * 0.5, horizonY * 0.45, 92);
      moon.addColorStop(0, '#FEF9C3');
      moon.addColorStop(0.35, 'rgba(254, 240, 138, 0.35)');
      moon.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = moon;
      ctx.beginPath();
      ctx.arc(cssW * 0.5, horizonY * 0.45, 92, 0, Math.PI * 2);
      ctx.fill();

      // Full-bleed ocean waters
      const sea = ctx.createLinearGradient(0, horizonY, 0, cssH);
      sea.addColorStop(0, '#075985');
      sea.addColorStop(0.5, '#0369A1');
      sea.addColorStop(1, '#082F49');
      ctx.fillStyle = sea;
      tracePolygonPath(ctx, 0, horizonY, cssW, cssH);
      ctx.fill();

      // Animated wave crests edge-to-edge
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.2)';
      ctx.lineWidth = 2.2;
      for (let y = horizonY + 26; y < cssH; y += 64) {
        ctx.beginPath();
        for (let x = 0; x <= cssW + 26; x += 26) {
          const wy = y + Math.sin(x * 0.02 + elapsed * 2.4 + y * 0.02) * 5;
          if (x === 0) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }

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

      // Subtle radar grid arcs centered in safe stage
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.16)';
      ctx.lineWidth = 1.6;
      for (const r of [140, 260, 380]) {
        ctx.beginPath();
        ctx.ellipse(ARENA_W / 2, 315, r * 1.1, r * 0.56, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (const rp of ripples) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, rp.life * 1.4);
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife) * 0.85;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(sw.x, sw.y, sw.radius, sw.radius * 0.58, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw Supply Buoys (curved capsule / diamond-beacon with bold outline, zero roundRect)
      for (const cr of crates) {
        if (!cr.active) continue;
        const bob = Math.sin(elapsed * 4 + cr.id) * 5;
        ctx.save();
        ctx.translate(cr.x, cr.y + bob);

        const buoyGrad = ctx.createRadialGradient(-5, -5, 2, 0, 0, 28);
        buoyGrad.addColorStop(0, '#FEF08A');
        buoyGrad.addColorStop(0.6, '#F59E0B');
        buoyGrad.addColorStop(1, '#B45309');
        ctx.fillStyle = buoyGrad;
        traceCurvedBox(ctx, -24, -20, 48, 40, 14);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3.2;
        ctx.stroke();

        ctx.fillStyle = '#090514';
        ctx.font = '900 17px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('3X', 0, 1);
        ctx.restore();
      }

      // Aim trajectory arcs
      for (const s of ships) {
        if (s.respawnTimer > 0 || s.isAi) continue;
        const previewDist = 220 + s.power * 510;
        const tx = Math.max(70, Math.min(ARENA_W - 70, s.x + Math.cos(s.turretAngle) * previewDist));
        const ty = Math.max(108, Math.min(ARENA_H - 55, s.y + Math.sin(s.turretAngle) * previewDist));

        ctx.save();
        ctx.strokeStyle = s.charging ? '#FDE047' : s.color;
        ctx.globalAlpha = s.charging ? 0.92 : 0.4;
        ctx.lineWidth = s.charging ? 3.8 : 2.5;
        ctx.setLineDash([8, 7]);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - 10);
        ctx.quadraticCurveTo((s.x + tx) * 0.5, (s.y + ty) * 0.5 - 92, tx, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.ellipse(tx, ty, 26, 13, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const s of ships) drawNavalCruiser(s);

      for (const sh of shells) {
        for (let i = 0; i < sh.trail.length; i++) {
          const tp = sh.trail[i];
          ctx.save();
          ctx.globalAlpha = ((i + 1) / sh.trail.length) * 0.45;
          ctx.fillStyle = sh.color;
          ctx.beginPath();
          ctx.arc(tp.x, tp.y - tp.h, 9.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const cur = sh.trail[sh.trail.length - 1];
        if (cur) {
          ctx.fillStyle = 'rgba(0,0,0,0.38)';
          ctx.beginPath();
          ctx.ellipse(cur.x, cur.y + 4, 14, 7, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.arc(cur.x, cur.y - cur.h, 13.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.8;
          ctx.stroke();
        }
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 1.5);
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
      crateTimers.forEach((t) => window.clearTimeout(t));
      crateTimers.clear();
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
    padOriginXRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padSteerRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginXRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    padSteerRef.current[slotId] = Math.abs(dx) > 12 ? Math.max(-1, Math.min(1, dx / 58)) : 0;
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padHoldRef.current[slotId] = false;
    padSteerRef.current[slotId] = 0;
    padOriginXRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudShips.find((h) => h.id === slotId);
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
        aria-label={`${slot.label} aim and fire naval cannon`}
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
          <Anchor className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {hud.score} pts · {pressed ? 'Release!' : 'Fire!'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Sea Battle"
        subtitle="Drag pad / keys to aim turret · Hold & release to shell rival cruisers & 3X buoys!"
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
                  ? 'border-amber-400 bg-sky-950 text-amber-300 animate-pulse'
                  : 'border-sky-500/45 bg-[#141824] text-sky-200'
              }`}
            >
              {isFeverHud ? (
                <Zap className="h-3 w-3 text-amber-300" />
              ) : (
                <Timer className="h-3 w-3 text-sky-400" />
              )}
              {isFeverHud ? `STORM 2X · ${timeLeft}s` : `${timeLeft}s`}
            </span>
            {hudShips.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                style={{ borderColor: s.color }}
              >
                <span
                  className={`player-badge-round p${s.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: s.id === 4 ? '#422006' : s.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {s.isAi ? 'AI' : `P${s.id}`}
                </span>
                <span>{s.score}</span>
                {s.streak >= 2 && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                    <Flame className="h-3 w-3 text-amber-300" />x{s.streak}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(14,165,233,0.85)]">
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
          gameTitle="Sea Battle"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Sea Battle"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
