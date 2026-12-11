import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Snowflake, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface PenguinEntity {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  flipperPhase: number;
  slideTimer: number;
  slideCooldown: number;
  respawnTimer: number;
  invulnTimer: number;
  lastHitBy: 1 | 2 | 3 | 4 | null;
  lastHitAge: number;
  score: number;
  fishCaught: number;
  knockouts: number;
}

interface ArcticFish {
  id: number;
  kind: 'sardine' | 'salmon';
  x: number;
  y: number;
  wobble: number;
  points: number;
}

interface IceParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
  kind: 'snow' | 'ring';
}

interface FloatCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;

export const FrozenBeaksGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<PenguinEntity[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padSlideQueueRef = useRef<Record<number, boolean>>({});
  const canvasTargetRef = useRef<{ active: boolean; x: number; y: number; slide: boolean }>({
    active: false,
    x: ARENA_W / 2,
    y: ARENA_H / 2,
    slide: false,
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
    const cx = ARENA_W / 2;
    const cy = ARENA_H / 2;
    const spawns = [
      { x: cx - 120, y: cy + 80, angle: -0.6 },
      { x: cx + 120, y: cy + 80, angle: -2.5 },
      { x: cx - 120, y: cy - 80, angle: 0.6 },
      { x: cx + 120, y: cy - 80, angle: 2.5 },
    ];

    const players: PenguinEntity[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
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
        angle: sp.angle,
        flipperPhase: idx * 1.1,
        slideTimer: 0,
        slideCooldown: 0,
        respawnTimer: 0,
        invulnTimer: 0,
        lastHitBy: null,
        lastHitAge: 0,
        score: 0,
        fishCaught: 0,
        knockouts: 0,
      };
    });

    let fishIdCounter = 1;
    const fishes: ArcticFish[] = [];
    const particles: IceParticle[] = [];
    const callouts: FloatCallout[] = [];
    const snowflakes = Array.from({ length: 42 }, (_, i) => ({
      x: (i * 73) % ARENA_W,
      y: (i * 53) % ARENA_H,
      r: 1.8 + (i % 3) * 1.1,
      spdY: 22 + (i % 5) * 8,
      spdX: -12 + (i % 4) * 7,
      phase: i * 0.6,
    }));

    let floeRadius = 268;

    const spawnFish = (forceSalmon = false) => {
      if (fishes.length >= 12) fishes.shift();
      const salmon = forceSalmon || Math.random() < 0.22;
      const ang = Math.random() * Math.PI * 2;
      const r = 35 + Math.random() * Math.max(60, floeRadius - 62);
      fishes.push({
        id: fishIdCounter++,
        kind: salmon ? 'salmon' : 'sardine',
        x: cx + Math.cos(ang) * r,
        y: cy + Math.sin(ang) * r,
        wobble: Math.random() * Math.PI * 2,
        points: salmon ? 35 : 15,
      });
    };

    for (let i = 0; i < 6; i++) spawnFish(i === 0);

    const addBurst = (x: number, y: number, color: string, count = 12, ring = false) => {
      if (ring) {
        if (particles.length >= 90) particles.shift();
        particles.push({
          x,
          y,
          vx: 0,
          vy: 0,
          r: 16,
          color,
          life: 0.45,
          maxLife: 0.45,
          kind: 'ring',
        });
      }
      for (let i = 0; i < count; i++) {
        if (particles.length >= 90) particles.shift();
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.35;
        const s = 60 + Math.random() * 145;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          r: 2.5 + Math.random() * 4,
          color,
          life: 0.42 + Math.random() * 0.26,
          maxLife: 0.68,
          kind: 'snow',
        });
      }
    };

    const triggerSlide = (p: PenguinEntity) => {
      if (p.slideCooldown > 0 || p.respawnTimer > 0) return;
      p.slideTimer = 0.28;
      p.slideCooldown = 0.9;
      const spd = 485;
      p.vx = Math.cos(p.angle) * spd;
      p.vy = Math.sin(p.angle) * spd;
      soundEngine.playIceSlide(false);
      addBurst(p.x, p.y, '#E0F2FE', 10, true);
    };

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p })));
    };
    syncHud();

    let lastCountdown = 3;
    let countdownRemaining = 2.6;
    let timeRemaining = MATCH_DURATION;
    let fishTimer = 0.8;
    let hudTimer = 0;
    let shrinkAnnounced = false;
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
          headline: tie ? 'Arctic Draw!' : teamAWins ? 'Team P1 & P3 Own the Glacier!' : 'Team P2 & P4 Own the Glacier!',
          subline: `Team A: ${teamA} pts · Team B: ${teamB} pts`,
          highlights: players.map((p) => `${p.name}: ${p.fishCaught} fish, ${p.knockouts} KOs`),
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
        headline: tie ? 'Glacier Tie!' : `${winners[0].name} Rules the Ice!`,
        subline: tie
          ? `${winners.map((w) => w.name).join(' & ')} tied at ${topScore} pts!`
          : `Scooped ${winners[0].fishCaught} fish & ${winners[0].knockouts} KOs for ${topScore} pts!`,
        highlights: sorted.map((p) => `${p.name}: ${p.score} pts (${p.knockouts} KOs)`),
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

    const keyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      keysHeldRef.current.add(e.code);
      if (e.code === 'Space') {
        e.preventDefault();
        padSlideQueueRef.current[1] = true;
      } else if (e.code === 'Enter') {
        if (playerCount === 1) padSlideQueueRef.current[1] = true;
        else padSlideQueueRef.current[2] = true;
      } else if (e.code === 'KeyU') {
        padSlideQueueRef.current[3] = true;
      } else if (e.code === 'KeyR') {
        padSlideQueueRef.current[4] = true;
      } else if (e.code === 'Escape') {
        togglePause();
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const toArenaPos = (clientX: number, clientY: number) =>
      clientToArena(canvas, clientX, clientY, ARENA_W, ARENA_H);

    const onCanvasDown = (e: PointerEvent) => {
      if (playerCount !== 1) return;
      const pt = toArenaPos(e.clientX, e.clientY);
      canvasTargetRef.current = { active: true, x: pt.x, y: pt.y, slide: true };
    };
    const onCanvasMove = (e: PointerEvent) => {
      if (playerCount !== 1 || !canvasTargetRef.current.active) return;
      const pt = toArenaPos(e.clientX, e.clientY);
      canvasTargetRef.current.x = pt.x;
      canvasTargetRef.current.y = pt.y;
    };
    const onCanvasUp = () => {
      canvasTargetRef.current.active = false;
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    canvas.addEventListener('pointerdown', onCanvasDown);
    window.addEventListener('pointermove', onCanvasMove);
    window.addEventListener('pointerup', onCanvasUp);
    window.addEventListener('pointercancel', onCanvasUp);

    const drawArcticFish = (f: ArcticFish, nowSec: number) => {
      ctx.save();
      ctx.translate(f.x, f.y + Math.sin(nowSec * 5 + f.wobble) * 2.5);
      ctx.rotate(Math.sin(nowSec * 4 + f.wobble) * 0.14);
      ctx.scale(1.24, 1.24);

      if (f.kind === 'salmon') {
        const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 26);
        halo.addColorStop(0, 'rgba(251,191,36,0.55)');
        halo.addColorStop(1, 'rgba(251,191,36,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
      }

      // Tail
      ctx.fillStyle = f.kind === 'salmon' ? '#F59E0B' : '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(-11, 0);
      ctx.lineTo(-20, -7);
      ctx.lineTo(-17, 0);
      ctx.lineTo(-20, 7);
      ctx.closePath();
      ctx.fill();

      // Body
      const grad = ctx.createLinearGradient(-12, -8, 12, 8);
      if (f.kind === 'salmon') {
        grad.addColorStop(0, '#FEF08A');
        grad.addColorStop(0.5, '#F59E0B');
        grad.addColorStop(1, '#EA580C');
      } else {
        grad.addColorStop(0, '#F0F9FF');
        grad.addColorStop(0.5, '#7DD3FC');
        grad.addColorStop(1, '#0284C7');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 13, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Eye
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(7, -1.8, 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const drawPenguin = (p: PenguinEntity, nowSec: number) => {
      if (p.respawnTimer > 0) return;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1.26, 1.26);
      if (p.invulnTimer > 0 && Math.floor(nowSec * 16) % 2 === 0) {
        ctx.globalAlpha = 0.55;
      }

      // Ice shadow
      ctx.fillStyle = 'rgba(14, 116, 144, 0.34)';
      ctx.beginPath();
      ctx.ellipse(3, 14, 27, 15, 0, 0, Math.PI * 2);
      ctx.fill();

      const tilt = p.slideTimer > 0 ? 1.12 : 1;
      ctx.scale(tilt, tilt);

      // Animated orange feet
      const stride = Math.sin(p.flipperPhase) * 3.5;
      ctx.fillStyle = '#FB923C';
      ctx.beginPath();
      ctx.ellipse(-10, 20 + stride, 8, 5, -0.2, 0, Math.PI * 2);
      ctx.ellipse(10, 20 - stride, 8, 5, 0.2, 0, Math.PI * 2);
      ctx.fill();

      // Flapping flippers
      const flap = Math.sin(p.flipperPhase * 1.4) * 0.35 + (p.slideTimer > 0 ? 0.5 : 0);
      ctx.fillStyle = '#1E293B';
      ctx.save();
      ctx.translate(-22, 2);
      ctx.rotate(-0.35 - flap);
      ctx.beginPath();
      ctx.ellipse(-5, 6, 7, 14, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(22, 2);
      ctx.rotate(0.35 + flap);
      ctx.beginPath();
      ctx.ellipse(5, 6, 7, 14, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Plump tuxedo body
      const bodyGrad = ctx.createRadialGradient(-6, -12, 4, 0, 0, 28);
      bodyGrad.addColorStop(0, '#475569');
      bodyGrad.addColorStop(0.55, '#1E293B');
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Cream belly & face mask
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.ellipse(0, 5, 16.5, 17, 0, 0, Math.PI * 2);
      ctx.fill();

      // Warm team-colored winter scarf
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(-19, -5, 38, 9, 4.5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      // Scarf tail fluttering
      const scarfWave = Math.sin(nowSec * 12 + p.id) * 4;
      ctx.beginPath();
      ctx.moveTo(9, 1);
      ctx.lineTo(22, 10 + scarfWave);
      ctx.lineTo(15, 16 + scarfWave);
      ctx.lineTo(4, 3);
      ctx.closePath();
      ctx.fill();

      // Expressive eyes
      [-7.5, 7.5].forEach((ex) => {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex, -11, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(ex + Math.cos(p.angle) * 1.6, -11 + Math.sin(p.angle) * 1.4, 2.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(ex + 0.8, -12.2, 1, 0, Math.PI * 2);
        ctx.fill();
      });

      // Sculpted orange beak
      const beakGrad = ctx.createLinearGradient(0, -10, 0, -1);
      beakGrad.addColorStop(0, '#FDBA74');
      beakGrad.addColorStop(1, '#EA580C');
      ctx.fillStyle = beakGrad;
      ctx.beginPath();
      ctx.moveTo(-6, -8);
      ctx.lineTo(6, -8);
      ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#9A3412';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Player badge
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(-16, -42, 32, 16, 8);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = p.id === 4 ? '#422006' : p.id === 3 ? '#052E16' : '#FFFFFF';
      ctx.font = '800 10px ui-sans-serif, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, 0, -34);

      ctx.restore();
    };

    const renderScene = (nowSec: number) => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#072D4F',
        bottom: '#03152A',
      });
      const vl = stage.visibleLeft;
      const vt = stage.visibleTop;
      const vw = stage.visibleW;
      const vh = stage.visibleH;

      // Arctic Ocean
      const seaGrad = ctx.createRadialGradient(cx, cy, 120, cx, cy, Math.max(vw, vh) * 0.68);
      seaGrad.addColorStop(0, '#0E4B75');
      seaGrad.addColorStop(0.6, '#072D4F');
      seaGrad.addColorStop(1, '#03152A');
      ctx.fillStyle = seaGrad;
      ctx.fillRect(vl, vt, vw, vh);

      // Animated Ocean Ripples
      ctx.save();
      ctx.strokeStyle = 'rgba(125,211,252,0.16)';
      ctx.lineWidth = 2.5;
      for (let r = 1; r <= 4; r++) {
        const waveR = floeRadius + r * 38 + Math.sin(nowSec * 2.2 - r) * 6;
        ctx.beginPath();
        ctx.ellipse(cx, cy, waveR * 1.45, waveR, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Corner Floating Icebergs
      const drawIceberg = (ix: number, iy: number, sc: number) => {
        ctx.save();
        ctx.translate(ix, iy + Math.sin(nowSec * 1.4 + ix) * 4);
        ctx.scale(sc, sc);
        ctx.fillStyle = '#0369A1';
        ctx.beginPath();
        ctx.moveTo(-48, 18);
        ctx.lineTo(-32, -24);
        ctx.lineTo(14, -34);
        ctx.lineTo(52, -8);
        ctx.lineTo(38, 28);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#E0F2FE';
        ctx.beginPath();
        ctx.moveTo(-42, 10);
        ctx.lineTo(-28, -24);
        ctx.lineTo(14, -34);
        ctx.lineTo(44, -10);
        ctx.lineTo(18, 12);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      drawIceberg(96, 90, 1.05);
      drawIceberg(ARENA_W - 96, 95, 0.95);
      drawIceberg(104, ARENA_H - 86, 0.92);
      drawIceberg(ARENA_W - 104, ARENA_H - 88, 1.08);

      // Central Glacier Floe (3D thickness + icy bevel + frost shine)
      const rx = floeRadius * 1.42;
      const ry = floeRadius;

      // Underwater cyan rim
      ctx.fillStyle = '#0284C7';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 16, rx + 4, ry + 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Frozen cliff side
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 9, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Top ice sheet
      const iceGrad = ctx.createRadialGradient(cx - 80, cy - 70, 20, cx, cy, rx);
      iceGrad.addColorStop(0, '#FFFFFF');
      iceGrad.addColorStop(0.55, '#E0F2FE');
      iceGrad.addColorStop(0.88, '#BAE6FD');
      iceGrad.addColorStop(1, '#7DD3FC');
      ctx.fillStyle = iceGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      // Ice crack veins & center snowflake emblem
      ctx.save();
      ctx.strokeStyle = 'rgba(56,189,248,0.28)';
      ctx.lineWidth = 2;
      for (let a = 0; a < 6; a++) {
        const ang = (Math.PI * 2 * a) / 6 + 0.3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * 40, cy + Math.sin(ang) * 28);
        ctx.lineTo(cx + Math.cos(ang + 0.08) * (rx * 0.65), cy + Math.sin(ang + 0.08) * (ry * 0.65));
        ctx.stroke();
      }
      ctx.restore();

      // Fish
      fishes.forEach((f) => drawArcticFish(f, nowSec));

      // Penguins
      players.forEach((p) => drawPenguin(p, nowSec));

      // Particles
      particles.forEach((pt) => {
        const alpha = Math.max(0, pt.life / pt.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        if (pt.kind === 'ring') {
          ctx.strokeStyle = pt.color;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r + (1 - alpha) * 38, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });

      // Snowfall overlay
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      snowflakes.forEach((s) => {
        const sx = vl + (((s.x + nowSec * s.spdX + Math.sin(nowSec + s.phase) * 12) % vw + vw) % vw);
        const sy = vt + (((s.y + nowSec * s.spdY) % vh + vh) % vh);
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      });

      // Callouts
      callouts.forEach((c) => {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 18px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(2,6,23,0.85)';
        ctx.lineWidth = 4;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      });

      endFullStage(ctx);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - prevTime) / 1000);
      prevTime = now;
      const nowSec = now / 1000;

      if (!isPausedRef.current && !finished) {
        if (countdownRemaining > 0) {
          countdownRemaining -= dt;
          const step = Math.ceil(countdownRemaining / 0.85);
          if (step !== lastCountdown && step > 0) {
            lastCountdown = step;
            soundEngine.playClick();
          }
          setCountdownText(countdownRemaining <= 0.4 ? 'SLIDE!' : step > 0 ? String(step) : 'SLIDE!');
          if (countdownRemaining <= 0) {
            setCountdownText('');
            soundEngine.playStartGame();
          }
        } else {
          timeRemaining = Math.max(0, timeRemaining - dt);
          const isFinalTen = timeRemaining <= 10;

          if (isFinalTen) {
            floeRadius = Math.max(202, 268 - (10 - timeRemaining) * 6.5);
            if (!shrinkAnnounced) {
              shrinkAnnounced = true;
              soundEngine.playPowerUp();
              if (callouts.length >= 14) callouts.shift();
              callouts.push({
                x: cx,
                y: cy - 30,
                vy: -22,
                text: 'GLACIER SHRINK · 2X POINTS!',
                color: '#FDE047',
                life: 1.8,
              });
            }
          }

          fishTimer -= dt;
          if (fishTimer <= 0 && fishes.length < 8) {
            spawnFish(false);
            fishTimer = isFinalTen ? 0.65 : 1.0;
          }

          const keys = keysHeldRef.current;

          players.forEach((p) => {
            p.slideTimer = Math.max(0, p.slideTimer - dt);
            p.slideCooldown = Math.max(0, p.slideCooldown - dt);
            p.invulnTimer = Math.max(0, p.invulnTimer - dt);
            p.lastHitAge += dt;
            if (p.lastHitAge > 3.5) p.lastHitBy = null;

            if (p.respawnTimer > 0) {
              p.respawnTimer -= dt;
              if (p.respawnTimer <= 0) {
                p.x = cx + (Math.random() - 0.5) * 90;
                p.y = cy + (Math.random() - 0.5) * 65;
                p.vx = 0;
                p.vy = 0;
                p.invulnTimer = 1.25;
                addBurst(p.x, p.y, '#BAE6FD', 12, true);
              }
              return;
            }

            p.flipperPhase += dt * (8 + Math.hypot(p.vx, p.vy) * 0.04);

            let ix = 0;
            let iy = 0;

            if (p.isAi) {
              const normEdge = Math.hypot((p.x - cx) / (floeRadius * 1.42), (p.y - cy) / floeRadius);
              if (normEdge > 0.78) {
                ix = cx - p.x;
                iy = cy - p.y;
              } else {
                let bestScore = -Infinity;
                let tx = cx;
                let ty = cy;
                for (const f of fishes) {
                  const d = Math.hypot(f.x - p.x, f.y - p.y);
                  const val = (f.kind === 'salmon' ? 120 : 50) - d * 0.3;
                  if (val > bestScore) {
                    bestScore = val;
                    tx = f.x;
                    ty = f.y;
                  }
                }
                ix = tx - p.x;
                iy = ty - p.y;
                const dT = Math.hypot(ix, iy);
                if (dT > 70 && dT < 200 && p.slideCooldown <= 0 && Math.random() < 0.05) {
                  p.angle = Math.atan2(iy, ix);
                  triggerSlide(p);
                }
              }
              const m = Math.hypot(ix, iy) || 1;
              ix /= m;
              iy /= m;
            } else {
              if (padSlideQueueRef.current[p.id]) {
                padSlideQueueRef.current[p.id] = false;
                triggerSlide(p);
              }
              if (p.id === 1 && playerCount === 1 && canvasTargetRef.current.active) {
                const dx = canvasTargetRef.current.x - p.x;
                const dy = canvasTargetRef.current.y - p.y;
                const d = Math.hypot(dx, dy);
                if (d > 14) {
                  ix = dx / d;
                  iy = dy / d;
                }
                if (canvasTargetRef.current.slide) {
                  canvasTargetRef.current.slide = false;
                  if (d > 16) p.angle = Math.atan2(dy, dx);
                  triggerSlide(p);
                }
              } else {
                const pad = padSteerRef.current[p.id] ?? { x: 0, y: 0 };
                ix += pad.x;
                iy += pad.y;
                if (p.id === 1) {
                  if (keys.has('KeyA') || (playerCount === 1 && keys.has('ArrowLeft'))) ix -= 1;
                  if (keys.has('KeyD') || (playerCount === 1 && keys.has('ArrowRight'))) ix += 1;
                  if (keys.has('KeyW') || (playerCount === 1 && keys.has('ArrowUp'))) iy -= 1;
                  if (keys.has('KeyS') || (playerCount === 1 && keys.has('ArrowDown'))) iy += 1;
                } else if (p.id === 2) {
                  if (keys.has('ArrowLeft')) ix -= 1;
                  if (keys.has('ArrowRight')) ix += 1;
                  if (keys.has('ArrowUp')) iy -= 1;
                  if (keys.has('ArrowDown')) iy += 1;
                } else if (p.id === 3) {
                  if (keys.has('KeyJ')) ix -= 1;
                  if (keys.has('KeyL')) ix += 1;
                  if (keys.has('KeyI')) iy -= 1;
                  if (keys.has('KeyK')) iy += 1;
                } else if (p.id === 4) {
                  if (keys.has('KeyF')) ix -= 1;
                  if (keys.has('KeyH')) ix += 1;
                  if (keys.has('KeyT')) iy -= 1;
                  if (keys.has('KeyG')) iy += 1;
                }
              }
            }

            const mag = Math.hypot(ix, iy);
            if (mag > 0.1) {
              const accel = p.slideTimer > 0 ? 320 : 690;
              p.vx += (ix / mag) * accel * dt;
              p.vy += (iy / mag) * accel * dt;
              p.angle = Math.atan2(iy, ix);
            }

            // Slippery glacier momentum
            const damp = Math.pow(0.24, dt);
            p.vx *= damp;
            p.vy *= damp;

            p.x += p.vx * dt;
            p.y += p.vy * dt;

            // Collect fish
            for (let i = fishes.length - 1; i >= 0; i--) {
              const f = fishes[i];
              if (Math.hypot(f.x - p.x, f.y - p.y) < 38) {
                const pts = f.points * (isFinalTen ? 2 : 1);
                p.score += pts;
                p.fishCaught += 1;
                soundEngine.playStarCatch(f.kind === 'salmon');
                addBurst(f.x, f.y, f.kind === 'salmon' ? '#FDE047' : '#7DD3FC', 10, false);
                if (callouts.length >= 14) callouts.shift();
                callouts.push({
                  x: f.x,
                  y: f.y - 16,
                  vy: -36,
                  text: `+${pts}`,
                  color: f.kind === 'salmon' ? '#FDE047' : '#E0F2FE',
                  life: 0.85,
                });
                fishes.splice(i, 1);
              }
            }

            // Check water plunge off glacier edge
            const edgeDist = Math.hypot((p.x - cx) / (floeRadius * 1.42), (p.y - cy) / floeRadius);
            if (edgeDist > 1.03 && p.invulnTimer <= 0) {
              p.respawnTimer = 1.05;
              soundEngine.playFrogSplash();
              addBurst(p.x, p.y, '#BAE6FD', 18, true);
              if (p.lastHitBy) {
                const attacker = players.find((other) => other.id === p.lastHitBy);
                if (attacker && attacker.id !== p.id) {
                  const koPts = isFinalTen ? 60 : 30;
                  attacker.score += koPts;
                  attacker.knockouts += 1;
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: p.x,
                    y: p.y - 24,
                    vy: -38,
                    text: `+${koPts} KO!`,
                    color: '#FDE047',
                    life: 1.15,
                  });
                }
              } else {
                if (callouts.length >= 14) callouts.shift();
                callouts.push({
                  x: p.x,
                  y: p.y - 24,
                  vy: -34,
                  text: 'SPLASH!',
                  color: '#7DD3FC',
                  life: 0.9,
                });
              }
            }
          });

          // Penguin-to-penguin elastic bumper collisions
          for (let i = 0; i < players.length; i++) {
            for (let j = i + 1; j < players.length; j++) {
              const a = players[i];
              const b = players[j];
              if (a.respawnTimer > 0 || b.respawnTimer > 0) continue;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy) || 1;
              if (dist < 52) {
                const nx = dx / dist;
                const ny = dy / dist;
                const overlap = (52 - dist) * 0.52;
                a.x -= nx * overlap;
                a.y -= ny * overlap;
                b.x += nx * overlap;
                b.y += ny * overlap;

                const powerA = a.slideTimer > 0 ? 410 : 210;
                const powerB = b.slideTimer > 0 ? 410 : 210;
                a.vx -= nx * powerB;
                a.vy -= ny * powerB;
                b.vx += nx * powerA;
                b.vy += ny * powerA;
                a.lastHitBy = b.id;
                a.lastHitAge = 0;
                b.lastHitBy = a.id;
                b.lastHitAge = 0;
                soundEngine.playIceSlide(true);
                addBurst((a.x + b.x) / 2, (a.y + b.y) / 2, '#FFFFFF', 8, false);
              }
            }
          }

          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.life -= dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            if (pt.life <= 0) particles.splice(i, 1);
          }
          for (let i = callouts.length - 1; i >= 0; i--) {
            const c = callouts[i];
            c.life -= dt;
            c.y += c.vy * dt;
            if (c.life <= 0) callouts.splice(i, 1);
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

      renderScene(nowSec);
      if (!finished) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      canvas.removeEventListener('pointerdown', onCanvasDown);
      window.removeEventListener('pointermove', onCanvasMove);
      window.removeEventListener('pointerup', onCanvasUp);
      window.removeEventListener('pointercancel', onCanvasUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    padSlideQueueRef.current[slotId] = true;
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

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} slide and bump`}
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
          <Snowflake className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] sm:text-xs font-bold opacity-95 tabular-nums">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Frozen Beaks"
        subtitle="Drag pad / keys to waddle · Tap corner / Space to Belly Slide, grab fish & knock rivals off!"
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
                  : 'border-sky-400/50 bg-[#141824] text-sky-200'
              }`}
            >
              <Timer className="h-3 w-3 text-sky-300" />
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
                {p.knockouts > 0 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-sky-200 drop-shadow-[0_6px_28px_rgba(56,189,248,0.85)]">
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
          gameTitle="Frozen Beaks"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Frozen Beaks"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
