import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface FoundryRunner {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  stride: number;
  dashTimer: number;
  dashCooldown: number;
  stunTimer: number;
  score: number;
  streak: number;
  bestStreak: number;
  passes: number;
  closeCalls: number;
  blastsSurvived: number;
  orbs: number;
  trail: Array<{ x: number; y: number }>;
}

interface CoolantOrb {
  id: number;
  x: number;
  y: number;
  phase: number;
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 48;
const DECK_PAD_X = 68;
const DECK_PAD_Y = 48;
const SURGE_THRESHOLD = 12;

export const HotPotatoGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<FoundryRunner[]>([]);
  const [holderId, setHolderId] = useState<number>(1);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padDashQueueRef = useRef<Record<number, boolean>>({});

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

    const deckL = DECK_PAD_X;
    const deckR = ARENA_W - DECK_PAD_X;
    const deckT = DECK_PAD_Y;
    const deckB = ARENA_H - DECK_PAD_Y;
    const deckW = deckR - deckL;
    const deckH = deckB - deckT;

    const total = playerCount === 1 ? 2 : playerCount;
    const spawns = [
      { x: deckL + 150, y: deckB - 110 },
      { x: deckR - 150, y: deckT + 110 },
      { x: deckL + 150, y: deckT + 110 },
      { x: deckR - 150, y: deckB - 110 },
    ];

    const players: FoundryRunner[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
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
        facing: idx % 2 === 0 ? 0 : Math.PI,
        stride: idx * 1.1,
        dashTimer: 0,
        dashCooldown: 0,
        stunTimer: 0,
        score: 0,
        streak: 1,
        bestStreak: 1,
        passes: 0,
        closeCalls: 0,
        blastsSurvived: 0,
        orbs: 0,
        trail: [],
      };
    });

    const isTeammate = (a: FoundryRunner, b: FoundryRunner) => {
      if (selectedMode !== '2v2') return false;
      return (a.id === 1 || a.id === 3) === (b.id === 1 || b.id === 3);
    };

    const nextMultiplier = (cur: number) => {
      if (cur < 2) return 2;
      if (cur < 3) return 3;
      return 5;
    };

    let currentHolderIdx = Math.floor(Math.random() * players.length);
    let fuseMax = 6.8;
    let fuseLeft = fuseMax;
    let passImmunity = 0;
    let tickAccum = 0;
    let smokeAccum = 0;
    let screenShake = 0;
    let surgeAnnounced = false;

    const orbs: CoolantOrb[] = [];
    let orbSpawnTimer = 1.8;
    let nextOrbId = 1;

    const embers = Array.from({ length: 34 }, (_, i) => ({
      x: (i * 137) % ARENA_W,
      y: (i * 89) % ARENA_H,
      r: 1.6 + (i % 3) * 1.0,
      vy: 22 + (i % 4) * 10,
      phase: i * 0.7,
    }));

    const smokePuffs: SmokePuff[] = [];
    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      maxLife: number;
      size: number;
    }> = [];
    const shockwaves: Array<{ x: number; y: number; r: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 1.9;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p, trail: [] })));
      setHolderId(players[currentHolderIdx].id);
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 110) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 75 + Math.random() * 250;
        const life = 0.38 + Math.random() * 0.35;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life,
          maxLife: life,
          size: 3.2 + Math.random() * 4.5,
        });
      }
    };

    const triggerDash = (p: FoundryRunner) => {
      if (p.dashCooldown > 0 || p.stunTimer > 0) return;
      p.dashTimer = 0.25;
      p.dashCooldown = 1.05;
      soundEngine.playDash();
      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({ x: p.x, y: p.y, r: 8, color: p.color, life: 0.3 });
      spawnBurst(p.x, p.y, p.color, 9);
    };

    const keyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      keysHeldRef.current.add(e.code);
      if (e.repeat || isPausedRef.current || finished || countdownTimer > 0) return;
      const code = e.code;
      if (code === 'Space') {
        e.preventDefault();
        const p1 = players.find((p) => p.id === 1 && !p.isAi);
        if (p1) triggerDash(p1);
      } else if (code === 'Enter') {
        e.preventDefault();
        const p2 = players.find((p) => p.id === 2 && !p.isAi);
        if (p2) triggerDash(p2);
      } else if (code === 'KeyU') {
        const p3 = players.find((p) => p.id === 3 && !p.isAi);
        if (p3) triggerDash(p3);
      } else if (code === 'KeyR') {
        const p4 = players.find((p) => p.id === 4 && !p.isAi);
        if (p4) triggerDash(p4);
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    const traceCalderaArenaPath = (inset = 0) => {
      const cx = ARENA_W / 2;
      const cy = ARENA_H / 2;
      const rx = deckW * 0.5 - inset;
      const ry = deckH * 0.5 - inset;
      const c = 0.58;
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry);
      ctx.bezierCurveTo(cx + rx * c, cy - ry, cx + rx, cy - ry * c, cx + rx, cy);
      ctx.bezierCurveTo(cx + rx, cy + ry * c, cx + rx * c, cy + ry, cx, cy + ry);
      ctx.bezierCurveTo(cx - rx * c, cy + ry, cx - rx, cy + ry * c, cx - rx, cy);
      ctx.bezierCurveTo(cx - rx, cy - ry * c, cx - rx * c, cy - ry, cx, cy - ry);
      ctx.closePath();
    };

    const clampInsideCaldera = (px: number, py: number) => {
      const cx = ARENA_W / 2;
      const cy = ARENA_H / 2;
      const rx = deckW * 0.5 - 32;
      const ry = deckH * 0.5 - 32;
      const nx = (px - cx) / rx;
      const ny = (py - cy) / ry;
      const d = Math.hypot(nx, ny);
      if (d > 1) {
        return { x: cx + (nx / d) * rx, y: cy + (ny / d) * ry };
      }
      return { x: px, y: py };
    };

    const drawRunner = (p: FoundryRunner, hasPotato: boolean) => {
      ctx.save();

      // Flowing tapered scarf trail
      if (p.trail.length >= 2) {
        const tg = ctx.createLinearGradient(p.trail[0].x, p.trail[0].y, p.x, p.y);
        tg.addColorStop(0, 'rgba(255,255,255,0)');
        tg.addColorStop(1, p.dashTimer > 0 ? '#FEF08A' : p.color);
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.moveTo(p.trail[0].x, p.trail[0].y);
        for (let i = 1; i < p.trail.length; i++) {
          const w = (i / p.trail.length) * 10;
          ctx.lineTo(p.trail[i].x, p.trail[i].y - w);
        }
        ctx.lineTo(p.x, p.y - 10);
        ctx.lineTo(p.x, p.y + 10);
        for (let i = p.trail.length - 1; i >= 0; i--) {
          const w = (i / p.trail.length) * 10;
          ctx.lineTo(p.trail[i].x, p.trail[i].y + w);
        }
        ctx.closePath();
        ctx.fill();
      }

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 22, 24, 10.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Urgent pulsed danger ring under holder
      if (hasPotato) {
        const urgency = Math.max(0, Math.min(1, 1 - fuseLeft / fuseMax));
        const pulse = 38 + Math.sin(elapsed * (12 + urgency * 18)) * 7;
        ctx.strokeStyle = urgency > 0.65 ? '#EF4444' : '#F97316';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y + 4, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.translate(p.x, p.y);
      ctx.scale(1.96, 1.96);
      if (p.stunTimer > 0) {
        ctx.globalAlpha = 0.68;
        ctx.rotate(Math.sin(elapsed * 28) * 0.2);
      }

      const step = Math.sin(p.stride) * 5;
      const dirX = Math.cos(p.facing);
      const dirY = Math.sin(p.facing);

      // Sculpted armored boots
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(-7, 12 + step * 0.45, 6.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(7, 12 - step * 0.45, 6.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Sculpted Gladiator Pauldrons & Chestplate
      const chestGrad = ctx.createLinearGradient(-15, -8, 15, 12);
      chestGrad.addColorStop(0, '#FFFFFF');
      chestGrad.addColorStop(0.32, p.color);
      chestGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = chestGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-14, 6);
      ctx.quadraticCurveTo(-18, -5, -11, -11);
      ctx.quadraticCurveTo(0, -14, 11, -11);
      ctx.quadraticCurveTo(18, -5, 14, 6);
      ctx.quadraticCurveTo(0, 11, -14, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Articulated Reaching Arms (reaching forward along facing vector)
      for (const side of [-1, 1]) {
        const perpX = -dirY * side * 11;
        const perpY = dirX * side * 11;
        ctx.fillStyle = '#E2E8F0';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(
          perpX + dirX * 9,
          perpY + dirY * 6 - 1,
          5.8,
          4.2,
          p.facing,
          0,
          Math.PI * 2
        );
        ctx.fill();
        ctx.stroke();
      }

      // Sculpted Angular Gladiator Crest Helmet + Visor
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -21);
      ctx.quadraticCurveTo(0, -30, 8, -24);
      ctx.quadraticCurveTo(5, -18, 2, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const helmGrad = ctx.createRadialGradient(-4, -16, 2, 0, -12, 15);
      helmGrad.addColorStop(0, '#FFFFFF');
      helmGrad.addColorStop(0.36, p.color);
      helmGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = helmGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-12.5, -10);
      ctx.quadraticCurveTo(-13.5, -23, 0, -24);
      ctx.quadraticCurveTo(13.5, -23, 12.5, -10);
      ctx.quadraticCurveTo(10, 0, 0, 1);
      ctx.quadraticCurveTo(-10, 0, -12.5, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const vx = dirX * 5.2;
      const vy = dirY * 3.8;
      ctx.fillStyle = '#090514';
      ctx.strokeStyle = hasPotato ? '#FDE047' : '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(vx - 8.5, -13 + vy);
      ctx.quadraticCurveTo(vx, -16 + vy, vx + 8.5, -13 + vy);
      ctx.quadraticCurveTo(vx + 7, -6.5 + vy, vx, -7 + vy);
      ctx.quadraticCurveTo(vx - 7, -6.5 + vy, vx - 8.5, -13 + vy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = hasPotato ? '#FCA5A5' : '#7DD3FC';
      ctx.beginPath();
      ctx.arc(vx - 2.6, -11.5 + vy, 2.1, 0, Math.PI * 2);
      ctx.arc(vx + 2.6, -10.5 + vy, 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Outlined Player Tag
      ctx.save();
      ctx.font = '900 14px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      const tag = p.isAi ? 'AI' : `P${p.id}`;
      ctx.strokeText(tag, p.x, p.y + 54);
      ctx.fillStyle = p.color;
      ctx.fillText(tag, p.x, p.y + 54);
      ctx.restore();

      // Draw Large, Glowing, Smoking Molten Hot Potato right overhead if holder!
      if (hasPotato) {
        const urgency = Math.max(0, Math.min(1, 1 - fuseLeft / fuseMax));
        const px = p.x;
        const py = p.y - 64 + Math.sin(elapsed * 16) * 3.5;

        ctx.save();
        ctx.translate(px, py);
        const pulseScale = 1.48 + Math.sin(elapsed * (12 + urgency * 18)) * 0.08;
        ctx.scale(pulseScale, pulseScale);

        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
        glow.addColorStop(0, urgency > 0.65 ? 'rgba(239,68,68,0.9)' : 'rgba(249,115,22,0.75)');
        glow.addColorStop(1, 'rgba(239,68,68,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 38, 0, Math.PI * 2);
        ctx.fill();

        // Sculpted lumpy potato / bomb contour with bold ink outline
        const potGrad = ctx.createRadialGradient(-4, -5, 3, 0, 0, 18);
        potGrad.addColorStop(0, urgency > 0.65 ? '#FECACA' : '#FEF08A');
        potGrad.addColorStop(0.52, urgency > 0.5 ? '#EF4444' : '#EA580C');
        potGrad.addColorStop(1, '#451A03');
        ctx.fillStyle = potGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.8;
        ctx.rotate(Math.sin(elapsed * 14) * 0.14);
        ctx.beginPath();
        ctx.moveTo(-16, -2);
        ctx.quadraticCurveTo(-15, -15, 0, -14);
        ctx.quadraticCurveTo(17, -14, 17, 0);
        ctx.quadraticCurveTo(16, 14, -1, 13);
        ctx.quadraticCurveTo(-16, 13, -16, -2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Glowing magma fissure veins on potato shell
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-10, 6);
        ctx.lineTo(-4, 2);
        ctx.lineTo(1, 8);
        ctx.moveTo(7, -8);
        ctx.lineTo(11, -3);
        ctx.stroke();

        // Braided fuse + bright sputtering spark star
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(2, -13);
        ctx.quadraticCurveTo(9, -22, 16, -18);
        ctx.stroke();

        ctx.fillStyle = Math.sin(elapsed * 32) > 0 ? '#FFFFFF' : '#FACC15';
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(16, -18, 4.8 + urgency * 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Panicked wide eyes
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(-5, -1, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(5, -1, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#090514';
        ctx.beginPath();
        ctx.arc(-5, -1, 1.6, 0, Math.PI * 2);
        ctx.arc(5, -1, 1.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();

        // Outlined Fuse Countdown
        ctx.save();
        ctx.font = '900 14px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        const fuseLabel = `${fuseLeft.toFixed(1)}s`;
        ctx.strokeText(fuseLabel, px, py - 34);
        ctx.fillStyle = urgency > 0.65 ? '#FCA5A5' : '#FEF08A';
        ctx.fillText(fuseLabel, px, py - 34);
        ctx.restore();
      }
    };

    const renderScene = (surge: boolean) => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let padSide = 10;
      let padTop = 8;
      let padBot = cssW >= 640 ? 112 : 102;
      if (playerCount >= 2) {
        const wingW = Math.max(1, cssW - 232);
        const wingH = Math.max(1, cssH - 16);
        const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
        const bandTop = cssW >= 640 ? 110 : 100;
        const bandW = Math.max(1, cssW - 20);
        const bandH = Math.max(1, cssH - bandTop * 2);
        const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
        if (wingW >= 340 && sWing >= sBand) {
          padSide = 114;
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

      const vl = -offsetX / scaleView - 20;
      const vt = -offsetY / scaleView - 20;
      const vw = cssW / scaleView + 40;
      const vh = cssH / scaleView + 40;

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scaleView, scaleView);
      if (screenShake > 0) {
        const mag = screenShake * 11;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Full-bleed Volcanic Magma Moat backdrop
      const magma = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        120,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(vw, vh) * 0.72
      );
      magma.addColorStop(0, surge ? '#7F1D1D' : '#431407');
      magma.addColorStop(0.55, surge ? '#991B1B' : '#7C2D12');
      magma.addColorStop(1, '#1C0A05');
      ctx.fillStyle = magma;
      ctx.beginPath();
      ctx.moveTo(vl, vt);
      ctx.lineTo(vl + vw, vt);
      ctx.lineTo(vl + vw, vt + vh);
      ctx.lineTo(vl, vt + vh);
      ctx.closePath();
      ctx.fill();

      // Flowing curved magma veins around outer moat
      ctx.strokeStyle = surge ? 'rgba(253, 224, 71, 0.35)' : 'rgba(251, 146, 60, 0.28)';
      ctx.lineWidth = 6;
      for (let i = 0; i < 4; i++) {
        const yy = vt + (vh / 5) * (i + 1);
        ctx.beginPath();
        ctx.moveTo(vl, yy);
        ctx.bezierCurveTo(
          vl + vw * 0.33,
          yy + Math.sin(elapsed * 2 + i) * 40,
          vl + vw * 0.66,
          yy - Math.cos(elapsed * 2 + i) * 40,
          vl + vw,
          yy
        );
        ctx.stroke();
      }

      // Rising volcanic embers in outer moat
      for (const em of embers) {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.5)';
        ctx.beginPath();
        ctx.arc(
          vl + (((em.x + Math.sin(elapsed * 2 + em.phase) * 14) % vw + vw) % vw),
          vt + (((em.y - elapsed * em.vy) % vh + vh) % vh),
          em.r,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      // Curved Caldera Stone Colosseum Rim (zero rectangular roundRect!)
      ctx.save();
      ctx.shadowColor = surge ? 'rgba(239, 68, 68, 0.7)' : 'rgba(249, 115, 22, 0.5)';
      ctx.shadowBlur = 32;
      ctx.fillStyle = '#090514';
      traceCalderaArenaPath(-12);
      ctx.fill();
      ctx.restore();

      const deckGrad = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        40,
        ARENA_W / 2,
        ARENA_H / 2,
        deckW * 0.55
      );
      deckGrad.addColorStop(0, surge ? '#31102F' : '#1E293B');
      deckGrad.addColorStop(0.7, '#0F172A');
      deckGrad.addColorStop(1, '#090D16');
      ctx.fillStyle = deckGrad;
      traceCalderaArenaPath(0);
      ctx.fill();

      ctx.strokeStyle = surge ? '#FDE047' : '#F97316';
      ctx.lineWidth = 4.5;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(254, 215, 170, 0.16)';
      ctx.lineWidth = 2;
      traceCalderaArenaPath(18);
      ctx.stroke();

      // Concentric runic ring inside caldera floor
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.26)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 130, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 68, 0, Math.PI * 2);
      ctx.stroke();

      // Coolant Orbs
      for (const orb of orbs) {
        const bob = Math.sin(elapsed * 4 + orb.phase) * 4.5;
        const glow = ctx.createRadialGradient(orb.x, orb.y + bob, 2, orb.x, orb.y + bob, 28);
        glow.addColorStop(0, '#E0F2FE');
        glow.addColorStop(0.45, '#38BDF8');
        glow.addColorStop(1, 'rgba(56,189,248,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y + bob, 28, 0, Math.PI * 2);
        ctx.fill();

        const og = ctx.createRadialGradient(
          orb.x - 3,
          orb.y + bob - 3,
          2,
          orb.x,
          orb.y + bob,
          13
        );
        og.addColorStop(0, '#FFFFFF');
        og.addColorStop(0.5, '#38BDF8');
        og.addColorStop(1, '#0369A1');
        ctx.fillStyle = og;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y + bob, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Shockwaves
      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 1.8);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Smoke puffs rising from molten potato
      for (const sm of smokePuffs) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, (sm.life / sm.maxLife) * 0.45);
        ctx.fillStyle = '#CBD5E1';
        ctx.beginPath();
        ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Players
      players.forEach((p, idx) => drawRunner(p, idx === currentHolderIdx));

      // Sparks & floating callouts
      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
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
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      if (surge && !finished) {
        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        const msg = '🔥 MOLTEN OVERDRIVE · 2X POINTS! 🔥';
        ctx.strokeText(msg, ARENA_W / 2, 36);
        ctx.fillStyle = '#FDE047';
        ctx.fillText(msg, ARENA_W / 2, 36);
        ctx.restore();
      }

      ctx.restore();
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
        scoreLabel: `${p.score} pts · ${p.passes} passes`,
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
            ? '2v2 Foundry Tie!'
            : aWins
              ? 'Team A (P1 + P3) Keeps Cool!'
              : 'Team B (P2 + P4) Keeps Cool!';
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
          winners.length > 1 ? 'Foundry Co-Champions!' : `${winners[0].name} Dodged the Blast!`;
        subline = `${topScore} pts · ${winners[0].blastsSurvived} blasts survived`;
      }

      const totalPasses = players.reduce((acc, p) => acc + p.passes, 0);
      const totalCloseCalls = players.reduce((acc, p) => acc + p.closeCalls, 0);
      const peakStreak = Math.max(...players.map((p) => p.bestStreak), 1);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Peak Streak: x${peakStreak}`,
          `Hot Passes: ${totalPasses}`,
          `Close-Call Saves: ${totalCloseCalls}`,
        ],
        winningHumanIds,
        entries,
      };
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        elapsed += dt;
        if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 2.5);

        for (let i = smokePuffs.length - 1; i >= 0; i--) {
          const sm = smokePuffs[i];
          sm.x += sm.vx * dt;
          sm.y += sm.vy * dt;
          sm.r += 14 * dt;
          sm.life -= dt;
          if (sm.life <= 0) smokePuffs.splice(i, 1);
        }

        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          shockwaves[i].r += 280 * dt;
          shockwaves[i].life -= dt;
          if (shockwaves[i].life <= 0) shockwaves.splice(i, 1);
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
            if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          const isFinalSurge = remaining <= SURGE_THRESHOLD;
          const mult = isFinalSurge ? 2 : 1;

          if (isFinalSurge && !surgeAnnounced) {
            surgeAnnounced = true;
            soundEngine.playFrenzyAlert();
            screenShake = 0.45;
            if (callouts.length >= 16) callouts.shift();
            callouts.push({
              x: ARENA_W / 2,
              y: ARENA_H / 2 - 20,
              text: 'MOLTEN OVERDRIVE · 2X POINTS!',
              color: '#FDE047',
              life: 1.2,
            });
          }

          orbSpawnTimer -= dt;
          if (orbSpawnTimer <= 0 && orbs.length < 3) {
            orbSpawnTimer = isFinalSurge ? 2.2 : 3.0;
            const ang = Math.random() * Math.PI * 2;
            const rad = 0.25 + Math.random() * 0.5;
            orbs.push({
              id: nextOrbId++,
              x: ARENA_W / 2 + Math.cos(ang) * (deckW * 0.45) * rad,
              y: ARENA_H / 2 + Math.sin(ang) * (deckH * 0.45) * rad,
              phase: Math.random() * Math.PI * 2,
            });
          }

          if (passImmunity > 0) passImmunity = Math.max(0, passImmunity - dt);

          // Emit rising smoke puffs & sparks from active potato holder
          const activeHolder = players[currentHolderIdx];
          smokeAccum += dt;
          const urgency = Math.max(0, Math.min(1, 1 - fuseLeft / fuseMax));
          if (smokeAccum >= (urgency > 0.6 ? 0.06 : 0.11)) {
            smokeAccum = 0;
            if (smokePuffs.length >= 30) smokePuffs.shift();
            smokePuffs.push({
              x: activeHolder.x + (Math.random() - 0.5) * 14,
              y: activeHolder.y - 62,
              vx: (Math.random() - 0.5) * 26,
              vy: -36 - Math.random() * 24,
              r: 5 + Math.random() * 4,
              life: 0.55,
              maxLife: 0.55,
            });
            if (urgency > 0.55) {
              spawnBurst(activeHolder.x + 12, activeHolder.y - 60, '#FDE047', 2);
            }
          }

          fuseLeft -= dt;
          tickAccum += dt;
          const tickInterval = fuseLeft < 2.2 ? 0.22 : 0.58;
          if (tickAccum >= tickInterval && fuseLeft > 0.1) {
            tickAccum = 0;
            soundEngine.playPotatoTick(fuseLeft < 2.4);
          }

          if (fuseLeft <= 0) {
            const holder = players[currentHolderIdx];
            soundEngine.playPotatoBoom();
            screenShake = 0.72;
            holder.score = Math.max(0, holder.score - 20);
            holder.streak = 1;
            holder.stunTimer = 1.05;
            spawnBurst(holder.x, holder.y, '#EF4444', 36);
            if (shockwaves.length >= 18) shockwaves.shift();
            shockwaves.push({ x: holder.x, y: holder.y, r: 24, color: '#F97316', life: 0.65 });
            if (callouts.length >= 16) callouts.shift();
            callouts.push({
              x: holder.x,
              y: holder.y - 38,
              text: 'BOOM! -20',
              color: '#FCA5A5',
              life: 1.1,
            });

            for (const other of players) {
              if (other.id === holder.id || isTeammate(other, holder)) continue;
              other.streak = nextMultiplier(other.streak);
              other.bestStreak = Math.max(other.bestStreak, other.streak);
              const bonus = 18 * other.streak * mult;
              other.score += bonus;
              other.blastsSurvived += 1;
              if (callouts.length >= 16) callouts.shift();
              callouts.push({
                x: other.x,
                y: other.y - 28,
                text: `+${bonus}${other.streak >= 2 ? ` x${other.streak}` : ''} SURVIVED!`,
                color: '#4ADE80',
                life: 1.0,
              });
            }

            currentHolderIdx = Math.floor(Math.random() * players.length);
            fuseMax = Math.max(5.0, 7.0 - (MATCH_DURATION - remaining) * 0.03);
            fuseLeft = fuseMax;
            passImmunity = 0.7;
            syncHud();
          }

          const keys = keysHeldRef.current;
          const holder = players[currentHolderIdx];

          players.forEach((p, idx) => {
            if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
            if (p.dashTimer > 0) p.dashTimer = Math.max(0, p.dashTimer - dt);
            if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);

            if (padDashQueueRef.current[p.id]) {
              padDashQueueRef.current[p.id] = false;
              triggerDash(p);
            }

            let ix = 0;
            let iy = 0;

            if (p.isAi) {
              if (idx === currentHolderIdx) {
                let bestTarget: FoundryRunner | null = null;
                let bestDist = Infinity;
                for (const o of players) {
                  if (o.id === p.id || isTeammate(p, o)) continue;
                  const d = Math.hypot(o.x - p.x, o.y - p.y);
                  if (d < bestDist) {
                    bestDist = d;
                    bestTarget = o;
                  }
                }
                if (bestTarget) {
                  ix = bestTarget.x - p.x;
                  iy = bestTarget.y - p.y;
                  if (bestDist < 155 && bestDist > 48 && p.dashCooldown <= 0) {
                    triggerDash(p);
                  }
                }
              } else {
                const dx = p.x - holder.x;
                const dy = p.y - holder.y;
                const distToHolder = Math.hypot(dx, dy);
                if (distToHolder < 250) {
                  ix = dx + (ARENA_W / 2 - p.x) * 0.42;
                  iy = dy + (ARENA_H / 2 - p.y) * 0.42;
                  if (distToHolder < 120 && p.dashCooldown <= 0) triggerDash(p);
                } else if (orbs.length > 0) {
                  ix = orbs[0].x - p.x;
                  iy = orbs[0].y - p.y;
                } else {
                  ix = Math.cos(elapsed * 1.4 + p.id) * 0.6;
                  iy = Math.sin(elapsed * 1.7 + p.id) * 0.6;
                }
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

            const mag = Math.hypot(ix, iy);
            if (mag > 0.08 && p.stunTimer <= 0) {
              const nx = ix / mag;
              const ny = iy / mag;
              const holderBoost = idx === currentHolderIdx ? 1.2 : 1;
              const dashBoost = p.dashTimer > 0 ? 1.78 : 1;
              const spd = 250 * holderBoost * dashBoost;
              p.vx = nx * spd;
              p.vy = ny * spd;
              p.facing = Math.atan2(ny, nx);
              p.stride += dt * 16;
            } else {
              p.vx *= 0.82;
              p.vy *= 0.82;
            }

            const clamped = clampInsideCaldera(p.x + p.vx * dt, p.y + p.vy * dt);
            p.x = clamped.x;
            p.y = clamped.y;

            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 8) p.trail.shift();

            for (let oi = orbs.length - 1; oi >= 0; oi--) {
              if (Math.hypot(p.x - orbs[oi].x, p.y - orbs[oi].y) < 34) {
                p.orbs += 1;
                p.streak = nextMultiplier(p.streak);
                p.bestStreak = Math.max(p.bestStreak, p.streak);
                const pts = 10 * p.streak * mult;
                p.score += pts;
                soundEngine.playOrbEat('pearl');
                spawnBurst(orbs[oi].x, orbs[oi].y, '#38BDF8', 14);
                if (callouts.length >= 16) callouts.shift();
                callouts.push({
                  x: orbs[oi].x,
                  y: orbs[oi].y - 18,
                  text: `+${pts} COOLANT!`,
                  color: '#7DD3FC',
                  life: 0.85,
                });
                orbs.splice(oi, 1);
              }
            }
          });

          if (passImmunity <= 0) {
            const h = players[currentHolderIdx];
            for (let i = 0; i < players.length; i++) {
              if (i === currentHolderIdx) continue;
              const target = players[i];
              if (isTeammate(h, target)) continue;
              const dist = Math.hypot(h.x - target.x, h.y - target.y);
              if (dist < 46) {
                const isCloseCall = fuseLeft < 1.5;
                h.streak = nextMultiplier(h.streak);
                h.bestStreak = Math.max(h.bestStreak, h.streak);
                const base = isCloseCall ? 20 : 10;
                const pts = base * h.streak * mult;
                h.score += pts;
                h.passes += 1;
                if (isCloseCall) h.closeCalls += 1;
                currentHolderIdx = i;
                passImmunity = 0.56;

                if (isCloseCall) {
                  soundEngine.playStreakChime(h.streak);
                  screenShake = 0.28;
                } else {
                  soundEngine.playPotatoTick(true);
                }

                spawnBurst(target.x, target.y, isCloseCall ? '#FDE047' : '#FB923C', 18);
                if (shockwaves.length >= 18) shockwaves.shift();
                shockwaves.push({
                  x: target.x,
                  y: target.y,
                  r: 16,
                  color: isCloseCall ? '#FEF08A' : '#F97316',
                  life: 0.38,
                });
                if (callouts.length >= 16) callouts.shift();
                callouts.push({
                  x: target.x,
                  y: target.y - 36,
                  text: isCloseCall ? `CLOSE CALL! +${pts} x${h.streak}` : `HOT PASS! +${pts}`,
                  color: '#FDE047',
                  life: 0.9,
                });
                const ang = Math.atan2(target.y - h.y, target.x - h.x);
                const pushed = clampInsideCaldera(
                  target.x + Math.cos(ang) * 24,
                  target.y + Math.sin(ang) * 24
                );
                target.x = pushed.x;
                target.y = pushed.y;
                syncHud();
                break;
              }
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
            finalizeMatch();
          }
        }
      }

      renderScene(remaining <= SURGE_THRESHOLD && countdownTimer <= 0);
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
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    padDashQueueRef.current[slotId] = true;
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
    const isHot = holderId === slotId;

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} move and dash`}
        style={{
          ...(pressed || isHot
            ? {
                borderColor: isHot ? '#EF4444' : '#FDE047',
                boxShadow: `0 0 36px ${isHot ? '#EF4444' : slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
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
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {isHot ? `Pass · ${hud.score}` : `${hud.score} pts`}
        </span>
        {hud.streak >= 2 && (
          <span className="text-[10px] font-black text-amber-200">{`x${hud.streak} STREAK`}</span>
        )}
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Hot Potato"
        subtitle="Drag pad / steer keys to run · Tap corner / Space to Dash & pull off Close-Call passes!"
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
                timeLeft <= SURGE_THRESHOLD
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-orange-400/50 bg-[#141824] text-orange-200'
              }`}
            >
              <Timer className="h-3 w-3 text-orange-300" />
              {timeLeft}s
            </span>
            {hudPlayers.map((p) => (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs ${
                  holderId === p.id ? 'ring-2 ring-red-400 animate-pulse' : ''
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
                {p.streak >= 2 && (
                  <span className="text-[10px] font-black text-amber-300">x{p.streak}</span>
                )}
                {holderId === p.id && <Flame className="h-3 w-3 text-red-400" />}
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(239,68,68,0.85)]">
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
          gameTitle="Hot Potato"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Hot Potato"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
