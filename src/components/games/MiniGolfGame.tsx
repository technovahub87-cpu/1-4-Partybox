import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flag, Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface Point {
  x: number;
  y: number;
}

interface SlopeZone {
  x: number;
  y: number;
  w: number;
  h: number;
  gx: number;
  gy: number;
  kind: 'up' | 'down' | 'boost';
}

interface CircleObstacle {
  x: number;
  y: number;
  r: number;
  kind: 'rock' | 'bounce';
  hitFlash?: number;
}

interface EllipticalHazard {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rot: number;
}

interface CourseSpec {
  name: string;
  subtitle: string;
  teeX: number;
  teeY: number;
  cupX: number;
  cupY: number;
  poly: Point[];
  obstacles: CircleObstacle[];
  slopes: SlopeZone[];
  sand: EllipticalHazard[];
  water: EllipticalHazard[];
  windmill?: { x: number; y: number; bladeLen: number; speed: number };
}

interface GolferBall {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  darkColor: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  safeX: number;
  safeY: number;
  aimAngle: number;
  charging: boolean;
  charge: number;
  strokes: number;
  totalStrokes: number;
  sunk: boolean;
  outOfShots: boolean;
  score: number;
  holesSunk: number;
  holeInOnes: number;
  trail: Point[];
}

const MAX_SHOTS_PER_HOLE = 3;
const MATCH_DURATION = 68;
const BALL_R = 17;
const CUP_R = 25;

// Multi-stage curved & zig-zag organic fairways defined in 1040x660 landscape space (zero boxed rectangles)
const BASE_COURSES: CourseSpec[] = [
  {
    name: 'Rolling Crest',
    subtitle: 'Ups & Downs Ridge',
    teeX: 165,
    teeY: 325,
    cupX: 870,
    cupY: 325,
    poly: [
      { x: 96, y: 215 },
      { x: 265, y: 155 },
      { x: 465, y: 112 },
      { x: 675, y: 138 },
      { x: 878, y: 195 },
      { x: 942, y: 280 },
      { x: 942, y: 372 },
      { x: 878, y: 455 },
      { x: 675, y: 512 },
      { x: 465, y: 538 },
      { x: 265, y: 495 },
      { x: 96, y: 435 },
    ],
    obstacles: [
      { x: 435, y: 225, r: 30, kind: 'rock' },
      { x: 435, y: 425, r: 30, kind: 'rock' },
      { x: 645, y: 325, r: 28, kind: 'bounce' },
    ],
    slopes: [
      { x: 245, y: 215, w: 145, h: 220, gx: -165, gy: 0, kind: 'up' },
      { x: 480, y: 205, w: 145, h: 240, gx: 235, gy: 0, kind: 'down' },
      { x: 695, y: 165, w: 105, h: 105, gx: 140, gy: 125, kind: 'boost' },
      { x: 695, y: 380, w: 105, h: 105, gx: 140, gy: -125, kind: 'boost' },
    ],
    sand: [{ cx: 540, cy: 162, rx: 52, ry: 28, rot: -0.15 }],
    water: [{ cx: 540, cy: 488, rx: 56, ry: 28, rot: 0.15 }],
  },
  {
    name: 'Serpent Switchback',
    subtitle: 'Zig-Zag Bank & Curve',
    teeX: 162,
    teeY: 458,
    cupX: 874,
    cupY: 192,
    poly: [
      { x: 95, y: 392 },
      { x: 112, y: 170 },
      { x: 215, y: 105 },
      { x: 445, y: 105 },
      { x: 540, y: 235 },
      { x: 605, y: 132 },
      { x: 845, y: 105 },
      { x: 944, y: 175 },
      { x: 944, y: 275 },
      { x: 830, y: 350 },
      { x: 740, y: 495 },
      { x: 545, y: 545 },
      { x: 415, y: 425 },
      { x: 325, y: 538 },
      { x: 138, y: 538 },
    ],
    obstacles: [
      { x: 335, y: 345, r: 38, kind: 'rock' },
      { x: 532, y: 325, r: 34, kind: 'bounce' },
      { x: 725, y: 285, r: 36, kind: 'rock' },
      { x: 255, y: 195, r: 24, kind: 'bounce' },
    ],
    slopes: [
      { x: 165, y: 195, w: 120, h: 175, gx: 0, gy: -185, kind: 'up' },
      { x: 390, y: 215, w: 115, h: 195, gx: 0, gy: 210, kind: 'down' },
      { x: 605, y: 185, w: 110, h: 185, gx: 155, gy: -145, kind: 'boost' },
    ],
    sand: [{ cx: 382, cy: 145, rx: 52, ry: 26, rot: 0.1 }],
    water: [{ cx: 612, cy: 472, rx: 54, ry: 30, rot: -0.2 }],
  },
  {
    name: 'Lotus Crossing',
    subtitle: 'Bridge Windmill & Lagoons',
    teeX: 165,
    teeY: 325,
    cupX: 872,
    cupY: 325,
    poly: [
      { x: 95, y: 230 },
      { x: 225, y: 125 },
      { x: 410, y: 145 },
      { x: 460, y: 220 },
      { x: 580, y: 220 },
      { x: 635, y: 145 },
      { x: 825, y: 125 },
      { x: 944, y: 235 },
      { x: 944, y: 415 },
      { x: 825, y: 525 },
      { x: 635, y: 505 },
      { x: 580, y: 430 },
      { x: 460, y: 430 },
      { x: 410, y: 505 },
      { x: 225, y: 525 },
      { x: 95, y: 420 },
    ],
    obstacles: [
      { x: 350, y: 225, r: 24, kind: 'bounce' },
      { x: 350, y: 425, r: 24, kind: 'bounce' },
      { x: 705, y: 325, r: 29, kind: 'rock' },
    ],
    slopes: [
      { x: 235, y: 245, w: 175, h: 160, gx: 220, gy: 0, kind: 'boost' },
      { x: 585, y: 250, w: 115, h: 150, gx: -140, gy: 0, kind: 'up' },
    ],
    sand: [
      { cx: 745, cy: 185, rx: 50, ry: 27, rot: 0.2 },
      { cx: 745, cy: 465, rx: 50, ry: 27, rot: -0.2 },
    ],
    water: [
      { cx: 280, cy: 175, rx: 56, ry: 26, rot: -0.15 },
      { cx: 280, cy: 475, rx: 56, ry: 26, rot: 0.15 },
    ],
    windmill: { x: 520, y: 325, bladeLen: 72, speed: 2.15 },
  },
  {
    name: 'Crown Peak',
    subtitle: 'Grand Switchback Summit',
    teeX: 165,
    teeY: 185,
    cupX: 868,
    cupY: 460,
    poly: [
      { x: 95, y: 125 },
      { x: 335, y: 105 },
      { x: 445, y: 215 },
      { x: 645, y: 110 },
      { x: 912, y: 135 },
      { x: 944, y: 275 },
      { x: 815, y: 335 },
      { x: 944, y: 420 },
      { x: 905, y: 540 },
      { x: 625, y: 545 },
      { x: 475, y: 445 },
      { x: 325, y: 542 },
      { x: 112, y: 495 },
      { x: 95, y: 325 },
    ],
    obstacles: [
      { x: 335, y: 285, r: 36, kind: 'rock' },
      { x: 545, y: 345, r: 34, kind: 'bounce' },
      { x: 705, y: 235, r: 32, kind: 'rock' },
    ],
    slopes: [
      { x: 165, y: 295, w: 135, h: 165, gx: 115, gy: 175, kind: 'down' },
      { x: 415, y: 185, w: 125, h: 165, gx: 165, gy: -135, kind: 'up' },
      { x: 605, y: 365, w: 135, h: 125, gx: 205, gy: 85, kind: 'boost' },
    ],
    sand: [{ cx: 385, cy: 468, rx: 56, ry: 29, rot: 0.12 }],
    water: [{ cx: 765, cy: 192, rx: 52, ry: 28, rot: -0.22 }],
    windmill: { x: 735, y: 420, bladeLen: 58, speed: -2.4 },
  },
];

function orientCourse(base: CourseSpec, portrait: boolean): CourseSpec {
  if (!portrait) {
    return {
      ...base,
      obstacles: base.obstacles.map((o) => ({ ...o, hitFlash: 0 })),
    };
  }
  const mapX = (ly: number) => 42 + ((ly - 95) / 460) * 556;
  const mapY = (lx: number) => 780 - ((lx - 95) / 850) * 635;
  const scaleX = 556 / 460;
  const scaleY = 635 / 850;
  const radScale = (scaleX + scaleY) * 0.5;

  return {
    name: base.name,
    subtitle: base.subtitle,
    teeX: mapX(base.teeY),
    teeY: mapY(base.teeX),
    cupX: mapX(base.cupY),
    cupY: mapY(base.cupX),
    poly: base.poly.map((pt) => ({ x: mapX(pt.y), y: mapY(pt.x) })),
    obstacles: base.obstacles.map((o) => ({
      x: mapX(o.y),
      y: mapY(o.x),
      r: o.r * radScale * 0.92,
      kind: o.kind,
      hitFlash: 0,
    })),
    slopes: base.slopes.map((s) => {
      const x1 = mapX(s.y);
      const x2 = mapX(s.y + s.h);
      const yB = mapY(s.x);
      const yT = mapY(s.x + s.w);
      return {
        x: Math.min(x1, x2),
        y: Math.min(yT, yB),
        w: Math.abs(x2 - x1),
        h: Math.abs(yB - yT),
        gx: s.gy * scaleX,
        gy: -s.gx * scaleY,
        kind: s.kind,
      };
    }),
    sand: base.sand.map((h) => ({
      cx: mapX(h.cy),
      cy: mapY(h.cx),
      rx: h.ry * scaleX,
      ry: h.rx * scaleY,
      rot: h.rot - Math.PI / 2,
    })),
    water: base.water.map((h) => ({
      cx: mapX(h.cy),
      cy: mapY(h.cx),
      rx: h.ry * scaleX,
      ry: h.rx * scaleY,
      rot: h.rot - Math.PI / 2,
    })),
    windmill: base.windmill
      ? {
          x: mapX(base.windmill.y),
          y: mapY(base.windmill.x),
          bladeLen: base.windmill.bladeLen * 0.84,
          speed: base.windmill.speed,
        }
      : undefined,
  };
}

function pointInPoly(px: number, py: number, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function inEllipse(px: number, py: number, h: EllipticalHazard): boolean {
  const dx = px - h.cx;
  const dy = py - h.cy;
  const c = Math.cos(-h.rot);
  const s = Math.sin(-h.rot);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  return (lx * lx) / (h.rx * h.rx) + (ly * ly) / (h.ry * h.ry) <= 1;
}

export const MiniGolfGame: React.FC<ActiveGameProps> = ({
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
  const ARENA_W = isPortrait ? 640 : 1040;
  const ARENA_H = isPortrait ? 920 : 660;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [countdownText, setCountdownText] = useState<string>('3');
  const [timeLeft, setTimeLeft] = useState<number>(MATCH_DURATION);
  const [holeIdxDisplay, setHoleIdxDisplay] = useState<number>(1);
  const [hudPlayers, setHudPlayers] = useState<GolferBall[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padHeldRef = useRef<Record<number, boolean>>({});
  const canvasAimRef = useRef<{ active: boolean; pointerId: number; x: number; y: number } | null>(null);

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
    setHoleIdxDisplay(1);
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

    const orientedCourses = BASE_COURSES.map((c) => orientCourse(c, isPortrait));
    let holeNumber = 0;
    let holeResetTimer = 0;
    let firstInClaimed = false;

    const total = playerCount === 1 ? 2 : playerCount;
    const course0 = orientedCourses[0];

    const getTeeOffset = (idx: number) => {
      const spread = (idx - (total - 1) / 2) * 28;
      return isPortrait ? { ox: spread, oy: 0 } : { ox: 0, oy: spread };
    };

    const players: GolferBall[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const { ox, oy } = getTeeOffset(idx);
      const sx = course0.teeX + ox;
      const sy = course0.teeY + oy;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        darkColor: darkColors[slot.id],
        x: sx,
        y: sy,
        vx: 0,
        vy: 0,
        safeX: sx,
        safeY: sy,
        aimAngle: Math.atan2(course0.cupY - sy, course0.cupX - sx),
        charging: false,
        charge: 0,
        strokes: 0,
        totalStrokes: 0,
        sunk: false,
        outOfShots: false,
        score: 0,
        holesSunk: 0,
        holeInOnes: 0,
        trail: [],
      };
    });

    let aiWaitTimer = 0.65;

    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      size: number;
    }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 1.9;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p, trail: [] })));
      setHoleIdxDisplay(holeNumber + 1);
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    const addCallout = (x: number, y: number, text: string, color: string) => {
      if (callouts.length >= 10) callouts.shift();
      callouts.push({ x, y, text, color, life: 1.05 });
    };

    const spawnBurst = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count && particles.length < 75; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 210;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.42 + Math.random() * 0.32,
          size: 3 + Math.random() * 4,
        });
      }
    };

    const loadCourse = (nextHole: number) => {
      holeNumber = nextHole;
      const c = orientedCourses[holeNumber % orientedCourses.length];
      firstInClaimed = false;
      holeResetTimer = 0;
      players.forEach((p, idx) => {
        const { ox, oy } = getTeeOffset(idx);
        p.x = c.teeX + ox;
        p.y = c.teeY + oy;
        p.vx = 0;
        p.vy = 0;
        p.safeX = p.x;
        p.safeY = p.y;
        p.aimAngle = Math.atan2(c.cupY - p.y, c.cupX - p.x);
        p.charging = false;
        p.charge = 0;
        p.strokes = 0;
        p.sunk = false;
        p.outOfShots = false;
        p.trail = [];
      });
      aiWaitTimer = 0.6;
      addCallout(ARENA_W / 2, isPortrait ? 132 : 76, `STAGE ${holeNumber + 1} · ${c.name.toUpperCase()}`, '#FEF08A');
      syncHud();
    };

    const releasePutt = (p: GolferBall) => {
      if (!p.charging || p.sunk || p.outOfShots || p.strokes >= MAX_SHOTS_PER_HOLE) return;
      p.charging = false;
      const power = 240 + p.charge * 690;
      p.safeX = p.x;
      p.safeY = p.y;
      p.vx = Math.cos(p.aimAngle) * power;
      p.vy = Math.sin(p.aimAngle) * power;
      p.strokes += 1;
      p.totalStrokes += 1;
      p.charge = 0;
      soundEngine.playMiniGolfPutt();
      syncHud();
    };

    const keyDown = (e: KeyboardEvent) => {
      keysHeldRef.current.add(e.code);
      if (e.repeat || isPausedRef.current || finished || countdownTimer > 0) return;
      const triggerCharge = (slotId: 1 | 2 | 3 | 4) => {
        const p = players.find((pl) => pl.id === slotId && !pl.isAi);
        if (
          p &&
          !p.sunk &&
          !p.outOfShots &&
          p.strokes < MAX_SHOTS_PER_HOLE &&
          Math.hypot(p.vx, p.vy) < 12
        ) {
          p.charging = true;
          p.charge = 0.14;
        }
      };
      if (e.code === 'Space') {
        e.preventDefault();
        triggerCharge(1);
      } else if (e.code === 'Enter') {
        e.preventDefault();
        triggerCharge(2);
      } else if (e.code === 'KeyU') triggerCharge(3);
      else if (e.code === 'KeyR') triggerCharge(4);
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
      if (e.code === 'Space') {
        const p1 = players.find((pl) => pl.id === 1 && !pl.isAi);
        if (p1) releasePutt(p1);
      } else if (e.code === 'Enter') {
        const p2 = players.find((pl) => pl.id === 2 && !pl.isAi);
        if (p2) releasePutt(p2);
      } else if (e.code === 'KeyU') {
        const p3 = players.find((pl) => pl.id === 3 && !pl.isAi);
        if (p3) releasePutt(p3);
      } else if (e.code === 'KeyR') {
        const p4 = players.find((pl) => pl.id === 4 && !pl.isAi);
        if (p4) releasePutt(p4);
      }
    };

    const getCanvasXY = (clientX: number, clientY: number) =>
      clientToArena(canvas, clientX, clientY, ARENA_W, ARENA_H);

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (playerCount !== 1 || isPausedRef.current || finished || countdownTimer > 0) return;
      const p1 = players[0];
      if (!p1 || p1.sunk || p1.outOfShots || p1.strokes >= MAX_SHOTS_PER_HOLE || Math.hypot(p1.vx, p1.vy) > 15) {
        return;
      }
      const pt = getCanvasXY(e.clientX, e.clientY);
      canvasAimRef.current = { active: true, pointerId: e.pointerId, x: pt.x, y: pt.y };
      p1.charging = true;
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      const aim = canvasAimRef.current;
      if (!aim || !aim.active || aim.pointerId !== e.pointerId) return;
      const p1 = players[0];
      if (!p1) return;
      const pt = getCanvasXY(e.clientX, e.clientY);
      const dx = p1.x - pt.x;
      const dy = p1.y - pt.y;
      const d = Math.hypot(dx, dy);
      if (d > 8) {
        p1.aimAngle = Math.atan2(dy, dx);
        p1.charge = Math.max(0.14, Math.min(1, d / 130));
      }
    };

    const onCanvasPointerUp = (e: PointerEvent) => {
      const aim = canvasAimRef.current;
      if (!aim || aim.pointerId !== e.pointerId) return;
      const p1 = players[0];
      if (p1 && p1.charging) releasePutt(p1);
      canvasAimRef.current = null;
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointermove', onCanvasPointerMove);
    window.addEventListener('pointerup', onCanvasPointerUp);
    window.addEventListener('pointercancel', onCanvasPointerUp);

    const collideCircleObstacle = (p: GolferBall, obs: CircleObstacle) => {
      const dx = p.x - obs.x;
      const dy = p.y - obs.y;
      const dist = Math.hypot(dx, dy);
      const minD = BALL_R + obs.r;
      if (dist < minD && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        p.x = obs.x + nx * minD;
        p.y = obs.y + ny * minD;
        const dot = p.vx * nx + p.vy * ny;
        if (dot < 0) {
          const restitution = obs.kind === 'bounce' ? 1.24 : 0.85;
          p.vx = (p.vx - 2 * dot * nx) * restitution;
          p.vy = (p.vy - 2 * dot * ny) * restitution;
          if (obs.kind === 'bounce') {
            obs.hitFlash = 1;
            const spd = Math.hypot(p.vx, p.vy);
            if (spd < 300) {
              p.vx = nx * 310;
              p.vy = ny * 310;
            }
          }
          soundEngine.playBallClack(obs.kind === 'bounce' ? 0.95 : 0.5);
        }
      }
    };

    const collidePolyBoundary = (p: GolferBall, poly: Point[]) => {
      // Closest point & normal across all fairway perimeter edges
      let bestDistSq = Infinity;
      let bestCx = p.x;
      let bestCy = p.y;

      for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const vx = b.x - a.x;
        const vy = b.y - a.y;
        const lenSq = vx * vx + vy * vy;
        if (lenSq < 1) continue;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq));
        const cx = a.x + vx * t;
        const cy = a.y + vy * t;
        const dx = p.x - cx;
        const dy = p.y - cy;
        const dSq = dx * dx + dy * dy;

        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestCx = cx;
          bestCy = cy;
        }

        const dist = Math.sqrt(dSq);
        if (dist < BALL_R + 4 && dist > 0.001) {
          const nx = dx / dist;
          const ny = dy / dist;
          p.x = cx + nx * (BALL_R + 4);
          p.y = cy + ny * (BALL_R + 4);
          const dot = p.vx * nx + p.vy * ny;
          if (dot < 0) {
            p.vx = (p.vx - 2 * dot * nx) * 0.87;
            p.vy = (p.vy - 2 * dot * ny) * 0.87;
            soundEngine.playBallClack(0.45);
          }
        }
      }

      // Safety containment if high speed carried center outside organic polygon
      if (!pointInPoly(p.x, p.y, poly) && bestDistSq < 16000) {
        const dx = bestCx - p.x;
        const dy = bestCy - p.y;
        const d = Math.hypot(dx, dy) || 1;
        p.x = bestCx + (dx / d) * (BALL_R + 5);
        p.y = bestCy + (dy / d) * (BALL_R + 5);
        p.vx *= -0.7;
        p.vy *= -0.7;
      }
    };

    const traceSmoothPoly = (poly: Point[]) => {
      if (poly.length < 3) return;
      ctx.beginPath();
      const firstMidX = (poly[poly.length - 1].x + poly[0].x) * 0.5;
      const firstMidY = (poly[poly.length - 1].y + poly[0].y) * 0.5;
      ctx.moveTo(firstMidX, firstMidY);
      for (let i = 0; i < poly.length; i++) {
        const curr = poly[i];
        const next = poly[(i + 1) % poly.length];
        const midX = (curr.x + next.x) * 0.5;
        const midY = (curr.y + next.y) * 0.5;
        ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
      }
      ctx.closePath();
    };

    const drawAimPreview = (p: GolferBall, c: CourseSpec) => {
      const maxDist = 115 + (p.charging ? p.charge * 155 : 42);
      const step = 12;
      let rx = p.x;
      let ry = p.y;
      let dirX = Math.cos(p.aimAngle);
      let dirY = Math.sin(p.aimAngle);
      let bounced = false;
      const dots: Point[] = [];

      for (let traveled = step; traveled <= maxDist; traveled += step) {
        const nx = rx + dirX * step;
        const ny = ry + dirY * step;
        if (!bounced && !pointInPoly(nx, ny, c.poly)) {
          // Reflect approximately off nearest edge
          let bestEdge = { ax: 0, ay: 0, bx: 1, by: 0, d: Infinity };
          for (let i = 0; i < c.poly.length; i++) {
            const a = c.poly[i];
            const b = c.poly[(i + 1) % c.poly.length];
            const mx = (a.x + b.x) * 0.5;
            const my = (a.y + b.y) * 0.5;
            const dist = Math.hypot(nx - mx, ny - my);
            if (dist < bestEdge.d) {
              bestEdge = { ax: a.x, ay: a.y, bx: b.x, by: b.y, d: dist };
            }
          }
          const ex = bestEdge.bx - bestEdge.ax;
          const ey = bestEdge.by - bestEdge.ay;
          const eLen = Math.hypot(ex, ey) || 1;
          let normX = -ey / eLen;
          let normY = ex / eLen;
          if (dirX * normX + dirY * normY > 0) {
            normX = -normX;
            normY = -normY;
          }
          const dot = dirX * normX + dirY * normY;
          dirX = dirX - 2 * dot * normX;
          dirY = dirY - 2 * dot * normY;
          bounced = true;
        } else {
          rx = nx;
          ry = ny;
        }
        dots.push({ x: rx, y: ry });
      }

      ctx.save();
      for (let i = 0; i < dots.length; i++) {
        const alpha = (1 - i / dots.length) * (p.charging ? 0.95 : 0.72);
        ctx.fillStyle = p.charging ? '#FDE047' : '#FFFFFF';
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(dots[i].x, dots[i].y, i % 2 === 0 ? 4.4 : 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

    const renderScene = () => {
      const traceSmoothCapsule = (x: number, y: number, w: number, h: number, r: number) => {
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

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#03150E');
      const c = orientedCourses[holeNumber % orientedCourses.length];

      // Lush Meadow & Sparkling Creek Resort Surround filling edge-to-edge
      const bgRadius = Math.max(stage.visibleW, stage.visibleH) * 0.75;
      const bg = ctx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, 120, ARENA_W / 2, ARENA_H / 2, bgRadius);
      bg.addColorStop(0, '#047857');
      bg.addColorStop(0.55, '#064E3B');
      bg.addColorStop(1, '#022C22');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleBottom);
      ctx.lineTo(stage.visibleLeft, stage.visibleBottom);
      ctx.closePath();
      ctx.fill();

      // Ambient Meadow Botanical Tufts & Stepping Stones
      const floraSeeds: Array<[number, number, number]> = [
        [stage.visibleLeft + 62, stage.visibleTop + 90, 26],
        [stage.visibleRight - 64, stage.visibleTop + 95, 28],
        [stage.visibleLeft + 68, stage.visibleBottom - 95, 28],
        [stage.visibleRight - 68, stage.visibleBottom - 95, 26],
        [ARENA_W * 0.25, stage.visibleTop + 56, 20],
        [ARENA_W * 0.75, stage.visibleBottom - 56, 20],
      ];
      for (const [fx, fy, fr] of floraSeeds) {
        const fg = ctx.createRadialGradient(fx - 5, fy - 5, 3, fx, fy, fr);
        fg.addColorStop(0, '#4ADE80');
        fg.addColorStop(0.55, '#15803D');
        fg.addColorStop(1, '#064E3B');
        ctx.fillStyle = fg;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(fx, fy, fr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Sculpted Curved Fairway Embankment (Shadow + Cedar Curb + Turf Lip)
      ctx.save();
      ctx.translate(4, 10);
      traceSmoothPoly(c.poly);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 36;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.stroke();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
      ctx.fill();
      ctx.restore();

      traceSmoothPoly(c.poly);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 30;
      ctx.strokeStyle = '#090D16';
      ctx.stroke();

      ctx.lineWidth = 22;
      ctx.strokeStyle = '#92400E';
      ctx.stroke();

      ctx.lineWidth = 10;
      ctx.strokeStyle = '#F59E0B';
      ctx.stroke();

      // Clipped Lush Organic Fairway Turf
      ctx.save();
      traceSmoothPoly(c.poly);
      ctx.clip();

      const turfGrad = ctx.createLinearGradient(0, 0, ARENA_W, ARENA_H);
      turfGrad.addColorStop(0, '#4ADE80');
      turfGrad.addColorStop(0.5, '#22C55E');
      turfGrad.addColorStop(1, '#15803D');
      ctx.fillStyle = turfGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(ARENA_W, 0);
      ctx.lineTo(ARENA_W, ARENA_H);
      ctx.lineTo(0, ARENA_H);
      ctx.closePath();
      ctx.fill();

      // Diagonal Mowed Stripes across Fairway
      ctx.fillStyle = 'rgba(255,255,255,0.065)';
      for (let d = -ARENA_H; d < ARENA_W + ARENA_H; d += 68) {
        ctx.beginPath();
        ctx.moveTo(d, 0);
        ctx.lineTo(d + 34, 0);
        ctx.lineTo(d + 34 - ARENA_H * 0.4, ARENA_H);
        ctx.lineTo(d - ARENA_H * 0.4, ARENA_H);
        ctx.closePath();
        ctx.fill();
      }

      // Organic Topographic Contour Hill Rings
      for (let k = 0; k < 4; k++) {
        ctx.fillStyle = k % 2 === 0 ? 'rgba(187, 247, 208, 0.14)' : 'rgba(6, 78, 59, 0.14)';
        ctx.beginPath();
        ctx.ellipse(
          ARENA_W * (0.22 + k * 0.19),
          ARENA_H * (k % 2 === 0 ? 0.36 : 0.64),
          140,
          95,
          k * 0.4,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      // Rolling Ups & Downs Slopes (Shaded Elevation Pads, Topographic Contours & Chevrons)
      for (const sl of c.slopes) {
        const slopeAng = Math.atan2(sl.gy, sl.gx);
        const sg = ctx.createLinearGradient(
          sl.x + sl.w * 0.5 - Math.cos(slopeAng) * sl.w * 0.5,
          sl.y + sl.h * 0.5 - Math.sin(slopeAng) * sl.h * 0.5,
          sl.x + sl.w * 0.5 + Math.cos(slopeAng) * sl.w * 0.5,
          sl.y + sl.h * 0.5 + Math.sin(slopeAng) * sl.h * 0.5
        );
        if (sl.kind === 'boost') {
          sg.addColorStop(0, 'rgba(250, 204, 21, 0.36)');
          sg.addColorStop(0.5, 'rgba(16, 185, 129, 0.52)');
          sg.addColorStop(1, 'rgba(56, 189, 248, 0.62)');
        } else if (sl.kind === 'up') {
          sg.addColorStop(0, 'rgba(6, 78, 59, 0.66)');
          sg.addColorStop(0.55, 'rgba(22, 163, 74, 0.38)');
          sg.addColorStop(1, 'rgba(187, 247, 208, 0.52)');
        } else {
          sg.addColorStop(0, 'rgba(187, 247, 208, 0.58)');
          sg.addColorStop(0.5, 'rgba(34, 197, 94, 0.34)');
          sg.addColorStop(1, 'rgba(6, 78, 59, 0.64)');
        }
        ctx.fillStyle = sg;
        ctx.strokeStyle = sl.kind === 'boost' ? '#FDE047' : 'rgba(255,255,255,0.52)';
        ctx.lineWidth = 2.8;
        traceSmoothCapsule(sl.x, sl.y, sl.w, sl.h, 28);
        ctx.fill();
        ctx.stroke();

        ctx.save();
        traceSmoothCapsule(sl.x, sl.y, sl.w, sl.h, 28);
        ctx.clip();
        ctx.translate(sl.x + sl.w / 2, sl.y + sl.h / 2);
        ctx.rotate(slopeAng);

        // Hilltop ridge contour ribbons
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        for (let rx = -105; rx <= 105; rx += 42) {
          traceSmoothCapsule(rx - 4, -85, 8, 170, 4);
          ctx.fill();
        }

        const chevOffset = (elapsed * 56) % 34;
        ctx.strokeStyle = sl.kind === 'boost' ? '#FEF08A' : 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 3.8;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let cx = -110 + chevOffset; cx <= 110; cx += 34) {
          ctx.beginPath();
          ctx.moveTo(cx - 10, -14);
          ctx.lineTo(cx + 5, 0);
          ctx.lineTo(cx - 10, 14);
          ctx.stroke();
        }
        ctx.restore();

        // Crisp Elevation Micro-Tag
        ctx.save();
        ctx.font = '800 10px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const elevTag =
          sl.kind === 'boost' ? 'TURBO' : sl.kind === 'up' ? 'HILL UP' : 'SLOPE DOWN';
        ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
        traceSmoothCapsule(sl.x + sl.w / 2 - 34, sl.y + 8, 68, 16, 8);
        ctx.fill();
        ctx.fillStyle = sl.kind === 'boost' ? '#FDE047' : '#ECFDF5';
        ctx.fillText(elevTag, sl.x + sl.w / 2, sl.y + 16);
        ctx.restore();
      }

      // Kidney Sand Bunkers with Soft Rim & Rake Lines
      for (const s of c.sand) {
        ctx.save();
        ctx.translate(s.cx, s.cy);
        ctx.rotate(s.rot);
        const sg = ctx.createRadialGradient(-8, -8, 6, 0, 0, Math.max(s.rx, s.ry));
        sg.addColorStop(0, '#FEF3C7');
        sg.addColorStop(0.68, '#F59E0B');
        sg.addColorStop(1, '#B45309');
        ctx.fillStyle = sg;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, s.rx, s.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(120, 53, 15, 0.28)';
        ctx.lineWidth = 2;
        for (let r = -s.ry * 0.45; r <= s.ry * 0.45; r += 9) {
          ctx.beginPath();
          ctx.moveTo(-s.rx * 0.65, r);
          ctx.lineTo(s.rx * 0.65, r);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Shimmering Lagoon Ponds
      for (const w of c.water) {
        ctx.save();
        ctx.translate(w.cx, w.cy);
        ctx.rotate(w.rot);
        const wg = ctx.createRadialGradient(-8, -6, 6, 0, 0, Math.max(w.rx, w.ry));
        wg.addColorStop(0, '#7DD3FC');
        wg.addColorStop(0.55, '#0284C7');
        wg.addColorStop(1, '#0C4A6E');
        ctx.fillStyle = wg;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, w.rx, w.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const rPulse = 10 + ((elapsed * 18) % Math.max(18, w.rx * 0.6));
        ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, rPulse, rPulse * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Natural Rounded Tee Circle & Cup Green Apron
      const teeGrad = ctx.createRadialGradient(c.teeX - 6, c.teeY - 6, 4, c.teeX, c.teeY, 44);
      teeGrad.addColorStop(0, '#BBF7D0');
      teeGrad.addColorStop(1, '#15803D');
      ctx.fillStyle = teeGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(c.teeX, c.teeY, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const cupGlow = ctx.createRadialGradient(c.cupX, c.cupY, 6, c.cupX, c.cupY, 64);
      cupGlow.addColorStop(0, 'rgba(220, 252, 231, 0.58)');
      cupGlow.addColorStop(1, 'rgba(134, 239, 172, 0)');
      ctx.fillStyle = cupGlow;
      ctx.beginPath();
      ctx.arc(c.cupX, c.cupY, 64, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090D16';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(c.cupX, c.cupY, CUP_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Natural Rounded Boulders & Pinball Bounce Mushroom Bumpers (zero straight rectangular bars!)
      for (const obs of c.obstacles) {
        const flash = obs.hitFlash ?? 0;
        const drawR = obs.r + flash * 5;
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.arc(obs.x + 3, obs.y + 6, drawR, 0, Math.PI * 2);
        ctx.fill();

        if (obs.kind === 'bounce') {
          const bg = ctx.createRadialGradient(obs.x - 6, obs.y - 6, 3, obs.x, obs.y, drawR);
          bg.addColorStop(0, '#FEF08A');
          bg.addColorStop(0.55, flash > 0.1 ? '#FFFFFF' : '#F59E0B');
          bg.addColorStop(1, '#B45309');
          ctx.fillStyle = bg;
          ctx.strokeStyle = '#090D16';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(obs.x, obs.y, drawR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          ctx.strokeStyle = '#FEF3C7';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(obs.x, obs.y, drawR * 0.56, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          // Sculpted Mossy Granite Boulder
          const rg = ctx.createRadialGradient(obs.x - 7, obs.y - 7, 4, obs.x, obs.y, drawR);
          rg.addColorStop(0, '#CBD5E1');
          rg.addColorStop(0.55, '#64748B');
          rg.addColorStop(1, '#1E293B');
          ctx.fillStyle = rg;
          ctx.strokeStyle = '#090D16';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(obs.x, obs.y, drawR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Moss cap accent
          ctx.fillStyle = '#4ADE80';
          ctx.beginPath();
          ctx.ellipse(obs.x - drawR * 0.25, obs.y - drawR * 0.35, drawR * 0.42, drawR * 0.24, -0.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Spinning Windmill Blades
      if (c.windmill) {
        const wm = c.windmill;
        const ang = elapsed * wm.speed;
        ctx.save();
        ctx.translate(wm.x, wm.y);
        ctx.rotate(ang);
        const bladeGrad = ctx.createLinearGradient(-wm.bladeLen, -9, wm.bladeLen, 9);
        bladeGrad.addColorStop(0, '#FEF08A');
        bladeGrad.addColorStop(0.5, '#F59E0B');
        bladeGrad.addColorStop(1, '#B45309');
        ctx.fillStyle = bladeGrad;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 3;
        for (let b = 0; b < 4; b++) {
          ctx.save();
          ctx.rotate((b * Math.PI) / 2);
          ctx.beginPath();
          ctx.moveTo(-4, -10);
          ctx.quadraticCurveTo(-11, -wm.bladeLen * 0.65, -7, -wm.bladeLen);
          ctx.quadraticCurveTo(0, -wm.bladeLen - 6, 7, -wm.bladeLen);
          ctx.quadraticCurveTo(11, -wm.bladeLen * 0.65, 4, -10);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        const hubGrad = ctx.createRadialGradient(-4, -4, 2, 0, 0, 15);
        hubGrad.addColorStop(0, '#FCA5A5');
        hubGrad.addColorStop(0.4, '#EF4444');
        hubGrad.addColorStop(1, '#7F1D1D');
        ctx.fillStyle = hubGrad;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore(); // End fairway poly clip

      // Sculpted Flagpole & Waving Pennant
      ctx.save();
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(c.cupX, c.cupY);
      ctx.lineTo(c.cupX, c.cupY - 70);
      ctx.stroke();

      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(c.cupX, c.cupY);
      ctx.lineTo(c.cupX, c.cupY - 70);
      ctx.stroke();

      const wave = Math.sin(elapsed * 5.4) * 3.5;
      const flagGrad = ctx.createLinearGradient(c.cupX, c.cupY - 70, c.cupX + 38, c.cupY - 46);
      flagGrad.addColorStop(0, '#FF3B5C');
      flagGrad.addColorStop(1, '#BE123C');
      ctx.fillStyle = flagGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(c.cupX, c.cupY - 70);
      ctx.lineTo(c.cupX + 38, c.cupY - 58 + wave);
      ctx.lineTo(c.cupX, c.cupY - 46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(c.cupX, c.cupY - 72, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Framed Stage Title Ribbon safely above course
      ctx.save();
      ctx.font = '900 15px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const stageLabel = `STAGE ${holeNumber + 1} · ${c.name.toUpperCase()} (${c.subtitle})`;
      const labelY = isPortrait ? Math.max(stage.visibleTop + 98, 122) : stage.visibleTop + 28;
      const labelW = Math.min(ARENA_W - 60, ctx.measureText(stageLabel).width + 34);
      ctx.fillStyle = 'rgba(9, 13, 22, 0.82)';
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
      ctx.lineWidth = 2.2;
      traceSmoothCapsule(ARENA_W / 2 - labelW / 2, labelY - 15, labelW, 30, 15);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF08A';
      ctx.fillText(stageLabel, ARENA_W / 2, labelY + 0.5);
      ctx.restore();

      // Golf Balls, Bounce Trajectory Previews, & 3-Shot Pips
      for (const p of players) {
        if (p.sunk) continue;

        if (p.trail.length > 1) {
          for (let i = 0; i < p.trail.length - 1; i++) {
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = ((i + 1) / p.trail.length) * 0.45;
            ctx.lineWidth = 3.5 + i * 0.85;
            ctx.beginPath();
            ctx.moveTo(p.trail[i].x, p.trail[i].y);
            ctx.lineTo(p.trail[i + 1].x, p.trail[i + 1].y);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }

        const speed = Math.hypot(p.vx, p.vy);
        if (speed < 12 && !p.isAi && !p.outOfShots && p.strokes < MAX_SHOTS_PER_HOLE) {
          drawAimPreview(p, c);
          if (p.charging) {
            ctx.save();
            ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
            ctx.strokeStyle = '#090D16';
            ctx.lineWidth = 2;
            traceSmoothCapsule(p.x - 32, p.y + 23, 64, 12, 6);
            ctx.fill();
            ctx.stroke();

            const gaugeGrad = ctx.createLinearGradient(p.x - 30, p.y + 25, p.x + 30, p.y + 25);
            gaugeGrad.addColorStop(0, '#4ADE80');
            gaugeGrad.addColorStop(0.55, '#FACC15');
            gaugeGrad.addColorStop(1, '#EF4444');
            ctx.fillStyle = gaugeGrad;
            traceSmoothCapsule(p.x - 29, p.y + 25, Math.max(7, 58 * p.charge), 8, 4);
            ctx.fill();
            ctx.restore();
          }
        }

        ctx.save();
        if (p.outOfShots) ctx.globalAlpha = 0.55;

        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.arc(p.x + 3, p.y + 5, BALL_R, 0, Math.PI * 2);
        ctx.fill();

        const bgGrad = ctx.createRadialGradient(p.x - 5, p.y - 6, 2, p.x, p.y, BALL_R);
        bgGrad.addColorStop(0, '#FFFFFF');
        bgGrad.addColorStop(0.55, '#F1F5F9');
        bgGrad.addColorStop(1, '#64748B');
        ctx.fillStyle = bgGrad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, BALL_R, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 4.2;
        ctx.stroke();

        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, BALL_R - 2.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = '900 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3.5;
        const tag = p.isAi ? 'AI' : `P${p.id}`;
        ctx.strokeText(tag, p.x, p.y - 25);
        ctx.fillText(tag, p.x, p.y - 25);

        const shotsLeft = Math.max(0, MAX_SHOTS_PER_HOLE - p.strokes);
        for (let si = 0; si < MAX_SHOTS_PER_HOLE; si++) {
          const sx = p.x + (si - 1) * 10;
          const sy = p.y - 38;
          ctx.fillStyle = si < shotsLeft ? '#FDE047' : '#334155';
          ctx.strokeStyle = '#090D16';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(sx, sy, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      for (const pt of particles) {
        ctx.globalAlpha = Math.max(0, pt.life * 1.4);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const co of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, co.life * 1.4);
        ctx.font = '900 17px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        ctx.strokeText(co.text, co.x, co.y);
        ctx.fillStyle = co.color;
        ctx.fillText(co.text, co.x, co.y);
        ctx.restore();
      }

      endFullStage(ctx);
    };

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      const is2v2 = selectedMode === '2v2';
      let headline = '';
      let subline = '';
      let entries = players.map((p) => ({
        slotId: p.id,
        name: p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `${p.score} pts · ${p.holesSunk} cups`,
        numericScore: p.score,
        isWinner: false,
      }));
      let winningHumanIds: Array<1 | 2 | 3 | 4> = [];

      if (is2v2) {
        const teamA = (players[0]?.score ?? 0) + (players[2]?.score ?? 0);
        const teamB = (players[1]?.score ?? 0) + (players[3]?.score ?? 0);
        const aWins = teamA >= teamB;
        const bWins = teamB >= teamA;
        headline =
          teamA === teamB
            ? '2v2 Course Draw!'
            : aWins
            ? 'Team A (P1 + P3) Rules the Green!'
            : 'Team B (P2 + P4) Rules the Green!';
        subline = `Team A ${teamA} pts vs Team B ${teamB} pts`;
        entries = entries.map((e) => {
          const isA = e.slotId === 1 || e.slotId === 3;
          return { ...e, isWinner: isA ? aWins : bWins };
        });
        winningHumanIds = entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId);
      } else {
        const topScore = Math.max(...players.map((p) => p.score));
        const winners = players.filter((p) => p.score === topScore);
        entries = entries.map((e) => ({ ...e, isWinner: e.numericScore === topScore }));
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        headline =
          winners.length > 1 ? 'Co-Clubhouse Champions!' : `${winners[0].name} Sinks the Title!`;
        subline = `${topScore} pts · ${winners[0].holesSunk} stages sunk`;
      }

      const totalCups = players.reduce((acc, p) => acc + p.holesSunk, 0);
      const totalHio = players.reduce((acc, p) => acc + p.holeInOnes, 0);
      const totalStrokes = players.reduce((acc, p) => acc + p.totalStrokes, 0);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Stages Cleared: ${holeNumber + 1}`,
          `Cups Sunk: ${totalCups}`,
          `Hole-in-Ones: ${totalHio} · Putts: ${totalStrokes}`,
        ],
        winningHumanIds,
        entries,
      };
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    let countdownClearTimer: number | null = null;

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        elapsed += dt;

        const c = orientedCourses[holeNumber % orientedCourses.length];
        for (const obs of c.obstacles) {
          if (obs.hitFlash && obs.hitFlash > 0) {
            obs.hitFlash = Math.max(0, obs.hitFlash - dt * 5);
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
          callouts[i].y -= 28 * dt;
          callouts[i].life -= dt;
          if (callouts[i].life <= 0) callouts.splice(i, 1);
        }

        if (countdownTimer > 0) {
          countdownTimer -= dt;
          const step = Math.ceil(countdownTimer * 1.45);
          if (step !== lastCountdown && step >= 1 && step <= 3) {
            lastCountdown = step;
            setCountdownText(String(step));
            soundEngine.playCountdownTick(false);
          }
          if (countdownTimer <= 0) {
            setCountdownText('GO!');
            soundEngine.playCountdownTick(true);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          const isFinalTen = remaining <= 10;
          const mult = isFinalTen ? 2 : 1;

          if (holeResetTimer > 0) {
            holeResetTimer -= dt;
            if (holeResetTimer <= 0) {
              loadCourse(holeNumber + 1);
            }
          }

          const keys = keysHeldRef.current;

          players.forEach((p) => {
            if (p.sunk) return;

            const speed = Math.hypot(p.vx, p.vy);
            if (speed < 12) {
              p.vx = 0;
              p.vy = 0;

              if (!p.outOfShots && p.strokes >= MAX_SHOTS_PER_HOLE && !p.charging) {
                p.outOfShots = true;
                const distToCup = Math.hypot(p.x - c.cupX, p.y - c.cupY);
                const nearPts = distToCup < 175 ? 10 : 0;
                p.score += nearPts;
                soundEngine.playBuzzWrong();
                addCallout(
                  p.x,
                  p.y - 26,
                  nearPts > 0 ? `3/3 SHOTS · +${nearPts} CLOSE` : '3/3 SHOTS USED!',
                  '#FDA4AF'
                );
                syncHud();
              }

              if (p.outOfShots) return;

              if (p.isAi) {
                aiWaitTimer -= dt;
                if (aiWaitTimer <= 0) {
                  aiWaitTimer = 1.05;
                  let targetX = c.cupX;
                  let targetY = c.cupY;
                  if (c.windmill) {
                    const distW = Math.hypot(c.windmill.x - p.x, c.windmill.y - p.y);
                    if (distW < 230) {
                      targetX = c.windmill.x + (isPortrait ? 75 : 0);
                      targetY = c.windmill.y + (isPortrait ? 0 : p.y < ARENA_H / 2 ? -80 : 80);
                    }
                  }
                  const d = Math.hypot(targetX - p.x, targetY - p.y);
                  p.aimAngle = Math.atan2(targetY - p.y, targetX - p.x) + (Math.random() - 0.5) * 0.14;
                  p.charge = Math.max(0.28, Math.min(0.88, d / 680));
                  p.charging = true;
                  releasePutt(p);
                }
              } else {
                const pad = padSteerRef.current[p.id] ?? { x: 0, y: 0 };
                let steerX = pad.x;
                let steerY = pad.y;
                if (p.id === 1) {
                  if (keys.has('KeyA') || (playerCount === 1 && keys.has('ArrowLeft'))) steerX -= 1;
                  if (keys.has('KeyD') || (playerCount === 1 && keys.has('ArrowRight'))) steerX += 1;
                  if (keys.has('KeyW') || (playerCount === 1 && keys.has('ArrowUp'))) steerY -= 1;
                  if (keys.has('KeyS') || (playerCount === 1 && keys.has('ArrowDown'))) steerY += 1;
                } else if (p.id === 2) {
                  if (keys.has('ArrowLeft')) steerX -= 1;
                  if (keys.has('ArrowRight')) steerX += 1;
                  if (keys.has('ArrowUp')) steerY -= 1;
                  if (keys.has('ArrowDown')) steerY += 1;
                } else if (p.id === 3) {
                  if (keys.has('KeyJ')) steerX -= 1;
                  if (keys.has('KeyL')) steerX += 1;
                  if (keys.has('KeyI')) steerY -= 1;
                  if (keys.has('KeyK')) steerY += 1;
                } else if (p.id === 4) {
                  if (keys.has('KeyF')) steerX -= 1;
                  if (keys.has('KeyH')) steerX += 1;
                  if (keys.has('KeyT')) steerY -= 1;
                  if (keys.has('KeyG')) steerY += 1;
                }

                if (Math.hypot(steerX, steerY) > 0.2 && !canvasAimRef.current?.active) {
                  p.aimAngle = Math.atan2(steerY, steerX);
                }

                if (padHeldRef.current[p.id] && !p.charging) {
                  p.charging = true;
                  p.charge = 0.14;
                }

                if (p.charging && !canvasAimRef.current?.active) {
                  p.charge = Math.min(1, p.charge + dt * 1.15);
                  if (p.charge >= 1) p.charge = 0.2;
                }
              }
            } else {
              for (const sl of c.slopes) {
                if (p.x > sl.x && p.x < sl.x + sl.w && p.y > sl.y && p.y < sl.y + sl.h) {
                  p.vx += sl.gx * dt;
                  p.vy += sl.gy * dt;
                }
              }

              p.x += p.vx * dt;
              p.y += p.vy * dt;

              const inSand = c.sand.some((s) => inEllipse(p.x, p.y, s));
              const drag = Math.pow(inSand ? 0.12 : 0.45, dt);
              p.vx *= drag;
              p.vy *= drag;

              collidePolyBoundary(p, c.poly);
              for (const obs of c.obstacles) collideCircleObstacle(p, obs);

              if (c.windmill) {
                const wm = c.windmill;
                const d = Math.hypot(p.x - wm.x, p.y - wm.y);
                if (d < wm.bladeLen + BALL_R) {
                  const ang = elapsed * wm.speed;
                  for (const bladeAng of [ang, ang + Math.PI / 2]) {
                    const ux = Math.cos(bladeAng);
                    const uy = Math.sin(bladeAng);
                    const proj = Math.max(
                      -wm.bladeLen,
                      Math.min(wm.bladeLen, (p.x - wm.x) * ux + (p.y - wm.y) * uy)
                    );
                    const cx = wm.x + ux * proj;
                    const cy = wm.y + uy * proj;
                    const dist = Math.hypot(p.x - cx, p.y - cy);
                    if (dist < BALL_R + 7 && dist > 0.01) {
                      const nx = (p.x - cx) / dist;
                      const ny = (p.y - cy) / dist;
                      p.x = cx + nx * (BALL_R + 8);
                      p.y = cy + ny * (BALL_R + 8);
                      p.vx = nx * 245;
                      p.vy = ny * 245;
                      soundEngine.playBallClack(0.6);
                    }
                  }
                }
              }

              const inWater = c.water.some((w) => inEllipse(p.x, p.y, w));
              if (inWater) {
                soundEngine.playFrogSplash();
                spawnBurst(p.x, p.y, '#38BDF8', 14);
                p.x = p.safeX;
                p.y = p.safeY;
                p.vx = 0;
                p.vy = 0;
                addCallout(p.x, p.y - 20, 'WATER HAZARD!', '#7DD3FC');
              }

              p.trail.push({ x: p.x, y: p.y });
              if (p.trail.length > 9) p.trail.shift();

              const distCup = Math.hypot(p.x - c.cupX, p.y - c.cupY);
              if (distCup < CUP_R && Math.hypot(p.vx, p.vy) < 540) {
                p.sunk = true;
                p.vx = 0;
                p.vy = 0;
                p.holesSunk += 1;
                const isHio = p.strokes === 1;
                if (isHio) p.holeInOnes += 1;
                const firstBonus = !firstInClaimed ? 15 : 0;
                firstInClaimed = true;
                const shotBonus = (MAX_SHOTS_PER_HOLE - p.strokes) * 8;
                const pts = (45 + firstBonus + shotBonus + (isHio ? 20 : 0)) * mult;
                p.score += pts;

                soundEngine.playMiniGolfCup();
                spawnBurst(c.cupX, c.cupY, p.color, 26);
                addCallout(
                  c.cupX,
                  c.cupY - 36,
                  isHio ? `+${pts} HOLE IN ONE!` : `+${pts} SUNK!`,
                  '#FEF08A'
                );

                if (holeResetTimer <= 0) {
                  holeResetTimer = players.every((pl) => pl.sunk || pl.outOfShots) ? 0.85 : 2.0;
                }
                syncHud();
              }
            }
          });

          if (holeResetTimer <= 0 && players.every((pl) => pl.sunk || pl.outOfShots)) {
            holeResetTimer = 0.85;
          } else if (holeResetTimer > 0.75 && players.every((pl) => pl.sunk || pl.outOfShots)) {
            holeResetTimer = 0.75;
          }

          hudSyncTimer += dt;
          if (hudSyncTimer >= 0.14) {
            hudSyncTimer = 0;
            setTimeLeft(Math.ceil(remaining));
            syncHud();
          }

          if (remaining <= 0) {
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
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('pointermove', onCanvasPointerMove);
      window.removeEventListener('pointerup', onCanvasPointerUp);
      window.removeEventListener('pointercancel', onCanvasPointerUp);
    };
  }, [ARENA_H, ARENA_W, isPortrait, matchSeed, onMatchComplete, playerCount, selectedMode]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    padHeldRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = {
      x: Math.max(-1, Math.min(1, (e.clientX - origin.x) / 40)),
      y: Math.max(-1, Math.min(1, (e.clientY - origin.y) / 40)),
    };
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padHeldRef.current[slotId] = false;
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
    const code = slotId === 1 ? 'Space' : slotId === 2 ? 'Enter' : slotId === 3 ? 'KeyU' : 'KeyR';
    window.dispatchEvent(new KeyboardEvent('keyup', { code }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const shotsLeft = Math.max(0, MAX_SHOTS_PER_HOLE - hud.strokes);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} aim and putt`}
        style={{
          ...(pressed
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 36px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          opacity: hud.sunk || hud.outOfShots ? 0.55 : 1,
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Flag className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <div className="font-mono text-[11px] sm:text-xs font-extrabold tabular-nums opacity-95">
          {hud.score} pts · {shotsLeft}/3
        </div>
        <span className="text-[10px] sm:text-[11px] font-bold opacity-90 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {hud.sunk ? 'Sunk!' : hud.outOfShots ? 'Wait' : 'Putt!'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Mini Golf"
        subtitle="3 Shots per stage · Curved switchbacks, rolling hills & bank bounce sights!"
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
              {timeLeft}s · S{holeIdxDisplay}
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
                {p.holeInOnes > 0 && <Flame className="h-3 w-3 text-amber-300" />}
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(16,185,129,0.85)]">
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
          gameTitle="Mini Golf"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Mini Golf"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
