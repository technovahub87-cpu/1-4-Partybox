import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Disc, Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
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
  power: number;
  charging: boolean;
  cooldown: number;
  score: number;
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

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;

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
    const players: ThrowPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const spreadX =
        total === 2
          ? idx === 0
            ? 320
            : 720
          : total === 3
            ? 220 + idx * 300
            : 170 + idx * 233;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        metallicGradient: slot.metallicGradient,
        metallicRim: slot.metallicRim,
        baseX: spreadX,
        baseY: 530,
        aimAngle: -Math.PI / 2,
        power: 0,
        charging: false,
        cooldown: 0,
        score: 0,
        aiThinkTimer: 0.4 + idx * 0.2,
      };
    });

    const laneYs = [175, 270, 365];
    const laneSpeeds = [215, -170, 130];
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
        x: customX ?? (laneSpeeds[lane] > 0 ? 110 : ARENA_W - 110),
        y: laneYs[lane],
        vx: laneSpeeds[lane] * (kind === 'golden' ? 1.18 : 1),
        radius: lane === 0 ? 30 : lane === 1 ? 34 : 38,
        hitFlash: 0,
        tilt: 0,
      };
    };

    const targets: RangeTarget[] = [
      makeTarget(0, 260),
      makeTarget(0, 700),
      makeTarget(1, 420),
      makeTarget(1, 820),
      makeTarget(2, 300),
      makeTarget(2, 650),
    ];

    const discs: FlyingDisc[] = [];
    const particles: ShardParticle[] = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 2.1;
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
      if (particles.length > 90) particles.splice(0, particles.length - 90);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 70 + Math.random() * 250;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 30,
          color,
          life: 0.45 + Math.random() * 0.35,
          size: 3 + Math.random() * 4.5,
        });
      }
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

    const hurlDisc = (p: ThrowPlayer) => {
      const dist = 160 + Math.max(0.25, p.power) * 265;
      const targetX = p.baseX + Math.cos(p.aimAngle) * dist;
      const targetY = Math.max(150, p.baseY + Math.sin(p.aimAngle) * dist);
      if (discs.length >= 16) discs.shift();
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
      p.power = 0;
      p.cooldown = 0.34;
      soundEngine.playDiscThrow();
    };

    const drawRangeBackground = (stage: ReturnType<typeof beginFullStage>) => {
      // Sunset Canyon Sky across full visible top
      const sky = ctx.createLinearGradient(0, stage.visibleTop, 0, 260);
      sky.addColorStop(0, '#1E0B14');
      sky.addColorStop(0.55, '#591C1B');
      sky.addColorStop(1, '#B45309');
      ctx.fillStyle = sky;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, 260 - stage.visibleTop);

      // Setting Sun
      const sun = ctx.createRadialGradient(ARENA_W / 2, 135, 10, ARENA_W / 2, 135, 105);
      sun.addColorStop(0, '#FEF08A');
      sun.addColorStop(0.5, '#F97316');
      sun.addColorStop(1, 'rgba(249,115,22,0)');
      ctx.fillStyle = sun;
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, 135, 105, 0, Math.PI * 2);
      ctx.fill();

      // Timber Target Range Deck across full visible bottom
      const deck = ctx.createLinearGradient(0, 250, 0, stage.visibleBottom);
      deck.addColorStop(0, '#451A03');
      deck.addColorStop(0.5, '#2C1206');
      deck.addColorStop(1, '#140804');
      ctx.fillStyle = deck;
      ctx.fillRect(stage.visibleLeft, 250, stage.visibleW, stage.visibleBottom - 250);

      // Brass Mechanical Target Rails
      for (const y of laneYs) {
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.roundRect(stage.visibleLeft + 20, y + 36, stage.visibleW - 40, 8, 4);
        ctx.fill();
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.roundRect(stage.visibleLeft + 22, y + 38, stage.visibleW - 44, 2.5, 1.25);
        ctx.fill();
      }
    };

    const drawTarget = (t: RangeTarget) => {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.tilt);
      ctx.scale(1.24, 1.24);

      // Stand Bracket
      ctx.fillStyle = '#64748B';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-7, t.radius * 0.7, 14, 22, 3);
      ctx.fill();
      ctx.stroke();

      if (t.kind === 'hazard') {
        // Spiky Crimson Hazard Plate
        const g = ctx.createRadialGradient(-8, -8, 3, 0, 0, t.radius);
        g.addColorStop(0, '#FCA5A5');
        g.addColorStop(0.5, '#DC2626');
        g.addColorStop(1, '#450A0A');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-11, -11);
        ctx.lineTo(11, 11);
        ctx.moveTo(11, -11);
        ctx.lineTo(-11, 11);
        ctx.stroke();
      } else if (t.kind === 'golden') {
        // Sculpted Gold Target Ring (+7)
        const g = ctx.createRadialGradient(-8, -8, 2, 0, 0, t.radius);
        g.addColorStop(0, '#FEF9C3');
        g.addColorStop(0.55, '#FACC15');
        g.addColorStop(1, '#92400E');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#B91C1C';
        ctx.beginPath();
        ctx.arc(0, 0, t.radius * 0.48, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FEF08A';
        ctx.font = '900 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+7', 0, 0);
      } else {
        // Multi-Ring Armored Target (+3 / +5)
        const outerColor = t.kind === 'armored' ? '#38BDF8' : '#FB923C';
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = outerColor;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(0, 0, t.radius * 0.68, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = outerColor;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius * 0.36, 0, Math.PI * 2);
        ctx.fill();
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
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner spinning grip vanes
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, 0, Math.PI * 0.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.55, Math.PI, Math.PI * 1.75);
      ctx.stroke();

      ctx.restore();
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
          setCountdownText('THROW!');
          soundEngine.playCountdownTick(true);
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);

        // Move range targets
        for (const t of targets) {
          t.x += t.vx * dt;
          t.tilt = Math.sin(elapsed * 4 + t.id) * 0.08;
          if (t.x < 95) {
            t.x = 95;
            t.vx = Math.abs(t.vx);
          } else if (t.x > ARENA_W - 95) {
            t.x = ARENA_W - 95;
            t.vx = -Math.abs(t.vx);
          }
        }

        // Player aiming & throwing
        for (const p of players) {
          p.cooldown = Math.max(0, p.cooldown - dt);
          if (p.isAi) {
            p.aimAngle = -Math.PI / 2 + Math.sin(elapsed * 1.6 + p.id) * 0.52;
            p.aiThinkTimer -= dt;
            if (p.aiThinkTimer <= 0 && p.cooldown <= 0) {
              p.power = 0.45 + Math.random() * 0.48;
              hurlDisc(p);
              p.aiThinkTimer = 0.55 + Math.random() * 0.45;
            }
          } else {
            const ctrl = readControls(p.id);
            if (Math.abs(ctrl.steer) > 0.1) {
              p.aimAngle = Math.max(
                -Math.PI + 0.35,
                Math.min(-0.35, p.aimAngle + ctrl.steer * dt * 1.9)
              );
            } else {
              p.aimAngle = -Math.PI / 2 + Math.sin(elapsed * 1.85 + p.id * 1.4) * 0.52;
            }

            if (ctrl.hold && p.cooldown <= 0) {
              p.charging = true;
              p.power = Math.min(1, p.power + dt * 1.6);
              if (p.power >= 0.99) {
                hurlDisc(p);
              }
            } else if (p.charging) {
              hurlDisc(p);
            }
          }
        }

        // Update flying discs
        for (let i = discs.length - 1; i >= 0; i--) {
          const d = discs[i];
          d.progress = Math.min(1, d.progress + dt * 2.45);
          d.spin += dt * 24;
          const t = d.progress;
          const arcLift = Math.sin(t * Math.PI) * 52;
          const cx = d.startX + (d.targetX - d.startX) * t;
          const cy = d.startY + (d.targetY - d.startY) * t - arcLift;
          d.trail.push({ x: cx, y: cy });
          if (d.trail.length > 10) d.trail.shift();

          if (d.progress >= 1) {
            // Check target hits at landing point
            let hitTarget: RangeTarget | null = null;
            let bestDist = 999;
            for (const tg of targets) {
              const dist = Math.hypot(d.targetX - tg.x, d.targetY - tg.y);
              if (dist <= tg.radius + 20 && dist < bestDist) {
                bestDist = dist;
                hitTarget = tg;
              }
            }

            const owner = players.find((p) => p.id === d.ownerId);
            if (hitTarget && owner) {
              if (hitTarget.kind === 'hazard') {
                owner.score = Math.max(0, owner.score - 2);
                spawnBurst(hitTarget.x, hitTarget.y, '#EF4444', 22);
                callouts.push({
                  x: hitTarget.x,
                  y: hitTarget.y - 16,
                  text: '-2 DECOY!',
                  color: '#FB7185',
                  life: 0.9,
                });
                soundEngine.playBuzzWrong();
              } else {
                const isBullseye = bestDist < hitTarget.radius * 0.45;
                const basePts =
                  hitTarget.kind === 'golden'
                    ? 7
                    : hitTarget.kind === 'armored'
                      ? 4
                      : 2;
                const pts = basePts + (isBullseye ? 2 : 0);
                owner.score += pts;
                spawnBurst(hitTarget.x, hitTarget.y, d.color, 24);
                if (callouts.length >= 14) callouts.shift();
                callouts.push({
                  x: hitTarget.x,
                  y: hitTarget.y - 16,
                  text: isBullseye ? `+${pts} BULLSEYE!` : `+${pts}`,
                  color: hitTarget.kind === 'golden' ? '#FDE047' : d.color,
                  life: 0.95,
                });
                soundEngine.playTargetSmash(isBullseye);
              }
              const idx = targets.indexOf(hitTarget);
              targets[idx] = makeTarget(hitTarget.lane);
              syncHud();
            } else {
              spawnBurst(d.targetX, d.targetY, '#94A3B8', 8);
            }
            discs.splice(i, 1);
          }
        }

        hudSyncTimer += dt;
        if (hudSyncTimer >= 0.25) {
          hudSyncTimer = 0;
          setTimeLeft(Math.ceil(remaining));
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

          const matchResult: MatchResult = {
            headline,
            subline: '45-Second Aero-Disc Target Showdown complete.',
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

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#1E0B14',
        mid: '#451A03',
        bottom: '#140804',
        glow: 'rgba(249, 115, 22, 0.14)',
      });
      drawRangeBackground(stage);

      for (const t of targets) {
        drawTarget(t);
      }

      // Draw Player Launchers & Aim Beams
      for (const p of players) {
        const len = 160 + p.power * 265;
        const tx = p.baseX + Math.cos(p.aimAngle) * len;
        const ty = Math.max(150, p.baseY + Math.sin(p.aimAngle) * len);

        if (!p.isAi) {
          ctx.save();
          ctx.strokeStyle = p.charging ? '#FACC15' : p.color;
          ctx.globalAlpha = p.charging ? 0.72 : 0.34;
          ctx.lineWidth = p.charging ? 3.5 : 2.5;
          ctx.setLineDash([7, 7]);
          ctx.beginPath();
          ctx.moveTo(p.baseX, p.baseY);
          ctx.lineTo(tx, ty);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = p.charging ? '#FACC15' : p.color;
          ctx.beginPath();
          ctx.arc(tx, ty, 17, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Metallic Pedestal Launcher
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(p.baseX - 30, p.baseY - 15, 60, 34, 14);
        ctx.fill();
        ctx.stroke();

        drawDisc(p.baseX, p.baseY - 4, 19, elapsed * 3, p.color);
      }

      // Flying Discs & Ribbons
      for (const d of discs) {
        for (let i = 0; i < d.trail.length; i++) {
          ctx.save();
          ctx.globalAlpha = ((i + 1) / d.trail.length) * 0.42;
          ctx.fillStyle = d.color;
          ctx.beginPath();
          ctx.arc(d.trail[i].x, d.trail[i].y, 8.5 * (1 - d.progress * 0.3), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const curX = d.startX + (d.targetX - d.startX) * d.progress;
        const curY =
          d.startY + (d.targetY - d.startY) * d.progress - Math.sin(d.progress * Math.PI) * 52;
        const rad = 22 - d.progress * 6;
        drawDisc(curX, curY, rad, d.spin, d.color);
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 1.6);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 20px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#140804';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      endFullStage(ctx);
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
    padSteerRef.current[slotId] = Math.abs(dx) > 8 ? Math.max(-1, Math.min(1, dx / 24)) : 0;
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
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
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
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
            <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-orange-200 shadow-xs">
              <Timer className="h-3 w-3 text-orange-400" />
              {timeLeft}s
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
                <Flame className="h-3 w-3 text-amber-300 opacity-85" />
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
