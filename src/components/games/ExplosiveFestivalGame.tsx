import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Sparkles, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface PyroPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  fireCooldown: number;
  stunTimer: number;
  score: number;
  combo: number;
  maxCombo: number;
  hitsLanded: number;
  lanternsLit: number;
  trail: Array<{ x: number; y: number }>;
}

interface FestivalRocket {
  ownerId: number;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  distLeft: number;
}

interface FireworkBlast {
  ownerId: number;
  x: number;
  y: number;
  color: string;
  radius: number;
  life: number;
  maxLife: number;
  hitIds: Set<number>;
}

interface SkyLantern {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bobPhase: number;
  color: string;
}

interface PetalFX {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
}

interface SparkFX {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  size: number;
  star: boolean;
}

interface FloatScore {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  scale: number;
}

const ARENA_W = 880;
const ARENA_H = 560;
const MATCH_DURATION = 48;
const FEVER_THRESHOLD = 10;
const PLAZA_L = 38;
const PLAZA_R = ARENA_W - 38;
const PLAZA_T = 38;
const PLAZA_B = ARENA_H - 38;

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 8;
  let padTop = 6;
  let padBot = cssW >= 640 ? 110 : 100;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 224);
    const wingH = Math.max(1, cssH - 12);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 108 : 98;
    const bandW = Math.max(1, cssW - 16);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 320 && sWing >= sBand) {
      padSide = cssW >= 640 ? 112 : 102;
      padTop = 6;
      padBot = 6;
    } else {
      padSide = 8;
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

function traceCourtyardPath(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number,
  bevel: number
) {
  ctx.beginPath();
  ctx.moveTo(left + bevel, top);
  ctx.lineTo(right - bevel, top);
  ctx.quadraticCurveTo(right, top, right, top + bevel);
  ctx.lineTo(right, bottom - bevel);
  ctx.quadraticCurveTo(right, bottom, right - bevel, bottom);
  ctx.lineTo(left + bevel, bottom);
  ctx.quadraticCurveTo(left, bottom, left, bottom - bevel);
  ctx.lineTo(left, top + bevel);
  ctx.quadraticCurveTo(left, top, left + bevel, top);
  ctx.closePath();
}

export const ExplosiveFestivalGame: React.FC<ActiveGameProps> = ({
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
  const [isFeverHud, setIsFeverHud] = useState(false);
  const [hudPlayers, setHudPlayers] = useState<PyroPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padFireQueueRef = useRef<Record<number, boolean>>({});
  const canvasPointerRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: ARENA_W / 2,
    y: ARENA_H / 2,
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
    const spawns = [
      { x: 200, y: 410, face: -0.6 },
      { x: 680, y: 150, face: 2.5 },
      { x: 200, y: 150, face: 0.6 },
      { x: 680, y: 410, face: -2.5 },
    ];

    const isTeammate = (aId: number, bId: number) =>
      selectedMode === '2v2' && aId % 2 === bId % 2;

    const players: PyroPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const sp = spawns[idx % spawns.length];
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        facing: sp.face,
        fireCooldown: 0,
        stunTimer: 0,
        score: 0,
        combo: 0,
        maxCombo: 1,
        hitsLanded: 0,
        lanternsLit: 0,
        trail: [],
      };
    });

    const rockets: FestivalRocket[] = [];
    const blasts: FireworkBlast[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; maxR: number; color: string; life: number }> = [];
    const lanterns: SkyLantern[] = [];
    const sparks: SparkFX[] = [];
    const floats: FloatScore[] = [];
    const petals: PetalFX[] = Array.from({ length: 26 }, () => ({
      x: Math.random() * ARENA_W,
      y: Math.random() * ARENA_H,
      vx: -18 - Math.random() * 20,
      vy: 16 + Math.random() * 22,
      rot: Math.random() * Math.PI * 2,
    }));

    let lanternIdSeq = 1;
    let lanternSpawnTimer = 0.5;
    let countdownTimer = 1.65;
    let lastCountMark = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let feverTriggered = false;
    let screenShake = 0;
    let finished = false;
    let hudSync = 0;
    let countdownClearTimer: number | null = null;

    const spawnLantern = () => {
      if (lanterns.length >= 14) lanterns.shift();
      const cols = ['#FACC15', '#FB7185', '#38BDF8', '#A78BFA'];
      lanterns.push({
        id: lanternIdSeq++,
        x: PLAZA_L + 56 + Math.random() * (PLAZA_R - PLAZA_L - 112),
        y: PLAZA_T + 48 + Math.random() * (PLAZA_B - PLAZA_T - 96),
        vx: (Math.random() - 0.5) * 48,
        vy: (Math.random() - 0.5) * 40,
        bobPhase: Math.random() * Math.PI * 2,
        color: cols[Math.floor(Math.random() * cols.length)],
      });
    };

    for (let i = 0; i < 6; i++) spawnLantern();

    const spawnSparks = (x: number, y: number, color: string, count = 20, withStars = true) => {
      const palette = [color, '#FDE047', '#FFFFFF'];
      for (let i = 0; i < count; i++) {
        if (sparks.length >= 110) sparks.shift();
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.35;
        const spd = 80 + Math.random() * 235;
        const life = 0.45 + Math.random() * 0.32;
        sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color: palette[i % palette.length],
          life,
          maxLife: life,
          size: 3 + Math.random() * 3.8,
          star: withStars && i % 2 === 0,
        });
      }
    };

    const spawnRing = (x: number, y: number, color: string, maxR = 112) => {
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({ x, y, r: 14, maxR, color, life: 0.38 });
    };

    const spawnFloat = (x: number, y: number, text: string, color: string, scale = 1.08) => {
      if (floats.length >= 16) floats.shift();
      floats.push({ x, y, text, color, life: 0.95, scale });
    };

    const detonateRocket = (x: number, y: number, ownerId: number, color: string) => {
      soundEngine.playFestivalBoom();
      screenShake = Math.max(screenShake, 0.28);
      spawnSparks(x, y, color, 28, true);
      spawnRing(x, y, '#FDE047', 112);
      if (blasts.length >= 20) blasts.shift();
      blasts.push({
        ownerId,
        x,
        y,
        color,
        radius: 88,
        life: 0.44,
        maxLife: 0.44,
        hitIds: new Set(),
      });
    };

    setHudPlayers([...players]);
    setTimeLeft(MATCH_DURATION);
    soundEngine.playCountdownTick(false);

    const keyDown = (e: KeyboardEvent) => {
      const low = e.key.toLowerCase();
      if ((low === 'escape' || low === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      keysHeldRef.current.add(low);
      keysHeldRef.current.add(e.code);
      if (e.key === ' ') {
        e.preventDefault();
        padFireQueueRef.current[1] = true;
      } else if (e.key === 'Enter') {
        e.preventDefault();
        padFireQueueRef.current[2] = true;
      } else if (low === 'u') {
        padFireQueueRef.current[3] = true;
      } else if (e.code === 'Numpad0' || low === 'r') {
        padFireQueueRef.current[4] = true;
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
      keysHeldRef.current.delete(e.code);
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    const getSteer = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      const p = padSteerRef.current[id] ?? { x: 0, y: 0 };
      let x = p.x;
      let y = p.y;
      if (id === 1) {
        if (k.has('a')) x -= 1;
        if (k.has('d')) x += 1;
        if (k.has('w')) y -= 1;
        if (k.has('s')) y += 1;
        if (playerCount === 1 && canvasPointerRef.current.active) {
          const p1 = players[0];
          const dx = canvasPointerRef.current.x - p1.x;
          const dy = canvasPointerRef.current.y - p1.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 14) {
            x += dx / dist;
            y += dy / dist;
          }
        }
      } else if (id === 2) {
        if (k.has('arrowleft')) x -= 1;
        if (k.has('arrowright')) x += 1;
        if (k.has('arrowup')) y -= 1;
        if (k.has('arrowdown')) y += 1;
      } else if (id === 3) {
        if (k.has('j')) x -= 1;
        if (k.has('l')) x += 1;
        if (k.has('i')) y -= 1;
        if (k.has('k')) y += 1;
      } else {
        if (k.has('Numpad4')) x -= 1;
        if (k.has('Numpad6')) x += 1;
        if (k.has('Numpad8')) y -= 1;
        if (k.has('Numpad2')) y += 1;
      }
      const mag = Math.hypot(x, y);
      if (mag > 1) {
        x /= mag;
        y /= mag;
      }
      return { x, y };
    };

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      let winningHumanIds: (1 | 2 | 3 | 4)[] = [];
      let headline = '';
      let subline = 'Grand Festival Finale!';

      if (selectedMode === '2v2') {
        const teamA = (players[0]?.score ?? 0) + (players[2]?.score ?? 0);
        const teamB = (players[1]?.score ?? 0) + (players[3]?.score ?? 0);
        const aWins = teamA >= teamB;
        headline = aWins ? 'Team Red (P1 + P3) Wins!' : 'Team Blue (P2 + P4) Wins!';
        winningHumanIds = aWins ? [1, 3] : [2, 4];
        subline = `Team Firework Score: ${teamA} vs ${teamB}`;
      } else {
        const ranked = [...players].sort((a, b) => b.score - a.score);
        const top = ranked[0];
        headline = `${top.name} Wins!`;
        winningHumanIds = players
          .filter((p) => !p.isAi && p.score === top.score)
          .map((p) => p.id);
        subline = `${top.hitsLanded} firework hits · ${top.lanternsLit} lanterns lit!`;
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

      const peakMult = Math.max(...players.map((p) => p.maxCombo), 1);
      const highlights = [
        `Pyro Ace: ${[...players].sort((a, b) => b.hitsLanded - a.hitsLanded)[0]?.name ?? 'P1'}`,
        `Lanterns Lit: ${players.reduce((s, p) => s + p.lanternsLit, 0)} · Peak x${peakMult}`,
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
      const finale = remaining <= FEVER_THRESHOLD && countdownTimer <= 0;
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#0B0615';
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      ctx.fill();

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scaleView, scaleView);
      if (screenShake > 0) {
        const mag = screenShake * 11;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      const vl = -offsetX / scaleView - 40;
      const vt = -offsetY / scaleView - 40;
      const vr = (cssW - offsetX) / scaleView + 40;
      const vb = (cssH - offsetY) / scaleView + 40;

      // Moonlit Lantern Festival Sky & Courtyard edge-to-edge (zero fillRect!)
      const bg = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        40,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(vr - vl, vb - vt) * 0.68
      );
      bg.addColorStop(0, finale ? '#4C1D4B' : '#2E1338');
      bg.addColorStop(0.55, '#1B0C29');
      bg.addColorStop(1, '#0B0615');
      ctx.fillStyle = bg;
      tracePolygonPath(ctx, vl, vt, vr, vb);
      ctx.fill();

      // Shaded Stone Courtyard Platform (zero roundRect!)
      const courtGrad = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        30,
        ARENA_W / 2,
        ARENA_H / 2,
        460
      );
      courtGrad.addColorStop(0, '#3B194D');
      courtGrad.addColorStop(1, '#1A0B26');
      ctx.fillStyle = courtGrad;
      traceCourtyardPath(ctx, PLAZA_L, PLAZA_T, PLAZA_R, PLAZA_B, 34);
      ctx.fill();

      // Plaza Concentric Paver Rings & Golden Star Emblem
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.16)';
      ctx.lineWidth = 2.5;
      for (const r of [78, 154, 224]) {
        ctx.beginPath();
        ctx.arc(ARENA_W / 2, ARENA_H / 2, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Plaza Stone Border & Glowing Rim (zero roundRect!)
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 10;
      traceCourtyardPath(ctx, PLAZA_L, PLAZA_T, PLAZA_R, PLAZA_B, 34);
      ctx.stroke();

      ctx.strokeStyle = finale ? '#FACC15' : '#FB7185';
      ctx.lineWidth = 4.5;
      traceCourtyardPath(ctx, PLAZA_L, PLAZA_T, PLAZA_R, PLAZA_B, 34);
      ctx.stroke();

      if (finale) {
        ctx.save();
        ctx.font = '900 19px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        const fText = 'GRAND FINALE · 2X POINTS!';
        ctx.strokeText(fText, ARENA_W / 2, PLAZA_T + 28);
        ctx.fillStyle = '#FEF08A';
        ctx.fillText(fText, ARENA_W / 2, PLAZA_T + 28);
        ctx.restore();
      }

      // Drifting Sakura Petals
      ctx.fillStyle = 'rgba(253, 164, 175, 0.6)';
      for (const pt of petals) {
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.5, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Floating Glowing Paper Lanterns (zero roundRect!)
      for (const l of lanterns) {
        const by = l.y + Math.sin(l.bobPhase) * 4.5;
        ctx.save();
        ctx.translate(l.x, by);
        ctx.scale(1.52, 1.52);

        const lg = ctx.createRadialGradient(0, 0, 2, 0, 0, 38);
        lg.addColorStop(0, l.color);
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(0, 0, 38, 0, Math.PI * 2);
        ctx.fill();

        // Silky golden hanging tassel
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(0, 17);
        ctx.quadraticCurveTo(Math.sin(elapsed * 5 + l.id) * 3, 25, 0, 30);
        ctx.stroke();

        // Shaded glowing paper globe
        const globeGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, 18);
        globeGrad.addColorStop(0, '#FFFFFF');
        globeGrad.addColorStop(0.45, l.color);
        globeGrad.addColorStop(1, '#1E1B4B');
        ctx.fillStyle = globeGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 15, 19, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Ribbed lantern bands
        ctx.strokeStyle = 'rgba(255,255,255,0.42)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.5, 18.5, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Curved golden end caps (zero roundRect!)
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.8;
        for (const capY of [-19, 16]) {
          ctx.beginPath();
          ctx.ellipse(0, capY + 1.5, 8.5, 3, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      // Shockwaves
      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2.3);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Firework Starburst Blasts
      for (const b of blasts) {
        const prog = 1 - b.life / b.maxLife;
        const curR = b.radius * (0.35 + prog * 0.65);
        ctx.save();
        ctx.globalAlpha = Math.max(0, b.life / b.maxLife);
        const bgGrad = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, curR);
        bgGrad.addColorStop(0, '#FFFFFF');
        bgGrad.addColorStop(0.4, b.color);
        bgGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bgGrad;
        ctx.beginPath();
        ctx.arc(b.x, b.y, curR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(b.x, b.y, curR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Sculpted Bamboo Rockets in Flight (zero roundRect!)
      for (const r of rockets) {
        ctx.save();
        ctx.translate(r.x, r.y);
        ctx.rotate(Math.atan2(r.vy, r.vx));
        ctx.scale(1.56, 1.56);

        // Fiery flame plume
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.moveTo(-10, -5);
        ctx.quadraticCurveTo(-20, -2, -26 - Math.random() * 4, 0);
        ctx.quadraticCurveTo(-20, 2, -10, 5);
        ctx.closePath();
        ctx.fill();

        // Stabilizer tail fins
        ctx.fillStyle = '#F43F5E';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(-6, dir * 5);
          ctx.lineTo(-14, dir * 10);
          ctx.lineTo(-12, dir * 4);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Tapered curved rocket hull (zero roundRect!)
        const rGrad = ctx.createLinearGradient(0, -6, 0, 6);
        rGrad.addColorStop(0, '#FFFFFF');
        rGrad.addColorStop(0.45, r.color);
        rGrad.addColorStop(1, '#090514');
        ctx.fillStyle = rGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-12, -5.5);
        ctx.quadraticCurveTo(-2, -6.5, 8, -5.5);
        ctx.quadraticCurveTo(10, 0, 8, 5.5);
        ctx.quadraticCurveTo(-2, 6.5, -12, 5.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Cone nose
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.moveTo(7, -6.5);
        ctx.lineTo(19, 0);
        ctx.lineTo(7, 6.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Sprinter Motion Trails
      for (const p of players) {
        if (p.trail.length >= 2) {
          ctx.save();
          for (let i = 1; i < p.trail.length; i++) {
            const pt = p.trail[i];
            const prev = p.trail[i - 1];
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = (i / p.trail.length) * 0.28;
            ctx.lineWidth = 8 + (i / p.trail.length) * 14;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(pt.x, pt.y);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // Dragon-Mask Festival Heroes (bold 2.04x scale + sculpted horned hood & tunic!)
      for (const p of players) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(2.04, 2.04);

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.44)';
        ctx.beginPath();
        ctx.ellipse(0, 16, 22, 9, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(p.facing);

        // Fluttering Festive Headband Ribbons trailing behind
        const wave = Math.sin(elapsed * 12 + p.id) * 4;
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.8;
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(-14, dir * 5);
          ctx.quadraticCurveTo(-25, dir * 10 + wave, -34, dir * 4 - wave);
          ctx.quadraticCurveTo(-25, dir * 3, -15, dir * 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Armored Festival Tunic Shoulders
        const shoulderGrad = ctx.createLinearGradient(-12, -19, 10, 19);
        shoulderGrad.addColorStop(0, '#FFFFFF');
        shoulderGrad.addColorStop(0.35, p.color);
        shoulderGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = shoulderGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-11, -18);
        ctx.lineTo(5, -20);
        ctx.lineTo(12, -8);
        ctx.lineTo(12, 8);
        ctx.lineTo(5, 20);
        ctx.lineTo(-11, 18);
        ctx.quadraticCurveTo(-17, 0, -11, -18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Flared Dragon-Head Bamboo Sparkler Cannon
        const tubeGrad = ctx.createLinearGradient(6, 7, 6, 19);
        tubeGrad.addColorStop(0, '#FDE68A');
        tubeGrad.addColorStop(0.5, '#D97706');
        tubeGrad.addColorStop(1, '#78350F');
        ctx.fillStyle = tubeGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(4, 8);
        ctx.quadraticCurveTo(18, 7, 29, 8);
        ctx.lineTo(32, 13.5);
        ctx.lineTo(29, 19);
        ctx.quadraticCurveTo(18, 20, 4, 17);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Sparkler tip ember
        ctx.fillStyle = p.fireCooldown <= 0.1 ? '#FDE047' : '#94A3B8';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(29, 10);
        ctx.lineTo(36, 13.5);
        ctx.lineTo(29, 17);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Horned Dragon Festival Mask / Hood (Non-Circular!)
        const pg = ctx.createRadialGradient(-4, -5, 2, 2, 0, 20);
        pg.addColorStop(0, '#FFFFFF');
        pg.addColorStop(0.38, p.color);
        pg.addColorStop(1, '#090514');
        ctx.fillStyle = pg;
        ctx.strokeStyle = p.stunTimer > 0 ? '#FB7185' : '#090514';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(-14, -10);
        ctx.lineTo(-4, -16);
        ctx.lineTo(12, -12);
        ctx.lineTo(18, 0);
        ctx.lineTo(12, 12);
        ctx.lineTo(-4, 16);
        ctx.lineTo(-14, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Swept Golden Dragon Horns
        ctx.fillStyle = '#FACC15';
        ctx.lineWidth = 2;
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(-2, dir * 11);
          ctx.lineTo(-13, dir * 21);
          ctx.lineTo(5, dir * 13);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        // Fierce Glowing Festival Eyes
        ctx.fillStyle = '#FEF08A';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.4;
        for (const dir of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(5, dir * 3);
          ctx.lineTo(14, dir * 5);
          ctx.lineTo(11, dir * 9);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        ctx.restore();

        // Crisp Player Label + Multiplier
        const mult = Math.min(4, Math.max(1, p.combo + (p.combo > 0 ? 1 : 0)));
        ctx.save();
        ctx.font = '900 14.5px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4.5;
        const label = `${p.isAi ? 'AI' : `P${p.id}`} · ${p.score}${mult >= 2 ? ` · x${mult}` : ''}`;
        ctx.strokeText(label, p.x, p.y - 54);
        ctx.fillStyle = mult >= 2 ? '#FEF08A' : '#FFFFFF';
        ctx.fillText(label, p.x, p.y - 54);
        ctx.restore();
      }

      // Sparks & Floating Popups
      for (const sp of sparks) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, (sp.life / sp.maxLife) * 1.4));
        ctx.fillStyle = sp.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        if (sp.star) {
          for (let i = 0; i < 8; i++) {
            const rad = i % 2 === 0 ? sp.size * 1.4 : sp.size * 0.55;
            const ang = (i * Math.PI) / 4;
            if (i === 0) ctx.moveTo(sp.x + Math.cos(ang) * rad, sp.y + Math.sin(ang) * rad);
            else ctx.lineTo(sp.x + Math.cos(ang) * rad, sp.y + Math.sin(ang) * rad);
          }
          ctx.closePath();
        } else {
          ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      for (const fl of floats) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, fl.life * 1.3));
        ctx.translate(fl.x, fl.y);
        ctx.scale(fl.scale, fl.scale);
        ctx.font = '900 19px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(fl.text, 0, 0);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, 0, 0);
        ctx.restore();
      }

      ctx.restore();
    };

    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        elapsed += dt;
        if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 2.4);

        for (const pt of petals) {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.rot += dt * 1.4;
          if (pt.x < -10) pt.x = ARENA_W + 10;
          if (pt.y > ARENA_H + 10) pt.y = -10;
        }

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
            setCountdownText('IGNITE!');
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          const isFinalTen = remaining <= FEVER_THRESHOLD;
          const feverMult = isFinalTen ? 2 : 1;

          if (isFinalTen && !feverTriggered) {
            feverTriggered = true;
            setIsFeverHud(true);
            screenShake = 0.55;
            soundEngine.playFrenzyAlert();
            spawnRing(ARENA_W * 0.5, ARENA_H * 0.5, '#FACC15', 320);
            spawnFloat(ARENA_W * 0.5, ARENA_H * 0.36, 'GRAND FINALE · 2X!', '#FDE047', 1.38);
          }

          if (remaining <= 0) {
            setTimeLeft(0);
            finalizeMatch();
          }

          lanternSpawnTimer -= dt;
          if (lanternSpawnTimer <= 0 && lanterns.length < (isFinalTen ? 10 : 6)) {
            lanternSpawnTimer = isFinalTen ? 1.05 : 1.85;
            spawnLantern();
          }

          // Players Move & Fire Rockets
          for (const p of players) {
            p.fireCooldown = Math.max(0, p.fireCooldown - dt);
            p.stunTimer = Math.max(0, p.stunTimer - dt);

            if (p.stunTimer > 0) {
              p.vx *= 0.88;
              p.vy *= 0.88;
            } else {
              let sx = 0;
              let sy = 0;
              let wantsFire = false;

              if (p.isAi) {
                let tx = ARENA_W / 2;
                let ty = ARENA_H / 2;
                let bestD = Infinity;
                for (const other of players) {
                  if (other.id === p.id || isTeammate(p.id, other.id)) continue;
                  const d = Math.hypot(other.x - p.x, other.y - p.y);
                  if (d < bestD) {
                    bestD = d;
                    tx = other.x;
                    ty = other.y;
                  }
                }
                for (const l of lanterns) {
                  const d = Math.hypot(l.x - p.x, l.y - p.y) * 0.82;
                  if (d < bestD) {
                    bestD = d;
                    tx = l.x;
                    ty = l.y;
                  }
                }

                const ang = Math.atan2(ty - p.y, tx - p.x);
                sx = Math.cos(ang);
                sy = Math.sin(ang);

                for (const b of blasts) {
                  if (b.ownerId !== p.id && !isTeammate(p.id, b.ownerId) && Math.hypot(b.x - p.x, b.y - p.y) < 125) {
                    const away = Math.atan2(p.y - b.y, p.x - b.x);
                    sx += Math.cos(away) * 1.5;
                    sy += Math.sin(away) * 1.5;
                  }
                }

                if (p.fireCooldown <= 0 && bestD < 290) {
                  p.facing = ang;
                  wantsFire = true;
                }
              } else {
                const st = getSteer(p.id);
                sx = st.x;
                sy = st.y;
                if (padFireQueueRef.current[p.id]) {
                  padFireQueueRef.current[p.id] = false;
                  wantsFire = true;
                }
              }

              const mag = Math.hypot(sx, sy);
              if (mag > 0.05) {
                sx /= mag;
                sy /= mag;
                if (!p.isAi || !wantsFire) {
                  p.facing = Math.atan2(sy, sx);
                }
              }

              const spd = 265;
              p.vx += (sx * spd - p.vx) * Math.min(1, dt * 11);
              p.vy += (sy * spd - p.vy) * Math.min(1, dt * 11);

              if (wantsFire && p.fireCooldown <= 0) {
                p.fireCooldown = 0.52;
                soundEngine.playFestivalRocket();
                if (rockets.length >= 24) rockets.shift();
                rockets.push({
                  ownerId: p.id,
                  color: p.color,
                  x: p.x + Math.cos(p.facing) * 32,
                  y: p.y + Math.sin(p.facing) * 32,
                  vx: Math.cos(p.facing) * 530,
                  vy: Math.sin(p.facing) * 530,
                  distLeft: 265,
                });
              }
            }

            p.x = Math.max(PLAZA_L + 30, Math.min(PLAZA_R - 30, p.x + p.vx * dt));
            p.y = Math.max(PLAZA_T + 30, Math.min(PLAZA_B - 30, p.y + p.vy * dt));
            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 8) p.trail.shift();
          }

          // Sky Lantern drift & touch pickup
          for (let i = lanterns.length - 1; i >= 0; i--) {
            const l = lanterns[i];
            l.bobPhase += dt * 3;
            l.x += l.vx * dt;
            l.y += l.vy * dt;
            if (l.x < PLAZA_L + 28 || l.x > PLAZA_R - 28) l.vx *= -1;
            if (l.y < PLAZA_T + 28 || l.y > PLAZA_B - 28) l.vy *= -1;

            let popped = false;
            for (const p of players) {
              if (Math.hypot(p.x - l.x, p.y - l.y) < 42) {
                p.combo += 1;
                const streakMult = Math.min(4, Math.max(1, p.combo + (p.combo > 0 ? 1 : 0)));
                if (streakMult > p.maxCombo) p.maxCombo = streakMult;
                const pts = 16 * streakMult * feverMult;
                p.score += pts;
                p.lanternsLit += 1;
                soundEngine.playPowerUp();
                if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
                spawnSparks(l.x, l.y, l.color, 18, true);
                spawnRing(l.x, l.y, l.color, 72);
                spawnFloat(l.x, l.y - 18, streakMult >= 2 ? `x${streakMult} +${pts}` : `+${pts}`, l.color);
                popped = true;
                break;
              }
            }
            if (popped) lanterns.splice(i, 1);
          }

          // Rockets flight & detonation
          for (let i = rockets.length - 1; i >= 0; i--) {
            const r = rockets[i];
            const stepX = r.vx * dt;
            const stepY = r.vy * dt;
            r.x += stepX;
            r.y += stepY;
            r.distLeft -= Math.hypot(stepX, stepY);

            let hit = false;
            if (r.x < PLAZA_L || r.x > PLAZA_R || r.y < PLAZA_T || r.y > PLAZA_B || r.distLeft <= 0) {
              hit = true;
            }
            if (!hit) {
              for (const p of players) {
                if (p.id !== r.ownerId && !isTeammate(p.id, r.ownerId) && Math.hypot(p.x - r.x, p.y - r.y) < 35) {
                  hit = true;
                  break;
                }
              }
            }
            if (!hit) {
              for (let j = lanterns.length - 1; j >= 0; j--) {
                const l = lanterns[j];
                if (Math.hypot(l.x - r.x, l.y - r.y) < 30) {
                  const owner = players.find((pl) => pl.id === r.ownerId);
                  if (owner) {
                    owner.combo += 1;
                    const streakMult = Math.min(4, Math.max(1, owner.combo + (owner.combo > 0 ? 1 : 0)));
                    if (streakMult > owner.maxCombo) owner.maxCombo = streakMult;
                    const pts = 18 * streakMult * feverMult;
                    owner.score += pts;
                    owner.lanternsLit += 1;
                    if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
                    spawnFloat(l.x, l.y - 18, `LANTERN x${streakMult} +${pts}`, '#FDE047', 1.15);
                  }
                  lanterns.splice(j, 1);
                  hit = true;
                  break;
                }
              }
            }

            if (hit) {
              detonateRocket(r.x, r.y, r.ownerId, r.color);
              rockets.splice(i, 1);
            }
          }

          // Blasts damage rivals (protecting 2v2 teammates)
          for (let i = blasts.length - 1; i >= 0; i--) {
            const b = blasts[i];
            b.life -= dt;
            for (const p of players) {
              if (p.id === b.ownerId || isTeammate(p.id, b.ownerId) || b.hitIds.has(p.id)) continue;
              if (Math.hypot(p.x - b.x, p.y - b.y) <= b.radius) {
                b.hitIds.add(p.id);
                p.stunTimer = 0.45;
                p.combo = 0;
                const ang = Math.atan2(p.y - b.y, p.x - b.x);
                p.vx = Math.cos(ang) * 350;
                p.vy = Math.sin(ang) * 350;
                p.score = Math.max(0, p.score - 10);

                const owner = players.find((pl) => pl.id === b.ownerId);
                if (owner) {
                  owner.combo += 1;
                  const streakMult = Math.min(4, Math.max(1, owner.combo + (owner.combo > 0 ? 1 : 0)));
                  if (streakMult > owner.maxCombo) owner.maxCombo = streakMult;
                  const pts = 24 * streakMult * feverMult;
                  owner.score += pts;
                  owner.hitsLanded += 1;
                  if (streakMult >= 2) soundEngine.playStreakChime(streakMult);
                  spawnFloat(p.x, p.y - 28, `BOOM x${streakMult}! +${pts}`, owner.color, 1.18);
                }
              }
            }
            if (b.life <= 0) blasts.splice(i, 1);
          }
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          const sw = shockwaves[i];
          sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 11);
          sw.life -= dt;
          if (sw.life <= 0) shockwaves.splice(i, 1);
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
          const sp = sparks[i];
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vx *= 0.94;
          sp.vy *= 0.94;
          sp.life -= dt;
          if (sp.life <= 0) sparks.splice(i, 1);
        }

        for (let i = floats.length - 1; i >= 0; i--) {
          const fl = floats[i];
          fl.y -= 30 * dt;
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
      window.removeEventListener('keyup', keyUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    soundEngine.unlockNow();
    if (playerCount !== 1 || isPausedRef.current || resultRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const { scaleView, offsetX, offsetY } = computeSafeStage(rect.width, rect.height, playerCount);
    canvasPointerRef.current = {
      active: true,
      x: (e.clientX - rect.left - offsetX) / scaleView,
      y: (e.clientY - rect.top - offsetY) / scaleView,
    };
    padFireQueueRef.current[1] = true;
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (playerCount !== 1 || !canvasPointerRef.current.active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const { scaleView, offsetX, offsetY } = computeSafeStage(rect.width, rect.height, playerCount);
    canvasPointerRef.current.x = (e.clientX - rect.left - offsetX) / scaleView;
    canvasPointerRef.current.y = (e.clientY - rect.top - offsetY) / scaleView;
  };

  const handleCanvasPointerUp = () => {
    canvasPointerRef.current.active = false;
  };

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    padFireQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = {
      x: Math.max(-1, Math.min(1, (e.clientX - origin.x) / 26)),
      y: Math.max(-1, Math.min(1, (e.clientY - origin.y) / 26)),
    };
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const mult = Math.min(4, Math.max(1, hud.combo + (hud.combo > 0 ? 1 : 0)));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} fire festival rocket`}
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
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1 tabular-nums">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Explosive Festival"
        subtitle="Drag pad / steer keys to sprint · Tap corner / Space to Fire Rockets & light sky lanterns!"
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
                  : 'border-rose-400/50 bg-[#141824] text-rose-200'
              }`}
            >
              <Timer className="h-3 w-3 text-rose-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                FINALE 2X
              </span>
            )}
            {hudPlayers.map((p) => {
              const mult = Math.min(4, Math.max(1, p.combo + (p.combo > 0 ? 1 : 0)));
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
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className="block h-full w-full touch-none"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-rose-300 drop-shadow-[0_6px_28px_rgba(251,113,133,0.85)]">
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
          gameTitle="Explosive Festival"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Explosive Festival"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
