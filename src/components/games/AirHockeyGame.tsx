import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface MalletEntity {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  team: 'A' | 'B';
  color: string;
  glow: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  score: number;
  dashTimer: number;
  dashCooldown: number;
  homeSide: 'left' | 'right' | 'top' | 'bottom';
}

interface PuckEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  isBonus: boolean;
  lastTouchId: 1 | 2 | 3 | 4 | null;
  trail: Array<{ x: number; y: number }>;
}

interface RinkSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface GoalBanner {
  text: string;
  color: string;
  life: number;
}

const MATCH_DURATION = 60;
const WIN_SCORE_2P = 5;

export const AirHockeyGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const { selectedMode } = useGameModeContext();
  const isFourWay = playerCount >= 3;
  const isTeamMode = selectedMode === '2v2' && playerCount === 4;
  const [isPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth * 1.05 : false
  );
  const portraitTwoSide = !isFourWay && isPortrait;
  const ARENA_W = isFourWay ? 760 : portraitTwoSide ? 620 : 1000;
  const ARENA_H = isFourWay ? 760 : portraitTwoSide ? 900 : 620;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [countdownText, setCountdownText] = useState<string>('3');
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [hudScores, setHudScores] = useState<
    Array<{ id: 1 | 2 | 3 | 4; score: number; color: string; isAi: boolean; team: 'A' | 'B' }>
  >([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const stickVecRef = useRef<Record<number, { dx: number; dy: number }>>({});
  const dashReqRef = useRef<Record<number, boolean>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const mouseTargetRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 180,
    y: ARENA_H / 2,
    active: false,
  });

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
    setTimeLeft(MATCH_DURATION);
    setCountdownText('3');
    dashReqRef.current = {};
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const PAD = 20;
    const RINK_L = PAD;
    const RINK_R = ARENA_W - PAD;
    const RINK_T = PAD;
    const RINK_B = ARENA_H - PAD;
    const RINK_W = RINK_R - RINK_L;
    const RINK_H = RINK_B - RINK_T;
    const CX = ARENA_W / 2;
    const CY = ARENA_H / 2;
    const GOAL_HALF_V = 132;
    const GOAL_HALF_H = 128;
    const CORNER_R = 46;
    const MALLET_R = isFourWay ? 52 : 58;

    const totalParticipants = playerCount === 1 ? 2 : playerCount;
    const sides: Array<'left' | 'right' | 'top' | 'bottom'> = portraitTwoSide
      ? ['bottom', 'top', 'left', 'right']
      : ['left', 'right', 'top', 'bottom'];

    const getStartPos = (side: 'left' | 'right' | 'top' | 'bottom') => {
      if (side === 'left') return { x: RINK_L + 108, y: CY };
      if (side === 'right') return { x: RINK_R - 108, y: CY };
      if (side === 'top') return { x: CX, y: RINK_T + 108 };
      return { x: CX, y: RINK_B - 108 };
    };

    const mallets: MalletEntity[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const side = sides[i];
      const pos = getStartPos(side);
      const team: 'A' | 'B' = slot.id === 1 || slot.id === 3 ? 'A' : 'B';
      mallets.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        team,
        color: slot.hex,
        glow: slot.glowRgba,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        radius: MALLET_R,
        score: 0,
        dashTimer: 0,
        dashCooldown: 0,
        homeSide: side,
      });
    }

    const syncHud = () => {
      setHudScores(
        mallets.map((m) => ({ id: m.id, score: m.score, color: m.color, isAi: m.isAi, team: m.team }))
      );
    };
    syncHud();

    const pucks: PuckEntity[] = [];
    const spawnPuck = (isBonus = false) => {
      const baseAngle = portraitTwoSide
        ? Math.PI * 0.5 + (Math.random() - 0.5) * 0.9 + (Math.random() < 0.5 ? 0 : Math.PI)
        : (Math.random() - 0.5) * 1.1 + (Math.random() < 0.5 ? 0 : Math.PI);
      const spd = isBonus ? 345 : 280;
      pucks.push({
        x: CX,
        y: CY,
        vx: Math.cos(baseAngle) * spd,
        vy: Math.sin(baseAngle) * spd,
        radius: isBonus ? 22 : 28,
        isBonus,
        lastTouchId: null,
        trail: [],
      });
    };
    spawnPuck(false);

    const sparks: RinkSpark[] = [];
    const banners: GoalBanner[] = [];
    const scuffMarks: Array<{ x: number; y: number; a: number; len: number }> = Array.from(
      { length: 26 },
      () => ({
        x: RINK_L + 40 + Math.random() * (RINK_W - 80),
        y: RINK_T + 40 + Math.random() * (RINK_H - 80),
        a: Math.random() * Math.PI,
        len: 16 + Math.random() * 28,
      })
    );

    let elapsed = 0;
    let countdownTimer = 2.4;
    let lastCountdown = 3;
    let timerLeft = MATCH_DURATION;
    let bonusSpawnTimer = 14;
    let goalStrobeTimer = 0;
    let goalStrobeColor = '#22D3EE';
    let shakePower = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();
    let hudSecTracker = MATCH_DURATION;

    soundEngine.playCountdownTick(false);

    const spawnSparks = (x: number, y: number, color: string, count = 14, speed = 320) => {
      for (let i = 0; i < count; i++) {
        if (sparks.length >= 90) sparks.shift();
        const a = Math.random() * Math.PI * 2;
        const s = (0.3 + Math.random() * 0.85) * speed;
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          life: 0.26 + Math.random() * 0.24,
          maxLife: 0.5,
          color,
          size: 2.5 + Math.random() * 3.2,
        });
      }
    };

    const getKeyboardVec = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      let dx = 0;
      let dy = 0;
      let dash = Boolean(dashReqRef.current[id]);
      if (id === 1) {
        if (k.has('a')) dx -= 1;
        if (k.has('d')) dx += 1;
        if (k.has('w')) dy -= 1;
        if (k.has('s')) dy += 1;
        if (k.has(' ')) dash = true;
      } else if (id === 2) {
        if (k.has('arrowleft')) dx -= 1;
        if (k.has('arrowright')) dx += 1;
        if (k.has('arrowup')) dy -= 1;
        if (k.has('arrowdown')) dy += 1;
        if (k.has('enter')) dash = true;
      } else if (id === 3) {
        if (k.has('j')) dx -= 1;
        if (k.has('l')) dx += 1;
        if (k.has('i')) dy -= 1;
        if (k.has('k')) dy += 1;
        if (k.has('u')) dash = true;
      } else if (id === 4) {
        if (k.has('f')) dx -= 1;
        if (k.has('h')) dx += 1;
        if (k.has('t')) dy -= 1;
        if (k.has('g')) dy += 1;
        if (k.has('r')) dash = true;
      }
      return { dx, dy, dash };
    };

    const clampMalletZone = (m: MalletEntity) => {
      const r = m.radius;
      if (!isFourWay) {
        if (m.homeSide === 'left') {
          m.x = Math.max(RINK_L + r + 4, Math.min(CX - r - 4, m.x));
          m.y = Math.max(RINK_T + r + 4, Math.min(RINK_B - r - 4, m.y));
        } else if (m.homeSide === 'right') {
          m.x = Math.max(CX + r + 4, Math.min(RINK_R - r - 4, m.x));
          m.y = Math.max(RINK_T + r + 4, Math.min(RINK_B - r - 4, m.y));
        } else if (m.homeSide === 'top') {
          m.x = Math.max(RINK_L + r + 4, Math.min(RINK_R - r - 4, m.x));
          m.y = Math.max(RINK_T + r + 4, Math.min(CY - r - 4, m.y));
        } else {
          m.x = Math.max(RINK_L + r + 4, Math.min(RINK_R - r - 4, m.x));
          m.y = Math.max(CY + r + 4, Math.min(RINK_B - r - 4, m.y));
        }
      } else {
        m.x = Math.max(RINK_L + r + 4, Math.min(RINK_R - r - 4, m.x));
        m.y = Math.max(RINK_T + r + 4, Math.min(RINK_B - r - 4, m.y));
        if (m.homeSide === 'left') m.x = Math.min(CX + 56, m.x);
        if (m.homeSide === 'right') m.x = Math.max(CX - 56, m.x);
        if (m.homeSide === 'top') m.y = Math.min(CY + 56, m.y);
        if (m.homeSide === 'bottom') m.y = Math.max(CY - 56, m.y);
      }
    };

    const finishMatch = () => {
      if (finished) return;
      finished = true;
      let matchResult: MatchResult;
      if (isTeamMode) {
        const teamAScore = mallets.filter((m) => m.team === 'A').reduce((sum, m) => sum + m.score, 0);
        const teamBScore = mallets.filter((m) => m.team === 'B').reduce((sum, m) => sum + m.score, 0);
        const winTeam: 'A' | 'B' | null =
          teamAScore > teamBScore ? 'A' : teamBScore > teamAScore ? 'B' : null;
        matchResult = {
          headline:
            winTeam === 'A'
              ? 'Team Blue Wins!'
              : winTeam === 'B'
              ? 'Team Pink Wins!'
              : '2v2 Ice Rink Draw!',
          subline: `Team A ${teamAScore} · Team B ${teamBScore}`,
          winningHumanIds: winTeam ? mallets.filter((m) => m.team === winTeam).map((m) => m.id) : [],
          entries: mallets.map((m) => ({
            slotId: m.id,
            name: `${m.name} (Team ${m.team})`,
            isAi: m.isAi,
            colorHex: m.color,
            scoreLabel: `${m.score} ${m.score === 1 ? 'GOAL' : 'GOALS'}`,
            numericScore: m.score,
            isWinner: winTeam ? m.team === winTeam : true,
          })),
        };
      } else {
        const topScore = Math.max(...mallets.map((m) => m.score));
        const winners = mallets.filter((m) => m.score === topScore);
        matchResult = {
          headline:
            winners.length === 1 ? `${winners[0].name} Wins!` : 'Overtime Ice Draw!',
          subline: 'Electric Ice Rink Clash complete.',
          winningHumanIds: winners.filter((w) => !w.isAi).map((w) => w.id),
          entries: mallets.map((m) => ({
            slotId: m.id,
            name: m.name,
            isAi: m.isAi,
            colorHex: m.color,
            scoreLabel: `${m.score} ${m.score === 1 ? 'GOAL' : 'GOALS'}`,
            numericScore: m.score,
            isWinner: m.score === topScore,
          })),
        };
      }
      soundEngine.playVictory();
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const traceRoundedPath = (x: number, y: number, w: number, h: number, r: number) => {
      const rr = Math.min(r, w * 0.5, h * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.lineTo(x + w - rr, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
      ctx.lineTo(x + w, y + h - rr);
      ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
      ctx.lineTo(x + rr, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
      ctx.lineTo(x, y + rr);
      ctx.quadraticCurveTo(x, y, x + rr, y);
      ctx.closePath();
    };

    const drawGoalNetting = (x0: number, y0: number, w: number, h: number, color: string, vertical: boolean) => {
      ctx.save();
      traceRoundedPath(x0, y0, w, h, 8);
      ctx.fillStyle = '#040914';
      ctx.fill();
      ctx.clip();

      ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
      ctx.lineWidth = 1.4;
      for (let d = -Math.max(w, h); d < w + h; d += 10) {
        ctx.beginPath();
        ctx.moveTo(x0 + d, y0);
        ctx.lineTo(x0 + d + h, y0 + h);
        ctx.moveTo(x0 + d + h, y0);
        ctx.lineTo(x0 + d, y0 + h);
        ctx.stroke();
      }
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      traceRoundedPath(x0, y0, w, h, 8);
      ctx.stroke();

      // Glowing laser goal-mouth posts
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      const postA = vertical ? { x: x0 + w * 0.5, y: y0 } : { x: x0, y: y0 + h * 0.5 };
      const postB = vertical ? { x: x0 + w * 0.5, y: y0 + h } : { x: x0 + w, y: y0 + h * 0.5 };
      [postA, postB].forEach((p) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      ctx.restore();
    };

    const drawRink = (vLeft: number, vTop: number, vRight: number, vBottom: number) => {
      ctx.fillStyle = '#040B18';
      ctx.beginPath();
      ctx.moveTo(vLeft, vTop);
      ctx.lineTo(vRight, vTop);
      ctx.lineTo(vRight, vBottom);
      ctx.lineTo(vLeft, vBottom);
      ctx.closePath();
      ctx.fill();

      // Sculpted Stadium Aluminum Frame
      const frameGrad = ctx.createLinearGradient(0, 0, ARENA_W, ARENA_H);
      frameGrad.addColorStop(0, '#1E3A5F');
      frameGrad.addColorStop(0.5, '#0F172A');
      frameGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = frameGrad;
      traceRoundedPath(RINK_L - 16, RINK_T - 16, RINK_W + 32, RINK_H + 32, CORNER_R + 12);
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = goalStrobeTimer > 0 ? goalStrobeColor : '#38BDF8';
      ctx.stroke();

      // Stadium LED Rim Studs
      const ledColor = goalStrobeTimer > 0 ? goalStrobeColor : '#22D3EE';
      for (let lx = RINK_L + 40; lx <= RINK_R - 40; lx += 52) {
        [RINK_T - 8, RINK_B + 8].forEach((ly, rowIdx) => {
          const on = Math.sin(elapsed * 8 + lx * 0.05 + rowIdx) > -0.2;
          ctx.fillStyle = on ? ledColor : '#1E293B';
          ctx.beginPath();
          ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      for (let ly = RINK_T + 40; ly <= RINK_B - 40; ly += 52) {
        [RINK_L - 8, RINK_R + 8].forEach((lx, colIdx) => {
          const on = Math.sin(elapsed * 8 + ly * 0.05 + colIdx) > -0.2;
          ctx.fillStyle = on ? ledColor : '#1E293B';
          ctx.beginPath();
          ctx.arc(lx, ly, 3.2, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      // Glossy Electric Ice Sheet
      ctx.save();
      traceRoundedPath(RINK_L, RINK_T, RINK_W, RINK_H, CORNER_R);
      ctx.clip();

      const iceGrad = ctx.createRadialGradient(CX, CY - 40, 30, CX, CY, Math.max(RINK_W, RINK_H) * 0.68);
      iceGrad.addColorStop(0, '#F0FAFF');
      iceGrad.addColorStop(0.52, '#CFEFFF');
      iceGrad.addColorStop(1, '#92C7EE');
      ctx.fillStyle = iceGrad;
      traceRoundedPath(RINK_L, RINK_T, RINK_W, RINK_H, CORNER_R);
      ctx.fill();

      // Diagonal Ice Sheen Bands
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.moveTo(RINK_L + RINK_W * 0.14, RINK_T);
      ctx.lineTo(RINK_L + RINK_W * 0.34, RINK_T);
      ctx.lineTo(RINK_L + RINK_W * 0.12, RINK_B);
      ctx.lineTo(RINK_L - RINK_W * 0.08, RINK_B);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.beginPath();
      ctx.moveTo(RINK_L + RINK_W * 0.62, RINK_T);
      ctx.lineTo(RINK_L + RINK_W * 0.72, RINK_T);
      ctx.lineTo(RINK_L + RINK_W * 0.5, RINK_B);
      ctx.lineTo(RINK_L + RINK_W * 0.4, RINK_B);
      ctx.closePath();
      ctx.fill();

      // Ice scuff marks
      ctx.strokeStyle = 'rgba(255,255,255,0.48)';
      ctx.lineWidth = 1.6;
      for (const sc of scuffMarks) {
        ctx.beginPath();
        ctx.moveTo(sc.x, sc.y);
        ctx.lineTo(sc.x + Math.cos(sc.a) * sc.len, sc.y + Math.sin(sc.a) * sc.len);
        ctx.stroke();
      }

      // Rink Lines
      if (!isFourWay && portraitTwoSide) {
        ctx.strokeStyle = 'rgba(37, 99, 235, 0.44)';
        ctx.lineWidth = 6;
        [RINK_T + RINK_H * 0.31, RINK_B - RINK_H * 0.31].forEach((by) => {
          ctx.beginPath();
          ctx.moveTo(RINK_L, by);
          ctx.lineTo(RINK_R, by);
          ctx.stroke();
        });
        ctx.strokeStyle = 'rgba(225, 29, 72, 0.54)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(RINK_L, CY);
        ctx.lineTo(RINK_R, CY);
        ctx.stroke();
      } else if (!isFourWay) {
        ctx.strokeStyle = 'rgba(37, 99, 235, 0.44)';
        ctx.lineWidth = 6;
        [RINK_L + RINK_W * 0.31, RINK_R - RINK_W * 0.31].forEach((bx) => {
          ctx.beginPath();
          ctx.moveTo(bx, RINK_T);
          ctx.lineTo(bx, RINK_B);
          ctx.stroke();
        });
        ctx.strokeStyle = 'rgba(225, 29, 72, 0.54)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(CX, RINK_T);
        ctx.lineTo(CX, RINK_B);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(37, 99, 235, 0.36)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(CX, RINK_T);
        ctx.lineTo(CX, RINK_B);
        ctx.moveTo(RINK_L, CY);
        ctx.lineTo(RINK_R, CY);
        ctx.stroke();
      }

      // Center Faceoff Ring
      ctx.strokeStyle = 'rgba(14, 116, 144, 0.54)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(CX, CY, 74, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
      ctx.beginPath();
      ctx.arc(CX, CY, 18, 0, Math.PI * 2);
      ctx.fill();

      // Goal Creases
      mallets.forEach((m) => {
        ctx.save();
        const creaseColor = isTeamMode ? (m.team === 'A' ? '#38BDF8' : '#FB7185') : m.color;
        ctx.fillStyle = `${creaseColor}34`;
        ctx.strokeStyle = creaseColor;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        if (m.homeSide === 'left') {
          ctx.arc(RINK_L, CY, GOAL_HALF_V - 8, -Math.PI / 2, Math.PI / 2);
        } else if (m.homeSide === 'right') {
          ctx.arc(RINK_R, CY, GOAL_HALF_V - 8, Math.PI / 2, (Math.PI * 3) / 2);
        } else if (m.homeSide === 'top') {
          ctx.arc(CX, RINK_T, GOAL_HALF_H - 8, 0, Math.PI);
        } else {
          ctx.arc(CX, RINK_B, GOAL_HALF_H - 8, Math.PI, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      ctx.restore();

      // Crisp Ice Rim Bevel
      ctx.strokeStyle = 'rgba(14, 165, 233, 0.72)';
      ctx.lineWidth = 4.5;
      traceRoundedPath(RINK_L, RINK_T, RINK_W, RINK_H, CORNER_R);
      ctx.stroke();

      // Recessed Braided-Net Goal Cages
      mallets.forEach((m) => {
        const cageColor = isTeamMode ? (m.team === 'A' ? '#38BDF8' : '#FB7185') : m.color;
        if (m.homeSide === 'left') {
          drawGoalNetting(RINK_L - 18, CY - GOAL_HALF_V, 20, GOAL_HALF_V * 2, cageColor, true);
        } else if (m.homeSide === 'right') {
          drawGoalNetting(RINK_R - 2, CY - GOAL_HALF_V, 20, GOAL_HALF_V * 2, cageColor, true);
        } else if (m.homeSide === 'top') {
          drawGoalNetting(CX - GOAL_HALF_H, RINK_T - 18, GOAL_HALF_H * 2, 20, cageColor, false);
        } else {
          drawGoalNetting(CX - GOAL_HALF_H, RINK_B - 2, GOAL_HALF_H * 2, 20, cageColor, false);
        }
      });
    };

    const drawMallet = (m: MalletEntity) => {
      const r = m.radius;
      const aimA = Math.hypot(m.vx, m.vy) > 18 ? Math.atan2(m.vy, m.vx) : m.homeSide === 'left' ? 0 : m.homeSide === 'right' ? Math.PI : m.homeSide === 'top' ? Math.PI * 0.5 : -Math.PI * 0.5;

      // Ice Contact Shadow
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
      ctx.beginPath();
      ctx.ellipse(m.x + 5, m.y + 9, r + 4, r * 0.94, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (isTeamMode) {
        ctx.save();
        ctx.strokeStyle = m.team === 'A' ? 'rgba(56,189,248,0.88)' : 'rgba(251,113,133,0.88)';
        ctx.lineWidth = 3.5;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(m.x, m.y, r + 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (m.dashTimer > 0) {
        ctx.save();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(m.x, m.y, r + 7 + (0.24 - m.dashTimer) * 32, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(aimA);

      // Sculpted Side Aero Thruster Fins (Non-Circular Silhouette!)
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.2;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-r * 0.45, dir * (r * 0.72));
        ctx.lineTo(r * 0.12, dir * (r * 1.12));
        ctx.lineTo(r * 0.48, dir * (r * 0.85));
        ctx.lineTo(r * 0.2, dir * (r * 0.65));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Beveled Octagonal Striker Bumper Plate
      const rimGrad = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 4, 0, 0, r);
      rimGrad.addColorStop(0, '#FFFFFF');
      rimGrad.addColorStop(0.28, m.color);
      rimGrad.addColorStop(0.84, m.color);
      rimGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = rimGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const rad = r * (i % 2 === 0 ? 1.02 : 0.94);
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Luminous Ice-Striker Crest Chevrons
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(r * 0.56, -r * 0.34);
      ctx.lineTo(r * 0.86, 0);
      ctx.lineTo(r * 0.56, r * 0.34);
      ctx.stroke();

      // Recessed Armor Trough
      ctx.fillStyle = 'rgba(9, 5, 20, 0.42)';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        const rad = r * 0.64;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();

      // Raised Sculpted Octagonal Handle Grip
      const knobGrad = ctx.createRadialGradient(-r * 0.16, -r * 0.16, 2, 0, 0, r * 0.48);
      knobGrad.addColorStop(0, '#FFFFFF');
      knobGrad.addColorStop(0.45, m.color);
      knobGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = knobGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const rad = r * 0.46;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.font = '900 16px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      const tag = m.isAi ? 'AI' : isTeamMode ? `P${m.id}·${m.team}` : `P${m.id}`;
      ctx.strokeText(tag, m.x, m.y + 0.5);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, m.x, m.y + 0.5);
      ctx.restore();
    };

    const drawPuck = (p: PuckEntity) => {
      for (let i = 1; i < p.trail.length; i++) {
        const pt = p.trail[i];
        const ratio = i / p.trail.length;
        ctx.save();
        ctx.globalAlpha = ratio * 0.36;
        ctx.fillStyle = p.isBonus ? '#FACC15' : '#22D3EE';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, p.radius * ratio * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
      ctx.beginPath();
      ctx.arc(p.x + 3.5, p.y + 6, p.radius, 0, Math.PI * 2);
      ctx.fill();

      const pGrad = ctx.createRadialGradient(p.x - 6, p.y - 6, 2, p.x, p.y, p.radius);
      if (p.isBonus) {
        pGrad.addColorStop(0, '#FEF9C3');
        pGrad.addColorStop(0.45, '#F59E0B');
        pGrad.addColorStop(1, '#78350F');
      } else {
        pGrad.addColorStop(0, '#64748B');
        pGrad.addColorStop(0.55, '#0F172A');
        pGrad.addColorStop(1, '#020617');
      }
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = p.isBonus ? '#FDE047' : '#22D3EE';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Turbine Ring & Core
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.62, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = p.isBonus ? '#FFFFFF' : '#38BDF8';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.32, 0, Math.PI * 2);
      ctx.fill();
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
          setCountdownText('FACE OFF!');
          soundEngine.playCountdownTick(true);
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        timerLeft = Math.max(0, timerLeft - dt);
        const sec = Math.ceil(timerLeft);
        if (sec !== hudSecTracker) {
          hudSecTracker = sec;
          setTimeLeft(sec);
        }
        if (timerLeft <= 0) {
          finishMatch();
        }

        bonusSpawnTimer -= dt;
        if (bonusSpawnTimer <= 0 && pucks.length < 2) {
          bonusSpawnTimer = 13 + Math.random() * 6;
          spawnPuck(true);
          soundEngine.playPowerUp();
        }

        for (const m of mallets) {
          m.dashTimer = Math.max(0, m.dashTimer - dt);
          m.dashCooldown = Math.max(0, m.dashCooldown - dt);

          const prevX = m.x;
          const prevY = m.y;

          if (m.isAi) {
            const primaryPuck = pucks[0];
            if (primaryPuck) {
              let targetX = m.x;
              let targetY = m.y;
              if (m.homeSide === 'top') {
                targetX =
                  primaryPuck.y < CY + 55
                    ? primaryPuck.x
                    : CX + Math.max(-105, Math.min(105, primaryPuck.x - CX));
                targetY =
                  primaryPuck.y < CY + 35
                    ? Math.min(CY - 48, Math.max(RINK_T + 58, primaryPuck.y - 26))
                    : RINK_T + 96;
              } else {
                targetX =
                  primaryPuck.x > CX - 35
                    ? Math.min(RINK_R - 58, Math.max(CX + 48, primaryPuck.x + 26))
                    : RINK_R - 96;
                targetY =
                  primaryPuck.x > CX - 55
                    ? primaryPuck.y
                    : CY + Math.max(-105, Math.min(105, primaryPuck.y - CY));
              }
              const dx = targetX - m.x;
              const dy = targetY - m.y;
              const dist = Math.hypot(dx, dy);
              if (dist < 85 && m.dashCooldown <= 0 && Math.hypot(primaryPuck.x - m.x, primaryPuck.y - m.y) < 115) {
                m.dashTimer = 0.22;
                m.dashCooldown = 1.4;
              }
              const maxSpeed = m.dashTimer > 0 ? 640 : 475;
              if (dist > 2) {
                const step = Math.min(dist, maxSpeed * dt);
                m.x += (dx / dist) * step;
                m.y += (dy / dist) * step;
              }
            }
          } else if (playerCount === 1 && m.id === 1 && mouseTargetRef.current.active) {
            const dx = mouseTargetRef.current.x - m.x;
            const dy = mouseTargetRef.current.y - m.y;
            const dist = Math.hypot(dx, dy);
            const maxStep = 660 * dt;
            if (dist > 1) {
              const s = Math.min(dist, maxStep);
              m.x += (dx / dist) * s;
              m.y += (dy / dist) * s;
            }
          } else {
            const kb = getKeyboardVec(m.id);
            const pad = stickVecRef.current[m.id] ?? { dx: 0, dy: 0 };
            const dx = kb.dx !== 0 || kb.dy !== 0 ? kb.dx : pad.dx;
            const dy = kb.dx !== 0 || kb.dy !== 0 ? kb.dy : pad.dy;
            if (kb.dash && m.dashCooldown <= 0) {
              m.dashTimer = 0.24;
              m.dashCooldown = 0.95;
              soundEngine.playDash();
              dashReqRef.current[m.id] = false;
            }
            const mag = Math.hypot(dx, dy);
            if (mag > 0.05) {
              const speed = (m.dashTimer > 0 ? 780 : 510) * Math.min(1, mag);
              m.x += (dx / mag) * speed * dt;
              m.y += (dy / mag) * speed * dt;
            }
          }

          clampMalletZone(m);
          m.vx = (m.x - prevX) / Math.max(0.001, dt);
          m.vy = (m.y - prevY) / Math.max(0.001, dt);
        }

        for (let pi = pucks.length - 1; pi >= 0; pi--) {
          const p = pucks[pi];
          p.x += p.vx * dt;
          p.y += p.vy * dt;

          p.vx *= Math.pow(0.88, dt);
          p.vy *= Math.pow(0.88, dt);
          const spd = Math.hypot(p.vx, p.vy);
          if (spd > 950) {
            p.vx = (p.vx / spd) * 950;
            p.vy = (p.vy / spd) * 950;
          } else if (spd < 115) {
            const boostAng = Math.atan2(p.vy, p.vx);
            p.vx = Math.cos(boostAng) * 155;
            p.vy = Math.sin(boostAng) * 155;
          }

          p.trail.push({ x: p.x, y: p.y });
          if (p.trail.length > 9) p.trail.shift();

          for (const m of mallets) {
            const dx = p.x - m.x;
            const dy = p.y - m.y;
            const dist = Math.hypot(dx, dy);
            const minD = p.radius + m.radius;
            if (dist > 0 && dist < minD) {
              const nx = dx / dist;
              const ny = dy / dist;
              p.x = m.x + nx * (minD + 1);
              p.y = m.y + ny * (minD + 1);

              const relVx = p.vx - m.vx;
              const relVy = p.vy - m.vy;
              const relDot = relVx * nx + relVy * ny;
              const impulse = Math.max(380, -relDot * 1.15 + Math.hypot(m.vx, m.vy) * 0.74);
              const mult = m.dashTimer > 0 ? 1.34 : 1.0;

              p.vx = nx * impulse * mult + m.vx * 0.35;
              p.vy = ny * impulse * mult + m.vy * 0.35;
              p.lastTouchId = m.id;

              spawnSparks(p.x - nx * p.radius, p.y - ny * p.radius, m.color, 13, 300);
              soundEngine.playPuckHit(impulse / 420);
            }
          }

          let scoredAgainst: MalletEntity | null = null;

          if (p.x - p.radius < RINK_L) {
            const leftMallet = mallets.find((m) => m.homeSide === 'left');
            if (leftMallet && Math.abs(p.y - CY) < GOAL_HALF_V - 4) {
              if (p.x < RINK_L - 8) scoredAgainst = leftMallet;
            } else {
              p.x = RINK_L + p.radius;
              p.vx = Math.abs(p.vx) * 0.96;
              spawnSparks(p.x, p.y, '#38BDF8', 6, 185);
              soundEngine.playPuckHit(0.6);
            }
          }

          if (!scoredAgainst && p.x + p.radius > RINK_R) {
            const rightMallet = mallets.find((m) => m.homeSide === 'right');
            if (rightMallet && Math.abs(p.y - CY) < GOAL_HALF_V - 4) {
              if (p.x > RINK_R + 8) scoredAgainst = rightMallet;
            } else {
              p.x = RINK_R - p.radius;
              p.vx = -Math.abs(p.vx) * 0.96;
              spawnSparks(p.x, p.y, '#38BDF8', 6, 185);
              soundEngine.playPuckHit(0.6);
            }
          }

          if (!scoredAgainst && p.y - p.radius < RINK_T) {
            const topMallet = mallets.find((m) => m.homeSide === 'top');
            if (topMallet && Math.abs(p.x - CX) < GOAL_HALF_H - 4) {
              if (p.y < RINK_T - 8) scoredAgainst = topMallet;
            } else {
              p.y = RINK_T + p.radius;
              p.vy = Math.abs(p.vy) * 0.96;
              spawnSparks(p.x, p.y, '#38BDF8', 6, 185);
              soundEngine.playPuckHit(0.6);
            }
          }

          if (!scoredAgainst && p.y + p.radius > RINK_B) {
            const bottomMallet = mallets.find((m) => m.homeSide === 'bottom');
            if (bottomMallet && Math.abs(p.x - CX) < GOAL_HALF_H - 4) {
              if (p.y > RINK_B + 8) scoredAgainst = bottomMallet;
            } else {
              p.y = RINK_B - p.radius;
              p.vy = -Math.abs(p.vy) * 0.96;
              spawnSparks(p.x, p.y, '#38BDF8', 6, 185);
              soundEngine.playPuckHit(0.6);
            }
          }

          if (scoredAgainst) {
            let scorer: MalletEntity | undefined;
            if (!isFourWay) {
              scorer = mallets.find((m) => m.id !== scoredAgainst!.id);
            } else if (isTeamMode) {
              const lastTouch = p.lastTouchId ? mallets.find((m) => m.id === p.lastTouchId) : undefined;
              if (lastTouch && lastTouch.team !== scoredAgainst.team) {
                scorer = lastTouch;
              } else {
                scorer = mallets.find((m) => m.team !== scoredAgainst!.team);
              }
            } else {
              if (p.lastTouchId && p.lastTouchId !== scoredAgainst.id) {
                scorer = mallets.find((m) => m.id === p.lastTouchId);
              }
              if (!scorer) {
                scorer = mallets.find((m) => m.id !== scoredAgainst!.id);
              }
            }

            const pts = p.isBonus ? 2 : 1;
            if (scorer) {
              scorer.score += pts;
              goalStrobeColor = scorer.color;
              banners.push({
                text: isTeamMode
                  ? `TEAM ${scorer.team} GOAL! +${pts}`
                  : `${scorer.isAi ? 'AI' : `P${scorer.id}`} GOAL! +${pts}`,
                color: scorer.color,
                life: 1.25,
              });
            }
            goalStrobeTimer = 0.72;
            shakePower = 13;
            spawnSparks(p.x, p.y, scorer ? scorer.color : '#FFFFFF', 28, 360);
            soundEngine.playGoalHorn();
            syncHud();

            pucks.splice(pi, 1);
            if (pucks.length === 0) {
              spawnPuck(false);
            }

            if (!isFourWay && scorer && scorer.score >= WIN_SCORE_2P) {
              finishMatch();
              break;
            }
          }
        }
      }

      goalStrobeTimer = Math.max(0, goalStrobeTimer - dt);
      shakePower *= Math.pow(0.03, dt);

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt;
        if (s.life <= 0) sparks.splice(i, 1);
      }

      for (let i = banners.length - 1; i >= 0; i--) {
        banners[i].life -= dt;
        if (banners[i].life <= 0) banners.splice(i, 1);
      }

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#040B18',
        mid: '#061224',
        bottom: '#040914',
      });
      ctx.save();
      if (shakePower > 0.3) {
        ctx.translate(
          (Math.random() - 0.5) * shakePower * 2,
          (Math.random() - 0.5) * shakePower * 2
        );
      }

      drawRink(
        stage.visibleLeft - 20,
        stage.visibleTop - 20,
        stage.visibleRight + 20,
        stage.visibleBottom + 20
      );
      for (const p of pucks) drawPuck(p);
      for (const m of mallets) drawMallet(m);

      for (const s of sparks) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, s.life / s.maxLife);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const b of banners) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, b.life * 1.6);
        ctx.font = '900 44px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 7;
        ctx.strokeText(b.text, CX, CY - (1.25 - b.life) * 32);
        ctx.fillStyle = b.color;
        ctx.fillText(b.text, CX, CY - (1.25 - b.life) * 32);
        ctx.restore();
      }

      ctx.restore();
      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
    };
  }, [ARENA_H, ARENA_W, isFourWay, isTeamMode, matchSeed, onMatchComplete, playerCount, portraitTwoSide]);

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

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>, active: boolean) => {
    if (playerCount !== 1) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pt = clientToArena(canvas, e.clientX, e.clientY, ARENA_W, ARENA_H);
    mouseTargetRef.current = {
      x: pt.x,
      y: pt.y,
      active,
    };
  };

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    stickVecRef.current[slotId] = { dx: 0, dy: 0 };
    dashReqRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    const maxR = 44;
    stickVecRef.current[slotId] = {
      dx: Math.max(-1, Math.min(1, dx / maxR)),
      dy: Math.max(-1, Math.min(1, dy / maxR)),
    };
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    stickVecRef.current[slotId] = { dx: 0, dy: 0 };
    dashReqRef.current[slotId] = false;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudScores.find((h) => h.id === slotId);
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
        aria-label={`${slot.label} move mallet`}
        style={{
          ...(pressed
            ? {
                borderColor: '#FFFFFF',
                boxShadow: `0 0 34px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Flame className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 font-mono text-[11px] font-extrabold tabular-nums opacity-95">
          {hud.score} {hud.score === 1 ? 'pt' : 'pts'}
        </span>
        <span className="text-[10px] sm:text-[11px] font-bold opacity-90 inline-flex items-center gap-1">
          <Hand className="h-3 w-3" aria-hidden="true" />
          Drag
        </span>
      </button>
    );
  };

  const teamAScore = hudScores.filter((h) => h.team === 'A').reduce((s, h) => s + h.score, 0);
  const teamBScore = hudScores.filter((h) => h.team === 'B').reduce((s, h) => s + h.score, 0);

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Air Hockey"
        subtitle={
          isTeamMode
            ? '2v2 Electric Ice · P1+P3 vs P2+P4 · Bonus Golden Puck (+2)'
            : isFourWay
            ? '4-Crease Electric Ice · 60s Match · Bonus Golden Puck (+2)'
            : 'Electric Ice Rink · First to 5 Goals or 60s Timer'
        }
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="rounded-full border border-cyan-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs sm:text-sm font-extrabold tabular-nums text-cyan-200 shadow-xs">
              {timeLeft}s
            </span>
            {isTeamMode ? (
              <span className="flex items-center gap-2 rounded-full border border-sky-400/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white">
                <span className="text-sky-300">A {teamAScore}</span>
                <span className="text-slate-400">vs</span>
                <span className="text-rose-300">{teamBScore} B</span>
              </span>
            ) : (
              hudScores.map((h) => {
                const slot = PLAYER_SLOTS.find((s) => s.id === h.id)!;
                return (
                  <span
                    key={h.id}
                    className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                    style={{ borderColor: h.color }}
                  >
                    <span
                      className={`player-badge-round p${h.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                      style={{
                        color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                      }}
                    >
                      {h.isAi ? 'AI' : `P${h.id}`}
                    </span>
                    <span>{h.score}</span>
                  </span>
                );
              })
            )}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => handleCanvasPointer(e, true)}
          onPointerMove={(e) => {
            if (mouseTargetRef.current.active) handleCanvasPointer(e, true);
          }}
          onPointerUp={(e) => handleCanvasPointer(e, false)}
          onPointerLeave={(e) => handleCanvasPointer(e, false)}
          className="block h-full w-full"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-cyan-200 drop-shadow-[0_6px_28px_rgba(34,211,238,0.8)]">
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
          gameTitle="Air Hockey"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Air Hockey"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
