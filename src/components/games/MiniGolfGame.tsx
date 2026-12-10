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

interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface CourseSpec {
  name: string;
  teeX: number;
  teeY: number;
  cupX: number;
  cupY: number;
  bounds: RectBox;
  walls: RectBox[];
  sand: RectBox[];
  water: RectBox[];
  windmill?: { x: number; y: number; bladeLen: number; speed: number };
}

interface GolferBall {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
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
  sunk: boolean;
  score: number;
  holesSunk: number;
  holeInOnes: number;
  trail: Array<{ x: number; y: number }>;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 55;
const BALL_R = 16;
const CUP_R = 23;

const COURSES: CourseSpec[] = [
  {
    name: 'Windmill Alley',
    teeX: 195,
    teeY: 300,
    cupX: 845,
    cupY: 300,
    bounds: { x: 110, y: 120, w: 820, h: 360 },
    walls: [
      { x: 420, y: 120, w: 28, h: 120 },
      { x: 420, y: 360, w: 28, h: 120 },
    ],
    sand: [{ x: 560, y: 155, w: 120, h: 90 }],
    water: [{ x: 560, y: 355, w: 120, h: 90 }],
    windmill: { x: 434, y: 300, bladeLen: 68, speed: 1.9 },
  },
  {
    name: 'Lagoon Switchback',
    teeX: 195,
    teeY: 410,
    cupX: 845,
    cupY: 190,
    bounds: { x: 110, y: 120, w: 820, h: 360 },
    walls: [
      { x: 350, y: 245, w: 28, h: 235 },
      { x: 660, y: 120, w: 28, h: 235 },
    ],
    sand: [{ x: 440, y: 155, w: 150, h: 80 }],
    water: [{ x: 440, y: 360, w: 150, h: 85 }],
  },
  {
    name: 'Emerald Pinball',
    teeX: 190,
    teeY: 300,
    cupX: 855,
    cupY: 300,
    bounds: { x: 110, y: 120, w: 820, h: 360 },
    walls: [
      { x: 360, y: 240, w: 30, h: 120 },
      { x: 625, y: 175, w: 30, h: 85 },
      { x: 625, y: 340, w: 30, h: 85 },
    ],
    sand: [{ x: 465, y: 145, w: 95, h: 90 }],
    water: [{ x: 465, y: 365, w: 95, h: 90 }],
    windmill: { x: 520, y: 300, bladeLen: 64, speed: -2.4 },
  },
];

export const MiniGolfGame: React.FC<ActiveGameProps> = ({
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

    let holeIndex = 0;
    let holeResetTimer = 0;
    let firstInClaimed = false;

    const total = playerCount === 1 ? 2 : playerCount;
    const course0 = COURSES[0];

    const players: GolferBall[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const offsetY = (idx - (total - 1) / 2) * 32;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: course0.teeX,
        y: course0.teeY + offsetY,
        vx: 0,
        vy: 0,
        safeX: course0.teeX,
        safeY: course0.teeY + offsetY,
        aimAngle: 0,
        charging: false,
        charge: 0,
        strokes: 0,
        sunk: false,
        score: 0,
        holesSunk: 0,
        holeInOnes: 0,
        trail: [],
      };
    });

    let aiWaitTimer = 0.7;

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
      setHoleIdxDisplay(holeIndex + 1);
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 210;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.45 + Math.random() * 0.4,
          size: 3 + Math.random() * 4,
        });
      }
    };

    const loadCourse = (nextIdx: number) => {
      holeIndex = nextIdx % COURSES.length;
      const c = COURSES[holeIndex];
      firstInClaimed = false;
      holeResetTimer = 0;
      players.forEach((p, idx) => {
        const offsetY = (idx - (total - 1) / 2) * 32;
        p.x = c.teeX;
        p.y = c.teeY + offsetY;
        p.vx = 0;
        p.vy = 0;
        p.safeX = p.x;
        p.safeY = p.y;
        p.aimAngle = Math.atan2(c.cupY - p.y, c.cupX - p.x);
        p.charging = false;
        p.charge = 0;
        p.strokes = 0;
        p.sunk = false;
        p.trail = [];
      });
      aiWaitTimer = 0.65;
      syncHud();
    };

    const releasePutt = (p: GolferBall) => {
      if (!p.charging || p.sunk) return;
      p.charging = false;
      const power = 210 + p.charge * 640;
      p.safeX = p.x;
      p.safeY = p.y;
      p.vx = Math.cos(p.aimAngle) * power;
      p.vy = Math.sin(p.aimAngle) * power;
      p.strokes += 1;
      p.charge = 0;
      soundEngine.playMiniGolfPutt();
    };

    const keyDown = (e: KeyboardEvent) => {
      keysHeldRef.current.add(e.code);
      if (e.repeat || isPausedRef.current || finished || countdownTimer > 0) return;
      const triggerCharge = (slotId: 1 | 2 | 3 | 4) => {
        const p = players.find((pl) => pl.id === slotId && !pl.isAi);
        if (p && !p.sunk && Math.hypot(p.vx, p.vy) < 12) {
          p.charging = true;
          p.charge = 0.12;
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
      if (!p1 || p1.sunk || Math.hypot(p1.vx, p1.vy) > 15) return;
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
      // Slingshot drag back OR direct aim
      const dx = p1.x - pt.x;
      const dy = p1.y - pt.y;
      const d = Math.hypot(dx, dy);
      if (d > 8) {
        p1.aimAngle = Math.atan2(dy, dx);
        p1.charge = Math.max(0.12, Math.min(1, d / 130));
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

    const collideRect = (p: GolferBall, box: RectBox) => {
      const closestX = Math.max(box.x, Math.min(p.x, box.x + box.w));
      const closestY = Math.max(box.y, Math.min(p.y, box.y + box.h));
      const dx = p.x - closestX;
      const dy = p.y - closestY;
      const dist = Math.hypot(dx, dy);
      if (dist < BALL_R && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        p.x = closestX + nx * BALL_R;
        p.y = closestY + ny * BALL_R;
        const dot = p.vx * nx + p.vy * ny;
        if (dot < 0) {
          p.vx = (p.vx - 2 * dot * nx) * 0.85;
          p.vy = (p.vy - 2 * dot * ny) * 0.85;
          soundEngine.playBallClack(0.45);
        }
      }
    };

    const renderScene = () => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#041410');
      const c = COURSES[holeIndex];

      // Lush tropical course surround
      const bgRadius = Math.max(stage.visibleW, stage.visibleH) * 0.68;
      const bg = ctx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, 120, ARENA_W / 2, ARENA_H / 2, bgRadius);
      bg.addColorStop(0, '#064E3B');
      bg.addColorStop(0.65, '#022C22');
      bg.addColorStop(1, '#041410');
      ctx.fillStyle = bg;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Mahogany wood course outer frame
      ctx.save();
      ctx.fillStyle = '#451A03';
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = 30;
      ctx.beginPath();
      ctx.roundRect(c.bounds.x - 18, c.bounds.y - 18, c.bounds.w + 36, c.bounds.h + 36, 22);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(c.bounds.x - 14, c.bounds.y - 14, c.bounds.w + 28, c.bounds.h + 28, 19);
      ctx.stroke();

      // Contoured mowed emerald turf stripes
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(c.bounds.x, c.bounds.y, c.bounds.w, c.bounds.h, 12);
      ctx.clip();

      for (let x = c.bounds.x, i = 0; x < c.bounds.x + c.bounds.w; x += 48, i++) {
        ctx.fillStyle = i % 2 === 0 ? '#16A34A' : '#15803D';
        ctx.fillRect(x, c.bounds.y, 48, c.bounds.h);
      }

      // Sand bunkers
      for (const s of c.sand) {
        const sandGrad = ctx.createRadialGradient(
          s.x + s.w / 2,
          s.y + s.h / 2,
          8,
          s.x + s.w / 2,
          s.y + s.h / 2,
          s.w * 0.7
        );
        sandGrad.addColorStop(0, '#FEF3C7');
        sandGrad.addColorStop(1, '#D97706');
        ctx.fillStyle = sandGrad;
        ctx.beginPath();
        ctx.roundRect(s.x, s.y, s.w, s.h, 24);
        ctx.fill();
        ctx.strokeStyle = '#92400E';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Water hazards with animated ripples
      for (const w of c.water) {
        const waterGrad = ctx.createLinearGradient(w.x, w.y, w.x + w.w, w.y + w.h);
        waterGrad.addColorStop(0, '#0284C7');
        waterGrad.addColorStop(1, '#0369A1');
        ctx.fillStyle = waterGrad;
        ctx.beginPath();
        ctx.roundRect(w.x, w.y, w.w, w.h, 24);
        ctx.fill();
        ctx.strokeStyle = '#7DD3FC';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.strokeStyle = 'rgba(224, 242, 254, 0.35)';
        ctx.lineWidth = 1.5;
        const rPulse = 14 + ((elapsed * 18) % 24);
        ctx.beginPath();
        ctx.ellipse(w.x + w.w / 2, w.y + w.h / 2, rPulse, rPulse * 0.6, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Wooden rail walls
      for (const wall of c.walls) {
        const wg = ctx.createLinearGradient(wall.x, wall.y, wall.x + wall.w, wall.y + wall.h);
        wg.addColorStop(0, '#F59E0B');
        wg.addColorStop(1, '#78350F');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.roundRect(wall.x, wall.y, wall.w, wall.h, 8);
        ctx.fill();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Cup + Glowing Ring + Flag
      const cupGlow = ctx.createRadialGradient(c.cupX, c.cupY, 4, c.cupX, c.cupY, 34);
      cupGlow.addColorStop(0, 'rgba(134, 239, 172, 0.65)');
      cupGlow.addColorStop(1, 'rgba(134, 239, 172, 0)');
      ctx.fillStyle = cupGlow;
      ctx.beginPath();
      ctx.arc(c.cupX, c.cupY, 34, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090D16';
      ctx.beginPath();
      ctx.arc(c.cupX, c.cupY, CUP_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Spinning Windmill Blades
      if (c.windmill) {
        const wm = c.windmill;
        const ang = elapsed * wm.speed;
        ctx.save();
        ctx.translate(wm.x, wm.y);
        ctx.rotate(ang);
        ctx.fillStyle = '#FDE047';
        ctx.strokeStyle = '#92400E';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-7, -wm.bladeLen, 14, wm.bladeLen * 2, 6);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(-wm.bladeLen, -7, wm.bladeLen * 2, 14, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();

      // Flagpole on cup
      ctx.save();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(c.cupX, c.cupY);
      ctx.lineTo(c.cupX, c.cupY - 66);
      ctx.stroke();
      const wave = Math.sin(elapsed * 5) * 3;
      ctx.fillStyle = '#FF3B5C';
      ctx.beginPath();
      ctx.moveTo(c.cupX, c.cupY - 66);
      ctx.lineTo(c.cupX + 34, c.cupY - 56 + wave);
      ctx.lineTo(c.cupX, c.cupY - 46);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Hole title pill
      ctx.save();
      ctx.fillStyle = 'rgba(9, 24, 18, 0.85)';
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(ARENA_W / 2 - 145, c.bounds.y - 54, 290, 26, 13);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`Hole ${holeIndex + 1} · ${c.name}`, ARENA_W / 2, c.bounds.y - 41);
      ctx.restore();

      // Golf balls, trails, aim guides
      for (const p of players) {
        if (p.sunk) continue;

        if (p.trail.length > 1) {
          for (let i = 0; i < p.trail.length - 1; i++) {
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = ((i + 1) / p.trail.length) * 0.45;
            ctx.lineWidth = 3 + i * 0.8;
            ctx.beginPath();
            ctx.moveTo(p.trail[i].x, p.trail[i].y);
            ctx.lineTo(p.trail[i + 1].x, p.trail[i + 1].y);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        }

        const speed = Math.hypot(p.vx, p.vy);
        if (speed < 12 && !p.isAi) {
          // Dotted aim guide
          const guideLen = 44 + (p.charging ? p.charge * 95 : 22);
          ctx.save();
          ctx.strokeStyle = p.charging ? '#FDE047' : p.color;
          ctx.lineWidth = 3;
          ctx.setLineDash([6, 5]);
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + Math.cos(p.aimAngle) * guideLen, p.y + Math.sin(p.aimAngle) * guideLen);
          ctx.stroke();
          ctx.setLineDash([]);

          if (p.charging) {
            ctx.fillStyle = 'rgba(0,0,0,0.65)';
            ctx.fillRect(p.x - 24, p.y + 18, 48, 7);
            ctx.fillStyle = p.charge > 0.78 ? '#EF4444' : '#4ADE80';
            ctx.fillRect(p.x - 23, p.y + 19, 46 * p.charge, 5);
          }
          ctx.restore();
        }

        // Shadow & dimpled golf ball
        ctx.fillStyle = 'rgba(0,0,0,0.38)';
        ctx.beginPath();
        ctx.arc(p.x + 2, p.y + 4, BALL_R, 0, Math.PI * 2);
        ctx.fill();

        const bgGrad = ctx.createRadialGradient(p.x - 4, p.y - 4, 2, p.x, p.y, BALL_R);
        bgGrad.addColorStop(0, '#FFFFFF');
        bgGrad.addColorStop(0.75, '#E2E8F0');
        bgGrad.addColorStop(1, '#94A3B8');
        ctx.fillStyle = bgGrad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, BALL_R, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, p.x, p.y - 22);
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
        ctx.fillStyle = co.color;
        ctx.font = '900 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 8;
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
        subline = `${topScore} pts · ${winners[0].holesSunk} holes sunk`;
      }

      const totalCups = players.reduce((acc, p) => acc + p.holesSunk, 0);
      const totalHio = players.reduce((acc, p) => acc + p.holeInOnes, 0);
      const totalStrokes = players.reduce((acc, p) => acc + p.strokes, 0);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Cups Sunk: ${totalCups}`,
          `Hole-in-Ones: ${totalHio}`,
          `Total Putts: ${totalStrokes}`,
        ],
        winningHumanIds,
        entries,
      };
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        elapsed += dt;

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
            setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          const isFinalTen = remaining <= 10;
          const mult = isFinalTen ? 2 : 1;
          const c = COURSES[holeIndex];

          if (holeResetTimer > 0) {
            holeResetTimer -= dt;
            if (holeResetTimer <= 0) {
              loadCourse(holeIndex + 1);
            }
          }

          const keys = keysHeldRef.current;

          players.forEach((p) => {
            if (p.sunk) return;

            const speed = Math.hypot(p.vx, p.vy);
            if (speed < 12) {
              p.vx = 0;
              p.vy = 0;

              if (p.isAi) {
                aiWaitTimer -= dt;
                if (aiWaitTimer <= 0) {
                  aiWaitTimer = 1.1;
                  // Aim smartly around center obstacles toward cup
                  let targetX = c.cupX;
                  let targetY = c.cupY;
                  if (c.windmill && p.x < c.windmill.x - 10) {
                    targetX = c.windmill.x;
                    targetY = p.y < c.bounds.y + c.bounds.h / 2 ? c.bounds.y + 65 : c.bounds.y + c.bounds.h - 65;
                  }
                  const d = Math.hypot(targetX - p.x, targetY - p.y);
                  p.aimAngle = Math.atan2(targetY - p.y, targetX - p.x) + (Math.random() - 0.5) * 0.14;
                  p.charge = Math.max(0.28, Math.min(0.88, d / 720));
                  p.charging = true;
                  releasePutt(p);
                }
              } else {
                // Aim steering from pad or keyboard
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

                if (padHeldRef.current[p.id]) {
                  if (!p.charging) {
                    p.charging = true;
                    p.charge = 0.14;
                  }
                }

                if (p.charging && !canvasAimRef.current?.active) {
                  p.charge = Math.min(1, p.charge + dt * 1.15);
                  if (p.charge >= 1) p.charge = 0.2;
                }
              }
            } else {
              // Rolling physics
              p.x += p.vx * dt;
              p.y += p.vy * dt;

              // Friction (extra heavy in sand traps)
              const inSand = c.sand.some(
                (s) => p.x > s.x && p.x < s.x + s.w && p.y > s.y && p.y < s.y + s.h
              );
              const drag = Math.pow(inSand ? 0.12 : 0.42, dt);
              p.vx *= drag;
              p.vy *= drag;

              // Outer wooden bounds
              if (p.x - BALL_R < c.bounds.x) {
                p.x = c.bounds.x + BALL_R;
                p.vx = Math.abs(p.vx) * 0.85;
                soundEngine.playBallClack(0.4);
              } else if (p.x + BALL_R > c.bounds.x + c.bounds.w) {
                p.x = c.bounds.x + c.bounds.w - BALL_R;
                p.vx = -Math.abs(p.vx) * 0.85;
                soundEngine.playBallClack(0.4);
              }
              if (p.y - BALL_R < c.bounds.y) {
                p.y = c.bounds.y + BALL_R;
                p.vy = Math.abs(p.vy) * 0.85;
                soundEngine.playBallClack(0.4);
              } else if (p.y + BALL_R > c.bounds.y + c.bounds.h) {
                p.y = c.bounds.y + c.bounds.h - BALL_R;
                p.vy = -Math.abs(p.vy) * 0.85;
                soundEngine.playBallClack(0.4);
              }

              // Internal rail walls
              for (const w of c.walls) collideRect(p, w);

              // Windmill blade collision
              if (c.windmill) {
                const wm = c.windmill;
                const d = Math.hypot(p.x - wm.x, p.y - wm.y);
                if (d < wm.bladeLen + BALL_R) {
                  const ang = elapsed * wm.speed;
                  for (const bladeAng of [ang, ang + Math.PI / 2]) {
                    const ux = Math.cos(bladeAng);
                    const uy = Math.sin(bladeAng);
                    const proj = Math.max(-wm.bladeLen, Math.min(wm.bladeLen, (p.x - wm.x) * ux + (p.y - wm.y) * uy));
                    const cx = wm.x + ux * proj;
                    const cy = wm.y + uy * proj;
                    const dist = Math.hypot(p.x - cx, p.y - cy);
                    if (dist < BALL_R + 7 && dist > 0.01) {
                      const nx = (p.x - cx) / dist;
                      const ny = (p.y - cy) / dist;
                      p.x = cx + nx * (BALL_R + 8);
                      p.y = cy + ny * (BALL_R + 8);
                      p.vx = nx * 240;
                      p.vy = ny * 240;
                      soundEngine.playBallClack(0.6);
                    }
                  }
                }
              }

              // Water hazard splash reset
              const inWater = c.water.some(
                (w) => p.x > w.x + 6 && p.x < w.x + w.w - 6 && p.y > w.y + 6 && p.y < w.y + w.h - 6
              );
              if (inWater) {
                soundEngine.playFrogSplash();
                spawnBurst(p.x, p.y, '#38BDF8', 14);
                p.x = p.safeX;
                p.y = p.safeY;
                p.vx = 0;
                p.vy = 0;
                callouts.push({
                  x: p.x,
                  y: p.y - 20,
                  text: 'WATER RESET!',
                  color: '#7DD3FC',
                  life: 0.85,
                });
              }

              p.trail.push({ x: p.x, y: p.y });
              if (p.trail.length > 9) p.trail.shift();

              // Check cup sink
              const distCup = Math.hypot(p.x - c.cupX, p.y - c.cupY);
              if (distCup < CUP_R && Math.hypot(p.vx, p.vy) < 480) {
                p.sunk = true;
                p.vx = 0;
                p.vy = 0;
                p.holesSunk += 1;
                const isHio = p.strokes === 1;
                if (isHio) p.holeInOnes += 1;
                const firstBonus = !firstInClaimed ? 15 : 0;
                firstInClaimed = true;
                const pts = (45 + firstBonus + (isHio ? 20 : 0)) * mult;
                p.score += pts;

                soundEngine.playMiniGolfCup();
                spawnBurst(c.cupX, c.cupY, p.color, 26);
                callouts.push({
                  x: c.cupX,
                  y: c.cupY - 34,
                  text: isHio ? `+${pts} HOLE IN ONE!` : `+${pts} SUNK!`,
                  color: '#FEF08A',
                  life: 1.2,
                });

                if (holeResetTimer <= 0) {
                  holeResetTimer = players.every((pl) => pl.sunk) ? 0.85 : 2.1;
                } else if (players.every((pl) => pl.sunk)) {
                  holeResetTimer = Math.min(holeResetTimer, 0.75);
                }
                syncHud();
              }
            }
          });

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
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('pointermove', onCanvasPointerMove);
      window.removeEventListener('pointerup', onCanvasPointerUp);
      window.removeEventListener('pointercancel', onCanvasPointerUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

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
    // Trigger keyup simulation for pad release putt
    const code = slotId === 1 ? 'Space' : slotId === 2 ? 'Enter' : slotId === 3 ? 'KeyU' : 'KeyR';
    window.dispatchEvent(new KeyboardEvent('keyup', { code }));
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
        aria-label={`${slot.label} aim and putt`}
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
          <Flag className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          Putt!
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Mini Golf"
        subtitle="Drag pad / keys to aim · Hold & release corner / Space (or drag ball in 1P) to Putt!"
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
              {timeLeft}s · H{holeIdxDisplay}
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
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(16,185,129,0.85)]">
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
