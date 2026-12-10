import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Gauge, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface RiderState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  angle: number; // degrees: 0 = flat, positive = wheelie up
  angVel: number;
  speed: number;
  distance: number;
  wheelieTime: number;
  score: number;
  combo: number;
  crashedTimer: number;
  airHeight: number;
  airVy: number;
  wheelSpin: number;
  throttleCooldown: number;
}

interface SparkDust {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

interface TrackRamp {
  worldX: number;
  width: number;
}

const ARENA_W = 880;
const ARENA_H = 720;
const MATCH_DURATION = 40;

export const WheelieGame: React.FC<ActiveGameProps> = ({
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
  const [hudRiders, setHudRiders] = useState<RiderState[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padHoldRef = useRef<Record<number, boolean>>({});
  const padSteerRef = useRef<Record<number, number>>({});
  const padOriginXRef = useRef<Record<number, { x: number; pointerId: number } | null>>({});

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
    const riders: RiderState[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        angle: 10,
        angVel: 0,
        speed: 190,
        distance: 0,
        wheelieTime: 0,
        score: 0,
        combo: 1,
        crashedTimer: 0,
        airHeight: 0,
        airVy: 0,
        wheelSpin: 0,
        throttleCooldown: 0,
      };
    });

    const ramps: TrackRamp[] = [];
    for (let i = 1; i <= 18; i++) {
      ramps.push({ worldX: i * 920 + (i % 2) * 160, width: 110 });
    }

    const particles: SparkDust[] = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 2.1;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    const syncHud = () => setHudRiders(riders.map((r) => ({ ...r })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 14) => {
      for (let i = 0; i < count; i++) {
        const a = Math.PI + (Math.random() - 0.5) * 1.4;
        const s = 90 + Math.random() * 220;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 60,
          color,
          life: 0.32 + Math.random() * 0.28,
          size: 2.5 + Math.random() * 3.5,
        });
      }
    };

    const readControls = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      let steer = padSteerRef.current[id] ?? 0;
      let hold = Boolean(padHoldRef.current[id]);
      if (id === 1) {
        if (k.has('a')) steer = -1;
        if (k.has('d')) steer = 1;
        if (k.has(' ') || k.has('w')) hold = true;
      } else if (id === 2) {
        if (k.has('arrowleft')) steer = -1;
        if (k.has('arrowright')) steer = 1;
        if (k.has('enter') || k.has('arrowup')) hold = true;
      } else if (id === 3) {
        if (k.has('j')) steer = -1;
        if (k.has('l')) steer = 1;
        if (k.has('u') || k.has('i')) hold = true;
      } else if (id === 4) {
        if (k.has('f')) steer = -1;
        if (k.has('h')) steer = 1;
        if (k.has('r') || k.has('t')) hold = true;
      }
      return { steer, hold };
    };

    const getLaneLayout = (index: number) => {
      const skyH = 170;
      const roadArea = ARENA_H - skyH - 88;
      const laneH = roadArea / total;
      const roadY = skyH + index * laneH + laneH * 0.78;
      return { laneTop: skyH + index * laneH, laneH, roadY };
    };

    const drawSkyAndHorizon = (vLeft: number, vTop: number, vRight: number) => {
      const sky = ctx.createLinearGradient(0, vTop, 0, 175);
      sky.addColorStop(0, '#071026');
      sky.addColorStop(0.55, '#1B2E59');
      sky.addColorStop(1, '#EA580C');
      ctx.fillStyle = sky;
      ctx.fillRect(vLeft, vTop, vRight - vLeft, 175 - vTop);

      // Sun disc with warm halo
      const sunGrad = ctx.createRadialGradient(640, 122, 14, 640, 122, 108);
      sunGrad.addColorStop(0, '#FEF08A');
      sunGrad.addColorStop(0.42, '#FB923C');
      sunGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(640, 122, 108, 0, Math.PI * 2);
      ctx.fill();

      // Parallax coastal canyon ridge silhouettes spanning full screen width
      const offsetSlow = (elapsed * 32) % 340;
      ctx.fillStyle = '#0B1730';
      ctx.beginPath();
      ctx.moveTo(vLeft - 170, 172);
      for (let x = Math.floor(vLeft / 170) * 170 - 340; x <= vRight + 340; x += 170) {
        const px = x - offsetSlow;
        ctx.lineTo(px + 60, 112 + ((Math.round(x / 170)) % 2 === 0 ? -16 : 10));
        ctx.lineTo(px + 135, 142);
      }
      ctx.lineTo(vRight + 170, 172);
      ctx.closePath();
      ctx.fill();
    };

    const drawStuntBike = (
      rider: RiderState,
      bikeX: number,
      roadY: number,
      scale: number
    ) => {
      const rad = (-rider.angle * Math.PI) / 180;
      const bodyY = roadY - rider.airHeight;

      ctx.save();

      // Dynamic cast shadow on asphalt
      const shadowScale = Math.max(0.5, 1 - rider.airHeight / 120);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.42 * shadowScale})`;
      ctx.beginPath();
      ctx.ellipse(
        bikeX + 8 * scale,
        roadY + 3,
        46 * scale * shadowScale,
        8 * scale * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Pivot around rear wheel contact point!
      const rearPivotX = bikeX - 28 * scale;
      const rearPivotY = bodyY - 20 * scale;
      ctx.translate(rearPivotX, rearPivotY);
      if (rider.crashedTimer > 0) {
        ctx.translate(0, Math.sin(elapsed * 22) * 5);
        ctx.rotate(-1.35 + Math.sin(elapsed * 18) * 0.25);
        ctx.globalAlpha = 0.72;
      } else {
        ctx.rotate(rad);
      }
      ctx.scale(scale, scale);

      const drawWheel = (wx: number, wy: number, r: number) => {
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(rider.wheelSpin);

        // Rubber tire
        ctx.fillStyle = '#090D16';
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Colored rim stripe
        ctx.strokeStyle = rider.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.66, 0, Math.PI * 2);
        ctx.stroke();

        // Alloy spokes & disc brake hub
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 2;
        for (let i = 0; i < 5; i++) {
          const a = (i * Math.PI * 2) / 5;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
          ctx.stroke();
        }
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      // Rear & Front Spoked Wheels (pivot at 0,0)
      drawWheel(0, 0, 20);
      drawWheel(78, 0, 19);

      // Chrome Exhaust Pipe + Nitro Flame when holding throttle in sweet spot
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-20, -2);
      ctx.lineTo(14, -10);
      ctx.stroke();

      if (rider.crashedTimer <= 0 && rider.angle >= 22 && rider.angle <= 72) {
        const flameLen = 14 + Math.sin(elapsed * 42) * 5;
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.moveTo(-22, -2);
        ctx.lineTo(-22 - flameLen, -6);
        ctx.lineTo(-22 - flameLen * 0.65, 3);
        ctx.closePath();
        ctx.fill();
      }

      // Rear Swingarm & Telescopic Front Fork
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(28, -14);
      ctx.moveTo(78, 0);
      ctx.lineTo(54, -36);
      ctx.stroke();

      // Engine Block
      ctx.fillStyle = '#334155';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(18, -22, 26, 18, 5);
      ctx.fill();
      ctx.stroke();

      // Sculpted Fairing, Seat & Fuel Tank
      const bodyGrad = ctx.createLinearGradient(0, -40, 68, -14);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.28, rider.color);
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-10, -22);
      ctx.quadraticCurveTo(18, -30, 34, -36);
      ctx.quadraticCurveTo(54, -44, 68, -24);
      ctx.lineTo(44, -14);
      ctx.lineTo(10, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Articulated Stunt Rider (boots, knee, jacket, arms gripping bar, full-face helmet)
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Leg
      ctx.beginPath();
      ctx.moveTo(18, -26);
      ctx.lineTo(30, -14);
      ctx.lineTo(24, -2);
      ctx.stroke();

      // Torso jacket
      ctx.strokeStyle = rider.color;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(18, -28);
      ctx.lineTo(30, -50);
      ctx.stroke();

      // Arms reaching handlebars
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(30, -48);
      ctx.lineTo(48, -39);
      ctx.lineTo(54, -37);
      ctx.stroke();

      // Racing Helmet + Tinted Visor
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(34, -60, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = rider.color;
      ctx.beginPath();
      ctx.arc(34, -60, 10.5, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.fill();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(35, -63, 9.5, 6, 2);
      ctx.fill();

      ctx.restore();
    };

    const drawTiltArcMeter = (rider: RiderState, x: number, y: number) => {
      ctx.save();
      ctx.translate(x, y);

      // Background arc track
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 0, 26, -Math.PI * 0.55, 0.05);
      ctx.stroke();

      // Golden sweet-spot band (22..68 degrees)
      ctx.strokeStyle = '#4ADE80';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 26, (-68 * Math.PI) / 180, (-22 * Math.PI) / 180);
      ctx.stroke();

      // Danger red zone (> 72 deg)
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 26, (-92 * Math.PI) / 180, (-72 * Math.PI) / 180);
      ctx.stroke();

      // Current angle needle
      const needleRad = (-Math.max(0, Math.min(90, rider.angle)) * Math.PI) / 180;
      ctx.strokeStyle = rider.angle >= 22 && rider.angle <= 68 ? '#FDE047' : '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(needleRad) * 28, Math.sin(needleRad) * 28);
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '800 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(rider.angle)}°`, 0, 14);
      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...riders.map((r) => r.score));
      const winners = riders.filter((r) => r.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Wins Wheelie!` : 'Stunt Highway Draw!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (r: RiderState) => r.score === topScore;

      if (selectedMode === '2v2') {
        const teamA = riders
          .filter((r) => r.id === 1 || r.id === 3)
          .reduce((s, r) => s + r.score, 0);
        const teamB = riders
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
          headline = `2v2 Stunt Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const matchResult: MatchResult = {
        headline,
        subline: '40-Second Coastal Highway Wheelie Balance Showdown complete.',
        winningHumanIds,
        entries: riders.map((r) => ({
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

      if (countdownTimer > 0) {
        countdownTimer -= dt;
        const ceil = Math.ceil(countdownTimer);
        if (ceil !== lastCountdown && ceil > 0) {
          lastCountdown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('RIDE!');
          soundEngine.playCountdownTick(true);
          window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);

        riders.forEach((r, idx) => {
          const layout = getLaneLayout(idx);
          const bikeScreenX = 270;
          r.throttleCooldown = Math.max(0, r.throttleCooldown - dt);

          if (r.crashedTimer > 0) {
            r.crashedTimer = Math.max(0, r.crashedTimer - dt);
            r.speed = Math.max(95, r.speed - dt * 120);
            if (r.crashedTimer <= 0) {
              r.angle = 14;
              r.angVel = 0;
              r.speed = 210;
            }
          } else {
            let throttle = false;
            let lean = 0;

            if (r.isAi) {
              // Smart AI feathers throttle around 45°
              const target = 44 + Math.sin(elapsed * 2.1 + r.id) * 12;
              throttle = r.angle < target - r.angVel * 0.22;
              lean = r.angle > 58 ? 0.6 : r.angle < 28 ? -0.5 : 0;
            } else {
              const ctrl = readControls(r.id);
              throttle = ctrl.hold;
              lean = ctrl.steer;
            }

            // Rotational balance physics
            const gravityPull = -58 - r.angle * 0.22;
            const torque = throttle ? 128 : 0;
            const leanTorque = -lean * 42;
            r.angVel += (torque + gravityPull + leanTorque) * dt;
            r.angVel *= Math.pow(0.16, dt);
            r.angle += r.angVel * dt;

            if (throttle && r.throttleCooldown <= 0 && !r.isAi) {
              r.throttleCooldown = 0.28;
              soundEngine.playWheelieRev();
            }

            // Grounded front wheel clamp
            if (r.angle < 0) {
              r.angle = 0;
              r.angVel = Math.max(0, r.angVel);
            }

            // Loop-out crash if tilted past 82 degrees!
            if (r.angle > 82) {
              r.crashedTimer = 1.15;
              r.combo = 1;
              r.angle = 82;
              soundEngine.playBikeCrash();
              spawnBurst(bikeScreenX - 20, layout.roadY - 10, '#EF4444', 24);
              callouts.push({
                x: bikeScreenX + 20,
                y: layout.roadY - 52,
                text: 'FLIPPED!',
                color: '#FB7185',
                life: 0.9,
              });
            }

            // Ramp launch check
            for (const ramp of ramps) {
              const screenRampX = bikeScreenX + (ramp.worldX - r.distance);
              if (Math.abs(screenRampX - bikeScreenX) < 28 && r.airHeight <= 1 && r.airVy <= 0) {
                r.airVy = 215 + (r.angle >= 20 ? 55 : 0);
                r.score += 12;
                callouts.push({
                  x: bikeScreenX + 35,
                  y: layout.roadY - 62,
                  text: '+12 RAMP AIR!',
                  color: '#FDE047',
                  life: 0.85,
                });
                soundEngine.playPowerUp();
              }
            }

            // Vertical airtime physics
            if (r.airHeight > 0 || r.airVy > 0) {
              r.airHeight += r.airVy * dt;
              r.airVy -= 560 * dt;
              if (r.airHeight <= 0) {
                r.airHeight = 0;
                r.airVy = 0;
                spawnBurst(bikeScreenX, layout.roadY, '#CBD5E1', 8);
              }
            }

            // Sweet-spot wheelie scoring & speed
            const inSweetSpot = r.angle >= 22 && r.angle <= 68;
            if (inSweetSpot) {
              r.wheelieTime += dt;
              r.combo = Math.min(4, 1 + Math.floor(r.wheelieTime / 2.6));
              const targetSpd = 320 + r.combo * 32;
              r.speed += (targetSpd - r.speed) * Math.min(1, dt * 3.5);
              r.score += Math.round(dt * 26 * r.combo);
              if (r.angle > 58 && Math.random() < 0.45) {
                spawnBurst(bikeScreenX - 42, layout.roadY - 4, '#FDE047', 2);
              }
            } else {
              r.wheelieTime = Math.max(0, r.wheelieTime - dt * 1.4);
              r.combo = 1;
              const targetSpd = 215;
              r.speed += (targetSpd - r.speed) * Math.min(1, dt * 2.5);
            }
          }

          r.distance += r.speed * dt;
          r.wheelSpin += (r.speed * dt) / 18;
        });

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

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 320 * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 28 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#071026',
        mid: '#111827',
        bottom: '#090D16',
      });
      const vLeft = stage.visibleLeft - 20;
      const vTop = stage.visibleTop - 20;
      const vRight = stage.visibleRight + 20;
      const vBottom = stage.visibleBottom + 20;

      drawSkyAndHorizon(vLeft, vTop, vRight);

      const scale = total <= 2 ? 1.58 : total === 3 ? 1.24 : 1.02;

      // Bottom road apron extending down to bottom screen edge
      ctx.fillStyle = '#0B1120';
      ctx.fillRect(vLeft, ARENA_H - 90, vRight - vLeft, vBottom - (ARENA_H - 90));

      // Render each stunt lane full-bleed horizontally
      riders.forEach((r, idx) => {
        const { laneTop, laneH, roadY } = getLaneLayout(idx);
        const bikeScreenX = 275;

        // Lane backdrop & asphalt surface
        ctx.fillStyle = idx % 2 === 0 ? '#111827' : '#0F172A';
        ctx.fillRect(vLeft, laneTop, vRight - vLeft, laneH + 4);

        // Guardrail ribbon
        ctx.fillStyle = '#334155';
        ctx.fillRect(vLeft, laneTop + 3, vRight - vLeft, 7);
        ctx.fillStyle = r.color;
        ctx.fillRect(vLeft, laneTop + 3, vRight - vLeft, 2.5);

        // Asphalt surface strip
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(vLeft, roadY - 2, vRight - vLeft, laneH - (roadY - laneTop) + 4);

        // Scrolling dashed road markings
        const dashSpacing = 110;
        const offset = r.distance % dashSpacing;
        ctx.fillStyle = 'rgba(250, 204, 21, 0.58)';
        for (let x = Math.floor(vLeft / dashSpacing) * dashSpacing - dashSpacing; x < vRight + dashSpacing; x += dashSpacing) {
          ctx.fillRect(x - offset, roadY + 12, 48, 4);
        }

        // Ramps on this lane
        for (const ramp of ramps) {
          const sx = bikeScreenX + (ramp.worldX - r.distance);
          if (sx < vLeft - 140 || sx > vRight + 140) continue;
          ctx.fillStyle = '#F59E0B';
          ctx.strokeStyle = '#FEF08A';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(sx - 56, roadY);
          ctx.lineTo(sx + 56, roadY - 30 * scale);
          ctx.lineTo(sx + 56, roadY);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }

        drawStuntBike(r, bikeScreenX, roadY, scale);
        drawTiltArcMeter(r, 94, roadY - 24 * scale);

        // Lane Player Tag & Combo Multiplier
        ctx.save();
        ctx.font = '800 16px "Outfit", sans-serif';
        ctx.fillStyle = r.color;
        ctx.fillText(
          `${r.isAi ? 'AI' : `P${r.id}`} · ${r.score} PTS${r.combo > 1 ? ` · x${r.combo} WHEELIE!` : ''}`,
          154,
          laneTop + 32
        );
        ctx.restore();
      });

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 22px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 5;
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
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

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
    padHoldRef.current[slotId] = true;
    padOriginXRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padSteerRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginXRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    padSteerRef.current[slotId] = Math.abs(dx) > 8 ? Math.max(-1, Math.min(1, dx / 24)) : 0;
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padHoldRef.current[slotId] = false;
    padSteerRef.current[slotId] = 0;
    padOriginXRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudRiders.find((h) => h.id === slotId);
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
        aria-label={`${slot.label} throttle and balance wheelie`}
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
          <Gauge className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-1 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1">
          <Hand className="h-3.5 w-3.5" aria-hidden="true" />
          {pressed ? 'Revving!' : 'Wheelie!'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Wheelie"
        subtitle="Hold corner / Space to pop front wheel into the green 22°–68° arc · Feather to avoid flipping!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-sky-200 shadow-xs">
              <Timer className="h-3 w-3 text-sky-400" />
              {timeLeft}s
            </span>
            {hudRiders.map((r) => (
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
                {r.combo > 1 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(56,189,248,0.85)]">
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
          gameTitle="Wheelie"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Wheelie"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
