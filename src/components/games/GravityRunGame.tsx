import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Shield, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface RunnerState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vy: number;
  gravDir: 1 | -1; // 1 = floor, -1 = ceiling
  grounded: boolean;
  score: number;
  combo: number;
  bestCombo: number;
  orbsCollected: number;
  grazes: number;
  flips: number;
  shielded: boolean;
  invulnTimer: number;
  boostTimer: number;
  runCycle: number;
  scarfTrail: Array<{ x: number; y: number }>;
  flipQueued: boolean;
}

interface TunnelHazard {
  id: number;
  x: number;
  side: 'floor' | 'ceiling' | 'saw';
  w: number;
  h: number;
  y: number;
  rot: number;
  grazedBy: Set<number>;
}

interface ChronoOrb {
  id: number;
  x: number;
  y: number;
  r: number;
  tier: 'cyan' | 'gold' | 'shield';
  collectedBy: Set<number>;
}

interface ConduitParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 44;
const CEILING_Y = 66;
const FLOOR_Y = 534;
const SURGE_THRESHOLD = 12;

export const GravityRunGame: React.FC<ActiveGameProps> = ({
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
  const [hudRunners, setHudRunners] = useState<RunnerState[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const padFlipTriggerRef = useRef<Record<number, boolean>>({});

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
    const runners: RunnerState[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const baseX = 185 + idx * (total <= 2 ? 84 : 56);
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: baseX,
        y: FLOOR_Y - 24,
        vy: 0,
        gravDir: 1,
        grounded: true,
        score: 0,
        combo: 1,
        bestCombo: 1,
        orbsCollected: 0,
        grazes: 0,
        flips: 0,
        shielded: false,
        invulnTimer: 0,
        boostTimer: 0,
        runCycle: idx * 1.4,
        scarfTrail: [],
        flipQueued: false,
      };
    });

    let nextEntityId = 1;
    const hazards: TunnelHazard[] = [];
    const orbs: ChronoOrb[] = [];
    const particles: ConduitParticle[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let worldDist = 0;
    let spawnTimer = 0.62;
    let orbTimer = 0.38;
    let countdownTimer = 2.0;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let surgeAnnounced = false;
    let screenShake = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudRunners(runners.map((r) => ({ ...r, scarfTrail: [] })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 110) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const s = 70 + Math.random() * 250;
        const life = 0.32 + Math.random() * 0.34;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s - 95,
          vy: Math.sin(a) * s,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life,
          maxLife: life,
          size: 2.8 + Math.random() * 4.5,
        });
      }
    };

    const nextMultiplier = (current: number): number => {
      if (current < 2) return 2;
      if (current < 3) return 3;
      return 5;
    };

    const triggerFlip = (r: RunnerState, overdrive: boolean) => {
      if (!r.grounded && Math.abs(r.vy) > 440) return;
      r.gravDir = r.gravDir === 1 ? -1 : 1;
      r.grounded = false;
      r.vy = r.gravDir * 270;
      r.flips += 1;
      r.score += 3 * (overdrive ? 2 : 1);

      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({ x: r.x, y: r.y, r: 10, color: r.color, life: 0.38 });
      spawnBurst(r.x - 10, r.y, r.color, 12);
      soundEngine.playGravityFlip(r.gravDir === -1);

      // Check close-call graze on nearby hazards when flipping!
      for (const hz of hazards) {
        if (hz.grazedBy.has(r.id)) continue;
        const dx = hz.x - r.x;
        if (dx > -22 && dx < 88) {
          const onSameSide =
            (hz.side === 'floor' && r.gravDir === -1) ||
            (hz.side === 'ceiling' && r.gravDir === 1) ||
            (hz.side === 'saw' && Math.abs(hz.y - r.y) < 115);
          if (onSameSide) {
            hz.grazedBy.add(r.id);
            r.grazes += 1;
            r.combo = nextMultiplier(r.combo);
            r.bestCombo = Math.max(r.bestCombo, r.combo);
            const bonus = 15 * r.combo * (overdrive ? 2 : 1);
            r.score += bonus;
            r.boostTimer = 0.7;
            if (callouts.length >= 16) callouts.shift();
            callouts.push({
              x: r.x + 12,
              y: r.y - 36 * r.gravDir,
              text: `GRAZE! +${bonus} x${r.combo}`,
              color: '#FDE047',
              life: 0.85,
            });
            soundEngine.playStreakChime(r.combo);
            break;
          }
        }
      }
    };

    const drawConduitBackground = (
      vl: number,
      vt: number,
      vr: number,
      vb: number,
      overdrive: boolean
    ) => {
      const vw = vr - vl;
      const vh = vb - vt;

      const bg = ctx.createLinearGradient(0, vt, 0, vb);
      bg.addColorStop(0, overdrive ? '#2D0728' : '#08051E');
      bg.addColorStop(0.5, overdrive ? '#430D3F' : '#1B0E42');
      bg.addColorStop(1, overdrive ? '#1A0833' : '#061534');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(vl, vt);
      ctx.lineTo(vr, vt);
      ctx.lineTo(vr, vb);
      ctx.lineTo(vl, vb);
      ctx.closePath();
      ctx.fill();

      // Far parallax curved cavern arches
      const archSpan = 260;
      const archOff = (worldDist * 0.25) % archSpan;
      const startArch = Math.floor(vl / archSpan) * archSpan - archSpan;
      ctx.fillStyle = overdrive ? 'rgba(244, 63, 94, 0.14)' : 'rgba(56, 189, 248, 0.1)';
      for (let ax = startArch; ax <= vr + archSpan; ax += archSpan) {
        const x = ax - archOff;
        ctx.beginPath();
        ctx.moveTo(x, CEILING_Y);
        ctx.quadraticCurveTo(x + 48, CEILING_Y + 95, x + 22, FLOOR_Y);
        ctx.lineTo(x + 76, FLOOR_Y);
        ctx.quadraticCurveTo(x + 56, CEILING_Y + 135, x + 104, CEILING_Y);
        ctx.closePath();
        ctx.fill();
      }

      // Mid-tunnel glowing plasma streams (curved paths, no plain straight bars)
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const ly = 136 + i * 62;
        const span = vw + 260;
        const lx = vl - 130 + (((i * 250 - worldDist * 0.88) % span + span) % span);
        const wave = Math.sin(elapsed * 4 + i) * 8;
        ctx.strokeStyle = overdrive ? 'rgba(253, 224, 71, 0.28)' : 'rgba(167, 139, 250, 0.2)';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.quadraticCurveTo(lx + 45, ly + wave, lx + 92, ly);
        ctx.stroke();
      }

      // Sculpted Upper & Lower Conduit Cliffs with glowing plasma edge curves
      const ceilGrad = ctx.createLinearGradient(0, vt, 0, CEILING_Y);
      ceilGrad.addColorStop(0, '#090514');
      ceilGrad.addColorStop(1, overdrive ? '#9D174D' : '#5B21B6');
      ctx.fillStyle = ceilGrad;
      ctx.beginPath();
      ctx.moveTo(vl, vt);
      ctx.lineTo(vr, vt);
      ctx.lineTo(vr, CEILING_Y);
      const ridgeStep = 140;
      const ridgeOff = worldDist % ridgeStep;
      for (let rx = vr + ridgeStep; rx >= vl - ridgeStep; rx -= ridgeStep) {
        const x = rx - ridgeOff;
        ctx.quadraticCurveTo(x - ridgeStep * 0.5, CEILING_Y - 10, x - ridgeStep, CEILING_Y);
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = overdrive ? '#FDE047' : '#E879F9';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(vl, CEILING_Y);
      for (let rx = Math.floor(vl / ridgeStep) * ridgeStep; rx <= vr + ridgeStep; rx += ridgeStep) {
        const x = rx - ridgeOff;
        ctx.quadraticCurveTo(x + ridgeStep * 0.5, CEILING_Y - 8, x + ridgeStep, CEILING_Y);
      }
      ctx.stroke();

      const floorGrad = ctx.createLinearGradient(0, FLOOR_Y, 0, vb);
      floorGrad.addColorStop(0, overdrive ? '#0E7490' : '#0369A1');
      floorGrad.addColorStop(1, '#050914');
      ctx.fillStyle = floorGrad;
      ctx.beginPath();
      ctx.moveTo(vl, vb);
      ctx.lineTo(vr, vb);
      ctx.lineTo(vr, FLOOR_Y);
      for (let rx = vr + ridgeStep; rx >= vl - ridgeStep; rx -= ridgeStep) {
        const x = rx - ridgeOff;
        ctx.quadraticCurveTo(x - ridgeStep * 0.5, FLOOR_Y + 10, x - ridgeStep, FLOOR_Y);
      }
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = overdrive ? '#FACC15' : '#22D3EE';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(vl, FLOOR_Y);
      for (let rx = Math.floor(vl / ridgeStep) * ridgeStep; rx <= vr + ridgeStep; rx += ridgeStep) {
        const x = rx - ridgeOff;
        ctx.quadraticCurveTo(x + ridgeStep * 0.5, FLOOR_Y + 8, x + ridgeStep, FLOOR_Y);
      }
      ctx.stroke();

      // Scrolling directional chevrons inside track ledges
      const chevGap = 115;
      const cOff = worldDist % chevGap;
      const startC = Math.floor(vl / chevGap) * chevGap - chevGap;
      ctx.strokeStyle = overdrive ? 'rgba(253, 224, 71, 0.52)' : 'rgba(255,255,255,0.32)';
      ctx.lineWidth = 3;
      for (let x = startC; x < vr + chevGap; x += chevGap) {
        const sx = x - cOff;
        ctx.beginPath();
        ctx.moveTo(sx, FLOOR_Y + 14);
        ctx.quadraticCurveTo(sx + 10, FLOOR_Y + 21, sx + 16, FLOOR_Y + 24);
        ctx.quadraticCurveTo(sx + 10, FLOOR_Y + 27, sx, FLOOR_Y + 34);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(sx, CEILING_Y - 14);
        ctx.quadraticCurveTo(sx + 10, CEILING_Y - 21, sx + 16, CEILING_Y - 24);
        ctx.quadraticCurveTo(sx + 10, CEILING_Y - 27, sx, CEILING_Y - 34);
        ctx.stroke();
      }
    };

    const drawCrystalHazard = (h: TunnelHazard) => {
      ctx.save();
      if (h.side === 'saw') {
        ctx.translate(h.x, h.y);
        ctx.rotate(h.rot);
        const r = h.w * 0.55;

        // Outer plasma glow halo
        const glow = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, r * 1.45);
        glow.addColorStop(0, 'rgba(239, 68, 68, 0.55)');
        glow.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
        ctx.fill();

        // Swept curved scythe saw blades with bold dark ink outline
        const blades = 8;
        const sawGrad = ctx.createRadialGradient(-4, -4, 3, 0, 0, r);
        sawGrad.addColorStop(0, '#FEF08A');
        sawGrad.addColorStop(0.55, '#EF4444');
        sawGrad.addColorStop(1, '#7F1D1D');
        ctx.fillStyle = sawGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i < blades; i++) {
          const a0 = (i * Math.PI * 2) / blades;
          const aMid = a0 + Math.PI / blades;
          const aNext = ((i + 1) * Math.PI * 2) / blades;
          if (i === 0) ctx.moveTo(Math.cos(a0) * r * 0.62, Math.sin(a0) * r * 0.62);
          ctx.quadraticCurveTo(
            Math.cos(aMid - 0.12) * r * 1.18,
            Math.sin(aMid - 0.12) * r * 1.18,
            Math.cos(aMid + 0.14) * r,
            Math.sin(aMid + 0.14) * r
          );
          ctx.lineTo(Math.cos(aNext) * r * 0.62, Math.sin(aNext) * r * 0.62);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        return;
      }

      const isCeil = h.side === 'ceiling';
      const baseY = isCeil ? CEILING_Y : FLOOR_Y;
      const tipY = isCeil ? CEILING_Y + h.h : FLOOR_Y - h.h;

      const grad = ctx.createLinearGradient(h.x - h.w / 2, baseY, h.x + h.w / 2, tipY);
      grad.addColorStop(0, isCeil ? '#7E22CE' : '#C2410C');
      grad.addColorStop(0.55, '#EF4444');
      grad.addColorStop(1, '#FEF08A');

      ctx.fillStyle = grad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(h.x - h.w * 0.56, baseY);
      ctx.quadraticCurveTo(h.x - h.w * 0.24, (baseY + tipY) * 0.52, h.x, tipY);
      ctx.quadraticCurveTo(h.x + h.w * 0.26, (baseY + tipY) * 0.48, h.x + h.w * 0.56, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner crystal highlight ridge
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(h.x - 1, tipY + (isCeil ? -6 : 6));
      ctx.quadraticCurveTo(h.x - 6, (baseY + tipY) * 0.5, h.x - 10, baseY);
      ctx.stroke();
      ctx.restore();
    };

    const drawCyberRunner = (r: RunnerState) => {
      if (r.invulnTimer > 0 && Math.floor(elapsed * 20) % 2 === 0) return;

      // Flowing tapered energy scarf ribbon (curved polygon, no flat dots)
      if (r.scarfTrail.length >= 2) {
        ctx.save();
        const scarfGrad = ctx.createLinearGradient(
          r.scarfTrail[0].x,
          r.scarfTrail[0].y,
          r.x,
          r.y
        );
        scarfGrad.addColorStop(0, 'rgba(255,255,255,0)');
        scarfGrad.addColorStop(1, r.combo >= 3 ? '#FDE047' : r.color);
        ctx.fillStyle = scarfGrad;
        ctx.beginPath();
        ctx.moveTo(r.scarfTrail[0].x, r.scarfTrail[0].y);
        for (let i = 1; i < r.scarfTrail.length; i++) {
          const p = r.scarfTrail[i];
          const w = (i / r.scarfTrail.length) * 8;
          ctx.lineTo(p.x, p.y - w * r.gravDir);
        }
        ctx.lineTo(r.x - 6, r.y - 6 * r.gravDir);
        ctx.lineTo(r.x - 6, r.y + 4 * r.gravDir);
        for (let i = r.scarfTrail.length - 1; i >= 0; i--) {
          const p = r.scarfTrail[i];
          const w = (i / r.scarfTrail.length) * 6;
          ctx.lineTo(p.x, p.y + w * r.gravDir);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(r.x, r.y - 9 * r.gravDir);
      ctx.scale(1.98, 1.98 * r.gravDir);

      // Ground contact shadow
      if (r.grounded) {
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.ellipse(0, 21, 19, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      const stride = r.grounded ? Math.sin(r.runCycle) : 0.72;

      // Sculpted Rear Leg + Boot (tapered organic limb, no stick lines)
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-4, 4);
      ctx.quadraticCurveTo(-8 - stride * 8, 11, -11 - stride * 11, 19);
      ctx.lineTo(-3 - stride * 10, 20);
      ctx.quadraticCurveTo(-1 - stride * 5, 11, 2, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Back-mounted Jetpack + Flame Plume
      if (!r.grounded || r.boostTimer > 0) {
        const fLen = 14 + Math.sin(elapsed * 42) * 5;
        ctx.fillStyle = '#FB923C';
        ctx.beginPath();
        ctx.moveTo(-14, 2);
        ctx.quadraticCurveTo(-22, 10 + fLen * 0.5, -18, 14 + fLen);
        ctx.quadraticCurveTo(-9, 10 + fLen * 0.4, -8, 4);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.moveTo(-13, 3);
        ctx.quadraticCurveTo(-18, 8 + fLen * 0.3, -15, 10 + fLen * 0.65);
        ctx.quadraticCurveTo(-10, 7, -9, 4);
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = '#64748B';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-15, -8);
      ctx.quadraticCurveTo(-19, -2, -16, 6);
      ctx.lineTo(-7, 6);
      ctx.quadraticCurveTo(-7, -4, -10, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Front Leg + Armored Boot
      ctx.fillStyle = r.color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.quadraticCurveTo(4 + stride * 7, 11, 8 + stride * 11, 19);
      ctx.lineTo(15 + stride * 11, 19);
      ctx.quadraticCurveTo(9 + stride * 5, 11, 6, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Contoured Armored Suit Torso (zero roundRect box!)
      const bodyGrad = ctx.createLinearGradient(-10, -12, 12, 8);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.32, r.color);
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-9, 6);
      ctx.quadraticCurveTo(-12, -4, -7, -11);
      ctx.quadraticCurveTo(3, -14, 10, -8);
      ctx.quadraticCurveTo(13, -1, 9, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Pumping Arm + Gauntlet
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(2, -7);
      ctx.quadraticCurveTo(10 + stride * 4, -5, 15 + stride * 4, 2);
      ctx.quadraticCurveTo(11 + stride * 3, 6, 2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Aerodynamic Cyber-Speedster Helmet with Swept Spoiler Fin
      const helmGrad = ctx.createRadialGradient(-1, -19, 2, 2, -16, 13);
      helmGrad.addColorStop(0, '#FFFFFF');
      helmGrad.addColorStop(0.55, '#E2E8F0');
      helmGrad.addColorStop(1, '#64748B');
      ctx.fillStyle = helmGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-10, -14);
      ctx.lineTo(-15, -24);
      ctx.quadraticCurveTo(-3, -29, 7, -26);
      ctx.quadraticCurveTo(14, -22, 12.5, -13);
      ctx.quadraticCurveTo(6, -7, -4, -7.5);
      ctx.quadraticCurveTo(-10, -8, -10, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Curved iridium visor
      ctx.fillStyle = '#090514';
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(2, -22);
      ctx.quadraticCurveTo(13.5, -21, 12, -14);
      ctx.quadraticCurveTo(6, -12, 2, -15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.ellipse(8.5, -17.5, 3, 1.5, 0.25, 0, Math.PI * 2);
      ctx.fill();

      // Active Prism Shield Bubble
      if (r.shielded) {
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2.2;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
        ctx.beginPath();
        ctx.arc(0, -3, 27, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.restore();

      // Floating P-tag
      ctx.save();
      ctx.font = '900 14px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      const tag = r.isAi ? 'AI' : `P${r.id}`;
      ctx.strokeText(tag, r.x, r.y - 60 * r.gravDir + (r.gravDir < 0 ? 15 : 0));
      ctx.fillStyle = r.color;
      ctx.fillText(tag, r.x, r.y - 60 * r.gravDir + (r.gravDir < 0 ? 15 : 0));
      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...runners.map((r) => r.score));
      const winners = runners.filter((r) => r.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Rules the Conduit!` : 'Gravity Run Tie!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (r: RunnerState) => r.score === topScore;

      if (selectedMode === '2v2') {
        const teamA = runners
          .filter((r) => r.id === 1 || r.id === 3)
          .reduce((s, r) => s + r.score, 0);
        const teamB = runners
          .filter((r) => r.id === 2 || r.id === 4)
          .reduce((s, r) => s + r.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (r) => r.id === 1 || r.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (r) => r.id === 2 || r.id === 4;
        } else {
          headline = `2v2 Conduit Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const bestComboOverall = Math.max(...runners.map((r) => r.bestCombo));
      const mostOrbs = Math.max(...runners.map((r) => r.orbsCollected));
      const totalGrazes = runners.reduce((s, r) => s + r.grazes, 0);

      const matchResult: MatchResult = {
        headline,
        subline: '44-Second Gravity Conduit Surge complete.',
        highlights: [
          `Peak Streak: x${bestComboOverall}`,
          `Top Orbs: ${mostOrbs}`,
          `Close-Call Grazes: ${totalGrazes}`,
        ],
        winningHumanIds,
        entries: runners.map((r) => ({
          slotId: r.id,
          name: r.name,
          isAi: r.isAi,
          colorHex: r.color,
          scoreLabel: `${r.score} PTS`,
          numericScore: r.score,
          isWinner: isTeamWinner(r),
        })),
      };
      soundEngine.playVictory();
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      elapsed += dt;
      if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 2.6);

      if (countdownTimer > 0) {
        countdownTimer -= dt;
        const ceil = Math.ceil(countdownTimer * 1.45);
        if (ceil !== lastCountdown && ceil >= 1 && ceil <= 3) {
          lastCountdown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('RUN!');
          soundEngine.playCountdownTick(true);
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const overdrive = remaining <= SURGE_THRESHOLD;
        if (overdrive && !surgeAnnounced) {
          surgeAnnounced = true;
          soundEngine.playFrenzyAlert();
          screenShake = 0.45;
          if (callouts.length >= 16) callouts.shift();
          callouts.push({
            x: ARENA_W / 2,
            y: ARENA_H / 2,
            text: 'HYPER SURGE · 2X POINTS!',
            color: '#FDE047',
            life: 1.2,
          });
        }

        const tunnelSpeed = (overdrive ? 465 : 350) + Math.min(95, elapsed * 2.2);
        worldDist += tunnelSpeed * dt;

        // Spawn hazards
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          const roll = Math.random();
          const side: TunnelHazard['side'] =
            roll < 0.4 ? 'floor' : roll < 0.8 ? 'ceiling' : 'saw';
          const h = side === 'saw' ? 58 : 64 + Math.random() * 68;
          const w = side === 'saw' ? 58 : 48 + Math.random() * 26;
          if (hazards.length >= 20) hazards.shift();
          hazards.push({
            id: nextEntityId++,
            x: ARENA_W + 70,
            side,
            w,
            h,
            y:
              side === 'saw'
                ? 215 + Math.random() * 170
                : side === 'ceiling'
                  ? CEILING_Y + h / 2
                  : FLOOR_Y - h / 2,
            rot: 0,
            grazedBy: new Set(),
          });
          spawnTimer = overdrive ? 0.54 + Math.random() * 0.28 : 0.74 + Math.random() * 0.34;
        }

        // Spawn Chrono-Orbs & Shield Orbs
        orbTimer -= dt;
        if (orbTimer <= 0) {
          const laneChoices = [CEILING_Y + 50, ARENA_H / 2, FLOOR_Y - 50];
          const rRoll = Math.random();
          const tier: ChronoOrb['tier'] =
            rRoll < 0.14 ? 'shield' : overdrive || rRoll < 0.42 ? 'gold' : 'cyan';
          if (orbs.length >= 18) orbs.shift();
          orbs.push({
            id: nextEntityId++,
            x: ARENA_W + 50,
            y: laneChoices[Math.floor(Math.random() * laneChoices.length)],
            r: tier === 'gold' ? 16 : 14,
            tier,
            collectedBy: new Set(),
          });
          orbTimer = overdrive ? 0.44 : 0.65;
        }

        for (let i = hazards.length - 1; i >= 0; i--) {
          const hz = hazards[i];
          hz.x -= tunnelSpeed * dt;
          hz.rot += dt * 7.5;
          if (hz.x < -100) hazards.splice(i, 1);
        }
        for (let i = orbs.length - 1; i >= 0; i--) {
          const o = orbs[i];
          o.x -= tunnelSpeed * dt;
          if (o.x < -70) orbs.splice(i, 1);
        }

        for (const r of runners) {
          r.invulnTimer = Math.max(0, r.invulnTimer - dt);
          r.boostTimer = Math.max(0, r.boostTimer - dt);
          r.runCycle += dt * (overdrive ? 21 : 16);

          if (r.isAi) {
            const danger = hazards.find((hz) => {
              if (hz.x < r.x - 10 || hz.x > r.x + 175) return false;
              if (hz.side === 'floor' && r.gravDir === 1) return true;
              if (hz.side === 'ceiling' && r.gravDir === -1) return true;
              if (hz.side === 'saw' && Math.abs(hz.y - r.y) < 58) return true;
              return false;
            });
            const oppositeUnsafe = hazards.some((hz) => {
              if (hz.x < r.x || hz.x > r.x + 140) return false;
              if (hz.side === 'floor' && r.gravDir === -1) return true;
              if (hz.side === 'ceiling' && r.gravDir === 1) return true;
              return false;
            });
            if (danger && r.grounded && (!oppositeUnsafe || danger.x < r.x + 95)) {
              triggerFlip(r, overdrive);
            } else if (!danger && r.grounded && !oppositeUnsafe) {
              const targetOrb = orbs.find(
                (o) => !o.collectedBy.has(r.id) && o.x > r.x + 25 && o.x < r.x + 155
              );
              if (
                targetOrb &&
                ((targetOrb.y < 165 && r.gravDir === 1) ||
                  (targetOrb.y > 435 && r.gravDir === -1))
              ) {
                triggerFlip(r, overdrive);
              }
            }
          } else if (padFlipTriggerRef.current[r.id] || r.flipQueued) {
            padFlipTriggerRef.current[r.id] = false;
            r.flipQueued = false;
            triggerFlip(r, overdrive);
          }

          r.vy += r.gravDir * 2550 * dt;
          r.y += r.vy * dt;

          if (r.y >= FLOOR_Y - 24) {
            r.y = FLOOR_Y - 24;
            r.vy = 0;
            if (!r.grounded && r.gravDir === 1) {
              r.grounded = true;
              spawnBurst(r.x, FLOOR_Y - 4, r.color, 7);
            }
          } else if (r.y <= CEILING_Y + 24) {
            r.y = CEILING_Y + 24;
            r.vy = 0;
            if (!r.grounded && r.gravDir === -1) {
              r.grounded = true;
              spawnBurst(r.x, CEILING_Y + 4, r.color, 7);
            }
          } else {
            r.grounded = false;
          }

          r.scarfTrail.push({ x: r.x - 10, y: r.y });
          if (r.scarfTrail.length > 10) r.scarfTrail.shift();
          for (const pt of r.scarfTrail) pt.x -= tunnelSpeed * dt * 0.45;

          r.score += Math.round(dt * 12 * (overdrive ? 2 : 1));

          for (const o of orbs) {
            if (o.collectedBy.has(r.id)) continue;
            if (Math.hypot(o.x - r.x, o.y - r.y) < o.r + 28) {
              o.collectedBy.add(r.id);
              r.orbsCollected += 1;
              if (o.tier === 'shield') {
                r.shielded = true;
                r.score += 18 * (overdrive ? 2 : 1);
                spawnBurst(o.x, o.y, '#38BDF8', 18);
                if (callouts.length >= 16) callouts.shift();
                callouts.push({
                  x: r.x,
                  y: r.y - 36 * r.gravDir,
                  text: 'PRISM SHIELD!',
                  color: '#38BDF8',
                  life: 0.85,
                });
                soundEngine.playPowerUp();
              } else {
                r.combo = nextMultiplier(r.combo);
                r.bestCombo = Math.max(r.bestCombo, r.combo);
                const base = o.tier === 'gold' ? 18 : 10;
                const pts = base * r.combo * (overdrive ? 2 : 1);
                r.score += pts;
                spawnBurst(o.x, o.y, o.tier === 'gold' ? '#FDE047' : r.color, 18);
                if (callouts.length >= 16) callouts.shift();
                callouts.push({
                  x: r.x,
                  y: r.y - 34 * r.gravDir,
                  text: `+${pts}${r.combo >= 2 ? ` x${r.combo}!` : ''}`,
                  color: o.tier === 'gold' ? '#FDE047' : r.color,
                  life: 0.78,
                });
                soundEngine.playOrbEat(o.tier === 'gold' ? 'gold' : 'pearl');
              }
            }
          }

          if (r.invulnTimer <= 0) {
            for (const hz of hazards) {
              let hit = false;
              if (hz.side === 'saw') {
                hit = Math.hypot(hz.x - r.x, hz.y - r.y) < hz.w * 0.42 + 15;
              } else if (hz.side === 'floor') {
                hit =
                  Math.abs(hz.x - r.x) < hz.w * 0.34 + 10 &&
                  r.y + 18 > FLOOR_Y - hz.h + 8;
              } else {
                hit =
                  Math.abs(hz.x - r.x) < hz.w * 0.34 + 10 &&
                  r.y - 18 < CEILING_Y + hz.h - 8;
              }
              if (hit) {
                r.invulnTimer = 1.1;
                if (r.shielded) {
                  r.shielded = false;
                  screenShake = 0.25;
                  shockwaves.push({ x: r.x, y: r.y, r: 16, color: '#38BDF8', life: 0.4 });
                  spawnBurst(r.x, r.y, '#38BDF8', 22);
                  if (callouts.length >= 16) callouts.shift();
                  callouts.push({
                    x: r.x,
                    y: r.y - 34 * r.gravDir,
                    text: 'SHIELD SAVED!',
                    color: '#38BDF8',
                    life: 0.85,
                  });
                  soundEngine.playClash(1);
                } else {
                  r.combo = 1;
                  r.score = Math.max(0, r.score - 15);
                  screenShake = 0.42;
                  spawnBurst(r.x, r.y, '#EF4444', 24);
                  if (callouts.length >= 16) callouts.shift();
                  callouts.push({
                    x: r.x,
                    y: r.y - 34 * r.gravDir,
                    text: 'SPIKE HIT -15!',
                    color: '#FB7185',
                    life: 0.85,
                  });
                  soundEngine.playBombHit();
                }
                break;
              }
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
          syncHud();
          finishMatch();
        }
      }

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += 180 * dt;
        sw.life -= dt;
        if (sw.life <= 0) shockwaves.splice(i, 1);
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 28 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      // Corner-safe full-viewport canvas transform
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let padSide = 10;
      let padTop = 8;
      let padBot = cssW >= 640 ? 110 : 100;
      if (playerCount >= 2) {
        const wingW = Math.max(1, cssW - 232);
        const wingH = Math.max(1, cssH - 16);
        const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
        const bandTop = cssW >= 640 ? 108 : 98;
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
      const vr = (cssW - offsetX) / scaleView + 20;
      const vb = (cssH - offsetY) / scaleView + 20;

      const overdrive = remaining <= SURGE_THRESHOLD && countdownTimer <= 0;

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scaleView, scaleView);
      if (screenShake > 0) {
        const mag = screenShake * 10;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      drawConduitBackground(vl, vt, vr, vb, overdrive);

      for (const hz of hazards) drawCrystalHazard(hz);

      for (const o of orbs) {
        const pulse = (1 + Math.sin(elapsed * 8 + o.id) * 0.12) * 1.44;
        ctx.save();
        ctx.translate(o.x, o.y);
        ctx.scale(pulse, pulse);

        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, o.r * 1.7);
        glow.addColorStop(
          0,
          o.tier === 'gold'
            ? 'rgba(250, 204, 21, 0.55)'
            : o.tier === 'shield'
              ? 'rgba(56, 189, 248, 0.55)'
              : 'rgba(125, 211, 252, 0.45)'
        );
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, o.r * 1.7, 0, Math.PI * 2);
        ctx.fill();

        const og = ctx.createRadialGradient(-4, -4, 2, 0, 0, o.r);
        og.addColorStop(0, '#FFFFFF');
        og.addColorStop(
          0.45,
          o.tier === 'gold' ? '#FACC15' : o.tier === 'shield' ? '#22D3EE' : '#60A5FA'
        );
        og.addColorStop(
          1,
          o.tier === 'gold' ? '#B45309' : o.tier === 'shield' ? '#0E7490' : '#1D4ED8'
        );
        ctx.fillStyle = og;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        if (o.tier === 'gold') {
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const rad = i % 2 === 0 ? o.r * 1.15 : o.r * 0.56;
            const a = (i * Math.PI) / 4 + elapsed * 1.5;
            if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
            else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, o.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const r of runners) drawCyberRunner(r);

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
        ctx.font = '900 19px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      if (overdrive && !finished) {
        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        const msg = '⚡ HYPER SURGE · 2X POINTS! ⚡';
        ctx.strokeText(msg, ARENA_W / 2, 46);
        ctx.fillStyle = '#FDE047';
        ctx.fillText(msg, ARENA_W / 2, 46);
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
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      if (!e.repeat) {
        if (k === ' ' || k === 'w') padFlipTriggerRef.current[1] = true;
        if (k === 'enter' || k === 'arrowup') padFlipTriggerRef.current[2] = true;
        if (k === 'u' || k === 'i') padFlipTriggerRef.current[3] = true;
        if (k === 'r' || k === 't') padFlipTriggerRef.current[4] = true;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padFlipTriggerRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudRunners.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} flip gravity`}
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
          <Zap className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
        {hud.combo >= 2 && (
          <span className="text-[10px] font-black text-amber-200">{`x${hud.combo} STREAK`}</span>
        )}
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Gravity Run"
        subtitle="Tap corner / Space to flip gravity · Graze hazards & chain orbs up to x5!"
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
                  : 'border-purple-500/45 bg-[#141824] text-purple-200'
              }`}
            >
              <Timer className="h-3 w-3 text-purple-300" />
              {timeLeft}s
            </span>
            {hudRunners.map((r) => (
              <div
                key={r.id}
                className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                style={{ borderColor: r.color }}
              >
                <span
                  className={`player-badge-round p${r.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: r.id === 4 ? '#422006' : r.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {r.isAi ? 'AI' : `P${r.id}`}
                </span>
                <span>{r.score}</span>
                {r.shielded && <Shield className="h-3 w-3 text-sky-400" />}
                {r.combo >= 2 && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-amber-300">
                    <Flame className="h-3 w-3" />
                    x{r.combo}
                  </span>
                )}
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(168,85,247,0.85)]">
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
          gameTitle="Gravity Run"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Gravity Run"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
