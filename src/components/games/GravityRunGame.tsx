import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage, StageFrame } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface RunnerState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vy: number;
  gravDir: 1 | -1; // 1 = floor, -1 = ceiling
  grounded: boolean;
  score: number;
  combo: number;
  bestCombo: number;
  orbsCollected: number;
  flips: number;
  invulnTimer: number;
  boostTimer: number;
  runCycle: number;
  scarfTrail: Array<{ x: number; y: number }>;
  flipQueued: boolean;
}

interface TunnelHazard {
  id: number;
  x: number;
  side: 'floor' | 'ceiling' | 'saw';
  w: number;
  h: number;
  y: number;
  rot: number;
}

interface ChronoOrb {
  id: number;
  x: number;
  y: number;
  r: number;
  golden: boolean;
  collectedBy: Set<number>;
}

interface ConduitParticle {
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
const MATCH_DURATION = 42;
const CEILING_Y = 74;
const FLOOR_Y = 526;

export const GravityRunGame: React.FC<ActiveGameProps> = ({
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
  const [hudRunners, setHudRunners] = useState<RunnerState[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padFlipTriggerRef = useRef<Record<number, boolean>>({});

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
    const runners: RunnerState[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const baseX = 165 + idx * (total <= 2 ? 75 : 52);
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: baseX,
        y: FLOOR_Y - 22,
        vy: 0,
        gravDir: 1,
        grounded: true,
        score: 0,
        combo: 1,
        bestCombo: 1,
        orbsCollected: 0,
        flips: 0,
        invulnTimer: 0,
        boostTimer: 0,
        runCycle: idx * 1.4,
        scarfTrail: [],
        flipQueued: false,
      };
    });

    let nextEntityId = 1;
    const hazards: TunnelHazard[] = [];
    const orbs: ChronoOrb[] = [];
    const particles: ConduitParticle[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let worldDist = 0;
    let spawnTimer = 0.65;
    let orbTimer = 0.45;
    let countdownTimer = 2.1;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    const syncHud = () => setHudRunners(runners.map((r) => ({ ...r, scarfTrail: [] })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 60 + Math.random() * 230;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s - 90,
          vy: Math.sin(a) * s,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life: 0.35 + Math.random() * 0.3,
          size: 2.5 + Math.random() * 4,
        });
      }
    };

    const triggerFlip = (r: RunnerState) => {
      if (!r.grounded && Math.abs(r.vy) > 420) return;
      r.gravDir = r.gravDir === 1 ? -1 : 1;
      r.grounded = false;
      r.vy = r.gravDir * 240;
      r.flips += 1;
      r.score += 2;
      shockwaves.push({ x: r.x, y: r.y, r: 8, color: r.color, life: 0.38 });
      spawnBurst(r.x - 10, r.y, r.color, 12);
      soundEngine.playGravityFlip(r.gravDir === -1);
    };

    const drawConduitBackground = (stage: StageFrame, overdrive: boolean) => {
      const vl = stage.visibleLeft;
      const vt = stage.visibleTop;
      const vw = stage.visibleW;
      const vh = stage.visibleH;
      const vr = stage.visibleRight;
      const vb = stage.visibleBottom;

      const bg = ctx.createLinearGradient(0, vt, 0, vb);
      bg.addColorStop(0, overdrive ? '#230624' : '#090418');
      bg.addColorStop(0.5, overdrive ? '#320B3B' : '#190B36');
      bg.addColorStop(1, overdrive ? '#18072E' : '#07122B');
      ctx.fillStyle = bg;
      ctx.fillRect(vl, vt, vw, vh);

      // Parallax depth grid pillars
      const pillarGap = 180;
      const pOff = (worldDist * 0.45) % pillarGap;
      const startP = Math.floor(vl / pillarGap) * pillarGap - pillarGap;
      for (let px = startP; px <= vr + pillarGap; px += pillarGap) {
        const x = px - pOff;
        const pGrad = ctx.createLinearGradient(x, 0, x + 36, 0);
        pGrad.addColorStop(0, 'rgba(168, 85, 247, 0.03)');
        pGrad.addColorStop(0.5, overdrive ? 'rgba(244, 63, 94, 0.14)' : 'rgba(56, 189, 248, 0.12)');
        pGrad.addColorStop(1, 'rgba(168, 85, 247, 0.03)');
        ctx.fillStyle = pGrad;
        ctx.fillRect(x, CEILING_Y, 36, FLOOR_Y - CEILING_Y);
      }

      // Mid-tunnel ambient speed streaks
      ctx.strokeStyle = overdrive ? 'rgba(250, 204, 21, 0.18)' : 'rgba(192, 132, 252, 0.14)';
      ctx.lineWidth = 2;
      const streakSpan = vw + 200;
      for (let i = 0; i < 7; i++) {
        const ly = 132 + i * 56;
        const lx =
          vl - 100 + (((i * 230 - worldDist * 0.9) % streakSpan + streakSpan) % streakSpan);
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx + 72, ly);
        ctx.stroke();
      }

      // Beveled Ceiling Plasma Track (extends to visible top & edges)
      const ceilGrad = ctx.createLinearGradient(0, vt, 0, CEILING_Y);
      ceilGrad.addColorStop(0, '#090414');
      ceilGrad.addColorStop(1, overdrive ? '#9D174D' : '#6D28D9');
      ctx.fillStyle = ceilGrad;
      ctx.fillRect(vl, vt, vw, CEILING_Y - vt);
      ctx.fillStyle = overdrive ? '#FDE047' : '#E879F9';
      ctx.fillRect(vl, CEILING_Y - 5, vw, 5);

      // Beveled Floor Plasma Track (extends to visible bottom & edges)
      const floorGrad = ctx.createLinearGradient(0, FLOOR_Y, 0, vb);
      floorGrad.addColorStop(0, overdrive ? '#0E7490' : '#0284C7');
      floorGrad.addColorStop(1, '#060B18');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(vl, FLOOR_Y, vw, vb - FLOOR_Y);
      ctx.fillStyle = overdrive ? '#FACC15' : '#22D3EE';
      ctx.fillRect(vl, FLOOR_Y, vw, 5);

      // Track chevrons scrolling
      const chevGap = 110;
      const cOff = worldDist % chevGap;
      const startC = Math.floor(vl / chevGap) * chevGap - chevGap;
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2.5;
      for (let x = startC; x < vr + chevGap; x += chevGap) {
        const sx = x - cOff;
        ctx.beginPath();
        ctx.moveTo(sx, FLOOR_Y + 14);
        ctx.lineTo(sx + 14, FLOOR_Y + 24);
        ctx.lineTo(sx, FLOOR_Y + 34);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx, CEILING_Y - 14);
        ctx.lineTo(sx + 14, CEILING_Y - 24);
        ctx.lineTo(sx, CEILING_Y - 34);
        ctx.stroke();
      }

      if (overdrive) {
        ctx.save();
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.35 + Math.sin(elapsed * 12) * 0.2})`;
        ctx.lineWidth = 6;
        ctx.strokeRect(vl + 3, vt + 3, vw - 6, vh - 6);
        ctx.restore();
      }
    };

    const drawCrystalHazard = (h: TunnelHazard) => {
      ctx.save();
      if (h.side === 'saw') {
        ctx.translate(h.x, h.y);
        ctx.rotate(h.rot);
        const r = h.w / 2;
        ctx.fillStyle = '#DC2626';
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        const teeth = 10;
        for (let i = 0; i < teeth * 2; i++) {
          const rad = i % 2 === 0 ? r : r * 0.66;
          const a = (i * Math.PI) / teeth;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      const isCeil = h.side === 'ceiling';
      const baseY = isCeil ? CEILING_Y : FLOOR_Y;
      const tipY = isCeil ? CEILING_Y + h.h : FLOOR_Y - h.h;

      // Multi-faceted crystalline plasma spire
      const grad = ctx.createLinearGradient(h.x - h.w / 2, baseY, h.x + h.w / 2, tipY);
      grad.addColorStop(0, isCeil ? '#9333EA' : '#EA580C');
      grad.addColorStop(0.55, '#EF4444');
      grad.addColorStop(1, '#FEF08A');

      ctx.fillStyle = grad;
      ctx.strokeStyle = '#FECACA';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(h.x - h.w / 2, baseY);
      ctx.lineTo(h.x - h.w * 0.16, (baseY + tipY) * 0.52);
      ctx.lineTo(h.x, tipY);
      ctx.lineTo(h.x + h.w * 0.18, (baseY + tipY) * 0.48);
      ctx.lineTo(h.x + h.w / 2, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner crystal bevel ridge
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(h.x, tipY);
      ctx.lineTo(h.x - 4, baseY);
      ctx.stroke();
      ctx.restore();
    };

    const drawCyberRunner = (r: RunnerState) => {
      if (r.invulnTimer > 0 && Math.floor(elapsed * 20) % 2 === 0) return;

      // Flowing plasma energy scarf trail
      for (let i = 1; i < r.scarfTrail.length; i++) {
        const pt = r.scarfTrail[i];
        ctx.save();
        ctx.globalAlpha = (i / r.scarfTrail.length) * 0.5;
        ctx.fillStyle = r.combo >= 3 ? '#FDE047' : r.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y - r.gravDir * 4, 7 * (i / r.scarfTrail.length), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(r.x, r.y - 6 * r.gravDir);
      ctx.scale(1.34, 1.34 * r.gravDir);

      // Ground glow ring when grounded
      if (r.grounded) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(0, 21, 18, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      const stride = r.grounded ? Math.sin(r.runCycle) : 0.65;

      // Articulated back & front legs with cyber boots
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 7.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-2, 4);
      ctx.lineTo(-stride * 12 - 2, 18);
      ctx.moveTo(2, 4);
      ctx.lineTo(stride * 12 + 2, 18);
      ctx.stroke();

      ctx.strokeStyle = r.color;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(-2, 4);
      ctx.lineTo(-stride * 12 - 2, 18);
      ctx.moveTo(2, 4);
      ctx.lineTo(stride * 12 + 2, 18);
      ctx.stroke();

      // Jet-boot thruster flame in mid-air
      if (!r.grounded) {
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.moveTo(-12, 16);
        ctx.lineTo(-22, 22);
        ctx.lineTo(-6, 22);
        ctx.closePath();
        ctx.fill();
      }

      // Sculpted Armored Torso Suit
      const bodyGrad = ctx.createLinearGradient(-12, -16, 12, 10);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.35, r.color);
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-11, -8, 22, 18, 7);
      ctx.fill();
      ctx.stroke();

      // Forward pumping arm
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(2, -3);
      ctx.lineTo(13 + stride * 4, 3);
      ctx.stroke();

      // Visor Aero-Helmet
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(2, -16, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(2, -19, 10, 6.5, 3);
      ctx.fill();
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(5, -17.5, 6, 3);

      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...runners.map((r) => r.score));
      const winners = runners.filter((r) => r.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Rules the Conduit!` : 'Gravity Run Tie!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (r: RunnerState) => r.score === topScore;

      if (selectedMode === '2v2') {
        const teamA = runners
          .filter((r) => r.id === 1 || r.id === 3)
          .reduce((s, r) => s + r.score, 0);
        const teamB = runners
          .filter((r) => r.id === 2 || r.id === 4)
          .reduce((s, r) => s + r.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (r) => r.id === 1 || r.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (r) => r.id === 2 || r.id === 4;
        } else {
          headline = `2v2 Conduit Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const bestComboOverall = Math.max(...runners.map((r) => r.bestCombo));
      const mostOrbs = Math.max(...runners.map((r) => r.orbsCollected));
      const totalFlips = runners.reduce((s, r) => s + r.flips, 0);

      const matchResult: MatchResult = {
        headline,
        subline: '42-Second Quantum Tunnel Gravity Flip Sprint complete.',
        highlights: [
          `Peak Streak: x${bestComboOverall}`,
          `Top Orbs: ${mostOrbs}`,
          `Total Flips: ${totalFlips}`,
        ],
        winningHumanIds,
        entries: runners.map((r) => ({
          slotId: r.id,
          name: r.name,
          isAi: r.isAi,
          colorHex: r.color,
          scoreLabel: `${r.score} PTS`,
          numericScore: r.score,
          isWinner: isTeamWinner(r),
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
          setCountdownText('RUN!');
          soundEngine.playCountdownTick(true);
          window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const overdrive = remaining <= 10;
        const tunnelSpeed = (overdrive ? 445 : 335) + Math.min(90, elapsed * 2.2);
        worldDist += tunnelSpeed * dt;

        // Spawn crystalline hazards & rotating plasma saws
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          const roll = Math.random();
          const side: TunnelHazard['side'] =
            roll < 0.42 ? 'floor' : roll < 0.84 ? 'ceiling' : 'saw';
          const h = side === 'saw' ? 54 : 58 + Math.random() * 68;
          const w = side === 'saw' ? 54 : 44 + Math.random() * 26;
          hazards.push({
            id: nextEntityId++,
            x: ARENA_W + 60,
            side,
            w,
            h,
            y: side === 'saw' ? 210 + Math.random() * 180 : side === 'ceiling' ? CEILING_Y + h / 2 : FLOOR_Y - h / 2,
            rot: 0,
          });
          spawnTimer = overdrive ? 0.56 + Math.random() * 0.28 : 0.78 + Math.random() * 0.36;
        }

        // Spawn Chrono-Orbs
        orbTimer -= dt;
        if (orbTimer <= 0) {
          const laneChoices = [CEILING_Y + 46, ARENA_H / 2, FLOOR_Y - 46];
          orbs.push({
            id: nextEntityId++,
            x: ARENA_W + 40,
            y: laneChoices[Math.floor(Math.random() * laneChoices.length)],
            r: 14,
            golden: overdrive || Math.random() < 0.32,
            collectedBy: new Set(),
          });
          orbTimer = overdrive ? 0.5 : 0.72;
        }

        for (let i = hazards.length - 1; i >= 0; i--) {
          const hz = hazards[i];
          hz.x -= tunnelSpeed * dt;
          hz.rot += dt * 7;
          if (hz.x < -90) hazards.splice(i, 1);
        }
        for (let i = orbs.length - 1; i >= 0; i--) {
          const o = orbs[i];
          o.x -= tunnelSpeed * dt;
          if (o.x < -60) orbs.splice(i, 1);
        }

        // Update runners
        for (const r of runners) {
          r.invulnTimer = Math.max(0, r.invulnTimer - dt);
          r.boostTimer = Math.max(0, r.boostTimer - dt);
          r.runCycle += dt * (overdrive ? 20 : 15);

          if (r.isAi) {
            // Smart AI looks ahead for imminent hazards on current side
            const danger = hazards.find((hz) => {
              if (hz.x < r.x - 10 || hz.x > r.x + 175) return false;
              if (hz.side === 'floor' && r.gravDir === 1) return true;
              if (hz.side === 'ceiling' && r.gravDir === -1) return true;
              if (hz.side === 'saw' && Math.abs(hz.y - r.y) < 52) return true;
              return false;
            });
            if (danger && r.grounded) {
              triggerFlip(r);
            } else if (!danger && r.grounded) {
              const targetOrb = orbs.find(
                (o) => !o.collectedBy.has(r.id) && o.x > r.x + 20 && o.x < r.x + 150
              );
              if (
                targetOrb &&
                ((targetOrb.y < 160 && r.gravDir === 1) ||
                  (targetOrb.y > 440 && r.gravDir === -1))
              ) {
                triggerFlip(r);
              }
            }
          } else if (padFlipTriggerRef.current[r.id] || r.flipQueued) {
            padFlipTriggerRef.current[r.id] = false;
            r.flipQueued = false;
            triggerFlip(r);
          }

          // Vertical gravity acceleration
          r.vy += r.gravDir * 2450 * dt;
          r.y += r.vy * dt;

          if (r.y >= FLOOR_Y - 22) {
            r.y = FLOOR_Y - 22;
            r.vy = 0;
            if (!r.grounded && r.gravDir === 1) {
              r.grounded = true;
              spawnBurst(r.x, FLOOR_Y - 4, r.color, 6);
            }
          } else if (r.y <= CEILING_Y + 22) {
            r.y = CEILING_Y + 22;
            r.vy = 0;
            if (!r.grounded && r.gravDir === -1) {
              r.grounded = true;
              spawnBurst(r.x, CEILING_Y + 4, r.color, 6);
            }
          } else {
            r.grounded = false;
          }

          r.scarfTrail.push({ x: r.x - 10, y: r.y });
          if (r.scarfTrail.length > 10) r.scarfTrail.shift();
          for (const pt of r.scarfTrail) pt.x -= tunnelSpeed * dt * 0.45;

          // Distance survival points
          r.score += Math.round(dt * 12 * (overdrive ? 2 : 1));

          // Orb pickup check
          for (const o of orbs) {
            if (o.collectedBy.has(r.id)) continue;
            if (Math.hypot(o.x - r.x, o.y - r.y) < o.r + 22) {
              o.collectedBy.add(r.id);
              r.orbsCollected += 1;
              r.combo = Math.min(6, r.combo + 1);
              r.bestCombo = Math.max(r.bestCombo, r.combo);
              const pts = (o.golden ? 20 : 10) * r.combo * (overdrive ? 2 : 1);
              r.score += pts;
              spawnBurst(o.x, o.y, o.golden ? '#FDE047' : r.color, 18);
              callouts.push({
                x: r.x,
                y: r.y - 34 * r.gravDir,
                text: `+${pts}${r.combo >= 2 ? ` x${r.combo}!` : ''}`,
                color: o.golden ? '#FDE047' : r.color,
                life: 0.75,
              });
              soundEngine.playOrbEat(o.golden ? 'gold' : 'pearl');
            }
          }

          // Hazard collision check
          if (r.invulnTimer <= 0) {
            for (const hz of hazards) {
              let hit = false;
              if (hz.side === 'saw') {
                hit = Math.hypot(hz.x - r.x, hz.y - r.y) < hz.w * 0.42 + 14;
              } else if (hz.side === 'floor') {
                hit =
                  Math.abs(hz.x - r.x) < hz.w * 0.34 + 10 &&
                  r.y + 18 > FLOOR_Y - hz.h + 8;
              } else {
                hit =
                  Math.abs(hz.x - r.x) < hz.w * 0.34 + 10 &&
                  r.y - 18 < CEILING_Y + hz.h - 8;
              }
              if (hit) {
                r.invulnTimer = 1.05;
                r.combo = 1;
                r.score = Math.max(0, r.score - 15);
                spawnBurst(r.x, r.y, '#EF4444', 22);
                callouts.push({
                  x: r.x,
                  y: r.y - 32 * r.gravDir,
                  text: 'SHIELD HIT -15!',
                  color: '#FB7185',
                  life: 0.85,
                });
                soundEngine.playBombHit();
                break;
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
        sw.r += 160 * dt;
        sw.life -= dt;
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

      const overdrive = remaining <= 10 && countdownTimer <= 0;
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: overdrive ? '#230624' : '#090418',
        mid: overdrive ? '#320B3B' : '#190B36',
        bottom: overdrive ? '#18072E' : '#07122B',
      });
      drawConduitBackground(stage, overdrive);

      for (const hz of hazards) drawCrystalHazard(hz);

      for (const o of orbs) {
        const pulse = (1 + Math.sin(elapsed * 8 + o.id) * 0.12) * 1.24;
        ctx.save();
        ctx.translate(o.x, o.y);
        ctx.scale(pulse, pulse);
        const og = ctx.createRadialGradient(-4, -4, 2, 0, 0, o.r);
        og.addColorStop(0, '#FFFFFF');
        og.addColorStop(0.45, o.golden ? '#FACC15' : '#38BDF8');
        og.addColorStop(1, o.golden ? '#B45309' : '#1D4ED8');
        ctx.fillStyle = og;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, o.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const r of runners) drawCyberRunner(r);

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090418';
        ctx.lineWidth = 4;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      if (overdrive && !finished) {
        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE047';
        ctx.fillText('⚡ HYPER OVERDRIVE · 2X POINTS! ⚡', ARENA_W / 2, 46);
        ctx.restore();
      }

      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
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
        if (k === ' ' || k === 'w') padFlipTriggerRef.current[1] = true;
        if (k === 'enter' || k === 'arrowup') padFlipTriggerRef.current[2] = true;
        if (k === 'u' || k === 'i') padFlipTriggerRef.current[3] = true;
        if (k === 'r' || k === 't') padFlipTriggerRef.current[4] = true;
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
    padFlipTriggerRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudRunners.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} flip gravity`}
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
          <Zap className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1">
          <Hand className="h-3 w-3" aria-hidden="true" />
          Flip!
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Gravity Run"
        subtitle="Tap corner / Space to flip gravity · Chain chrono-orbs & survive the 2X Overdrive!"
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
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-purple-500/45 bg-[#141824] text-purple-200'
              }`}
            >
              <Timer className="h-3 w-3 text-purple-300" />
              {timeLeft}s
            </span>
            {hudRunners.map((r) => (
              <div
                key={r.id}
                className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                style={{ borderColor: r.color }}
              >
                <span
                  className={`player-badge-round p${r.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: r.id === 4 ? '#422006' : r.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {r.isAi ? 'AI' : `P${r.id}`}
                </span>
                <span>{r.score}</span>
                {r.combo >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(168,85,247,0.85)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderRoundCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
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
          gameTitle="Gravity Run"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Gravity Run"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
