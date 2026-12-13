import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface SnakeEntity {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  team: 'A' | 'B';
  color: string;
  x: number;
  y: number;
  angle: number;
  targetLength: number;
  trail: Array<{ x: number; y: number }>;
  score: number;
  alive: boolean;
  eliminatedAt: number;
  boosting: boolean;
  turboTimer: number;
  boostEnergy: number;
  tonguePhase: number;
  aiTimer: number;
  aiAvoidBias: number;
}

interface SnakeFruit {
  x: number;
  y: number;
  kind: 'apple' | 'starberry' | 'zap';
  points: number;
  grow: number;
  bob: number;
}

interface SnakeParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface SnakeFloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const MATCH_DURATION = 40;

export const SnakesArenaGame: React.FC<ActiveGameProps> = ({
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
  const ARENA_W = isPortrait ? 620 : 940;
  const ARENA_H = isPortrait ? 860 : 580;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [countdownText, setCountdownText] = useState('3');
  const [hudStats, setHudStats] = useState<
    Array<{ id: 1 | 2 | 3 | 4; score: number; alive: boolean; isAi: boolean; color: string; team: 'A' | 'B' }>
  >([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const stickVecRef = useRef<Record<number, { dx: number; dy: number }>>({});
  const boostPadRef = useRef<Record<number, boolean>>({});
  const stickStartRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const [stickVisuals, setStickVisuals] = useState<Record<number, { x: number; y: number }>>({});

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
    boostPadRef.current = {};
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const totalParticipants = playerCount === 1 ? 4 : playerCount;
    const isTeamMode = selectedMode === '2v2' && totalParticipants === 4;

    const spawns = [
      { x: 148, y: ARENA_H - 135, angle: -Math.PI * 0.25 },
      playerCount === 2
        ? { x: ARENA_W - 148, y: 135, angle: Math.PI * 0.75 }
        : { x: ARENA_W - 148, y: ARENA_H - 135, angle: -Math.PI * 0.75 },
      { x: 148, y: 135, angle: Math.PI * 0.25 },
      { x: ARENA_W - 148, y: 135, angle: Math.PI * 0.75 },
    ];

    const snakes: SnakeEntity[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const team: 'A' | 'B' = slot.id === 1 || slot.id === 3 ? 'A' : 'B';
      const sp = spawns[i];
      const trail: Array<{ x: number; y: number }> = [];
      for (let k = 0; k < 24; k++) {
        trail.push({
          x: sp.x - Math.cos(sp.angle) * k * 4.5,
          y: sp.y - Math.sin(sp.angle) * k * 4.5,
        });
      }
      snakes.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        team,
        color: slot.hex,
        x: sp.x,
        y: sp.y,
        angle: sp.angle,
        targetLength: 26,
        trail,
        score: 0,
        alive: true,
        eliminatedAt: 0,
        boosting: false,
        turboTimer: 0,
        boostEnergy: 1,
        tonguePhase: Math.random() * Math.PI * 2,
        aiTimer: 0.25,
        aiAvoidBias: Math.random() < 0.5 ? 1 : -1,
      });
    }

    setHudStats(
      snakes.map((s) => ({
        id: s.id,
        score: 0,
        alive: true,
        isAi: s.isAi,
        color: s.color,
        team: s.team,
      }))
    );

    const fruits: SnakeFruit[] = [];
    const particles: SnakeParticle[] = [];
    const popups: SnakeFloatingText[] = [];

    const mossPatches = Array.from({ length: 22 }, (_, i) => ({
      x: 70 + ((i * 173) % (ARENA_W - 140)),
      y: 70 + ((i * 127) % (ARENA_H - 140)),
      r: 22 + (i % 4) * 11,
      rot: i * 0.85,
    }));

    const spawnFruit = (x?: number, y?: number, forcedKind?: 'apple' | 'starberry' | 'zap') => {
      const roll = Math.random();
      const kind: 'apple' | 'starberry' | 'zap' =
        forcedKind ?? (roll < 0.22 ? 'starberry' : roll < 0.34 ? 'zap' : 'apple');
      fruits.push({
        x: x ?? 68 + Math.random() * (ARENA_W - 136),
        y: y ?? 68 + Math.random() * (ARENA_H - 136),
        kind,
        points: kind === 'starberry' ? 3 : kind === 'zap' ? 2 : 1,
        grow: kind === 'starberry' ? 7 : kind === 'zap' ? 5 : 4,
        bob: Math.random() * Math.PI * 2,
      });
    };

    for (let i = 0; i < 14; i++) spawnFruit();

    let elapsed = 0;
    let remaining = MATCH_DURATION;
    let countdown = 2.4;
    let lastCountInt = 3;
    let lastSecondTick = MATCH_DURATION;
    let shake = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 10, maxSpd = 160) => {
      for (let k = 0; k < count; k++) {
        if (particles.length >= 90) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const sp = 55 + Math.random() * maxSpd;
        const life = 0.32 + Math.random() * 0.24;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          color,
          size: 3.5 + Math.random() * 3.5,
          life,
          maxLife: life,
        });
      }
    };

    const getInput = (slotId: 1 | 2 | 3 | 4) => {
      const keys = keysHeldRef.current;
      let dx = stickVecRef.current[slotId]?.dx ?? 0;
      let dy = stickVecRef.current[slotId]?.dy ?? 0;
      let boost = Boolean(boostPadRef.current[slotId]);

      if (slotId === 1) {
        if (keys.has('w')) dy -= 1;
        if (keys.has('s')) dy += 1;
        if (keys.has('a')) dx -= 1;
        if (keys.has('d')) dx += 1;
        if (keys.has(' ')) boost = true;
      } else if (slotId === 2) {
        if (keys.has('arrowup')) dy -= 1;
        if (keys.has('arrowdown')) dy += 1;
        if (keys.has('arrowleft')) dx -= 1;
        if (keys.has('arrowright')) dx += 1;
        if (keys.has('enter')) boost = true;
      } else if (slotId === 3) {
        if (keys.has('i')) dy -= 1;
        if (keys.has('k')) dy += 1;
        if (keys.has('j')) dx -= 1;
        if (keys.has('l')) dx += 1;
        if (keys.has('u')) boost = true;
      } else if (slotId === 4) {
        if (keys.has('t')) dy -= 1;
        if (keys.has('g')) dy += 1;
        if (keys.has('f')) dx -= 1;
        if (keys.has('h')) dx += 1;
        if (keys.has('r')) boost = true;
      }
      return { dx, dy, boost };
    };

    const isPointDanger = (px: number, py: number, self: SnakeEntity): boolean => {
      if (px < 46 || px > ARENA_W - 46 || py < 46 || py > ARENA_H - 46) return true;
      for (const other of snakes) {
        if (!other.alive || other.id === self.id) continue;
        if (isTeamMode && other.team === self.team) continue;
        for (let idx = 0; idx < other.trail.length; idx += 3) {
          const seg = other.trail[idx];
          if (Math.hypot(px - seg.x, py - seg.y) < 34) return true;
        }
      }
      return false;
    };

    const killSnake = (s: SnakeEntity) => {
      s.alive = false;
      s.eliminatedAt = elapsed;
      shake = 13;
      soundEngine.playBombHit();
      for (let i = 0; i < s.trail.length; i += 4) {
        if (i % 8 === 0 && fruits.length < 24) {
          spawnFruit(s.trail[i].x, s.trail[i].y, i % 16 === 0 ? 'starberry' : 'apple');
        }
        spawnBurst(s.trail[i].x, s.trail[i].y, s.color, 2, 145);
      }
      if (popups.length >= 16) popups.shift();
      popups.push({ x: s.x, y: s.y - 12, text: 'KO!', color: '#FB7185', life: 0.9 });
    };

    const drawFernAccent = (fx: number, fy: number, rot: number, scale: number) => {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(rot);
      ctx.scale(scale, scale);
      for (let leaf = -2; leaf <= 2; leaf++) {
        ctx.save();
        ctx.rotate(leaf * 0.34);
        const leafGrad = ctx.createLinearGradient(0, 0, 28, 0);
        leafGrad.addColorStop(0, '#14532D');
        leafGrad.addColorStop(0.65, '#16A34A');
        leafGrad.addColorStop(1, '#4ADE80');
        ctx.fillStyle = leafGrad;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(14, -9, 30, 0);
        ctx.quadraticCurveTo(14, 9, 0, 0);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    };

    const drawFruit = (f: SnakeFruit) => {
      const pulse = 1 + Math.sin(f.bob) * 0.11;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(pulse * 1.4, pulse * 1.4);

      if (f.kind === 'starberry') {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.34)';
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(f.bob * 0.35);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5;
          const r = i % 2 === 0 ? 12.5 : 6.2;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        const sg = ctx.createRadialGradient(-2, -2, 1, 0, 0, 12);
        sg.addColorStop(0, '#FFFFFF');
        sg.addColorStop(0.42, '#FACC15');
        sg.addColorStop(1, '#B45309');
        ctx.fillStyle = sg;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.fill();
        ctx.stroke();
      } else if (f.kind === 'zap') {
        ctx.fillStyle = 'rgba(34, 211, 238, 0.32)';
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();

        const zg = ctx.createRadialGradient(-3, -3, 1, 0, 0, 11);
        zg.addColorStop(0, '#ECFEFF');
        zg.addColorStop(0.45, '#22D3EE');
        zg.addColorStop(1, '#0369A1');
        ctx.fillStyle = zg;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Lightning bolt crest
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.moveTo(1.5, -6.5);
        ctx.lineTo(-4.5, 0.5);
        ctx.lineTo(0, 0.5);
        ctx.lineTo(-1.5, 6.5);
        ctx.lineTo(4.5, -0.5);
        ctx.lineTo(0, -0.5);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, 14.5, 0, Math.PI * 2);
        ctx.fill();

        const ag = ctx.createRadialGradient(-3.2, -3.2, 1.2, 0, 0, 10.5);
        ag.addColorStop(0, '#FFE4E6');
        ag.addColorStop(0.38, '#F43F5E');
        ag.addColorStop(1, '#881337');
        ctx.fillStyle = ag;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 10.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#4ADE80';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(3.5, -10.5, 5.2, 2.7, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawSnake = (s: SnakeEntity) => {
      const turboActive = s.boosting || s.turboTimer > 0;

      // Speed / Turbo Aura Ribbon
      if (turboActive && s.trail.length > 2) {
        ctx.save();
        ctx.strokeStyle = s.turboTimer > 0 ? '#22D3EE' : '#FEF08A';
        ctx.globalAlpha = 0.34;
        ctx.lineWidth = 30;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(s.trail[0].x, s.trail[0].y);
        for (let i = 2; i < s.trail.length; i += 2) {
          ctx.lineTo(s.trail[i].x, s.trail[i].y);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Smooth Overlapping Shaded Serpent Body (Tail -> Neck)
      for (let i = s.trail.length - 1; i >= 1; i -= 1) {
        const pt = s.trail[i];
        const t = 1 - i / s.trail.length;
        const radius = 10 + t * 14;
        const isStripe = Math.floor(i / 4) % 2 === 0;

        ctx.save();
        ctx.translate(pt.x, pt.y);

        // Soft cast shadow beneath segment
        ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
        ctx.beginPath();
        ctx.arc(2, 4, radius + 1, 0, Math.PI * 2);
        ctx.fill();

        const segGrad = ctx.createRadialGradient(-radius * 0.34, -radius * 0.34, 1.5, 0, 0, radius);
        segGrad.addColorStop(0, '#FFFFFF');
        segGrad.addColorStop(0.28, isStripe ? s.color : '#F1F5F9');
        segGrad.addColorStop(0.84, s.color);
        segGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = segGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Dorsal scale crest every 4th segment
        if (i % 4 === 0) {
          ctx.fillStyle = isStripe ? 'rgba(255,255,255,0.42)' : 'rgba(15,23,42,0.28)';
          ctx.beginPath();
          ctx.arc(-radius * 0.15, -radius * 0.15, radius * 0.34, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Sculpted Serpent Head + Brow Ridges + Tracking Eyes + Flicking Tongue
      ctx.save();
      ctx.translate(s.x, s.y);

      if (isTeamMode) {
        ctx.strokeStyle = s.team === 'A' ? 'rgba(56,189,248,0.88)' : 'rgba(251,113,133,0.88)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.rotate(s.angle);
      ctx.scale(1.85, 1.85);

      // Flicking Crimson Forked Tongue
      if (Math.sin(s.tonguePhase) > 0.05) {
        const len = 12 + Math.sin(s.tonguePhase * 3) * 4;
        ctx.strokeStyle = '#FB7185';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(13, 0);
        ctx.lineTo(13 + len, 0);
        ctx.lineTo(13 + len + 4.5, -3.5);
        ctx.moveTo(13 + len, 0);
        ctx.lineTo(13 + len + 4.5, 3.5);
        ctx.stroke();
      }

      // Head Drop Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.46)';
      ctx.beginPath();
      ctx.ellipse(2.5, 3.5, 16, 13.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Viper Head Silhouette
      const headGrad = ctx.createRadialGradient(-4, -5, 2, 0, 0, 16.5);
      headGrad.addColorStop(0, '#FFFFFF');
      headGrad.addColorStop(0.28, s.color);
      headGrad.addColorStop(0.84, s.color);
      headGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = headGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(16, -5);
      ctx.quadraticCurveTo(18.5, 0, 16, 5);
      ctx.quadraticCurveTo(6, 14, -8, 12.5);
      ctx.quadraticCurveTo(-16, 8, -15, 0);
      ctx.quadraticCurveTo(-16, -8, -8, -12.5);
      ctx.quadraticCurveTo(6, -14, 16, -5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Specular Snout Crest
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.beginPath();
      ctx.ellipse(3, -3.5, 6.5, 2.6, -0.15, 0, Math.PI * 2);
      ctx.fill();

      // Expressive Eyes with Slit Pupils
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(4.5, -7, 4.6, 0, Math.PI * 2);
      ctx.arc(4.5, 7, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.ellipse(6, -7, 1.8, 2.8, 0, 0, Math.PI * 2);
      ctx.ellipse(6, 7, 1.8, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tiny Snout Nostrils
      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.arc(13.5, -2.5, 1.1, 0, Math.PI * 2);
      ctx.arc(13.5, 2.5, 1.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Upright Tag
      ctx.save();
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      const tag = s.isAi ? 'AI' : isTeamMode ? `P${s.id}·${s.team}` : `P${s.id}`;
      ctx.strokeText(tag, s.x, s.y - 31);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, s.x, s.y - 31);
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (countdown > 0) {
        countdown -= dt;
        const ceil = Math.ceil(countdown);
        if (ceil !== lastCountInt && ceil > 0) {
          lastCountInt = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdown <= 0) {
          setCountdownText('SLITHER!');
          soundEngine.playCountdownTick(true);
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        elapsed += dt;
        remaining = Math.max(0, remaining - dt);
        const ceilSec = Math.ceil(remaining);
        if (ceilSec !== lastSecondTick) {
          lastSecondTick = ceilSec;
          setTimeLeft(ceilSec);
          if (ceilSec <= 5 && ceilSec > 0) soundEngine.playCountdownTick(false);
        }

        for (let fCount = fruits.length; fCount < 14; fCount++) spawnFruit();
        for (const f of fruits) f.bob += dt * 4.2;

        let statsChanged = false;

        for (const s of snakes) {
          if (!s.alive) continue;
          s.tonguePhase += dt * 7.5;
          s.turboTimer = Math.max(0, s.turboTimer - dt);

          if (s.isAi) {
            s.aiTimer -= dt;
            if (s.aiTimer <= 0) {
              s.aiTimer = 0.25 + Math.random() * 0.25;
              s.aiAvoidBias = Math.random() < 0.5 ? 1 : -1;
            }
            const lookDist = 82;
            const aheadDanger = isPointDanger(
              s.x + Math.cos(s.angle) * lookDist,
              s.y + Math.sin(s.angle) * lookDist,
              s
            );
            let desiredAngle = s.angle;
            if (aheadDanger) {
              const leftSafe = !isPointDanger(
                s.x + Math.cos(s.angle - 0.85) * lookDist,
                s.y + Math.sin(s.angle - 0.85) * lookDist,
                s
              );
              const rightSafe = !isPointDanger(
                s.x + Math.cos(s.angle + 0.85) * lookDist,
                s.y + Math.sin(s.angle + 0.85) * lookDist,
                s
              );
              if (leftSafe && !rightSafe) desiredAngle = s.angle - 1.25;
              else if (rightSafe && !leftSafe) desiredAngle = s.angle + 1.25;
              else desiredAngle = s.angle + s.aiAvoidBias * 1.45;
            } else if (fruits.length > 0) {
              let bestFruit = fruits[0];
              let bestWeight = Infinity;
              for (const f of fruits) {
                const dist = Math.hypot(f.x - s.x, f.y - s.y);
                const weight = dist - (f.kind === 'starberry' ? 95 : f.kind === 'zap' ? 75 : 0);
                if (weight < bestWeight) {
                  bestWeight = weight;
                  bestFruit = f;
                }
              }
              desiredAngle = Math.atan2(bestFruit.y - s.y, bestFruit.x - s.x);
              s.boosting = !aheadDanger && Math.hypot(bestFruit.x - s.x, bestFruit.y - s.y) < 150 && bestFruit.kind !== 'apple';
            }
            const rawDiff = desiredAngle - s.angle;
            const diff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
            s.angle += Math.sign(diff) * Math.min(Math.abs(diff), dt * 4.8);
          } else {
            const { dx, dy, boost } = getInput(s.id);
            s.boosting = boost && s.boostEnergy > 0.06;
            if (Math.hypot(dx, dy) > 0.14) {
              const desired = Math.atan2(dy, dx);
              const rawDiff = desired - s.angle;
              const diff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
              s.angle += Math.sign(diff) * Math.min(Math.abs(diff), dt * 6.4);
            }
          }

          if (s.boosting) {
            s.boostEnergy = Math.max(0, s.boostEnergy - dt * 0.45);
          } else {
            s.boostEnergy = Math.min(1, s.boostEnergy + dt * 0.34);
          }

          const speed = s.turboTimer > 0 ? 315 : s.boosting ? 265 : 185;
          s.x += Math.cos(s.angle) * speed * dt;
          s.y += Math.sin(s.angle) * speed * dt;

          if ((s.boosting || s.turboTimer > 0) && Math.random() < 0.45) {
            spawnBurst(s.x - Math.cos(s.angle) * 16, s.y - Math.sin(s.angle) * 16, s.turboTimer > 0 ? '#22D3EE' : '#FDE047', 1, 65);
          }

          s.trail.unshift({ x: s.x, y: s.y });
          if (s.trail.length > s.targetLength) {
            s.trail.length = s.targetLength;
          }

          // Fruit Pickup
          for (let fi = fruits.length - 1; fi >= 0; fi--) {
            const f = fruits[fi];
            if (Math.hypot(f.x - s.x, f.y - s.y) < 28) {
              s.score += f.points;
              s.targetLength = Math.min(130, s.targetLength + f.grow);
              if (f.kind === 'zap') {
                s.turboTimer = 1.9;
                soundEngine.playPowerUp();
                if (popups.length >= 16) popups.shift();
                popups.push({ x: f.x, y: f.y - 10, text: 'TURBO +2!', color: '#22D3EE', life: 0.85 });
              } else {
                soundEngine.playOrbEat(f.kind === 'starberry' ? 'gold' : 'pearl');
                if (f.kind === 'starberry') {
                  if (popups.length >= 16) popups.shift();
                  popups.push({ x: f.x, y: f.y - 10, text: '+3 STAR!', color: '#FACC15', life: 0.85 });
                }
              }
              statsChanged = true;
              spawnBurst(
                f.x,
                f.y,
                f.kind === 'starberry' ? '#FACC15' : f.kind === 'zap' ? '#22D3EE' : '#FB7185',
                10,
                135
              );
              fruits.splice(fi, 1);
            }
          }

          // Arena Wall Boundary
          if (s.x < 32 || s.x > ARENA_W - 32 || s.y < 32 || s.y > ARENA_H - 32) {
            killSnake(s);
            statsChanged = true;
          }
        }

        // Snake-to-Snake Body Cut-Off Collisions (after 1.2s grace; teammates pass safely in 2v2)
        if (elapsed > 1.2) {
          for (const attacker of snakes) {
            if (!attacker.alive) continue;
            for (const other of snakes) {
              if (!other.alive || other.id === attacker.id) continue;
              if (isTeamMode && other.team === attacker.team) continue;
              for (let idx = 3; idx < other.trail.length; idx += 2) {
                const seg = other.trail[idx];
                if (Math.hypot(attacker.x - seg.x, attacker.y - seg.y) < 20) {
                  other.score += 5;
                  killSnake(attacker);
                  statsChanged = true;
                  break;
                }
              }
              if (!attacker.alive) break;
            }
          }
        }

        if (statsChanged) {
          setHudStats(
            snakes.map((s) => ({
              id: s.id,
              score: s.score,
              alive: s.alive,
              isAi: s.isAi,
              color: s.color,
              team: s.team,
            }))
          );
        }

        const alive = snakes.filter((s) => s.alive);
        const aliveTeams = new Set(alive.map((s) => s.team));
        const matchOver = isTeamMode
          ? aliveTeams.size <= 1 || remaining <= 0
          : alive.length <= 1 || remaining <= 0;

        if (matchOver) {
          finished = true;
          let matchResult: MatchResult;
          if (isTeamMode) {
            const scoreA = snakes.filter((s) => s.team === 'A').reduce((sum, s) => sum + s.score + (s.alive ? 10 : 0), 0);
            const scoreB = snakes.filter((s) => s.team === 'B').reduce((sum, s) => sum + s.score + (s.alive ? 10 : 0), 0);
            const winTeam: 'A' | 'B' | null =
              aliveTeams.size === 1 ? Array.from(aliveTeams)[0] : scoreA > scoreB ? 'A' : scoreB > scoreA ? 'B' : null;
            const sorted = [...snakes].sort((a, b) => {
              if (a.alive !== b.alive) return a.alive ? -1 : 1;
              return b.score - a.score;
            });
            matchResult = {
              headline: winTeam === 'A' ? 'Team Blue Wins!' : winTeam === 'B' ? 'Team Pink Wins!' : '2v2 Slither Draw!',
              subline: `Team A ${scoreA} pts · Team B ${scoreB} pts`,
              winningHumanIds: winTeam ? snakes.filter((s) => s.team === winTeam && !s.isAi).map((s) => s.id) : [],
              entries: sorted.map((s) => ({
                slotId: s.id,
                name: `${s.name} (Team ${s.team})`,
                isAi: s.isAi,
                colorHex: s.color,
                scoreLabel: s.alive ? `${s.score} pts (Alive)` : `${s.score} pts (KO)`,
                numericScore: (s.alive ? 1000 : 0) + s.score,
                isWinner: winTeam ? s.team === winTeam : true,
              })),
            };
          } else {
            const sorted = [...snakes].sort((a, b) => {
              if (a.alive !== b.alive) return a.alive ? -1 : 1;
              return b.score - a.score;
            });
            const winner = sorted[0];
            matchResult = {
              headline: `${winner.name} Wins!`,
              subline: winner.alive
                ? `Slither champion with ${winner.score} points.`
                : `Top score with ${winner.score} points!`,
              winningHumanIds: !winner.isAi ? [winner.id] : [],
              entries: sorted.map((s) => ({
                slotId: s.id,
                name: s.name,
                isAi: s.isAi,
                colorHex: s.color,
                scoreLabel: s.alive ? `${s.score} pts (Alive)` : `${s.score} pts (KO)`,
                numericScore: (s.alive ? 1000 : 0) + s.score,
                isWinner: s.id === winner.id,
              })),
            };
          }
          soundEngine.playVictory();
          setResult(matchResult);
          onMatchComplete(matchResult);
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }

      for (let i = popups.length - 1; i >= 0; i--) {
        popups[i].y -= 28 * dt;
        popups[i].life -= dt;
        if (popups[i].life <= 0) popups.splice(i, 1);
      }

      shake *= Math.pow(0.02, dt);

      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let padSide = 14;
      let padTop = 14;
      let padBot = cssW >= 640 ? 140 : 130;
      if (playerCount >= 2) {
        const wingW = Math.max(1, cssW - 404);
        const wingH = Math.max(1, cssH - 28);
        const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
        const bandTop = cssW >= 640 ? 138 : 130;
        const bandW = Math.max(1, cssW - 28);
        const bandH = Math.max(1, cssH - bandTop * 2);
        const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
        if (wingW >= 280 && sWing >= sBand) {
          padSide = 202;
          padTop = 14;
          padBot = 14;
        } else {
          padSide = 14;
          padTop = bandTop;
          padBot = bandTop;
        }
      }
      const availW = Math.max(1, cssW - padSide * 2);
      const availH = Math.max(1, cssH - padTop - padBot);
      const scale = Math.min(availW / ARENA_W, availH / ARENA_H);
      const offsetX = padSide + (availW - ARENA_W * scale) * 0.5;
      const offsetY = padTop + (availH - ARENA_H * scale) * 0.5;
      const stage = {
        visibleLeft: -offsetX / scale,
        visibleTop: -offsetY / scale,
        visibleRight: (cssW - offsetX) / scale,
        visibleBottom: (cssH - offsetY) / scale,
        visibleW: cssW / scale,
        visibleH: cssH / scale,
      };

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);
      if (shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      // Lush Jungle Sanctuary Floor filling visible bounds
      const bgGrad = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        40,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.68
      );
      bgGrad.addColorStop(0, '#133B2A');
      bgGrad.addColorStop(0.65, '#0B241B');
      bgGrad.addColorStop(1, '#061510');
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleBottom);
      ctx.lineTo(stage.visibleLeft, stage.visibleBottom);
      ctx.closePath();
      ctx.fill();

      // Organic Rounded Jungle Moss Patches
      for (const mp of mossPatches) {
        ctx.save();
        ctx.translate(mp.x, mp.y);
        ctx.rotate(mp.rot);
        ctx.fillStyle = 'rgba(34, 197, 94, 0.08)';
        ctx.beginPath();
        ctx.ellipse(0, 0, mp.r * 1.25, mp.r * 0.82, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Subtle Carved Temple Hex-Dot Stone Pattern
      ctx.fillStyle = 'rgba(74, 222, 128, 0.1)';
      for (let gx = Math.floor(stage.visibleLeft / 56) * 56; gx <= stage.visibleRight; gx += 56) {
        for (let gy = Math.floor(stage.visibleTop / 56) * 56; gy <= stage.visibleBottom; gy += 56) {
          ctx.beginPath();
          ctx.arc(gx + ((Math.round(gy / 56) % 2) * 28), gy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Sculpted Corner Fern Leaves & Moss Stone Temple Wall
      drawFernAccent(26, 26, Math.PI * 0.25, 1.35);
      drawFernAccent(ARENA_W - 26, 26, Math.PI * 0.75, 1.35);
      drawFernAccent(26, ARENA_H - 26, -Math.PI * 0.25, 1.35);
      drawFernAccent(ARENA_W - 26, ARENA_H - 26, -Math.PI * 0.75, 1.35);

      const traceCurvedRim = (x: number, y: number, w: number, h: number, r: number) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      };

      ctx.strokeStyle = '#14532D';
      ctx.lineWidth = 18;
      traceCurvedRim(14, 14, ARENA_W - 28, ARENA_H - 28, 28);
      ctx.stroke();

      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 3;
      traceCurvedRim(21, 21, ARENA_W - 42, ARENA_H - 42, 22);
      ctx.stroke();

      for (const f of fruits) drawFruit(f);
      for (const s of snakes) {
        if (s.alive) drawSnake(s);
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const pp of popups) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, pp.life * 1.4);
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        ctx.strokeText(pp.text, pp.x, pp.y);
        ctx.fillStyle = pp.color;
        ctx.fillText(pp.text, pp.x, pp.y);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
    };
  }, [ARENA_H, ARENA_W, matchSeed, onMatchComplete, playerCount, selectedMode]);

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

  const handleStickDown = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickStartRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
  };

  const handleStickMove = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLDivElement>) => {
    const start = stickStartRef.current[slotId];
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const maxR = 40;
    const dist = Math.hypot(dx, dy);
    const clamped = dist > maxR ? maxR / dist : 1;
    const vx = (dx * clamped) / maxR;
    const vy = (dy * clamped) / maxR;
    stickVecRef.current[slotId] = { dx: vx, dy: vy };
    setStickVisuals((prev) => ({ ...prev, [slotId]: { x: vx * 26, y: vy * 26 } }));
  };

  const handleStickUp = (slotId: 1 | 2 | 3 | 4) => {
    stickStartRef.current[slotId] = null;
    stickVecRef.current[slotId] = { dx: 0, dy: 0 };
    setStickVisuals((prev) => ({ ...prev, [slotId]: { x: 0, y: 0 } }));
  };

  const renderTouchCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    if (playerCount === 1 && slotId > 1) return null;
    if (playerCount > 1 && slotId > playerCount) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const status = hudStats.find((h) => h.id === slotId);
    const alive = status?.alive ?? true;
    const offset = stickVisuals[slotId] ?? { x: 0, y: 0 };
    const isRight = slotId === 2 || slotId === 4;

    return (
      <div
        key={slotId}
        className={`${posClass} z-20 flex items-center gap-2 transition-opacity ${
          alive ? 'opacity-100' : 'opacity-30 grayscale pointer-events-none'
        }`}
        style={{ touchAction: 'none' }}
      >
        {isRight && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              soundEngine.unlockNow();
              boostPadRef.current[slotId] = true;
            }}
            onPointerUp={() => {
              boostPadRef.current[slotId] = false;
            }}
            onPointerCancel={() => {
              boostPadRef.current[slotId] = false;
            }}
            onPointerLeave={() => {
              boostPadRef.current[slotId] = false;
            }}
            style={{
              color: slot.id === 4 ? '#422006' : '#FFFFFF',
              touchAction: 'none',
            }}
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center font-display text-[10px] sm:text-xs font-extrabold active:scale-95 cursor-pointer`}
          >
            <Zap className="h-4 w-4" aria-hidden="true" />
            <span>BOOST</span>
          </button>
        )}

        <div
          onPointerDown={(e) => handleStickDown(slotId, e)}
          onPointerMove={(e) => handleStickMove(slotId, e)}
          onPointerUp={() => handleStickUp(slotId)}
          onPointerCancel={() => handleStickUp(slotId)}
          aria-label={`${slot.label} snake steering stick`}
          className="relative flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] items-center justify-center rounded-full border-3 bg-[#090D16]/75 shadow-[0_10px_24px_rgba(0,0,0,0.65)] backdrop-blur-md cursor-grab active:cursor-grabbing"
          style={{ borderColor: slot.metallicRim, touchAction: 'none' }}
        >
          <span
            className={`corner-pad-round p${slotId} flex flex-col h-12 w-12 sm:h-14 sm:w-14 items-center justify-center font-display leading-none font-extrabold transition-transform duration-75`}
            style={{
              color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            }}
          >
            <span className="text-xs sm:text-sm">{slot.label}</span>
            <span className="mt-0.5 text-[9px] font-mono opacity-90">{status?.score ?? 0}pt</span>
          </span>
        </div>

        {!isRight && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              soundEngine.unlockNow();
              boostPadRef.current[slotId] = true;
            }}
            onPointerUp={() => {
              boostPadRef.current[slotId] = false;
            }}
            onPointerCancel={() => {
              boostPadRef.current[slotId] = false;
            }}
            onPointerLeave={() => {
              boostPadRef.current[slotId] = false;
            }}
            style={{
              color: slot.id === 3 ? '#052E16' : '#FFFFFF',
              touchAction: 'none',
            }}
            className={`corner-pad-round p${slotId} flex h-14 w-14 sm:h-16 sm:w-16 flex-col items-center justify-center font-display text-[10px] sm:text-xs font-extrabold active:scale-95 cursor-pointer`}
          >
            <Zap className="h-4 w-4" aria-hidden="true" />
            <span>BOOST</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Snakes Arena"
        subtitle={
          selectedMode === '2v2' && playerCount === 4
            ? '2v2 Serpents · Eat Apples, Starberries (+3) & Zap Orbs · Cut off rival team!'
            : 'Eat Apples, Starberries (+3) & Zap Orbs · Cut off rivals without hitting walls'
        }
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span
              className={`rounded-full bg-[#141824] px-3 py-0.5 font-mono text-sm sm:text-base font-extrabold tabular-nums shadow-xs ${
                timeLeft <= 6 ? 'text-rose-400 animate-pulse' : 'text-emerald-300'
              }`}
            >
              {timeLeft}s
            </span>
            {hudStats.map((h) => (
              <span
                key={h.id}
                className={`flex items-center gap-1 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs ${
                  !h.alive ? 'opacity-40 line-through' : ''
                }`}
                style={{ borderColor: h.color }}
              >
                <span
                  className={`player-badge-round p${h.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{ color: h.id === 4 ? '#422006' : h.id === 3 ? '#052E16' : '#FFFFFF' }}
                >
                  {h.isAi ? 'AI' : `P${h.id}`}
                </span>
                <span>{h.score}</span>
              </span>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-6xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.75)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderTouchCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderTouchCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderTouchCorner(2, 'absolute top-2.5 right-2.5')}
          </>
        ) : (
          <>
            {renderTouchCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderTouchCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderTouchCorner(3, 'absolute top-2.5 left-2.5')}
            {renderTouchCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Snakes Arena"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Snakes Arena"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
