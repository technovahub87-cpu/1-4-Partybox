import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Hand } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage, StageFrame } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

interface ArcherEntity {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  metallicGradient: string;
  metallicRim: string;
  x: number;
  y: number;
  aimAngle: number;
  aimDir: number;
  charge: number;
  isCharging: boolean;
  reloadTimer: number;
  score: number;
  bullseyes: number;
  aiHoldTarget: number;
}

interface TargetEntity {
  id: number;
  laneY: number;
  x: number;
  vx: number;
  radius: number;
  kind: 'straw' | 'apple' | 'balloon';
  wobble: number;
  stuckArrows: Array<{ ox: number; oy: number; angle: number; color: string }>;
}

interface ArrowFlight {
  ownerId: 1 | 2 | 3 | 4;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  trail: Array<{ x: number; y: number }>;
  alive: boolean;
}

interface HitCallout {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface HitRing {
  x: number;
  y: number;
  color: string;
  r: number;
  life: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 42;

export const ArcheryGame: React.FC<ActiveGameProps> = ({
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
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [windDisplay, setWindDisplay] = useState('0.0');
  const [hudScores, setHudScores] = useState<
    Array<{
      id: 1 | 2 | 3 | 4;
      score: number;
      color: string;
      metallicGradient: string;
      metallicRim: string;
      isAi: boolean;
    }>
  >([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padChargeRef = useRef<Record<number, boolean>>({});
  const padAimDeltaRef = useRef<Record<number, number>>({});
  const padStartXRef = useRef<Record<number, { x: number; pointerId: number } | null>>({});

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

    const totalParticipants = playerCount === 1 ? 2 : playerCount;
    const archers: ArcherEntity[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const spacing = ARENA_W / (totalParticipants + 1);
      archers.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        metallicGradient: slot.metallicGradient,
        metallicRim: slot.metallicRim,
        x: spacing * (i + 1),
        y: ARENA_H - 64,
        aimAngle: -Math.PI / 2,
        aimDir: i % 2 === 0 ? 1 : -1,
        charge: 0,
        isCharging: false,
        reloadTimer: 0,
        score: 0,
        bullseyes: 0,
        aiHoldTarget: 0.62 + Math.random() * 0.28,
      });
    }

    const syncHud = () => {
      setHudScores(
        archers.map((a) => ({
          id: a.id,
          score: a.score,
          color: a.color,
          metallicGradient: a.metallicGradient,
          metallicRim: a.metallicRim,
          isAi: a.isAi,
        }))
      );
    };
    syncHud();

    const targets: TargetEntity[] = [
      { id: 1, laneY: 170, x: 260, vx: 145, radius: 44, kind: 'straw', wobble: 0, stuckArrows: [] },
      { id: 2, laneY: 248, x: 740, vx: -185, radius: 37, kind: 'straw', wobble: 0, stuckArrows: [] },
      { id: 3, laneY: 112, x: 520, vx: 215, radius: 24, kind: 'apple', wobble: 0, stuckArrows: [] },
      { id: 4, laneY: 72, x: 180, vx: 255, radius: 26, kind: 'balloon', wobble: 0, stuckArrows: [] },
    ];

    const windMotes = Array.from({ length: 24 }, (_, idx) => ({
      x: (idx * 47) % ARENA_W,
      y: 45 + ((idx * 61) % 360),
      len: 16 + (idx % 4) * 9,
      speedScale: 0.7 + (idx % 3) * 0.3,
    }));

    const arrows: ArrowFlight[] = [];
    const callouts: HitCallout[] = [];
    const hitRings: HitRing[] = [];
    let windAccel = (Math.random() - 0.5) * 160;
    let windTimer = 7.5;
    let countdownTimer = 2.4;
    let lastCountdown = 3;
    let timerLeft = MATCH_DURATION;
    let hudSec = MATCH_DURATION;
    let elapsed = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    setWindDisplay((windAccel / 40).toFixed(1));
    soundEngine.playCountdownTick(false);

    const getControlState = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      let steer = padAimDeltaRef.current[id] ?? 0;
      let hold = Boolean(padChargeRef.current[id]);
      if (id === 1) {
        if (k.has('a')) steer = -1;
        if (k.has('d')) steer = 1;
        if (k.has(' ')) hold = true;
      } else if (id === 2) {
        if (k.has('arrowleft')) steer = -1;
        if (k.has('arrowright')) steer = 1;
        if (k.has('enter')) hold = true;
      } else if (id === 3) {
        if (k.has('j')) steer = -1;
        if (k.has('l')) steer = 1;
        if (k.has('u')) hold = true;
      } else if (id === 4) {
        if (k.has('f')) steer = -1;
        if (k.has('h')) steer = 1;
        if (k.has('r')) hold = true;
      }
      return { steer, hold };
    };

    const fireArrow = (a: ArcherEntity) => {
      const power = 0.38 + a.charge * 0.62;
      const speed = 580 + power * 430;
      arrows.push({
        ownerId: a.id,
        color: a.color,
        x: a.x + Math.cos(a.aimAngle) * 30,
        y: a.y + Math.sin(a.aimAngle) * 30,
        vx: Math.cos(a.aimAngle) * speed,
        vy: Math.sin(a.aimAngle) * speed,
        trail: [],
        alive: true,
      });
      a.charge = 0;
      a.isCharging = false;
      a.reloadTimer = 0.34;
      soundEngine.playBowRelease();
    };

    const drawScenery = (stage: StageFrame) => {
      const vl = stage.visibleLeft;
      const vt = stage.visibleTop;
      const vr = stage.visibleRight;
      const vb = stage.visibleBottom;
      const vw = stage.visibleW;

      // Morning Sunlit Sky
      const sky = ctx.createLinearGradient(0, vt, 0, 295);
      sky.addColorStop(0, '#0F3460');
      sky.addColorStop(0.55, '#2980B9');
      sky.addColorStop(0.88, '#7DD3FC');
      sky.addColorStop(1, '#FEF08A');
      ctx.fillStyle = sky;
      ctx.fillRect(vl, vt, vw, 300 - vt);

      // Warm Glowing Sun
      const sunGrad = ctx.createRadialGradient(860, 68, 8, 860, 68, 82);
      sunGrad.addColorStop(0, '#FFFBEB');
      sunGrad.addColorStop(0.35, '#FDE047');
      sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(860, 68, 82, 0, Math.PI * 2);
      ctx.fill();

      // Drifting Clouds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      const drawCloud = (cx: number, cy: number, s: number) => {
        ctx.beginPath();
        ctx.arc(cx, cy, 20 * s, 0, Math.PI * 2);
        ctx.arc(cx + 22 * s, cy - 8 * s, 24 * s, 0, Math.PI * 2);
        ctx.arc(cx + 46 * s, cy, 18 * s, 0, Math.PI * 2);
        ctx.fill();
      };
      drawCloud(vl + (((130 + elapsed * 12) % (vw + 140)) - 70), 64, 1);
      drawCloud(vl + (((580 + elapsed * 8) % (vw + 140)) - 70), 96, 0.85);

      // Distant Pine Hills
      ctx.fillStyle = '#0F5132';
      ctx.beginPath();
      ctx.moveTo(vl, 260);
      ctx.quadraticCurveTo(250, 198, 520, 252);
      ctx.quadraticCurveTo(790, 196, vr, 250);
      ctx.lineTo(vr, 300);
      ctx.lineTo(vl, 300);
      ctx.closePath();
      ctx.fill();

      // Sunlit Striped Range Turf
      const turfGrad = ctx.createLinearGradient(0, 265, 0, vb);
      turfGrad.addColorStop(0, '#16A34A');
      turfGrad.addColorStop(0.45, '#15803D');
      turfGrad.addColorStop(1, '#0F4D26');
      ctx.fillStyle = turfGrad;
      ctx.fillRect(vl, 265, vw, vb - 265);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
      const stripeW = ARENA_W / 8;
      const startStripe = Math.floor(vl / (stripeW * 2)) * (stripeW * 2);
      for (let sx = startStripe; sx < vr; sx += stripeW * 2) {
        ctx.fillRect(sx, 265, stripeW, vb - 265);
      }

      // Wooden Target Rail Tracks
      [170, 248, 112].forEach((ly) => {
        ctx.fillStyle = 'rgba(69, 26, 3, 0.44)';
        ctx.fillRect(vl + 24, ly + 36, vw - 48, 6);
      });

      // Animated Wind Gust Streaks across the range
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1.6;
      const wDir = windAccel >= 0 ? 1 : -1;
      for (const m of windMotes) {
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x + wDir * m.len * Math.min(1.5, Math.abs(windAccel) / 55 + 0.35), m.y);
        ctx.stroke();
      }
      ctx.restore();

      // Live Wind Pennant Flag (Top-Left)
      ctx.save();
      ctx.translate(78, 36);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 42);
      ctx.stroke();

      const wLen = Math.min(48, 16 + Math.abs(windAccel) * 0.35);
      const flutter = Math.sin(elapsed * 10) * 4.5;
      ctx.fillStyle = '#F97316';
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.quadraticCurveTo(wDir * wLen * 0.5, -4 + flutter, wDir * wLen, 2 + flutter);
      ctx.lineTo(0, 12);
      ctx.closePath();
      ctx.fill();

      ctx.font = '800 11px "Outfit", sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.fillText(`WIND ${windAccel >= 0 ? '→' : '←'} ${(Math.abs(windAccel) / 40).toFixed(1)}`, 10, 32);
      ctx.restore();
    };

    const drawTarget = (t: TargetEntity) => {
      const bobY = t.kind === 'balloon' ? Math.sin(elapsed * 3.8 + t.x * 0.02) * 8 : 0;
      const recoilAngle = Math.sin(elapsed * 32) * t.wobble * 0.22;

      ctx.save();
      ctx.translate(t.x, t.laneY + bobY);
      ctx.rotate(recoilAngle);
      ctx.scale(1.18, 1.18);

      if (t.kind === 'balloon') {
        // Flying Gold Medal Hot-Air Bonus Target (+10)
        const bGrad = ctx.createRadialGradient(-7, -8, 3, 0, 0, t.radius);
        bGrad.addColorStop(0, '#FEF08A');
        bGrad.addColorStop(0.5, '#F43F5E');
        bGrad.addColorStop(1, '#9F1239');
        ctx.fillStyle = bGrad;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();

        // Hanging gold medal ribbon
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-6, t.radius);
        ctx.lineTo(0, t.radius + 13);
        ctx.lineTo(6, t.radius);
        ctx.stroke();

        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(0, t.radius + 17, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 12px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+10', 0, 1);
      } else if (t.kind === 'apple') {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.ellipse(0, 32, 20, 7, 0, 0, Math.PI * 2);
        ctx.fill();

        const appleGrad = ctx.createRadialGradient(-7, -7, 3, 0, 0, t.radius);
        appleGrad.addColorStop(0, '#FEF9C3');
        appleGrad.addColorStop(0.45, '#FACC15');
        appleGrad.addColorStop(1, '#B45309');
        ctx.fillStyle = appleGrad;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();

        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -t.radius + 2);
        ctx.lineTo(3, -t.radius - 10);
        ctx.stroke();
        ctx.fillStyle = '#22C55E';
        ctx.beginPath();
        ctx.ellipse(10, -t.radius - 4, 8, 4, -0.4, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#422006';
        ctx.font = '900 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+8', 0, 2);
      } else {
        // Wooden A-Frame Tripod Legs
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-14, 14);
        ctx.lineTo(-26, t.radius + 14);
        ctx.moveTo(14, 14);
        ctx.lineTo(26, t.radius + 14);
        ctx.stroke();

        ctx.fillStyle = '#B45309';
        ctx.beginPath();
        ctx.arc(3, 5, t.radius + 3, 0, Math.PI * 2);
        ctx.fill();

        const rings: Array<{ ratio: number; fill: string }> = [
          { ratio: 1.0, fill: '#F8FAFC' },
          { ratio: 0.8, fill: '#1E293B' },
          { ratio: 0.6, fill: '#0EA5E9' },
          { ratio: 0.4, fill: '#EF4444' },
          { ratio: 0.2, fill: '#FACC15' },
        ];
        for (const rg of rings) {
          ctx.fillStyle = rg.fill;
          ctx.beginPath();
          ctx.arc(0, 0, t.radius * rg.ratio, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (const sa of t.stuckArrows) {
        ctx.save();
        ctx.translate(sa.ox, sa.oy);
        ctx.rotate(sa.angle);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 18);
        ctx.stroke();
        ctx.fillStyle = sa.color;
        ctx.beginPath();
        ctx.moveTo(0, 18);
        ctx.lineTo(-4, 24);
        ctx.lineTo(4, 24);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    };

    const drawArcherBow = (a: ArcherEntity) => {
      const pull = a.isCharging ? 6 + a.charge * 20 : 2;
      const limbFlex = a.isCharging ? a.charge * 6 : 0;

      // Live Wind-Bent Parabolic Trajectory Preview
      if (countdownTimer <= 0 && !a.isAi) {
        const previewPower = 0.38 + a.charge * 0.62;
        const previewSpeed = 580 + previewPower * 430;
        const pVx = Math.cos(a.aimAngle) * previewSpeed;
        const pVy = Math.sin(a.aimAngle) * previewSpeed;
        const sx = a.x + Math.cos(a.aimAngle) * 30;
        const sy = a.y + Math.sin(a.aimAngle) * 30;
        const maxT = a.isCharging ? 0.42 : 0.26;

        ctx.save();
        for (let step = 1; step <= 8; step++) {
          const t = (step / 8) * maxT;
          const px = sx + pVx * t + 0.5 * windAccel * t * t;
          const py = sy + pVy * t;
          ctx.globalAlpha = (1 - step / 9.5) * (a.isCharging ? 0.9 : 0.55);
          ctx.fillStyle = a.isCharging ? '#FDE047' : '#FFFFFF';
          ctx.beginPath();
          ctx.arc(px, py, a.isCharging ? 3.2 : 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.scale(1.24, 1.24);

      // Firing Mat Pedestal with Metallic Rim
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 27, 42, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 22, 38, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Dynamic Upper-Body Archer Silhouette rotated gently toward aimAngle
      ctx.save();
      ctx.rotate(a.aimAngle + Math.PI / 2);

      // Shoulders / Ranger Cloak leaning into stance
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 14, 18, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bow-holding Front Arm & Drawing Rear Arm
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-12, 10);
      ctx.lineTo(-4, -12);
      ctx.moveTo(12, 12);
      ctx.lineTo(2, 10 + pull);
      ctx.stroke();

      // Archer Head / Hood leaning with bowstring
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(-2, 12, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Taut Flexing Bowstring
      const tipX = 28 - limbFlex;
      const tipY = 6 + limbFlex * 0.7;
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-tipX, tipY);
      ctx.lineTo(0, 10 + pull);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Flexing Laminated Recurve Limbs
      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-tipX, tipY);
      ctx.quadraticCurveTo(-16, -18, 0, -14);
      ctx.quadraticCurveTo(16, -18, tipX, tipY);
      ctx.stroke();

      // Metallic Riser Grip
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-8, -13);
      ctx.lineTo(8, -13);
      ctx.stroke();

      // Nocked Feathered Arrow
      if (a.reloadTimer <= 0) {
        ctx.strokeStyle = '#FDE68A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 10 + pull);
        ctx.lineTo(0, -32 + pull * 0.35);
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.moveTo(0, -39 + pull * 0.35);
        ctx.lineTo(-4.5, -29 + pull * 0.35);
        ctx.lineTo(4.5, -29 + pull * 0.35);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = a.color;
        ctx.beginPath();
        ctx.moveTo(0, 10 + pull);
        ctx.lineTo(-5, 16 + pull);
        ctx.lineTo(5, 16 + pull);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();

      if (a.charge > 0.04) {
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 44, -Math.PI, -Math.PI + Math.PI * a.charge);
        ctx.stroke();
      }

      ctx.font = '800 12px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`${a.isAi ? 'AI' : `P${a.id}`} · ${a.score}`, 0, 43);

      ctx.restore();
    };

    const drawArrow = (ar: ArrowFlight) => {
      for (let i = 1; i < ar.trail.length; i++) {
        const p0 = ar.trail[i - 1];
        const p1 = ar.trail[i];
        ctx.save();
        ctx.strokeStyle = ar.color;
        ctx.globalAlpha = (i / ar.trail.length) * 0.45;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        ctx.restore();
      }

      const ang = Math.atan2(ar.vy, ar.vx);
      ctx.save();
      ctx.translate(ar.x, ar.y);
      ctx.rotate(ang);

      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-26, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.moveTo(17, 0);
      ctx.lineTo(6, -4.5);
      ctx.lineTo(6, 4.5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = ar.color;
      ctx.beginPath();
      ctx.moveTo(-26, 0);
      ctx.lineTo(-34, -5);
      ctx.lineTo(-22, 0);
      ctx.lineTo(-34, 5);
      ctx.closePath();
      ctx.fill();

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
        if (ceil !== lastCountdown && ceil > 0) {
          lastCountdown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('LOOSE!');
          soundEngine.playCountdownTick(true);
          window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        elapsed += dt;
        timerLeft = Math.max(0, timerLeft - dt);
        const sec = Math.ceil(timerLeft);
        if (sec !== hudSec) {
          hudSec = sec;
          setTimeLeft(sec);
        }

        windTimer -= dt;
        if (windTimer <= 0) {
          windTimer = 6.5 + Math.random() * 4;
          windAccel = (Math.random() - 0.5) * 180;
          setWindDisplay((windAccel / 40).toFixed(1));
        }

        // Move wind motes visually
        for (const m of windMotes) {
          m.x += windAccel * 0.9 * m.speedScale * dt;
          if (m.x > ARENA_W + 40) m.x = -40;
          if (m.x < -40) m.x = ARENA_W + 40;
        }

        // Move targets & decay hit recoil wobble
        for (const t of targets) {
          t.wobble = Math.max(0, t.wobble - dt * 2.8);
          t.x += t.vx * dt;
          if (t.x < 90 + t.radius) {
            t.x = 90 + t.radius;
            t.vx = Math.abs(t.vx);
          } else if (t.x > ARENA_W - 90 - t.radius) {
            t.x = ARENA_W - 90 - t.radius;
            t.vx = -Math.abs(t.vx);
          }
        }

        for (const a of archers) {
          a.reloadTimer = Math.max(0, a.reloadTimer - dt);

          if (a.isAi) {
            const aimTarget = targets[Math.floor(elapsed / 3.8) % targets.length];
            const desiredAngle = Math.atan2(aimTarget.laneY - a.y, aimTarget.x - a.x);
            let diff = desiredAngle - a.aimAngle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            a.aimAngle += Math.sign(diff) * Math.min(Math.abs(diff), dt * 2.25);
            a.aimAngle = Math.max(-Math.PI * 0.86, Math.min(-Math.PI * 0.14, a.aimAngle));

            if (a.reloadTimer <= 0) {
              a.isCharging = true;
              a.charge = Math.min(1, a.charge + dt * 1.35);
              if (a.charge >= a.aiHoldTarget && Math.abs(diff) < 0.14) {
                fireArrow(a);
                a.aiHoldTarget = 0.55 + Math.random() * 0.35;
              }
            }
          } else {
            const { steer, hold } = getControlState(a.id);
            if (steer !== 0) {
              a.aimAngle += steer * dt * 1.5;
            } else {
              a.aimAngle += a.aimDir * dt * 0.82;
              if (a.aimAngle > -Math.PI * 0.2) {
                a.aimAngle = -Math.PI * 0.2;
                a.aimDir = -1;
              } else if (a.aimAngle < -Math.PI * 0.8) {
                a.aimAngle = -Math.PI * 0.8;
                a.aimDir = 1;
              }
            }
            a.aimAngle = Math.max(-Math.PI * 0.86, Math.min(-Math.PI * 0.14, a.aimAngle));

            if (hold && a.reloadTimer <= 0) {
              a.isCharging = true;
              a.charge = Math.min(1, a.charge + dt * 1.48);
            } else if (a.isCharging) {
              fireArrow(a);
            }
          }
        }

        // Update Arrows & Check Hits
        for (let ai = arrows.length - 1; ai >= 0; ai--) {
          const ar = arrows[ai];
          ar.vx += windAccel * dt;
          ar.x += ar.vx * dt;
          ar.y += ar.vy * dt;
          ar.trail.push({ x: ar.x, y: ar.y });
          if (ar.trail.length > 9) ar.trail.shift();

          let hit = false;
          for (const t of targets) {
            const bobY = t.kind === 'balloon' ? Math.sin(elapsed * 3.8 + t.x * 0.02) * 8 : 0;
            const dist = Math.hypot(ar.x - t.x, ar.y - (t.laneY + bobY));
            if (dist <= t.radius + 5) {
              hit = true;
              t.wobble = 1;
              const owner = archers.find((a) => a.id === ar.ownerId)!;
              let pts = 1;
              let label = '+1';
              if (t.kind === 'balloon') {
                pts = 10;
                label = 'SKY BONUS +10!';
                owner.bullseyes += 1;
                soundEngine.playBullseye(6);
                // Balloon teleports to opposite end smoothly
                t.x = t.vx > 0 ? 120 : ARENA_W - 120;
              } else if (t.kind === 'apple') {
                pts = 8;
                label = 'APPLE +8!';
                soundEngine.playBullseye(6);
              } else {
                const ratio = dist / t.radius;
                if (ratio <= 0.24) {
                  pts = 6;
                  label = 'BULLSEYE +6!';
                  owner.bullseyes += 1;
                  soundEngine.playBullseye(5);
                } else if (ratio <= 0.45) {
                  pts = 4;
                  label = '+4';
                  soundEngine.playBullseye(4);
                } else if (ratio <= 0.68) {
                  pts = 3;
                  label = '+3';
                  soundEngine.playBullseye(3);
                } else if (ratio <= 0.86) {
                  pts = 2;
                  label = '+2';
                  soundEngine.playBullseye(2);
                } else {
                  pts = 1;
                  label = '+1';
                  soundEngine.playBullseye(1);
                }
              }

              owner.score += pts;
              syncHud();
              hitRings.push({ x: ar.x, y: ar.y, color: owner.color, r: 8, life: 0.45 });
              callouts.push({
                x: ar.x,
                y: ar.y - 14,
                text: label,
                color: owner.color,
                life: 0.95,
              });
              if (t.kind !== 'balloon') {
                t.stuckArrows.push({
                  ox: ar.x - t.x,
                  oy: ar.y - t.laneY,
                  angle: Math.atan2(ar.vy, ar.vx) - Math.PI / 2,
                  color: owner.color,
                });
                if (t.stuckArrows.length > 7) t.stuckArrows.shift();
              }
              break;
            }
          }

          if (hit || ar.x < -40 || ar.x > ARENA_W + 40 || ar.y < -40) {
            arrows.splice(ai, 1);
          }
        }

        if (timerLeft <= 0 && !finished) {
          finished = true;
          const topScore = Math.max(...archers.map((a) => a.score));
          const winners = archers.filter((a) => a.score === topScore);
          const matchResult: MatchResult = {
            headline: winners.length === 1 ? `${winners[0].name} Wins!` : 'Sharp-Shooter Draw!',
            subline: 'Sunlit Archery Range tournament complete.',
            winningHumanIds: winners.filter((w) => !w.isAi).map((w) => w.id),
            entries: archers.map((a) => ({
              slotId: a.id,
              name: a.name,
              isAi: a.isAi,
              colorHex: a.color,
              scoreLabel: `${a.score} PTS (${a.bullseyes} ★)`,
              numericScore: a.score,
              isWinner: a.score === topScore,
            })),
          };
          soundEngine.playVictory();
          setResult(matchResult);
          onMatchComplete(matchResult);
        }
      }

      for (let i = hitRings.length - 1; i >= 0; i--) {
        hitRings[i].r += 110 * dt;
        hitRings[i].life -= dt;
        if (hitRings[i].life <= 0) hitRings.splice(i, 1);
      }

      for (let i = callouts.length - 1; i >= 0; i--) {
        callouts[i].y -= 28 * dt;
        callouts[i].life -= dt;
        if (callouts[i].life <= 0) callouts.splice(i, 1);
      }

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#0F3460',
        mid: '#15803D',
        bottom: '#0F4D26',
      });
      drawScenery(stage);
      for (const t of targets) drawTarget(t);
      for (const ar of arrows) drawArrow(ar);
      for (const a of archers) drawArcherBow(a);

      for (const hr of hitRings) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, hr.life * 2);
        ctx.strokeStyle = hr.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(hr.x, hr.y, hr.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 20px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [matchSeed, onMatchComplete, playerCount]);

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

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padChargeRef.current[slotId] = true;
    padStartXRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padAimDeltaRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const start = padStartXRef.current[slotId];
    if (!start || start.pointerId !== e.pointerId) return;
    const dx = e.clientX - start.x;
    padAimDeltaRef.current[slotId] = Math.abs(dx) > 10 ? Math.max(-1, Math.min(1, dx / 28)) : 0;
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padChargeRef.current[slotId] = false;
    padAimDeltaRef.current[slotId] = 0;
    padStartXRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudScores.find((h) => h.id === slotId);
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
        aria-label={`${slot.label} draw and release arrow`}
        style={{
          ...(pressed
            ? {
                borderColor: '#FDE047',
                boxShadow: '0 0 34px #FACC15, inset 0 2px 6px rgba(255,255,255,0.65)',
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Crosshair className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-90 inline-flex items-center gap-1">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {pressed ? 'Release!' : 'Hold'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Archery"
        subtitle="Hold corner button or key to draw bow, release to loose · Watch Wind!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="rounded-full border border-sky-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs sm:text-sm font-extrabold tabular-nums text-sky-200 shadow-xs">
              {timeLeft}s · Wind {windDisplay}
            </span>
            {hudScores.map((h) => (
              <span
                key={h.id}
                className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                style={{ borderColor: h.color }}
              >
                <span
                  className={`player-badge-round p${h.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: h.id === 4 ? '#422006' : h.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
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
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.85)]">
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
          gameTitle="Archery"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Archery"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
