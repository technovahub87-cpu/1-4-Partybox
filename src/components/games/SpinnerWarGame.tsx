import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

interface SpinnerEntity {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spinAngle: number;
  aimAngle: number;
  aimDir: number;
  charge: number;
  isCharging: boolean;
  dashCooldown: number;
  turboTimer: number;
  giantTimer: number;
  alive: boolean;
  eliminatedAt: number;
  trail: Array<{ x: number; y: number; r: number }>;
  knockouts: number;
  lastHitBy: 1 | 2 | 3 | 4 | null;
  lastHitTimer: number;
}

interface PowerCore {
  kind: 'turbo' | 'giant';
  x: number;
  y: number;
  pulse: number;
  life: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
}

const LOGICAL_SIZE = 720;
const CENTER = LOGICAL_SIZE / 2;
const INITIAL_ARENA_RADIUS = 338;
const MIN_ARENA_RADIUS = 224;
const SPINNER_RADIUS = 60;

export const SpinnerWarGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [countdownText, setCountdownText] = useState<string>('3');
  const [aliveStatus, setAliveStatus] = useState<Array<{ id: 1 | 2 | 3 | 4; alive: boolean; isAi: boolean; knockouts: number }>>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padChargeRef = useRef<Record<number, boolean>>({});
  const padAimRef = useRef<Record<number, number | null>>({});
  const padStartRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});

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
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const totalParticipants = playerCount === 1 ? 4 : playerCount;
    const startOffsets: Array<{ angle: number }> = [
      { angle: Math.PI * 0.75 },
      { angle: playerCount === 2 ? -Math.PI * 0.25 : Math.PI * 0.25 },
      { angle: -Math.PI * 0.75 },
      { angle: -Math.PI * 0.25 },
    ];

    const spinners: SpinnerEntity[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const a = startOffsets[i].angle;
      const dist = 165;
      spinners.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        x: CENTER + Math.cos(a) * dist,
        y: CENTER + Math.sin(a) * dist,
        vx: 0,
        vy: 0,
        spinAngle: Math.random() * Math.PI * 2,
        aimAngle: a + Math.PI,
        aimDir: i % 2 === 0 ? 1 : -1,
        charge: 0,
        isCharging: false,
        dashCooldown: 0,
        turboTimer: 0,
        giantTimer: 0,
        alive: true,
        eliminatedAt: 0,
        trail: [],
        knockouts: 0,
        lastHitBy: null,
        lastHitTimer: 0,
      });
    }

    setAliveStatus(spinners.map((s) => ({ id: s.id, alive: true, isAi: s.isAi, knockouts: 0 })));

    const sparks: SparkParticle[] = [];
    const rings: ShockwaveRing[] = [];
    const powerCores: PowerCore[] = [];
    let arenaRadius = INITIAL_ARENA_RADIUS;
    let elapsed = 0;
    let powerSpawnTimer = 3.0;
    let countdownTimer = 2.4;
    let lastCountdownInt = 3;
    let shakePower = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    soundEngine.playCountdownTick(false);

    const getRadius = (s: SpinnerEntity) =>
      s.giantTimer > 0 ? SPINNER_RADIUS * 1.36 : SPINNER_RADIUS;

    const getMass = (s: SpinnerEntity) => (s.giantTimer > 0 ? 1.85 : 1);

    const spawnSparks = (x: number, y: number, color: string, count: number, speed = 280) => {
      for (let i = 0; i < count; i++) {
        if (sparks.length >= 85) sparks.shift();
        const ang = Math.random() * Math.PI * 2;
        const spd = (0.35 + Math.random() * 0.85) * speed;
        sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6,
          color,
          size: 2.2 + Math.random() * 3.2,
        });
      }
    };

    const launchDash = (s: SpinnerEntity, powerRatio: number) => {
      const turboMult = s.turboTimer > 0 ? 1.35 : 1;
      const boost = (360 + powerRatio * 340) * turboMult;
      s.vx += Math.cos(s.aimAngle) * boost;
      s.vy += Math.sin(s.aimAngle) * boost;
      s.dashCooldown = s.turboTimer > 0 ? 0.12 : 0.22;
      s.charge = 0;
      s.isCharging = false;
      const rad = getRadius(s);
      if (rings.length >= 16) rings.shift();
      rings.push({
        x: s.x,
        y: s.y,
        radius: rad,
        maxRadius: rad + 40 + powerRatio * 26,
        color: s.turboTimer > 0 ? '#22D3EE' : s.color,
        life: 0.28,
      });
      spawnSparks(s.x, s.y, s.turboTimer > 0 ? '#22D3EE' : '#FDE047', 10, 210);
      soundEngine.playDash();
    };

    const getDirectionalVector = (slotId: 1 | 2 | 3 | 4): { dx: number; dy: number; action: boolean } => {
      const keys = keysHeldRef.current;
      let dx = 0;
      let dy = 0;
      let action = Boolean(padChargeRef.current[slotId]);

      if (slotId === 1) {
        if (keys.has('w')) dy -= 1;
        if (keys.has('s')) dy += 1;
        if (keys.has('a')) dx -= 1;
        if (keys.has('d')) dx += 1;
        if (keys.has(' ')) action = true;
      } else if (slotId === 2) {
        if (keys.has('arrowup')) dy -= 1;
        if (keys.has('arrowdown')) dy += 1;
        if (keys.has('arrowleft')) dx -= 1;
        if (keys.has('arrowright')) dx += 1;
        if (keys.has('enter')) action = true;
      } else if (slotId === 3) {
        if (keys.has('i')) dy -= 1;
        if (keys.has('k')) dy += 1;
        if (keys.has('j')) dx -= 1;
        if (keys.has('l')) dx += 1;
        if (keys.has('u')) action = true;
      } else if (slotId === 4) {
        if (keys.has('t')) dy -= 1;
        if (keys.has('g')) dy += 1;
        if (keys.has('f')) dx -= 1;
        if (keys.has('h')) dx += 1;
        if (keys.has('r')) action = true;
      }
      return { dx, dy, action };
    };

    const drawPowerCore = (core: PowerCore) => {
      const isTurbo = core.kind === 'turbo';
      const primary = isTurbo ? '#22D3EE' : '#FACC15';
      const secondary = isTurbo ? '#0284C7' : '#D97706';
      const pulseScale = 1 + Math.sin(core.pulse * 5) * 0.1;

      ctx.save();
      ctx.translate(core.x, core.y);
      ctx.scale(1.38, 1.38);

      // Pulsing outer aura ring
      ctx.strokeStyle = primary;
      ctx.globalAlpha = 0.45 + Math.sin(core.pulse * 6) * 0.25;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 22 * pulseScale, 0, Math.PI * 2);
      ctx.stroke();

      // Orbiting energy sparkles
      for (let i = 0; i < 3; i++) {
        const oa = core.pulse * 3.4 + (i * Math.PI * 2) / 3;
        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(Math.cos(oa) * 20, Math.sin(oa) * 20, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalAlpha = 1;
      ctx.rotate(core.pulse * (isTurbo ? 1.8 : -1.4));

      // Faceted hexagonal crystal shell
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const r = 15 * pulseScale;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();

      const grad = ctx.createRadialGradient(-4, -4, 2, 0, 0, 16);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.45, primary);
      grad.addColorStop(1, secondary);
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();

      // Inner glyph (bolt for turbo, crown star for giant)
      ctx.rotate(-core.pulse * (isTurbo ? 1.8 : -1.4));
      ctx.fillStyle = '#090514';
      ctx.font = '900 12px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isTurbo ? '⚡' : '★', 0, 1);
      ctx.restore();
    };

    const drawSpinner = (s: SpinnerEntity) => {
      const r = getRadius(s);

      // Motion trail
      if (s.trail.length > 1) {
        for (let i = 1; i < s.trail.length; i++) {
          const p0 = s.trail[i - 1];
          const p1 = s.trail[i];
          const alpha = (i / s.trail.length) * 0.34;
          ctx.strokeStyle = s.turboTimer > 0 ? '#22D3EE' : s.color;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = (i / s.trail.length) * (p1.r * 0.9);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // Drop shadow
      ctx.save();
      ctx.translate(s.x + 4, s.y + 7);
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Active Power-Up Aura Ring
      if (s.giantTimer > 0 || s.turboTimer > 0) {
        ctx.save();
        ctx.strokeStyle = s.giantTimer > 0 ? '#FACC15' : '#22D3EE';
        ctx.lineWidth = 3;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 10, s.spinAngle * 0.3, s.spinAngle * 0.3 + Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Aim Arrow Chevron & Charge Ring
      if (countdownTimer <= 0) {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(s.aimAngle);
        ctx.fillStyle = s.isCharging ? '#FACC15' : '#FFFFFF';
        ctx.globalAlpha = s.isCharging ? 0.95 : 0.72;
        ctx.beginPath();
        ctx.moveTo(r + 16, 0);
        ctx.lineTo(r + 4, -7);
        ctx.lineTo(r + 4, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      if (s.charge > 0.04) {
        ctx.save();
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * s.charge);
        ctx.stroke();
        ctx.restore();
      }

      // Detailed Sculpted Multi-Blade Cyber Top (Distinct Per-Player Silhouette!)
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.spinAngle);

      const bladeCount = s.id === 1 ? 4 : s.id === 2 ? 5 : s.id === 3 ? 3 : 6;
      const rimGrad = ctx.createRadialGradient(-6, -6, 4, 0, 0, r + 6);
      rimGrad.addColorStop(0, '#F8FAFC');
      rimGrad.addColorStop(0.5, s.giantTimer > 0 ? '#FBBF24' : '#94A3B8');
      rimGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = rimGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      for (let b = 0; b < bladeCount; b++) {
        const a0 = (b / bladeCount) * Math.PI * 2;
        const aMid = ((b + 0.52) / bladeCount) * Math.PI * 2;
        const aNext = ((b + 1) / bladeCount) * Math.PI * 2;
        if (b === 0) ctx.moveTo(Math.cos(a0) * (r * 0.72), Math.sin(a0) * (r * 0.72));
        ctx.quadraticCurveTo(
          Math.cos(aMid) * (r * 1.18),
          Math.sin(aMid) * (r * 1.18),
          Math.cos(aNext) * (r * 0.72),
          Math.sin(aNext) * (r * 0.72)
        );
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Colored Beveled Octagonal Enamel Armor Plate
      const bodyGrad = ctx.createRadialGradient(-6, -6, 3, 0, 0, r * 0.78);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.35, s.color);
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ba = (i / 8) * Math.PI * 2;
        const rad = r * 0.74;
        if (i === 0) ctx.moveTo(Math.cos(ba) * rad, Math.sin(ba) * rad);
        else ctx.lineTo(Math.cos(ba) * rad, Math.sin(ba) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Counter-rotating Star Blades
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.beginPath();
      for (let b = 0; b < 4; b++) {
        const ba = (b * Math.PI) / 2;
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(ba - 0.2) * (r * 0.68), Math.sin(ba - 0.2) * (r * 0.68));
        ctx.lineTo(Math.cos(ba + 0.2) * (r * 0.68), Math.sin(ba + 0.2) * (r * 0.68));
      }
      ctx.closePath();
      ctx.fill();

      // Glowing Diamond Power Core Jewel
      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.34);
      ctx.lineTo(r * 0.34, 0);
      ctx.lineTo(0, r * 0.34);
      ctx.lineTo(-r * 0.34, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = s.turboTimer > 0 ? '#22D3EE' : '#FEF08A';
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.2);
      ctx.lineTo(r * 0.2, 0);
      ctx.lineTo(0, r * 0.2);
      ctx.lineTo(-r * 0.2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Upright Player Tag
      ctx.save();
      ctx.font = '900 16px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.5;
      const tag = s.isAi ? 'AI' : `P${s.id}`;
      ctx.strokeText(tag, s.x, s.y - r - 18);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, s.x, s.y - r - 18);
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (countdownTimer > 0) {
        countdownTimer -= dt;
        const ceil = Math.ceil(countdownTimer);
        if (ceil !== lastCountdownInt && ceil > 0) {
          lastCountdownInt = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('SPIN!');
          soundEngine.playCountdownTick(true);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        elapsed += dt;
        if (elapsed > 8) {
          arenaRadius = Math.max(MIN_ARENA_RADIUS, INITIAL_ARENA_RADIUS - (elapsed - 8) * 4.5);
        }

        // Spawn Power Cores periodically
        powerSpawnTimer -= dt;
        if (powerSpawnTimer <= 0 && powerCores.length < 2) {
          powerSpawnTimer = 4.2 + Math.random() * 2.2;
          const ang = Math.random() * Math.PI * 2;
          const dist = Math.random() * (arenaRadius * 0.52);
          powerCores.push({
            kind: Math.random() < 0.5 ? 'turbo' : 'giant',
            x: CENTER + Math.cos(ang) * dist,
            y: CENTER + Math.sin(ang) * dist,
            pulse: 0,
            life: 11,
          });
        }

        for (let ci = powerCores.length - 1; ci >= 0; ci--) {
          const core = powerCores[ci];
          core.pulse += dt;
          core.life -= dt;
          if (core.life <= 0) {
            powerCores.splice(ci, 1);
          }
        }

        // Update Spinners
        for (const s of spinners) {
          if (!s.alive) continue;
          s.turboTimer = Math.max(0, s.turboTimer - dt);
          s.giantTimer = Math.max(0, s.giantTimer - dt);
          s.spinAngle += dt * ((s.turboTimer > 0 ? 17 : 11) + Math.hypot(s.vx, s.vy) * 0.03);
          s.dashCooldown = Math.max(0, s.dashCooldown - dt);
          s.lastHitTimer = Math.max(0, s.lastHitTimer - dt);
          if (s.lastHitTimer <= 0) s.lastHitBy = null;

          const speedBoost = s.turboTimer > 0 ? 1.38 : 1;

          if (s.isAi) {
            const targets = spinners.filter((o) => o.alive && o.id !== s.id);
            if (targets.length > 0) {
              targets.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
              const nearest = targets[0];
              const desiredAngle = Math.atan2(nearest.y - s.y, nearest.x - s.x);
              const distCenter = Math.hypot(s.x - CENTER, s.y - CENTER);
              const targetAngle =
                distCenter > arenaRadius * 0.68
                  ? Math.atan2(CENTER - s.y, CENTER - s.x)
                  : desiredAngle;

              const rawDiff = targetAngle - s.aimAngle;
              const diff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
              s.aimAngle += Math.sign(diff) * Math.min(Math.abs(diff), dt * 4.4);

              s.vx += Math.cos(s.aimAngle) * 195 * speedBoost * dt;
              s.vy += Math.sin(s.aimAngle) * 195 * speedBoost * dt;

              if (s.dashCooldown <= 0 && Math.abs(diff) < 0.35 && Math.random() < dt * 2.1) {
                launchDash(s, 0.55 + Math.random() * 0.35);
              }
            }
          } else {
            const { dx, dy, action } = getDirectionalVector(s.id);
            const touchAim = padAimRef.current[s.id];

            if (dx !== 0 || dy !== 0) {
              s.aimAngle = Math.atan2(dy, dx);
              const mag = Math.hypot(dx, dy);
              s.vx += (dx / mag) * 340 * speedBoost * dt;
              s.vy += (dy / mag) * 340 * speedBoost * dt;
            } else if (touchAim !== null && touchAim !== undefined) {
              s.aimAngle = touchAim;
              s.vx += Math.cos(s.aimAngle) * 240 * speedBoost * dt;
              s.vy += Math.sin(s.aimAngle) * 240 * speedBoost * dt;
            } else {
              s.aimAngle += s.aimDir * dt * 2.9;
            }

            if (action && s.dashCooldown <= 0) {
              s.isCharging = true;
              s.charge = Math.min(1, s.charge + dt * 1.9);
            } else if (s.isCharging) {
              launchDash(s, Math.max(0.42, s.charge));
            }
          }

          const dxC = CENTER - s.x;
          const dyC = CENTER - s.y;
          s.vx += dxC * 0.28 * dt;
          s.vy += dyC * 0.28 * dt;

          s.vx *= Math.pow(0.28, dt);
          s.vy *= Math.pow(0.28, dt);

          s.x += s.vx * dt;
          s.y += s.vy * dt;

          const rad = getRadius(s);
          s.trail.push({ x: s.x, y: s.y, r: rad });
          if (s.trail.length > 10) s.trail.shift();

          // Power Core Pickup
          for (let ci = powerCores.length - 1; ci >= 0; ci--) {
            const core = powerCores[ci];
            if (Math.hypot(core.x - s.x, core.y - s.y) < rad + 18) {
              if (core.kind === 'turbo') {
                s.turboTimer = 5.5;
                s.dashCooldown = 0;
              } else {
                s.giantTimer = 6.5;
              }
              rings.push({
                x: core.x,
                y: core.y,
                radius: 12,
                maxRadius: 72,
                color: core.kind === 'turbo' ? '#22D3EE' : '#FACC15',
                life: 0.35,
              });
              spawnSparks(core.x, core.y, core.kind === 'turbo' ? '#22D3EE' : '#FACC15', 18, 260);
              soundEngine.playPowerUp();
              powerCores.splice(ci, 1);
            }
          }

          // Arena Rim Ring-Out
          const distFromCenter = Math.hypot(s.x - CENTER, s.y - CENTER);
          if (distFromCenter > arenaRadius + 6) {
            s.alive = false;
            s.eliminatedAt = elapsed;
            if (s.lastHitBy) {
              const attacker = spinners.find((k) => k.id === s.lastHitBy);
              if (attacker) attacker.knockouts += 1;
            }
            shakePower = 14;
            if (rings.length >= 16) rings.shift();
            rings.push({
              x: s.x,
              y: s.y,
              radius: 16,
              maxRadius: 95,
              color: s.color,
              life: 0.45,
            });
            spawnSparks(s.x, s.y, s.color, 26, 360);
            soundEngine.playEliminate();
            setAliveStatus(spinners.map((item) => ({ id: item.id, alive: item.alive, isAi: item.isAi, knockouts: item.knockouts })));
          }
        }

        // Spinner-to-Spinner Elastic Collisions with Giant Mass Factor
        for (let i = 0; i < spinners.length; i++) {
          const a = spinners[i];
          if (!a.alive) continue;
          for (let j = i + 1; j < spinners.length; j++) {
            const b = spinners[j];
            if (!b.alive) continue;

            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            const minDist = getRadius(a) + getRadius(b);
            if (dist > 0 && dist < minDist) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = minDist - dist;
              a.x -= nx * overlap * 0.5;
              a.y -= ny * overlap * 0.5;
              b.x += nx * overlap * 0.5;
              b.y += ny * overlap * 0.5;

              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const velAlongNormal = rvx * nx + rvy * ny;
              if (velAlongNormal < 0) {
                const ma = getMass(a);
                const mb = getMass(b);
                const restitution = 1.28;
                const jImp = (-(1 + restitution) * velAlongNormal) / (1 / ma + 1 / mb);
                a.vx -= (jImp / ma) * nx;
                a.vy -= (jImp / ma) * ny;
                b.vx += (jImp / mb) * nx;
                b.vy += (jImp / mb) * ny;

                const pop = 150;
                a.vx -= nx * pop * (mb / ma);
                a.vy -= ny * pop * (mb / ma);
                b.vx += nx * pop * (ma / mb);
                b.vy += ny * pop * (ma / mb);

                a.lastHitBy = b.id;
                a.lastHitTimer = 3.0;
                b.lastHitBy = a.id;
                b.lastHitTimer = 3.0;

                const impactX = (a.x + b.x) * 0.5;
                const impactY = (a.y + b.y) * 0.5;
                shakePower = Math.max(shakePower, ma > 1 || mb > 1 ? 13 : 9);
                if (rings.length >= 16) rings.shift();
                rings.push({
                  x: impactX,
                  y: impactY,
                  radius: 8,
                  maxRadius: 62,
                  color: '#FACC15',
                  life: 0.24,
                });
                spawnSparks(impactX, impactY, '#FDE047', 18, 340);
                soundEngine.playClash(Math.abs(velAlongNormal) / 250);
              }
            }
          }
        }

        const alive = spinners.filter((s) => s.alive);
        if (alive.length <= 1) {
          finished = true;
          const winner = alive[0];
          const entries = spinners.map((s) => ({
            slotId: s.id,
            name: s.name,
            isAi: s.isAi,
            colorHex: s.color,
            scoreLabel: s.alive ? 'CHAMPION' : `KO ${s.eliminatedAt.toFixed(1)}s`,
            numericScore: s.alive ? 9999 : s.eliminatedAt,
            isWinner: winner ? s.id === winner.id : false,
          }));

          const matchResult: MatchResult = {
            headline: winner ? `${winner.name} Wins!` : 'Double Ring-Out Draw!',
            subline: winner
              ? 'Last combat spinner standing inside the stadium.'
              : 'All spinners flew off the edge at the exact same moment.',
            winningHumanIds: winner && !winner.isAi ? [winner.id] : [],
            entries,
          };
          soundEngine.playVictory();
          setResult(matchResult);
          onMatchComplete(matchResult);
        }
      }

      // Sparks & Rings
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= 0.94;
        sp.vy *= 0.94;
        sp.life -= dt;
        if (sp.life <= 0) sparks.splice(i, 1);
      }

      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.radius += (r.maxRadius - r.radius) * 10 * dt;
        r.life -= dt;
        if (r.life <= 0) rings.splice(i, 1);
      }

      shakePower *= Math.pow(0.02, dt);

      // Render Full-Stage Volcanic Reactor Arena
      const stage = beginFullStage(ctx, canvas, LOGICAL_SIZE, LOGICAL_SIZE, {
        top: '#19081B',
        mid: '#120518',
        bottom: '#080412',
        glow: 'rgba(225, 29, 72, 0.16)',
        gridColor: 'rgba(255, 255, 255, 0.04)',
      });
      ctx.save();
      if (shakePower > 0.3) {
        ctx.translate(
          (Math.random() - 0.5) * shakePower * 2,
          (Math.random() - 0.5) * shakePower * 2
        );
      }

      const bgGrad = ctx.createRadialGradient(
        CENTER,
        CENTER,
        arenaRadius * 0.7,
        CENTER,
        CENTER,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      bgGrad.addColorStop(0, '#4C0E2E');
      bgGrad.addColorStop(0.65, '#19081B');
      bgGrad.addColorStop(1, '#080412');
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft - 20, stage.visibleTop - 20);
      ctx.lineTo(stage.visibleLeft + stage.visibleW + 20, stage.visibleTop - 20);
      ctx.lineTo(stage.visibleLeft + stage.visibleW + 20, stage.visibleTop + stage.visibleH + 20);
      ctx.lineTo(stage.visibleLeft - 20, stage.visibleTop + stage.visibleH + 20);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath();
      ctx.arc(CENTER, CENTER + 12, arenaRadius + 16, 0, Math.PI * 2);
      ctx.fill();

      const rimGrad = ctx.createLinearGradient(0, CENTER - arenaRadius, 0, CENTER + arenaRadius);
      rimGrad.addColorStop(0, '#F59E0B');
      rimGrad.addColorStop(0.5, '#9F1239');
      rimGrad.addColorStop(1, '#4C0519');
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.arc(CENTER, CENTER, arenaRadius + 10, 0, Math.PI * 2);
      ctx.fill();

      const floorGrad = ctx.createRadialGradient(CENTER, CENTER - 30, 18, CENTER, CENTER, arenaRadius);
      floorGrad.addColorStop(0, '#4C1D48');
      floorGrad.addColorStop(0.65, '#2A0E2D');
      floorGrad.addColorStop(0.92, '#500A24');
      floorGrad.addColorStop(1, '#9F1239');
      ctx.fillStyle = floorGrad;
      ctx.beginPath();
      ctx.arc(CENTER, CENTER, arenaRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(251, 113, 133, 0.55)';
      ctx.lineWidth = 4;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(CENTER, CENTER, arenaRadius - 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 2;
      [0.35, 0.65].forEach((ratio) => {
        ctx.beginPath();
        ctx.arc(CENTER, CENTER, arenaRadius * ratio, 0, Math.PI * 2);
        ctx.stroke();
      });

      for (const core of powerCores) drawPowerCore(core);

      for (const r of rings) {
        ctx.save();
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = Math.max(0, r.life * 3.2);
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const s of spinners) {
        if (s.alive) drawSpinner(s);
      }

      for (const sp of sparks) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
    };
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

  const startCornerTouch = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padChargeRef.current[slotId] = true;
    padStartRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveCornerTouch = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const start = padStartRef.current[slotId];
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.hypot(dx, dy) > 12) {
      padAimRef.current[slotId] = Math.atan2(dy, dx);
    }
  };

  const endCornerTouch = (slotId: 1 | 2 | 3 | 4) => {
    padChargeRef.current[slotId] = false;
    padAimRef.current[slotId] = null;
    padStartRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderCornerButton = (slotId: 1 | 2 | 3 | 4, positionClass: string) => {
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const status = aliveStatus.find((a) => a.id === slotId);
    if (!status || status.isAi) return null;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        disabled={!status.alive}
        onPointerDown={(e) => startCornerTouch(slotId, e)}
        onPointerMove={(e) => moveCornerTouch(slotId, e)}
        onPointerUp={() => endCornerTouch(slotId)}
        onPointerCancel={() => endCornerTouch(slotId)}
        style={{
          ...(pressed
            ? {
                borderColor: '#FACC15',
                boxShadow: `0 0 34px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${positionClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer ${
          !status.alive ? 'opacity-30 grayscale' : 'active:scale-95'
        }`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Flame className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 font-mono text-[11px] font-extrabold tabular-nums opacity-95">
          {status.knockouts} KO
        </span>
        <span className="text-[10px] sm:text-[11px] font-bold opacity-90 inline-flex items-center gap-1">
          <Hand className="h-3 w-3" aria-hidden="true" />
          Dash
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Spinner War"
        subtitle="Grab Turbo ⚡ & Giant ★ Cores · Knock rivals out of the bowl"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex items-center gap-1.5">
            {aliveStatus.map((item) => {
              const slot = PLAYER_SLOTS.find((s) => s.id === item.id)!;
              return (
                <span
                  key={item.id}
                  className={`player-badge-round p${item.id} flex h-7 w-7 items-center justify-center font-display text-[11px] font-extrabold transition-opacity ${
                    item.alive ? 'opacity-100' : 'opacity-25 line-through'
                  }`}
                  style={{
                    color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {item.isAi ? 'AI' : slot.label}
                </span>
              );
            })}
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
            <div className="font-display text-6xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.75)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderCornerButton(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderCornerButton(1, 'absolute bottom-2.5 left-2.5')}
            {renderCornerButton(2, 'absolute top-2.5 right-2.5')}
          </>
        ) : (
          <>
            {renderCornerButton(1, 'absolute bottom-2.5 left-2.5')}
            {renderCornerButton(2, 'absolute bottom-2.5 right-2.5')}
            {renderCornerButton(3, 'absolute top-2.5 left-2.5')}
            {renderCornerButton(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Spinner War"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Spinner War"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
