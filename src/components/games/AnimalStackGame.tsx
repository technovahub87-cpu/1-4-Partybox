import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Layers, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type CritterKind = 'panda' | 'fox' | 'frog' | 'lion' | 'elephant' | 'koala';

interface StackedCritter {
  kind: CritterKind;
  offsetX: number; // relative to pedestal center
  width: number;
  height: number;
  squash: number; // 0..1 bounce on landing
  happyTimer: number;
}

interface FallingCritter {
  kind: CritterKind;
  x: number;
  y: number;
  vy: number;
  width: number;
  height: number;
}

interface TumbledCritter {
  kind: CritterKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  width: number;
  height: number;
  life: number;
}

interface StackPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  laneX: number;
  tower: StackedCritter[];
  swayPhase: number;
  swayAmp: number;
  cameraY: number;
  cranePhase: number;
  craneSpeed: number;
  nextKind: CritterKind;
  falling: FallingCritter | null;
  score: number;
  combo: number;
  bestHeight: number;
  cooldown: number;
  aiTargetOffset: number;
}

interface SparkleFX {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

const ARENA_W = 840;
const ARENA_H = 720;
const MATCH_DURATION = 45;
const BASE_GROUND_Y = 588;
const CRITTER_KINDS: CritterKind[] = ['lion', 'frog', 'panda', 'fox', 'elephant', 'koala'];

export const AnimalStackGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<StackPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padDropTriggerRef = useRef<Record<number, boolean>>({});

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
    const laneSpacing = ARENA_W / (total + 0.5);

    const players: StackPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const laneX =
        total === 2
          ? idx === 0
            ? 245
            : 595
          : total === 3
            ? 165 + idx * 245
            : 120 + idx * 200;
      void laneSpacing;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        laneX,
        tower: [
          {
            kind: 'lion',
            offsetX: 0,
            width: total >= 4 ? 104 : 132,
            height: 58,
            squash: 0,
            happyTimer: 0,
          },
        ],
        swayPhase: idx * 1.2,
        swayAmp: 0,
        cameraY: 0,
        cranePhase: idx * 0.9,
        craneSpeed: 2.3,
        nextKind: CRITTER_KINDS[(idx + 1) % CRITTER_KINDS.length],
        falling: null,
        score: 0,
        combo: 0,
        bestHeight: 1,
        cooldown: 0,
        aiTargetOffset: (Math.random() - 0.5) * 16,
      };
    });

    const tumbled: TumbledCritter[] = [];
    const sparkles: SparkleFX[] = [];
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

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p, tower: [...p.tower] })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        if (sparkles.length >= 90) sparkles.shift();
        const a = Math.random() * Math.PI * 2;
        const s = 60 + Math.random() * 190;
        sparkles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 40,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.45 + Math.random() * 0.35,
          size: 3 + Math.random() * 4,
        });
      }
    };

    const getTowerTopY = (p: StackPlayer) => {
      let y = BASE_GROUND_Y;
      for (const c of p.tower) y -= c.height - 4;
      return y;
    };

    const getCritterSwingX = (p: StackPlayer) => {
      const amp = total >= 4 ? 76 : 96;
      return p.laneX + Math.sin(p.cranePhase) * amp;
    };

    const drawCritter = (
      kind: CritterKind,
      cx: number,
      cy: number,
      w: number,
      h: number,
      squash: number,
      happy: boolean,
      worried: boolean
    ) => {
      const sx = 1 + squash * 0.16;
      const sy = 1 - squash * 0.14;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);

      const hw = w / 2;
      const hh = h / 2;

      // Soft bottom shadow
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(0, hh - 1, hw * 0.9, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      if (kind === 'panda') {
        // Round dark ears
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2;
        for (const ex of [-hw * 0.62, hw * 0.62]) {
          ctx.beginPath();
          ctx.arc(ex, -hh + 2, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        // Shaded cream body
        const g = ctx.createLinearGradient(0, -hh, 0, hh);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(1, '#E2E8F0');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, w, h, 16);
        ctx.fill();
        ctx.stroke();
        // Eye patches
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.ellipse(-hw * 0.34, -2, 8.5, 7, -0.2, 0, Math.PI * 2);
        ctx.ellipse(hw * 0.34, -2, 8.5, 7, 0.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'fox') {
        // Bushy tail peeking on side
        ctx.fillStyle = '#EA580C';
        ctx.strokeStyle = '#431407';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(hw + 4, 4, 11, 7, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Pointed fox ears
        for (const dir of [-1, 1]) {
          ctx.fillStyle = '#EA580C';
          ctx.beginPath();
          ctx.moveTo(dir * (hw * 0.72), -hh + 4);
          ctx.lineTo(dir * (hw * 0.48), -hh - 12);
          ctx.lineTo(dir * (hw * 0.22), -hh + 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        const g = ctx.createLinearGradient(0, -hh, 0, hh);
        g.addColorStop(0, '#FB923C');
        g.addColorStop(1, '#C2410C');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, w, h, 15);
        ctx.fill();
        ctx.stroke();
        // White muzzle cheeks
        ctx.fillStyle = '#FFF7ED';
        ctx.beginPath();
        ctx.ellipse(0, 7, hw * 0.54, 9, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'frog') {
        // Bulging top eye bumps
        ctx.fillStyle = '#22C55E';
        ctx.strokeStyle = '#064E3B';
        ctx.lineWidth = 2;
        for (const ex of [-hw * 0.42, hw * 0.42]) {
          ctx.beginPath();
          ctx.arc(ex, -hh + 2, 9.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        const g = ctx.createLinearGradient(0, -hh, 0, hh);
        g.addColorStop(0, '#4ADE80');
        g.addColorStop(1, '#15803D');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, w, h, 16);
        ctx.fill();
        ctx.stroke();
        // Mint belly patch
        ctx.fillStyle = '#DCFCE7';
        ctx.beginPath();
        ctx.ellipse(0, 8, hw * 0.58, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'lion') {
        // Fluffy scalloped mane rim
        ctx.fillStyle = '#B45309';
        ctx.strokeStyle = '#451A03';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-hw - 4, -hh - 3, w + 8, h + 6, 18);
        ctx.fill();
        ctx.stroke();
        const g = ctx.createLinearGradient(0, -hh, 0, hh);
        g.addColorStop(0, '#FDE047');
        g.addColorStop(1, '#F59E0B');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(-hw + 4, -hh + 3, w - 8, h - 6, 13);
        ctx.fill();
        ctx.fillStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.ellipse(0, 7, 13, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'elephant') {
        // Floppy shaded ears
        ctx.fillStyle = '#60A5FA';
        ctx.strokeStyle = '#1E3A8A';
        ctx.lineWidth = 2;
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(dir * (hw + 4), -2, 10, 14, dir * 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        const g = ctx.createLinearGradient(0, -hh, 0, hh);
        g.addColorStop(0, '#93C5FD');
        g.addColorStop(1, '#2563EB');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, w, h, 16);
        ctx.fill();
        ctx.stroke();
        // Curved trunk
        ctx.fillStyle = '#60A5FA';
        ctx.beginPath();
        ctx.roundRect(-5, 2, 10, 14, 5);
        ctx.fill();
        ctx.stroke();
      } else {
        // Koala with fluffy white-tufted round ears
        ctx.fillStyle = '#94A3B8';
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 2;
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(dir * (hw * 0.7), -hh + 5, 11, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#F8FAFC';
          ctx.beginPath();
          ctx.arc(dir * (hw * 0.7), -hh + 5, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#94A3B8';
        }
        const g = ctx.createLinearGradient(0, -hh, 0, hh);
        g.addColorStop(0, '#CBD5E1');
        g.addColorStop(1, '#64748B');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.roundRect(-hw, -hh, w, h, 16);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.ellipse(0, 3, 5.5, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glossy expressive eyes
      const eyeY = kind === 'frog' ? -hh + 2 : -3;
      const eyeSpread = kind === 'frog' ? hw * 0.42 : hw * 0.34;
      for (const dir of [-1, 1]) {
        ctx.fillStyle = kind === 'panda' ? '#FFFFFF' : '#0F172A';
        ctx.beginPath();
        ctx.arc(dir * eyeSpread, eyeY, worried ? 4.2 : 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(dir * eyeSpread - 1, eyeY - 1, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rosy cheeks + smile or worried expression
      if (happy) {
        ctx.fillStyle = 'rgba(251, 113, 133, 0.55)';
        ctx.beginPath();
        ctx.arc(-hw * 0.52, 4, 4.5, 0, Math.PI * 2);
        ctx.arc(hw * 0.52, 4, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      if (worried) {
        ctx.arc(0, 10, 5, Math.PI * 1.15, Math.PI * 1.85);
      } else {
        ctx.arc(0, 4, 5.5, 0.15, Math.PI - 0.15);
      }
      ctx.stroke();

      ctx.restore();
    };

    const drawCanopyBackground = (vLeft: number, vTop: number, vRight: number, vBottom: number) => {
      const avgCam = players.reduce((s, p) => s + p.cameraY, 0) / players.length;
      const skyShift = Math.min(1, avgCam / 420);
      const bg = ctx.createLinearGradient(0, vTop, 0, vBottom);
      bg.addColorStop(0, skyShift > 0.5 ? '#0C4A6E' : '#0B2E1E');
      bg.addColorStop(0.6, '#14532D');
      bg.addColorStop(1, '#052E16');
      ctx.fillStyle = bg;
      ctx.fillRect(vLeft, vTop, vRight - vLeft, vBottom - vTop);

      // Warm diagonal sunbeams
      ctx.save();
      const beam = ctx.createLinearGradient(120, vTop, 560, vBottom);
      beam.addColorStop(0, 'rgba(254, 240, 138, 0.16)');
      beam.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(60, vTop);
      ctx.lineTo(290, vTop);
      ctx.lineTo(680, vBottom);
      ctx.lineTo(360, vBottom);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Bamboo stalks behind lanes
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.16)';
      ctx.lineWidth = 12;
      for (const bx of [60, 210, 420, 630, 780]) {
        ctx.beginPath();
        ctx.moveTo(bx, vTop);
        ctx.lineTo(bx + Math.sin(elapsed * 0.7 + bx) * 6, vBottom);
        ctx.stroke();
      }

      // Soft drifting clouds in upper sky
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      for (let i = 0; i < 4; i++) {
        const cx = ((i * 250 + elapsed * 14) % (ARENA_W + 180)) - 90;
        const cy = Math.max(vTop + 70, 96) + (i % 2) * 58;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 52, 18, 0, 0, Math.PI * 2);
        ctx.ellipse(cx + 24, cy - 9, 32, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Lush Meadow Floor extending to bottom viewport edge
      ctx.fillStyle = '#15803D';
      ctx.fillRect(vLeft, BASE_GROUND_Y + 14, vRight - vLeft, vBottom - BASE_GROUND_Y);
      ctx.fillStyle = '#4ADE80';
      ctx.fillRect(vLeft, BASE_GROUND_Y + 14, vRight - vLeft, 6);
    };

    const triggerDrop = (p: StackPlayer) => {
      if (p.falling || p.cooldown > 0) return;
      const swingX = getCritterSwingX(p);
      const topY = getTowerTopY(p);
      const w = Math.max(68, (total >= 4 ? 104 : 132) - Math.min(24, p.tower.length * 1.4));
      const craneScreenY = Math.max(72, topY + p.cameraY - 190);
      p.falling = {
        kind: p.nextKind,
        x: swingX,
        y: craneScreenY - p.cameraY + 38,
        vy: 150,
        width: w,
        height: 58,
      };
      p.nextKind = CRITTER_KINDS[Math.floor(Math.random() * CRITTER_KINDS.length)];
      p.cooldown = 0.28;
      p.aiTargetOffset = (Math.random() - 0.5) * 18;
      soundEngine.playClick();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...players.map((p) => p.score));
      const winners = players.filter((p) => p.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Towers Above!` : 'Animal Stack Tie!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: StackPlayer) => p.score === topScore;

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
          headline = `2v2 Stack Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const matchResult: MatchResult = {
        headline,
        subline: 'Bamboo Canopy Animal Stack Championship complete.',
        winningHumanIds,
        entries: players.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} PTS · ${p.bestHeight} HIGH`,
          numericScore: p.score,
          isWinner: isTeamWinner(p),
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
          setCountdownText('STACK!');
          soundEngine.playCountdownTick(true);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);

        for (const p of players) {
          p.cooldown = Math.max(0, p.cooldown - dt);
          p.cranePhase += dt * (p.craneSpeed + Math.min(1.5, p.tower.length * 0.08));
          p.swayPhase += dt * (2.6 + Math.min(1.8, p.tower.length * 0.1));

          // Smooth camera rise as stack grows taller
          const targetCam = Math.max(0, p.tower.length * 36 - 180);
          p.cameraY += (targetCam - p.cameraY) * Math.min(1, dt * 4.2);

          for (const c of p.tower) {
            c.squash = Math.max(0, c.squash - dt * 4.5);
            c.happyTimer = Math.max(0, c.happyTimer - dt);
          }

          if (p.isAi) {
            const topCritter = p.tower[p.tower.length - 1];
            const swayShift = Math.sin(p.swayPhase) * p.swayAmp;
            const targetX = p.laneX + topCritter.offsetX + swayShift + p.aiTargetOffset;
            const swingX = getCritterSwingX(p);
            if (!p.falling && p.cooldown <= 0 && Math.abs(swingX - targetX) < 8) {
              triggerDrop(p);
            }
          } else {
            const k = keysHeldRef.current;
            const keyTriggered =
              (p.id === 1 && (k.has(' ') || k.has('w'))) ||
              (p.id === 2 && (k.has('enter') || k.has('arrowup'))) ||
              (p.id === 3 && (k.has('u') || k.has('i'))) ||
              (p.id === 4 && (k.has('r') || k.has('t')));

            if (padDropTriggerRef.current[p.id] || keyTriggered) {
              padDropTriggerRef.current[p.id] = false;
              triggerDrop(p);
            }
          }

          // Falling critter physics
          if (p.falling) {
            const f = p.falling;
            f.vy += 980 * dt;
            f.y += f.vy * dt;

            const topY = getTowerTopY(p);
            const targetLandY = topY - f.height / 2 + 4;
            if (f.y >= targetLandY) {
              const topCritter = p.tower[p.tower.length - 1];
              const swayShift = Math.sin(p.swayPhase) * p.swayAmp;
              const towerTopWorldX = p.laneX + topCritter.offsetX + swayShift;
              const dx = f.x - towerTopWorldX;
              const maxAllowed = (topCritter.width + f.width) * 0.37;

              if (Math.abs(dx) <= maxAllowed) {
                const isPerfect = Math.abs(dx) <= 10;
                const snappedOffset = isPerfect
                  ? topCritter.offsetX
                  : topCritter.offsetX + dx * 0.85;

                p.tower.push({
                  kind: f.kind,
                  offsetX: snappedOffset,
                  width: f.width,
                  height: f.height,
                  squash: 1,
                  happyTimer: isPerfect ? 1.1 : 0.4,
                });

                p.bestHeight = Math.max(p.bestHeight, p.tower.length);
                if (isPerfect) {
                  p.combo += 1;
                  p.swayAmp = Math.max(0, p.swayAmp * 0.65);
                  const pts = 3 + Math.min(4, p.combo);
                  p.score += pts;
                  spawnBurst(towerTopWorldX, targetLandY + p.cameraY, '#FDE047', 22);
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: p.laneX,
                    y: targetLandY + p.cameraY - 28,
                    text: p.combo >= 2 ? `PERFECT x${p.combo}! +${pts}` : `PERFECT! +${pts}`,
                    color: '#FDE047',
                    life: 0.95,
                  });
                  soundEngine.playCritterDrop(true);
                } else {
                  p.combo = 0;
                  p.swayAmp = Math.min(28, p.swayAmp + Math.abs(dx) * 0.25);
                  p.score += 2;
                  spawnBurst(f.x, targetLandY + p.cameraY, p.color, 12);
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: p.laneX,
                    y: targetLandY + p.cameraY - 24,
                    text: '+2 STACK!',
                    color: p.color,
                    life: 0.75,
                  });
                  soundEngine.playCritterDrop(false);
                }
                syncHud();
              } else {
                // Missed or leaned too far -> topple top 2 critters comically!
                p.combo = 0;
                if (tumbled.length >= 20) tumbled.shift();
                tumbled.push({
                  kind: f.kind,
                  x: f.x,
                  y: targetLandY + p.cameraY,
                  vx: dx > 0 ? 130 : -130,
                  vy: -140,
                  rot: 0,
                  vRot: dx > 0 ? 5 : -5,
                  width: f.width,
                  height: f.height,
                  life: 1.2,
                });
                if (p.tower.length > 2) {
                  const popped = p.tower.pop()!;
                  if (tumbled.length >= 20) tumbled.shift();
                  tumbled.push({
                    kind: popped.kind,
                    x: towerTopWorldX,
                    y: topY + p.cameraY,
                    vx: dx > 0 ? -90 : 90,
                    vy: -180,
                    rot: 0,
                    vRot: -4,
                    width: popped.width,
                    height: popped.height,
                    life: 1.2,
                  });
                }
                p.swayAmp = Math.max(0, p.swayAmp * 0.5);
                p.score = Math.max(0, p.score - 1);
                spawnBurst(towerTopWorldX, targetLandY + p.cameraY, '#FB7185', 18);
                if (callouts.length >= 14) callouts.shift();
                callouts.push({
                  x: p.laneX,
                  y: targetLandY + p.cameraY - 30,
                  text: 'WOBBLE TOPPLE!',
                  color: '#FB7185',
                  life: 0.9,
                });
                soundEngine.playTowerTopple();
                syncHud();
              }
              p.falling = null;
            }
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

      for (let i = tumbled.length - 1; i >= 0; i--) {
        const tb = tumbled[i];
        tb.x += tb.vx * dt;
        tb.y += tb.vy * dt;
        tb.vy += 680 * dt;
        tb.rot += tb.vRot * dt;
        tb.life -= dt;
        if (tb.life <= 0) tumbled.splice(i, 1);
      }

      for (let i = sparkles.length - 1; i >= 0; i--) {
        const sp = sparkles[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 220 * dt;
        sp.life -= dt;
        if (sp.life <= 0) sparkles.splice(i, 1);
      }

      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 28 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#0B2E1E',
        mid: '#14532D',
        bottom: '#052E16',
      });

      drawCanopyBackground(
        stage.visibleLeft - 20,
        stage.visibleTop - 20,
        stage.visibleRight + 20,
        stage.visibleBottom + 20
      );

      // Render each player's bamboo pedestal, stacked critter tower, and swinging crane
      for (const p of players) {
        const cam = p.cameraY;
        const groundScreenY = BASE_GROUND_Y + cam;

        // Carved wooden pedestal base (scrolls down as tower climbs)
        if (groundScreenY < stage.visibleBottom + 40) {
          const pedGrad = ctx.createLinearGradient(p.laneX - 78, 0, p.laneX + 78, 0);
          pedGrad.addColorStop(0, '#78350F');
          pedGrad.addColorStop(0.5, '#B45309');
          pedGrad.addColorStop(1, '#451A03');
          ctx.fillStyle = pedGrad;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.roundRect(p.laneX - 78, groundScreenY + 2, 156, 22, 7);
          ctx.fill();
          ctx.stroke();
        }

        // Draw stacked critters bottom-to-top with progressive sway
        let curY = BASE_GROUND_Y;
        const len = p.tower.length;
        for (let i = 0; i < len; i++) {
          const c = p.tower[i];
          const heightFrac = i / Math.max(1, len - 1);
          const swayX = Math.sin(p.swayPhase) * p.swayAmp * heightFrac;
          const cy = curY - c.height / 2 + cam;
          curY -= c.height - 4;
          if (cy > stage.visibleTop - 80 && cy < stage.visibleBottom + 80) {
            drawCritter(
              c.kind,
              p.laneX + c.offsetX + swayX,
              cy,
              c.width,
              c.height,
              c.squash,
              c.happyTimer > 0,
              p.swayAmp > 18 && i === len - 1
            );
          }
        }

        // Draw falling critter
        if (p.falling) {
          const f = p.falling;
          drawCritter(f.kind, f.x, f.y + cam, f.width, f.height, 0, false, false);
        }

        // Draw swinging crane + held critter
        const topWorldY = getTowerTopY(p);
        const craneY = Math.max(72, topWorldY + cam - 190);
        const swingX = getCritterSwingX(p);
        const nextW = Math.max(68, (total >= 4 ? 104 : 132) - Math.min(24, p.tower.length * 1.4));

        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(p.laneX, stage.visibleTop - 20);
        ctx.lineTo(swingX, craneY);
        ctx.stroke();

        // Crane claw clamp
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(swingX - 22, craneY - 8, 44, 15, 6);
        ctx.fill();
        ctx.stroke();

        if (!p.falling) {
          ctx.save();
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = 0.28;
          ctx.setLineDash([6, 7]);
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(swingX, craneY + 32);
          ctx.lineTo(swingX, Math.min(stage.visibleBottom, topWorldY + cam));
          ctx.stroke();
          ctx.restore();

          drawCritter(p.nextKind, swingX, craneY + 32, nextW, 58, 0, false, false);
        }

        // Lane Header Badge
        ctx.save();
        ctx.font = '800 15px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#052E16';
        ctx.beginPath();
        ctx.roundRect(p.laneX - 72, 12, 144, 30, 10);
        ctx.fill();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = '#FEF9C3';
        ctx.fillText(
          `${p.isAi ? 'AI' : `P${p.id}`} · ${p.tower.length} HIGH`,
          p.laneX,
          32
        );
        ctx.restore();
      }

      for (const tb of tumbled) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, tb.life * 1.3);
        ctx.translate(tb.x, tb.y);
        ctx.rotate(tb.rot);
        drawCritter(tb.kind, 0, 0, tb.width, tb.height, 0, false, true);
        ctx.restore();
      }

      for (const sp of sparkles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sp.life * 1.6);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 22px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#052E16';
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
    padDropTriggerRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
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
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} drop animal onto stack`}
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
          <Layers className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-1 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1 tabular-nums">
          <Hand className="h-3.5 w-3.5" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Animal Stack"
        subtitle="Tap corner / Space when the swinging critter lines up for golden PERFECT combos!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-amber-200 shadow-xs">
              <Timer className="h-3 w-3 text-amber-400" />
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
                {p.combo >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(251,191,36,0.85)]">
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
          gameTitle="Animal Stack"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Animal Stack"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
