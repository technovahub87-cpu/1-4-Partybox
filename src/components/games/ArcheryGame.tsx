import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crosshair, Hand } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage, StageFrame } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface ArcherEntity {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  team: 'A' | 'B';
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
  wheelAngle: number;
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

interface HitSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
}

const MATCH_DURATION = 42;

export const ArcheryGame: React.FC<ActiveGameProps> = ({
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
  const ARENA_W = isPortrait ? 640 : 1020;
  const ARENA_H = isPortrait ? 860 : 580;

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
      team: 'A' | 'B';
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
    padChargeRef.current = {};
    padAimDeltaRef.current = {};
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const totalParticipants = playerCount === 1 ? 2 : playerCount;
    const isTeamMode = selectedMode === '2v2' && totalParticipants === 4;
    const archers: ArcherEntity[] = [];
    const archerY = ARENA_H - (isPortrait ? 132 : 76);

    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const team: 'A' | 'B' = slot.id === 1 || slot.id === 3 ? 'A' : 'B';
      const minX = 118;
      const maxX = ARENA_W - 118;
      const spacing = (maxX - minX) / (totalParticipants - 1);
      archers.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        team,
        color: slot.hex,
        glow: slot.glowRgba,
        metallicGradient: slot.metallicGradient,
        metallicRim: slot.metallicRim,
        x: minX + spacing * i,
        y: archerY,
        aimAngle: -Math.PI / 2,
        aimDir: i % 2 === 0 ? 1 : -1,
        charge: 0,
        isCharging: false,
        reloadTimer: 0,
        score: 0,
        bullseyes: 0,
        aiHoldTarget: 0.6 + Math.random() * 0.28,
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
          team: a.team,
        }))
      );
    };
    syncHud();

    const horizonY = isPortrait ? 315 : 275;
    const laneTopY = isPortrait ? 102 : 78;
    const laneAppleY = isPortrait ? 190 : 128;
    const laneMidY = isPortrait ? 295 : 196;
    const laneFrontY = isPortrait ? 410 : 284;

    const targets: TargetEntity[] = [
      { id: 1, laneY: laneMidY, x: ARENA_W * 0.28, vx: 155, radius: 50, kind: 'straw', wobble: 0, wheelAngle: 0, stuckArrows: [] },
      { id: 2, laneY: laneFrontY, x: ARENA_W * 0.72, vx: -190, radius: 42, kind: 'straw', wobble: 0, wheelAngle: 0, stuckArrows: [] },
      { id: 3, laneY: laneAppleY, x: ARENA_W * 0.5, vx: 215, radius: 27, kind: 'apple', wobble: 0, wheelAngle: 0, stuckArrows: [] },
      { id: 4, laneY: laneTopY, x: ARENA_W * 0.2, vx: 255, radius: 29, kind: 'balloon', wobble: 0, wheelAngle: 0, stuckArrows: [] },
    ];

    const windMotes = Array.from({ length: 26 }, (_, idx) => ({
      x: (idx * 53) % ARENA_W,
      y: 45 + ((idx * 61) % (ARENA_H - 220)),
      len: 16 + (idx % 4) * 10,
      speedScale: 0.7 + (idx % 3) * 0.3,
    }));

    const arrows: ArrowFlight[] = [];
    const callouts: HitCallout[] = [];
    const hitRings: HitRing[] = [];
    const sparks: HitSpark[] = [];
    let windAccel = (Math.random() - 0.5) * 155;
    let windTimer = 7.5;
    let countdownTimer = 2.4;
    let lastCountdown = 3;
    let timerLeft = MATCH_DURATION;
    let hudSec = MATCH_DURATION;
    let elapsed = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    setWindDisplay((windAccel / 40).toFixed(1));
    soundEngine.playCountdownTick(false);

    const spawnHitSparks = (x: number, y: number, color: string, count = 12) => {
      for (let i = 0; i < count; i++) {
        if (sparks.length >= 80) sparks.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 75 + Math.random() * 190;
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color,
          size: 3 + Math.random() * 3.5,
          life: 0.34 + Math.random() * 0.2,
        });
      }
    };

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
      const power = 0.42 + a.charge * 0.58;
      const speed = (isPortrait ? 690 : 600) + power * 450;
      if (arrows.length >= 24) arrows.shift();
      arrows.push({
        ownerId: a.id,
        color: a.color,
        x: a.x + Math.cos(a.aimAngle) * 34,
        y: a.y + Math.sin(a.aimAngle) * 34,
        vx: Math.cos(a.aimAngle) * speed,
        vy: Math.sin(a.aimAngle) * speed,
        trail: [],
        alive: true,
      });
      a.charge = 0;
      a.isCharging = false;
      a.reloadTimer = 0.32;
      soundEngine.playBowRelease();
    };

    const drawScenery = (stage: StageFrame) => {
      const vl = stage.visibleLeft;
      const vt = stage.visibleTop;
      const vr = stage.visibleRight;
      const vb = stage.visibleBottom;
      const vw = stage.visibleW;

      // Morning Sunlit Sky
      const sky = ctx.createLinearGradient(0, vt, 0, horizonY + 30);
      sky.addColorStop(0, '#0C2D56');
      sky.addColorStop(0.54, '#2575B8');
      sky.addColorStop(0.88, '#7DD3FC');
      sky.addColorStop(1, '#FEF08A');
      ctx.fillStyle = sky;
      ctx.beginPath();
      ctx.moveTo(vl, vt);
      ctx.lineTo(vl + vw, vt);
      ctx.lineTo(vl + vw, horizonY + 35);
      ctx.lineTo(vl, horizonY + 35);
      ctx.closePath();
      ctx.fill();

      // Warm Glowing Sun
      const sunX = ARENA_W * 0.82;
      const sunGrad = ctx.createRadialGradient(sunX, 74, 8, sunX, 74, 88);
      sunGrad.addColorStop(0, '#FFFBEB');
      sunGrad.addColorStop(0.35, '#FDE047');
      sunGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(sunX, 74, 88, 0, Math.PI * 2);
      ctx.fill();

      // Soft Drifting Clouds
      ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
      const drawCloud = (cx: number, cy: number, s: number) => {
        ctx.beginPath();
        ctx.arc(cx, cy, 20 * s, 0, Math.PI * 2);
        ctx.arc(cx + 22 * s, cy - 8 * s, 24 * s, 0, Math.PI * 2);
        ctx.arc(cx + 46 * s, cy, 18 * s, 0, Math.PI * 2);
        ctx.fill();
      };
      drawCloud(vl + (((130 + elapsed * 12) % (vw + 140)) - 70), 66, 1);
      drawCloud(vl + (((580 + elapsed * 8) % (vw + 140)) - 70), 102, 0.85);

      // Distant Pine Hills
      ctx.fillStyle = '#0F5132';
      ctx.beginPath();
      ctx.moveTo(vl, horizonY - 12);
      ctx.quadraticCurveTo(ARENA_W * 0.25, horizonY - 76, ARENA_W * 0.5, horizonY - 16);
      ctx.quadraticCurveTo(ARENA_W * 0.76, horizonY - 78, vr, horizonY - 18);
      ctx.lineTo(vr, horizonY + 35);
      ctx.lineTo(vl, horizonY + 35);
      ctx.closePath();
      ctx.fill();

      // Sunlit Striped Range Meadow
      const turfGrad = ctx.createLinearGradient(0, horizonY - 4, 0, vb);
      turfGrad.addColorStop(0, '#16A34A');
      turfGrad.addColorStop(0.45, '#15803D');
      turfGrad.addColorStop(1, '#0F4D26');
      ctx.fillStyle = turfGrad;
      ctx.beginPath();
      ctx.moveTo(vl, horizonY - 4);
      ctx.lineTo(vl + vw, horizonY - 4);
      ctx.lineTo(vl + vw, vb);
      ctx.lineTo(vl, vb);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
      const stripeW = ARENA_W / 8;
      const startStripe = Math.floor(vl / (stripeW * 2)) * (stripeW * 2);
      for (let sx = startStripe; sx < vr; sx += stripeW * 2) {
        ctx.beginPath();
        ctx.moveTo(sx, horizonY - 4);
        ctx.lineTo(sx + stripeW, horizonY - 4);
        ctx.lineTo(sx + stripeW, vb);
        ctx.lineTo(sx, vb);
        ctx.closePath();
        ctx.fill();
      }

      // Sculpted Grooved Turf & Timber Target Track Beds (curved embankments, no flat bar sticks)
      [laneFrontY, laneMidY, laneAppleY].forEach((ly) => {
        const bedY = ly + 46;
        const moundGrad = ctx.createLinearGradient(0, bedY - 8, 0, bedY + 14);
        moundGrad.addColorStop(0, '#14532D');
        moundGrad.addColorStop(0.45, '#78350F');
        moundGrad.addColorStop(1, '#291205');
        ctx.fillStyle = moundGrad;
        ctx.beginPath();
        ctx.moveTo(vl, bedY + 10);
        ctx.quadraticCurveTo(ARENA_W * 0.5, bedY - 2, vr, bedY + 10);
        ctx.lineTo(vr, bedY + 18);
        ctx.quadraticCurveTo(ARENA_W * 0.5, bedY + 8, vl, bedY + 18);
        ctx.closePath();
        ctx.fill();
      });

      // Animated Wind Gust Streaks
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1.8;
      const wDir = windAccel >= 0 ? 1 : -1;
      for (const m of windMotes) {
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x + wDir * m.len * Math.min(1.6, Math.abs(windAccel) / 52 + 0.35), m.y);
        ctx.stroke();
      }
      ctx.restore();

      // Live Wind Pennant Flag
      ctx.save();
      ctx.translate(78, 36);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, 44);
      ctx.stroke();

      const wLen = Math.min(52, 18 + Math.abs(windAccel) * 0.35);
      const flutter = Math.sin(elapsed * 10) * 5;
      ctx.fillStyle = '#F97316';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.quadraticCurveTo(wDir * wLen * 0.5, -4 + flutter, wDir * wLen, 2 + flutter);
      ctx.lineTo(0, 13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.font = '800 11px "Outfit", sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'left';
      ctx.fillText(`WIND ${windAccel >= 0 ? '→' : '←'} ${(Math.abs(windAccel) / 40).toFixed(1)}`, 10, 34);
      ctx.restore();
    };

    const drawTarget = (t: TargetEntity) => {
      const bobY = t.kind === 'balloon' ? Math.sin(elapsed * 3.8 + t.x * 0.02) * 8 : 0;
      const recoilAngle = Math.sin(elapsed * 32) * t.wobble * 0.22;

      ctx.save();
      ctx.translate(t.x, t.laneY + bobY);
      ctx.rotate(recoilAngle);
      ctx.scale(1.24, 1.24);

      if (t.kind === 'balloon') {
        // Flying Gold Medal Hot-Air Bonus Target (+10)
        const bGrad = ctx.createRadialGradient(-7, -8, 3, 0, 0, t.radius);
        bGrad.addColorStop(0, '#FEF08A');
        bGrad.addColorStop(0.5, '#F43F5E');
        bGrad.addColorStop(1, '#881337');
        ctx.fillStyle = bGrad;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = '#090514';
        ctx.stroke();

        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-6, t.radius);
        ctx.lineTo(0, t.radius + 13);
        ctx.lineTo(6, t.radius);
        ctx.stroke();

        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, t.radius + 17, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+10', 0, 1);
      } else if (t.kind === 'apple') {
        // Rolling Pedestal + Golden Apple (+8)
        ctx.fillStyle = 'rgba(0,0,0,0.34)';
        ctx.beginPath();
        ctx.ellipse(0, 34, 24, 8, 0, 0, Math.PI * 2);
        ctx.fill();

        // Curved Velvet Pedestal Cushion
        const pedGrad = ctx.createLinearGradient(-16, 20, 16, 34);
        pedGrad.addColorStop(0, '#B45309');
        pedGrad.addColorStop(1, '#451A03');
        ctx.fillStyle = pedGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 26, 17, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const appleGrad = ctx.createRadialGradient(-7, -7, 3, 0, 0, t.radius);
        appleGrad.addColorStop(0, '#FEF9C3');
        appleGrad.addColorStop(0.45, '#FACC15');
        appleGrad.addColorStop(1, '#B45309');
        ctx.fillStyle = appleGrad;
        ctx.beginPath();
        ctx.arc(0, 0, t.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = '#090514';
        ctx.stroke();

        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -t.radius + 2);
        ctx.lineTo(3, -t.radius - 10);
        ctx.stroke();
        ctx.fillStyle = '#22C55E';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(10, -t.radius - 4, 8, 4, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#422006';
        ctx.font = '900 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+8', 0, 2);
      } else {
        // Wooden A-Frame Tripod + Rolling Timber Cart Wheels
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 5.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-14, 14);
        ctx.lineTo(-24, t.radius + 6);
        ctx.moveTo(14, 14);
        ctx.lineTo(24, t.radius + 6);
        ctx.stroke();

        // Rolling wooden wheels
        [-22, 22].forEach((wx) => {
          const wy = t.radius + 7;
          ctx.save();
          ctx.translate(wx, wy);
          ctx.rotate(t.wheelAngle);
          ctx.fillStyle = '#92400E';
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.strokeStyle = '#FDE68A';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(-6, 0);
          ctx.lineTo(6, 0);
          ctx.moveTo(0, -6);
          ctx.lineTo(0, 6);
          ctx.stroke();
          ctx.restore();
        });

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
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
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

      // Live Wind-Bent Trajectory Preview
      if (countdownTimer <= 0 && !a.isAi) {
        const previewPower = 0.42 + a.charge * 0.58;
        const previewSpeed = (isPortrait ? 690 : 600) + previewPower * 450;
        const pVx = Math.cos(a.aimAngle) * previewSpeed;
        const pVy = Math.sin(a.aimAngle) * previewSpeed;
        const sx = a.x + Math.cos(a.aimAngle) * 34;
        const sy = a.y + Math.sin(a.aimAngle) * 34;
        const maxT = a.isCharging ? 0.48 : 0.28;

        ctx.save();
        for (let step = 1; step <= 9; step++) {
          const t = (step / 9) * maxT;
          const px = sx + pVx * t + 0.5 * windAccel * t * t;
          const py = sy + pVy * t;
          ctx.globalAlpha = (1 - step / 10.5) * (a.isCharging ? 0.92 : 0.6);
          ctx.fillStyle = a.isCharging ? '#FDE047' : '#FFFFFF';
          ctx.beginPath();
          ctx.arc(px, py, a.isCharging ? 3.8 : 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.scale(1.74, 1.74);

      if (isTeamMode) {
        ctx.strokeStyle = a.team === 'A' ? 'rgba(56,189,248,0.88)' : 'rgba(251,113,133,0.88)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.ellipse(0, 22, 43, 14, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Firing Mat Pedestal
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.ellipse(0, 27, 42, 13, 0, 0, Math.PI * 2);
      ctx.fill();

      const matGrad = ctx.createRadialGradient(-8, 18, 4, 0, 22, 40);
      matGrad.addColorStop(0, '#334155');
      matGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = matGrad;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 22, 38, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Dynamic Upper-Body Hooded Ranger rotated gently toward aimAngle
      ctx.save();
      ctx.rotate(a.aimAngle + Math.PI / 2);

      // Back Leather Quiver with Feathered Arrows
      ctx.save();
      ctx.translate(10, 17);
      ctx.rotate(0.45);
      ctx.fillStyle = '#78350F';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-4.5, -8.5);
      ctx.quadraticCurveTo(0, -10.5, 4.5, -8.5);
      ctx.lineTo(3.2, 8.5);
      ctx.quadraticCurveTo(0, 10, -3.2, 8.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      [-2, 2].forEach((fx) => {
        ctx.fillStyle = a.color;
        ctx.beginPath();
        ctx.arc(fx, -10.5, 2.2, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();

      // Shaded Ranger Cloak & Shoulders
      const cloakGrad = ctx.createLinearGradient(-18, 6, 18, 22);
      cloakGrad.addColorStop(0, '#334155');
      cloakGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = cloakGrad;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 14, 19, 10.5, 0, 0, Math.PI * 2);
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

      // Sculpted Pointed Ranger Hood with Feather Plume
      const hoodGrad = ctx.createRadialGradient(-4, 9, 2, -2, 12, 13);
      hoodGrad.addColorStop(0, a.color);
      hoodGrad.addColorStop(0.55, '#1E293B');
      hoodGrad.addColorStop(1, '#090514');
      ctx.fillStyle = hoodGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-12, 13);
      ctx.quadraticCurveTo(-11, 2, -2, 1);
      ctx.quadraticCurveTo(7, 2, 8, 13);
      ctx.quadraticCurveTo(4, 21, -2, 25);
      ctx.quadraticCurveTo(-9, 20, -12, 13);
      ctx.closePath();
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

      // Brass Limb Tips
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(-tipX, tipY, 3, 0, Math.PI * 2);
      ctx.arc(tipX, tipY, 3, 0, Math.PI * 2);
      ctx.fill();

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
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.arc(0, 0, 44, -Math.PI, -Math.PI + Math.PI * a.charge);
        ctx.stroke();
      }

      ctx.font = '900 12px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.5;
      const tag = a.isAi ? `AI · ${a.score}` : isTeamMode ? `P${a.id}·${a.team} · ${a.score}` : `P${a.id} · ${a.score}`;
      ctx.strokeText(tag, 0, 43);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, 0, 43);

      ctx.restore();
    };

    const drawArrow = (ar: ArrowFlight) => {
      for (let i = 1; i < ar.trail.length; i++) {
        const p0 = ar.trail[i - 1];
        const p1 = ar.trail[i];
        ctx.save();
        ctx.strokeStyle = ar.color;
        ctx.globalAlpha = (i / ar.trail.length) * 0.48;
        ctx.lineWidth = 3.2;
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
      ctx.lineWidth = 3.2;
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
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 550);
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
          windAccel = (Math.random() - 0.5) * 175;
          setWindDisplay((windAccel / 40).toFixed(1));
        }

        for (const m of windMotes) {
          m.x += windAccel * 0.9 * m.speedScale * dt;
          if (m.x > ARENA_W + 40) m.x = -40;
          if (m.x < -40) m.x = ARENA_W + 40;
        }

        for (const t of targets) {
          t.wobble = Math.max(0, t.wobble - dt * 2.8);
          t.x += t.vx * dt;
          t.wheelAngle += (t.vx * dt) / 10;
          if (t.x < 78 + t.radius) {
            t.x = 78 + t.radius;
            t.vx = Math.abs(t.vx);
          } else if (t.x > ARENA_W - 78 - t.radius) {
            t.x = ARENA_W - 78 - t.radius;
            t.vx = -Math.abs(t.vx);
          }
        }

        for (const a of archers) {
          a.reloadTimer = Math.max(0, a.reloadTimer - dt);

          if (a.isAi) {
            const aimTarget = targets[Math.floor(elapsed / 3.8) % targets.length];
            const flightLead = 0.25;
            const predictedX = aimTarget.x + aimTarget.vx * flightLead - 0.5 * windAccel * flightLead * flightLead;
            const desiredAngle = Math.atan2(aimTarget.laneY - a.y, predictedX - a.x);
            const rawDiff = desiredAngle - a.aimAngle;
            const diff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
            a.aimAngle += Math.sign(diff) * Math.min(Math.abs(diff), dt * 2.35);
            a.aimAngle = Math.max(-Math.PI * 0.86, Math.min(-Math.PI * 0.14, a.aimAngle));

            if (a.reloadTimer <= 0) {
              a.isCharging = true;
              a.charge = Math.min(1, a.charge + dt * 1.4);
              if (a.charge >= a.aiHoldTarget && Math.abs(diff) < 0.15) {
                fireArrow(a);
                a.aiHoldTarget = 0.56 + Math.random() * 0.34;
              }
            }
          } else {
            const { steer, hold } = getControlState(a.id);
            if (steer !== 0) {
              a.aimAngle += steer * dt * 1.55;
            } else {
              a.aimAngle += a.aimDir * dt * 0.85;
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
              a.charge = Math.min(1, a.charge + dt * 1.5);
            } else if (a.isCharging) {
              fireArrow(a);
            }
          }
        }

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
            if (dist <= t.radius * 1.18 + 6) {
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
                t.x = t.vx > 0 ? 110 : ARENA_W - 110;
              } else if (t.kind === 'apple') {
                pts = 8;
                label = 'APPLE +8!';
                soundEngine.playBullseye(6);
              } else {
                const ratio = dist / (t.radius * 1.15);
                if (ratio <= 0.25) {
                  pts = 6;
                  label = 'BULLSEYE +6!';
                  owner.bullseyes += 1;
                  soundEngine.playBullseye(5);
                } else if (ratio <= 0.46) {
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
              spawnHitSparks(ar.x, ar.y, pts >= 6 ? '#FACC15' : owner.color, pts >= 6 ? 16 : 9);
              if (hitRings.length >= 20) hitRings.shift();
              hitRings.push({ x: ar.x, y: ar.y, color: owner.color, r: 9, life: 0.45 });
              if (callouts.length >= 16) callouts.shift();
              callouts.push({
                x: ar.x,
                y: ar.y - 14,
                text: label,
                color: owner.color,
                life: 0.95,
              });
              if (t.kind !== 'balloon') {
                t.stuckArrows.push({
                  ox: (ar.x - t.x) / 1.24,
                  oy: (ar.y - t.laneY) / 1.24,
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
          let matchResult: MatchResult;
          if (isTeamMode) {
            const teamA = archers.filter((a) => a.team === 'A').reduce((sum, a) => sum + a.score, 0);
            const teamB = archers.filter((a) => a.team === 'B').reduce((sum, a) => sum + a.score, 0);
            const winTeam: 'A' | 'B' | null = teamA > teamB ? 'A' : teamB > teamA ? 'B' : null;
            matchResult = {
              headline: winTeam === 'A' ? 'Team Blue Wins!' : winTeam === 'B' ? 'Team Pink Wins!' : '2v2 Archery Draw!',
              subline: `Team A ${teamA} pts · Team B ${teamB} pts`,
              winningHumanIds: winTeam ? archers.filter((a) => a.team === winTeam).map((a) => a.id) : [],
              entries: archers.map((a) => ({
                slotId: a.id,
                name: `${a.name} (Team ${a.team})`,
                isAi: a.isAi,
                colorHex: a.color,
                scoreLabel: `${a.score} PTS (${a.bullseyes} ★)`,
                numericScore: a.score,
                isWinner: winTeam ? a.team === winTeam : true,
              })),
            };
          } else {
            const topScore = Math.max(...archers.map((a) => a.score));
            const winners = archers.filter((a) => a.score === topScore);
            matchResult = {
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
          }
          soundEngine.playVictory();
          setResult(matchResult);
          onMatchComplete(matchResult);
        }
      }

      for (let i = hitRings.length - 1; i >= 0; i--) {
        hitRings[i].r += 115 * dt;
        hitRings[i].life -= dt;
        if (hitRings[i].life <= 0) hitRings.splice(i, 1);
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        sparks[i].x += sparks[i].vx * dt;
        sparks[i].y += sparks[i].vy * dt;
        sparks[i].life -= dt;
        if (sparks[i].life <= 0) sparks.splice(i, 1);
      }

      for (let i = callouts.length - 1; i >= 0; i--) {
        callouts[i].y -= 28 * dt;
        callouts[i].life -= dt;
        if (callouts[i].life <= 0) callouts.splice(i, 1);
      }

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#0C2D56',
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
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(hr.x, hr.y, hr.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const sp of sparks) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sp.life * 2.1);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 20px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4.5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
    };
  }, [ARENA_H, ARENA_W, isPortrait, matchSeed, onMatchComplete, playerCount, selectedMode]);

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
          {pressed ? 'Release!' : `${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Archery"
        subtitle={
          selectedMode === '2v2' && playerCount === 4
            ? '2v2 Range Clash · Hold & Drag to aim, release to loose · Watch Wind!'
            : 'Hold corner button or key to draw bow, release to loose · Watch Wind!'
        }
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
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.85)]">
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
