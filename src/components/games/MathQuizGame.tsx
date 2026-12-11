import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Calculator, Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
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

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 48;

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
      { x: 175, y: 280, w: 325, h: 120, label: 'A' },
      { x: 540, y: 280, w: 325, h: 120, label: 'B' },
      { x: 175, y: 422, w: 325, h: 120, label: 'C' },
      { x: 540, y: 422, w: 325, h: 120, label: 'D' },
    ];

    let qNum = 1;
    let currentQ = generateMathQuestion(qNum);
    let questionSolvedPause = 0;
    let aiThinkTimer = 1.45 + Math.random() * 0.75;
    let flashCardIdx = -1;
    let flashCardColor = '#10B981';
    const particles: QuizParticle[] = [];
    const banner: QuizBanner = { text: '', color: '#FDE047', timer: 0 };

    const addBurst = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 90) particles.shift();
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const s = 80 + Math.random() * 170;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          r: 3 + Math.random() * 4,
          color,
          life: 0.45 + Math.random() * 0.3,
          maxLife: 0.75,
        });
      }
    };

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();

    let lastCountdown = 3;
    let countdownRemaining = 2.6;
    let timeRemaining = MATCH_DURATION;
    let hudTimer = 0;
    let lightningAnnounced = false;
    let finished = false;
    let rafId = 0;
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
        const pts = (25 + Math.min(4, p.streak - 1) * 5) * (isFinalTen ? 2 : 1);
        p.score += pts;
        soundEngine.playMathCorrect(p.streak);
        addBurst(cx, cy, '#34D399', 20);
        flashCardIdx = chosenIdx;
        flashCardColor = '#10B981';
        questionSolvedPause = 0.68;
        banner.text = `${p.name}: +${pts}${p.streak >= 2 ? ` (x${p.streak} STREAK!)` : '!'}`;
        banner.color = '#6EE7B7';
        banner.timer = 1.0;
      } else {
        p.streak = 0;
        p.lockTimer = 1.15;
        p.score = Math.max(0, p.score - 10);
        soundEngine.playMathWrong();
        addBurst(cx, cy, '#FB7185', 10);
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
      if (e.code === 'Escape') {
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
      if (playerCount !== 1 || countdownRemaining > 0 || isPausedRef.current || finished) return;
      const { x, y } = clientToArena(canvas, e.clientX, e.clientY, ARENA_W, ARENA_H);
      cardRects.forEach((c, idx) => {
        if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) {
          buzzQueueRef.current[1] = idx;
        }
      });
    };

    window.addEventListener('keydown', onKeyDown);
    canvas.addEventListener('pointerdown', onCanvasDown);

    const renderScene = () => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#031317');
      // Emerald Game-Show Studio Background
      const bg = ctx.createRadialGradient(
        ARENA_W / 2,
        160,
        40,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      bg.addColorStop(0, '#0E4B41');
      bg.addColorStop(0.6, '#072826');
      bg.addColorStop(1, '#031317');
      ctx.fillStyle = bg;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Subtle Stage Spotlight Rays
      ctx.save();
      for (let i = -2; i <= 2; i++) {
        ctx.fillStyle = 'rgba(52, 211, 153, 0.05)';
        ctx.beginPath();
        ctx.moveTo(ARENA_W / 2 + i * 90, stage.visibleTop);
        ctx.lineTo(ARENA_W / 2 + i * 240 - 75, stage.visibleBottom);
        ctx.lineTo(ARENA_W / 2 + i * 240 + 75, stage.visibleBottom);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Chalkboard Equation Plaque
      const boardX = 175;
      const boardY = 48;
      const boardW = 690;
      const boardH = 195;

      // Wooden Chalkboard Frame
      ctx.fillStyle = '#78350F';
      ctx.beginPath();
      ctx.roundRect(boardX - 10, boardY - 10, boardW + 20, boardH + 20, 28);
      ctx.fill();

      const boardGrad = ctx.createLinearGradient(boardX, boardY, boardX, boardY + boardH);
      boardGrad.addColorStop(0, '#064E3B');
      boardGrad.addColorStop(1, '#022C22');
      ctx.fillStyle = boardGrad;
      ctx.beginPath();
      ctx.roundRect(boardX, boardY, boardW, boardH, 22);
      ctx.fill();
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.4)';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#6EE7B7';
      ctx.font = '800 14px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`QUESTION #${qNum} · FASTEST CORRECT ANSWER WINS!`, ARENA_W / 2, boardY + 34);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 58px ui-sans-serif, system-ui, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(currentQ.prompt, ARENA_W / 2, boardY + 118);

      if (banner.timer > 0 && banner.text) {
        ctx.save();
        ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
        ctx.beginPath();
        ctx.roundRect(ARENA_W / 2 - 205, boardY + boardH - 22, 410, 36, 18);
        ctx.fill();
        ctx.strokeStyle = banner.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = banner.color;
        ctx.font = '900 16px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText(banner.text, ARENA_W / 2, boardY + boardH - 4);
        ctx.restore();
      }

      // 4 Answer Option Cards
      cardRects.forEach((c, idx) => {
        const isFlashed = flashCardIdx === idx && questionSolvedPause > 0;
        const cardGrad = ctx.createLinearGradient(c.x, c.y, c.x, c.y + c.h);
        if (isFlashed) {
          cardGrad.addColorStop(0, flashCardColor);
          cardGrad.addColorStop(1, '#064E3B');
        } else {
          cardGrad.addColorStop(0, '#1E293B');
          cardGrad.addColorStop(1, '#0F172A');
        }
        ctx.fillStyle = cardGrad;
        ctx.beginPath();
        ctx.roundRect(c.x, c.y, c.w, c.h, 22);
        ctx.fill();

        ctx.strokeStyle = isFlashed ? '#FFFFFF' : 'rgba(148, 163, 184, 0.55)';
        ctx.lineWidth = isFlashed ? 4 : 2.5;
        ctx.stroke();

        // Option Letter Pill (A/B/C/D)
        ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
        ctx.beginPath();
        ctx.roundRect(c.x + 16, c.y + 18, 36, 36, 12);
        ctx.fill();
        ctx.fillStyle = '#6EE7B7';
        ctx.font = '900 18px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(c.label, c.x + 34, c.y + 36);

        // Answer Number
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 44px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText(String(currentQ.options[idx]), c.x + c.w / 2 + 12, c.y + c.h / 2 + 4);

        // Show player cursors pointing at this card
        const targeting = players.filter((p) => !p.isAi && p.selectedOption === idx);
        targeting.forEach((tp, tIdx) => {
          ctx.strokeStyle = tp.color;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.roundRect(c.x - 4 - tIdx * 4, c.y - 4 - tIdx * 4, c.w + 8 + tIdx * 8, c.h + 8 + tIdx * 8, 25);
          ctx.stroke();

          // Player badge chip on top-right corner of card
          const bx = c.x + c.w - 28 - tIdx * 36;
          const by = c.y + 20;
          ctx.fillStyle = tp.color;
          ctx.beginPath();
          ctx.arc(bx, by, 14, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.fillStyle = tp.id === 4 ? '#422006' : tp.id === 3 ? '#052E16' : '#FFFFFF';
          ctx.font = '900 10px ui-sans-serif, system-ui, sans-serif';
          ctx.fillText(`P${tp.id}`, bx, by + 0.5);
        });
      });

      particles.forEach((pt) => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
      endFullStage(ctx);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - prevTime) / 1000);
      prevTime = now;

      if (!isPausedRef.current && !finished) {
        if (countdownRemaining > 0) {
          countdownRemaining -= dt;
          const step = Math.ceil(countdownRemaining / 0.85);
          if (step !== lastCountdown && step > 0) {
            lastCountdown = step;
            soundEngine.playClick();
          }
          setCountdownText(countdownRemaining <= 0.4 ? 'SOLVE!' : step > 0 ? String(step) : 'SOLVE!');
          if (countdownRemaining <= 0) {
            setCountdownText('');
            soundEngine.playStartGame();
          }
        } else {
          timeRemaining = Math.max(0, timeRemaining - dt);
          const isFinalTen = timeRemaining <= 10;

          if (isFinalTen && !lightningAnnounced) {
            lightningAnnounced = true;
            soundEngine.playPowerUp();
            banner.text = 'LIGHTNING ROUND · 2X POINTS!';
            banner.color = '#FDE047';
            banner.timer = 1.8;
          }

          banner.timer = Math.max(0, banner.timer - dt);

          if (questionSolvedPause > 0) {
            questionSolvedPause -= dt;
            if (questionSolvedPause <= 0) {
              qNum += 1;
              currentQ = generateMathQuestion(qNum);
              flashCardIdx = -1;
              aiThinkTimer = 1.35 + Math.random() * 0.85;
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
                  const accurate = Math.random() < 0.86;
                  const choice = accurate
                    ? currentQ.correctIdx
                    : (currentQ.correctIdx + 1 + Math.floor(Math.random() * 3)) % 4;
                  submitBuzz(p, choice, isFinalTen);
                  aiThinkTimer = 1.45;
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
      window.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('pointerdown', onCanvasDown);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, moved: false };
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId || origin.moved) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (Math.hypot(dx, dy) > 20) {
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
        </div>
        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold opacity-95">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts · [${letters[hud.selectedOption] ?? 'A'}]`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Math Quiz"
        subtitle="Swipe corner / steer keys to aim A-B-C-D · Tap corner / Space to Buzz In! (1P: tap cards directly)"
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
                  : 'border-emerald-400/50 bg-[#141824] text-emerald-200'
              }`}
            >
              <Timer className="h-3 w-3 text-emerald-300" />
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
                {p.streak >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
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
