import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bird, Flame, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface BirdRunner {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vy: number;
  wingPhase: number;
  flapTimer: number;
  stunTimer: number;
  combo: number;
  maxCombo: number;
  ringsCleared: number;
  score: number;
  trail: Array<{ x: number; y: number }>;
  scoredRingIds: Set<number>;
}

interface SkyRing {
  id: number;
  x: number;
  y: number;
  radiusY: number;
  isRainbow: boolean;
}

interface SkyFeather {
  id: number;
  x: number;
  y: number;
  bob: number;
}

interface StormCloud {
  id: number;
  x: number;
  y: number;
  r: number;
  hitIds: Set<number>;
}

interface SkyParticle {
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

interface SkyCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
}

const ARENA_H = 560;
const MATCH_DURATION = 45;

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

export const HappyBirdsGame: React.FC<ActiveGameProps> = ({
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
  const [isFeverHud, setIsFeverHud] = useState(false);
  const [hudPlayers, setHudPlayers] = useState<BirdRunner[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const flapQueueRef = useRef<Record<number, boolean>>({});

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

    const getWorldWidth = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.height <= 0) return 960;
      return Math.max(460, (rect.width / rect.height) * ARENA_H);
    };

    const total = playerCount === 1 ? 2 : playerCount;
    const initialWorldW = getWorldWidth();
    const laneBaseX = Math.max(155, Math.min(260, initialWorldW * 0.22));
    const laneStep = total >= 4 ? 54 : 66;

    const players: BirdRunner[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: laneBaseX + idx * laneStep,
        y: 215 + (idx % 2) * 84,
        vy: 0,
        wingPhase: idx * 1.1,
        flapTimer: 0,
        stunTimer: 0,
        combo: 0,
        maxCombo: 0,
        ringsCleared: 0,
        score: 0,
        trail: [],
        scoredRingIds: new Set<number>(),
      };
    });

    let itemId = 1;
    const rings: SkyRing[] = [];
    const feathers: SkyFeather[] = [];
    const clouds: StormCloud[] = [];
    const particles: SkyParticle[] = [];
    const shockwaves: Shockwave[] = [];
    const callouts: SkyCallout[] = [];
    const bgClouds = Array.from({ length: 10 }, (_, i) => ({
      x: i * 175,
      y: 68 + (i % 3) * 74,
      sc: 0.8 + (i % 3) * 0.28,
      spd: 28 + (i % 4) * 9,
    }));

    const spawnRing = (startX: number) => {
      if (rings.length >= 14) rings.shift();
      const y = 135 + Math.random() * (ARENA_H - 275);
      const isRainbow = Math.random() < 0.26;
      rings.push({
        id: itemId++,
        x: startX,
        y,
        radiusY: isRainbow ? 56 : 62,
        isRainbow,
      });
      if (Math.random() < 0.72) {
        if (feathers.length >= 14) feathers.shift();
        feathers.push({
          id: itemId++,
          x: startX + 130,
          y: Math.max(85, Math.min(ARENA_H - 120, y + (Math.random() - 0.5) * 145)),
          bob: Math.random() * Math.PI * 2,
        });
      }
      if (Math.random() < 0.65) {
        if (clouds.length >= 12) clouds.shift();
        const cy = y < ARENA_H / 2 ? y + 148 + Math.random() * 52 : y - 148 - Math.random() * 52;
        clouds.push({
          id: itemId++,
          x: startX + 82,
          y: Math.max(82, Math.min(ARENA_H - 135, cy)),
          r: 36,
          hitIds: new Set<number>(),
        });
      }
    };

    spawnRing(Math.max(540, initialWorldW * 0.62));
    spawnRing(Math.max(820, initialWorldW * 0.92));

    const addBurst = (x: number, y: number, color: string, count = 14) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 100) particles.shift();
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const s = 70 + Math.random() * 155;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          r: 3 + Math.random() * 4,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life: 0.42 + Math.random() * 0.28,
          maxLife: 0.7,
        });
      }
    };

    const addWave = (x: number, y: number, color: string, maxRadius = 86) => {
      if (shockwaves.length >= 16) shockwaves.shift();
      shockwaves.push({
        x,
        y,
        radius: 10,
        maxRadius,
        color,
        life: 0.4,
        maxLife: 0.4,
      });
    };

    const doFlap = (p: BirdRunner) => {
      p.vy = -280;
      p.flapTimer = 0.22;
      if (!p.isAi) soundEngine.playBirdFlap();
      addBurst(p.x - 14, p.y + 8, '#FFFFFF', 6);
    };

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();

    let lastCountdown = 3;
    let countdownRemaining = 2.6;
    let timeRemaining = MATCH_DURATION;
    let ringTimer = 0.85;
    let hudTimer = 0;
    let tailwindAnnounced = false;
    let screenShake = 0;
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
          headline: tie ? 'Skybound Draw!' : teamAWins ? 'Team P1 & P3 Soar Highest!' : 'Team P2 & P4 Soar Highest!',
          subline: `Team A: ${teamA} pts · Team B: ${teamB} pts`,
          highlights: players.map((p) => `${p.name}: ${p.ringsCleared} rings (x${Math.max(1, p.maxCombo)} streak)`),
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
        headline: tie ? 'Sky Course Tie!' : `${winners[0].name} Rules the Sky!`,
        subline: tie
          ? `${winners.map((w) => w.name).join(' & ')} tied at ${topScore} pts!`
          : `Flew through ${winners[0].ringsCleared} rings for ${topScore} pts!`,
        highlights: sorted.map((p) => `${p.name}: ${p.score} pts (${p.ringsCleared} rings)`),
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

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'KeyW' || e.code === 'ArrowUp') {
        e.preventDefault();
        flapQueueRef.current[1] = true;
      } else if (e.code === 'Enter') {
        if (playerCount === 1) flapQueueRef.current[1] = true;
        else flapQueueRef.current[2] = true;
      } else if (e.code === 'KeyU' || e.code === 'KeyI') {
        flapQueueRef.current[3] = true;
      } else if (e.code === 'KeyR' || e.code === 'KeyT') {
        flapQueueRef.current[4] = true;
      } else if (e.code === 'Escape' || e.code === 'KeyP') {
        togglePause();
      }
    };

    const onCanvasDown = () => {
      soundEngine.unlockNow();
      if (playerCount === 1) {
        flapQueueRef.current[1] = true;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    canvas.addEventListener('pointerdown', onCanvasDown);

    const drawRingHalf = (r: SkyRing, front: boolean) => {
      ctx.save();
      ctx.translate(r.x, r.y);
      const startA = front ? -Math.PI / 2 : Math.PI / 2;
      const endA = front ? Math.PI / 2 : (Math.PI * 3) / 2;

      // Bold outer dark ink outline
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(0, 0, 21, r.radiusY, 0, startA, endA);
      ctx.stroke();

      // Vibrant glowing ring core
      ctx.strokeStyle = r.isRainbow ? '#F472B6' : '#FBBF24';
      ctx.lineWidth = 10.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 21, r.radiusY, 0, startA, endA);
      ctx.stroke();

      // Specular rim
      ctx.strokeStyle = '#FEF9C3';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 21, r.radiusY, 0, startA, endA);
      ctx.stroke();
      ctx.restore();
    };

    const drawBird = (p: BirdRunner, nowSec: number) => {
      // Smooth wind ribbon trail
      ctx.save();
      if (p.trail.length > 1) {
        for (let i = 0; i < p.trail.length - 1; i++) {
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = ((i + 1) / p.trail.length) * 0.36;
          ctx.lineWidth = 11 * ((i + 1) / p.trail.length);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.trail[i].x, p.trail[i].y);
          ctx.lineTo(p.trail[i + 1].x, p.trail[i + 1].y);
          ctx.stroke();
        }
      }
      ctx.restore();

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1.74, 1.74);
      const pitch = Math.max(-0.45, Math.min(0.45, p.vy * 0.0014));
      ctx.rotate(pitch);

      // Sculpted tail feathers
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-20, 0);
      ctx.lineTo(-35, -11);
      ctx.lineTo(-27, -2);
      ctx.lineTo(-36, 4);
      ctx.lineTo(-26, 7);
      ctx.lineTo(-32, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Head crest tuft
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(-4, -17);
      ctx.quadraticCurveTo(-10, -27, -1, -24);
      ctx.quadraticCurveTo(3, -29, 7, -17);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Plump shaded bird body
      const bGrad = ctx.createRadialGradient(-5, -9, 3, 0, 0, 27);
      bGrad.addColorStop(0, '#FFFFFF');
      bGrad.addColorStop(0.28, p.color);
      bGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 24, 19.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Cream belly
      ctx.fillStyle = 'rgba(255,251,235,0.74)';
      ctx.beginPath();
      ctx.ellipse(3, 8, 15, 8.5, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Shaded flapping wing
      const wingY = Math.sin(p.wingPhase + nowSec * 12) * 9 - (p.flapTimer > 0 ? 7 : 0);
      const wingGrad = ctx.createLinearGradient(-10, -18 + wingY, 10, 6);
      wingGrad.addColorStop(0, '#FFFFFF');
      wingGrad.addColorStop(0.35, p.color);
      wingGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(-8, -2);
      ctx.quadraticCurveTo(-2, -19 + wingY, 11, -4 + wingY * 0.5);
      ctx.quadraticCurveTo(0, 7, -8, -2);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Sculpted two-tone orange beak
      ctx.fillStyle = '#FB923C';
      ctx.beginPath();
      ctx.moveTo(20, -4.5);
      ctx.lineTo(35, 0.5);
      ctx.lineTo(20, 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Expressive glossy eye
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(12, -6, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(13.8, -6, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(14.8, -7.2, 1.2, 0, Math.PI * 2);
      ctx.fill();

      // Curved Player Tag above bird
      ctx.rotate(-pitch);
      ctx.fillStyle = p.color;
      traceCurvedBox(ctx, -16, -40, 32, 16, 8);
      ctx.fill();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = p.id === 4 ? '#422006' : p.id === 3 ? '#052E16' : '#FFFFFF';
      ctx.font = '900 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, 0, -32);

      ctx.restore();
    };

    const renderScene = (nowSec: number) => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const scale = cssH / ARENA_H;
      const worldW = Math.max(460, cssW / scale);
      const isFinalTen = timeRemaining <= 10 && countdownRemaining <= 0;

      ctx.save();
      ctx.scale(scale, scale);
      if (screenShake > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * screenShake,
          (Math.random() - 0.5) * screenShake
        );
      }

      // Full-bleed Sunlit Sky Gradient (warm golden shift during Tailwind Rush)
      const sky = ctx.createLinearGradient(0, 0, 0, ARENA_H);
      sky.addColorStop(0, isFinalTen ? '#0369A1' : '#0284C7');
      sky.addColorStop(0.55, isFinalTen ? '#7DD3FC' : '#38BDF8');
      sky.addColorStop(0.88, isFinalTen ? '#FDE68A' : '#BAE6FD');
      sky.addColorStop(1, isFinalTen ? '#FBBF24' : '#FDE68A');
      ctx.fillStyle = sky;
      tracePolygonPath(ctx, 0, 0, worldW, ARENA_H);
      ctx.fill();

      // Sun Glow positioned safely in upper right sky
      const sunX = Math.max(360, worldW * 0.78);
      const sun = ctx.createRadialGradient(sunX, 108, 14, sunX, 108, 175);
      sun.addColorStop(0, '#FEF9C3');
      sun.addColorStop(0.35, 'rgba(253,224,71,0.58)');
      sun.addColorStop(1, 'rgba(253,224,71,0)');
      ctx.fillStyle = sun;
      ctx.beginPath();
      ctx.arc(sunX, 108, 175, 0, Math.PI * 2);
      ctx.fill();

      // Fluffy Parallax Clouds across full worldW
      const cloudSpan = worldW + 260;
      bgClouds.forEach((c) => {
        const cx = -130 + ((((c.x - nowSec * c.spd) % cloudSpan) + cloudSpan) % cloudSpan);
        ctx.save();
        ctx.translate(cx, c.y);
        ctx.scale(c.sc * 1.25, c.sc * 1.25);
        ctx.fillStyle = 'rgba(255,255,255,0.78)';
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.arc(-24, 6, 20, 0, Math.PI * 2);
        ctx.arc(24, 6, 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Rolling Green Hills / Mountains along full width
      ctx.fillStyle = '#0D9488';
      ctx.beginPath();
      ctx.moveTo(0, ARENA_H);
      for (let x = 0; x <= worldW + 65; x += 65) {
        const h = Math.sin(x * 0.009 + nowSec * 0.5) * 26 + 58;
        ctx.lineTo(x, ARENA_H - h);
      }
      ctx.lineTo(worldW, ARENA_H);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#10B981';
      ctx.beginPath();
      ctx.moveTo(0, ARENA_H);
      for (let x = 0; x <= worldW + 55; x += 55) {
        const h = Math.cos(x * 0.013 + nowSec * 0.9) * 18 + 34;
        ctx.lineTo(x, ARENA_H - h);
      }
      ctx.lineTo(worldW, ARENA_H);
      ctx.closePath();
      ctx.fill();

      // Back half of Sky Rings
      rings.forEach((r) => drawRingHalf(r, false));

      // Golden Feathers
      feathers.forEach((f) => {
        ctx.save();
        ctx.translate(f.x, f.y + Math.sin(nowSec * 5 + f.bob) * 6);
        ctx.rotate(-0.4 + Math.sin(nowSec * 4 + f.bob) * 0.15);
        const fGrad = ctx.createLinearGradient(-16, 0, 16, 0);
        fGrad.addColorStop(0, '#FEF08A');
        fGrad.addColorStop(1, '#F59E0B');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 7.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.restore();
      });

      // Storm Clouds with bold dark ink outlines
      clouds.forEach((sc) => {
        ctx.save();
        ctx.translate(sc.x, sc.y);
        const cg = ctx.createRadialGradient(-6, -8, 4, 0, 0, sc.r + 14);
        cg.addColorStop(0, '#64748B');
        cg.addColorStop(1, '#1E293B');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, sc.r * 0.82, 0, Math.PI * 2);
        ctx.arc(-22, 6, sc.r * 0.58, 0, Math.PI * 2);
        ctx.arc(22, 6, sc.r * 0.58, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.8;
        ctx.stroke();

        ctx.fillStyle = '#FDE047';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(2, 6);
        ctx.lineTo(-8, 22);
        ctx.lineTo(0, 22);
        ctx.lineTo(-4, 37);
        ctx.lineTo(10, 18);
        ctx.lineTo(2, 18);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      // Birds
      players.forEach((p) => drawBird(p, nowSec));

      // Front half of Sky Rings (3D pass-through illusion)
      rings.forEach((r) => drawRingHalf(r, true));

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife) * 0.85;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4;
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
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.restore();
      });

      callouts.forEach((c) => {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 20px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      });

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - prevTime) / 1000);
      prevTime = now;
      const nowSec = now / 1000;
      const worldW = getWorldWidth();

      if (!isPausedRef.current && !finished) {
        // Keep birds horizontally anchored relative to live viewport width
        const curBaseX = Math.max(155, Math.min(260, worldW * 0.22));
        players.forEach((p, idx) => {
          p.x = curBaseX + idx * laneStep;
        });

        if (countdownRemaining > 0) {
          countdownRemaining -= dt;
          const step = Math.ceil(countdownRemaining / 0.85);
          if (step !== lastCountdown && step > 0) {
            lastCountdown = step;
            soundEngine.playClick();
          }
          setCountdownText(countdownRemaining <= 0.4 ? 'FLY!' : step > 0 ? String(step) : 'FLY!');
          if (countdownRemaining <= 0) {
            setCountdownText('');
            soundEngine.playStartGame();
            players.forEach((p) => doFlap(p));
          }
        } else {
          timeRemaining = Math.max(0, timeRemaining - dt);
          const isFinalTen = timeRemaining <= 10;
          const scrollSpd = isFinalTen ? 305 : 240;

          if (isFinalTen && !tailwindAnnounced) {
            tailwindAnnounced = true;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            screenShake = Math.max(screenShake, 7);
            if (callouts.length >= 14) callouts.shift();
            callouts.push({
              x: worldW * 0.5,
              y: ARENA_H * 0.44,
              vy: -24,
              text: 'TAILWIND RUSH · 2X POINTS!',
              color: '#FDE047',
              life: 1.8,
            });
          }

          ringTimer -= dt;
          if (ringTimer <= 0) {
            spawnRing(worldW + 80);
            ringTimer = isFinalTen ? 1.05 : 1.35;
          }

          for (let i = rings.length - 1; i >= 0; i--) {
            rings[i].x -= scrollSpd * dt;
            if (rings[i].x < -90) rings.splice(i, 1);
          }
          for (let i = feathers.length - 1; i >= 0; i--) {
            feathers[i].x -= scrollSpd * dt;
            if (feathers[i].x < -70) feathers.splice(i, 1);
          }
          for (let i = clouds.length - 1; i >= 0; i--) {
            clouds[i].x -= scrollSpd * dt;
            if (clouds[i].x < -90) clouds.splice(i, 1);
          }

          players.forEach((p) => {
            p.flapTimer = Math.max(0, p.flapTimer - dt);
            p.stunTimer = Math.max(0, p.stunTimer - dt);
            p.wingPhase += dt * 4;

            if (p.isAi) {
              const nextRing = rings.find((r) => r.x > p.x - 16);
              const hazard = clouds.find(
                (sc) => sc.x > p.x - 20 && sc.x - p.x < 135 && Math.abs(sc.y - p.y) < sc.r + 38
              );
              let targetY = nextRing ? nextRing.y : ARENA_H * 0.45;
              if (hazard) {
                targetY = hazard.y > ARENA_H * 0.5 ? hazard.y - 95 : hazard.y + 95;
              }
              if (p.y > targetY + 16 && p.vy > -65) {
                doFlap(p);
              } else if (p.y > ARENA_H - 115) {
                doFlap(p);
              }
            } else if (flapQueueRef.current[p.id]) {
              flapQueueRef.current[p.id] = false;
              doFlap(p);
            }

            p.vy += 640 * dt;
            p.y += p.vy * dt;

            if (p.y < 54) {
              p.y = 54;
              p.vy = 20;
            }
            if (p.y > ARENA_H - 76) {
              p.y = ARENA_H - 76;
              p.vy = -215;
            }

            p.trail.push({ x: p.x - 20, y: p.y });
            if (p.trail.length > 10) p.trail.shift();

            for (const r of rings) {
              if (!p.scoredRingIds.has(r.id) && Math.abs(p.x - r.x) < 24) {
                if (Math.abs(p.y - r.y) <= r.radiusY + 8) {
                  p.scoredRingIds.add(r.id);
                  p.combo += 1;
                  if (p.combo > p.maxCombo) p.maxCombo = p.combo;
                  p.ringsCleared += 1;
                  const base = r.isRainbow ? 35 : 20;
                  const bonus = Math.min(3, p.combo - 1) * 10;
                  const pts = (base + bonus) * (isFinalTen ? 2 : 1);
                  p.score += pts;
                  soundEngine.playRingWhoosh(p.combo);
                  if (p.combo >= 2) soundEngine.playStreakChime(Math.min(4, p.combo));
                  addBurst(p.x, p.y, r.isRainbow ? '#F472B6' : '#FDE047', r.isRainbow ? 18 : 13);
                  addWave(p.x, p.y, r.isRainbow ? '#F472B6' : '#FDE047', r.isRainbow ? 96 : 74);
                  if (r.isRainbow) screenShake = Math.max(screenShake, 5);
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: p.x,
                    y: p.y - 32,
                    vy: -38,
                    text: p.combo >= 2 ? `+${pts} x${p.combo}!` : `+${pts}`,
                    color: '#FEF08A',
                    life: 0.9,
                  });
                } else if (p.x < r.x - 26) {
                  p.combo = 0;
                }
              }
            }

            for (let i = feathers.length - 1; i >= 0; i--) {
              const f = feathers[i];
              if (Math.hypot(f.x - p.x, f.y - p.y) < 38) {
                const pts = 15 * (isFinalTen ? 2 : 1);
                p.score += pts;
                soundEngine.playStarCatch(false);
                addBurst(f.x, f.y, '#FBBF24', 10);
                addWave(f.x, f.y, '#FBBF24', 60);
                if (callouts.length >= 14) callouts.shift();
                callouts.push({
                  x: f.x,
                  y: f.y - 18,
                  vy: -32,
                  text: `+${pts}`,
                  color: '#FDE047',
                  life: 0.75,
                });
                feathers.splice(i, 1);
              }
            }

            for (const sc of clouds) {
              if (!sc.hitIds.has(p.id) && Math.hypot(sc.x - p.x, sc.y - p.y) < sc.r + 22) {
                sc.hitIds.add(p.id);
                p.combo = 0;
                p.score = Math.max(0, p.score - 15);
                p.vy = 195;
                soundEngine.playMeteorHit();
                addBurst(p.x, p.y, '#94A3B8', 12);
                addWave(p.x, p.y, '#FB7185', 80);
                screenShake = Math.max(screenShake, 6);
                if (callouts.length >= 14) callouts.shift();
                callouts.push({
                  x: p.x,
                  y: p.y - 28,
                  vy: -32,
                  text: '-15 ZAP!',
                  color: '#FB7185',
                  life: 0.85,
                });
              }
            }
          });

          for (let i = shockwaves.length - 1; i >= 0; i--) {
            const sw = shockwaves[i];
            sw.life -= dt;
            const t = 1 - Math.max(0, sw.life / sw.maxLife);
            sw.radius = 10 + (sw.maxRadius - 10) * t;
            if (sw.life <= 0) shockwaves.splice(i, 1);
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

          screenShake = Math.max(0, screenShake - dt * 26);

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
      window.removeEventListener('keydown', onKeyDown);
      canvas.removeEventListener('pointerdown', onCanvasDown);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const handleCornerFlap = (slotId: 1 | 2 | 3 | 4) => {
    soundEngine.unlockNow();
    flapQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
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
        onPointerDown={() => handleCornerFlap(slotId)}
        onPointerUp={() => setPressedPads((prev) => ({ ...prev, [slotId]: false }))}
        onPointerCancel={() => setPressedPads((prev) => ({ ...prev, [slotId]: false }))}
        aria-label={`${slot.label} flap wings`}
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
          <Bird className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold opacity-95 tabular-nums">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Happy Birds"
        subtitle="Tap corner / Space / U / R to flap wings · Thread Sky Rings for streaks & dodge storm clouds!"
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
                  : 'border-sky-400/50 bg-[#141824] text-sky-200'
              }`}
            >
              {isFeverHud ? (
                <Zap className="h-3 w-3 text-amber-300" />
              ) : (
                <Timer className="h-3 w-3 text-sky-300" />
              )}
              {isFeverHud ? `RUSH 2X · ${timeLeft}s` : `${timeLeft}s`}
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
                {p.combo >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-200 drop-shadow-[0_6px_28px_rgba(245,158,11,0.85)]">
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
          gameTitle="Happy Birds"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Happy Birds"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
