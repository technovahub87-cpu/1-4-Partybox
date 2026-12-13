import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Hand, Sparkles, Timer, Wind, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface PlanePlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vy: number;
  pitch: number;
  boostTimer: number;
  boostCooldown: number;
  stunTimer: number;
  score: number;
  ringsThreaded: number;
  combo: number;
  maxCombo: number;
  trail: Array<{ x: number; y: number }>;
}

interface SkyFeature {
  id: number;
  kind: 'ring' | 'gold-ring' | 'updraft' | 'gem' | 'storm';
  x: number;
  y: number;
  vx: number;
  radius: number;
  phase: number;
  claimedBy: Set<number>;
}

const ARENA_W = 960;
const ARENA_H = 560;
const MATCH_DURATION = 45;
const FEVER_THRESHOLD = 10;

function lerpHex(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - c) + ((b >> 16) & 255) * c);
  const g = Math.round(((a >> 8) & 255) * (1 - c) + ((b >> 8) & 255) * c);
  const bl = Math.round((a & 255) * (1 - c) + (b & 255) * c);
  return `rgb(${r}, ${g}, ${bl})`;
}

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 10;
  let padTop = 8;
  let padBot = cssW >= 640 ? 120 : 110;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 244);
    const wingH = Math.max(1, cssH - 16);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 120 : 112;
    const bandW = Math.max(1, cssW - 20);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 320 && sWing >= sBand) {
      padSide = cssW >= 640 ? 122 : 112;
      padTop = 8;
      padBot = 8;
    } else {
      padSide = 10;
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

export const SkyGlidersGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<PlanePlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerYRef = useRef<Record<number, number>>({});
  const padOriginRef = useRef<Record<number, { y: number; pointerId: number } | null>>({});
  const padHeldRef = useRef<Record<number, boolean>>({});
  const boostQueueRef = useRef<Record<number, boolean>>({});

  // Lock intended landscape orientation when supported
  useEffect(() => {
    const ori = (window.screen as unknown as {
      orientation?: { lock?: (o: string) => Promise<void>; unlock?: () => void };
    })?.orientation;
    let locked = false;
    if (ori?.lock) {
      ori
        .lock('landscape')
        .then(() => {
          locked = true;
        })
        .catch(() => {});
    }
    return () => {
      if (locked) {
        try {
          ori?.unlock?.();
        } catch {
          // Ignore unlock errors
        }
      }
    };
  }, []);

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
    const baseX = 168;
    const stepX = total >= 4 ? 64 : 78;

    const players: PlanePlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: baseX + idx * stepX,
        y: 145 + (idx % 2) * 130 + Math.floor(idx / 2) * 44,
        vy: 0,
        pitch: 0,
        boostTimer: 0,
        boostCooldown: 0,
        stunTimer: 0,
        score: 0,
        ringsThreaded: 0,
        combo: 0,
        maxCombo: 1,
        trail: [],
      };
    });

    const features: SkyFeature[] = [];
    let nextFeatureId = 1;
    let spawnTimer = 0.25;
    let scrollDistance = 0;
    let stageLevel = 1;
    let themeBlend = 0;
    let feverTriggered = false;
    let screenShake = 0;

    const clouds = Array.from({ length: 12 }, (_, i) => ({
      x: i * 165,
      y: 62 + (i % 4) * 95,
      scale: 0.95 + (i % 3) * 0.36,
      speed: 32 + (i % 4) * 12,
    }));

    const windRibbons = Array.from({ length: 9 }, (_, i) => ({
      x: i * 185,
      y: 90 + (i % 5) * 85,
      len: 95 + (i % 3) * 40,
      spd: 265 + (i % 3) * 50,
    }));

    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      rot: number;
      life: number;
      maxLife: number;
      color: string;
    }> = [];

    const rings: Array<{
      x: number;
      y: number;
      r: number;
      maxR: number;
      life: number;
      color: string;
    }> = [];

    const callouts: Array<{
      x: number;
      y: number;
      text: string;
      color: string;
      life: number;
      scale: number;
    }> = [];

    const spawnBurst = (x: number, y: number, color: string, count = 20) => {
      for (let i = 0; i < count; i++) {
        if (particles.length > 200) particles.shift();
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const spd = 95 + Math.random() * 215;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: 4.5 + Math.random() * 5.5,
          rot: a,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
          color,
        });
      }
    };

    const spawnRingFx = (x: number, y: number, color: string, maxR = 115) => {
      if (rings.length > 28) rings.shift();
      rings.push({ x, y, r: 16, maxR, life: 0.42, color });
    };

    const spawnSkyFeature = (inFever: boolean) => {
      if (features.length >= 15) return;
      const roll = Math.random();
      const kind: SkyFeature['kind'] =
        roll > (inFever ? 0.7 : 0.83)
          ? 'gold-ring'
          : roll < 0.2
            ? 'storm'
            : roll < 0.38
              ? 'updraft'
              : roll < 0.56
                ? 'gem'
                : 'ring';
      features.push({
        id: nextFeatureId++,
        kind,
        x: ARENA_W + 120,
        y: 108 + Math.random() * (ARENA_H - 220),
        vx: (kind === 'storm' ? 255 : 235) * (1 + themeBlend * 0.28),
        radius: kind === 'ring' || kind === 'gold-ring' ? 56 : kind === 'storm' ? 42 : 30,
        phase: Math.random() * Math.PI * 2,
        claimedBy: new Set(),
      });
    };

    for (let i = 0; i < 4; i++) {
      features.push({
        id: nextFeatureId++,
        kind: i === 2 ? 'updraft' : 'ring',
        x: 470 + i * 195,
        y: 148 + (i % 3) * 105,
        vx: 235,
        radius: i === 2 ? 32 : 56,
        phase: i,
        claimedBy: new Set(),
      });
    }

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();

    const keyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        e.preventDefault();
        togglePause();
        return;
      }
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
      }
      keysHeldRef.current.add(k);
      if (k === ' ') boostQueueRef.current[1] = true;
      if (k === 'enter') boostQueueRef.current[2] = true;
      if (k === 'u') boostQueueRef.current[3] = true;
      if (k === 'r') boostQueueRef.current[4] = true;
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    let elapsed = 0;
    let countdownStep = 3;
    let phase: 'COUNTDOWN' | 'PLAYING' | 'DONE' = 'COUNTDOWN';
    let lastTs = performance.now();
    let rafId = 0;
    let finished = false;
    let hudSyncTimer = 0;
    let countdownClearTimer: number | null = null;

    soundEngine.playCountdownTick(false);

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;
      phase = 'DONE';

      const is2v2 = selectedMode === '2v2' && players.length === 4;
      let winningHumanIds: Array<1 | 2 | 3 | 4> = [];
      let headline = 'Alpine Sky Victory!';
      let subline = 'Cleanest stunt jet lines across the mountain thermals!';

      if (is2v2) {
        const teamA = players[0].score + players[2].score;
        const teamB = players[1].score + players[3].score;
        if (teamA > teamB) {
          winningHumanIds = [1, 3];
          headline = 'Team Red & Green Rule the Skies!';
          subline = `Team A soared to ${teamA} vs ${teamB} pts.`;
        } else if (teamB > teamA) {
          winningHumanIds = [2, 4];
          headline = 'Team Blue & Yellow Rule the Skies!';
          subline = `Team B soared to ${teamB} vs ${teamA} pts.`;
        } else {
          winningHumanIds = [1, 2, 3, 4];
          headline = 'Jetstream Tie!';
          subline = `Both air squadrons tied at ${teamA} pts!`;
        }
      } else {
        const bestScore = Math.max(...players.map((p) => p.score));
        const winners = players.filter((p) => p.score === bestScore);
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        if (winners.length > 1) {
          headline = 'Photo-Finish Sky Tie!';
          subline = `Pilots tied at ${bestScore} pts!`;
        } else if (winners[0].isAi) {
          headline = `${winners[0].name} Owned the Jetstream!`;
          subline = `Soared past storms with ${bestScore} pts.`;
        } else {
          headline = `${winners[0].name} Is Stunt Ace!`;
          subline = `Threaded ${winners[0].ringsThreaded} sky rings for ${bestScore} pts!`;
        }
      }

      soundEngine.playVictory();
      const matchRes: MatchResult = {
        headline,
        subline,
        highlights: [
          `Peak aero streak: x${Math.max(...players.map((p) => p.maxCombo))}`,
          `Total rings & boosts: ${players.reduce((s, p) => s + p.ringsThreaded, 0)}`,
        ],
        winningHumanIds,
        entries: [...players]
          .sort((a, b) => b.score - a.score)
          .map((p) => ({
            slotId: p.id,
            name: p.name,
            isAi: p.isAi,
            colorHex: p.color,
            scoreLabel: `${p.score} pts`,
            numericScore: p.score,
            isWinner: is2v2
              ? winningHumanIds.includes(p.id)
              : p.score === Math.max(...players.map((x) => x.score)),
          })),
      };
      setResult(matchRes);
      onMatchComplete(matchRes);
    };

    const drawStuntJet = (p: PlanePlayer, t: number) => {
      // Smooth continuous twin wingtip ribbon contrails
      if (p.trail.length >= 2) {
        ctx.save();
        ctx.lineCap = 'round';
        for (const offsetY of [-34, 34]) {
          ctx.beginPath();
          for (let i = 0; i < p.trail.length; i++) {
            const tp = p.trail[i];
            if (i === 0) ctx.moveTo(tp.x - 20, tp.y + offsetY);
            else ctx.lineTo(tp.x - 20, tp.y + offsetY);
          }
          ctx.strokeStyle = p.boostTimer > 0 ? 'rgba(254, 240, 138, 0.82)' : 'rgba(255, 255, 255, 0.6)';
          ctx.lineWidth = p.boostTimer > 0 ? 9 : 5.5;
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(2.18, 2.18);
      ctx.rotate(p.pitch);
      if (p.stunTimer > 0 && Math.floor(t * 18) % 2 === 0) ctx.globalAlpha = 0.45;

      // Glowing Rear Jet Afterburner Cone
      const jetLen = (p.boostTimer > 0 ? 32 : 18) + Math.sin(t * 36 + p.id) * 5;
      const jetGrad = ctx.createLinearGradient(-22, 0, -22 - jetLen, 0);
      jetGrad.addColorStop(0, '#FFFFFF');
      jetGrad.addColorStop(0.45, p.boostTimer > 0 ? '#38BDF8' : '#FACC15');
      jetGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = jetGrad;
      ctx.beginPath();
      ctx.moveTo(-22, -6);
      ctx.lineTo(-22 - jetLen, 0);
      ctx.lineTo(-22, 6);
      ctx.closePath();
      ctx.fill();

      // Rear Swept Tail Fin + Emblem Stripe
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-13, -4);
      ctx.quadraticCurveTo(-24, -20, -33, -17);
      ctx.lineTo(-26, 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Upper/Lower Swept Main Wings with Livery Stripes
      const wingGrad = ctx.createLinearGradient(-16, -26, 14, 26);
      wingGrad.addColorStop(0, '#FFFFFF');
      wingGrad.addColorStop(0.45, p.color);
      wingGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(11, -4);
      ctx.quadraticCurveTo(-8, -28, -19, -23);
      ctx.lineTo(-10, -2);
      ctx.lineTo(-19, 23);
      ctx.quadraticCurveTo(-8, 28, 11, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Twin Underwing Turbine Nacelles
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      for (const ny of [-14, 14]) {
        ctx.beginPath();
        ctx.moveTo(-10, ny - 3.2);
        ctx.lineTo(6, ny - 2.6);
        ctx.lineTo(8, ny);
        ctx.lineTo(6, ny + 2.6);
        ctx.lineTo(-10, ny + 3.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Racing Wing Chevrons
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-3, -18);
      ctx.lineTo(-13, -18);
      ctx.moveTo(-3, 18);
      ctx.lineTo(-13, 18);
      ctx.stroke();

      // Sculpted Sleek Jet Fuselage Body
      const fuseGrad = ctx.createLinearGradient(-24, -10, 34, 10);
      fuseGrad.addColorStop(0, '#1E293B');
      fuseGrad.addColorStop(0.35, p.color);
      fuseGrad.addColorStop(0.82, '#FFFFFF');
      fuseGrad.addColorStop(1, '#FACC15');
      ctx.fillStyle = fuseGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(34, 0);
      ctx.quadraticCurveTo(18, -12, -18, -8);
      ctx.lineTo(-25, -3);
      ctx.lineTo(-25, 5);
      ctx.lineTo(-18, 8);
      ctx.quadraticCurveTo(18, 12, 34, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tinted 3D Glass Bubble Cockpit Canopy + Pilot Helmet inside
      const glassGrad = ctx.createRadialGradient(8, -5, 1, 6, -3, 12);
      glassGrad.addColorStop(0, '#E0F2FE');
      glassGrad.addColorStop(0.55, '#38BDF8');
      glassGrad.addColorStop(1, '#0C4A6E');
      ctx.fillStyle = glassGrad;
      ctx.beginPath();
      ctx.ellipse(7, -4, 11.5, 5.8, -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Pilot Visor Peek
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.ellipse(7, -3.5, 4.2, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(9.5, -6.5, 4.8, 1.7, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Front Nose Spinner Cone
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(28, -3.5);
      ctx.lineTo(36, 0);
      ctx.lineTo(28, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      ctx.save();
      ctx.font = '900 17px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 5;
      const tag = p.isAi ? 'AI' : `P${p.id}`;
      ctx.strokeText(tag, p.x, p.y - 58);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, p.x, p.y - 58);
      ctx.restore();
    };

    const renderScene = () => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const t = performance.now() / 1000;
      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);

      const visLeft = -offsetX / scaleView;
      const visTop = -offsetY / scaleView;
      const visRight = (cssW - offsetX) / scaleView;
      const visBottom = (cssH - offsetY) / scaleView;

      // Smooth 3-Stage Sky Gradient across entire viewport: Daylight -> Sunset -> Aurora Overdrive
      const s1 = Math.min(1, themeBlend * 2);
      const s2 = Math.max(0, Math.min(1, (themeBlend - 0.5) * 2));
      const skyTop =
        themeBlend < 0.5
          ? lerpHex('#0284C7', '#1D4ED8', s1)
          : lerpHex('#1D4ED8', '#3B0764', s2);
      const skyMid =
        themeBlend < 0.5
          ? lerpHex('#38BDF8', '#F97316', s1)
          : lerpHex('#F97316', '#EA580C', s2);
      const skyBot =
        themeBlend < 0.5
          ? lerpHex('#E0F2FE', '#FDE68A', s1)
          : lerpHex('#FDE68A', '#FBBF24', s2);

      ctx.save();
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      const skyGrad = ctx.createLinearGradient(0, 0, 0, cssH);
      skyGrad.addColorStop(0, skyTop);
      skyGrad.addColorStop(0.58, skyMid);
      skyGrad.addColorStop(1, skyBot);
      ctx.fillStyle = skyGrad;
      ctx.fill();
      ctx.restore();

      const shakeX = screenShake > 0 ? (Math.random() - 0.5) * 12 * screenShake : 0;
      const shakeY = screenShake > 0 ? (Math.random() - 0.5) * 12 * screenShake : 0;

      ctx.save();
      ctx.translate(offsetX + shakeX, offsetY + shakeY);
      ctx.scale(scaleView, scaleView);

      const sunX = ARENA_W * 0.8;
      const sunGrad = ctx.createRadialGradient(sunX, 110, 14, sunX, 110, 190);
      sunGrad.addColorStop(0, '#FEF9C3');
      sunGrad.addColorStop(0.45, 'rgba(253, 224, 71, 0.58)');
      sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(sunX, 110, 190, 0, Math.PI * 2);
      ctx.fill();

      const cloudSpan = visRight - visLeft + 320;
      for (const cl of clouds) {
        const cx = visLeft - 140 + ((((cl.x - t * cl.speed) % cloudSpan) + cloudSpan) % cloudSpan);
        ctx.save();
        ctx.translate(cx, cl.y);
        ctx.scale(cl.scale * 1.32, cl.scale * 1.32);
        ctx.fillStyle = themeBlend > 0.35 ? 'rgba(254, 240, 138, 0.65)' : 'rgba(255, 255, 255, 0.78)';
        ctx.beginPath();
        ctx.arc(-20, 4, 20, 0, Math.PI * 2);
        ctx.arc(2, -5, 26, 0, Math.PI * 2);
        ctx.arc(26, 4, 19, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      for (const wr of windRibbons) {
        const wx = visLeft - 120 + ((((wr.x - t * wr.spd) % cloudSpan) + cloudSpan) % cloudSpan);
        ctx.beginPath();
        ctx.moveTo(wx, wr.y);
        ctx.lineTo(wx + wr.len, wr.y);
        ctx.stroke();
      }

      // Layered Parallax Mountain Horizon extending edge-to-edge
      ctx.fillStyle = themeBlend < 0.5 ? lerpHex('#0F294A', '#312E81', s1) : lerpHex('#312E81', '#4C1D95', s2);
      ctx.beginPath();
      ctx.moveTo(visLeft - 30, visBottom + 30);
      for (let x = visLeft - 30; x <= visRight + 90; x += 65) {
        const y = ARENA_H - 64 - Math.abs(Math.sin((x + scrollDistance * 0.32) * 0.009)) * 88;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(visRight + 30, visBottom + 30);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = themeBlend < 0.5 ? lerpHex('#0D9488', '#4338CA', s1) : lerpHex('#4338CA', '#7C2D12', s2);
      ctx.beginPath();
      ctx.moveTo(visLeft - 30, visBottom + 30);
      for (let x = visLeft - 30; x <= visRight + 90; x += 55) {
        const y = ARENA_H - 36 - Math.abs(Math.cos((x + scrollDistance * 0.55) * 0.012)) * 46;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(visRight + 30, visBottom + 30);
      ctx.closePath();
      ctx.fill();

      for (const ft of features) {
        ctx.save();
        const bob = Math.sin(t * 4 + ft.phase) * 6;
        ctx.translate(ft.x, ft.y + bob);

        if (ft.kind === 'ring' || ft.kind === 'gold-ring') {
          const isGold = ft.kind === 'gold-ring';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 17;
          ctx.beginPath();
          ctx.ellipse(0, 0, 24, ft.radius, 0, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = isGold ? '#FACC15' : '#22D3EE';
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.ellipse(0, 0, 24, ft.radius, 0, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(-2, -4, 21, ft.radius - 4, 0, -0.9, 0.9);
          ctx.stroke();
        } else if (ft.kind === 'updraft') {
          ctx.strokeStyle = '#E0F2FE';
          ctx.lineWidth = 6;
          for (let s = 0; s < 3; s++) {
            const sy = 18 - s * 18 + Math.sin(t * 9 + s) * 4;
            ctx.beginPath();
            ctx.arc(0, sy, 28 - s * 4, Math.PI, 0);
            ctx.stroke();
          }
        } else if (ft.kind === 'gem') {
          const gemGrad = ctx.createRadialGradient(-5, -6, 3, 0, 0, 28);
          gemGrad.addColorStop(0, '#D1FAE5');
          gemGrad.addColorStop(0.55, '#34D399');
          gemGrad.addColorStop(1, '#047857');
          ctx.fillStyle = gemGrad;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 4.5;
          ctx.beginPath();
          ctx.moveTo(0, -30);
          ctx.lineTo(25, 0);
          ctx.lineTo(0, 30);
          ctx.lineTo(-25, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = '#334155';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.arc(-19, 4, 24, 0, Math.PI * 2);
          ctx.arc(4, -8, 29, 0, Math.PI * 2);
          ctx.arc(27, 5, 22, 0, Math.PI * 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#FACC15';
          ctx.beginPath();
          ctx.moveTo(2, 4);
          ctx.lineTo(-10, 26);
          ctx.lineTo(1, 26);
          ctx.lineTo(-7, 44);
          ctx.lineTo(16, 17);
          ctx.lineTo(5, 17);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      for (const rg of rings) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, rg.life / 0.42);
        ctx.strokeStyle = rg.color;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.moveTo(0, -pt.r);
        ctx.lineTo(pt.r * 0.6, 0);
        ctx.lineTo(0, pt.r);
        ctx.lineTo(-pt.r * 0.6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      for (const p of players) drawStuntJet(p, t);

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.6);
        ctx.font = `900 ${Math.round(20 * c.scale)}px Outfit, sans-serif`;
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5.5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const dt = isPausedRef.current ? 0 : rawDt;

      if (dt > 0 && !finished) {
        elapsed += dt;
        screenShake = Math.max(0, screenShake - dt * 1.9);

        if (phase === 'COUNTDOWN') {
          const nextCount = Math.ceil(3 - elapsed);
          if (nextCount > 0 && nextCount !== countdownStep) {
            countdownStep = nextCount;
            setCountdownText(String(nextCount));
            soundEngine.playCountdownTick(false);
          } else if (elapsed >= 3) {
            phase = 'PLAYING';
            elapsed = 0;
            setCountdownText('SOAR!');
            soundEngine.playStartGame();
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 580);
          }
        } else if (phase === 'PLAYING') {
          const remaining = Math.max(0, MATCH_DURATION - elapsed);
          themeBlend = Math.min(1, elapsed / MATCH_DURATION);
          const inFever = remaining <= FEVER_THRESHOLD;
          const feverMult = inFever ? 2 : 1;
          scrollDistance += (inFever ? 290 : 225) * dt;

          if (remaining <= 28 && stageLevel === 1) {
            stageLevel = 2;
            soundEngine.playPowerUp();
            callouts.push({
              x: ARENA_W * 0.5,
              y: ARENA_H * 0.35,
              text: 'SUNSET TURBO!',
              color: '#FEF08A',
              life: 1.25,
              scale: 1.45,
            });
          }

          if (inFever && !feverTriggered) {
            feverTriggered = true;
            stageLevel = 3;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            screenShake = 0.5;
            callouts.push({
              x: ARENA_W * 0.5,
              y: ARENA_H * 0.35,
              text: 'JETSTREAM OVERDRIVE 2X!',
              color: '#FEF08A',
              life: 1.35,
              scale: 1.55,
            });
          }

          spawnTimer -= dt;
          if (spawnTimer <= 0) {
            spawnTimer = inFever ? 0.48 : 0.74;
            spawnSkyFeature(inFever);
          }

          const held = keysHeldRef.current;

          for (const p of players) {
            p.boostTimer = Math.max(0, p.boostTimer - dt);
            p.boostCooldown = Math.max(0, p.boostCooldown - dt);
            p.stunTimer = Math.max(0, p.stunTimer - dt);

            let inputY = 0;

            if (p.isAi) {
              let bestFeat: SkyFeature | null = null;
              let bestScore = -9999;
              for (const ft of features) {
                if (ft.x < p.x - 10 || ft.claimedBy.has(p.id) || ft.kind === 'storm') continue;
                const dist = Math.hypot(ft.x - p.x, ft.y - p.y);
                const val = (ft.kind === 'gold-ring' ? 240 : 120) - dist * 0.42;
                if (val > bestScore) {
                  bestScore = val;
                  bestFeat = ft;
                }
              }
              if (bestFeat) {
                inputY = Math.max(-1, Math.min(1, (bestFeat.y - p.y) / 65));
              }
              for (const ft of features) {
                if (ft.kind === 'storm' && ft.x > p.x - 20 && ft.x - p.x < 175 && Math.abs(ft.y - p.y) < 74) {
                  inputY = p.y < ft.y ? -1 : 1;
                  if (p.boostCooldown <= 0) boostQueueRef.current[p.id] = true;
                }
              }
            } else {
              const padY = padSteerYRef.current[p.id] ?? 0;
              inputY = padY;
              if (p.id === 1) {
                if (held.has('w')) inputY -= 1;
                if (held.has('s')) inputY += 1;
              } else if (p.id === 2) {
                if (held.has('arrowup')) inputY -= 1;
                if (held.has('arrowdown')) inputY += 1;
              } else if (p.id === 3) {
                if (held.has('i')) inputY -= 1;
                if (held.has('k')) inputY += 1;
              } else if (p.id === 4) {
                if (held.has('t')) inputY -= 1;
                if (held.has('g')) inputY += 1;
              }
              if (padHeldRef.current[p.id] && Math.abs(padY) < 0.12) {
                inputY = -0.58;
              }
            }

            inputY = Math.max(-1, Math.min(1, inputY));

            if (boostQueueRef.current[p.id]) {
              boostQueueRef.current[p.id] = false;
              if (p.boostCooldown <= 0 && p.stunTimer <= 0) {
                p.boostTimer = 0.44;
                p.boostCooldown = 0.85;
                soundEngine.playRingWhoosh();
                spawnRingFx(p.x, p.y, p.color, 96);
              }
            }

            const targetVy = inputY * 340 + (inputY === 0 ? 40 : 0);
            p.vy += (targetVy - p.vy) * Math.min(1, dt * 6.5);
            p.y = Math.max(96, Math.min(ARENA_H - 102, p.y + p.vy * dt));
            p.pitch = Math.max(-0.52, Math.min(0.52, p.vy / 520));

            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 10) p.trail.shift();
          }

          for (let i = features.length - 1; i >= 0; i--) {
            const ft = features[i];
            ft.x -= ft.vx * dt;

            for (const p of players) {
              if (ft.claimedBy.has(p.id)) continue;
              const dist = Math.hypot(p.x - ft.x, p.y - ft.y);
              const hitRadius = ft.kind === 'ring' || ft.kind === 'gold-ring' ? ft.radius + 28 : ft.radius + 34;

              if (dist <= hitRadius) {
                ft.claimedBy.add(p.id);
                if (ft.kind === 'storm') {
                  if (p.boostTimer > 0) {
                    p.score += 12 * feverMult;
                    spawnBurst(ft.x, ft.y, '#67E8F9', 16);
                  } else if (p.stunTimer <= 0) {
                    p.stunTimer = 0.75;
                    p.combo = 0;
                    p.score = Math.max(0, p.score - 6);
                    screenShake = Math.max(screenShake, 0.35);
                    soundEngine.playBombHit();
                    spawnBurst(p.x, p.y, '#FACC15', 18);
                    callouts.push({
                      x: p.x,
                      y: p.y - 30,
                      text: 'STORM HIT!',
                      color: '#FEF08A',
                      life: 0.75,
                      scale: 1.08,
                    });
                  }
                } else if (ft.kind === 'updraft') {
                  p.vy = -285;
                  p.score += 12 * feverMult;
                  soundEngine.playJump();
                  spawnRingFx(ft.x, ft.y, '#A5F3FC', 102);
                  callouts.push({
                    x: p.x,
                    y: p.y - 30,
                    text: 'UPDRAFT!',
                    color: '#A5F3FC',
                    life: 0.75,
                    scale: 1.12,
                  });
                } else {
                  p.ringsThreaded += 1;
                  p.combo += 1;
                  const mult = Math.min(4, p.combo);
                  if (mult > p.maxCombo) p.maxCombo = mult;
                  const base = ft.kind === 'gold-ring' ? 28 : ft.kind === 'gem' ? 16 : 14;
                  const pts = base * mult * feverMult;
                  p.score += pts;
                  soundEngine.playStarCatch(ft.kind === 'gold-ring');
                  if (mult >= 2) soundEngine.playStreakChime(mult);
                  spawnBurst(ft.x, ft.y, ft.kind === 'gold-ring' ? '#FACC15' : '#22D3EE', 18);
                  spawnRingFx(ft.x, ft.y, p.color, 98);
                  callouts.push({
                    x: ft.x,
                    y: ft.y - 30,
                    text: mult >= 2 ? `+${pts} x${mult}!` : `+${pts}`,
                    color: ft.kind === 'gold-ring' ? '#FEF08A' : '#E0F2FE',
                    life: 0.8,
                    scale: ft.kind === 'gold-ring' ? 1.24 : 1.08,
                  });
                }
                syncHud();
              }
            }

            if (ft.x < -140) features.splice(i, 1);
          }

          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.life -= dt;
            if (pt.life <= 0) particles.splice(i, 1);
          }
          for (let i = rings.length - 1; i >= 0; i--) {
            const rg = rings[i];
            rg.r += (rg.maxR - rg.r) * Math.min(1, dt * 10);
            rg.life -= dt;
            if (rg.life <= 0) rings.splice(i, 1);
          }
          for (let i = callouts.length - 1; i >= 0; i--) {
            const c = callouts[i];
            c.y -= 34 * dt;
            c.life -= dt;
            if (c.life <= 0) callouts.splice(i, 1);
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
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { y: e.clientY, pointerId: e.pointerId };
    padSteerYRef.current[slotId] = 0;
    padHeldRef.current[slotId] = true;
    boostQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerYRef.current[slotId] = Math.max(-1, Math.min(1, (e.clientY - origin.y) / 28));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerYRef.current[slotId] = 0;
    padHeldRef.current[slotId] = false;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const mult = Math.min(4, Math.max(1, hud.combo));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} stunt jet dive climb and boost`}
        style={{
          ...(pressed
            ? {
                borderColor: '#38BDF8',
                boxShadow: `0 0 36px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Wind className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-amber-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold opacity-95">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Sky Gliders"
        subtitle="Drag Up/Down or hold pad to steer jet · Tap / Space for Afterburner Boost through sky rings!"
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
                  ? 'border-amber-300 bg-orange-950 text-amber-200 animate-pulse'
                  : 'border-sky-400/50 bg-[#141824] text-sky-200'
              }`}
            >
              <Timer className="h-3 w-3 text-sky-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                JETSTREAM 2X
              </span>
            )}
            {hudPlayers.map((p) => {
              const mult = Math.min(4, Math.max(1, p.combo));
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
                      <Sparkles className="h-3 w-3" />x{mult}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        }
      />

      <div className="relative flex flex-1 h-full w-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-200 drop-shadow-[0_6px_28px_rgba(14,165,233,0.85)]">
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
          gameTitle="Sky Gliders"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Sky Gliders"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
