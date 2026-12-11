import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crown, Hand, ShieldAlert, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type Side = 'w' | 'b';
type PieceKind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

interface ChessPiece {
  side: Side;
  kind: PieceKind;
  moved: boolean;
}

type Board = (ChessPiece | null)[][];

interface ChessMove {
  fr: number;
  fc: number;
  tr: number;
  tc: number;
  capture?: boolean;
  castle?: 'k' | 'q';
  promo?: boolean;
}

interface ChessPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  score: number;
  captures: number;
  checks: number;
  cursorR: number;
  cursorC: number;
}

interface BurstFX {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 75;
const CELL = 62;
const BOARD_PX = CELL * 8; // 496
const BOARD_X = (ARENA_W - BOARD_PX) / 2; // 272
const BOARD_Y = (ARENA_H - BOARD_PX) / 2 + 8; // 60

const PIECE_VALUE: Record<PieceKind, number> = {
  p: 10,
  n: 30,
  b: 32,
  r: 50,
  q: 90,
  k: 200,
};

function createInitialBoard(): Board {
  const back: PieceKind[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: Board = Array.from({ length: 8 }, () => Array<ChessPiece | null>(8).fill(null));
  for (let c = 0; c < 8; c++) {
    board[0][c] = { side: 'b', kind: back[c], moved: false };
    board[1][c] = { side: 'b', kind: 'p', moved: false };
    board[6][c] = { side: 'w', kind: 'p', moved: false };
    board[7][c] = { side: 'w', kind: back[c], moved: false };
  }
  return board;
}

function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

function applyMove(board: Board, m: ChessMove): { next: Board; captured: ChessPiece | null } {
  const next = cloneBoard(board);
  const piece = next[m.fr][m.fc];
  const captured = next[m.tr][m.tc];
  if (!piece) return { next, captured: null };

  next[m.fr][m.fc] = null;
  let finalKind = piece.kind;
  if (piece.kind === 'p' && (m.tr === 0 || m.tr === 7)) {
    finalKind = 'q';
  }
  next[m.tr][m.tc] = { side: piece.side, kind: finalKind, moved: true };

  if (m.castle === 'k') {
    const rook = next[m.fr][7];
    if (rook) {
      next[m.fr][7] = null;
      next[m.fr][5] = { ...rook, moved: true };
    }
  } else if (m.castle === 'q') {
    const rook = next[m.fr][0];
    if (rook) {
      next[m.fr][0] = null;
      next[m.fr][3] = { ...rook, moved: true };
    }
  }

  return { next, captured };
}

function isSquareAttacked(board: Board, tr: number, tc: number, bySide: Side): boolean {
  const pawnDir = bySide === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const pr = tr + pawnDir;
    const pc = tc + dc;
    if (pr >= 0 && pr < 8 && pc >= 0 && pc < 8) {
      const p = board[pr][pc];
      if (p && p.side === bySide && p.kind === 'p') return true;
    }
  }

  const knightD = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightD) {
    const nr = tr + dr;
    const nc = tc + dc;
    if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
      const p = board[nr][nc];
      if (p && p.side === bySide && p.kind === 'n') return true;
    }
  }

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = tr + dr;
      const nc = tc + dc;
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = board[nr][nc];
        if (p && p.side === bySide && p.kind === 'k') return true;
      }
    }
  }

  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    for (let step = 1; step < 8; step++) {
      const r = tr + dr * step;
      const c = tc + dc * step;
      if (r < 0 || r >= 8 || c < 0 || c >= 8) break;
      const p = board[r][c];
      if (p) {
        if (p.side === bySide && (p.kind === 'r' || p.kind === 'q')) return true;
        break;
      }
    }
  }

  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    for (let step = 1; step < 8; step++) {
      const r = tr + dr * step;
      const c = tc + dc * step;
      if (r < 0 || r >= 8 || c < 0 || c >= 8) break;
      const p = board[r][c];
      if (p) {
        if (p.side === bySide && (p.kind === 'b' || p.kind === 'q')) return true;
        break;
      }
    }
  }

  return false;
}

function findKing(board: Board, side: Side): { r: number; c: number } | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.side === side && p.kind === 'k') return { r, c };
    }
  }
  return null;
}

function isInCheck(board: Board, side: Side): boolean {
  const kp = findKing(board, side);
  if (!kp) return false;
  return isSquareAttacked(board, kp.r, kp.c, side === 'w' ? 'b' : 'w');
}

function generatePseudoMoves(board: Board, side: Side): ChessMove[] {
  const moves: ChessMove[] = [];
  const enemy: Side = side === 'w' ? 'b' : 'w';

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || p.side !== side) continue;

      if (p.kind === 'p') {
        const dir = side === 'w' ? -1 : 1;
        const startRow = side === 'w' ? 6 : 1;
        const r1 = r + dir;
        if (r1 >= 0 && r1 < 8 && !board[r1][c]) {
          moves.push({ fr: r, fc: c, tr: r1, tc: c, promo: r1 === 0 || r1 === 7 });
          const r2 = r + dir * 2;
          if (r === startRow && !board[r2][c]) {
            moves.push({ fr: r, fc: c, tr: r2, tc: c });
          }
        }
        for (const dc of [-1, 1]) {
          const nc = c + dc;
          if (r1 >= 0 && r1 < 8 && nc >= 0 && nc < 8) {
            const target = board[r1][nc];
            if (target && target.side === enemy) {
              moves.push({
                fr: r,
                fc: c,
                tr: r1,
                tc: nc,
                capture: true,
                promo: r1 === 0 || r1 === 7,
              });
            }
          }
        }
      } else if (p.kind === 'n') {
        const jumps = [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1],
        ];
        for (const [dr, dc] of jumps) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
          const t = board[nr][nc];
          if (!t || t.side === enemy) {
            moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: Boolean(t) });
          }
        }
      } else if (p.kind === 'b' || p.kind === 'r' || p.kind === 'q') {
        const dirs: number[][] = [];
        if (p.kind === 'b' || p.kind === 'q') {
          dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
        }
        if (p.kind === 'r' || p.kind === 'q') {
          dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
        }
        for (const [dr, dc] of dirs) {
          for (let step = 1; step < 8; step++) {
            const nr = r + dr * step;
            const nc = c + dc * step;
            if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) break;
            const t = board[nr][nc];
            if (!t) {
              moves.push({ fr: r, fc: c, tr: nr, tc: nc });
            } else {
              if (t.side === enemy) {
                moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: true });
              }
              break;
            }
          }
        }
      } else if (p.kind === 'k') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (nr < 0 || nr >= 8 || nc < 0 || nc >= 8) continue;
            const t = board[nr][nc];
            if (!t || t.side === enemy) {
              moves.push({ fr: r, fc: c, tr: nr, tc: nc, capture: Boolean(t) });
            }
          }
        }
        // Castling
        if (!p.moved && !isInCheck(board, side)) {
          const kRook = board[r][7];
          if (
            kRook &&
            kRook.side === side &&
            kRook.kind === 'r' &&
            !kRook.moved &&
            !board[r][5] &&
            !board[r][6] &&
            !isSquareAttacked(board, r, 5, enemy) &&
            !isSquareAttacked(board, r, 6, enemy)
          ) {
            moves.push({ fr: r, fc: c, tr: r, tc: 6, castle: 'k' });
          }
          const qRook = board[r][0];
          if (
            qRook &&
            qRook.side === side &&
            qRook.kind === 'r' &&
            !qRook.moved &&
            !board[r][1] &&
            !board[r][2] &&
            !board[r][3] &&
            !isSquareAttacked(board, r, 3, enemy) &&
            !isSquareAttacked(board, r, 2, enemy)
          ) {
            moves.push({ fr: r, fc: c, tr: r, tc: 2, castle: 'q' });
          }
        }
      }
    }
  }
  return moves;
}

function getLegalMoves(board: Board, side: Side): ChessMove[] {
  const pseudo = generatePseudoMoves(board, side);
  return pseudo.filter((m) => {
    const { next } = applyMove(board, m);
    return !isInCheck(next, side);
  });
}

function evaluateBoard(board: Board, aiSide: Side): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const centerBonus = (3.5 - Math.abs(c - 3.5)) * 1.4 + (3.5 - Math.abs(r - 3.5)) * 1.1;
      const val = PIECE_VALUE[p.kind] * 10 + centerBonus;
      score += p.side === aiSide ? val : -val;
    }
  }
  return score;
}

function pickAiMove(board: Board, aiSide: Side): ChessMove | null {
  const legal = getLegalMoves(board, aiSide);
  if (legal.length === 0) return null;

  const enemy: Side = aiSide === 'w' ? 'b' : 'w';
  let bestMove = legal[0];
  let bestVal = -Infinity;

  // Sort captures/promotions first to speed up evaluation
  const ordered = [...legal].sort((a, b) => (b.capture ? 1 : 0) - (a.capture ? 1 : 0));

  for (const m of ordered) {
    const { next, captured } = applyMove(board, m);
    const oppMoves = getLegalMoves(next, enemy);
    if (oppMoves.length === 0) {
      if (isInCheck(next, enemy)) return m; // Instant checkmate!
    }

    let worstReply = Infinity;
    const sampleOpp = oppMoves.slice(0, 22);
    if (sampleOpp.length === 0) {
      worstReply = evaluateBoard(next, aiSide);
    } else {
      for (const om of sampleOpp) {
        const { next: afterOpp } = applyMove(next, om);
        const ev = evaluateBoard(afterOpp, aiSide);
        if (ev < worstReply) worstReply = ev;
      }
    }

    const tacticalBonus =
      (captured ? PIECE_VALUE[captured.kind] * 2.5 : 0) +
      (m.promo ? 80 : 0) +
      (isInCheck(next, enemy) ? 24 : 0) +
      Math.random() * 4;

    const totalScore = worstReply + tacticalBonus;
    if (totalScore > bestVal) {
      bestVal = totalScore;
      bestMove = m;
    }
  }
  return bestMove;
}

function drawStauntonPiece(
  ctx: CanvasRenderingContext2D,
  piece: ChessPiece,
  cx: number,
  cy: number,
  radius: number,
  isSelected: boolean
) {
  const isWhite = piece.side === 'w';
  ctx.save();
  ctx.translate(cx, cy);

  if (isSelected) {
    ctx.translate(0, -5);
    ctx.scale(1.08, 1.08);
  }

  // Ground contact shadow
  ctx.fillStyle = 'rgba(7, 5, 14, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, radius * 0.72, radius * 0.68, radius * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  const bodyGrad = ctx.createLinearGradient(-radius * 0.6, -radius * 0.8, radius * 0.6, radius * 0.8);
  if (isWhite) {
    bodyGrad.addColorStop(0, '#FFFDF7');
    bodyGrad.addColorStop(0.55, '#E8DFCA');
    bodyGrad.addColorStop(1, '#B39E7C');
  } else {
    bodyGrad.addColorStop(0, '#475569');
    bodyGrad.addColorStop(0.45, '#1E293B');
    bodyGrad.addColorStop(1, '#070B14');
  }

  const strokeCol = isWhite ? '#3F2816' : '#FDE68A';
  const accentCol = isWhite ? '#92400E' : '#F59E0B';

  ctx.fillStyle = bodyGrad;
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';

  // Sculpted Pedestal Base shared across Staunton set
  ctx.beginPath();
  ctx.moveTo(-radius * 0.64, radius * 0.68);
  ctx.lineTo(radius * 0.64, radius * 0.68);
  ctx.lineTo(radius * 0.54, radius * 0.44);
  ctx.lineTo(-radius * 0.54, radius * 0.44);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (piece.kind === 'p') {
    ctx.beginPath();
    ctx.moveTo(-radius * 0.38, radius * 0.44);
    ctx.quadraticCurveTo(-radius * 0.2, 0, -radius * 0.14, -radius * 0.18);
    ctx.lineTo(radius * 0.14, -radius * 0.18);
    ctx.quadraticCurveTo(radius * 0.2, 0, radius * 0.38, radius * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Collar
    ctx.beginPath();
    ctx.ellipse(0, -radius * 0.18, radius * 0.24, radius * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Finial orb
    ctx.beginPath();
    ctx.arc(0, -radius * 0.4, radius * 0.24, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (piece.kind === 'r') {
    ctx.beginPath();
    ctx.moveTo(-radius * 0.42, radius * 0.44);
    ctx.lineTo(-radius * 0.32, -radius * 0.36);
    ctx.lineTo(-radius * 0.44, -radius * 0.36);
    ctx.lineTo(-radius * 0.44, -radius * 0.68);
    ctx.lineTo(-radius * 0.24, -radius * 0.68);
    ctx.lineTo(-radius * 0.24, -radius * 0.52);
    ctx.lineTo(-radius * 0.08, -radius * 0.52);
    ctx.lineTo(-radius * 0.08, -radius * 0.68);
    ctx.lineTo(radius * 0.08, -radius * 0.68);
    ctx.lineTo(radius * 0.08, -radius * 0.52);
    ctx.lineTo(radius * 0.24, -radius * 0.52);
    ctx.lineTo(radius * 0.24, -radius * 0.68);
    ctx.lineTo(radius * 0.44, -radius * 0.68);
    ctx.lineTo(radius * 0.44, -radius * 0.36);
    ctx.lineTo(radius * 0.32, -radius * 0.36);
    ctx.lineTo(radius * 0.42, radius * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (piece.kind === 'n') {
    ctx.beginPath();
    ctx.moveTo(-radius * 0.42, radius * 0.44);
    ctx.quadraticCurveTo(-radius * 0.45, -radius * 0.2, -radius * 0.14, -radius * 0.68);
    ctx.lineTo(-radius * 0.02, -radius * 0.78);
    ctx.lineTo(radius * 0.14, -radius * 0.56);
    ctx.lineTo(radius * 0.46, -radius * 0.26);
    ctx.lineTo(radius * 0.34, -radius * 0.06);
    ctx.quadraticCurveTo(radius * 0.1, -radius * 0.16, radius * 0.08, 0);
    ctx.quadraticCurveTo(radius * 0.32, radius * 0.18, radius * 0.36, radius * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Eye & Bridle highlight
    ctx.fillStyle = accentCol;
    ctx.beginPath();
    ctx.arc(radius * 0.12, -radius * 0.38, 2.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (piece.kind === 'b') {
    ctx.beginPath();
    ctx.moveTo(-radius * 0.4, radius * 0.44);
    ctx.quadraticCurveTo(-radius * 0.28, 0, -radius * 0.24, -radius * 0.16);
    ctx.quadraticCurveTo(-radius * 0.34, -radius * 0.52, 0, -radius * 0.72);
    ctx.quadraticCurveTo(radius * 0.34, -radius * 0.52, radius * 0.24, -radius * 0.16);
    ctx.quadraticCurveTo(radius * 0.28, 0, radius * 0.4, radius * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Mitre cleft
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-radius * 0.08, -radius * 0.48);
    ctx.lineTo(radius * 0.14, -radius * 0.28);
    ctx.stroke();
    // Finial orb
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, -radius * 0.78, radius * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (piece.kind === 'q') {
    ctx.beginPath();
    ctx.moveTo(-radius * 0.46, radius * 0.44);
    ctx.quadraticCurveTo(-radius * 0.26, 0, -radius * 0.48, -radius * 0.52);
    ctx.lineTo(-radius * 0.24, -radius * 0.24);
    ctx.lineTo(-radius * 0.14, -radius * 0.66);
    ctx.lineTo(0, -radius * 0.28);
    ctx.lineTo(radius * 0.14, -radius * 0.66);
    ctx.lineTo(radius * 0.24, -radius * 0.24);
    ctx.lineTo(radius * 0.48, -radius * 0.52);
    ctx.quadraticCurveTo(radius * 0.26, 0, radius * 0.46, radius * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Crown jewel tips
    ctx.fillStyle = accentCol;
    [-0.48, -0.14, 0.14, 0.48].forEach((tx, idx) => {
      ctx.beginPath();
      ctx.arc(radius * tx, idx === 1 || idx === 2 ? -radius * 0.68 : -radius * 0.54, 3.2, 0, Math.PI * 2);
      ctx.fill();
    });
  } else {
    // King
    ctx.beginPath();
    ctx.moveTo(-radius * 0.46, radius * 0.44);
    ctx.quadraticCurveTo(-radius * 0.24, 0, -radius * 0.42, -radius * 0.42);
    ctx.lineTo(-radius * 0.16, -radius * 0.54);
    ctx.lineTo(0, -radius * 0.42);
    ctx.lineTo(radius * 0.16, -radius * 0.54);
    ctx.lineTo(radius * 0.42, -radius * 0.42);
    ctx.quadraticCurveTo(radius * 0.24, 0, radius * 0.46, radius * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Royal Cross Finial
    ctx.strokeStyle = isWhite ? '#92400E' : '#FDE047';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.48);
    ctx.lineTo(0, -radius * 0.84);
    ctx.moveTo(-radius * 0.17, -radius * 0.7);
    ctx.lineTo(radius * 0.17, -radius * 0.7);
    ctx.stroke();
  }

  // Gloss specular glint
  ctx.fillStyle = isWhite ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.18)';
  ctx.beginPath();
  ctx.ellipse(-radius * 0.16, radius * 0.54, radius * 0.26, radius * 0.05, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export const ChessGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<ChessPlayer[]>([]);
  const [activeSlotId, setActiveSlotId] = useState<number>(1);
  const [activeSide, setActiveSide] = useState<Side>('w');
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const padStepQueueRef = useRef<Record<number, { dr: number; dc: number }>>({});
  const padActionQueueRef = useRef<Record<number, boolean>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const canvasClickRef = useRef<{ r: number; c: number } | null>(null);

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
    const players: ChessPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        score: 0,
        captures: 0,
        checks: 0,
        cursorR: idx % 2 === 0 ? 6 : 1,
        cursorC: idx < 2 ? 4 : 3,
      };
    });

    let board = createInitialBoard();
    let ply = 0;
    let selectedSquare: { r: number; c: number } | null = null;
    let legalFromSelected: ChessMove[] = [];
    let lastMove: ChessMove | null = null;
    let aiThinkTimer = 0;
    let finishDelayTimer = 0;
    let finishPending = false;

    const bursts: BurstFX[] = [];
    const floats: FloatText[] = [];

    let countdownTimer = 1.65;
    let lastCountMark = 3;
    let remaining = MATCH_DURATION;
    let finished = false;
    let hudSync = 0;
    let countdownClearTimer: number | null = null;

    setHudPlayers([...players]);
    setActiveSlotId(players[0].id);
    setActiveSide('w');
    setTimeLeft(MATCH_DURATION);

    const getActivePlayerIdx = () => ply % players.length;
    const getCurrentSide = (): Side => (ply % 2 === 0 ? 'w' : 'b');

    const spawnBurst = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count; i++) {
        if (bursts.length >= 90) bursts.shift();
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.35;
        const spd = 70 + Math.random() * 190;
        bursts.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color,
          life: 0.55 + Math.random() * 0.25,
          size: 3.5 + Math.random() * 3.5,
        });
      }
    };

    const spawnFloat = (x: number, y: number, text: string, color: string) => {
      if (floats.length >= 14) floats.shift();
      floats.push({ x, y, text, color, life: 1.0 });
    };

    const executeMove = (move: ChessMove, actorIdx: number) => {
      const actor = players[actorIdx];
      const side = getCurrentSide();
      const enemy: Side = side === 'w' ? 'b' : 'w';
      const { next, captured } = applyMove(board, move);
      board = next;
      lastMove = move;
      selectedSquare = null;
      legalFromSelected = [];

      const tx = BOARD_X + move.tc * CELL + CELL / 2;
      const ty = BOARD_Y + move.tr * CELL + CELL / 2;

      if (captured) {
        const pts = PIECE_VALUE[captured.kind];
        actor.score += pts;
        actor.captures += 1;
        soundEngine.playChessMove(true);
        spawnBurst(tx, ty, actor.color, 20);
        spawnFloat(tx, ty - 14, `+${pts}`, '#FDE047');
      } else {
        actor.score += 2;
        soundEngine.playChessMove(false);
        spawnBurst(tx, ty, '#CBD5E1', 6);
      }

      if (move.promo) {
        actor.score += 35;
        spawnBurst(tx, ty, '#FACC15', 22);
        spawnFloat(tx, ty - 34, 'QUEEN +35!', '#FACC15');
      }

      const oppLegal = getLegalMoves(board, enemy);
      const inCheckNow = isInCheck(board, enemy);

      if (inCheckNow) {
        actor.checks += 1;
        if (oppLegal.length === 0) {
          // Checkmate!
          actor.score += 200;
          soundEngine.playTrophy();
          spawnBurst(tx, ty, '#FACC15', 32);
          spawnFloat(ARENA_W / 2, ARENA_H / 2, 'CHECKMATE! +200', '#FDE047');
          finishPending = true;
          finishDelayTimer = 1.4;
          return;
        } else {
          actor.score += 15;
          spawnFloat(tx, ty - 34, 'CHECK! +15', '#FB7185');
        }
      } else if (oppLegal.length === 0) {
        // Stalemate bonus & wrap
        soundEngine.playClick();
        spawnFloat(ARENA_W / 2, ARENA_H / 2, 'STALEMATE!', '#38BDF8');
        finishPending = true;
        finishDelayTimer = 1.3;
        return;
      }

      ply += 1;
      const nextIdx = getActivePlayerIdx();
      setActiveSlotId(players[nextIdx].id);
      setActiveSide(getCurrentSide());
      if (players[nextIdx].isAi) {
        aiThinkTimer = 0.45;
      }
    };

    const trySelectOrMoveSquare = (r: number, c: number, actorIdx: number) => {
      const side = getCurrentSide();
      const clickedPiece = board[r][c];
      const matchingMove = legalFromSelected.find((m) => m.tr === r && m.tc === c);

      if (matchingMove) {
        executeMove(matchingMove, actorIdx);
        return;
      }

      if (clickedPiece && clickedPiece.side === side) {
        selectedSquare = { r, c };
        legalFromSelected = getLegalMoves(board, side).filter(
          (m) => m.fr === r && m.fc === c
        );
        soundEngine.playClick();
      } else {
        selectedSquare = null;
        legalFromSelected = [];
      }
    };

    const handleSquareDelta = (slotId: number, dr: number, dc: number) => {
      if (countdownTimer > 0 || finishPending || finished || isPausedRef.current) return;
      const actorIdx = getActivePlayerIdx();
      const actor = players[actorIdx];
      if (actor.id !== slotId || actor.isAi) return;
      actor.cursorR = Math.max(0, Math.min(7, actor.cursorR + dr));
      actor.cursorC = Math.max(0, Math.min(7, actor.cursorC + dc));
      soundEngine.playClick();
    };

    const keyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w') handleSquareDelta(1, -1, 0);
      else if (k === 's') handleSquareDelta(1, 1, 0);
      else if (k === 'a') handleSquareDelta(1, 0, -1);
      else if (k === 'd') handleSquareDelta(1, 0, 1);
      else if (e.key === ' ') {
        e.preventDefault();
        padActionQueueRef.current[1] = true;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        handleSquareDelta(2, -1, 0);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        handleSquareDelta(2, 1, 0);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSquareDelta(2, 0, -1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSquareDelta(2, 0, 1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        padActionQueueRef.current[2] = true;
      } else if (k === 'i') handleSquareDelta(3, -1, 0);
      else if (k === 'k') handleSquareDelta(3, 1, 0);
      else if (k === 'j') handleSquareDelta(3, 0, -1);
      else if (k === 'l') handleSquareDelta(3, 0, 1);
      else if (k === 'u') padActionQueueRef.current[3] = true;
      else if (e.code === 'Numpad8') handleSquareDelta(4, -1, 0);
      else if (e.code === 'Numpad2') handleSquareDelta(4, 1, 0);
      else if (e.code === 'Numpad4') handleSquareDelta(4, 0, -1);
      else if (e.code === 'Numpad6') handleSquareDelta(4, 0, 1);
      else if (e.code === 'Numpad0' || k === 'r') padActionQueueRef.current[4] = true;
    };

    window.addEventListener('keydown', keyDown);

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      let winningHumanIds: (1 | 2 | 3 | 4)[] = [];
      let headline = '';
      let subline = 'Blitz clock complete!';

      if (selectedMode === '2v2') {
        const teamA = (players[0]?.score ?? 0) + (players[2]?.score ?? 0);
        const teamB = (players[1]?.score ?? 0) + (players[3]?.score ?? 0);
        const aWins = teamA >= teamB;
        headline = aWins ? 'Team White (P1 + P3) Wins!' : 'Team Black (P2 + P4) Wins!';
        winningHumanIds = aWins ? [1, 3] : [2, 4];
        subline = `Team Blitz Score: ${teamA} vs ${teamB}`;
      } else {
        const ranked = [...players].sort((a, b) => b.score - a.score);
        const top = ranked[0];
        headline = `${top.name} Wins!`;
        winningHumanIds = players
          .filter((p) => !p.isAi && p.score === top.score)
          .map((p) => p.id);
        subline = `${top.captures} captures · ${top.checks} checks!`;
      }

      const ranked = [...players].sort((a, b) => b.score - a.score);
      const topScore = ranked[0]?.score ?? 0;
      const entries = ranked.map((p) => ({
        slotId: p.id,
        name: p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `${p.score} pts`,
        numericScore: p.score,
        isWinner:
          selectedMode === '2v2'
            ? winningHumanIds.includes(p.id)
            : p.score === topScore,
      }));

      const highlights = [
        `Top Capturer: ${[...players].sort((a, b) => b.captures - a.captures)[0]?.name ?? 'P1'}`,
        `Checks Delivered: ${players.reduce((s, p) => s + p.checks, 0)}`,
      ];

      const res: MatchResult = {
        headline,
        subline,
        highlights,
        entries,
        winningHumanIds,
      };
      soundEngine.playVictory();
      setResult(res);
      onMatchComplete(res);
    };

    const renderScene = () => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#090710');
      // Candlelit Royal Mahogany Chess Parlor Backdrop
      const bg = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        60,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      bg.addColorStop(0, '#271738');
      bg.addColorStop(0.6, '#160E24');
      bg.addColorStop(1, '#090710');
      ctx.fillStyle = bg;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Subtle side turn banner plates (Left & Right)
      const activeIdx = getActivePlayerIdx();
      const activePlayer = players[activeIdx];
      const curSide = getCurrentSide();

      // Draw Side Turn Status Panel Left
      ctx.save();
      ctx.fillStyle = 'rgba(20, 14, 34, 0.85)';
      ctx.strokeStyle = activePlayer.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(22, BOARD_Y + 24, 212, 134, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '700 12px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ACTIVE TURN', 128, BOARD_Y + 52);

      ctx.fillStyle = activePlayer.color;
      ctx.font = '900 20px Outfit, sans-serif';
      ctx.fillText(activePlayer.name, 128, BOARD_Y + 82);

      ctx.fillStyle = curSide === 'w' ? '#FFFDF5' : '#334155';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(54, BOARD_Y + 98, 148, 34, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = curSide === 'w' ? '#1E293B' : '#FEF08A';
      ctx.font = '900 13px Outfit, sans-serif';
      ctx.fillText(curSide === 'w' ? 'PLAYING IVORY' : 'PLAYING OBSIDIAN', 128, BOARD_Y + 120);
      ctx.restore();

      // Right side scoring guide
      ctx.save();
      ctx.fillStyle = 'rgba(20, 14, 34, 0.85)';
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(ARENA_W - 234, BOARD_Y + 24, 212, 162, 16);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FDE047';
      ctx.font = '900 13px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BLITZ POINTS', ARENA_W - 128, BOARD_Y + 50);
      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 12px Outfit, sans-serif';
      const legend = [
        'Pawn +10 · Knight/Bish +30',
        'Rook +50 · Queen +90',
        'Deliver Check: +15',
        'Checkmate Bonus: +200',
        'Tap piece & green ring!',
      ];
      legend.forEach((line, idx) => {
        ctx.fillText(line, ARENA_W - 128, BOARD_Y + 78 + idx * 22);
      });
      ctx.restore();

      // Carved Mahogany Board Frame with Brass Rim
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 32;
      ctx.fillStyle = '#3B1B0C';
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(BOARD_X - 24, BOARD_Y - 24, BOARD_PX + 48, BOARD_PX + 48, 16);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Inner brass hairline
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(BOARD_X - 3, BOARD_Y - 3, BOARD_PX + 6, BOARD_PX + 6, 6);
      ctx.stroke();

      const whiteKing = findKing(board, 'w');
      const blackKing = findKing(board, 'b');
      const wCheck = isInCheck(board, 'w');
      const bCheck = isInCheck(board, 'b');

      // 8x8 Inlaid Walnut & Ivory Tiles
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const sx = BOARD_X + c * CELL;
          const sy = BOARD_Y + r * CELL;
          const isLight = (r + c) % 2 === 0;
          ctx.fillStyle = isLight ? '#F3E5CB' : '#6F4429';
          ctx.beginPath();
          ctx.roundRect(sx + 0.5, sy + 0.5, CELL - 1, CELL - 1, 3);
          ctx.fill();

          // Subtle bevel sheen
          ctx.fillStyle = isLight ? 'rgba(255,255,255,0.22)' : 'rgba(0,0,0,0.16)';
          ctx.beginPath();
          ctx.roundRect(sx + 1, sy + 1, CELL - 2, 3, 1.5);
          ctx.fill();

          // Last move amber highlight
          if (
            lastMove &&
            ((lastMove.fr === r && lastMove.fc === c) || (lastMove.tr === r && lastMove.tc === c))
          ) {
            ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
            ctx.beginPath();
            ctx.roundRect(sx + 1, sy + 1, CELL - 2, CELL - 2, 4);
            ctx.fill();
          }

          // Check crimson danger glow
          if (
            (wCheck && whiteKing && whiteKing.r === r && whiteKing.c === c) ||
            (bCheck && blackKing && blackKing.r === r && blackKing.c === c)
          ) {
            const checkGrad = ctx.createRadialGradient(
              sx + CELL / 2,
              sy + CELL / 2,
              4,
              sx + CELL / 2,
              sy + CELL / 2,
              CELL * 0.65
            );
            checkGrad.addColorStop(0, 'rgba(244, 63, 94, 0.78)');
            checkGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
            ctx.fillStyle = checkGrad;
            ctx.beginPath();
            ctx.roundRect(sx + 1, sy + 1, CELL - 2, CELL - 2, 4);
            ctx.fill();
          }

          // Selected piece tile glow
          if (selectedSquare && selectedSquare.r === r && selectedSquare.c === c) {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.34)';
            ctx.beginPath();
            ctx.roundRect(sx + 2, sy + 2, CELL - 4, CELL - 4, 6);
            ctx.fill();
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 3;
            ctx.stroke();
          }
        }
      }

      // Rank & File Engraved Coordinates
      ctx.fillStyle = '#FDE68A';
      ctx.font = '800 11px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const files = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      for (let i = 0; i < 8; i++) {
        ctx.fillText(files[i], BOARD_X + i * CELL + CELL / 2, BOARD_Y + BOARD_PX + 13);
        ctx.fillText(String(8 - i), BOARD_X - 13, BOARD_Y + i * CELL + CELL / 2);
      }

      // Legal move indicators
      for (const m of legalFromSelected) {
        const mx = BOARD_X + m.tc * CELL + CELL / 2;
        const my = BOARD_Y + m.tr * CELL + CELL / 2;
        if (m.capture) {
          ctx.strokeStyle = '#EF4444';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(mx, my, CELL * 0.42, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(34, 197, 94, 0.85)';
          ctx.strokeStyle = '#DCFCE7';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(mx, my, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Active player cursor frame (for Corner Pad / Keyboard control)
      if (!activePlayer.isAi) {
        const curX = BOARD_X + activePlayer.cursorC * CELL;
        const curY = BOARD_Y + activePlayer.cursorR * CELL;
        ctx.strokeStyle = activePlayer.color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.roundRect(curX + 3, curY + 3, CELL - 6, CELL - 6, 8);
        ctx.stroke();
      }

      // Draw all Staunton Pieces
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const piece = board[r][c];
          if (!piece) continue;
          const px = BOARD_X + c * CELL + CELL / 2;
          const py = BOARD_Y + r * CELL + CELL / 2;
          const sel = Boolean(selectedSquare && selectedSquare.r === r && selectedSquare.c === c);
          drawStauntonPiece(ctx, piece, px, py, CELL * 0.44, sel);
        }
      }

      // Particles & Floating Texts
      for (const b of bursts) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, b.life * 1.4));
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const fl of floats) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, fl.life * 1.3));
        ctx.font = '900 20px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        ctx.strokeText(fl.text, fl.x, fl.y);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, fl.x, fl.y);
        ctx.restore();
      }
      endFullStage(ctx);
    };

    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        if (countdownTimer > 0) {
          countdownTimer -= dt;
          const n = Math.ceil(countdownTimer * 1.8);
          if (n !== lastCountMark && n >= 1 && n <= 3) {
            lastCountMark = n;
            soundEngine.playCountdownTick(false);
            setCountdownText(String(n));
          }
          if (countdownTimer <= 0) {
            soundEngine.playCountdownTick(true);
            setCountdownText('PLAY!');
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          if (finishPending) {
            finishDelayTimer -= dt;
            if (finishDelayTimer <= 0) {
              finalizeMatch();
            }
          } else {
            remaining = Math.max(0, remaining - dt);
            if (remaining <= 0) {
              finalizeMatch();
            }
          }

          // Process canvas direct tap/click
          if (canvasClickRef.current && !finishPending) {
            const clickSq = canvasClickRef.current;
            canvasClickRef.current = null;
            const actorIdx = getActivePlayerIdx();
            if (!players[actorIdx].isAi) {
              players[actorIdx].cursorR = clickSq.r;
              players[actorIdx].cursorC = clickSq.c;
              trySelectOrMoveSquare(clickSq.r, clickSq.c, actorIdx);
            }
          }

          // Process corner pad cursor steps & actions
          const actorIdx = getActivePlayerIdx();
          const actor = players[actorIdx];
          if (!actor.isAi && !finishPending) {
            const step = padStepQueueRef.current[actor.id];
            if (step) {
              padStepQueueRef.current[actor.id] = { dr: 0, dc: 0 };
              if (step.dr !== 0 || step.dc !== 0) {
                actor.cursorR = Math.max(0, Math.min(7, actor.cursorR + step.dr));
                actor.cursorC = Math.max(0, Math.min(7, actor.cursorC + step.dc));
                soundEngine.playClick();
              }
            }
            if (padActionQueueRef.current[actor.id]) {
              padActionQueueRef.current[actor.id] = false;
              trySelectOrMoveSquare(actor.cursorR, actor.cursorC, actorIdx);
            }
          } else if (actor.isAi && !finishPending) {
            aiThinkTimer -= dt;
            if (aiThinkTimer <= 0) {
              const aiMove = pickAiMove(board, getCurrentSide());
              if (aiMove) {
                executeMove(aiMove, actorIdx);
              } else {
                finishPending = true;
                finishDelayTimer = 0.6;
              }
            }
          }
        }

        // Update FX
        for (let i = bursts.length - 1; i >= 0; i--) {
          const b = bursts[i];
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.vx *= 0.94;
          b.vy *= 0.94;
          b.life -= dt;
          if (b.life <= 0) bursts.splice(i, 1);
        }

        for (let i = floats.length - 1; i >= 0; i--) {
          const fl = floats[i];
          fl.y -= 32 * dt;
          fl.life -= dt;
          if (fl.life <= 0) floats.splice(i, 1);
        }

        hudSync += dt;
        if (hudSync >= 0.1) {
          hudSync = 0;
          setTimeLeft(Math.ceil(remaining));
          setHudPlayers(players.map((p) => ({ ...p })));
        }
      }

      renderScene();
      if (!finished) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      window.removeEventListener('keydown', keyDown);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { x: ax, y: ay } = clientToArena(canvas, e.clientX, e.clientY, ARENA_W, ARENA_H);

    const c = Math.floor((ax - BOARD_X) / CELL);
    const r = Math.floor((ay - BOARD_Y) / CELL);
    if (r >= 0 && r < 8 && c >= 0 && c < 8) {
      canvasClickRef.current = { r, c };
    }
  };

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    const threshold = 24;
    if (Math.abs(dx) >= threshold || Math.abs(dy) >= threshold) {
      const dr = Math.abs(dy) > Math.abs(dx) ? (dy > 0 ? 1 : -1) : 0;
      const dc = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : -1) : 0;
      padStepQueueRef.current[slotId] = { dr, dc };
      padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    }
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (origin && origin.pointerId === e.pointerId) {
      const movedDist = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
      if (movedDist < 12) {
        padActionQueueRef.current[slotId] = true;
      }
    }
    padOriginRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const isTurn = activeSlotId === slotId;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={(e) => endRoundPad(slotId, e)}
        onPointerCancel={() => {
          padOriginRef.current[slotId] = null;
          setPressedPads((prev) => ({ ...prev, [slotId]: false }));
        }}
        aria-label={`${slot.label} chess move control`}
        style={{
          ...(pressed || isTurn
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 32px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95 ${
          isTurn ? 'scale-105' : 'opacity-80'
        }`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Crown className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {hud.score} pts · {isTurn ? 'Move!' : 'Wait'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Chess"
        subtitle="Tap board square directly OR drag corner pad + tap to pick & move your sculpted piece!"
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
                timeLeft <= 12
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-slate-400/50 bg-[#141824] text-slate-100'
              }`}
            >
              <Timer className="h-3 w-3 text-amber-300" />
              {timeLeft}s
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-[#141824] px-2.5 py-0.5 font-display text-[11px] font-extrabold text-amber-200">
              <ShieldAlert className="h-3 w-3 text-amber-300" />
              {activeSide === 'w' ? 'Ivory Turn' : 'Obsidian Turn'}
            </span>
            {hudPlayers.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                style={{
                  borderColor: activeSlotId === p.id ? '#FDE047' : p.color,
                }}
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
          onPointerDown={handleCanvasPointerDown}
          className="block h-full w-full cursor-pointer"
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
          gameTitle="Chess"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Chess"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
