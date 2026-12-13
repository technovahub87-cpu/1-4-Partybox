import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Calculator, Flame, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface QuizPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  selectedOption: number;
  lockTimer: number;
  score: number;
  correctCount: number;
  streak: number;
  maxStreak: number;
}

interface MathQuestion {
  prompt: string;
  answer: number;
  options: number[];
  correctIdx: number;
}

interface QuizParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
}

interface QuizBanner {
  text: string;
  color: string;
  timer: number;
}

const ARENA_W = 860;
const ARENA_H = 560;
const MATCH_DURATION = 48;
const FEVER_THRESHOLD = 10;

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 10;
  let padTop = 8;
  let padBot = cssW >= 640 ? 124 : 114;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 244);
    const wingH = Math.max(1, cssH - 16);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 122 : 114;
    const bandW = Math.max(1, cssW - 20);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 320 && sWing >= sBand) {
      padSide = cssW >= 640 ? 124 : 114;
      padTop = 8;
      padBot = 8;
    } else {
      padSide = 10;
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

function traceCushionPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  bow = 14
) {
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  const r = Math.min(28, w * 0.14, h * 0.24);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.quadraticCurveTo(cx, y - bow * 0.45, x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.quadraticCurveTo(x + w + bow * 0.35, cy, x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.quadraticCurveTo(cx, y + h + bow * 0.45, x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.quadraticCurveTo(x - bow * 0.35, cy, x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function generateMathQuestion(round: number): MathQuestion {
  const tier = Math.min(3, Math.floor(round / 4));
  const opRoll = Math.random();
  let a = 0;
  let b = 0;
  let answer = 0;
  let prompt = '';

  if (opRoll < 0.34) {
    a = 6 + Math.floor(Math.random() * (14 + tier * 10));
    b = 4 + Math.floor(Math.random() * (14 + tier * 10));
    answer = a + b;
    prompt = `${a} + ${b} = ?`;
  } else if (opRoll < 0.65) {
    b = 4 + Math.floor(Math.random() * (12 + tier * 7));
    answer = 3 + Math.floor(Math.random() * (14 + tier * 9));
    a = answer + b;
    prompt = `${a} - ${b} = ?`;
  } else if (opRoll < 0.85) {
    a = 2 + Math.floor(Math.random() * (7 + tier * 2));
    b = 2 + Math.floor(Math.random() * (8 + tier));
    answer = a * b;
    prompt = `${a} × ${b} = ?`;
  } else {
    b = 2 + Math.floor(Math.random() * (7 + tier));
    answer = 2 + Math.floor(Math.random() * (9 + tier * 2));
    a = b * answer;
    prompt = `${a} ÷ ${b} = ?`;
  }

  const distractors = new Set<number>([answer]);
  const offsets = [-10, -4, -3, -2, -1, 1, 2, 3, 4, 10];
  for (let i = offsets.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [offsets[i], offsets[j]] = [offsets[j], offsets[i]];
  }
  for (const delta of offsets) {
    if (distractors.size >= 4) break;
    const candidate = answer + delta;
    if (candidate >= 0) {
      distractors.add(candidate);
    }
  }
  for (let k = 1; k <= 12 && distractors.size < 4; k++) {
    distractors.add(answer + k);
  }

  const options = Array.from(distractors);
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  const correctIdx = options.indexOf(answer);

  return { prompt, answer, options, correctIdx };
}

export const MathQuizGame: React.FC<ActiveGameProps> = ({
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
  const [isFeverHud, setIsFeverHud] = useState(false);
  const [hudPlayers, setHudPlayers] = useState<QuizPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const moveQueueRef = useRef<Record<number, 'left' | 'right' | 'up' | 'down' | null>>({});
  const buzzQueueRef = useRef<Record<number, number | null>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number; moved: boolean } | null>>({});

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
    const players: QuizPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        selectedOption: idx % 4,
        lockTimer: 0,
        score: 0,
        correctCount: 0,
        streak: 0,
        maxStreak: 0,
      };
    });

    const cardRects = [
      { x: 64, y: 244, w: 344, h: 132, label: 'A', tint: '#0EA5E9' },
      { x: 452, y: 244, w: 344, h: 132, label: 'B', tint: '#8B5CF6' },
      { x: 64, y: 398, w: 344, h: 132, label: 'C', tint: '#F59E0B' },
      { x: 452, y: 398, w: 344, h: 132, label: 'D', tint: '#10B981' },
    ];

    let qNum = 1;
    let currentQ = generateMathQuestion(qNum);
    let questionAge = 0;
    let questionSolvedPause = 0;
    let aiThinkTimer = 1.35 + Math.random() * 0.65;
    let flashCardIdx = -1;
    let flashCardColor = '#10B981';
    let screenShake = 0;
    let elapsed = 0;
    const particles: QuizParticle[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; maxR: number; color: string; life: number }> = [];
    const banner: QuizBanner = { text: '', color: '#FDE047', timer: 0 };

    const addBurst = (x: number, y: number, color: string, count = 20) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 110) particles.shift();
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const s = 90 + Math.random() * 210;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          r: 3.5 + Math.random() * 4.5,
          color: i % 4 === 0 ? '#FFFFFF' : color,
          life: 0.45 + Math.random() * 0.3,
          maxLife: 0.75,
        });
      }
    };

    const spawnRing = (x: number, y: number, color: string, maxR = 115) => {
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({ x, y, r: 16, maxR, color, life: 0.35 });
    };

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();
    soundEngine.playCountdownTick(false);

    let lastCountdown = 3;
    let countdownRemaining = 2.0;
    let timeRemaining = MATCH_DURATION;
    let hudTimer = 0;
    let lightningAnnounced = false;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let prevTime = performance.now();

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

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
          headline: tie ? 'Brainiac Draw!' : teamAWins ? 'Team P1 & P3 Solve Fastest!' : 'Team P2 & P4 Solve Fastest!',
          subline: `Team A: ${teamA} pts · Team B: ${teamB} pts`,
          highlights: players.map((p) => `${p.name}: ${p.correctCount} solved (x${Math.max(1, p.maxStreak)} streak)`),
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
        headline: tie ? 'Genius Tie!' : `${winners[0].name} Wins Math Quiz!`,
        subline: tie
          ? `${winners.map((w) => w.name).join(' & ')} tied at ${topScore} pts!`
          : `Solved ${winners[0].correctCount} equations for ${topScore} pts!`,
        highlights: sorted.map((p) => `${p.name}: ${p.score} pts (${p.correctCount} solved)`),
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

    const submitBuzz = (p: QuizPlayer, chosenIdx: number, isFinalTen: boolean) => {
      if (p.lockTimer > 0 || questionSolvedPause > 0) return;
      p.selectedOption = chosenIdx;
      const box = cardRects[chosenIdx];
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;

      if (chosenIdx === currentQ.correctIdx) {
        p.streak += 1;
        if (p.streak > p.maxStreak) p.maxStreak = p.streak;
        p.correctCount += 1;
        const streakMult = Math.min(4, Math.max(1, p.streak));
        const speedBonus = questionAge <= 2.4 ? 10 : 0;
        const feverMult = isFinalTen ? 2 : 1;
        const pts = (25 + speedBonus) * streakMult * feverMult;
        p.score += pts;

        soundEngine.playMathCorrect(p.streak);
        if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
        addBurst(cx, cy, '#34D399', 24);
        spawnRing(cx, cy, '#4ADE80', 130);
        screenShake = Math.max(screenShake, 0.24);
        flashCardIdx = chosenIdx;
        flashCardColor = '#10B981';
        questionSolvedPause = 0.65;
        banner.text = `${p.name}: +${pts}${streakMult >= 2 ? ` · x${streakMult} STREAK!` : speedBonus > 0 ? ' · SPEED!' : '!'}`;
        banner.color = '#6EE7B7';
        banner.timer = 1.05;
      } else {
        p.streak = 0;
        p.lockTimer = 1.05;
        p.score = Math.max(0, p.score - 10);
        soundEngine.playMathWrong();
        addBurst(cx, cy, '#FB7185', 14);
        spawnRing(cx, cy, '#FB7185', 95);
        screenShake = Math.max(screenShake, 0.28);
        flashCardIdx = chosenIdx;
        flashCardColor = '#E11D48';
        banner.text = `${p.name}: -10 WRONG!`;
        banner.color = '#FDA4AF';
        banner.timer = 0.85;
      }
      syncHud();
    };

    const moveSelection = (p: QuizPlayer, dir: 'left' | 'right' | 'up' | 'down') => {
      let col = p.selectedOption % 2;
      let row = Math.floor(p.selectedOption / 2);
      if (dir === 'left' || dir === 'right') col = 1 - col;
      if (dir === 'up' || dir === 'down') row = 1 - row;
      p.selectedOption = row * 2 + col;
      soundEngine.playClick();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        togglePause();
        return;
      }

      if (playerCount === 1 && e.code.startsWith('Digit')) {
        const n = Number(e.code.replace('Digit', ''));
        if (n >= 1 && n <= 4) {
          buzzQueueRef.current[1] = n - 1;
          return;
        }
      }

      // P1 keys
      if (e.code === 'KeyA' || (playerCount === 1 && e.code === 'ArrowLeft')) moveQueueRef.current[1] = 'left';
      if (e.code === 'KeyD' || (playerCount === 1 && e.code === 'ArrowRight')) moveQueueRef.current[1] = 'right';
      if (e.code === 'KeyW' || (playerCount === 1 && e.code === 'ArrowUp')) moveQueueRef.current[1] = 'up';
      if (e.code === 'KeyS' || (playerCount === 1 && e.code === 'ArrowDown')) moveQueueRef.current[1] = 'down';
      if (e.code === 'Space') {
        e.preventDefault();
        buzzQueueRef.current[1] = -1;
      }

      // P2 keys
      if (playerCount > 1) {
        if (e.code === 'ArrowLeft') moveQueueRef.current[2] = 'left';
        if (e.code === 'ArrowRight') moveQueueRef.current[2] = 'right';
        if (e.code === 'ArrowUp') moveQueueRef.current[2] = 'up';
        if (e.code === 'ArrowDown') moveQueueRef.current[2] = 'down';
        if (e.code === 'Enter') buzzQueueRef.current[2] = -1;
      } else if (e.code === 'Enter') {
        buzzQueueRef.current[1] = -1;
      }

      // P3 keys
      if (e.code === 'KeyJ') moveQueueRef.current[3] = 'left';
      if (e.code === 'KeyL') moveQueueRef.current[3] = 'right';
      if (e.code === 'KeyI') moveQueueRef.current[3] = 'up';
      if (e.code === 'KeyK') moveQueueRef.current[3] = 'down';
      if (e.code === 'KeyU') buzzQueueRef.current[3] = -1;

      // P4 keys
      if (e.code === 'KeyF') moveQueueRef.current[4] = 'left';
      if (e.code === 'KeyH') moveQueueRef.current[4] = 'right';
      if (e.code === 'KeyT') moveQueueRef.current[4] = 'up';
      if (e.code === 'KeyG') moveQueueRef.current[4] = 'down';
      if (e.code === 'KeyR') buzzQueueRef.current[4] = -1;
    };

    const onCanvasDown = (e: PointerEvent) => {
      soundEngine.unlockNow();
      if (playerCount !== 1 || countdownRemaining > 0 || isPausedRef.current || finished) return;
      const rect = canvas.getBoundingClientRect();
      const safe = computeSafeStage(Math.max(1, rect.width), Math.max(1, rect.height), playerCount);
      const x = (e.clientX - rect.left - safe.offsetX) / safe.scaleView;
      const y = (e.clientY - rect.top - safe.offsetY) / safe.scaleView;
      cardRects.forEach((c, idx) => {
        if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) {
          buzzQueueRef.current[1] = idx;
        }
      });
    };

    window.addEventListener('keydown', onKeyDown);
    canvas.addEventListener('pointerdown', onCanvasDown);

    const renderScene = () => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isFinalTen = timeRemaining <= FEVER_THRESHOLD && countdownRemaining <= 0;

      // Full-Bleed Quiz Show Studio Background
      const bg = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.25,
        24,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.72
      );
      bg.addColorStop(0, isFinalTen ? '#3B1136' : '#0E4B41');
      bg.addColorStop(0.55, isFinalTen ? '#1D0928' : '#072826');
      bg.addColorStop(1, '#040914');
      ctx.fillStyle = bg;
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      // Animated Sweeping Stage Spotlight Beams
      ctx.save();
      for (let i = -2; i <= 2; i++) {
        const sway = Math.sin(elapsed * 1.4 + i) * cssW * 0.04;
        ctx.fillStyle = isFinalTen ? 'rgba(250, 204, 21, 0.055)' : 'rgba(52, 211, 153, 0.05)';
        ctx.beginPath();
        ctx.moveTo(cssW * 0.5 + i * 70, 0);
        ctx.lineTo(cssW * 0.5 + i * 210 + sway - 70, cssH);
        ctx.lineTo(cssW * 0.5 + i * 210 + sway + 70, cssH);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      const safe = computeSafeStage(cssW, cssH, playerCount);
      const shakeX = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 18 : 0;
      const shakeY = screenShake > 0 ? (Math.random() - 0.5) * screenShake * 18 : 0;

      ctx.save();
      ctx.translate(safe.offsetX + shakeX, safe.offsetY + shakeY);
      ctx.scale(safe.scaleView, safe.scaleView);

      // Sculpted Brass-Trimmed Game-Show Question Stage
      const boardX = 64;
      const boardY = 26;
      const boardW = ARENA_W - 128;
      const boardH = 186;

      // Drop Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      traceCushionPath(ctx, boardX - 4, boardY + 6, boardW + 8, boardH + 8, 16);
      ctx.fill();

      // Outer Wooden/Brass Bevel Frame
      const frameGrad = ctx.createLinearGradient(boardX, boardY, boardX, boardY + boardH);
      frameGrad.addColorStop(0, isFinalTen ? '#FACC15' : '#D97706');
      frameGrad.addColorStop(1, '#78350F');
      ctx.fillStyle = frameGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.5;
      traceCushionPath(ctx, boardX - 8, boardY - 8, boardW + 16, boardH + 16, 16);
      ctx.fill();
      ctx.stroke();

      // Inner Slate Board
      const boardGrad = ctx.createLinearGradient(boardX, boardY, boardX, boardY + boardH);
      boardGrad.addColorStop(0, '#065F46');
      boardGrad.addColorStop(1, '#022C22');
      ctx.fillStyle = boardGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.2;
      traceCushionPath(ctx, boardX, boardY, boardW, boardH, 14);
      ctx.fill();
      ctx.stroke();

      // Top Question Tag & Speed Bonus Progress Arc
      ctx.fillStyle = isFinalTen ? '#FDE047' : '#6EE7B7';
      ctx.font = '900 14px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        isFinalTen
          ? `QUESTION #${qNum} · LIGHTNING 2X POINTS!`
          : `QUESTION #${qNum} · FAST SOLVE +10 SPEED BONUS`,
        ARENA_W / 2,
        boardY + 30
      );

      // Equation Display with Bold Outline
      ctx.font = '900 62px Outfit, sans-serif';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 7;
      ctx.strokeText(currentQ.prompt, ARENA_W / 2, boardY + 104);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(currentQ.prompt, ARENA_W / 2, boardY + 104);

      // Speed Bonus Curved Ribbon Bar at bottom of slate
      const speedRatio = Math.max(0, 1 - questionAge / 2.4);
      if (speedRatio > 0) {
        ctx.strokeStyle = 'rgba(9, 5, 20, 0.65)';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ARENA_W * 0.5 - 150, boardY + boardH - 22);
        ctx.quadraticCurveTo(ARENA_W * 0.5, boardY + boardH - 16, ARENA_W * 0.5 + 150, boardY + boardH - 22);
        ctx.stroke();

        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(ARENA_W * 0.5 - 150, boardY + boardH - 22);
        ctx.quadraticCurveTo(
          ARENA_W * 0.5 - 150 + 150 * speedRatio,
          boardY + boardH - 18,
          ARENA_W * 0.5 - 150 + 300 * speedRatio,
          boardY + boardH - 22
        );
        ctx.stroke();
      }

      // Floating Feedback Pill
      if (banner.timer > 0 && banner.text) {
        ctx.save();
        ctx.fillStyle = '#090514';
        ctx.strokeStyle = banner.color;
        ctx.lineWidth = 3;
        traceCushionPath(ctx, ARENA_W / 2 - 210, boardY + boardH - 6, 420, 36, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = banner.color;
        ctx.font = '900 15px Outfit, sans-serif';
        ctx.fillText(banner.text, ARENA_W / 2, boardY + boardH + 12);
        ctx.restore();
      }

      // 4 Sculpted Answer Option Pads
      cardRects.forEach((c, idx) => {
        const isFlashed = flashCardIdx === idx && questionSolvedPause > 0;
        const targeting = players.filter((p) => !p.isAi && p.selectedOption === idx);

        // 3D Cushion Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        traceCushionPath(ctx, c.x, c.y + 7, c.w, c.h, 12);
        ctx.fill();

        const cardGrad = ctx.createLinearGradient(c.x, c.y, c.x, c.y + c.h);
        if (isFlashed) {
          cardGrad.addColorStop(0, flashCardColor);
          cardGrad.addColorStop(1, '#064E3B');
        } else {
          cardGrad.addColorStop(0, '#334155');
          cardGrad.addColorStop(0.55, '#1E293B');
          cardGrad.addColorStop(1, '#0F172A');
        }
        ctx.fillStyle = cardGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4.2;
        traceCushionPath(ctx, c.x, c.y, c.w, c.h, 12);
        ctx.fill();
        ctx.stroke();

        // Top gloss arc inside pad
        ctx.strokeStyle = 'rgba(255,255,255,0.16)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(c.x + 28, c.y + 10);
        ctx.quadraticCurveTo(c.x + c.w * 0.5, c.y + 2, c.x + c.w - 28, c.y + 10);
        ctx.stroke();

        // Player highlight rings around pad
        targeting.forEach((tp, tIdx) => {
          ctx.strokeStyle = tp.color;
          ctx.lineWidth = 4;
          traceCushionPath(
            ctx,
            c.x - 5 - tIdx * 5,
            c.y - 5 - tIdx * 5,
            c.w + 10 + tIdx * 10,
            c.h + 10 + tIdx * 10,
            14
          );
          ctx.stroke();
        });

        // Sculpted Option Letter Badge Circle (A/B/C/D)
        const bx = c.x + 48;
        const by = c.y + c.h * 0.5;
        ctx.fillStyle = c.tint;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(bx, by, 23, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 22px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(c.label, bx, by + 1);

        // Crisp Answer Number
        ctx.font = '900 50px Outfit, sans-serif';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 6;
        ctx.strokeText(String(currentQ.options[idx]), c.x + c.w * 0.5 + 20, c.y + c.h * 0.5 + 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(String(currentQ.options[idx]), c.x + c.w * 0.5 + 20, c.y + c.h * 0.5 + 2);

        // Targeting Player Chips along top-right edge
        targeting.forEach((tp, tIdx) => {
          const px = c.x + c.w - 28 - tIdx * 36;
          const py = c.y + 24;
          ctx.fillStyle = tp.color;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(px, py, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = tp.id === 4 ? '#422006' : tp.id === 3 ? '#052E16' : '#FFFFFF';
          ctx.font = '900 11px Outfit, sans-serif';
          ctx.fillText(`P${tp.id}`, px, py + 0.5);
        });
      });

      // Shockwaves & Particles
      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2.5);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - prevTime) / 1000);
      prevTime = now;

      if (!isPausedRef.current && !finished) {
        elapsed += dt;
        screenShake = Math.max(0, screenShake - dt * 2.4);

        if (countdownRemaining > 0) {
          countdownRemaining -= dt;
          const step = Math.ceil(countdownRemaining / 0.65);
          if (step !== lastCountdown && step > 0) {
            lastCountdown = step;
            soundEngine.playCountdownTick(false);
          }
          setCountdownText(countdownRemaining <= 0.3 ? 'SOLVE!' : step > 0 ? String(step) : 'SOLVE!');
          if (countdownRemaining <= 0) {
            setCountdownText('');
            soundEngine.playCountdownTick(true);
            if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 400);
          }
        } else {
          timeRemaining = Math.max(0, timeRemaining - dt);
          const isFinalTen = timeRemaining <= FEVER_THRESHOLD;
          questionAge += dt;

          if (isFinalTen && !lightningAnnounced) {
            lightningAnnounced = true;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            banner.text = 'LIGHTNING ROUND · 2X POINTS!';
            banner.color = '#FDE047';
            banner.timer = 1.9;
          }

          banner.timer = Math.max(0, banner.timer - dt);

          if (questionSolvedPause > 0) {
            questionSolvedPause -= dt;
            if (questionSolvedPause <= 0) {
              qNum += 1;
              currentQ = generateMathQuestion(qNum);
              questionAge = 0;
              flashCardIdx = -1;
              aiThinkTimer = (isFinalTen ? 1.15 : 1.4) + Math.random() * 0.75;
              players.forEach((p) => {
                p.lockTimer = 0;
              });
            }
          } else {
            players.forEach((p) => {
              p.lockTimer = Math.max(0, p.lockTimer - dt);

              if (p.isAi) {
                aiThinkTimer -= dt;
                if (aiThinkTimer <= 0 && p.lockTimer <= 0) {
                  const accurate = Math.random() < 0.88;
                  const choice = accurate
                    ? currentQ.correctIdx
                    : (currentQ.correctIdx + 1 + Math.floor(Math.random() * 3)) % 4;
                  submitBuzz(p, choice, isFinalTen);
                  aiThinkTimer = 1.35;
                }
              } else {
                const mv = moveQueueRef.current[p.id];
                if (mv) {
                  moveQueueRef.current[p.id] = null;
                  moveSelection(p, mv);
                }
                const bz = buzzQueueRef.current[p.id];
                if (bz !== null && bz !== undefined) {
                  buzzQueueRef.current[p.id] = null;
                  submitBuzz(p, bz >= 0 ? bz : p.selectedOption, isFinalTen);
                }
              }
            });
          }

          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.life -= dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            if (pt.life <= 0) particles.splice(i, 1);
          }
          for (let i = shockwaves.length - 1; i >= 0; i--) {
            const sw = shockwaves[i];
            sw.life -= dt;
            sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 12);
            if (sw.life <= 0) shockwaves.splice(i, 1);
          }

          hudTimer += dt;
          if (hudTimer >= 0.14) {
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

      renderScene();
      if (!finished) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      window.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('pointerdown', onCanvasDown);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, moved: false };
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId || origin.moved) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (Math.hypot(dx, dy) > 18) {
      origin.moved = true;
      if (Math.abs(dx) > Math.abs(dy)) {
        moveQueueRef.current[slotId] = dx < 0 ? 'left' : 'right';
      } else {
        moveQueueRef.current[slotId] = dy < 0 ? 'up' : 'down';
      }
    }
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    const origin = padOriginRef.current[slotId];
    if (origin && !origin.moved) {
      buzzQueueRef.current[slotId] = -1;
    }
    padOriginRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const letters = ['A', 'B', 'C', 'D'];
    const mult = Math.min(4, Math.max(1, hud.streak));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} aim and buzz answer`}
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
          <Calculator className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold opacity-95">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} · [${letters[hud.selectedOption] ?? 'A'}]`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Math Quiz"
        subtitle="Swipe corner / steer keys to aim A-B-C-D · Tap corner / Space to Buzz In! (1P: tap pads directly)"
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
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-emerald-400/50 bg-[#141824] text-emerald-200'
              }`}
            >
              <Timer className="h-3 w-3 text-emerald-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                FEVER 2X
              </span>
            )}
            {hudPlayers.map((p) => {
              const mult = Math.min(4, Math.max(1, p.streak));
              return (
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
                  {mult >= 2 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                      <Flame className="h-3 w-3" />x{mult}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-emerald-200 drop-shadow-[0_6px_28px_rgba(16,185,129,0.85)]">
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
          gameTitle="Math Quiz"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Math Quiz"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
