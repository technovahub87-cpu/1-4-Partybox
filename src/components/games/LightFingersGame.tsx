import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Gem, Hand, Sparkles, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface ThiefRunner {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  blinkTimer: number;
  blinkCooldown: number;
  stunTimer: number;
  invulnTimer: number;
  score: number;
  prisms: number;
  diamonds: number;
  trail: Array<{ x: number; y: number }>;
}

interface CrystalPrism {
  id: number;
  tier: 'sapphire' | 'emerald' | 'diamond';
  x: number;
  y: number;
  rot: number;
  points: number;
  radius: number;
}

interface LaserBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  phase: number;
  speed: number;
  baseX: number;
  baseY: number;
  length: number;
}

interface VaultParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatBadge {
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

function distPointToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export const LightFingersGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<ThiefRunner[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padBlinkQueueRef = useRef<Record<number, boolean>>({});
  const canvasTargetRef = useRef<{ active: boolean; x: number; y: number; blink: boolean }>({
    active: false,
    x: ARENA_W / 2,
    y: ARENA_H / 2,
    blink: false,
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
    const spawns = [
      { x: 185, y: 455 },
      { x: ARENA_W - 185, y: 455 },
      { x: 185, y: 150 },
      { x: ARENA_W - 185, y: 150 },
    ];

    const players: ThiefRunner[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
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
        angle: 0,
        blinkTimer: 0,
        blinkCooldown: 0,
        stunTimer: 0,
        invulnTimer: 0,
        score: 0,
        prisms: 0,
        diamonds: 0,
        trail: [],
      };
    });

    let prismIdCounter = 1;
    const prisms: CrystalPrism[] = [];
    const lasers: LaserBeam[] = [
      { x1: 0, y1: 0, x2: 0, y2: 0, phase: 0, speed: 0.95, baseX: 330, baseY: 220, length: 145 },
      { x1: 0, y1: 0, x2: 0, y2: 0, phase: 1.6, speed: -0.9, baseX: 710, baseY: 380, length: 145 },
      { x1: 0, y1: 0, x2: 0, y2: 0, phase: 0.8, speed: 1.15, baseX: 520, baseY: 300, length: 130 },
    ];
    const particles: VaultParticle[] = [];
    const badges: FloatBadge[] = [];

    const spawnPrism = (forceDiamond = false) => {
      const r = Math.random();
      const tier: CrystalPrism['tier'] = forceDiamond
        ? 'diamond'
        : r < 0.18
        ? 'diamond'
        : r < 0.52
        ? 'emerald'
        : 'sapphire';
      prisms.push({
        id: prismIdCounter++,
        tier,
        x: 105 + Math.random() * (ARENA_W - 210),
        y: 95 + Math.random() * (ARENA_H - 190),
        rot: Math.random() * Math.PI * 2,
        points: tier === 'diamond' ? 55 : tier === 'emerald' ? 30 : 20,
        radius: tier === 'diamond' ? 28 : 23,
      });
    };

    for (let i = 0; i < 8; i++) spawnPrism(i === 0);

    const addBurst = (x: number, y: number, color: string, count = 14) => {
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const s = 70 + Math.random() * 165;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          r: 2.5 + Math.random() * 3.8,
          color,
          life: 0.4 + Math.random() * 0.25,
          maxLife: 0.65,
        });
      }
    };

    const triggerBlink = (p: ThiefRunner) => {
      if (p.blinkCooldown > 0 || p.stunTimer > 0) return;
      p.blinkTimer = 0.26;
      p.blinkCooldown = 1.0;
      const spd = 610;
      p.vx = Math.cos(p.angle) * spd;
      p.vy = Math.sin(p.angle) * spd;
      soundEngine.playPrismBeam();
      addBurst(p.x, p.y, '#C4B5FD', 10);
    };

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();

    let lastCountdown = 3;
    let countdownRemaining = 2.6;
    let timeRemaining = MATCH_DURATION;
    let prismSpawnTimer = 0.65;
    let hudTimer = 0;
    let vaultSurge = false;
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
          headline: tie ? 'Crystal Heist Tie!' : teamAWins ? 'Team P1 & P3 Master the Vault!' : 'Team P2 & P4 Master the Vault!',
          subline: `Team A: ${teamA} pts · Team B: ${teamB} pts`,
          highlights: players.map((p) => `${p.name}: ${p.prisms} prisms (${p.diamonds} diamonds)`),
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
        headline: tie ? 'Vault Heist Tie!' : `${winners[0].name} Owns the Prisms!`,
        subline: tie
          ? `${winners.map((w) => w.name).join(' & ')} tied at ${topScore} pts!`
          : `Snatched ${winners[0].prisms} crystal prisms for ${topScore} pts!`,
        highlights: sorted.map((p) => `${p.name}: ${p.score} pts (${p.diamonds} diamonds)`),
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
        padBlinkQueueRef.current[1] = true;
      } else if (e.code === 'Enter') {
        if (playerCount === 1) padBlinkQueueRef.current[1] = true;
        else padBlinkQueueRef.current[2] = true;
      } else if (e.code === 'KeyU') {
        padBlinkQueueRef.current[3] = true;
      } else if (e.code === 'KeyR') {
        padBlinkQueueRef.current[4] = true;
      } else if (e.code === 'Escape') {
        togglePause();
      }
    };
    const keyUp = (e: KeyboardEvent) => keysHeldRef.current.delete(e.code);

    const toArenaPos = (clientX: number, clientY: number) =>
      clientToArena(canvas, clientX, clientY, ARENA_W, ARENA_H);

    const onCanvasDown = (e: PointerEvent) => {
      if (playerCount !== 1) return;
      const pt = toArenaPos(e.clientX, e.clientY);
      canvasTargetRef.current = { active: true, x: pt.x, y: pt.y, blink: true };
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

    const drawPrism = (pr: CrystalPrism, nowSec: number) => {
      ctx.save();
      ctx.translate(pr.x, pr.y);

      const pulse = 1 + Math.sin(nowSec * 6 + pr.id) * 0.08;
      ctx.scale(pulse, pulse);

      const glowColors =
        pr.tier === 'diamond'
          ? ['rgba(244,114,182,0.58)', '#FBCFE8', '#EC4899', '#8B5CF6']
          : pr.tier === 'emerald'
          ? ['rgba(52,211,153,0.48)', '#D1FAE5', '#10B981', '#047857']
          : ['rgba(56,189,248,0.48)', '#E0F2FE', '#38BDF8', '#1D4ED8'];

      // Refracted rainbow rays
      ctx.save();
      ctx.rotate(pr.rot * 0.5);
      for (let r = 0; r < 4; r++) {
        ctx.rotate(Math.PI / 2);
        const rayGrad = ctx.createLinearGradient(0, 0, pr.radius * 2.1, 0);
        rayGrad.addColorStop(0, glowColors[0]);
        rayGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = rayGrad;
        ctx.beginPath();
        ctx.moveTo(0, -3);
        ctx.lineTo(pr.radius * 2.1, -9);
        ctx.lineTo(pr.radius * 2.1, 9);
        ctx.lineTo(0, 3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, pr.radius + 14);
      halo.addColorStop(0, glowColors[0]);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, pr.radius + 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(pr.rot);
      const r = pr.radius;
      const bodyGrad = ctx.createLinearGradient(-r, -r, r, r);
      bodyGrad.addColorStop(0, glowColors[1]);
      bodyGrad.addColorStop(0.5, glowColors[2]);
      bodyGrad.addColorStop(1, glowColors[3]);
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.78, -r * 0.2);
      ctx.lineTo(r * 0.5, r);
      ctx.lineTo(-r * 0.5, r);
      ctx.lineTo(-r * 0.78, -r * 0.2);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Facet highlight
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.35, -r * 0.1);
      ctx.lineTo(0, r * 0.4);
      ctx.lineTo(-r * 0.35, -r * 0.1);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    };

    const drawRunner = (p: ThiefRunner, nowSec: number) => {
      ctx.save();
      if (p.trail.length > 1) {
        for (let i = 0; i < p.trail.length - 1; i++) {
          ctx.strokeStyle = p.blinkTimer > 0 ? '#E9D5FF' : p.color;
          ctx.globalAlpha = ((i + 1) / p.trail.length) * (p.blinkTimer > 0 ? 0.6 : 0.25);
          ctx.lineWidth = p.blinkTimer > 0 ? 12 : 7;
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
      ctx.scale(1.24, 1.24);
      if (p.invulnTimer > 0 && Math.floor(nowSec * 16) % 2 === 0) {
        ctx.globalAlpha = 0.52;
      }

      // Shadow
      ctx.fillStyle = 'rgba(2, 6, 23, 0.52)';
      ctx.beginPath();
      ctx.ellipse(2, 14, 24, 13, 0, 0, Math.PI * 2);
      ctx.fill();

      if (p.blinkTimer > 0) {
        const aura = ctx.createRadialGradient(0, 0, 10, 0, 0, 44);
        aura.addColorStop(0, 'rgba(233,213,255,0.8)');
        aura.addColorStop(1, 'rgba(167,139,250,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(0, 0, 44, 0, Math.PI * 2);
        ctx.fill();
      }

      // Stealth Cloak & Shoulders
      const suitGrad = ctx.createRadialGradient(-6, -8, 4, 0, 0, 28);
      suitGrad.addColorStop(0, '#475569');
      suitGrad.addColorStop(0.55, '#1E293B');
      suitGrad.addColorStop(1, '#090D16');
      ctx.fillStyle = suitGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Glowing Thief Mask Visor facing angle
      ctx.save();
      ctx.rotate(p.angle);
      ctx.fillStyle = '#020617';
      ctx.beginPath();
      ctx.roundRect(2, -13, 18, 26, 9);
      ctx.fill();

      const visorGrad = ctx.createLinearGradient(5, -9, 17, 9);
      visorGrad.addColorStop(0, '#FEF08A');
      visorGrad.addColorStop(0.5, p.color);
      visorGrad.addColorStop(1, '#38BDF8');
      ctx.fillStyle = visorGrad;
      ctx.beginPath();
      ctx.roundRect(6, -10, 11, 20, 5);
      ctx.fill();
      ctx.restore();

      // Player Tag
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
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#070314');

      // Crystal Vault Floor
      const bgRadius = Math.max(stage.visibleW, stage.visibleH) * 0.65;
      const bg = ctx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, 40, ARENA_W / 2, ARENA_H / 2, bgRadius);
      bg.addColorStop(0, '#221048');
      bg.addColorStop(0.65, '#12082B');
      bg.addColorStop(1, '#070314');
      ctx.fillStyle = bg;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Marble Grid Lines
      ctx.strokeStyle = 'rgba(167,139,250,0.12)';
      ctx.lineWidth = 1.5;
      const startGridX = Math.floor(stage.visibleLeft / 72) * 72;
      for (let x = startGridX; x < stage.visibleRight; x += 72) {
        ctx.beginPath();
        ctx.moveTo(x, stage.visibleTop);
        ctx.lineTo(x, stage.visibleBottom);
        ctx.stroke();
      }
      const startGridY = Math.floor(stage.visibleTop / 72) * 72;
      for (let y = startGridY; y < stage.visibleBottom; y += 72) {
        ctx.beginPath();
        ctx.moveTo(stage.visibleLeft, y);
        ctx.lineTo(stage.visibleRight, y);
        ctx.stroke();
      }

      // Sweeping Volumetric Spotlight Cones
      for (let s = 0; s < 2; s++) {
        const originX = s === 0 ? 180 : ARENA_W - 180;
        const sweep = Math.sin(nowSec * 0.9 + s * 2) * 0.45 + Math.PI / 2;
        ctx.save();
        ctx.translate(originX, stage.visibleTop);
        ctx.rotate(sweep - Math.PI / 2);
        const coneH = stage.visibleH + 100;
        const coneGrad = ctx.createLinearGradient(0, 0, 0, coneH);
        coneGrad.addColorStop(0, 'rgba(196,181,253,0.14)');
        coneGrad.addColorStop(1, 'rgba(196,181,253,0)');
        ctx.fillStyle = coneGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-160, coneH);
        ctx.lineTo(160, coneH);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Ruby Security Lasers + Emitter Hubs
      lasers.forEach((l) => {
        ctx.save();
        ctx.shadowColor = '#FB7185';
        ctx.shadowBlur = 16;
        ctx.strokeStyle = 'rgba(244,63,94,0.88)';
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(l.x1, l.y1);
        ctx.lineTo(l.x2, l.y2);
        ctx.stroke();

        ctx.strokeStyle = '#FFF1F2';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(l.x1, l.y1);
        ctx.lineTo(l.x2, l.y2);
        ctx.stroke();

        // Emitter center hub
        ctx.fillStyle = '#1E293B';
        ctx.beginPath();
        ctx.arc(l.baseX, l.baseY, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FB7185';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
      });

      prisms.forEach((pr) => drawPrism(pr, nowSec));
      players.forEach((p) => drawRunner(p, nowSec));

      particles.forEach((pt) => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      badges.forEach((b) => {
        ctx.save();
        ctx.globalAlpha = Math.min(1, b.life * 1.4);
        ctx.font = '900 18px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(2,6,23,0.9)';
        ctx.lineWidth = 4;
        ctx.strokeText(b.text, b.x, b.y);
        ctx.fillStyle = b.color;
        ctx.fillText(b.text, b.x, b.y);
        ctx.restore();
      });

      endFullStage(ctx);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prevTime) / 1000);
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
          setCountdownText(countdownRemaining <= 0.4 ? 'HEIST!' : step > 0 ? String(step) : 'HEIST!');
          if (countdownRemaining <= 0) {
            setCountdownText('');
            soundEngine.playStartGame();
          }
        } else {
          timeRemaining = Math.max(0, timeRemaining - dt);
          const isFinalTen = timeRemaining <= 10;

          if (isFinalTen && !vaultSurge) {
            vaultSurge = true;
            soundEngine.playPowerUp();
            badges.push({
              x: ARENA_W / 2,
              y: ARENA_H / 2 - 20,
              vy: -26,
              text: 'DIAMOND VAULT · 2X POINTS!',
              color: '#FDE047',
              life: 1.8,
            });
          }

          // Update lasers
          lasers.forEach((l) => {
            l.phase += dt * l.speed * (isFinalTen ? 1.25 : 1);
            l.x1 = l.baseX - Math.cos(l.phase) * l.length;
            l.y1 = l.baseY - Math.sin(l.phase) * l.length;
            l.x2 = l.baseX + Math.cos(l.phase) * l.length;
            l.y2 = l.baseY + Math.sin(l.phase) * l.length;
          });

          prismSpawnTimer -= dt;
          if (prismSpawnTimer <= 0 && prisms.length < 10) {
            spawnPrism(isFinalTen && Math.random() < 0.45);
            prismSpawnTimer = isFinalTen ? 0.55 : 0.85;
          }
          prisms.forEach((pr) => {
            pr.rot += dt * 1.4;
          });

          const keys = keysHeldRef.current;

          players.forEach((p) => {
            p.blinkTimer = Math.max(0, p.blinkTimer - dt);
            p.blinkCooldown = Math.max(0, p.blinkCooldown - dt);
            p.stunTimer = Math.max(0, p.stunTimer - dt);
            p.invulnTimer = Math.max(0, p.invulnTimer - dt);

            if (p.stunTimer > 0) {
              p.vx *= 0.9;
              p.vy *= 0.9;
            } else {
              let ix = 0;
              let iy = 0;
              if (p.isAi) {
                let bestScore = -Infinity;
                let tx = ARENA_W / 2;
                let ty = ARENA_H / 2;
                for (const pr of prisms) {
                  const d = Math.hypot(pr.x - p.x, pr.y - p.y);
                  const val = pr.points * 3 - d * 0.28;
                  if (val > bestScore) {
                    bestScore = val;
                    tx = pr.x;
                    ty = pr.y;
                  }
                }
                ix = tx - p.x;
                iy = ty - p.y;
                const dm = Math.hypot(ix, iy) || 1;
                ix /= dm;
                iy /= dm;
                for (const l of lasers) {
                  const dl = distPointToSegment(p.x, p.y, l.x1, l.y1, l.x2, l.y2);
                  if (dl < 48 && p.blinkCooldown <= 0) {
                    p.angle = Math.atan2(iy, ix);
                    triggerBlink(p);
                  }
                }
              } else {
                if (padBlinkQueueRef.current[p.id]) {
                  padBlinkQueueRef.current[p.id] = false;
                  triggerBlink(p);
                }
                if (p.id === 1 && playerCount === 1 && canvasTargetRef.current.active) {
                  const dx = canvasTargetRef.current.x - p.x;
                  const dy = canvasTargetRef.current.y - p.y;
                  const d = Math.hypot(dx, dy);
                  if (d > 14) {
                    ix = dx / d;
                    iy = dy / d;
                  }
                  if (canvasTargetRef.current.blink) {
                    canvasTargetRef.current.blink = false;
                    if (d > 16) p.angle = Math.atan2(dy, dx);
                    triggerBlink(p);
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
              if (p.blinkTimer <= 0) {
                if (mag > 0.1) {
                  p.vx = (ix / mag) * 320;
                  p.vy = (iy / mag) * 320;
                  p.angle = Math.atan2(p.vy, p.vx);
                } else {
                  p.vx *= 0.84;
                  p.vy *= 0.84;
                }
              }
            }

            p.x = Math.max(54, Math.min(ARENA_W - 54, p.x + p.vx * dt));
            p.y = Math.max(54, Math.min(ARENA_H - 54, p.y + p.vy * dt));
            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 8) p.trail.shift();

            // Laser hit check (blinking grants phase invulnerability!)
            if (p.blinkTimer <= 0 && p.invulnTimer <= 0) {
              for (const l of lasers) {
                if (distPointToSegment(p.x, p.y, l.x1, l.y1, l.x2, l.y2) < 25) {
                  p.stunTimer = 0.55;
                  p.invulnTimer = 1.2;
                  p.score = Math.max(0, p.score - 15);
                  p.vx = -Math.cos(p.angle) * 260;
                  p.vy = -Math.sin(p.angle) * 260;
                  soundEngine.playLaserZap();
                  addBurst(p.x, p.y, '#FB7185', 14);
                  badges.push({
                    x: p.x,
                    y: p.y - 26,
                    vy: -36,
                    text: '-15 ZAP!',
                    color: '#FB7185',
                    life: 0.9,
                  });
                  break;
                }
              }
            }

            // Collect Crystal Prisms
            for (let i = prisms.length - 1; i >= 0; i--) {
              const pr = prisms[i];
              if (Math.hypot(pr.x - p.x, pr.y - p.y) < 34 + pr.radius) {
                const pts = pr.points * (isFinalTen ? 2 : 1);
                p.score += pts;
                p.prisms += 1;
                if (pr.tier === 'diamond') p.diamonds += 1;
                soundEngine.playPrismBeam();
                addBurst(
                  pr.x,
                  pr.y,
                  pr.tier === 'diamond' ? '#F472B6' : pr.tier === 'emerald' ? '#34D399' : '#38BDF8',
                  pr.tier === 'diamond' ? 18 : 11
                );
                badges.push({
                  x: pr.x,
                  y: pr.y - 16,
                  vy: -36,
                  text: `+${pts}`,
                  color: pr.tier === 'diamond' ? '#FDE047' : '#A7F3D0',
                  life: 0.85,
                });
                prisms.splice(i, 1);
              }
            }
          });

          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.life -= dt;
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            if (pt.life <= 0) particles.splice(i, 1);
          }
          for (let i = badges.length - 1; i >= 0; i--) {
            const b = badges[i];
            b.life -= dt;
            b.y += b.vy * dt;
            if (b.life <= 0) badges.splice(i, 1);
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
    padBlinkQueueRef.current[slotId] = true;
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
        aria-label={`${slot.label} move and phase blink`}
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
          <Gem className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold opacity-95">
          <Hand className="h-3 w-3" aria-hidden="true" />
          Blink!
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Light Fingers"
        subtitle="Drag pad / keys to snatch crystal prisms · Tap corner / Space to Phase Blink right through lasers!"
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
                  : 'border-violet-400/50 bg-[#141824] text-violet-200'
              }`}
            >
              <Timer className="h-3 w-3 text-violet-300" />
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
                {p.diamonds > 0 && <Sparkles className="h-3 w-3 text-pink-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-violet-200 drop-shadow-[0_6px_28px_rgba(139,92,246,0.85)]">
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
          gameTitle="Light Fingers"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Light Fingers"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
