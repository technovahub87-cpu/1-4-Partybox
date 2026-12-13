import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Sparkles, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface FlipperStation {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  anchorX: number;
  anchorY: number;
  inwardAngle: number;
  swing: number;
  swingVel: number;
  cooldown: number;
  score: number;
  bumpersHit: number;
  streak: number;
  flash: number;
}

interface SpringBumper {
  id: number;
  x: number;
  y: number;
  radius: number;
  tier: 'gold' | 'cyan' | 'rose';
  points: number;
  bounceAnim: number;
}

interface TargetRing {
  id: number;
  x: number;
  y: number;
  radius: number;
  lit: boolean;
  respawnTimer: number;
  rot: number;
}

interface PinBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  isGolden: boolean;
  lastOwner: 1 | 2 | 3 | 4 | null;
  trail: Array<{ x: number; y: number }>;
}

interface BumperSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface BumperRingFx {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingScore {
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
const CX = ARENA_W * 0.5;
const CY = ARENA_H * 0.5;
const TABLE_RX = 430;
const TABLE_RY = 278;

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

export const PinballBumperClashGame: React.FC<ActiveGameProps> = ({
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
  const [hudStations, setHudStations] = useState<FlipperStation[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});
  const [showBanner, setShowBanner] = useState(true);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const flipTriggerRef = useRef<Record<number, boolean>>({});
  const padHoldRef = useRef<Record<number, boolean>>({});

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

    const stationLayout = (id: 1 | 2 | 3 | 4) => {
      if (total === 2) {
        return id === 1
          ? { x: CX - 295, y: CY + 165, angle: -0.52 }
          : { x: CX + 295, y: CY - 165, angle: Math.PI - 0.52 };
      }
      if (id === 1) return { x: CX - 295, y: CY + 165, angle: -0.52 };
      if (id === 2) return { x: CX + 295, y: CY + 165, angle: -Math.PI + 0.52 };
      if (id === 3) return { x: CX - 295, y: CY - 165, angle: 0.52 };
      return { x: CX + 295, y: CY - 165, angle: Math.PI - 0.52 };
    };

    const stations: FlipperStation[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const pos = stationLayout(slot.id);
      return {
        id: slot.id,
        name: isAi ? 'AI Flipper' : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        anchorX: pos.x,
        anchorY: pos.y,
        inwardAngle: pos.angle,
        swing: 0,
        swingVel: 0,
        cooldown: 0,
        score: 0,
        bumpersHit: 0,
        streak: 0,
        flash: 0,
      };
    });

    const bumpers: SpringBumper[] = [
      { id: 1, x: CX, y: CY, radius: 42, tier: 'gold', points: 25, bounceAnim: 0 },
      { id: 2, x: CX - 135, y: CY - 74, radius: 32, tier: 'cyan', points: 15, bounceAnim: 0 },
      { id: 3, x: CX + 135, y: CY + 74, radius: 32, tier: 'cyan', points: 15, bounceAnim: 0 },
      { id: 4, x: CX - 135, y: CY + 74, radius: 32, tier: 'rose', points: 15, bounceAnim: 0 },
      { id: 5, x: CX + 135, y: CY - 74, radius: 32, tier: 'rose', points: 15, bounceAnim: 0 },
    ];

    const rings: TargetRing[] = [
      { id: 1, x: CX, y: CY - 150, radius: 22, lit: true, respawnTimer: 0, rot: 0 },
      { id: 2, x: CX, y: CY + 150, radius: 22, lit: true, respawnTimer: 0, rot: 0 },
      { id: 3, x: CX - 220, y: CY, radius: 22, lit: true, respawnTimer: 0, rot: 0 },
      { id: 4, x: CX + 220, y: CY, radius: 22, lit: true, respawnTimer: 0, rot: 0 },
    ];

    const makeBall = (isGolden = false): PinBall => {
      const a = Math.random() * Math.PI * 2;
      const spd = isGolden ? 440 : 395;
      return {
        x: CX + Math.cos(a) * 48,
        y: CY + Math.sin(a) * 48,
        vx: Math.cos(a + 0.8) * spd,
        vy: Math.sin(a + 0.8) * spd,
        radius: isGolden ? 18 : 15,
        isGolden,
        lastOwner: null,
        trail: [],
      };
    };

    const balls: PinBall[] = [makeBall(false), makeBall(false)];
    const sparks: BumperSpark[] = [];
    const ringFx: BumperRingFx[] = [];
    const floating: FloatingScore[] = [];

    const spawnSparks = (x: number, y: number, color: string, count: number) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 80 + Math.random() * 200;
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color,
          size: 3 + Math.random() * 4.5,
          life: 0.42 + Math.random() * 0.2,
          maxLife: 0.62,
        });
      }
    };

    const triggerFlip = (s: FlipperStation) => {
      if (s.cooldown > 0) return;
      s.swing = 1;
      s.swingVel = 14;
      s.cooldown = 0.22;
      s.flash = 1;
      soundEngine.playPinballFlipper();

      // Strike any ball inside flipper sweep arc!
      const reach = 132;
      for (const b of balls) {
        const dx = b.x - s.anchorX;
        const dy = b.y - s.anchorY;
        const dist = Math.hypot(dx, dy);
        if (dist <= reach + b.radius) {
          const boost = b.isGolden ? 640 : 585;
          const aimJitter = (Math.random() - 0.5) * 0.36;
          const outA = s.inwardAngle + aimJitter;
          b.vx = Math.cos(outA) * boost;
          b.vy = Math.sin(outA) * boost;
          b.lastOwner = s.id;
          s.score += 5;
          spawnSparks(b.x, b.y, s.color, 12);
          ringFx.push({
            x: b.x,
            y: b.y,
            radius: 10,
            maxRadius: 56,
            color: s.color,
            life: 0.28,
            maxLife: 0.28,
          });
        }
      }
    };

    let countdownTimer = 2.1;
    let countdownStep = 3;
    let matchTimer = MATCH_DURATION;
    let matchPhase: 'countdown' | 'playing' | 'ended' = 'countdown';
    let lastFever = false;
    let hudSyncTimer = 0;
    let lastTime = performance.now();
    let rafId = 0;

    setHudStations([...stations]);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        togglePause();
        return;
      }
      if (matchPhase !== 'playing' || isPausedRef.current) return;
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'w' || k === 'a' || k === 'd') flipTriggerRef.current[1] = true;
      if (k === 'enter' || k === 'arrowup' || k === 'arrowleft' || k === 'arrowright')
        flipTriggerRef.current[2] = true;
      if (k === 'u' || k === 'i' || k === 'j' || k === 'l') flipTriggerRef.current[3] = true;
      if (k === 'r' || k === 't' || k === 'f' || k === 'h') flipTriggerRef.current[4] = true;
    };

    window.addEventListener('keydown', onKeyDown);

    const drawFlipperBay = (s: FlipperStation) => {
      ctx.save();
      ctx.translate(s.anchorX, s.anchorY);
      ctx.rotate(s.inwardAngle);

      // Catch arc halo
      ctx.strokeStyle = s.flash > 0.08 ? '#FEF08A' : s.color;
      ctx.globalAlpha = 0.22 + s.flash * 0.45;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 122, -0.78, 0.78);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Twin chunky sculpted flippers on left & right hinges
      const paddleAngles = [
        { hingeX: -22, hingeY: -64, rest: 0.65, active: -0.22 },
        { hingeX: -22, hingeY: 64, rest: -0.65, active: 0.22 },
      ];
      for (const pad of paddleAngles) {
        const ang = pad.rest + (pad.active - pad.rest) * s.swing;
        ctx.save();
        ctx.translate(pad.hingeX, pad.hingeY);
        ctx.rotate(ang);

        traceCurvedCapsule(ctx, -10, -13, 86, 26, 13);
        const pg = ctx.createLinearGradient(0, -13, 0, 13);
        pg.addColorStop(0, '#FFFFFF');
        pg.addColorStop(0.35, s.color);
        pg.addColorStop(1, '#0F172A');
        ctx.fillStyle = pg;
        ctx.fill();
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = '#090514';
        ctx.stroke();

        // Hinge bolt
        ctx.fillStyle = '#E2E8F0';
        ctx.beginPath();
        ctx.arc(4, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#090514';
        ctx.stroke();
        ctx.restore();
      }

      // Station hub dome
      const hg = ctx.createRadialGradient(-5, -5, 2, 0, 0, 24);
      hg.addColorStop(0, '#FFFFFF');
      hg.addColorStop(0.45, s.color);
      hg.addColorStop(1, '#090514');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#090514';
      ctx.stroke();

      ctx.restore();
    };

    const drawBumper = (bm: SpringBumper) => {
      const sc = 1 + bm.bounceAnim * 0.24;
      ctx.save();
      ctx.translate(bm.x, bm.y);
      ctx.scale(sc, sc);

      const pal =
        bm.tier === 'gold'
          ? { hi: '#FEF9C3', mid: '#FACC15', dark: '#92400E', ring: '#FDE047' }
          : bm.tier === 'cyan'
            ? { hi: '#E0F2FE', mid: '#38BDF8', dark: '#0369A1', ring: '#7DD3FC' }
            : { hi: '#FFE4E6', mid: '#FB7185', dark: '#881337', ring: '#FDA4AF' };

      // Outer spring cushion ring
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(0, 0, bm.radius + 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#090514';
      ctx.stroke();

      const bg = ctx.createRadialGradient(-bm.radius * 0.3, -bm.radius * 0.35, 3, 0, 0, bm.radius);
      bg.addColorStop(0, pal.hi);
      bg.addColorStop(0.55, pal.mid);
      bg.addColorStop(1, pal.dark);
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(0, 0, bm.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = '#090514';
      ctx.stroke();

      // Inner star cap
      ctx.strokeStyle = pal.ring;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, bm.radius * 0.56, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = '900 14px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#090514';
      ctx.fillText(`+${bm.points}`, 0, 1);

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
          const fever = matchTimer <= 12;
          if (fever && !lastFever) {
            lastFever = true;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            balls.push(makeBall(true));
            floating.push({
              x: CX,
              y: CY - 90,
              vy: -16,
              text: 'MULTIBALL FEVER · 2X POINTS!',
              color: '#FDE047',
              life: 1.4,
              maxLife: 1.4,
            });
          }

          for (const bm of bumpers) {
            bm.bounceAnim = Math.max(0, bm.bounceAnim - dt * 5);
          }
          for (const rg of rings) {
            rg.rot += dt * 2.2;
            if (!rg.lit) {
              rg.respawnTimer -= dt;
              if (rg.respawnTimer <= 0) rg.lit = true;
            }
          }

          // Stations input & AI
          for (const s of stations) {
            s.cooldown = Math.max(0, s.cooldown - dt);
            s.flash = Math.max(0, s.flash - dt * 4);
            s.swing = Math.max(0, s.swing - dt * 5.2);

            if (s.isAi) {
              const incoming = balls.some((b) => Math.hypot(b.x - s.anchorX, b.y - s.anchorY) < 126);
              if (incoming && s.cooldown <= 0) {
                triggerFlip(s);
              }
            } else if (flipTriggerRef.current[s.id] || padHoldRef.current[s.id]) {
              flipTriggerRef.current[s.id] = false;
              triggerFlip(s);
            }
          }

          // Pinball physics
          for (const b of balls) {
            b.trail.push({ x: b.x, y: b.y });
            if (b.trail.length > 10) b.trail.shift();

            const speed = Math.hypot(b.vx, b.vy);
            const targetMin = b.isGolden ? 340 : 300;
            const targetMax = fever ? 680 : 620;
            if (speed < targetMin && speed > 1) {
              const k = (targetMin / speed) * (1 + dt * 0.8);
              b.vx *= Math.min(1.06, k);
              b.vy *= Math.min(1.06, k);
            } else if (speed > targetMax) {
              b.vx *= targetMax / speed;
              b.vy *= targetMax / speed;
            }

            b.x += b.vx * dt;
            b.y += b.vy * dt;

            // Elliptical stadium rail bounce
            const nx = (b.x - CX) / (TABLE_RX - b.radius);
            const ny = (b.y - CY) / (TABLE_RY - b.radius);
            const mag = Math.hypot(nx, ny);
            if (mag > 1) {
              b.x = CX + (nx / mag) * (TABLE_RX - b.radius);
              b.y = CY + (ny / mag) * (TABLE_RY - b.radius);
              const gx = nx / TABLE_RX;
              const gy = ny / TABLE_RY;
              const gLen = Math.hypot(gx, gy) || 1;
              const ux = gx / gLen;
              const uy = gy / gLen;
              const dot = b.vx * ux + b.vy * uy;
              if (dot > 0) {
                b.vx = (b.vx - 2 * dot * ux) * 0.96;
                b.vy = (b.vy - 2 * dot * uy) * 0.96;
                soundEngine.playBallClack(0.45);
              }
            }

            // Bumpers collision
            for (const bm of bumpers) {
              const dx = b.x - bm.x;
              const dy = b.y - bm.y;
              const dist = Math.hypot(dx, dy);
              const minD = bm.radius + b.radius + 4;
              if (dist < minD && dist > 0.01) {
                const ux = dx / dist;
                const uy = dy / dist;
                b.x = bm.x + ux * minD;
                b.y = bm.y + uy * minD;
                const outSpd = Math.max(460, Math.hypot(b.vx, b.vy) * 1.12);
                b.vx = ux * outSpd;
                b.vy = uy * outSpd;
                bm.bounceAnim = 1;
                soundEngine.playPinballBumper(bm.tier);

                const owner = stations.find((st) => st.id === b.lastOwner);
                if (owner) {
                  owner.bumpersHit += 1;
                  owner.streak += 1;
                  const mult = (b.isGolden ? 2 : 1) * (fever ? 2 : 1);
                  const pts = bm.points * mult;
                  owner.score += pts;
                  floating.push({
                    x: bm.x,
                    y: bm.y - 28,
                    vy: -45,
                    text: `+${pts}`,
                    color: owner.color,
                    life: 0.72,
                    maxLife: 0.72,
                  });
                }
                spawnSparks(b.x, b.y, bm.tier === 'gold' ? '#FACC15' : '#38BDF8', 10);
                ringFx.push({
                  x: bm.x,
                  y: bm.y,
                  radius: bm.radius,
                  maxRadius: bm.radius + 44,
                  color: bm.tier === 'gold' ? '#FDE047' : '#7DD3FC',
                  life: 0.3,
                  maxLife: 0.3,
                });
              }
            }

            // Target rings pickup
            for (const rg of rings) {
              if (!rg.lit) continue;
              if (Math.hypot(b.x - rg.x, b.y - rg.y) <= rg.radius + b.radius + 4) {
                rg.lit = false;
                rg.respawnTimer = 4.5;
                const owner = stations.find((st) => st.id === b.lastOwner);
                const pts = 35 * (b.isGolden ? 2 : 1) * (fever ? 2 : 1);
                if (owner) {
                  owner.score += pts;
                  floating.push({
                    x: rg.x,
                    y: rg.y - 20,
                    vy: -48,
                    text: `+${pts} RING!`,
                    color: '#4ADE80',
                    life: 0.85,
                    maxLife: 0.85,
                  });
                }
                soundEngine.playRingWhoosh(2);
                spawnSparks(rg.x, rg.y, '#4ADE80', 14);
              }
            }
          }

          if (matchTimer <= 0) {
            matchPhase = 'ended';
            soundEngine.playVictory();
            const ranked = [...stations].sort((a, b) => b.score - a.score);
            const topScore = ranked[0].score;
            const winners = ranked.filter((p) => p.score === topScore);
            let headline =
              winners.length > 1 ? 'Pinball Draw!' : `${winners[0].name} Rules the Arcade!`;
            let subline = `Highest bumper & target score in ${MATCH_DURATION}s`;
            let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
            let isWinnerFn = (p: FlipperStation) => p.score === topScore;

            if (selectedMode === '2v2') {
              const teamA = stations.filter((p) => p.id === 1 || p.id === 3).reduce((s, p) => s + p.score, 0);
              const teamB = stations.filter((p) => p.id === 2 || p.id === 4).reduce((s, p) => s + p.score, 0);
              if (teamA > teamB) {
                headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
                winningHumanIds = [1, 3];
                isWinnerFn = (p) => p.id === 1 || p.id === 3;
              } else if (teamB > teamA) {
                headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
                winningHumanIds = [2, 4];
                isWinnerFn = (p) => p.id === 2 || p.id === 4;
              } else {
                headline = `2v2 Pinball Draw (${teamA}-${teamB})!`;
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

      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt;
        if (sp.life <= 0) sparks.splice(i, 1);
      }
      for (let i = ringFx.length - 1; i >= 0; i--) {
        const rf = ringFx[i];
        rf.life -= dt;
        rf.radius = rf.maxRadius * (1 - rf.life / rf.maxLife);
        if (rf.life <= 0) ringFx.splice(i, 1);
      }
      for (let i = floating.length - 1; i >= 0; i--) {
        const fl = floating[i];
        fl.y += fl.vy * dt;
        fl.life -= dt;
        if (fl.life <= 0) floating.splice(i, 1);
      }

      hudSyncTimer += dt;
      if (hudSyncTimer >= 0.08) {
        hudSyncTimer = 0;
        setTimeLeft(Math.ceil(matchTimer));
        setHudStations(stations.map((s) => ({ ...s })));
      }

      beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#0D071E',
        mid: '#1D1142',
        bottom: '#0A1328',
        glow: lastFever ? 'rgba(250, 204, 21, 0.22)' : 'rgba(168, 85, 247, 0.16)',
        gridColor: 'rgba(255, 255, 255, 0.04)',
        gridStep: 52,
      });

      // Sculpted elliptical pinball playfield deck
      const deckGrad = ctx.createRadialGradient(CX, CY, 40, CX, CY, TABLE_RX);
      deckGrad.addColorStop(0, '#2B195C');
      deckGrad.addColorStop(0.65, '#190E3B');
      deckGrad.addColorStop(1, '#0D0820');
      ctx.fillStyle = deckGrad;
      ctx.beginPath();
      ctx.ellipse(CX, CY, TABLE_RX, TABLE_RY, 0, 0, Math.PI * 2);
      ctx.fill();

      // Chrome & neon rail borders
      ctx.lineWidth = 14;
      ctx.strokeStyle = '#090514';
      ctx.stroke();
      ctx.lineWidth = 6;
      ctx.strokeStyle = lastFever ? '#FACC15' : '#A855F7';
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#F8FAFC';
      ctx.stroke();

      // Center pinball emblem ring
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(CX, CY, 165, 118, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Target rings
      for (const rg of rings) {
        ctx.save();
        ctx.translate(rg.x, rg.y);
        ctx.rotate(rg.rot);
        ctx.globalAlpha = rg.lit ? 1 : 0.25;
        ctx.strokeStyle = rg.lit ? '#4ADE80' : '#64748B';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, rg.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2;
        ctx.stroke();
        if (rg.lit) {
          ctx.fillStyle = '#FEF08A';
          ctx.beginPath();
          ctx.arc(0, 0, 7 + Math.sin(timeSec * 8) * 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Bumpers
      for (const bm of bumpers) {
        drawBumper(bm);
      }

      // Flipper bays
      for (const s of stations) {
        drawFlipperBay(s);
      }

      // Pinballs & trails
      for (const b of balls) {
        const ownerColor = b.lastOwner
          ? stations.find((st) => st.id === b.lastOwner)?.color ?? '#E2E8F0'
          : b.isGolden
            ? '#FACC15'
            : '#E2E8F0';
        for (let i = 0; i < b.trail.length; i++) {
          const t = b.trail[i];
          ctx.save();
          ctx.globalAlpha = ((i + 1) / b.trail.length) * 0.32;
          ctx.fillStyle = ownerColor;
          ctx.beginPath();
          ctx.arc(t.x, t.y, b.radius * ((i + 1) / b.trail.length) * 0.85, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        const ballGrad = ctx.createRadialGradient(-b.radius * 0.35 + b.x, -b.radius * 0.35 + b.y, 2, b.x, b.y, b.radius);
        ballGrad.addColorStop(0, '#FFFFFF');
        ballGrad.addColorStop(0.45, b.isGolden ? '#FDE047' : '#CBD5E1');
        ballGrad.addColorStop(1, b.isGolden ? '#B45309' : '#334155');
        ctx.fillStyle = ballGrad;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#090514';
        ctx.stroke();

        // Owner ring accent
        ctx.strokeStyle = ownerColor;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius - 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (const rf of ringFx) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, rf.life / rf.maxLife);
        ctx.strokeStyle = rf.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(rf.x, rf.y, rf.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      for (const sp of sparks) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      for (const fl of floating) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, fl.life / fl.maxLife);
        ctx.font = '900 18px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#090514';
        ctx.strokeText(fl.text, fl.x, fl.y);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, fl.x, fl.y);
        ctx.restore();
      }

      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [playerCount, selectedMode, matchSeed, togglePause, onMatchComplete]);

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

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-[#0D071E] select-none touch-none">
      <GameTopBar
        title="Pinball Bumper Clash"
        subtitle="Snap corner flippers to blast pinballs into glowing bumpers & target rings!"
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
                  ? 'border-amber-400 bg-amber-950 text-amber-300 animate-pulse'
                  : 'border-purple-400/50 bg-[#141824] text-purple-200'
              }`}
            >
              {isFeverHud ? <Flame className="h-3 w-3 text-amber-300" /> : <Timer className="h-3 w-3 text-purple-300" />}
              {isFeverHud ? `MULTIBALL 2X · ${timeLeft}s` : `${timeLeft}s`}
            </span>
            {hudStations.map((s) => (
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
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {showBanner && countdownText === '' && !result && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2">
            <div className="flex items-center gap-2 rounded-2xl border border-purple-400/40 bg-[#0F172A]/90 px-4 py-1.5 text-xs sm:text-sm font-bold text-purple-100 shadow-lg backdrop-blur-md whitespace-nowrap">
              <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
              <span>Snap flippers to blast pinballs into bumpers & green target rings!</span>
            </div>
          </div>
        )}

        {hudStations.map((s) => {
          if (s.isAi) {
            return (
              <div
                key={s.id}
                className={`pointer-events-none absolute z-20 ${getPadPositionClass(s.id)} flex items-center gap-2 rounded-2xl border-2 border-white/25 bg-[#0F172A]/85 px-3 py-2 shadow-xl backdrop-blur-md`}
              >
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-xl font-display text-xs font-black text-white"
                  style={{ background: s.color }}
                >
                  AI
                </span>
                <div className="text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">AI Flipper</div>
                  <div className="font-mono text-base font-black text-white tabular-nums">{s.score}</div>
                </div>
              </div>
            );
          }

          const slot = PLAYER_SLOTS.find((pl) => pl.id === s.id)!;
          const isPressed = !!pressedPads[s.id];
          return (
            <div key={s.id} className={`absolute z-20 ${getPadPositionClass(s.id)} flex items-center gap-2`}>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  soundEngine.unlockNow();
                  flipTriggerRef.current[s.id] = true;
                  padHoldRef.current[s.id] = true;
                  setPressedPads((prev) => ({ ...prev, [s.id]: true }));
                }}
                onPointerUp={() => {
                  padHoldRef.current[s.id] = false;
                  setPressedPads((prev) => ({ ...prev, [s.id]: false }));
                }}
                onPointerCancel={() => {
                  padHoldRef.current[s.id] = false;
                  setPressedPads((prev) => ({ ...prev, [s.id]: false }));
                }}
                style={{
                  color: s.id === 4 ? '#422006' : s.id === 3 ? '#052E16' : '#FFFFFF',
                  touchAction: 'none',
                }}
                className={`corner-pad-round p${s.id} flex h-[106px] w-[106px] sm:h-[116px] sm:w-[116px] flex-col items-center justify-center font-display font-extrabold transition-transform cursor-pointer ${
                  isPressed ? 'scale-95 brightness-110' : 'hover:scale-[1.03]'
                }`}
              >
                <Zap className="h-5 w-5 drop-shadow" />
                <span className="mt-0.5 text-xs sm:text-sm font-black tracking-wide drop-shadow">
                  {slot.label} FLIP!
                </span>
                <span className="text-[10px] font-bold opacity-90">Tap or Hold</span>
              </button>

              <div className="pointer-events-none flex flex-col items-center rounded-xl border border-white/25 bg-[#0F172A]/88 px-2.5 py-1.5 shadow-lg backdrop-blur-md">
                <span className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: s.color }}>
                  {slot.label}
                </span>
                <span className="font-mono text-base font-black text-white tabular-nums">{s.score}</span>
              </div>
            </div>
          );
        })}

        {countdownText !== '' && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-purple-300 drop-shadow-[0_6px_28px_rgba(168,85,247,0.85)]">
              {countdownText}
            </div>
          </div>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Pinball Bumper Clash"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Pinball Bumper Clash"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
