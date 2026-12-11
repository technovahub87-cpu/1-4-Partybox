import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface RatRunner {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  yOffset: number;
  laneY: number;
  speed: number;
  stridePhase: number;
  stunTimer: number;
  boostTimer: number;
  heatsWon: number;
  score: number;
  wedgesEaten: number;
  aiTapTimer: number;
}

interface LaneItem {
  id: number;
  kind: 'wedge' | 'trap';
  laneIdx: number;
  x: number;
  yOffset: number;
  triggered: boolean;
}

interface CellarParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
}

interface RatCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;
const START_X = 118;
const FINISH_X = 915;

export const RatRaceGame: React.FC<ActiveGameProps> = ({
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
  const [countdownText, setCountdownText] = useState('3');
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [heatNumber, setHeatNumber] = useState(1);
  const [hudPlayers, setHudPlayers] = useState<RatRunner[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerYRef = useRef<Record<number, number>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const tapQueueRef = useRef<Record<number, number>>({});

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
    setHeatNumber(1);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const total = playerCount === 1 ? 2 : playerCount;
    const laneSpacing = total === 2 ? 175 : total === 3 ? 132 : 104;
    const topStart = ARENA_H / 2 - ((total - 1) * laneSpacing) / 2 + 12;

    const players: RatRunner[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: START_X,
        yOffset: 0,
        laneY: topStart + idx * laneSpacing,
        speed: 0,
        stridePhase: idx * 1.2,
        stunTimer: 0,
        boostTimer: 0,
        heatsWon: 0,
        score: 0,
        wedgesEaten: 0,
        aiTapTimer: 0.16,
      };
    });

    let itemId = 1;
    const items: LaneItem[] = [];
    const particles: CellarParticle[] = [];
    const callouts: RatCallout[] = [];
    let currentHeat = 1;

    const populateHeatItems = () => {
      items.length = 0;
      for (let laneIdx = 0; laneIdx < players.length; laneIdx++) {
        // 3 traps and 3 cheese wedges spaced along each lane
        for (let k = 0; k < 5; k++) {
          const x = 250 + k * 135 + (Math.random() - 0.5) * 32;
          const isTrap = k % 2 === 1;
          items.push({
            id: itemId++,
            kind: isTrap ? 'trap' : 'wedge',
            laneIdx,
            x,
            yOffset: (Math.random() < 0.5 ? -1 : 1) * (14 + Math.random() * 14),
            triggered: false,
          });
        }
      }
    };
    populateHeatItems();

    const addBurst = (x: number, y: number, color: string, count = 10) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 90) particles.shift();
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const s = 55 + Math.random() * 135;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          r: 2.5 + Math.random() * 3.5,
          color,
          life: 0.4 + Math.random() * 0.25,
          maxLife: 0.65,
        });
      }
    };

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p })));
      setHeatNumber(currentHeat);
    };
    syncHud();

    let lastCountdown = 3;
    let countdownRemaining = 2.6;
    let timeRemaining = MATCH_DURATION;
    let hudTimer = 0;
    let frenzyAnnounced = false;
    let finished = false;
    let rafId = 0;
    let prevTime = performance.now();

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      // Add final partial progress points (0..45)
      players.forEach((p) => {
        const pct = Math.max(0, Math.round(((p.x - START_X) / (FINISH_X - START_X)) * 45));
        p.score += pct;
      });

      if (selectedMode === '2v2') {
        const teamA = players
          .filter((p) => p.id === 1 || p.id === 3)
          .reduce((acc, p) => acc + p.score, 0);
        const teamB = players
          .filter((p) => p.id === 2 || p.id === 4)
          .reduce((acc, p) => acc + p.score, 0);
        const teamAWins = teamA > teamB;
        const tie = teamA === teamB;
        const winningHumanIds = tie
          ? players.filter((p) => !p.isAi).map((p) => p.id)
          : players
              .filter((p) => !p.isAi && (teamAWins ? p.id === 1 || p.id === 3 : p.id === 2 || p.id === 4))
              .map((p) => p.id);

        const matchRes: MatchResult = {
          headline: tie ? 'Cellar Sprint Tie!' : teamAWins ? 'Team P1 & P3 Claim the Cheese!' : 'Team P2 & P4 Claim the Cheese!',
          subline: `Team A: ${teamA} pts · Team B: ${teamB} pts`,
          highlights: players.map((p) => `${p.name}: ${p.heatsWon} heats won, ${p.wedgesEaten} wedges`),
          winningHumanIds,
          entries: players.map((p) => ({
            slotId: p.id,
            name: p.name,
            isAi: p.isAi,
            colorHex: p.color,
            scoreLabel: `${p.score} pts`,
            numericScore: p.score,
            isWinner: tie ? true : teamAWins ? p.id === 1 || p.id === 3 : p.id === 2 || p.id === 4,
          })),
        };
        soundEngine.playVictory();
        setResult(matchRes);
        onMatchComplete(matchRes);
        return;
      }

      const sorted = [...players].sort((a, b) => b.score - a.score);
      const topScore = sorted[0]?.score ?? 0;
      const winners = sorted.filter((p) => p.score === topScore);
      const tie = winners.length > 1;
      const winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);

      const matchRes: MatchResult = {
        headline: tie ? 'Photo Finish Cheese Tie!' : `${winners[0].name} Wins the Cheese Wheel!`,
        subline: tie
          ? `${winners.map((w) => w.name).join(' & ')} tied at ${topScore} pts!`
          : `Won ${winners[0].heatsWon} cheese sprints for ${topScore} pts!`,
        highlights: sorted.map((p) => `${p.name}: ${p.score} pts (${p.heatsWon} heats)`),
        winningHumanIds,
        entries: sorted.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} pts`,
          numericScore: p.score,
          isWinner: p.score === topScore,
        })),
      };
      soundEngine.playVictory();
      setResult(matchRes);
      onMatchComplete(matchRes);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      keysHeldRef.current.add(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
        tapQueueRef.current[1] = (tapQueueRef.current[1] ?? 0) + 1;
      } else if (e.code === 'Enter') {
        if (playerCount === 1) tapQueueRef.current[1] = (tapQueueRef.current[1] ?? 0) + 1;
        else tapQueueRef.current[2] = (tapQueueRef.current[2] ?? 0) + 1;
      } else if (e.code === 'KeyU') {
        tapQueueRef.current[3] = (tapQueueRef.current[3] ?? 0) + 1;
      } else if (e.code === 'KeyR') {
        tapQueueRef.current[4] = (tapQueueRef.current[4] ?? 0) + 1;
      } else if (e.code === 'Escape') {
        togglePause();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keysHeldRef.current.delete(e.code);

    const onCanvasDown = () => {
      if (playerCount === 1) {
        tapQueueRef.current[1] = (tapQueueRef.current[1] ?? 0) + 1;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointerdown', onCanvasDown);

    const drawGiantCheeseWheel = (nowSec: number) => {
      const cx = FINISH_X + 46;
      const cy = ARENA_H / 2 + 10;
      const pulse = 1.16 + Math.sin(nowSec * 3.5) * 0.04;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(pulse, pulse);

      // Golden aroma aura
      const aura = ctx.createRadialGradient(0, 0, 20, 0, 0, 125);
      aura.addColorStop(0, 'rgba(250,204,21,0.45)');
      aura.addColorStop(1, 'rgba(250,204,21,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 125, 0, Math.PI * 2);
      ctx.fill();

      // 3D Cheese wheel side rind
      ctx.fillStyle = '#B45309';
      ctx.beginPath();
      ctx.ellipse(0, 14, 58, 72, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cheese face
      const cGrad = ctx.createRadialGradient(-16, -24, 8, 0, 0, 72);
      cGrad.addColorStop(0, '#FEF9C3');
      cGrad.addColorStop(0.55, '#FACC15');
      cGrad.addColorStop(1, '#CA8A04');
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 58, 70, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Swiss holes
      [
        { x: -18, y: -26, r: 10 },
        { x: 16, y: -12, r: 13 },
        { x: -12, y: 18, r: 12 },
        { x: 18, y: 28, r: 8 },
        { x: -28, y: 2, r: 7 },
      ].forEach((h) => {
        ctx.fillStyle = '#A16207';
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#EAB308';
        ctx.beginPath();
        ctx.arc(h.x + 1.5, h.y + 1.5, h.r * 0.72, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.restore();
    };

    const drawRat = (p: RatRunner, nowSec: number) => {
      const py = p.laneY + p.yOffset;
      ctx.save();
      ctx.translate(p.x, py);
      ctx.scale(1.25, 1.25);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(0, 14, 24, 10, 0, 0, Math.PI * 2);
      ctx.fill();

      // Wavy pink tail
      const wag = Math.sin(p.stridePhase * 1.4 + nowSec * 6) * 7;
      ctx.strokeStyle = '#FDA4AF';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-20, 2);
      ctx.quadraticCurveTo(-34, wag, -46, -wag * 0.6);
      ctx.stroke();

      // Scurrying feet
      const stride = Math.sin(p.stridePhase) * 6;
      ctx.fillStyle = '#FECDD3';
      ctx.beginPath();
      ctx.ellipse(-10 - stride, 13, 6, 3.5, 0, 0, Math.PI * 2);
      ctx.ellipse(10 + stride, 13, 6, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Plump mouse body
      const furGrad = ctx.createRadialGradient(-4, -8, 4, 0, 0, 26);
      furGrad.addColorStop(0, '#F8FAFC');
      furGrad.addColorStop(0.55, '#CBD5E1');
      furGrad.addColorStop(1, '#64748B');
      ctx.fillStyle = furGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 15, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Colored team scarf/racing harness
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(-8, -13, 12, 26, 6);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Big round ears with pink insides
      [-10, 8].forEach((ey, i) => {
        ctx.fillStyle = '#94A3B8';
        ctx.beginPath();
        ctx.arc(8 + i * 3, -12 + (i === 0 ? -2 : 2), 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FDA4AF';
        ctx.beginPath();
        ctx.arc(8 + i * 3, -12 + (i === 0 ? -2 : 2), 5.2, 0, Math.PI * 2);
        ctx.fill();
      });

      // Eye + Pink Nose + Whiskers
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(16, -4, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(17, -5, 1.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.arc(25, 1, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.1;
      [-4, 4].forEach((wy) => {
        ctx.beginPath();
        ctx.moveTo(22, 1);
        ctx.lineTo(31, wy);
        ctx.stroke();
      });

      // Player Tag
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(-16, -38, 32, 15, 7.5);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = p.id === 4 ? '#422006' : p.id === 3 ? '#052E16' : '#FFFFFF';
      ctx.font = '800 10px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, 0, -30.5);

      ctx.restore();
    };

    const renderScene = (nowSec: number) => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#2D170B');

      // Cellar Wood Background
      const bg = ctx.createLinearGradient(0, stage.visibleTop, 0, stage.visibleBottom);
      bg.addColorStop(0, '#3D2212');
      bg.addColorStop(0.5, '#59331B');
      bg.addColorStop(1, '#2D170B');
      ctx.fillStyle = bg;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Wood Planks
      ctx.strokeStyle = 'rgba(28, 14, 6, 0.45)';
      ctx.lineWidth = 2;
      const startPlankY = Math.floor(stage.visibleTop / 54) * 54 + 55;
      for (let y = startPlankY; y < stage.visibleBottom; y += 54) {
        ctx.beginPath();
        ctx.moveTo(stage.visibleLeft, y);
        ctx.lineTo(stage.visibleRight, y);
        ctx.stroke();
      }

      // Cozy Cellar Brick Header Trim
      ctx.fillStyle = '#451A03';
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, 44 - stage.visibleTop);
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, 44);
      ctx.lineTo(stage.visibleRight, 44);
      ctx.stroke();

      // Track Lanes & Finish Checkered Ribbon
      players.forEach((p) => {
        ctx.fillStyle = 'rgba(255,247,237,0.06)';
        ctx.beginPath();
        ctx.roundRect(75, p.laneY - 38, FINISH_X - 65, 76, 16);
        ctx.fill();
        ctx.strokeStyle = `${p.color}55`;
        ctx.lineWidth = 2;
        ctx.stroke();
      });

      // Finish line strip
      for (let row = 0; row < 24; row++) {
        ctx.fillStyle = row % 2 === 0 ? '#FFFFFF' : '#0F172A';
        ctx.beginPath();
        ctx.roundRect(FINISH_X - 6, 56 + row * 21, 14, 21, 2);
        ctx.fill();
      }

      drawGiantCheeseWheel(nowSec);

      // Lane Items (Cheese Wedges & Spring Traps)
      items.forEach((it) => {
        if (it.triggered) return;
        const runner = players[it.laneIdx];
        if (!runner) return;
        const iy = runner.laneY + it.yOffset;
        ctx.save();
        ctx.translate(it.x, iy);
        if (it.kind === 'wedge') {
          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.moveTo(-14, 9);
          ctx.lineTo(14, 9);
          ctx.lineTo(0, -13);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#FEF9C3';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fillStyle = '#CA8A04';
          ctx.beginPath();
          ctx.arc(-2, 3, 2.8, 0, Math.PI * 2);
          ctx.arc(5, 5, 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Spring Snap Trap
          ctx.fillStyle = '#92400E';
          ctx.beginPath();
          ctx.roundRect(-15, -10, 30, 20, 4);
          ctx.fill();
          ctx.strokeStyle = '#CBD5E1';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.roundRect(-12, -7, 24, 14, 3);
          ctx.stroke();
          ctx.fillStyle = '#F59E0B';
          ctx.beginPath();
          ctx.arc(0, 0, 4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });

      players.forEach((p) => drawRat(p, nowSec));

      particles.forEach((pt) => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      callouts.forEach((c) => {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 18px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(2,6,23,0.85)';
        ctx.lineWidth = 4;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      });

      endFullStage(ctx);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - prevTime) / 1000);
      prevTime = now;
      const nowSec = now / 1000;

      if (!isPausedRef.current && !finished) {
        if (countdownRemaining > 0) {
          countdownRemaining -= dt;
          const step = Math.ceil(countdownRemaining / 0.85);
          if (step !== lastCountdown && step > 0) {
            lastCountdown = step;
            soundEngine.playClick();
          }
          setCountdownText(countdownRemaining <= 0.4 ? 'SCURRY!' : step > 0 ? String(step) : 'SCURRY!');
          if (countdownRemaining <= 0) {
            setCountdownText('');
            soundEngine.playStartGame();
          }
        } else {
          timeRemaining = Math.max(0, timeRemaining - dt);
          const isFinalTen = timeRemaining <= 10;

          if (isFinalTen && !frenzyAnnounced) {
            frenzyAnnounced = true;
            soundEngine.playPowerUp();
            if (callouts.length >= 14) callouts.shift();
            callouts.push({
              x: ARENA_W / 2,
              y: ARENA_H / 2 - 20,
              vy: -24,
              text: 'CHEESE FRENZY · 2X WIN!',
              color: '#FDE047',
              life: 1.8,
            });
          }

          const keys = keysHeldRef.current;
          let heatWinnerIdx = -1;

          players.forEach((p, laneIdx) => {
            p.stunTimer = Math.max(0, p.stunTimer - dt);
            p.boostTimer = Math.max(0, p.boostTimer - dt);

            let steerY = 0;
            if (p.isAi) {
              p.aiTapTimer -= dt;
              if (p.aiTapTimer <= 0 && p.stunTimer <= 0) {
                p.aiTapTimer = 0.145 + Math.random() * 0.065;
                p.speed = Math.min(350, p.speed + 74);
              }
              // Look ahead for trap or wedge in lane
              const ahead = items.find(
                (it) => it.laneIdx === laneIdx && !it.triggered && it.x > p.x && it.x < p.x + 155
              );
              if (ahead) {
                if (ahead.kind === 'trap') {
                  steerY = ahead.yOffset > 0 ? -1 : 1;
                } else {
                  steerY = Math.sign(ahead.yOffset - p.yOffset);
                }
              }
            } else {
              const taps = tapQueueRef.current[p.id] ?? 0;
              if (taps > 0 && p.stunTimer <= 0) {
                tapQueueRef.current[p.id] = 0;
                p.speed = Math.min(390, p.speed + taps * 78);
                soundEngine.playRatScurry();
                addBurst(p.x - 18, p.laneY + p.yOffset + 10, '#FDE68A', 4);
              } else {
                tapQueueRef.current[p.id] = 0;
              }

              steerY += padSteerYRef.current[p.id] ?? 0;
              if (p.id === 1) {
                if (keys.has('KeyW') || (playerCount === 1 && keys.has('ArrowUp'))) steerY -= 1;
                if (keys.has('KeyS') || (playerCount === 1 && keys.has('ArrowDown'))) steerY += 1;
              } else if (p.id === 2) {
                if (keys.has('ArrowUp')) steerY -= 1;
                if (keys.has('ArrowDown')) steerY += 1;
              } else if (p.id === 3) {
                if (keys.has('KeyI')) steerY -= 1;
                if (keys.has('KeyK')) steerY += 1;
              } else if (p.id === 4) {
                if (keys.has('KeyT')) steerY -= 1;
                if (keys.has('KeyG')) steerY += 1;
              }
            }

            if (p.stunTimer > 0) {
              p.speed = 0;
            } else {
              const boostBonus = p.boostTimer > 0 ? 135 : 0;
              p.x += (p.speed + boostBonus) * dt;
              p.speed = Math.max(0, p.speed - 255 * dt);
              p.yOffset = Math.max(-28, Math.min(28, p.yOffset + steerY * 145 * dt));
              p.stridePhase += dt * (4 + p.speed * 0.06);
            }

            // Lane items check
            for (const it of items) {
              if (it.laneIdx !== laneIdx || it.triggered) continue;
              if (Math.abs(it.x - p.x) < 26 && Math.abs(it.yOffset - p.yOffset) < 22) {
                it.triggered = true;
                if (it.kind === 'wedge') {
                  p.boostTimer = 1.4;
                  p.wedgesEaten += 1;
                  p.score += 15;
                  soundEngine.playCheeseCrunch();
                  addBurst(it.x, p.laneY + it.yOffset, '#FACC15', 10);
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: p.x,
                    y: p.laneY + p.yOffset - 22,
                    vy: -32,
                    text: '+15 TURBO!',
                    color: '#FEF08A',
                    life: 0.85,
                  });
                } else {
                  p.stunTimer = 0.65;
                  p.x = Math.max(START_X, p.x - 42);
                  soundEngine.playRimBounce();
                  addBurst(it.x, p.laneY + it.yOffset, '#FB7185', 10);
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: p.x,
                    y: p.laneY + p.yOffset - 22,
                    vy: -32,
                    text: 'SNAP!',
                    color: '#FB7185',
                    life: 0.85,
                  });
                }
              }
            }

            if (p.x >= FINISH_X && heatWinnerIdx === -1) {
              heatWinnerIdx = laneIdx;
            }
          });

          const heatWinner = heatWinnerIdx >= 0 ? players[heatWinnerIdx] : null;
          if (heatWinner) {
            const winPts = isFinalTen ? 200 : 100;
            heatWinner.score += winPts;
            heatWinner.heatsWon += 1;
            soundEngine.playCheeseCrunch();
            addBurst(FINISH_X, heatWinner.laneY, '#FDE047', 22);
            if (callouts.length >= 14) callouts.shift();
            callouts.push({
              x: ARENA_W / 2,
              y: ARENA_H / 2 - 24,
              vy: -26,
              text: `${heatWinner.name} WINS HEAT ${currentHeat}! +${winPts}`,
              color: '#FDE047',
              life: 1.5,
            });
            currentHeat += 1;
            players.forEach((pl) => {
              pl.x = START_X;
              pl.yOffset = 0;
              pl.speed = 0;
              pl.stunTimer = 0;
            });
            populateHeatItems();
          }

          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.life -= dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            if (pt.life <= 0) particles.splice(i, 1);
          }
          for (let i = callouts.length - 1; i >= 0; i--) {
            const c = callouts[i];
            c.life -= dt;
            c.y += c.vy * dt;
            if (c.life <= 0) callouts.splice(i, 1);
          }

          hudTimer += dt;
          if (hudTimer >= 0.12) {
            hudTimer = 0;
            setTimeLeft(Math.ceil(timeRemaining));
            syncHud();
          }

          if (timeRemaining <= 0) {
            setTimeLeft(0);
            finalizeMatch();
          }
        }
      }

      renderScene(nowSec);
      if (!finished) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onCanvasDown);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerYRef.current[slotId] = 0;
    tapQueueRef.current[slotId] = (tapQueueRef.current[slotId] ?? 0) + 1;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerYRef.current[slotId] = Math.max(-1, Math.min(1, (e.clientY - origin.y) / 40));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerYRef.current[slotId] = 0;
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
        aria-label={`${slot.label} scurry and weave`}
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
          <Award className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold opacity-95 tabular-nums">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Rat Race"
        subtitle="Rapid-tap corner / Space to scurry · Tilt up/down to scoop cheese wedges & dodge traps!"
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
                  : 'border-amber-400/50 bg-[#141824] text-amber-200'
              }`}
            >
              <Timer className="h-3 w-3 text-amber-300" />
              H{heatNumber} · {timeLeft}s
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
                {p.heatsWon > 0 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(245,158,11,0.85)]">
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
          gameTitle="Rat Race"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Rat Race"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
