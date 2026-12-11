import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Grid3X3, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage, StageFrame } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface TicPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  markOwner: 1 | 2 | 3 | 4; // in 2v2, P1+P3 share mark 1 (X), P2+P4 share mark 2 (O)
  score: number;
  roundWins: number;
  piecesPlaced: number;
  cursorRow: number;
  cursorCol: number;
}

interface PlacedMark {
  row: number;
  col: number;
  markOwner: 1 | 2 | 3 | 4;
  color: string;
  scale: number;
}

interface WinStrike {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
  color: string;
  progress: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 48;

function checkThreeInRow(
  gridSize: number,
  marks: PlacedMark[]
): { owner: number; r1: number; c1: number; r2: number; c2: number } | null {
  const board: number[][] = Array.from({ length: gridSize }, () => Array(gridSize).fill(0));
  for (const m of marks) {
    board[m.row][m.col] = m.markOwner;
  }

  const dirs = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const owner = board[r][c];
      if (!owner) continue;
      for (const [dr, dc] of dirs) {
        const r2 = r + dr * 2;
        const c2 = c + dc * 2;
        if (r2 < 0 || r2 >= gridSize || c2 < 0 || c2 >= gridSize) continue;
        if (board[r + dr][c + dc] === owner && board[r2][c2] === owner) {
          return { owner, r1: r, c1: c, r2, c2 };
        }
      }
    }
  }
  return null;
}

export const TicTacToeGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<TicPlayer[]>([]);
  const [activeSlotId, setActiveSlotId] = useState<number>(1);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const padPlaceQueueRef = useRef<Record<number, boolean>>({});
  const padMoveStepRef = useRef<Record<number, { dr: number; dc: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const canvasCellClickRef = useRef<{ x: number; y: number } | null>(null);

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
    const is2v2 = selectedMode === '2v2';
    const gridSize = total >= 3 && !is2v2 ? 4 : 3;
    const maxPerOwner = gridSize === 3 ? 3 : 4;

    const cellPx = gridSize === 3 ? 132 : 104;
    const boardPx = cellPx * gridSize;
    const bx0 = (ARENA_W - boardPx) / 2;
    const by0 = (ARENA_H - boardPx) / 2 + 6;

    const players: TicPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const markOwner: 1 | 2 | 3 | 4 = is2v2
        ? slot.id === 1 || slot.id === 3
          ? 1
          : 2
        : slot.id;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        markOwner,
        score: 0,
        roundWins: 0,
        piecesPlaced: 0,
        cursorRow: 1,
        cursorCol: 1,
      };
    });

    const marks: PlacedMark[] = [];
    let turnIdx = 0;
    let roundNumber = 1;
    let strike: WinStrike | null = null;
    let roundResetTimer = 0;
    let aiThinkTimer = 0.48;

    const particles: Array<{ x: number; y: number; vx: number; vy: number; color: string; life: number; size: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 1.9;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p })));
      setActiveSlotId(players[turnIdx].id);
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 14) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 90) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 50 + Math.random() * 190;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.35 + Math.random() * 0.3,
          size: 2.5 + Math.random() * 4,
        });
      }
    };

    const cellCenter = (r: number, c: number) => ({
      x: bx0 + (c + 0.5) * cellPx,
      y: by0 + (r + 0.5) * cellPx,
    });

    const placeMark = (p: TicPlayer, row: number, col: number, blitzBonus: boolean): boolean => {
      if (marks.some((m) => m.row === row && m.col === col)) return false;

      // Infinite-3 / Shifting rule: remove oldest piece of this markOwner if at cap!
      const owned = marks.filter((m) => m.markOwner === p.markOwner);
      if (owned.length >= maxPerOwner) {
        const oldestIdx = marks.findIndex((m) => m.markOwner === p.markOwner);
        if (oldestIdx !== -1) {
          const old = marks[oldestIdx];
          const oldPos = cellCenter(old.row, old.col);
          spawnBurst(oldPos.x, oldPos.y, '#94A3B8', 8);
          marks.splice(oldestIdx, 1);
        }
      }

      marks.push({
        row,
        col,
        markOwner: p.markOwner,
        color: p.color,
        scale: 0.15,
      });
      p.piecesPlaced += 1;
      p.score += 4;

      const pt = cellCenter(row, col);
      spawnBurst(pt.x, pt.y, p.color, 10);
      soundEngine.playMarkPlace(p.id);

      const win = checkThreeInRow(gridSize, marks);
      if (win) {
        const pts = blitzBonus ? 70 : 35;
        if (is2v2) {
          players
            .filter((pl) => pl.markOwner === win.owner)
            .forEach((pl) => {
              pl.score += pts;
              pl.roundWins += 1;
            });
        } else {
          p.score += pts;
          p.roundWins += 1;
        }
        strike = { r1: win.r1, c1: win.c1, r2: win.r2, c2: win.c2, color: p.color, progress: 0 };
        roundResetTimer = 0.92;
        if (callouts.length >= 14) callouts.shift();
        callouts.push({
          x: ARENA_W / 2,
          y: by0 - 18,
          text: `${is2v2 ? `TEAM ${win.owner === 1 ? 'A' : 'B'}` : p.name} 3-IN-A-ROW +${pts}!`,
          color: '#FDE047',
          life: 1.05,
        });
        spawnBurst(ARENA_W / 2, ARENA_H / 2, '#FDE047', 26);
        soundEngine.playLineStrike();
      } else {
        turnIdx = (turnIdx + 1) % players.length;
        aiThinkTimer = 0.45;
      }
      syncHud();
      return true;
    };

    const pickAiCell = (ai: TicPlayer): { r: number; c: number } => {
      const empties: Array<{ r: number; c: number }> = [];
      for (let r = 0; r < gridSize; r++) {
        for (let c = 0; c < gridSize; c++) {
          if (!marks.some((m) => m.row === r && m.col === c)) empties.push({ r, c });
        }
      }
      if (empties.length === 0) return { r: 0, c: 0 };

      // Helper simulating placement with shifting cap
      const simWins = (owner: 1 | 2 | 3 | 4, r: number, c: number) => {
        const sim = [...marks];
        const owned = sim.filter((m) => m.markOwner === owner);
        if (owned.length >= maxPerOwner) {
          const idx = sim.findIndex((m) => m.markOwner === owner);
          if (idx !== -1) sim.splice(idx, 1);
        }
        sim.push({ row: r, col: c, markOwner: owner, color: '#fff', scale: 1 });
        return checkThreeInRow(gridSize, sim) !== null;
      };

      // 1. Immediate win
      for (const cell of empties) {
        if (simWins(ai.markOwner, cell.r, cell.c)) return cell;
      }
      // 2. Block rival immediate win
      for (const cell of empties) {
        if (simWins(1, cell.r, cell.c)) return cell;
      }
      // 3. Center or corner preference
      const center = empties.find((e) => e.r === 1 && e.c === 1);
      if (center && Math.random() < 0.78) return center;
      return empties[Math.floor(Math.random() * empties.length)];
    };

    const drawSculptedMark = (
      x: number,
      y: number,
      size: number,
      owner: 1 | 2 | 3 | 4,
      color: string,
      isOldestFading: boolean,
      scale: number
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      if (isOldestFading) {
        ctx.globalAlpha = 0.42 + Math.sin(elapsed * 12) * 0.22;
      }

      // Soft cast shadow
      ctx.shadowColor = color;
      ctx.shadowBlur = isOldestFading ? 4 : 14;

      if (owner === 1) {
        // Sculpted Crimson X
        const arm = size * 0.34;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 17;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-arm, -arm);
        ctx.lineTo(arm, arm);
        ctx.moveTo(arm, -arm);
        ctx.lineTo(-arm, arm);
        ctx.stroke();

        ctx.strokeStyle = color;
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.moveTo(-arm, -arm);
        ctx.lineTo(arm, arm);
        ctx.moveTo(arm, -arm);
        ctx.lineTo(-arm, arm);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-arm + 2, -arm + 2);
        ctx.lineTo(arm - 2, arm - 2);
        ctx.stroke();
      } else if (owner === 2) {
        // Sculpted Cobalt Ring O
        const r = size * 0.34;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 17;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = color;
        ctx.lineWidth = 11;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, r - 2, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
      } else if (owner === 3) {
        // Sculpted Emerald Triangle ▲
        const r = size * 0.36;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 15;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(r * 0.9, r * 0.78);
        ctx.lineTo(-r * 0.9, r * 0.78);
        ctx.closePath();
        ctx.stroke();

        ctx.strokeStyle = color;
        ctx.lineWidth = 9.5;
        ctx.stroke();
      } else {
        // Sculpted Gold Star ★
        const outerR = size * 0.38;
        const innerR = size * 0.17;
        ctx.fillStyle = color;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const rad = i % 2 === 0 ? outerR : innerR;
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      if (isOldestFading) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, size * 0.4, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    };

    const drawTableAndBoard = (blitz: boolean, stage: StageFrame) => {
      // Architectural Slate & Brass Desk
      const bg = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        70,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      bg.addColorStop(0, blitz ? '#26183D' : '#17253B');
      bg.addColorStop(0.6, '#0E1729');
      bg.addColorStop(1, '#060A14');
      ctx.fillStyle = bg;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Outer Carved Slate & Brass Slab Frame
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.roundRect(bx0 - 20, by0 - 14, boardPx + 40, boardPx + 40, 26);
      ctx.fill();

      const slabGrad = ctx.createLinearGradient(bx0, by0, bx0 + boardPx, by0 + boardPx);
      slabGrad.addColorStop(0, '#1E293B');
      slabGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = slabGrad;
      ctx.strokeStyle = blitz ? '#FDE047' : '#D97706';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(bx0 - 18, by0 - 18, boardPx + 36, boardPx + 36, 22);
      ctx.fill();
      ctx.stroke();

      // Recessed Stone/Glass Cells
      for (let r = 0; r < gridSize; r++) {
        for (let c = 0; c < gridSize; c++) {
          const x = bx0 + c * cellPx + 5;
          const y = by0 + r * cellPx + 5;
          const w = cellPx - 10;
          const cellGrad = ctx.createLinearGradient(x, y, x + w, y + w);
          cellGrad.addColorStop(0, '#273549');
          cellGrad.addColorStop(1, '#192335');
          ctx.fillStyle = cellGrad;
          ctx.strokeStyle = 'rgba(148,163,184,0.28)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(x, y, w, w, 14);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Active player's cursor highlight
      if (countdownTimer <= 0 && !finished && roundResetTimer <= 0) {
        const cur = players[turnIdx];
        if (!cur.isAi) {
          const cx = bx0 + cur.cursorCol * cellPx + 4;
          const cy = by0 + cur.cursorRow * cellPx + 4;
          const cw = cellPx - 8;
          ctx.save();
          ctx.strokeStyle = cur.color;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.roundRect(cx, cy, cw, cw, 15);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Left side round info badge
      ctx.save();
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = players[turnIdx].color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(42, ARENA_H / 2 - 58, 178, 116, 16);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#94A3B8';
      ctx.font = '800 12px "Outfit", sans-serif';
      ctx.fillText(`ROUND ${roundNumber}`, 131, ARENA_H / 2 - 28);

      ctx.fillStyle = players[turnIdx].color;
      ctx.font = '900 17px "Outfit", sans-serif';
      ctx.fillText(players[turnIdx].name, 131, ARENA_H / 2 + 2);

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(`Max ${maxPerOwner} pieces active`, 131, ARENA_H / 2 + 28);
      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...players.map((p) => p.score));
      const winners = players.filter((p) => p.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Wins the Blitz!` : 'Tic Tac Toe Tie!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: TicPlayer) => p.score === topScore;

      if (is2v2) {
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
          headline = `2v2 Strategy Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const totalRounds = players.reduce((s, p) => s + p.roundWins, 0) / (is2v2 ? 2 : 1);
      const totalPlaced = players.reduce((s, p) => s + p.piecesPlaced, 0);

      const matchResult: MatchResult = {
        headline,
        subline: '48-Second Shifting-Piece Tic Tac Toe Blitz complete.',
        highlights: [
          `3-in-a-Row Wins: ${Math.round(totalRounds)}`,
          `Total Moves: ${totalPlaced}`,
          `Grid: ${gridSize}×${gridSize}`,
        ],
        winningHumanIds,
        entries: players.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} PTS · ${p.roundWins}W`,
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
          setCountdownText('PLAY!');
          soundEngine.playCountdownTick(true);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const blitz = remaining <= 10;

        if (roundResetTimer > 0) {
          roundResetTimer -= dt;
          if (strike) strike.progress = Math.min(1, strike.progress + dt * 4.5);
          if (roundResetTimer <= 0) {
            marks.length = 0;
            strike = null;
            roundNumber += 1;
            turnIdx = (roundNumber - 1) % players.length;
            aiThinkTimer = 0.45;
            syncHud();
          }
        } else {
          const curP = players[turnIdx];

          if (curP.isAi) {
            aiThinkTimer -= dt;
            if (aiThinkTimer <= 0) {
              const cell = pickAiCell(curP);
              placeMark(curP, cell.r, cell.c, blitz);
            }
          } else {
            // Optional direct board tap/click
            const click = canvasCellClickRef.current;
            if (click) {
              canvasCellClickRef.current = null;
              const col = Math.floor((click.x - bx0) / cellPx);
              const row = Math.floor((click.y - by0) / cellPx);
              if (row >= 0 && row < gridSize && col >= 0 && col < gridSize) {
                curP.cursorRow = row;
                curP.cursorCol = col;
                placeMark(curP, row, col, blitz);
              }
            }

            const step = padMoveStepRef.current[curP.id];
            if (step && (step.dr !== 0 || step.dc !== 0)) {
              padMoveStepRef.current[curP.id] = { dr: 0, dc: 0 };
              curP.cursorRow = (curP.cursorRow + step.dr + gridSize) % gridSize;
              curP.cursorCol = (curP.cursorCol + step.dc + gridSize) % gridSize;
              soundEngine.playClick();
            }

            if (padPlaceQueueRef.current[curP.id]) {
              padPlaceQueueRef.current[curP.id] = false;
              const placed = placeMark(curP, curP.cursorRow, curP.cursorCol, blitz);
              if (!placed) {
                // If cursor sits on occupied tile and user taps corner, jump to first free cell cleanly
                for (let r = 0; r < gridSize; r++) {
                  let done = false;
                  for (let c = 0; c < gridSize; c++) {
                    if (!marks.some((m) => m.row === r && m.col === c)) {
                      curP.cursorRow = r;
                      curP.cursorCol = c;
                      placeMark(curP, r, c, blitz);
                      done = true;
                      break;
                    }
                  }
                  if (done) break;
                }
              }
            }
          }
        }

        for (const m of marks) {
          m.scale = Math.min(1, m.scale + dt * 6.5);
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

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 24 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#060A14');
      const blitz = remaining <= 10 && countdownTimer <= 0;
      drawTableAndBoard(blitz, stage);

      // Identify oldest piece for active owner if at maxPerOwner so user sees which fades next
      const curOwner = players[turnIdx].markOwner;
      const curOwned = marks.filter((m) => m.markOwner === curOwner);
      const oldestMark = curOwned.length >= maxPerOwner ? curOwned[0] : null;

      for (const m of marks) {
        const pt = cellCenter(m.row, m.col);
        drawSculptedMark(
          pt.x,
          pt.y,
          cellPx,
          m.markOwner,
          m.color,
          m === oldestMark,
          m.scale
        );
      }

      // Animated Golden Strike Beam
      if (strike) {
        const p1 = cellCenter(strike.r1, strike.c1);
        const p2 = cellCenter(strike.r2, strike.c2);
        const curX = p1.x + (p2.x - p1.x) * strike.progress;
        const curY = p1.y + (p2.y - p1.y) * strike.progress;
        ctx.save();
        ctx.shadowColor = '#FDE047';
        ctx.shadowBlur = 18;
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(curX, curY);
        ctx.stroke();
        ctx.restore();
      }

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
        ctx.font = '900 19px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#060A14';
        ctx.lineWidth = 4;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      if (blitz && !finished) {
        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE047';
        ctx.fillText('⚡ BLITZ ROUND · 2X LINE WIN POINTS! ⚡', ARENA_W / 2, 36);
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
      if (!e.repeat) {
        if (k === ' ') padPlaceQueueRef.current[1] = true;
        if (k === 'w') padMoveStepRef.current[1] = { dr: -1, dc: 0 };
        if (k === 's') padMoveStepRef.current[1] = { dr: 1, dc: 0 };
        if (k === 'a') padMoveStepRef.current[1] = { dr: 0, dc: -1 };
        if (k === 'd') padMoveStepRef.current[1] = { dr: 0, dc: 1 };

        if (k === 'enter') padPlaceQueueRef.current[2] = true;
        if (k === 'arrowup') padMoveStepRef.current[2] = { dr: -1, dc: 0 };
        if (k === 'arrowdown') padMoveStepRef.current[2] = { dr: 1, dc: 0 };
        if (k === 'arrowleft') padMoveStepRef.current[2] = { dr: 0, dc: -1 };
        if (k === 'arrowright') padMoveStepRef.current[2] = { dr: 0, dc: 1 };

        if (k === 'u') padPlaceQueueRef.current[3] = true;
        if (k === 'i') padMoveStepRef.current[3] = { dr: -1, dc: 0 };
        if (k === 'k') padMoveStepRef.current[3] = { dr: 1, dc: 0 };
        if (k === 'j') padMoveStepRef.current[3] = { dr: 0, dc: -1 };
        if (k === 'l') padMoveStepRef.current[3] = { dr: 0, dc: 1 };

        if (k === 'r') padPlaceQueueRef.current[4] = true;
        if (k === 't') padMoveStepRef.current[4] = { dr: -1, dc: 0 };
        if (k === 'g') padMoveStepRef.current[4] = { dr: 1, dc: 0 };
        if (k === 'f') padMoveStepRef.current[4] = { dr: 0, dc: -1 };
        if (k === 'h') padMoveStepRef.current[4] = { dr: 0, dc: 1 };
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePause]);

  const handleCanvasClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    soundEngine.unlockNow();
    canvasCellClickRef.current = clientToArena(canvas, e.clientX, e.clientY, ARENA_W, ARENA_H);
  };

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    if (Math.hypot(dx, dy) >= 24) {
      padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
      if (Math.abs(dx) > Math.abs(dy)) {
        padMoveStepRef.current[slotId] = { dr: 0, dc: dx > 0 ? 1 : -1 };
      } else {
        padMoveStepRef.current[slotId] = { dr: dy > 0 ? 1 : -1, dc: 0 };
      }
    }
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padPlaceQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isMyTurn = activeSlotId === slotId;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} move cursor and place mark`}
        style={{
          ...(pressed || isMyTurn
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 ${isMyTurn ? 34 : 22}px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          opacity: isMyTurn ? 1 : 0.52,
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Grid3X3 className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {hud.score} pts · {isMyTurn ? 'Place!' : 'Wait'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Tic Tac Toe"
        subtitle="Tap board cell or steer cursor & press corner / Space · Shifting pieces mean zero draws!"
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
                  : 'border-sky-500/45 bg-[#141824] text-sky-200'
              }`}
            >
              <Timer className="h-3 w-3 text-sky-300" />
              {timeLeft}s
            </span>
            {hudPlayers.map((p) => (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs transition-transform ${
                  activeSlotId === p.id ? 'scale-105 ring-2 ring-amber-300' : ''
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
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasClick}
          className="block h-full w-full cursor-pointer"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(96,165,250,0.85)]">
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
          gameTitle="Tic Tac Toe"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Tic Tac Toe"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
