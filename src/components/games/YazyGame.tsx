import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dices, Flame, Hand, Sparkles, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface YazyPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  score: number;
  bestCombo: string;
  bestTurnPts: number;
  yazys: number;
}

interface DieState {
  value: number;
  held: boolean;
  spinAngle: number;
  spinVel: number;
  bounceY: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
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

interface ComboEvaluation {
  label: string;
  points: number;
  tier: 'normal' | 'good' | 'yazy';
}

const ARENA_W = 760;
const ARENA_H = 540;
const ROUNDS_PER_PLAYER = 3;
const TURN_SECONDS = 12;

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  const padCorner = cssW >= 640 ? 116 : 104;
  let padSide = 6;
  let padTop = 4;
  let padBot = padCorner + 4;

  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - padCorner * 2);
    const wingH = Math.max(1, cssH - 8);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);

    const bandW = Math.max(1, cssW - 12);
    const bandH = Math.max(1, cssH - padCorner * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);

    if (wingW >= 240 && sWing >= sBand) {
      padSide = padCorner;
      padTop = 4;
      padBot = 4;
    } else {
      padSide = 6;
      padTop = padCorner;
      padBot = padCorner;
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

function evaluateYazyDice(values: number[]): ComboEvaluation {
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  let sum = 0;
  for (const v of values) {
    counts[v] = (counts[v] ?? 0) + 1;
    sum += v;
  }
  const freq = Object.values(counts).sort((a, b) => b - a);
  const uniqueMask = [1, 2, 3, 4, 5, 6].map((n) => (counts[n] > 0 ? '1' : '0')).join('');

  if (freq[0] === 5) {
    return { label: 'YAZY! 5-OF-A-KIND!', points: 120, tier: 'yazy' };
  }
  if (uniqueMask === '111110' || uniqueMask === '011111') {
    return { label: 'LARGE STRAIGHT!', points: 75, tier: 'yazy' };
  }
  if (freq[0] === 4) {
    return { label: '4 OF A KIND!', points: 55 + sum, tier: 'good' };
  }
  if (freq[0] === 3 && freq[1] === 2) {
    return { label: 'FULL HOUSE!', points: 55, tier: 'good' };
  }
  if (uniqueMask.includes('1111')) {
    return { label: 'SMALL STRAIGHT!', points: 50, tier: 'good' };
  }
  if (freq[0] === 3) {
    return { label: '3 OF A KIND', points: 32 + sum, tier: 'good' };
  }
  if (freq[0] === 2 && freq[1] === 2) {
    return { label: 'TWO PAIR', points: 25 + Math.floor(sum * 0.4), tier: 'normal' };
  }
  if (freq[0] === 2) {
    return { label: 'ONE PAIR', points: 14 + Math.floor(sum * 0.35), tier: 'normal' };
  }
  return { label: 'CHANCE', points: sum, tier: 'normal' };
}

function chooseAiHolds(values: number[]): boolean[] {
  const counts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  values.forEach((v) => {
    counts[v] = (counts[v] ?? 0) + 1;
  });

  // Check if holding a 4-in-a-row straight makes sense
  const uniqueMask = [1, 2, 3, 4, 5, 6].map((n) => (counts[n] > 0 ? '1' : '0')).join('');
  if (uniqueMask === '111110' || uniqueMask === '011111') {
    return [true, true, true, true, true];
  }
  const runIdx = uniqueMask.indexOf('1111');
  if (runIdx >= 0) {
    const low = runIdx + 1;
    const high = low + 3;
    const seen = new Set<number>();
    return values.map((v) => {
      if (v >= low && v <= high && !seen.has(v)) {
        seen.add(v);
        return true;
      }
      return false;
    });
  }

  let bestFace = 6;
  let bestCount = 0;
  for (let f = 6; f >= 1; f--) {
    if (counts[f] > bestCount) {
      bestCount = counts[f];
      bestFace = f;
    }
  }
  if (bestCount >= 2) {
    return values.map((v) => v === bestFace || (counts[v] >= 2 && bestCount === 2));
  }
  return values.map((v) => v >= 5);
}

export const YazyGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<YazyPlayer[]>([]);
  const [activeTurnIdx, setActiveTurnIdx] = useState(0);
  const [roundNum, setRoundNum] = useState(1);
  const [rollsLeft, setRollsLeft] = useState(3);
  const [turnTimer, setTurnTimer] = useState(TURN_SECONDS);
  const [isFinaleHud, setIsFinaleHud] = useState(false);
  const [comboPreview, setComboPreview] = useState<ComboEvaluation>({
    label: 'READY TO ROLL',
    points: 0,
    tier: 'normal',
  });
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const actionQueueRef = useRef<Record<number, 'roll' | 'bank' | 'left' | 'right' | 'toggle' | null>>({});
  const toggleDieQueueRef = useRef<number | null>(null);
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
    setIsFinaleHud(false);
    setCountdownText('3');
    setActiveTurnIdx(0);
    setRoundNum(1);
    setRollsLeft(3);
    setTurnTimer(TURN_SECONDS);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const total = playerCount === 1 ? 2 : playerCount;
    const players: YazyPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        score: 0,
        bestCombo: '-',
        bestTurnPts: 0,
        yazys: 0,
      };
    });

    const dice: DieState[] = Array.from({ length: 5 }, (_, i) => ({
      value: ((i * 2) % 6) + 1,
      held: false,
      spinAngle: 0,
      spinVel: 0,
      bounceY: 0,
    }));

    const dieLayout = (idx: number) => ({
      x: 112 + idx * 134,
      y: 256,
      size: 130,
    });
    const rollBtnRect = { x: ARENA_W / 2 - 262, y: 414, w: 248, h: 82 };
    const bankBtnRect = { x: ARENA_W / 2 + 14, y: 414, w: 248, h: 82 };

    const particles: SparkParticle[] = [];
    const shockwaves: Shockwave[] = [];
    let turnIdx = 0;
    let currentRound = 1;
    let rollsRemaining = 3;
    let hasRolledThisTurn = false;
    let rollAnimTimer = 0;
    let cursorIndex = 5;
    let turnClock = TURN_SECONDS;
    let aiThinkTimer = 0.75;
    let lastCountdown = 3;
    let countdownRemaining = 2.4;
    let finished = false;
    let rafId = 0;
    let prevTime = performance.now();
    let bannerFlash = '';
    let bannerTimer = 0;
    let screenShake = 0;
    let finaleAnnounced = false;

    const addBurst = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 100) particles.shift();
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
        const spd = 85 + Math.random() * 210;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 45,
          r: 3.4 + Math.random() * 4.5,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life: 0.55 + Math.random() * 0.35,
          maxLife: 0.9,
        });
      }
    };

    const addWave = (x: number, y: number, color: string, maxRadius = 110) => {
      if (shockwaves.length >= 14) shockwaves.shift();
      shockwaves.push({
        x,
        y,
        radius: 14,
        maxRadius,
        color,
        life: 0.45,
        maxLife: 0.45,
      });
    };

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p })));
      setActiveTurnIdx(turnIdx);
      setRoundNum(currentRound);
      setRollsLeft(rollsRemaining);
      setTurnTimer(Math.ceil(turnClock));
      if (hasRolledThisTurn) {
        setComboPreview(evaluateYazyDice(dice.map((d) => d.value)));
      } else {
        setComboPreview({ label: 'ROLL THE DICE!', points: 0, tier: 'normal' });
      }
    };
    syncHud();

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
          headline: tie ? 'Velvet Felt Tie!' : teamAWins ? 'Team P1 & P3 Win Yazy!' : 'Team P2 & P4 Win Yazy!',
          subline: `Team A: ${teamA} pts · Team B: ${teamB} pts`,
          highlights: players.map((p) => `${p.name}: ${p.score} pts (Best: ${p.bestCombo})`),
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
        headline: tie ? 'High-Roller Draw!' : `${winners[0].name} Wins Yazy!`,
        subline: tie
          ? `${winners.map((w) => w.name).join(' & ')} tied at ${topScore} pts!`
          : `Top Roll: ${winners[0].bestCombo} · ${topScore} total pts!`,
        highlights: sorted.map((p) => `${p.name}: ${p.score} pts (Best: ${p.bestCombo})`),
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

    const doRoll = () => {
      if (rollsRemaining <= 0 || rollAnimTimer > 0) return;
      rollsRemaining -= 1;
      hasRolledThisTurn = true;
      rollAnimTimer = 0.44;
      soundEngine.playYazyRoll();
      screenShake = Math.max(screenShake, 4);
      dice.forEach((d, idx) => {
        if (!d.held) {
          d.value = Math.floor(Math.random() * 6) + 1;
          d.spinVel = (idx % 2 === 0 ? 1 : -1) * (16 + Math.random() * 10);
          d.bounceY = -30;
          const pos = dieLayout(idx);
          addWave(pos.x, pos.y, '#FDE047', 74);
        }
      });
      if (rollsRemaining === 0) cursorIndex = 6;
      syncHud();
    };

    const doBank = () => {
      if (!hasRolledThisTurn || rollAnimTimer > 0) return;
      const active = players[turnIdx];
      const evalRes = evaluateYazyDice(dice.map((d) => d.value));
      const mult = currentRound === ROUNDS_PER_PLAYER ? 2 : 1;
      const pts = evalRes.points * mult;
      active.score += pts;
      if (pts > active.bestTurnPts) {
        active.bestTurnPts = pts;
        active.bestCombo = evalRes.label;
      }
      if (evalRes.label.startsWith('YAZY')) active.yazys += 1;

      soundEngine.playYazyCombo(evalRes.tier === 'yazy' ? 'yazy' : 'good');
      if (evalRes.tier !== 'normal') {
        soundEngine.playStreakChime(evalRes.tier === 'yazy' ? 4 : 2);
      }
      addBurst(
        ARENA_W / 2,
        264,
        evalRes.tier === 'yazy' ? '#FDE047' : active.color,
        evalRes.tier === 'yazy' ? 32 : 18
      );
      addWave(
        ARENA_W / 2,
        264,
        evalRes.tier === 'yazy' ? '#FDE047' : active.color,
        evalRes.tier === 'yazy' ? 200 : 135
      );
      screenShake = Math.max(screenShake, evalRes.tier === 'yazy' ? 10 : 5);
      bannerFlash = `${active.name}: ${evalRes.label} +${pts}`;
      bannerTimer = 1.45;

      dice.forEach((d) => {
        d.held = false;
        d.spinAngle = 0;
        d.bounceY = 0;
      });
      hasRolledThisTurn = false;
      rollsRemaining = 3;
      turnClock = TURN_SECONDS;
      cursorIndex = 5;
      aiThinkTimer = 0.85;

      turnIdx += 1;
      if (turnIdx >= players.length) {
        turnIdx = 0;
        currentRound += 1;
        if (currentRound === ROUNDS_PER_PLAYER && !finaleAnnounced) {
          finaleAnnounced = true;
          setIsFinaleHud(true);
          soundEngine.playFrenzyAlert();
          screenShake = Math.max(screenShake, 8);
        }
      }
      if (currentRound > ROUNDS_PER_PLAYER) {
        syncHud();
        finalizeMatch();
        return;
      }
      syncHud();
    };

    const toggleHoldDie = (idx: number) => {
      if (!hasRolledThisTurn || rollAnimTimer > 0 || rollsRemaining <= 0) return;
      const d = dice[idx];
      if (!d) return;
      d.held = !d.held;
      const pos = dieLayout(idx);
      addWave(pos.x, pos.y, d.held ? '#FBBF24' : '#E2E8F0', 76);
      soundEngine.playClick();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        togglePause();
        return;
      }
      const active = players[turnIdx];
      if (!active || active.isAi) return;
      const pid = active.id;

      if (e.code.startsWith('Digit')) {
        const num = Number(e.code.replace('Digit', ''));
        if (num >= 1 && num <= 5) {
          toggleDieQueueRef.current = num - 1;
          return;
        }
      }

      if (e.code === 'KeyB') {
        actionQueueRef.current[pid] = 'bank';
        return;
      }

      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyU' || e.code === 'KeyR') {
        e.preventDefault();
        if (
          (pid === 1 && (e.code === 'Space' || (playerCount === 1 && e.code === 'Enter'))) ||
          (pid === 2 && e.code === 'Enter') ||
          (pid === 3 && e.code === 'KeyU') ||
          (pid === 4 && e.code === 'KeyR')
        ) {
          actionQueueRef.current[pid] = 'toggle';
        }
      }

      if (
        (pid === 1 && (e.code === 'KeyA' || (playerCount === 1 && e.code === 'ArrowLeft'))) ||
        (pid === 2 && e.code === 'ArrowLeft') ||
        (pid === 3 && e.code === 'KeyJ') ||
        (pid === 4 && e.code === 'KeyF')
      ) {
        actionQueueRef.current[pid] = 'left';
      } else if (
        (pid === 1 && (e.code === 'KeyD' || (playerCount === 1 && e.code === 'ArrowRight'))) ||
        (pid === 2 && e.code === 'ArrowRight') ||
        (pid === 3 && e.code === 'KeyL') ||
        (pid === 4 && e.code === 'KeyH')
      ) {
        actionQueueRef.current[pid] = 'right';
      }
    };

    const onCanvasDown = (e: PointerEvent) => {
      soundEngine.unlockNow();
      const active = players[turnIdx];
      if (!active || active.isAi || countdownRemaining > 0 || isPausedRef.current || finished) return;
      const rect = canvas.getBoundingClientRect();
      const { scaleView, offsetX, offsetY } = computeSafeStage(rect.width, rect.height, playerCount);
      const x = (e.clientX - rect.left - offsetX) / scaleView;
      const y = (e.clientY - rect.top - offsetY) / scaleView;

      for (let i = 0; i < 5; i++) {
        const box = dieLayout(i);
        if (Math.abs(x - box.x) <= box.size * 0.56 && Math.abs(y - box.y) <= box.size * 0.56) {
          toggleDieQueueRef.current = i;
          cursorIndex = i;
          return;
        }
      }

      if (
        x >= rollBtnRect.x &&
        x <= rollBtnRect.x + rollBtnRect.w &&
        y >= rollBtnRect.y &&
        y <= rollBtnRect.y + rollBtnRect.h
      ) {
        actionQueueRef.current[active.id] = 'roll';
        return;
      }
      if (
        x >= bankBtnRect.x &&
        x <= bankBtnRect.x + bankBtnRect.w &&
        y >= bankBtnRect.y &&
        y <= bankBtnRect.y + bankBtnRect.h
      ) {
        actionQueueRef.current[active.id] = 'bank';
      }
    };

    window.addEventListener('keydown', onKeyDown);
    canvas.addEventListener('pointerdown', onCanvasDown);

    const drawPip = (px: number, py: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 10.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.arc(px - 2.8, py - 2.8, 3.1, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawDie = (d: DieState, idx: number, activeColor: string, isCursor: boolean) => {
      const box = dieLayout(idx);
      const half = box.size / 2;
      ctx.save();
      ctx.translate(box.x, box.y + d.bounceY);
      ctx.rotate(d.spinAngle);

      // Felt Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      traceCurvedBox(ctx, -half + 5, -half + 12, box.size, box.size, 22);
      ctx.fill();

      // Held or Cursor Halo
      if (d.held) {
        ctx.strokeStyle = '#FBBF24';
        ctx.lineWidth = 6.5;
        traceCurvedBox(ctx, -half - 6, -half - 6, box.size + 12, box.size + 12, 26);
        ctx.stroke();
      } else if (isCursor) {
        ctx.strokeStyle = activeColor;
        ctx.lineWidth = 5;
        traceCurvedBox(ctx, -half - 6, -half - 6, box.size + 12, box.size + 12, 26);
        ctx.stroke();
      }

      // 3D Bottom Lip Thickness
      ctx.fillStyle = '#B8AD97';
      traceCurvedBox(ctx, -half, -half + 6, box.size, box.size, 22);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.6;
      ctx.stroke();

      // 3D Ivory Sculpted Body
      const dieGrad = ctx.createLinearGradient(-half, -half, half, half);
      dieGrad.addColorStop(0, '#FFFFFF');
      dieGrad.addColorStop(0.58, '#F8F4EA');
      dieGrad.addColorStop(1, '#E2DAC7');
      ctx.fillStyle = dieGrad;
      traceCurvedBox(ctx, -half, -half, box.size, box.size, 22);
      ctx.fill();

      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.4;
      ctx.stroke();

      // Inner recessed face
      ctx.fillStyle = 'rgba(255,255,255,0.58)';
      traceCurvedBox(ctx, -half + 8, -half + 8, box.size - 16, box.size - 16, 16);
      ctx.fill();

      // Pips
      const o = 33;
      const pipColor = d.value === 1 ? '#E11D48' : '#0F172A';
      if (d.value === 1) {
        drawPip(0, 0, pipColor);
      } else if (d.value === 2) {
        drawPip(-o, -o, pipColor);
        drawPip(o, o, pipColor);
      } else if (d.value === 3) {
        drawPip(-o, -o, pipColor);
        drawPip(0, 0, pipColor);
        drawPip(o, o, pipColor);
      } else if (d.value === 4) {
        drawPip(-o, -o, pipColor);
        drawPip(o, -o, pipColor);
        drawPip(-o, o, pipColor);
        drawPip(o, o, pipColor);
      } else if (d.value === 5) {
        drawPip(-o, -o, pipColor);
        drawPip(o, -o, pipColor);
        drawPip(0, 0, pipColor);
        drawPip(-o, o, pipColor);
        drawPip(o, o, pipColor);
      } else if (d.value === 6) {
        drawPip(-o, -o, pipColor);
        drawPip(o, -o, pipColor);
        drawPip(-o, 0, pipColor);
        drawPip(o, 0, pipColor);
        drawPip(-o, o, pipColor);
        drawPip(o, o, pipColor);
      }

      ctx.restore();

      if (d.held) {
        ctx.save();
        ctx.fillStyle = '#F59E0B';
        traceCurvedBox(ctx, box.x - 38, box.y + half + 12, 76, 24, 12);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.fillStyle = '#090514';
        ctx.font = '900 12px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('LOCKED', box.x, box.y + half + 24);
        ctx.restore();
      }
    };

    const renderScene = () => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isFinale = currentRound === ROUNDS_PER_PLAYER;

      // Full-bleed Mahogany Rail Backdrop
      const woodGrad = ctx.createLinearGradient(0, 0, cssW, cssH);
      woodGrad.addColorStop(0, '#4E1F0E');
      woodGrad.addColorStop(0.5, '#6E2D15');
      woodGrad.addColorStop(1, '#3B1408');
      ctx.fillStyle = woodGrad;
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      // Full-bleed Emerald Casino Felt
      const feltGrad = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.5,
        40,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.65
      );
      feltGrad.addColorStop(0, isFinale ? '#177549' : '#126940');
      feltGrad.addColorStop(0.65, '#094327');
      feltGrad.addColorStop(1, '#042415');
      ctx.fillStyle = feltGrad;
      traceCurvedBox(ctx, 18, 16, Math.max(40, cssW - 36), Math.max(40, cssH - 32), 34);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.5;
      ctx.stroke();

      // Gold Pin-Stripe Inlay
      ctx.strokeStyle = isFinale ? 'rgba(253, 224, 71, 0.72)' : 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 3;
      traceCurvedBox(ctx, 28, 26, Math.max(30, cssW - 56), Math.max(30, cssH - 52), 26);
      ctx.stroke();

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

      const active = players[turnIdx];
      const evalRes = hasRolledThisTurn
        ? evaluateYazyDice(dice.map((d) => d.value))
        : { label: `${active.name.toUpperCase()}'S TURN`, points: 0, tier: 'normal' as const };
      const mult = isFinale ? 2 : 1;

      // Turn & Combo Header Plaque
      ctx.fillStyle = 'rgba(9, 5, 20, 0.88)';
      traceCurvedBox(ctx, ARENA_W / 2 - 295, 16, 590, 102, 24);
      ctx.fill();
      ctx.strokeStyle = isFinale ? '#FDE047' : active.color;
      ctx.lineWidth = 3.6;
      ctx.stroke();

      ctx.fillStyle = isFinale ? '#FDE047' : '#CBD5E1';
      ctx.font = '800 15px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        isFinale
          ? `FINALE 2X · ROUND ${ROUNDS_PER_PLAYER}/${ROUNDS_PER_PLAYER} · ${active.name.toUpperCase()} · ${Math.ceil(turnClock)}S`
          : `ROUND ${Math.min(ROUNDS_PER_PLAYER, currentRound)}/${ROUNDS_PER_PLAYER} · ${active.name.toUpperCase()} · ${Math.ceil(turnClock)}S`,
        ARENA_W / 2,
        46
      );

      ctx.fillStyle = evalRes.tier === 'yazy' ? '#FDE047' : evalRes.tier === 'good' ? '#6EE7B7' : '#FFFFFF';
      ctx.font = '900 31px "Outfit", sans-serif';
      ctx.fillText(
        hasRolledThisTurn
          ? `${evalRes.label} (+${evalRes.points * mult} PTS)`
          : 'TAP ROLL OR PRESS SPACE!',
        ARENA_W / 2,
        90
      );

      // Dice Row
      dice.forEach((d, idx) => drawDie(d, idx, active.color, !active.isAi && cursorIndex === idx));

      // Roll & Bank Buttons
      const drawBtn = (
        r: { x: number; y: number; w: number; h: number },
        label: string,
        sub: string,
        enabled: boolean,
        primaryColor: string,
        darkColor: string,
        focused: boolean
      ) => {
        ctx.save();
        ctx.globalAlpha = enabled ? 1 : 0.42;

        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        traceCurvedBox(ctx, r.x + 3, r.y + 6, r.w, r.h, 20);
        ctx.fill();

        const g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
        g.addColorStop(0, primaryColor);
        g.addColorStop(1, darkColor);
        ctx.fillStyle = g;
        traceCurvedBox(ctx, r.x, r.y, r.w, r.h, 20);
        ctx.fill();

        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3.8;
        ctx.stroke();

        ctx.strokeStyle = focused ? '#FFFFFF' : 'rgba(255,255,255,0.45)';
        ctx.lineWidth = focused ? 3.2 : 1.8;
        traceCurvedBox(ctx, r.x + 4, r.y + 4, r.w - 8, r.h - 8, 16);
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        ctx.font = '900 22px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeText(label, r.x + r.w / 2, r.y + 32);
        ctx.fillText(label, r.x + r.w / 2, r.y + 32);

        ctx.font = '700 13px "Outfit", sans-serif';
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.fillText(sub, r.x + r.w / 2, r.y + 56);
        ctx.restore();
      };

      drawBtn(
        rollBtnRect,
        `ROLL (${rollsRemaining})`,
        hasRolledThisTurn ? 'Tap dice to lock' : 'Roll all 5 dice',
        !active.isAi && rollsRemaining > 0 && rollAnimTimer <= 0,
        '#F59E0B',
        '#B45309',
        !active.isAi && cursorIndex === 5
      );

      drawBtn(
        bankBtnRect,
        'BANK SCORE',
        hasRolledThisTurn ? `+${evalRes.points * mult} pts now` : 'Roll first',
        !active.isAi && hasRolledThisTurn && rollAnimTimer <= 0,
        '#10B981',
        '#047857',
        !active.isAi && cursorIndex === 6
      );

      if (bannerTimer > 0 && bannerFlash) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, bannerTimer * 1.4);
        ctx.fillStyle = '#090514';
        traceCurvedBox(ctx, ARENA_W / 2 - 245, 128, 490, 44, 22);
        ctx.fill();
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = '#FDE047';
        ctx.font = '900 19px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bannerFlash, ARENA_W / 2, 150);
        ctx.restore();
      }

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife) * 0.85;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      particles.forEach((pt) => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      });

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - prevTime) / 1000);
      prevTime = now;

      if (!isPausedRef.current && !finished) {
        if (countdownRemaining > 0) {
          countdownRemaining -= dt;
          const step = Math.ceil(countdownRemaining / 0.8);
          if (step !== lastCountdown && step > 0) {
            lastCountdown = step;
            soundEngine.playClick();
          }
          setCountdownText(countdownRemaining <= 0.4 ? 'ROLL!' : step > 0 ? String(step) : 'ROLL!');
          if (countdownRemaining <= 0) {
            setCountdownText('');
            soundEngine.playStartGame();
          }
        } else {
          bannerTimer = Math.max(0, bannerTimer - dt);

          if (rollAnimTimer > 0) {
            rollAnimTimer = Math.max(0, rollAnimTimer - dt);
            dice.forEach((d) => {
              if (!d.held) {
                d.spinAngle += d.spinVel * dt;
                d.bounceY = -Math.sin((rollAnimTimer / 0.44) * Math.PI) * 28;
                if (rollAnimTimer <= 0.02) {
                  d.spinAngle = 0;
                  d.bounceY = 0;
                }
              }
            });
            if (rollAnimTimer === 0) syncHud();
          } else {
            const active = players[turnIdx];
            if (active) {
              if (active.isAi) {
                aiThinkTimer -= dt;
                if (aiThinkTimer <= 0) {
                  if (!hasRolledThisTurn) {
                    doRoll();
                    aiThinkTimer = 0.85;
                  } else {
                    const evalNow = evaluateYazyDice(dice.map((d) => d.value));
                    if (rollsRemaining === 0 || evalNow.points >= 65) {
                      doBank();
                    } else {
                      const holds = chooseAiHolds(dice.map((d) => d.value));
                      dice.forEach((d, idx) => {
                        d.held = holds[idx];
                      });
                      doRoll();
                      aiThinkTimer = 0.85;
                    }
                  }
                }
              } else {
                turnClock = Math.max(0, turnClock - dt);
                setTurnTimer(Math.ceil(turnClock));

                if (toggleDieQueueRef.current !== null) {
                  toggleHoldDie(toggleDieQueueRef.current);
                  toggleDieQueueRef.current = null;
                }

                const act = actionQueueRef.current[active.id];
                if (act) {
                  actionQueueRef.current[active.id] = null;
                  if (act === 'left') {
                    cursorIndex = (cursorIndex + 6) % 7;
                    soundEngine.playClick();
                  } else if (act === 'right') {
                    cursorIndex = (cursorIndex + 1) % 7;
                    soundEngine.playClick();
                  } else if (act === 'roll') {
                    doRoll();
                  } else if (act === 'bank') {
                    doBank();
                  } else if (act === 'toggle') {
                    if (cursorIndex <= 4 && hasRolledThisTurn) {
                      toggleHoldDie(cursorIndex);
                    } else if (cursorIndex === 6 && hasRolledThisTurn) {
                      doBank();
                    } else if (rollsRemaining > 0) {
                      doRoll();
                    } else {
                      doBank();
                    }
                  }
                }

                if (turnClock <= 0) {
                  if (!hasRolledThisTurn) doRoll();
                  doBank();
                }
              }
            }
          }

          for (let i = shockwaves.length - 1; i >= 0; i--) {
            const sw = shockwaves[i];
            sw.life -= dt;
            const t = 1 - Math.max(0, sw.life / sw.maxLife);
            sw.radius = 14 + (sw.maxRadius - 14) * t;
            if (sw.life <= 0) shockwaves.splice(i, 1);
          }

          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.life -= dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.vy += 260 * dt;
            if (pt.life <= 0) particles.splice(i, 1);
          }

          screenShake = Math.max(0, screenShake - dt * 26);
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
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId, moved: false };
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    if (!origin.moved && Math.abs(dx) > 22) {
      origin.moved = true;
      actionQueueRef.current[slotId] = dx < 0 ? 'left' : 'right';
    }
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    const origin = padOriginRef.current[slotId];
    if (origin && !origin.moved) {
      actionQueueRef.current[slotId] = 'toggle';
    }
    padOriginRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const activePlayer = hudPlayers[activeTurnIdx];

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isMyTurn = activePlayer?.id === slotId;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} roll or hold dice`}
        style={{
          ...(pressed || isMyTurn
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 ${isMyTurn ? '36px' : '16px'} ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          opacity: isMyTurn ? 1 : 0.45,
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Dices className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold opacity-95">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {hud.score} pts · {isMyTurn ? `Roll (${rollsLeft})` : 'Wait'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Yazy"
        subtitle="Tap dice to LOCK · Tap corner / Space to Roll · Tap Bank Score to cash in!"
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
                isFinaleHud
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-emerald-400/50 bg-[#141824] text-emerald-200'
              }`}
            >
              {isFinaleHud ? (
                <Zap className="h-3 w-3 text-amber-300" />
              ) : (
                <Sparkles className="h-3 w-3 text-amber-300" />
              )}
              {isFinaleHud
                ? `FINALE 2X · R${ROUNDS_PER_PLAYER}/${ROUNDS_PER_PLAYER} · ${turnTimer}s`
                : `R${Math.min(ROUNDS_PER_PLAYER, roundNum)}/${ROUNDS_PER_PLAYER} · ${turnTimer}s`}
            </span>
            {hudPlayers.map((p, idx) => (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs ${
                  idx === activeTurnIdx ? 'ring-2 ring-amber-300' : 'opacity-80'
                }`}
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
                {p.yazys > 0 && <Flame className="h-3 w-3 text-amber-300" />}
              </div>
            ))}
            {comboPreview.points > 0 && (
              <span className="hidden sm:inline-flex items-center rounded-full border border-amber-400/50 bg-amber-950/70 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-amber-200">
                {comboPreview.label} (+{comboPreview.points * (isFinaleHud ? 2 : 1)})
              </span>
            )}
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
          gameTitle="Yazy"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Yazy"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
