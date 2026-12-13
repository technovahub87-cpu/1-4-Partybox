import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface Waypoint {
  x: number;
  y: number;
}

interface BoostPad {
  x: number;
  y: number;
  angle: number;
}

interface RaceCar {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  team: 'A' | 'B';
  color: string;
  x: number;
  y: number;
  angle: number;
  speed: number;
  steerVisual: number;
  nitro: number;
  boostTimer: number;
  nextWp: number;
  laps: number;
  finishedAt: number | null;
  progress: number;
  trail: Array<{ x: number; y: number; boost: boolean }>;
}

interface DustSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
}

const TOTAL_LAPS = 3;
const MAX_RACE_TIME = 60;

function closestPointOnTrack(
  x: number,
  y: number,
  waypoints: Waypoint[]
): { dist: number; cx: number; cy: number } {
  let minD = 999999;
  let bestX = x;
  let bestY = y;
  for (let i = 0; i < waypoints.length; i++) {
    const a = waypoints[i];
    const b = waypoints[(i + 1) % waypoints.length];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const lenSq = abx * abx + aby * aby;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / lenSq)) : 0;
    const px = a.x + abx * t;
    const py = a.y + aby * t;
    const d = Math.hypot(x - px, y - py);
    if (d < minD) {
      minD = d;
      bestX = px;
      bestY = py;
    }
  }
  return { dist: minD, cx: bestX, cy: bestY };
}

export const CarRacingGame: React.FC<ActiveGameProps> = ({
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
  const ARENA_W = isPortrait ? 600 : 940;
  const ARENA_H = isPortrait ? 860 : 580;
  const TRACK_HALF_W = isPortrait ? 66 : 74;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [countdownText, setCountdownText] = useState('3');
  const [lapHud, setLapHud] = useState<
    Array<{ id: 1 | 2 | 3 | 4; lap: number; isAi: boolean; color: string }>
  >([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const touchSteerRef = useRef<Record<number, { left: boolean; right: boolean; boost: boolean }>>({});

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

    // Build large full-viewport smooth S-bend circuit safely tucked away from outer corner touch pads
    const waypoints: Waypoint[] = [];
    const wpCount = 36;
    const cxCenter = ARENA_W / 2;
    const cyCenter = ARENA_H / 2;
    for (let i = 0; i < wpCount; i++) {
      const t = (i / wpCount) * Math.PI * 2 - Math.PI / 2;
      if (isPortrait) {
        const rx = 205 + Math.cos(t * 3) * 20;
        const ry = 305 + Math.sin(t * 2) * 32;
        waypoints.push({
          x: cxCenter + Math.cos(t) * rx,
          y: cyCenter + Math.sin(t) * ry,
        });
      } else {
        const rx = 366 + Math.cos(t * 2) * 38;
        const ry = 198 + Math.sin(t * 3) * 18;
        waypoints.push({
          x: cxCenter + Math.cos(t) * rx,
          y: cyCenter + Math.sin(t) * ry,
        });
      }
    }

    const boostPads: BoostPad[] = [5, 17, 29].map((idx) => {
      const p0 = waypoints[idx];
      const p1 = waypoints[(idx + 1) % waypoints.length];
      return {
        x: p0.x,
        y: p0.y,
        angle: Math.atan2(p1.y - p0.y, p1.x - p0.x),
      };
    });

    const treeClusters = isPortrait
      ? [
          { x: cxCenter, y: cyCenter, r: 26 },
          { x: cxCenter - 58, y: cyCenter - 70, r: 19 },
          { x: cxCenter + 58, y: cyCenter + 70, r: 19 },
          { x: 64, y: 145, r: 22 },
          { x: ARENA_W - 64, y: 145, r: 22 },
          { x: 64, y: ARENA_H - 145, r: 22 },
          { x: ARENA_W - 64, y: ARENA_H - 145, r: 22 },
        ]
      : [
          { x: cxCenter, y: cyCenter, r: 26 },
          { x: cxCenter - 92, y: cyCenter - 18, r: 20 },
          { x: cxCenter + 92, y: cyCenter + 18, r: 20 },
          { x: 68, y: 88, r: 22 },
          { x: ARENA_W - 68, y: 88, r: 22 },
          { x: 68, y: ARENA_H - 88, r: 22 },
          { x: ARENA_W - 68, y: ARENA_H - 88, r: 22 },
        ];

    const skidLayer = document.createElement('canvas');
    skidLayer.width = ARENA_W;
    skidLayer.height = ARENA_H;
    const skCtx = skidLayer.getContext('2d')!;

    const isTeamMode = selectedMode === '2v2' && playerCount === 4;
    const totalParticipants = playerCount === 1 ? 4 : playerCount;
    const startWp = waypoints[0];
    const nextWp = waypoints[1];
    const startAngle = Math.atan2(nextWp.y - startWp.y, nextWp.x - startWp.x);
    const perpX = -Math.sin(startAngle);
    const perpY = Math.cos(startAngle);

    const gridOffsets = [
      { back: 12, side: -26 },
      { back: 12, side: 26 },
      { back: 52, side: -26 },
      { back: 52, side: 26 },
    ];

    const cars: RaceCar[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const g = gridOffsets[i];
      cars.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        team: slot.id === 1 || slot.id === 3 ? 'A' : 'B',
        color: slot.hex,
        x: startWp.x - Math.cos(startAngle) * g.back + perpX * g.side,
        y: startWp.y - Math.sin(startAngle) * g.back + perpY * g.side,
        angle: startAngle,
        speed: 0,
        steerVisual: 0,
        nitro: 1,
        boostTimer: 0,
        nextWp: 1,
        laps: 1,
        finishedAt: null,
        progress: 0,
        trail: [],
      });
    }

    setLapHud(cars.map((c) => ({ id: c.id, lap: 1, isAi: c.isAi, color: c.color })));

    const particles: DustSpark[] = [];
    const maxWallDist = TRACK_HALF_W + 18; // Strict guardrail boundary so cars NEVER stray into corner controls
    let elapsed = 0;
    let countdown = 2.4;
    let lastCountInt = 3;
    let hudTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    soundEngine.playCountdownTick(false);

    const getControl = (slotId: 1 | 2 | 3 | 4) => {
      const keys = keysHeldRef.current;
      const touch = touchSteerRef.current[slotId] ?? { left: false, right: false, boost: false };
      let steer = 0;
      let throttle = 1;
      let boost = touch.boost;

      if (touch.left) steer -= 1;
      if (touch.right) steer += 1;

      if (slotId === 1) {
        if (keys.has('a')) steer -= 1;
        if (keys.has('d')) steer += 1;
        if (keys.has('s')) throttle = 0.35;
        if (keys.has('w')) throttle = 1.08;
        if (keys.has(' ')) boost = true;
      } else if (slotId === 2) {
        if (keys.has('arrowleft')) steer -= 1;
        if (keys.has('arrowright')) steer += 1;
        if (keys.has('arrowdown')) throttle = 0.35;
        if (keys.has('arrowup')) throttle = 1.08;
        if (keys.has('enter')) boost = true;
      } else if (slotId === 3) {
        if (keys.has('j')) steer -= 1;
        if (keys.has('l')) steer += 1;
        if (keys.has('k')) throttle = 0.35;
        if (keys.has('i')) throttle = 1.08;
        if (keys.has('u')) boost = true;
      } else if (slotId === 4) {
        if (keys.has('f')) steer -= 1;
        if (keys.has('h')) steer += 1;
        if (keys.has('g')) throttle = 0.35;
        if (keys.has('t')) throttle = 1.08;
        if (keys.has('r')) boost = true;
      }

      return {
        steer: Math.max(-1, Math.min(1, steer)),
        throttle,
        boost,
      };
    };

    const traceSmoothCircuit = (targetCtx: CanvasRenderingContext2D) => {
      const n = waypoints.length;
      const last = waypoints[n - 1];
      const first = waypoints[0];
      targetCtx.beginPath();
      targetCtx.moveTo((last.x + first.x) / 2, (last.y + first.y) / 2);
      for (let i = 0; i < n; i++) {
        const curr = waypoints[i];
        const next = waypoints[(i + 1) % n];
        targetCtx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) / 2, (curr.y + next.y) / 2);
      }
      targetCtx.closePath();
    };

    const drawSceneryTree = (x: number, y: number, r: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.arc(4, 6, r * 1.02, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.fillStyle = '#065F46';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.38, Math.sin(a) * r * 0.38, r * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
      const crown = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 2, 0, 0, r * 0.85);
      crown.addColorStop(0, '#34D399');
      crown.addColorStop(0.55, '#10B981');
      crown.addColorStop(1, '#064E3B');
      ctx.fillStyle = crown;
      ctx.strokeStyle = '#022C22';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const drawRaceCar = (c: RaceCar) => {
      // Vivid slipstream / boost velocity ribbon
      if (c.trail.length > 1) {
        ctx.save();
        for (let i = 1; i < c.trail.length; i++) {
          const frac = i / c.trail.length;
          const isBoostSeg = c.trail[i].boost;
          ctx.strokeStyle = isBoostSeg ? '#38BDF8' : c.color;
          ctx.globalAlpha = frac * (isBoostSeg ? 0.68 : 0.26);
          ctx.lineWidth = frac * (isBoostSeg ? 18 : 10);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(c.trail[i - 1].x, c.trail[i - 1].y);
          ctx.lineTo(c.trail[i].x, c.trail[i].y);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);
      ctx.scale(2.02, 2.02);

      // Soft Drop Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.ellipse(1, 3, 21, 13, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rear Wide Slick Tires (contoured ovals)
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(-8.8, -12, 5.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-8.8, 12, 5.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Front Turning Performance Tires
      [
        [8.5, -12.2],
        [8.5, 12.2],
      ].forEach(([tx, ty]) => {
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(c.steerVisual * 0.44);
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.2, 2.7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      });

      // Twin Afterburner Nitro Flames
      if (c.boostTimer > 0) {
        const flameLen = 15 + Math.random() * 12;
        [-4.5, 4.5].forEach((fy) => {
          ctx.fillStyle = '#38BDF8';
          ctx.beginPath();
          ctx.moveTo(-19, fy - 3.8);
          ctx.lineTo(-19 - flameLen, fy);
          ctx.lineTo(-19, fy + 3.8);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#FEF08A';
          ctx.beginPath();
          ctx.moveTo(-19, fy - 1.8);
          ctx.lineTo(-19 - flameLen * 0.6, fy);
          ctx.lineTo(-19, fy + 1.8);
          ctx.closePath();
          ctx.fill();
        });
      }

      // Sculpted Widebody Supercar Shell
      const bodyGrad = ctx.createLinearGradient(-18, -11, 18, 11);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.24, c.color);
      bodyGrad.addColorStop(0.84, c.color);
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.moveTo(21.5, -4.5);
      ctx.quadraticCurveTo(24, 0, 21.5, 4.5);
      ctx.quadraticCurveTo(16, 11.2, 6, 11.2);
      ctx.lineTo(-15.5, 11.2);
      ctx.lineTo(-18.5, 0);
      ctx.lineTo(-15.5, -11.2);
      ctx.lineTo(6, -11.2);
      ctx.quadraticCurveTo(16, -11.2, 21.5, -4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Twin Tapered Racing Stripes
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.moveTo(-14, -2.9);
      ctx.lineTo(17, -2.5);
      ctx.lineTo(17, -0.8);
      ctx.lineTo(-14, -0.8);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-14, 0.8);
      ctx.lineTo(17, 0.8);
      ctx.lineTo(17, 2.5);
      ctx.lineTo(-14, 2.9);
      ctx.closePath();
      ctx.fill();

      // Tinted Wraparound Glass Canopy
      const glassGrad = ctx.createLinearGradient(-4, -7, 8, 7);
      glassGrad.addColorStop(0, '#38BDF8');
      glassGrad.addColorStop(0.45, '#0F172A');
      glassGrad.addColorStop(1, '#020617');
      ctx.fillStyle = glassGrad;
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(2, 0, 7.2, 6.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Swept Carbon Aero Rear Wing
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-19.5, -12.5);
      ctx.quadraticCurveTo(-14, -9.5, -14, 0);
      ctx.quadraticCurveTo(-14, 9.5, -19.5, 12.5);
      ctx.quadraticCurveTo(-21, 0, -19.5, -12.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Warm Headlights + Red Taillights
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.arc(18.5, -5.8, 2.1, 0, Math.PI * 2);
      ctx.arc(18.5, 5.8, 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(-16.5, -6.8, 1.5, 0, Math.PI * 2);
      ctx.arc(-16.5, 6.8, 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Player / Team Badge Tag
      ctx.save();
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#090514';
      const label = isTeamMode
        ? `P${c.id} · ${c.team}`
        : c.isAi
          ? 'AI'
          : `P${c.id}`;
      ctx.strokeText(label, c.x, c.y - 34);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, c.x, c.y - 34);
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
          setCountdownText('GO!');
          soundEngine.playCountdownTick(true);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        elapsed += dt;

        for (const c of cars) {
          if (c.finishedAt !== null) continue;
          c.boostTimer = Math.max(0, c.boostTimer - dt);

          c.trail.push({ x: c.x, y: c.y, boost: c.boostTimer > 0 });
          if (c.trail.length > 12) c.trail.shift();

          let steer = 0;
          let throttle = 1;
          let wantsBoost = false;

          if (c.isAi) {
            const target = waypoints[c.nextWp];
            const desiredAngle = Math.atan2(target.y - c.y, target.x - c.x);
            const rawDiff = desiredAngle - c.angle;
            const diff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
            steer = Math.max(-1, Math.min(1, diff * 2.5));
            if (Math.abs(diff) < 0.22 && c.nitro > 0.65 && Math.random() < dt * 0.85) {
              wantsBoost = true;
            }
          } else {
            const ctrl = getControl(c.id);
            steer = ctrl.steer;
            throttle = ctrl.throttle;
            wantsBoost = ctrl.boost;
          }

          if (wantsBoost && c.nitro > 0.3 && c.boostTimer <= 0) {
            c.nitro = Math.max(0, c.nitro - 0.45);
            c.boostTimer = 0.9;
            soundEngine.playEngineBoost();
          } else if (c.boostTimer <= 0) {
            c.nitro = Math.min(1, c.nitro + dt * 0.22);
          }

          c.steerVisual += (steer - c.steerVisual) * 14 * dt;

          const closestBefore = closestPointOnTrack(c.x, c.y, waypoints);
          const offRoadShoulder = closestBefore.dist > TRACK_HALF_W - 8;
          const baseMaxSpeed = offRoadShoulder ? 190 : 258;
          const boostAdd = c.boostTimer > 0 ? 128 : 0;
          const targetSpeed = baseMaxSpeed * throttle + boostAdd;

          c.speed += (targetSpeed - c.speed) * 4.8 * dt;
          c.angle += steer * (offRoadShoulder ? 3.1 : 3.4) * dt;
          c.x += Math.cos(c.angle) * c.speed * dt;
          c.y += Math.sin(c.angle) * c.speed * dt;

          // Strict Track Guardrail Containment — cars NEVER stray off track into corner pads!
          const closestAfter = closestPointOnTrack(c.x, c.y, waypoints);
          if (closestAfter.dist > maxWallDist) {
            const nx = (c.x - closestAfter.cx) / Math.max(0.001, closestAfter.dist);
            const ny = (c.y - closestAfter.cy) / Math.max(0.001, closestAfter.dist);
            c.x = closestAfter.cx + nx * maxWallDist;
            c.y = closestAfter.cy + ny * maxWallDist;
            c.speed *= 0.84;

            // Gentle guide deflection toward tangent along track
            const wpTarget = waypoints[c.nextWp];
            const wpAng = Math.atan2(wpTarget.y - c.y, wpTarget.x - c.x);
            const rawD = wpAng - c.angle;
            const dAng = Math.atan2(Math.sin(rawD), Math.cos(rawD));
            c.angle += dAng * 0.22;

            if (particles.length < 75) {
              particles.push({
                x: c.x,
                y: c.y,
                vx: -nx * 70 + (Math.random() - 0.5) * 45,
                vy: -ny * 70 + (Math.random() - 0.5) * 45,
                color: '#FEF08A',
                size: 3.2,
                life: 0.25,
              });
            }
          }

          // Drift Tire Marks & Drift Smoke Puffs
          if (Math.abs(steer) > 0.6 && c.speed > 180) {
            skCtx.fillStyle = 'rgba(9, 5, 20, 0.26)';
            const rx = c.x - Math.cos(c.angle) * 15;
            const ry = c.y - Math.sin(c.angle) * 15;
            const px = -Math.sin(c.angle) * 11;
            const py = Math.cos(c.angle) * 11;
            skCtx.beginPath();
            skCtx.arc(rx + px, ry + py, 2.6, 0, Math.PI * 2);
            skCtx.arc(rx - px, ry - py, 2.6, 0, Math.PI * 2);
            skCtx.fill();

            if (Math.random() < 0.45 && particles.length < 75) {
              particles.push({
                x: rx,
                y: ry,
                vx: (Math.random() - 0.5) * 38,
                vy: (Math.random() - 0.5) * 38,
                color: c.boostTimer > 0 ? '#7DD3FC' : 'rgba(226,232,240,0.85)',
                size: 4 + Math.random() * 3,
                life: 0.3,
              });
            }
          }

          for (const pad of boostPads) {
            if (Math.hypot(c.x - pad.x, c.y - pad.y) < 36 && c.boostTimer < 0.4) {
              c.boostTimer = 0.95;
              soundEngine.playEngineBoost();
            }
          }

          const wp = waypoints[c.nextWp];
          if (Math.hypot(c.x - wp.x, c.y - wp.y) < 92) {
            c.nextWp = (c.nextWp + 1) % waypoints.length;
            if (c.nextWp === 1) {
              c.laps += 1;
              if (!c.isAi) soundEngine.playLapComplete();
              if (c.laps > TOTAL_LAPS) {
                c.laps = TOTAL_LAPS;
                c.finishedAt = elapsed;
              }
            }
          }
          c.progress = c.laps * waypoints.length + (c.nextWp === 0 ? waypoints.length : c.nextWp);
        }

        // Car-to-Car Soft Bump Physics
        for (let i = 0; i < cars.length; i++) {
          for (let j = i + 1; j < cars.length; j++) {
            const a = cars[i];
            const b = cars[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0 && dist < 32) {
              const nx = dx / dist;
              const ny = dy / dist;
              const push = (32 - dist) * 0.5;
              a.x -= nx * push;
              a.y -= ny * push;
              b.x += nx * push;
              b.y += ny * push;
            }
          }
        }

        hudTimer += dt;
        if (hudTimer >= 0.2) {
          hudTimer = 0;
          setLapHud(cars.map((c) => ({ id: c.id, lap: c.laps, isAi: c.isAi, color: c.color })));
        }

        const firstFinisher = cars.find((c) => c.finishedAt !== null);
        if (firstFinisher || elapsed >= MAX_RACE_TIME) {
          finished = true;
          const sorted = [...cars].sort((a, b) => {
            if (a.finishedAt !== null && b.finishedAt !== null) return a.finishedAt - b.finishedAt;
            if (a.finishedAt !== null) return -1;
            if (b.finishedAt !== null) return 1;
            return b.progress - a.progress;
          });

          let headline = `${sorted[0].name} Wins!`;
          let subline =
            sorted[0].finishedAt !== null
              ? `Completed ${TOTAL_LAPS} laps in ${sorted[0].finishedAt.toFixed(2)} seconds!`
              : 'Race timer expired — lead driver takes the podium.';
          let winningHumanIds = !sorted[0].isAi ? [sorted[0].id] : [];
          let isWinnerCheck = (c: RaceCar) => c.id === sorted[0].id;

          if (isTeamMode) {
            const ptsForRank = [4, 3, 2, 1];
            const scoreById = new Map<number, number>();
            sorted.forEach((c, idx) => scoreById.set(c.id, ptsForRank[idx] ?? 1));
            const teamA = (scoreById.get(1) ?? 0) + (scoreById.get(3) ?? 0);
            const teamB = (scoreById.get(2) ?? 0) + (scoreById.get(4) ?? 0);
            if (teamA > teamB) {
              headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
              subline = `Led by ${sorted[0].name} across the checkered flag!`;
              winningHumanIds = [1, 3];
              isWinnerCheck = (c) => c.team === 'A';
            } else if (teamB > teamA) {
              headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
              subline = `Led by ${sorted[0].name} across the checkered flag!`;
              winningHumanIds = [2, 4];
              isWinnerCheck = (c) => c.team === 'B';
            } else {
              headline = `2v2 Grand Prix Draw (${teamA}-${teamB})!`;
              subline = 'Tie-breaker goes to checkered flag leader!';
              winningHumanIds = [1, 2, 3, 4];
              isWinnerCheck = () => true;
            }
          }

          const entries = sorted.map((c) => ({
            slotId: c.id,
            name: c.name,
            isAi: c.isAi,
            colorHex: c.color,
            scoreLabel: c.finishedAt !== null ? `${c.finishedAt.toFixed(2)}s` : `Lap ${c.laps}/${TOTAL_LAPS}`,
            numericScore: c.finishedAt !== null ? 10000 - c.finishedAt : c.progress,
            isWinner: isWinnerCheck(c),
          }));

          const matchResult: MatchResult = {
            headline,
            subline,
            winningHumanIds,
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

      // Render Full-Viewport Track & Lush Grand Prix Infield
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#0D2922',
        mid: '#122832',
        bottom: '#08111B',
        glow: 'rgba(16, 185, 129, 0.16)',
      });

      const turfGrad = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        40,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.68
      );
      turfGrad.addColorStop(0, '#164E3D');
      turfGrad.addColorStop(0.65, '#112E2C');
      turfGrad.addColorStop(1, '#08121B');
      ctx.fillStyle = turfGrad;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleBottom);
      ctx.lineTo(stage.visibleLeft, stage.visibleBottom);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // Outer Safety Cushion Guardrail Rim
      traceSmoothCircuit(ctx);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = TRACK_HALF_W * 2 + 34;
      ctx.stroke();

      // FIA Crimson & White Apex Kerbs
      traceSmoothCircuit(ctx);
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = TRACK_HALF_W * 2 + 20;
      ctx.stroke();

      traceSmoothCircuit(ctx);
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = TRACK_HALF_W * 2 + 20;
      ctx.setLineDash([24, 24]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Wide Dark Asphalt Track Surface
      traceSmoothCircuit(ctx);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = TRACK_HALF_W * 2;
      ctx.stroke();

      // Center Dashed Racing Line
      traceSmoothCircuit(ctx);
      ctx.strokeStyle = 'rgba(255,255,255,0.24)';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([20, 20]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.drawImage(skidLayer, 0, 0);

      for (const tree of treeClusters) {
        drawSceneryTree(tree.x, tree.y, tree.r);
      }

      // Checkered Start / Finish Line
      ctx.save();
      ctx.translate(startWp.x, startWp.y);
      ctx.rotate(startAngle);
      for (let r = -7; r < 7; r++) {
        for (let col = 0; col < 2; col++) {
          ctx.fillStyle = (r + col) % 2 === 0 ? '#FFFFFF' : '#090514';
          const cx = col * 10 - 10;
          const cy = r * 10.5;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + 10, cy);
          ctx.lineTo(cx + 10, cy + 10.5);
          ctx.lineTo(cx, cy + 10.5);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();

      // Holographic Neon Boost Pads
      const pulse = 0.72 + Math.sin(elapsed * 7) * 0.28;
      for (const pad of boostPads) {
        ctx.save();
        ctx.translate(pad.x, pad.y);
        ctx.rotate(pad.angle);
        ctx.fillStyle = `rgba(14, 165, 233, ${0.32 * pulse})`;
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-16, -20);
        ctx.lineTo(16, -20);
        ctx.quadraticCurveTo(26, -20, 26, -10);
        ctx.lineTo(26, 10);
        ctx.quadraticCurveTo(26, 20, 16, 20);
        ctx.lineTo(-16, 20);
        ctx.quadraticCurveTo(-26, 20, -26, 10);
        ctx.lineTo(-26, -10);
        ctx.quadraticCurveTo(-26, -20, -16, -20);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3.5;
        [-9, 7].forEach((cx) => {
          ctx.beginPath();
          ctx.moveTo(cx - 5, -10);
          ctx.lineTo(cx + 6, 0);
          ctx.lineTo(cx - 5, 10);
          ctx.stroke();
        });
        ctx.restore();
      }

      for (const c of cars) drawRaceCar(c);

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2.5);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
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
  }, [ARENA_H, ARENA_W, TRACK_HALF_W, isPortrait, matchSeed, playerCount, onMatchComplete, selectedMode]);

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

  const setTouchBtn = (slotId: 1 | 2 | 3 | 4, key: 'left' | 'right' | 'boost', val: boolean) => {
    const cur = touchSteerRef.current[slotId] ?? { left: false, right: false, boost: false };
    touchSteerRef.current[slotId] = { ...cur, [key]: val };
  };

  const renderSteerCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    if (playerCount === 1 && slotId > 1) return null;
    if (playerCount > 1 && slotId > playerCount) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const hud = lapHud.find((h) => h.id === slotId);

    return (
      <div
        key={slotId}
        className={`${posClass} z-20 flex items-center gap-1.5 rounded-full border-2 bg-[#090514]/82 p-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.65)] backdrop-blur-md`}
        style={{ borderColor: slot.metallicRim, touchAction: 'none' }}
      >
        <button
          type="button"
          aria-label={`${slot.label} Steer Left`}
          onPointerDown={(e) => {
            e.preventDefault();
            soundEngine.unlockNow();
            setTouchBtn(slotId, 'left', true);
          }}
          onPointerUp={() => setTouchBtn(slotId, 'left', false)}
          onPointerCancel={() => setTouchBtn(slotId, 'left', false)}
          onPointerLeave={() => setTouchBtn(slotId, 'left', false)}
          style={{ touchAction: 'none' }}
          className="flex h-13 w-13 sm:h-14 sm:w-14 items-center justify-center rounded-full border-2 border-white/25 bg-white/12 text-white active:scale-95 active:bg-white/25 cursor-pointer"
        >
          <ChevronLeft className="h-7 w-7" aria-hidden="true" />
        </button>

        <button
          type="button"
          aria-label={`${slot.label} Turbo Boost`}
          onPointerDown={(e) => {
            e.preventDefault();
            soundEngine.unlockNow();
            setTouchBtn(slotId, 'boost', true);
          }}
          onPointerUp={() => setTouchBtn(slotId, 'boost', false)}
          onPointerCancel={() => setTouchBtn(slotId, 'boost', false)}
          onPointerLeave={() => setTouchBtn(slotId, 'boost', false)}
          style={{
            color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
            touchAction: 'none',
          }}
          className={`corner-pad-round p${slotId} flex h-16 w-16 sm:h-[70px] sm:w-[70px] flex-col items-center justify-center font-display text-[11px] font-extrabold active:scale-95 cursor-pointer`}
        >
          <Flame className="h-4 w-4" aria-hidden="true" />
          <span>L{hud?.lap ?? 1}/{TOTAL_LAPS}</span>
        </button>

        <button
          type="button"
          aria-label={`${slot.label} Steer Right`}
          onPointerDown={(e) => {
            e.preventDefault();
            soundEngine.unlockNow();
            setTouchBtn(slotId, 'right', true);
          }}
          onPointerUp={() => setTouchBtn(slotId, 'right', false)}
          onPointerCancel={() => setTouchBtn(slotId, 'right', false)}
          onPointerLeave={() => setTouchBtn(slotId, 'right', false)}
          style={{ touchAction: 'none' }}
          className="flex h-13 w-13 sm:h-14 sm:w-14 items-center justify-center rounded-full border-2 border-white/25 bg-white/12 text-white active:scale-95 active:bg-white/25 cursor-pointer"
        >
          <ChevronRight className="h-7 w-7" aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Car Racing"
        subtitle={
          selectedMode === '2v2' && playerCount === 4
            ? '2v2 Grand Prix (P1+P3 vs P2+P4) · First team total rank wins!'
            : 'Steer Left/Right · Hit Neon Boost Pads · First to 3 Laps wins'
        }
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            {lapHud.map((h) => {
              const slot = PLAYER_SLOTS.find((s) => s.id === h.id)!;
              return (
                <span
                  key={h.id}
                  className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                  style={{ borderColor: h.color }}
                >
                  <span
                    className={`player-badge-round p${h.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                    style={{
                      color: slot.id === 4 ? '#422006' : slot.id === 3 ? '#052E16' : '#FFFFFF',
                    }}
                  >
                    {h.isAi ? 'AI' : `P${h.id}`}
                  </span>
                  <span>L{h.lap}/{TOTAL_LAPS}</span>
                </span>
              );
            })}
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
          renderSteerCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderSteerCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderSteerCorner(2, 'absolute top-2.5 right-2.5')}
          </>
        ) : (
          <>
            {renderSteerCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderSteerCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderSteerCorner(3, 'absolute top-2.5 left-2.5')}
            {renderSteerCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Car Racing"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Car Racing"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
