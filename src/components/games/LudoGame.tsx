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
  squash: number;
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

const MATCH_DURATION = 75;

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
  1: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9], [7, 7.65]],
  2: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5], [7, 6.35]],
  3: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7], [6.35, 7]],
  4: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7], [7.65, 7]],
};

const YARD_SPOTS: Record<1 | 2 | 3 | 4, Array<[number, number]>> = {
  1: [[1.75, 11.2], [3.75, 11.2], [2.75, 13.0]],
  2: [[10.25, 1.75], [12.25, 1.75], [11.25, 3.55]],
  3: [[1.75, 1.75], [3.75, 1.75], [2.75, 3.55]],
  4: [[10.25, 11.2], [12.25, 11.2], [11.25, 13.0]],
};

const START_INDICES: Record<1 | 2 | 3 | 4, number> = {
  1: 39,
  2: 13,
  3: 0,
  4: 26,
};

export const LudoGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const [isPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth * 1.05 : false
  );

  const ARENA_W = isPortrait ? 660 : 980;
  const ARENA_H = isPortrait ? 920 : 660;
  const CELL = isPortrait ? 42 : 41;
  const BOARD_PX = CELL * 15;
  const BOARD_X0 = isPortrait ? (ARENA_W - BOARD_PX) / 2 : 292;
  const BOARD_Y0 = isPortrait ? 148 : (ARENA_H - BOARD_PX) / 2;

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

    const gridToPx = (col: number, row: number): { x: number; y: number } => ({
      x: BOARD_X0 + (col + 0.5) * CELL,
      y: BOARD_Y0 + (row + 0.5) * CELL,
    });

    const getPawnCoords = (player: LudoPlayer, pawnId: number, progress: number): { x: number; y: number } => {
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
    };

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
      p.pawns = [0, 1, 2].map((pid) => {
        const prog = pid === 0 ? 0 : -1;
        const pos = getPawnCoords(p, pid, prog);
        return { id: pid, progress: prog, x: pos.x, y: pos.y, squash: 0 };
      });
      return p;
    });

    type TurnPhase = 'WAIT_ROLL' | 'ROLLING' | 'CHOOSE' | 'HOPPING';
    let turnIdx = 0;
    let phase: TurnPhase = 'WAIT_ROLL';
    let diceValue = 6;
    let rollTimer = 0;
    let diceFlash = 0;
    let autoChooseTimer = 0;
    let legalPawnIds: number[] = [];
    let selectedLegalIdx = 0;
    let streakSixes = 0;
    let aiThinkTimer = 0.45;

    let hopPawn: { player: LudoPlayer; pawn: LudoPawn; stepsLeft: number; hopProgress: number } | null = null;

    const ripples: Array<{ x: number; y: number; color: string; life: number }> = [];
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

    const addCallout = (x: number, y: number, text: string, color: string) => {
      if (callouts.length >= 10) callouts.shift();
      callouts.push({ x, y, text, color, life: 1.0 });
    };

    const spawnRipple = (x: number, y: number, color: string) => {
      if (ripples.length >= 12) ripples.shift();
      ripples.push({ x, y, color, life: 0.45 });
    };

    const spawnBurst = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count && particles.length < 75; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 50 + Math.random() * 190;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.4 + Math.random() * 0.3,
          size: 3.5 + Math.random() * 4,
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
      aiThinkTimer = 0.44;
      syncHud();
    };

    const beginRoll = (p: LudoPlayer) => {
      if (phase !== 'WAIT_ROLL') return;
      phase = 'ROLLING';
      rollTimer = 0.42;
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
        pw.progress = 0;
        const pos = getPawnCoords(p, pw.id, 0);
        pw.squash = 1;
        spawnRipple(pos.x, pos.y, p.color);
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

    const traceRBox = (x: number, y: number, w: number, h: number, r: number) => {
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
    };

    const drawTableAndBoard = (stage: StageFrame) => {
      const activeId = players[turnIdx].id;

      // Royal Vault Walnut Desk edge-to-edge
      const desk = ctx.createRadialGradient(
        BOARD_X0 + BOARD_PX / 2,
        BOARD_Y0 + BOARD_PX / 2,
        90,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.75
      );
      desk.addColorStop(0, '#5B3219');
      desk.addColorStop(0.55, '#2A1409');
      desk.addColorStop(1, '#100703');
      ctx.fillStyle = desk;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleBottom);
      ctx.lineTo(stage.visibleLeft, stage.visibleBottom);
      ctx.closePath();
      ctx.fill();

      // Polished Wood Grain & Gold Marquetry Corner Studs
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 2.5;
      for (let y = stage.visibleTop + 26; y < stage.visibleBottom; y += 64) {
        ctx.beginPath();
        ctx.moveTo(stage.visibleLeft, y);
        ctx.bezierCurveTo(
          stage.visibleLeft + stage.visibleW * 0.34,
          y + 18,
          stage.visibleLeft + stage.visibleW * 0.68,
          y - 18,
          stage.visibleRight,
          y
        );
        ctx.stroke();
      }

      // Carved Mahogany + Brushed Brass Frame
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      traceRBox(BOARD_X0 - 22, BOARD_Y0 - 12, BOARD_PX + 44, BOARD_PX + 44, 28);
      ctx.fill();

      const oak = ctx.createLinearGradient(BOARD_X0, BOARD_Y0, BOARD_X0 + BOARD_PX, BOARD_Y0 + BOARD_PX);
      oak.addColorStop(0, '#F59E0B');
      oak.addColorStop(0.28, '#92400E');
      oak.addColorStop(0.75, '#78350F');
      oak.addColorStop(1, '#451A03');
      ctx.fillStyle = oak;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 5;
      traceRBox(BOARD_X0 - 19, BOARD_Y0 - 19, BOARD_PX + 38, BOARD_PX + 38, 24);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 2.6;
      traceRBox(BOARD_X0 - 11, BOARD_Y0 - 11, BOARD_PX + 22, BOARD_PX + 22, 18);
      ctx.stroke();

      // Inlaid Warm Marble Interior
      const marbleBg = ctx.createLinearGradient(BOARD_X0, BOARD_Y0, BOARD_X0 + BOARD_PX, BOARD_Y0 + BOARD_PX);
      marbleBg.addColorStop(0, '#FFFDF7');
      marbleBg.addColorStop(1, '#F1E8D6');
      ctx.fillStyle = marbleBg;
      traceRBox(BOARD_X0, BOARD_Y0, BOARD_PX, BOARD_PX, 12);
      ctx.fill();

      // Sculpted Beveled Marquetry Track Tiles
      for (let idx = 0; idx < OUTER_TRACK.length; idx++) {
        const [c, r] = OUTER_TRACK[idx];
        const x = BOARD_X0 + c * CELL;
        const y = BOARD_Y0 + r * CELL;

        let topC = idx % 2 === 0 ? '#FFFFFF' : '#F3ECD8';
        let botC = idx % 2 === 0 ? '#EDE4CE' : '#DFD3B6';
        if (idx === 39) { topC = '#FF6B84'; botC = '#BE123C'; }
        else if (idx === 13) { topC = '#60A5FA'; botC = '#1D4ED8'; }
        else if (idx === 0) { topC = '#4ADE80'; botC = '#15803D'; }
        else if (idx === 26) { topC = '#FDE047'; botC = '#CA8A04'; }

        const tg = ctx.createLinearGradient(x, y, x, y + CELL);
        tg.addColorStop(0, topC);
        tg.addColorStop(1, botC);
        ctx.fillStyle = tg;
        ctx.strokeStyle = '#1E293B';
        ctx.lineWidth = 1.6;
        traceRBox(x + 1.5, y + 1.5, CELL - 3, CELL - 3, 7);
        ctx.fill();
        ctx.stroke();

        // Top gloss highlight lip
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x + 5, y + 4);
        ctx.lineTo(x + CELL - 5, y + 4);
        ctx.stroke();

        if (SAFE_TRACK_INDICES.has(idx)) {
          ctx.fillStyle = topC === '#FFFFFF' || topC === '#F3ECD8' ? '#D97706' : '#FFFFFF';
          ctx.font = '900 18px "Outfit", sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('★', x + CELL / 2, y + CELL / 2 + 1);
        }
      }

      // Jewel-Inlaid Home-Stretch Lanes
      const laneDefs: Array<{ pid: 1 | 2 | 3 | 4; light: string; mid: string; dark: string }> = [
        { pid: 1, light: '#FF758F', mid: '#FF3B5C', dark: '#991B1B' },
        { pid: 2, light: '#60A5FA', mid: '#2D8CFF', dark: '#1E40AF' },
        { pid: 3, light: '#86EFAC', mid: '#22C55E', dark: '#166534' },
        { pid: 4, light: '#FEF08A', mid: '#FACC15', dark: '#A16207' },
      ];
      for (const l of laneDefs) {
        for (let s = 0; s < 5; s++) {
          const [c, r] = HOME_STRETS[l.pid][s];
          const x = BOARD_X0 + c * CELL;
          const y = BOARD_Y0 + r * CELL;
          const lg = ctx.createLinearGradient(x, y, x + CELL, y + CELL);
          lg.addColorStop(0, l.light);
          lg.addColorStop(0.5, l.mid);
          lg.addColorStop(1, l.dark);
          ctx.fillStyle = lg;
          ctx.strokeStyle = '#090D16';
          ctx.lineWidth = 1.8;
          traceRBox(x + 1.5, y + 1.5, CELL - 3, CELL - 3, 7);
          ctx.fill();
          ctx.stroke();
        }
      }

      // 4 Sculpted Corner Yards with Active-Turn Spotlight Glow
      const yards: Array<{ col: number; row: number; light: string; color: string; dark: string; pid: 1 | 2 | 3 | 4 }> = [
        { col: 0, row: 0, light: '#86EFAC', color: '#22C55E', dark: '#15803D', pid: 3 },
        { col: 9, row: 0, light: '#93C5FD', color: '#2D8CFF', dark: '#1D4ED8', pid: 2 },
        { col: 0, row: 9, light: '#FDA4AF', color: '#FF3B5C', dark: '#BE123C', pid: 1 },
        { col: 9, row: 9, light: '#FEF08A', color: '#FACC15', dark: '#CA8A04', pid: 4 },
      ];
      for (const y of yards) {
        const yx = BOARD_X0 + y.col * CELL;
        const yy = BOARD_Y0 + y.row * CELL;
        const isActive = activeId === y.pid;

        const yg = ctx.createLinearGradient(yx, yy, yx + CELL * 6, yy + CELL * 6);
        yg.addColorStop(0, y.light);
        yg.addColorStop(0.45, y.color);
        yg.addColorStop(1, y.dark);
        ctx.fillStyle = yg;
        ctx.strokeStyle = isActive ? '#FEF08A' : '#090D16';
        ctx.lineWidth = isActive ? 4.8 : 2.8;
        traceRBox(yx + 1.5, yy + 1.5, CELL * 6 - 3, CELL * 6 - 3, 15);
        ctx.fill();
        ctx.stroke();

        if (isActive) {
          ctx.save();
          ctx.strokeStyle = `rgba(254, 240, 138, ${0.48 + 0.48 * Math.sin(elapsed * 7)})`;
          ctx.lineWidth = 4.2;
          traceRBox(yx + 7, yy + 7, CELL * 6 - 14, CELL * 6 - 14, 13);
          ctx.stroke();
          ctx.restore();
        }

        // Recessed Ivory Courtyard
        const courtGrad = ctx.createRadialGradient(
          yx + CELL * 3,
          yy + CELL * 3,
          12,
          yx + CELL * 3,
          yy + CELL * 3,
          CELL * 2.5
        );
        courtGrad.addColorStop(0, '#FFFFFF');
        courtGrad.addColorStop(1, '#F1E8D6');
        ctx.fillStyle = courtGrad;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 2.4;
        traceRBox(yx + 18, yy + 18, CELL * 6 - 36, CELL * 6 - 36, 18);
        ctx.fill();
        ctx.stroke();

        for (const [sc, sr] of YARD_SPOTS[y.pid]) {
          const pt = gridToPx(sc, sr);
          const sg = ctx.createRadialGradient(pt.x - 4, pt.y - 4, 2, pt.x, pt.y, 20);
          sg.addColorStop(0, '#FFFFFF');
          sg.addColorStop(0.7, '#E2E8F0');
          sg.addColorStop(1, '#94A3B8');
          ctx.fillStyle = sg;
          ctx.strokeStyle = y.color;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Center 3x3 Crown Jewel Goal Triangles & Medallion
      const cx = BOARD_X0 + 7.5 * CELL;
      const cy = BOARD_Y0 + 7.5 * CELL;
      const half = 1.5 * CELL;
      const tris: Array<{ pts: Array<[number, number]>; light: string; dark: string }> = [
        { pts: [[cx - half, cy - half], [cx + half, cy - half], [cx, cy]], light: '#60A5FA', dark: '#1E40AF' },
        { pts: [[cx + half, cy - half], [cx + half, cy + half], [cx, cy]], light: '#FEF08A', dark: '#B45309' },
        { pts: [[cx - half, cy + half], [cx + half, cy + half], [cx, cy]], light: '#FDA4AF', dark: '#BE123C' },
        { pts: [[cx - half, cy - half], [cx - half, cy + half], [cx, cy]], light: '#86EFAC', dark: '#15803D' },
      ];
      for (const tr of tris) {
        const tg = ctx.createLinearGradient(tr.pts[0][0], tr.pts[0][1], cx, cy);
        tg.addColorStop(0, tr.light);
        tg.addColorStop(1, tr.dark);
        ctx.fillStyle = tg;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(tr.pts[0][0], tr.pts[0][1]);
        ctx.lineTo(tr.pts[1][0], tr.pts[1][1]);
        ctx.lineTo(tr.pts[2][0], tr.pts[2][1]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // Golden Rotating Crown Sun-Rays
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(elapsed * 0.4);
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.35)';
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 19, Math.sin(a) * 19);
        ctx.lineTo(Math.cos(a) * 28, Math.sin(a) * 28);
        ctx.stroke();
      }
      ctx.restore();

      const crownGrad = ctx.createRadialGradient(cx - 4, cy - 4, 2, cx, cy, 20);
      crownGrad.addColorStop(0, '#FFFFFF');
      crownGrad.addColorStop(0.45, '#FDE047');
      crownGrad.addColorStop(1, '#B45309');
      ctx.fillStyle = crownGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 18.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, cy, 14.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#78350F';
      ctx.font = '900 18px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('♛', cx, cy + 1);
    };

    const drawDestinationGuide = (p: LudoPlayer, pw: LudoPawn) => {
      const nextProg = pw.progress === -1 ? 0 : pw.progress + diceValue;
      if (nextProg > 56) return;
      const dest = getPawnCoords(p, pw.id, nextProg);

      ctx.save();
      const pulse = 18 + Math.sin(elapsed * 8) * 3;
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -elapsed * 32;
      ctx.beginPath();
      const midX = (pw.x + dest.x) * 0.5;
      const midY = (pw.y + dest.y) * 0.5 - 32;
      ctx.moveTo(pw.x, pw.y - 12);
      ctx.quadraticCurveTo(midX, midY, dest.x, dest.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
      ctx.strokeStyle = '#FDE047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(dest.x, dest.y, pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const drawSculptedPawn = (
      p: LudoPlayer,
      pw: LudoPawn,
      isLegal: boolean,
      isSelected: boolean,
      hopLift: number
    ) => {
      const pawnScale = isPortrait ? 1.82 : 1.78;
      const squashX = 1 + pw.squash * 0.22;
      const squashY = 1 - pw.squash * 0.16;

      ctx.save();
      ctx.translate(pw.x, pw.y);
      ctx.scale(pawnScale, pawnScale);

      const shadowScale = Math.max(0.55, 1 - hopLift / 32);
      ctx.fillStyle = 'rgba(9, 13, 22, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 8, 12.5 * shadowScale, 5.5 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      if (isLegal) {
        const pulse = 16 + Math.sin(elapsed * 9) * 3;
        ctx.strokeStyle = isSelected ? '#FDE047' : '#FFFFFF';
        ctx.lineWidth = isSelected ? 3.5 : 2.2;
        ctx.beginPath();
        ctx.arc(0, 2, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.translate(0, -hopLift);
      ctx.scale(squashX, squashY);

      ctx.fillStyle = p.darkColor;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 5, 11.5, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const bodyGrad = ctx.createLinearGradient(-8, -14, 8, 4);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.28, p.color);
      bodyGrad.addColorStop(1, p.darkColor);
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-9.5, 4);
      ctx.quadraticCurveTo(-7.2, -3, -5.2, -10.5);
      ctx.lineTo(5.2, -10.5);
      ctx.quadraticCurveTo(7.2, -3, 9.5, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Curved gold collar ring
      ctx.fillStyle = '#FACC15';
      traceRBox(-6.5, -12, 13, 3.6, 1.8);
      ctx.fill();
      ctx.stroke();

      // Sculpted Royal Crowned Pawn Finial (replacing plain circular head)
      const headGrad = ctx.createRadialGradient(-2.5, -18, 1.2, 0, -16, 10);
      headGrad.addColorStop(0, '#FFFFFF');
      headGrad.addColorStop(0.35, p.color);
      headGrad.addColorStop(1, p.darkColor);
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.moveTo(-6.8, -11.8);
      ctx.quadraticCurveTo(-8.8, -17.5, -6.2, -21.5);
      ctx.lineTo(-3, -19.2);
      ctx.lineTo(0, -24.5);
      ctx.lineTo(3, -19.2);
      ctx.lineTo(6.2, -21.5);
      ctx.quadraticCurveTo(8.8, -17.5, 6.8, -11.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glossy specular sheen on crown finial & pedestal
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(-2.4, -18.5, 2.2, 1.3, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.moveTo(-5.8, 1.5);
      ctx.lineTo(-3.2, -8.5);
      ctx.lineTo(-0.5, -8.5);
      ctx.lineTo(-2.4, 1.5);
      ctx.closePath();
      ctx.fill();

      if (isSelected) {
        const arrowBob = Math.sin(elapsed * 8) * 2.5;
        ctx.fillStyle = '#090D16';
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, -30 + arrowBob, 8.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FDE047';
        ctx.font = '900 10px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('▼', 0, -29.5 + arrowBob);
      }

      ctx.restore();
    };

    const drawDiceTray = () => {
      const activeP = players[turnIdx];
      const trayX = isPortrait ? ARENA_W / 2 : 142;
      const trayY = isPortrait ? 72 : ARENA_H / 2;

      ctx.save();
      ctx.translate(trayX, trayY);

      if (isPortrait) {
        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        traceRBox(-116, -46, 232, 102, 24);
        ctx.fill();

        const podGrad = ctx.createLinearGradient(-116, -50, 116, 50);
        podGrad.addColorStop(0, '#29201B');
        podGrad.addColorStop(1, '#120D0A');
        ctx.fillStyle = podGrad;
        ctx.strokeStyle = activeP.color;
        ctx.lineWidth = 4;
        traceRBox(-116, -50, 232, 100, 24);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.font = '900 15px "Outfit", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(activeP.name, -94, -12);

        ctx.fillStyle = activeP.color;
        ctx.font = '800 13px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          phase === 'WAIT_ROLL'
            ? 'TAP TO ROLL!'
            : phase === 'ROLLING'
              ? 'ROLLING...'
              : phase === 'CHOOSE'
                ? 'PICK PAWN!'
                : 'HOPPING...',
          -94,
          14
        );

        ctx.save();
        ctx.translate(66, 0);
        if (phase === 'ROLLING') {
          ctx.rotate(elapsed * 22);
          const s = 1 + Math.sin(elapsed * 30) * 0.14;
          ctx.scale(s, s);
        } else if (diceFlash > 0) {
          const s = 1 + diceFlash * 0.18;
          ctx.scale(s, s);
        }
        if (diceFlash > 0 && diceValue === 6) {
          ctx.strokeStyle = `rgba(250, 204, 21, ${diceFlash})`;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(0, 0, 44 + (1 - diceFlash) * 18, 0, Math.PI * 2);
          ctx.stroke();
        }
        const dieGrad = ctx.createLinearGradient(-34, -34, 34, 34);
        dieGrad.addColorStop(0, '#FFFFFF');
        dieGrad.addColorStop(0.65, '#F1F5F9');
        dieGrad.addColorStop(1, '#94A3B8');
        ctx.fillStyle = dieGrad;
        ctx.strokeStyle = phase === 'WAIT_ROLL' || diceFlash > 0 ? '#FDE047' : '#090D16';
        ctx.lineWidth = 3.5;
        traceRBox(-34, -34, 68, 68, 15);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 2;
        traceRBox(-29, -29, 58, 58, 12);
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
        ctx.fillStyle = shownVal === 6 ? '#DC2626' : '#090D16';
        for (const [px, py] of pipCoords[shownVal] ?? pipCoords[1]) {
          ctx.beginPath();
          ctx.arc(px, py, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        traceRBox(-94, -124, 188, 256, 26);
        ctx.fill();

        const cupGrad = ctx.createLinearGradient(-92, -126, 92, 126);
        cupGrad.addColorStop(0, '#29201B');
        cupGrad.addColorStop(1, '#120D0A');
        ctx.fillStyle = cupGrad;
        ctx.strokeStyle = activeP.color;
        ctx.lineWidth = 4.5;
        traceRBox(-92, -126, 184, 252, 26);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.font = '900 17px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(activeP.name, 0, -88);

        ctx.fillStyle = activeP.color;
        ctx.font = '800 13px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          phase === 'WAIT_ROLL'
            ? 'TAP TO ROLL!'
            : phase === 'ROLLING'
              ? 'ROLLING...'
              : phase === 'CHOOSE'
                ? 'PICK PAWN!'
                : 'HOPPING...',
          0,
          -64
        );

        ctx.save();
        ctx.translate(0, 14);
        if (phase === 'ROLLING') {
          ctx.rotate(elapsed * 22);
          const s = 1 + Math.sin(elapsed * 30) * 0.14;
          ctx.scale(s, s);
        } else if (diceFlash > 0) {
          const s = 1 + diceFlash * 0.18;
          ctx.scale(s, s);
        }

        if (diceFlash > 0 && diceValue === 6) {
          ctx.strokeStyle = `rgba(250, 204, 21, ${diceFlash})`;
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(0, 0, 56 + (1 - diceFlash) * 20, 0, Math.PI * 2);
          ctx.stroke();
        }

        const dieGrad = ctx.createLinearGradient(-46, -46, 46, 46);
        dieGrad.addColorStop(0, '#FFFFFF');
        dieGrad.addColorStop(0.68, '#F1F5F9');
        dieGrad.addColorStop(1, '#94A3B8');
        ctx.fillStyle = dieGrad;
        ctx.strokeStyle = phase === 'WAIT_ROLL' || diceFlash > 0 ? '#FDE047' : '#090D16';
        ctx.lineWidth = 4;
        traceRBox(-46, -46, 92, 92, 18);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 2.4;
        traceRBox(-40, -40, 80, 80, 14);
        ctx.stroke();

        // Top-left glossy beveled specular highlight
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        traceRBox(-38, -38, 76, 22, 10);
        ctx.fill();

        const shownVal = phase === 'ROLLING' ? 1 + (Math.floor(elapsed * 22) % 6) : diceValue;
        const pipCoords: Record<number, Array<[number, number]>> = {
          1: [[0, 0]],
          2: [[-20, -20], [20, 20]],
          3: [[-20, -20], [0, 0], [20, 20]],
          4: [[-20, -20], [20, -20], [-20, 20], [20, 20]],
          5: [[-20, -20], [20, -20], [0, 0], [-20, 20], [20, 20]],
          6: [[-20, -22], [20, -22], [-20, 0], [20, 0], [-20, 22], [20, 22]],
        };
        ctx.fillStyle = shownVal === 6 ? '#DC2626' : '#090D16';
        for (const [px, py] of pipCoords[shownVal] ?? pipCoords[1]) {
          ctx.beginPath();
          ctx.arc(px, py, 8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        if (phase === 'CHOOSE' && legalPawnIds.length > 1) {
          ctx.fillStyle = '#FDE047';
          ctx.font = '800 13px "Outfit", sans-serif';
          ctx.fillText(`Auto in ${Math.ceil(autoChooseTimer)}s`, 0, 98);
        }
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
          scoreLabel: `${p.score} PTS · ${p.homeCount}/3 Home`,
          numericScore: p.score,
          isWinner: isTeamWinner(p),
        })),
      };
      soundEngine.playVictory();
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    let countdownClearTimer: number | null = null;

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      elapsed += dt;
      diceFlash = Math.max(0, diceFlash - dt * 2.1);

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
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const curPlayer = players[turnIdx];

        const click = canvasClickRef.current;
        if (click) {
          canvasClickRef.current = null;
          if (!curPlayer.isAi) {
            if (phase === 'WAIT_ROLL') {
              beginRoll(curPlayer);
            } else if (phase === 'CHOOSE') {
              for (const pid of legalPawnIds) {
                const pw = curPlayer.pawns[pid];
                if (Math.hypot(click.x - pw.x, click.y - pw.y) < 36) {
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
            diceFlash = 1;
            legalPawnIds = getLegalPawns(curPlayer, diceValue);
            selectedLegalIdx = 0;
            if (legalPawnIds.length === 0) {
              addCallout(
                BOARD_X0 + BOARD_PX / 2,
                BOARD_Y0 + BOARD_PX / 2 - 30,
                `${curPlayer.name}: NO MOVES`,
                curPlayer.color
              );
              advanceTurn(false);
            } else if (curPlayer.isAi) {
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
          hopPawn.hopProgress += dt * 5.2;
          if (hopPawn.hopProgress >= 1) {
            hopPawn.hopProgress = 0;
            if (hopPawn.stepsLeft > 0) {
              hopPawn.pawn.progress += 1;
              hopPawn.stepsLeft -= 1;
              hopPawn.player.score += 2;
              const nextPos = getPawnCoords(hopPawn.player, hopPawn.pawn.id, hopPawn.pawn.progress);
              hopPawn.pawn.x = nextPos.x;
              hopPawn.pawn.y = nextPos.y;
              hopPawn.pawn.squash = 1;
              spawnRipple(nextPos.x, nextPos.y, hopPawn.player.color);
              soundEngine.playTokenHop();
            }

            if (hopPawn.stepsLeft <= 0) {
              const p = hopPawn.player;
              const pw = hopPawn.pawn;
              const finalPos = getPawnCoords(p, pw.id, pw.progress);
              pw.x = finalPos.x;
              pw.y = finalPos.y;
              pw.squash = 1;

              let earnedBonus = diceValue === 6;

              if (pw.progress === 56) {
                p.homeCount += 1;
                p.score += 50;
                earnedBonus = true;
                spawnBurst(pw.x, pw.y, '#FDE047', 24);
                addCallout(pw.x, pw.y - 26, 'HOME CROWN +50!', '#FDE047');
                soundEngine.playLudoCapture();
              } else if (pw.progress >= 0 && pw.progress <= 50) {
                const trackIdx = (p.startTrackIdx + pw.progress) % 52;
                if (SAFE_TRACK_INDICES.has(trackIdx)) {
                  p.score += 4;
                } else {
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
                          spawnBurst(pw.x, pw.y, p.color, 24);
                          addCallout(pw.x, pw.y - 26, 'CAPTURED +25!', p.color);
                          soundEngine.playLudoCapture();
                        }
                      }
                    }
                  }
                }
              }

              hopPawn = null;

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

        for (const p of players) {
          for (const pw of p.pawns) {
            const target = getPawnCoords(p, pw.id, pw.progress);
            pw.x += (target.x - pw.x) * Math.min(1, dt * 15);
            pw.y += (target.y - pw.y) * Math.min(1, dt * 15);
            pw.squash = Math.max(0, pw.squash - dt * 5.2);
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

      for (let i = ripples.length - 1; i >= 0; i--) {
        ripples[i].life -= dt;
        if (ripples[i].life <= 0) ripples.splice(i, 1);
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

      // Square landing ripples
      for (const rp of ripples) {
        ctx.save();
        const prog = 1 - rp.life / 0.45;
        ctx.globalAlpha = Math.max(0, rp.life * 2);
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 10 + prog * 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Highlight landing square for currently selected legal pawn
      if (phase === 'CHOOSE' && legalPawnIds.length > 0) {
        const activePlayer = players[turnIdx];
        const selId = legalPawnIds[selectedLegalIdx];
        const selPawn = activePlayer.pawns[selId];
        if (selPawn) drawDestinationGuide(activePlayer, selPawn);
      }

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
          const hopLift = isHopping ? Math.sin(hopPawn!.hopProgress * Math.PI) * 19 : 0;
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
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4.5;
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
  }, [ARENA_H, ARENA_W, BOARD_PX, BOARD_X0, BOARD_Y0, CELL, isPortrait, matchSeed, onMatchComplete, playerCount, selectedMode]);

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
        <div className="font-mono text-[11px] sm:text-xs font-extrabold tabular-nums opacity-95">
          {hud.score} pts
        </div>
        <span className="text-[10px] sm:text-[11px] font-bold opacity-90 inline-flex items-center gap-0.5">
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
        subtitle="Tap corner / Space on your turn · Hop tiles, capture rivals & reach the Crown!"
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
