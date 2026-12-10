import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dices, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage, StageFrame } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface LudoPawn {
  id: number; // 0..2 per player
  progress: number; // -1 = yard, 0..50 = outer track, 51..55 = home stretch, 56 = home crown
  x: number;
  y: number;
  targetX: number;
  targetY: number;
}

interface LudoPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  darkColor: string;
  startTrackIdx: number;
  pawns: LudoPawn[];
  score: number;
  captures: number;
  sixes: number;
  homeCount: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 75;
const CELL = 32;
const BOARD_PX = CELL * 15; // 480
const BOARD_X0 = (ARENA_W - BOARD_PX) / 2;
const BOARD_Y0 = (ARENA_H - BOARD_PX) / 2 + 4;

// Exact 52-cell clockwise outer track on 15x15 Ludo grid
const OUTER_TRACK: Array<[number, number]> = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [7, 0], [8, 0],
  [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7], [14, 8],
  [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14], [6, 14],
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7], [0, 6],
];

const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

const HOME_STRETS: Record<1 | 2 | 3 | 4, Array<[number, number]>> = {
  1: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 7.65]], // Bottom-Left Red -> up col 7
  2: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6.35]],    // Top-Right Blue -> down col 7
  3: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6.35, 7]],    // Top-Left Green -> right row 7
  4: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [7.65, 7]], // Bottom-Right Yellow -> left row 7
};

const YARD_SPOTS: Record<1 | 2 | 3 | 4, Array<[number, number]>> = {
  1: [[1.9, 11.4], [3.6, 11.4], [2.75, 13.0]],
  2: [[10.4, 1.9], [12.1, 1.9], [11.25, 3.5]],
  3: [[1.9, 1.9], [3.6, 1.9], [2.75, 3.5]],
  4: [[10.4, 11.4], [12.1, 11.4], [11.25, 13.0]],
};

const START_INDICES: Record<1 | 2 | 3 | 4, number> = {
  1: 39, // Bottom-Left Red (6,13)
  2: 13, // Top-Right Blue (8,1)
  3: 0,  // Top-Left Green (1,6)
  4: 26, // Bottom-Right Yellow (13,8)
};

function gridToPx(col: number, row: number): { x: number; y: number } {
  return {
    x: BOARD_X0 + (col + 0.5) * CELL,
    y: BOARD_Y0 + (row + 0.5) * CELL,
  };
}

function getPawnCoords(player: LudoPlayer, pawnId: number, progress: number): { x: number; y: number } {
  if (progress < 0) {
    const [c, r] = YARD_SPOTS[player.id][pawnId];
    return gridToPx(c, r);
  }
  if (progress <= 50) {
    const idx = (player.startTrackIdx + progress) % 52;
    const [c, r] = OUTER_TRACK[idx];
    return gridToPx(c, r);
  }
  const homeIdx = Math.min(5, progress - 51);
  const [c, r] = HOME_STRETS[player.id][homeIdx];
  return gridToPx(c, r);
}

export const LudoGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<LudoPlayer[]>([]);
  const [activeSlotId, setActiveSlotId] = useState<number>(1);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const padActionQueueRef = useRef<Record<number, boolean>>({});
  const padCycleDirRef = useRef<Record<number, number>>({});
  const canvasClickRef = useRef<{ x: number; y: number } | null>(null);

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

    const darkColors: Record<number, string> = {
      1: '#991B1B',
      2: '#1E40AF',
      3: '#166534',
      4: '#A16207',
    };

    const total = playerCount === 1 ? 2 : playerCount;
    const players: LudoPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const p: LudoPlayer = {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        darkColor: darkColors[slot.id],
        startTrackIdx: START_INDICES[slot.id],
        pawns: [],
        score: 0,
        captures: 0,
        sixes: 0,
        homeCount: 0,
        };
      // Start 1 pawn already on Start Star for instant Turn-1 excitement, 2 in Yard
      p.pawns = [0, 1, 2].map((pid) => {
        const prog = pid === 0 ? 0 : -1;
        const pos = getPawnCoords(p, pid, prog);
        return { id: pid, progress: prog, x: pos.x, y: pos.y, targetX: pos.x, targetY: pos.y };
      });
      return p;
    });

    type TurnPhase = 'WAIT_ROLL' | 'ROLLING' | 'CHOOSE' | 'HOPPING';
    let turnIdx = 0;
    let phase: TurnPhase = 'WAIT_ROLL';
    let diceValue = 6;
    let rollTimer = 0;
    let autoChooseTimer = 0;
    let legalPawnIds: number[] = [];
    let selectedLegalIdx = 0;
    let streakSixes = 0;
    let aiThinkTimer = 0.55;

    let hopPawn: { player: LudoPlayer; pawn: LudoPawn; stepsLeft: number; hopProgress: number } | null = null;

    const particles: Array<{ x: number; y: number; vx: number; vy: number; color: string; life: number; size: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 2.0;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p, pawns: p.pawns.map((pw) => ({ ...pw })) })));
      setActiveSlotId(players[turnIdx].id);
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    const isTeammate = (a: LudoPlayer, b: LudoPlayer) => {
      if (selectedMode !== '2v2') return false;
      const teamA = (id: number) => id === 1 || id === 3;
      return teamA(a.id) === teamA(b.id);
    };

    const spawnBurst = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 50 + Math.random() * 190;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.4 + Math.random() * 0.3,
          size: 3 + Math.random() * 4,
        });
      }
    };

    const getLegalPawns = (p: LudoPlayer, roll: number): number[] => {
      const legal: number[] = [];
      for (const pw of p.pawns) {
        if (pw.progress === 56) continue;
        if (pw.progress === -1) {
          if (roll === 6) legal.push(pw.id);
        } else if (pw.progress + roll <= 56) {
          legal.push(pw.id);
        }
      }
      return legal;
    };

    const advanceTurn = (bonus = false) => {
      if (!bonus || streakSixes >= 2) {
        turnIdx = (turnIdx + 1) % players.length;
        streakSixes = 0;
      }
      phase = 'WAIT_ROLL';
      aiThinkTimer = 0.5;
      syncHud();
    };

    const beginRoll = (p: LudoPlayer) => {
      if (phase !== 'WAIT_ROLL') return;
      phase = 'ROLLING';
      rollTimer = 0.44;
      // Slightly generous arcade die distribution so game stays lively
      diceValue = Math.random() < 0.22 ? 6 : 1 + Math.floor(Math.random() * 6);
      if (diceValue === 6) {
        p.sixes += 1;
        streakSixes += 1;
      } else {
        streakSixes = 0;
      }
      soundEngine.playDiceRoll();
    };

    const executePawnMove = (p: LudoPlayer, pawnId: number) => {
      const pw = p.pawns[pawnId];
      if (!pw) {
        advanceTurn(false);
        return;
      }
      if (pw.progress === -1) {
        // Deploy straight to Start Star
        pw.progress = 0;
        const pos = getPawnCoords(p, pw.id, 0);
        pw.targetX = pos.x;
        pw.targetY = pos.y;
        p.score += 6;
        spawnBurst(pos.x, pos.y, p.color, 12);
        soundEngine.playTokenHop();
        phase = 'HOPPING';
        hopPawn = { player: p, pawn: pw, stepsLeft: 0, hopProgress: 0.2 };
      } else {
        phase = 'HOPPING';
        hopPawn = { player: p, pawn: pw, stepsLeft: diceValue, hopProgress: 0 };
      }
    };

    const drawTableAndBoard = (stage: StageFrame) => {
      // Rich artisan walnut desk surface
      const desk = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        100,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      desk.addColorStop(0, '#3F2312');
      desk.addColorStop(0.6, '#241309');
      desk.addColorStop(1, '#110804');
      ctx.fillStyle = desk;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Mahogany wood grain bands
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2;
      for (let y = stage.visibleTop + 30; y < stage.visibleBottom; y += 68) {
        ctx.beginPath();
        ctx.moveTo(stage.visibleLeft, y);
        ctx.bezierCurveTo(
          stage.visibleLeft + stage.visibleW * 0.34,
          y + 14,
          stage.visibleLeft + stage.visibleW * 0.68,
          y - 14,
          stage.visibleRight,
          y
        );
        ctx.stroke();
      }

      // Carved Oak Outer Frame & Drop Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.beginPath();
      ctx.roundRect(BOARD_X0 - 16, BOARD_Y0 - 10, BOARD_PX + 32, BOARD_PX + 32, 22);
      ctx.fill();

      const oak = ctx.createLinearGradient(BOARD_X0, BOARD_Y0, BOARD_X0 + BOARD_PX, BOARD_Y0 + BOARD_PX);
      oak.addColorStop(0, '#B45309');
      oak.addColorStop(0.5, '#78350F');
      oak.addColorStop(1, '#451A03');
      ctx.fillStyle = oak;
      ctx.strokeStyle = '#FCD34D';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(BOARD_X0 - 14, BOARD_Y0 - 14, BOARD_PX + 28, BOARD_PX + 28, 18);
      ctx.fill();
      ctx.stroke();

      // Ivory Parchment Board Interior
      ctx.fillStyle = '#FFFDF5';
      ctx.beginPath();
      ctx.roundRect(BOARD_X0, BOARD_Y0, BOARD_PX, BOARD_PX, 10);
      ctx.fill();

      // Grid Track Squares
      for (let idx = 0; idx < OUTER_TRACK.length; idx++) {
        const [c, r] = OUTER_TRACK[idx];
        const x = BOARD_X0 + c * CELL;
        const y = BOARD_Y0 + r * CELL;

        let fill = idx % 2 === 0 ? '#FEFCE8' : '#F5F0E1';
        if (idx === 39) fill = '#FF3B5C';
        else if (idx === 13) fill = '#2D8CFF';
        else if (idx === 0) fill = '#22C55E';
        else if (idx === 26) fill = '#FACC15';

        ctx.fillStyle = fill;
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.fillRect(x, y, CELL, CELL);
        ctx.strokeRect(x, y, CELL, CELL);

        if (SAFE_TRACK_INDICES.has(idx)) {
          ctx.fillStyle = fill === '#FEFCE8' || fill === '#F5F0E1' ? '#D97706' : '#FFFFFF';
          ctx.font = '900 15px "Outfit", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('★', x + CELL / 2, y + CELL / 2 + 1);
        }
      }

      // Colored Home-Stretch Lanes
      const laneDefs: Array<{ pid: 1 | 2 | 3 | 4; color: string }> = [
        { pid: 1, color: '#FF3B5C' },
        { pid: 2, color: '#2D8CFF' },
        { pid: 3, color: '#22C55E' },
        { pid: 4, color: '#FACC15' },
      ];
      for (const l of laneDefs) {
        for (let s = 0; s < 5; s++) {
          const [c, r] = HOME_STRETS[l.pid][s];
          const x = BOARD_X0 + c * CELL;
          const y = BOARD_Y0 + r * CELL;
          ctx.fillStyle = l.color;
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.2;
          ctx.fillRect(x, y, CELL, CELL);
          ctx.strokeRect(x, y, CELL, CELL);
        }
      }

      // 4 Corner Yards
      const yards: Array<{ col: number; row: number; color: string; pid: 1 | 2 | 3 | 4 }> = [
        { col: 0, row: 0, color: '#22C55E', pid: 3 },
        { col: 9, row: 0, color: '#2D8CFF', pid: 2 },
        { col: 0, row: 9, color: '#FF3B5C', pid: 1 },
        { col: 9, row: 9, color: '#FACC15', pid: 4 },
      ];
      for (const y of yards) {
        const yx = BOARD_X0 + y.col * CELL;
        const yy = BOARD_Y0 + y.row * CELL;
        ctx.fillStyle = y.color;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 2;
        ctx.fillRect(yx, yy, CELL * 6, CELL * 6);
        ctx.strokeRect(yx, yy, CELL * 6, CELL * 6);

        // Cream inner paddock
        ctx.fillStyle = '#FFFDF5';
        ctx.beginPath();
        ctx.roundRect(yx + 16, yy + 16, CELL * 6 - 32, CELL * 6 - 32, 14);
        ctx.fill();
        ctx.stroke();

        // Pedestal sockets
        for (const [sc, sr] of YARD_SPOTS[y.pid]) {
          const pt = gridToPx(sc, sr);
          ctx.fillStyle = '#E2E8F0';
          ctx.strokeStyle = y.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 13, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Center 3x3 Crown Goal Triangles
      const cx = BOARD_X0 + 7.5 * CELL;
      const cy = BOARD_Y0 + 7.5 * CELL;
      const half = 1.5 * CELL;
      const tris: Array<{ pts: Array<[number, number]>; color: string }> = [
        { pts: [[cx - half, cy - half], [cx + half, cy - half], [cx, cy]], color: '#2D8CFF' },
        { pts: [[cx + half, cy - half], [cx + half, cy + half], [cx, cy]], color: '#FACC15' },
        { pts: [[cx - half, cy + half], [cx + half, cy + half], [cx, cy]], color: '#FF3B5C' },
        { pts: [[cx - half, cy - half], [cx - half, cy + half], [cx, cy]], color: '#22C55E' },
      ];
      for (const tr of tris) {
        ctx.fillStyle = tr.color;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tr.pts[0][0], tr.pts[0][1]);
        ctx.lineTo(tr.pts[1][0], tr.pts[1][1]);
        ctx.lineTo(tr.pts[2][0], tr.pts[2][1]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#FEF08A';
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };

    const drawSculptedPawn = (
      p: LudoPlayer,
      pw: LudoPawn,
      isLegal: boolean,
      isSelected: boolean,
      hopLift: number
    ) => {
      ctx.save();
      ctx.translate(pw.x, pw.y);
      ctx.scale(1.18, 1.18);

      // Soft cast shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 8, 12, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      if (isLegal) {
        const pulse = 16 + Math.sin(elapsed * 9) * 3;
        ctx.strokeStyle = isSelected ? '#FDE047' : '#FFFFFF';
        ctx.lineWidth = isSelected ? 3.5 : 2;
        ctx.beginPath();
        ctx.arc(0, 2, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.translate(0, -hopLift);

      // Sculpted crown pedestal & tapered chess-like body
      ctx.fillStyle = p.darkColor;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 5, 11, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const bodyGrad = ctx.createLinearGradient(-8, -14, 8, 4);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.35, p.color);
      bodyGrad.addColorStop(1, p.darkColor);
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-9, 4);
      ctx.lineTo(-5, -10);
      ctx.lineTo(5, -10);
      ctx.lineTo(9, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glossy Crown Head
      const headGrad = ctx.createRadialGradient(-2, -16, 1, 0, -14, 7.5);
      headGrad.addColorStop(0, '#FFFFFF');
      headGrad.addColorStop(0.45, p.color);
      headGrad.addColorStop(1, p.darkColor);
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.arc(0, -14, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (isSelected) {
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(0, -29, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FDE047';
        ctx.font = '900 10px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('▼', 0, -28.5);
      }

      ctx.restore();
    };

    const drawDiceTray = () => {
      const activeP = players[turnIdx];
      const trayX = 128;
      const trayY = ARENA_H / 2;

      ctx.save();
      ctx.translate(trayX, trayY);

      // Stitched leather dice cup/pad
      ctx.fillStyle = '#1E1B18';
      ctx.strokeStyle = activeP.color;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(-62, -88, 124, 176, 20);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '800 13px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${activeP.name}`, 0, -64);

      ctx.fillStyle = activeP.color;
      ctx.font = '700 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        phase === 'WAIT_ROLL'
          ? 'TAP TO ROLL!'
          : phase === 'ROLLING'
            ? 'ROLLING...'
            : phase === 'CHOOSE'
              ? 'PICK PAWN!'
              : 'HOPPING...',
        0,
        -46
      );

      // 3D Rounded Ivory Die
      ctx.save();
      ctx.translate(0, 14);
      if (phase === 'ROLLING') {
        ctx.rotate(elapsed * 22);
        const s = 1 + Math.sin(elapsed * 30) * 0.12;
        ctx.scale(s, s);
      }

      const dieGrad = ctx.createLinearGradient(-34, -34, 34, 34);
      dieGrad.addColorStop(0, '#FFFFFF');
      dieGrad.addColorStop(1, '#CBD5E1');
      ctx.fillStyle = dieGrad;
      ctx.strokeStyle = phase === 'WAIT_ROLL' ? '#FDE047' : '#475569';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-34, -34, 68, 68, 14);
      ctx.fill();
      ctx.stroke();

      const shownVal = phase === 'ROLLING' ? 1 + (Math.floor(elapsed * 22) % 6) : diceValue;
      const pipCoords: Record<number, Array<[number, number]>> = {
        1: [[0, 0]],
        2: [[-15, -15], [15, 15]],
        3: [[-15, -15], [0, 0], [15, 15]],
        4: [[-15, -15], [15, -15], [-15, 15], [15, 15]],
        5: [[-15, -15], [15, -15], [0, 0], [-15, 15], [15, 15]],
        6: [[-15, -16], [15, -16], [-15, 0], [15, 0], [-15, 16], [15, 16]],
      };
      ctx.fillStyle = shownVal === 6 ? '#DC2626' : '#0F172A';
      for (const [px, py] of pipCoords[shownVal] ?? pipCoords[1]) {
        ctx.beginPath();
        ctx.arc(px, py, 5.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (phase === 'CHOOSE' && legalPawnIds.length > 1) {
        ctx.fillStyle = '#FDE047';
        ctx.font = '800 11px "Outfit", sans-serif';
        ctx.fillText(`Auto in ${Math.ceil(autoChooseTimer)}s`, 0, 72);
      }

      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...players.map((p) => p.score));
      const winners = players.filter((p) => p.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Wins the Ludo Crown!` : 'Ludo Royal Tie!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: LudoPlayer) => p.score === topScore;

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
          headline = `2v2 Ludo Crown Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const totalCaps = players.reduce((s, p) => s + p.captures, 0);
      const totalSixes = players.reduce((s, p) => s + p.sixes, 0);
      const totalHome = players.reduce((s, p) => s + p.homeCount, 0);

      const matchResult: MatchResult = {
        headline,
        subline: 'Royal Crown Ludo Tabletop Showdown complete.',
        highlights: [
          `Pawns Home: ${totalHome}`,
          `Captures: ${totalCaps}`,
          `Lucky Sixes: ${totalSixes}`,
        ],
        winningHumanIds,
        entries: players.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} PTS · ${p.homeCount}/3🏠`,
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
          setCountdownText('ROLL!');
          soundEngine.playCountdownTick(true);
          window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const curPlayer = players[turnIdx];

        // Handle optional canvas click for rolling die or selecting a glowing pawn
        const click = canvasClickRef.current;
        if (click) {
          canvasClickRef.current = null;
          if (!curPlayer.isAi) {
            if (phase === 'WAIT_ROLL') {
              beginRoll(curPlayer);
            } else if (phase === 'CHOOSE') {
              for (const pid of legalPawnIds) {
                const pw = curPlayer.pawns[pid];
                if (Math.hypot(click.x - pw.x, click.y - pw.y) < 26) {
                  executePawnMove(curPlayer, pid);
                  break;
                }
              }
            }
          }
        }

        if (phase === 'WAIT_ROLL') {
          if (curPlayer.isAi) {
            aiThinkTimer -= dt;
            if (aiThinkTimer <= 0) beginRoll(curPlayer);
          } else if (padActionQueueRef.current[curPlayer.id]) {
            padActionQueueRef.current[curPlayer.id] = false;
            beginRoll(curPlayer);
          }
        } else if (phase === 'ROLLING') {
          rollTimer -= dt;
          if (rollTimer <= 0) {
            legalPawnIds = getLegalPawns(curPlayer, diceValue);
            selectedLegalIdx = 0;
            if (legalPawnIds.length === 0) {
              callouts.push({
                x: BOARD_X0 + BOARD_PX / 2,
                y: BOARD_Y0 + BOARD_PX / 2 - 30,
                text: `${curPlayer.name}: NO MOVES`,
                color: curPlayer.color,
                life: 0.75,
              });
              advanceTurn(false);
            } else if (curPlayer.isAi) {
              // Smart AI chooses best pawn (capture > home > deploy > furthest)
              let bestPid = legalPawnIds[0];
              let bestScore = -999;
              for (const pid of legalPawnIds) {
                const pw = curPlayer.pawns[pid];
                let evalScore = pw.progress === -1 ? 45 : pw.progress;
                if (pw.progress >= 0) {
                  const nextProg = pw.progress + diceValue;
                  if (nextProg === 56) evalScore += 200;
                  if (nextProg <= 50) {
                    const destIdx = (curPlayer.startTrackIdx + nextProg) % 52;
                    if (SAFE_TRACK_INDICES.has(destIdx)) evalScore += 35;
                    const hitsEnemy = players.some(
                      (other) =>
                        other.id !== curPlayer.id &&
                        other.pawns.some(
                          (op) =>
                            op.progress >= 0 &&
                            op.progress <= 50 &&
                            (other.startTrackIdx + op.progress) % 52 === destIdx
                        )
                    );
                    if (hitsEnemy && !SAFE_TRACK_INDICES.has(destIdx)) evalScore += 160;
                  }
                }
                if (evalScore > bestScore) {
                  bestScore = evalScore;
                  bestPid = pid;
                }
              }
              executePawnMove(curPlayer, bestPid);
            } else if (legalPawnIds.length === 1) {
              executePawnMove(curPlayer, legalPawnIds[0]);
            } else {
              phase = 'CHOOSE';
              autoChooseTimer = 3.2;
              padActionQueueRef.current[curPlayer.id] = false;
            }
          }
        } else if (phase === 'CHOOSE') {
          const dir = padCycleDirRef.current[curPlayer.id] ?? 0;
          if (dir !== 0) {
            padCycleDirRef.current[curPlayer.id] = 0;
            selectedLegalIdx =
              (selectedLegalIdx + dir + legalPawnIds.length) % legalPawnIds.length;
            soundEngine.playClick();
          }
          autoChooseTimer -= dt;
          if (padActionQueueRef.current[curPlayer.id] || autoChooseTimer <= 0) {
            padActionQueueRef.current[curPlayer.id] = false;
            executePawnMove(curPlayer, legalPawnIds[selectedLegalIdx]);
          }
        } else if (phase === 'HOPPING' && hopPawn) {
          hopPawn.hopProgress += dt * 4.5;
          if (hopPawn.hopProgress >= 1) {
            hopPawn.hopProgress = 0;
            if (hopPawn.stepsLeft > 0) {
              hopPawn.pawn.progress += 1;
              hopPawn.stepsLeft -= 1;
              hopPawn.player.score += 2;
              const nextPos = getPawnCoords(hopPawn.player, hopPawn.pawn.id, hopPawn.pawn.progress);
              hopPawn.pawn.x = nextPos.x;
              hopPawn.pawn.y = nextPos.y;
              soundEngine.playTokenHop();
            }

            if (hopPawn.stepsLeft <= 0) {
              const p = hopPawn.player;
              const pw = hopPawn.pawn;
              const finalPos = getPawnCoords(p, pw.id, pw.progress);
              pw.x = finalPos.x;
              pw.y = finalPos.y;

              let earnedBonus = diceValue === 6;

              if (pw.progress === 56) {
                p.homeCount += 1;
                p.score += 50;
                earnedBonus = true;
                spawnBurst(pw.x, pw.y, '#FDE047', 24);
                callouts.push({
                  x: pw.x,
                  y: pw.y - 26,
                  text: 'HOME CROWN +50!',
                  color: '#FDE047',
                  life: 1.0,
                });
                soundEngine.playLudoCapture();
              } else if (pw.progress >= 0 && pw.progress <= 50) {
                const trackIdx = (p.startTrackIdx + pw.progress) % 52;
                if (SAFE_TRACK_INDICES.has(trackIdx)) {
                  p.score += 4;
                } else {
                  // Check captures against non-teammates!
                  for (const rival of players) {
                    if (rival.id === p.id || isTeammate(p, rival)) continue;
                    for (const rp of rival.pawns) {
                      if (rp.progress >= 0 && rp.progress <= 50) {
                        const rIdx = (rival.startTrackIdx + rp.progress) % 52;
                        if (rIdx === trackIdx) {
                          rp.progress = -1;
                          const yardPos = getPawnCoords(rival, rp.id, -1);
                          rp.x = yardPos.x;
                          rp.y = yardPos.y;
                          p.captures += 1;
                          p.score += 25;
                          earnedBonus = true;
                          spawnBurst(pw.x, pw.y, p.color, 22);
                          callouts.push({
                            x: pw.x,
                            y: pw.y - 26,
                            text: 'CAPTURED +25!',
                            color: p.color,
                            life: 1.0,
                          });
                          soundEngine.playLudoCapture();
                        }
                      }
                    }
                  }
                }
              }

              hopPawn = null;

              // Check instant all-3-home victory!
              if (p.homeCount >= 3) {
                syncHud();
                finishMatch();
                rafId = requestAnimationFrame(tick);
                return;
              }
              advanceTurn(earnedBonus);
            }
          }
        }

        // Smooth lerp visual positions for non-hopping pawns
        for (const p of players) {
          for (const pw of p.pawns) {
            const target = getPawnCoords(p, pw.id, pw.progress);
            pw.x += (target.x - pw.x) * Math.min(1, dt * 14);
            pw.y += (target.y - pw.y) * Math.min(1, dt * 14);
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

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 26 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#110804');
      drawTableAndBoard(stage);
      drawDiceTray();

      // Draw all sculpted pawns (active player's pawns on top)
      const orderedPlayers = [
        ...players.filter((_, idx) => idx !== turnIdx),
        players[turnIdx],
      ];
      for (const p of orderedPlayers) {
        const isCurrent = p.id === players[turnIdx].id;
        for (const pw of p.pawns) {
          const isLegal = isCurrent && phase === 'CHOOSE' && legalPawnIds.includes(pw.id);
          const isSel = isLegal && legalPawnIds[selectedLegalIdx] === pw.id;
          const isHopping = hopPawn && hopPawn.player.id === p.id && hopPawn.pawn.id === pw.id;
          const hopLift = isHopping ? Math.sin(hopPawn!.hopProgress * Math.PI) * 16 : 0;
          drawSculptedPawn(p, pw, isLegal, isSel, hopLift);
        }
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
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 4;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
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
        if (k === ' ') padActionQueueRef.current[1] = true;
        if (k === 'a') padCycleDirRef.current[1] = -1;
        if (k === 'd') padCycleDirRef.current[1] = 1;

        if (k === 'enter') padActionQueueRef.current[2] = true;
        if (k === 'arrowleft') padCycleDirRef.current[2] = -1;
        if (k === 'arrowright') padCycleDirRef.current[2] = 1;

        if (k === 'u') padActionQueueRef.current[3] = true;
        if (k === 'j') padCycleDirRef.current[3] = -1;
        if (k === 'l') padCycleDirRef.current[3] = 1;

        if (k === 'r') padActionQueueRef.current[4] = true;
        if (k === 'f') padCycleDirRef.current[4] = -1;
        if (k === 'h') padCycleDirRef.current[4] = 1;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePause]);

  const handleCanvasClick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    soundEngine.unlockNow();
    const { x: cx, y: cy } = clientToArena(canvas, e.clientX, e.clientY, ARENA_W, ARENA_H);
    canvasClickRef.current = { x: cx, y: cy };
  };

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padActionQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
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
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} roll dice or move pawn`}
        style={{
          ...(pressed || isMyTurn
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 ${isMyTurn ? 34 : 22}px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          opacity: isMyTurn ? 1 : 0.55,
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-all select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Dices className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {isMyTurn ? 'Roll!' : 'Wait'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Ludo"
        subtitle="Tap corner / Space on your turn to roll · Capture rival pawns & reach the Center Crown!"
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
                  : 'border-amber-500/45 bg-[#141824] text-amber-200'
              }`}
            >
              <Timer className="h-3 w-3 text-amber-300" />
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(245,158,11,0.85)]">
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
          gameTitle="Ludo"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Ludo"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
