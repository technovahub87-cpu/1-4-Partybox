import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

interface SnakeEntity {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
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
  tonguePhase: number;
  aiTimer: number;
}

interface SnakeFruit {
  x: number;
  y: number;
  kind: 'apple' | 'starberry';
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
}

const ARENA_W = 820;
const ARENA_H = 520;
const MATCH_DURATION = 35;

export const SnakesArenaGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [countdownText, setCountdownText] = useState('3');
  const [hudStats, setHudStats] = useState<Array<{ id: 1 | 2 | 3 | 4; score: number; alive: boolean; isAi: boolean; color: string }>>([]);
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
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const totalParticipants = playerCount === 1 ? 4 : playerCount;
    const spawns = [
      { x: 145, y: ARENA_H - 115, angle: -Math.PI * 0.25 },
      { x: ARENA_W - 145, y: ARENA_H - 115, angle: -Math.PI * 0.75 },
      { x: 145, y: 115, angle: Math.PI * 0.25 },
      { x: ARENA_W - 145, y: 115, angle: Math.PI * 0.75 },
    ];

    const snakes: SnakeEntity[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const sp = spawns[i];
      const trail: Array<{ x: number; y: number }> = [];
      for (let k = 0; k < 22; k++) {
        trail.push({
          x: sp.x - Math.cos(sp.angle) * k * 4.5,
          y: sp.y - Math.sin(sp.angle) * k * 4.5,
        });
      }
      snakes.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: sp.x,
        y: sp.y,
        angle: sp.angle,
        targetLength: 24,
        trail,
        score: 0,
        alive: true,
        eliminatedAt: 0,
        boosting: false,
        tonguePhase: Math.random() * Math.PI * 2,
        aiTimer: 0.3,
      });
    }

    setHudStats(snakes.map((s) => ({ id: s.id, score: 0, alive: true, isAi: s.isAi, color: s.color })));

    const fruits: SnakeFruit[] = [];
    const particles: SnakeParticle[] = [];

    const spawnFruit = (x?: number, y?: number, forceStar = false) => {
      const isStar = forceStar || Math.random() < 0.25;
      fruits.push({
        x: x ?? 68 + Math.random() * (ARENA_W - 136),
        y: y ?? 68 + Math.random() * (ARENA_H - 136),
        kind: isStar ? 'starberry' : 'apple',
        points: isStar ? 3 : 1,
        grow: isStar ? 7 : 4,
        bob: Math.random() * Math.PI * 2,
      });
    };

    for (let i = 0; i < 12; i++) spawnFruit();

    let elapsed = 0;
    let remaining = MATCH_DURATION;
    let countdown = 2.4;
    let lastCountInt = 3;
    let lastSecondTick = MATCH_DURATION;
    let shake = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    soundEngine.playCountdownTick(false);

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

    const killSnake = (s: SnakeEntity) => {
      s.alive = false;
      s.eliminatedAt = elapsed;
      shake = 12;
      soundEngine.playBombHit();
      for (let i = 0; i < s.trail.length; i += 4) {
        if (i % 8 === 0) spawnFruit(s.trail[i].x, s.trail[i].y, false);
        for (let k = 0; k < 2; k++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 80 + Math.random() * 140;
          particles.push({
            x: s.trail[i].x,
            y: s.trail[i].y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            color: s.color,
            size: 3.5 + Math.random() * 3,
            life: 0.45,
          });
        }
      }
    };

    const drawFruit = (f: SnakeFruit) => {
      const sc = (1 + Math.sin(f.bob) * 0.1) * 1.28;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(sc, sc);

      if (f.kind === 'starberry') {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.32)';
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(f.bob * 0.4);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5;
          const r = i % 2 === 0 ? 12.5 : 6.5;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        const sg = ctx.createRadialGradient(-2, -2, 1, 0, 0, 12);
        sg.addColorStop(0, '#FFFFFF');
        sg.addColorStop(0.45, '#FACC15');
        sg.addColorStop(1, '#B45309');
        ctx.fillStyle = sg;
        ctx.strokeStyle = '#FEF9C3';
        ctx.lineWidth = 1.5;
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.fill();

        const ag = ctx.createRadialGradient(-3, -3, 1, 0, 0, 10.5);
        ag.addColorStop(0, '#FDA4AF');
        ag.addColorStop(0.4, '#F43F5E');
        ag.addColorStop(1, '#881337');
        ctx.fillStyle = ag;
        ctx.strokeStyle = '#FECDD3';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#4ADE80';
        ctx.beginPath();
        ctx.ellipse(3, -10, 5, 2.5, -0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    };

    const drawSnake = (s: SnakeEntity) => {
      // Speed Boost Aura Trail
      if (s.boosting && s.trail.length > 2) {
        ctx.save();
        ctx.strokeStyle = '#FEF08A';
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = 24;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(s.trail[0].x, s.trail[0].y);
        for (let i = 2; i < s.trail.length; i += 2) {
          ctx.lineTo(s.trail[i].x, s.trail[i].y);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Glossy Segmented Body (Tail -> Neck)
      for (let i = s.trail.length - 1; i >= 1; i -= 2) {
        const pt = s.trail[i];
        const t = 1 - i / s.trail.length;
        const radius = 7 + t * 9.5;
        const isStripe = Math.floor(i / 4) % 2 === 0;

        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.arc(2, 3, radius, 0, Math.PI * 2);
        ctx.fill();

        const segGrad = ctx.createRadialGradient(-radius * 0.3, -radius * 0.3, 1, 0, 0, radius);
        segGrad.addColorStop(0, '#FFFFFF');
        segGrad.addColorStop(0.35, isStripe ? s.color : '#E2E8F0');
        segGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = segGrad;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Sculpted Serpent Head + Flicking Tongue + Expressive Eyes
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.scale(1.3, 1.3);

      // Flicking Crimson Forked Tongue
      if (Math.sin(s.tonguePhase) > 0.1) {
        const len = 13 + Math.sin(s.tonguePhase * 3) * 4;
        ctx.strokeStyle = '#FB7185';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(11 + len, 0);
        ctx.lineTo(11 + len + 4, -3.5);
        ctx.moveTo(11 + len, 0);
        ctx.lineTo(11 + len + 4, 3.5);
        ctx.stroke();
      }

      // Head Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(2, 3, 15, 13, 0, 0, Math.PI * 2);
      ctx.fill();

      // Head Gradient
      const headGrad = ctx.createRadialGradient(-3, -4, 2, 0, 0, 15);
      headGrad.addColorStop(0, '#FFFFFF');
      headGrad.addColorStop(0.3, s.color);
      headGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = headGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 15, 12.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tracking Eyes
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(5, -6.5, 4.5, 0, Math.PI * 2);
      ctx.arc(5, 6.5, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.arc(6.5, -6.5, 2.2, 0, Math.PI * 2);
      ctx.arc(6.5, 6.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Upright Tag
      ctx.save();
      ctx.font = '800 12px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0,0,0,0.9)';
      ctx.shadowBlur = 4;
      ctx.fillText(s.isAi ? 'AI' : `P${s.id}`, s.x, s.y - 25);
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.035, (now - lastTime) / 1000);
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
          window.setTimeout(() => setCountdownText(''), 550);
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

        while (fruits.length < 12) spawnFruit();
        for (const f of fruits) f.bob += dt * 4.2;

        let statsChanged = false;

        for (const s of snakes) {
          if (!s.alive) continue;
          s.tonguePhase += dt * 7;

          if (s.isAi) {
            // AI seeks nearest fruit while steering away from arena edges
            let desiredAngle = s.angle;
            if (s.x < 85 || s.x > ARENA_W - 85 || s.y < 85 || s.y > ARENA_H - 85) {
              desiredAngle = Math.atan2(ARENA_H / 2 - s.y, ARENA_W / 2 - s.x);
            } else if (fruits.length > 0) {
              const sorted = [...fruits].sort(
                (a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y)
              );
              desiredAngle = Math.atan2(sorted[0].y - s.y, sorted[0].x - s.x);
            }
            let diff = desiredAngle - s.angle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            s.angle += Math.sign(diff) * Math.min(Math.abs(diff), dt * 4.3);
            s.boosting = false;
          } else {
            const { dx, dy, boost } = getInput(s.id);
            s.boosting = boost;
            if (Math.hypot(dx, dy) > 0.16) {
              const desired = Math.atan2(dy, dx);
              let diff = desired - s.angle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              s.angle += Math.sign(diff) * Math.min(Math.abs(diff), dt * 6.2);
            }
          }

          const speed = s.boosting ? 255 : 175;
          s.x += Math.cos(s.angle) * speed * dt;
          s.y += Math.sin(s.angle) * speed * dt;

          s.trail.unshift({ x: s.x, y: s.y });
          while (s.trail.length > s.targetLength) {
            s.trail.pop();
          }

          // Fruit Pickup
          for (let fi = fruits.length - 1; fi >= 0; fi--) {
            const f = fruits[fi];
            if (Math.hypot(f.x - s.x, f.y - s.y) < 22) {
              s.score += f.points;
              s.targetLength = Math.min(115, s.targetLength + f.grow);
              statsChanged = true;
              soundEngine.playOrbEat(f.kind === 'starberry' ? 'gold' : 'pearl');
              for (let p = 0; p < 8; p++) {
                const pa = Math.random() * Math.PI * 2;
                const ps = 70 + Math.random() * 130;
                particles.push({
                  x: f.x,
                  y: f.y,
                  vx: Math.cos(pa) * ps,
                  vy: Math.sin(pa) * ps,
                  color: f.kind === 'starberry' ? '#FACC15' : '#FB7185',
                  size: 3 + Math.random() * 2.5,
                  life: 0.35,
                });
              }
              fruits.splice(fi, 1);
            }
          }

          // Boundary Collision
          if (s.x < 28 || s.x > ARENA_W - 28 || s.y < 28 || s.y > ARENA_H - 28) {
            killSnake(s);
            statsChanged = true;
          }
        }

        // Snake-to-Snake Body Cut-Off Collisions (after 1.2s grace period)
        if (elapsed > 1.2) {
          for (const attacker of snakes) {
            if (!attacker.alive) continue;
            for (const other of snakes) {
              if (!other.alive || other.id === attacker.id) continue;
              // Check attacker's head against other's body segments
              for (let idx = 3; idx < other.trail.length; idx += 2) {
                const seg = other.trail[idx];
                if (Math.hypot(attacker.x - seg.x, attacker.y - seg.y) < 16) {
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
            }))
          );
        }

        const alive = snakes.filter((s) => s.alive);
        if (alive.length <= 1 || remaining <= 0) {
          finished = true;
          const sorted = [...snakes].sort((a, b) => {
            if (a.alive !== b.alive) return a.alive ? -1 : 1;
            return b.score - a.score;
          });
          const winner = sorted[0];
          const entries = sorted.map((s) => ({
            slotId: s.id,
            name: s.name,
            isAi: s.isAi,
            colorHex: s.color,
            scoreLabel: s.alive ? `${s.score} pts (Alive)` : `${s.score} pts (KO)`,
            numericScore: (s.alive ? 1000 : 0) + s.score,
            isWinner: s.id === winner.id,
          }));
          const matchResult: MatchResult = {
            headline: `${winner.name} Wins!`,
            subline: winner.alive
              ? `Slither champion with ${winner.score} points.`
              : `Top score with ${winner.score} points!`,
            winningHumanIds: !winner.isAi ? [winner.id] : [],
            entries,
          };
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

      shake *= Math.pow(0.02, dt);

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#0A1E1A',
        mid: '#091A16',
        bottom: '#061210',
        glow: 'rgba(74, 222, 128, 0.14)',
        gridColor: 'rgba(74, 222, 128, 0.06)',
        gridStep: 48,
      });
      ctx.save();
      if (shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      // Jungle-Stone Tiled Floor extending across entire visible stage
      const bgGrad = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        40,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      bgGrad.addColorStop(0, '#0F2E22');
      bgGrad.addColorStop(0.65, '#0A1E1A');
      bgGrad.addColorStop(1, '#061210');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      ctx.strokeStyle = 'rgba(74, 222, 128, 0.08)';
      ctx.lineWidth = 1.5;
      for (let gx = Math.floor(stage.visibleLeft / 48) * 48; gx <= stage.visibleRight; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, stage.visibleTop);
        ctx.lineTo(gx, stage.visibleBottom);
        ctx.stroke();
      }
      for (let gy = Math.floor(stage.visibleTop / 48) * 48; gy <= stage.visibleBottom; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(stage.visibleLeft, gy);
        ctx.lineTo(stage.visibleRight, gy);
        ctx.stroke();
      }

      // Mossy Stone Arena Border
      ctx.strokeStyle = '#15803D';
      ctx.lineWidth = 14;
      ctx.strokeRect(10, 10, ARENA_W - 20, ARENA_H - 20);
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 2;
      ctx.strokeRect(18, 18, ARENA_W - 36, ARENA_H - 36);

      for (const f of fruits) drawFruit(f);
      for (const s of snakes) {
        if (s.alive) drawSnake(s);
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2.2);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [matchSeed, playerCount, onMatchComplete]);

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
            className={`corner-pad-round p${slotId} flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center font-display text-xs sm:text-sm font-extrabold transition-transform duration-75`}
            style={{
              color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
              transform: `translate3d(${offset.x}px, ${offset.y}px, 0)`,
            }}
          >
            {slot.label}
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
        subtitle="Eat Apples & Starberries (+3) · Cut off rivals without hitting walls"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <span
            className={`rounded-full bg-[#141824] px-3 py-0.5 font-mono text-sm sm:text-base font-extrabold tabular-nums shadow-xs ${
              timeLeft <= 6 ? 'text-rose-400 animate-pulse' : 'text-emerald-300'
            }`}
          >
            {timeLeft}s
          </span>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-6xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.75)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderTouchCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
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
