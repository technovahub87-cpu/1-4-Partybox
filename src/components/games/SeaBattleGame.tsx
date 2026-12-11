import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Anchor, Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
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
  hitTilt: number;
  respawnTimer: number;
  salvoCharge: number; // > 0 fires triple spread!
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

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 50;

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
            { x: 170, y: 340, aimCenter: 0 },
            { x: 870, y: 340, aimCenter: Math.PI },
          ]
        : [
            { x: 185, y: 445, aimCenter: -0.35 },
            { x: 855, y: 445, aimCenter: -Math.PI + 0.35 },
            { x: 185, y: 205, aimCenter: 0.35 },
            { x: 855, y: 205, aimCenter: Math.PI - 0.35 },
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
        aimSpan: total === 2 ? 0.62 : 0.72,
        power: 0,
        charging: false,
        cooldown: 0,
        hp: 3,
        maxHp: 3,
        score: 0,
        hits: 0,
        sinks: 0,
        streak: 0,
        hitTilt: 0,
        respawnTimer: 0,
        salvoCharge: 0,
        aiTimer: 0.55 + idx * 0.2,
      };
    });

    const crates: SupplyCrate[] = [
      { id: 1, x: ARENA_W / 2, y: 240, vy: 36, active: true },
      { id: 2, x: ARENA_W / 2, y: 430, vy: -36, active: true },
    ];
    const shells: CannonShell[] = [];
    const particles: SeaParticle[] = [];
    const ripples: Array<{ x: number; y: number; r: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 2.1;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    const crateTimers = new Set<number>();
    let lastTime = performance.now();

    const syncHud = () => setHudShips(ships.map((s) => ({ ...s })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnSplash = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 90) particles.shift();
        const a = -Math.PI + Math.random() * Math.PI * 1.2;
        const sp = 70 + Math.random() * 220;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 70,
          color: i % 3 === 0 ? '#E0F2FE' : color,
          life: 0.45 + Math.random() * 0.35,
          size: 3 + Math.random() * 4.5,
        });
      }
      if (ripples.length >= 16) ripples.shift();
      ripples.push({ x, y, r: 10, color, life: 0.7 });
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

    const fireVolley = (ship: NavalShip, barrage: boolean) => {
      const dist = 260 + Math.max(0.15, ship.power) * 560;
      const angles =
        ship.salvoCharge > 0
          ? [ship.turretAngle - 0.14, ship.turretAngle, ship.turretAngle + 0.14]
          : [ship.turretAngle];
      if (ship.salvoCharge > 0) ship.salvoCharge -= 1;

      for (const ang of angles) {
        if (shells.length >= 24) shells.shift();
        const tx = Math.max(85, Math.min(ARENA_W - 85, ship.x + Math.cos(ang) * dist));
        const ty = Math.max(120, Math.min(ARENA_H - 75, ship.y + Math.sin(ang) * dist));
        shells.push({
          ownerId: ship.id,
          color: ship.color,
          startX: ship.x + Math.cos(ang) * 28,
          startY: ship.y + Math.sin(ang) * 14 - 8,
          targetX: tx,
          targetY: ty,
          progress: 0,
          trail: [],
        });
      }
      ship.charging = false;
      ship.power = 0;
      ship.cooldown = barrage ? 0.28 : 0.55;
      soundEngine.playNavalCannon();
    };

    const drawOceanScene = (barrage: boolean, stage: ReturnType<typeof beginFullStage>) => {
      // Twilight Naval Sky + Moonlight Horizon
      const sky = ctx.createLinearGradient(0, stage.visibleTop, 0, 120);
      sky.addColorStop(0, '#020B18');
      sky.addColorStop(1, barrage ? '#1E1B4B' : '#0A2C4A');
      ctx.fillStyle = sky;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, 118 - stage.visibleTop);

      // Moon & ocean shimmer
      const moon = ctx.createRadialGradient(ARENA_W / 2, 54, 8, ARENA_W / 2, 54, 72);
      moon.addColorStop(0, '#FEF9C3');
      moon.addColorStop(0.35, 'rgba(254, 240, 138, 0.35)');
      moon.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = moon;
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, 54, 72, 0, Math.PI * 2);
      ctx.fill();

      // Deep rolling ocean waters
      const sea = ctx.createLinearGradient(0, 110, 0, stage.visibleBottom);
      sea.addColorStop(0, '#075985');
      sea.addColorStop(0.5, '#0369A1');
      sea.addColorStop(1, '#082F49');
      ctx.fillStyle = sea;
      ctx.fillRect(stage.visibleLeft, 110, stage.visibleW, stage.visibleBottom - 110);

      // Subtle Radar Range Grid Arcs
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.14)';
      ctx.lineWidth = 1.5;
      for (const r of [140, 260, 380]) {
        ctx.beginPath();
        ctx.ellipse(ARENA_W / 2, 345, r * 1.15, r * 0.58, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Animated Wave Crests
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.22)';
      ctx.lineWidth = 2.2;
      for (let row = 0; row < 9; row++) {
        const y = 148 + row * 68;
        if (y > stage.visibleBottom) break;
        ctx.beginPath();
        for (let x = stage.visibleLeft; x <= stage.visibleRight + 26; x += 26) {
          const wy = y + Math.sin(x * 0.024 + elapsed * 2.4 + row) * 5;
          if (x === stage.visibleLeft) ctx.moveTo(x, wy);
          else ctx.lineTo(x, wy);
        }
        ctx.stroke();
      }
    };

    const drawNavalCruiser = (ship: NavalShip) => {
      const bobY = Math.sin(elapsed * 3.2 + ship.id) * 4;
      const facing = ship.x < ARENA_W / 2 ? 1 : -1;

      ctx.save();
      ctx.translate(ship.x, ship.y + bobY);
      ctx.scale(1.22, 1.22);
      if (ship.respawnTimer > 0) {
        ctx.globalAlpha = 0.35;
        ctx.translate(0, (1 - ship.respawnTimer) * 14);
      }
      ctx.rotate(ship.hitTilt);

      // White wake foam around hull
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.52)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 10, 52, 13, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Armored Steel & Player-Painted Hull
      const hullGrad = ctx.createLinearGradient(-46, -12, 46, 16);
      hullGrad.addColorStop(0, ship.color);
      hullGrad.addColorStop(0.5, '#334155');
      hullGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = hullGrad;
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-48 * facing, -4);
      ctx.lineTo(34 * facing, -8);
      ctx.lineTo(52 * facing, 2);
      ctx.lineTo(36 * facing, 15);
      ctx.lineTo(-40 * facing, 15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Command Bridge & Rotating Radar Mast
      ctx.fillStyle = '#475569';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-14, -22, 28, 16, 4);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.lineTo(0, -34);
      ctx.moveTo(-8, -32);
      ctx.lineTo(8, -32);
      ctx.stroke();

      // Rotating Naval Gun Turret
      ctx.save();
      ctx.translate(10 * facing, -8);
      ctx.rotate(ship.turretAngle);
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(26, 0);
      ctx.stroke();
      ctx.fillStyle = ship.color;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Hull HP Armor Pips above bridge
      for (let i = 0; i < ship.maxHp; i++) {
        ctx.fillStyle = i < ship.hp ? '#4ADE80' : 'rgba(15, 23, 42, 0.8)';
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-18 + i * 13, -46, 10, 5, 2);
        ctx.fill();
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

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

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

        // Drift supply crates
        for (const cr of crates) {
          if (!cr.active) continue;
          cr.y += cr.vy * dt;
          if (cr.y < 160 || cr.y > ARENA_H - 95) cr.vy *= -1;
        }

        // Update cruisers
        for (const s of ships) {
          s.cooldown = Math.max(0, s.cooldown - dt);
          s.hitTilt *= Math.pow(0.08, dt);

          if (s.respawnTimer > 0) {
            s.respawnTimer = Math.max(0, s.respawnTimer - dt);
            if (s.respawnTimer <= 0) {
              s.hp = s.maxHp;
            }
            continue;
          }

          // Smooth naval patrol bobbing
          const patrolRange = total === 2 ? 140 : 72;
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
                s.power = Math.max(0.15, Math.min(0.95, (d - 260) / 560 + (Math.random() - 0.5) * 0.14));
                fireVolley(s, barrage);
                s.aiTimer = barrage ? 0.52 + Math.random() * 0.3 : 0.8 + Math.random() * 0.45;
              }
            }
          } else {
            const ctrl = readControls(s.id);
            if (Math.abs(ctrl.steer) > 0.08) {
              s.turretAngle = Math.max(
                s.aimCenter - s.aimSpan,
                Math.min(s.aimCenter + s.aimSpan, s.turretAngle + ctrl.steer * dt * 1.45)
              );
            } else if (!s.charging) {
              s.turretAngle = s.aimCenter + Math.sin(elapsed * 1.7 + s.id * 1.1) * (s.aimSpan * 0.72);
            }

            if (ctrl.hold && s.cooldown <= 0) {
              s.charging = true;
              s.power = Math.min(1, s.power + dt * 1.18);
              if (s.power >= 0.99) fireVolley(s, barrage);
            } else if (s.charging) {
              fireVolley(s, barrage);
            }
          }
        }

        // Update cannon shells
        for (let i = shells.length - 1; i >= 0; i--) {
          const sh = shells[i];
          sh.progress = Math.min(1, sh.progress + dt * 1.65);
          const t = sh.progress;
          const gx = sh.startX + (sh.targetX - sh.startX) * t;
          const gy = sh.startY + (sh.targetY - sh.startY) * t;
          const h = Math.sin(t * Math.PI) * 140;
          sh.trail.push({ x: gx, y: gy, h });
          if (sh.trail.length > 12) sh.trail.shift();

          if (sh.progress >= 1) {
            const owner = ships.find((s) => s.id === sh.ownerId);
            let hitSomething = false;

            // Check enemy ship hit
            for (const target of ships) {
              if (target.respawnTimer > 0 || !isEnemy(sh.ownerId, target.id)) continue;
              if (Math.abs(sh.targetX - target.x) < 54 && Math.abs(sh.targetY - target.y) < 30) {
                hitSomething = true;
                target.hp -= 1;
                target.hitTilt = target.x < ARENA_W / 2 ? -0.22 : 0.22;
                if (owner) {
                  owner.hits += 1;
                  owner.streak += 1;
                  const mult = barrage ? 2 : 1;
                  const pts = (25 + Math.min(15, (owner.streak - 1) * 5)) * mult;
                  owner.score += pts;
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: target.x,
                    y: target.y - 44,
                    text: target.hp <= 0 ? `+${pts + 20 * mult} SUNK!` : `+${pts} DIRECT HIT!`,
                    color: '#FDE047',
                    life: 0.95,
                  });
                  if (target.hp <= 0) {
                    owner.sinks += 1;
                    owner.score += 20 * mult;
                    target.respawnTimer = 1.4;
                  }
                }
                spawnSplash(target.x, target.y, '#FB923C', 28);
                soundEngine.playShipExplosion();
                syncHud();
                break;
              }
            }

            // Check supply crate pickup hit
            if (!hitSomething) {
              for (const cr of crates) {
                if (!cr.active) continue;
                if (Math.hypot(sh.targetX - cr.x, sh.targetY - cr.y) < 34) {
                  hitSomething = true;
                  cr.active = false;
                  if (owner) {
                    owner.salvoCharge = 2;
                    owner.score += 15;
                    if (callouts.length >= 14) callouts.shift();
                    callouts.push({
                      x: cr.x,
                      y: cr.y - 24,
                      text: 'TRIPLE SALVO +15!',
                      color: '#38BDF8',
                      life: 1.0,
                    });
                  }
                  spawnSplash(cr.x, cr.y, '#FACC15', 22);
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
              spawnSplash(sh.targetX, sh.targetY, '#BAE6FD', 14);
              soundEngine.playWaterGeyser();
            }

            shells.splice(i, 1);
          }
        }

        hudSyncTimer += dt;
        if (hudSyncTimer >= 0.25) {
          hudSyncTimer = 0;
          setTimeLeft(Math.ceil(remaining));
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

      const barrage = remaining <= 10 && countdownTimer <= 0;
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#082F49');
      drawOceanScene(barrage, stage);

      for (const rp of ripples) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, rp.life * 1.4);
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.45, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw Supply Buoys
      for (const cr of crates) {
        if (!cr.active) continue;
        const bob = Math.sin(elapsed * 4 + cr.id) * 4;
        ctx.save();
        ctx.translate(cr.x, cr.y + bob);
        ctx.fillStyle = '#F59E0B';
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect(-16, -14, 32, 26, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.font = '900 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('3X', 0, 0);
        ctx.restore();
      }

      // Aim trajectory arcs
      for (const s of ships) {
        if (s.respawnTimer > 0 || s.isAi) continue;
        const previewDist = 260 + s.power * 560;
        const tx = Math.max(85, Math.min(ARENA_W - 85, s.x + Math.cos(s.turretAngle) * previewDist));
        const ty = Math.max(120, Math.min(ARENA_H - 75, s.y + Math.sin(s.turretAngle) * previewDist));

        ctx.save();
        ctx.strokeStyle = s.charging ? '#FDE047' : s.color;
        ctx.globalAlpha = s.charging ? 0.85 : 0.34;
        ctx.lineWidth = s.charging ? 3 : 2;
        ctx.setLineDash([7, 7]);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - 10);
        ctx.quadraticCurveTo((s.x + tx) * 0.5, (s.y + ty) * 0.5 - 92, tx, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.ellipse(tx, ty, 20, 10, 0, 0, Math.PI * 2);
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
          ctx.arc(tp.x, tp.y - tp.h, 6.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const cur = sh.trail[sh.trail.length - 1];
        if (cur) {
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath();
          ctx.ellipse(cur.x, cur.y + 4, 10, 5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FACC15';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cur.x, cur.y - cur.h, 10, 0, Math.PI * 2);
          ctx.fill();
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
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 19px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#041224';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      if (barrage && !finished) {
        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE047';
        ctx.fillText('⚓ BROADSIDE STORM · 2X HIT POINTS! ⚓', ARENA_W / 2, 42);
        ctx.restore();
      }

      endFullStage(ctx);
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
    padSteerRef.current[slotId] = Math.abs(dx) > 8 ? Math.max(-1, Math.min(1, dx / 40)) : 0;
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
                timeLeft <= 10
                  ? 'border-amber-400 bg-sky-950 text-amber-300 animate-pulse'
                  : 'border-sky-500/45 bg-[#141824] text-sky-200'
              }`}
            >
              <Timer className="h-3 w-3 text-sky-400" />
              {timeLeft}s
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
                {s.streak >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
              </div>
            ))}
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
