import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

interface TugParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
  isDust?: boolean;
}

const ARENA_W = 860;
const ARENA_H = 700;
const WIN_OFFSET = 210;

export const TugOfWarGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [countdownText, setCountdownText] = useState('3');
  const [surgeActive, setSurgeActive] = useState(false);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});
  const [pullCounts, setPullCounts] = useState<Record<number, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const pendingPullsRef = useRef<Record<number, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });
  const leanRef = useRef<Record<number, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });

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
    setSurgeActive(false);
    setPullCounts({ 1: 0, 2: 0, 3: 0, 4: 0 });
    pendingPullsRef.current = { 1: 0, 2: 0, 3: 0, 4: 0 };
    setMatchSeed((s) => s + 1);
  }, []);

  const leftSlots = React.useMemo<Array<1 | 3>>(
    () => (playerCount >= 3 ? [1, 3] : [1]),
    [playerCount]
  );
  const rightSlots = React.useMemo<Array<2 | 4>>(
    () => (playerCount === 4 ? [2, 4] : [2]),
    [playerCount]
  );
  const rightIsAi = playerCount === 1;
  const rightMultiplier = playerCount === 3 ? 1.65 : 1;

  const registerPull = useCallback((slotId: 1 | 2 | 3 | 4) => {
    if (isPausedRef.current || resultRef.current) return;
    pendingPullsRef.current[slotId] = (pendingPullsRef.current[slotId] ?? 0) + 1;
    leanRef.current[slotId] = 1;
    setPullCounts((prev) => ({ ...prev, [slotId]: (prev[slotId] ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const particles: TugParticle[] = [];
    const totalCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    let ropeOffset = 0;
    let ropeVel = 0;
    let ropeVibration = 0;
    let ropePulseWave = 0;
    let countdown = 2.4;
    let lastCountInt = 3;
    let surgeTimer = 3.2;
    let surgeRemaining = 0;
    let aiAcc = 0;
    let shake = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const darkColors: Record<number, string> = {
      1: '#881337',
      2: '#1E3A8A',
      3: '#14532D',
      4: '#854D0E',
    };

    soundEngine.playCountdownTick(false);

    const spawnPullEffects = (
      ropeSparkX: number,
      bootX: number,
      deckGroundY: number,
      color: string,
      dir: number,
      count: number
    ) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 82) particles.shift();
        particles.push({
          x: ropeSparkX,
          y: deckGroundY - 64 + (Math.random() - 0.5) * 20,
          vx: dir * (75 + Math.random() * 175),
          vy: -45 - Math.random() * 115,
          color,
          life: 0.36 + Math.random() * 0.24,
          size: 3 + Math.random() * 3.5,
        });
      }
      // Boot chalk/dust clouds kicking behind sliding heels
      for (let d = 0; d < 2; d++) {
        if (particles.length >= 82) particles.shift();
        particles.push({
          x: bootX + (Math.random() - 0.5) * 26,
          y: deckGroundY - 6,
          vx: dir * (35 + Math.random() * 65),
          vy: -18 - Math.random() * 42,
          color: '#E2E8F0',
          life: 0.48 + Math.random() * 0.22,
          size: 8 + Math.random() * 9,
          isDust: true,
        });
      }
    };

    const drawMuscularAthlete = (
      x: number,
      y: number,
      slotId: 1 | 2 | 3 | 4,
      facingRight: boolean,
      lean: number,
      isAi: boolean
    ) => {
      const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
      const dark = darkColors[slotId];
      const dir = facingRight ? 1 : -1;
      const pullDir = -dir;
      const tilt = pullDir * (0.22 + lean * 0.28);

      ctx.save();
      ctx.translate(x, y);

      // Ground Contact Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.52)';
      ctx.beginPath();
      ctx.ellipse(0, 68, 56, 15, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(1.88 * dir, 1.88);
      ctx.rotate(dir * tilt);

      // Back Braced Quad & Muscular Calf
      ctx.fillStyle = '#D97757';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-8, 10);
      ctx.quadraticCurveTo(-22, 18, -22, 33);
      ctx.lineTo(-10, 34);
      ctx.quadraticCurveTo(-8, 22, -1, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Back Athletic Cleat Boot
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.moveTo(-24, 32);
      ctx.quadraticCurveTo(-18, 29, -8, 33);
      ctx.quadraticCurveTo(-5, 40, -14, 41);
      ctx.lineTo(-27, 41);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Back Muscular Triceps/Arm Reaching to Rope
      const skinGrad = ctx.createLinearGradient(-14, -22, 22, 12);
      skinGrad.addColorStop(0, '#FDBA9A');
      skinGrad.addColorStop(0.55, '#E0926B');
      skinGrad.addColorStop(1, '#9A4D2E');

      ctx.fillStyle = skinGrad;
      ctx.beginPath();
      ctx.moveTo(4, -14);
      ctx.quadraticCurveTo(16, -15, 29, -4);
      ctx.lineTo(25, 4);
      ctx.quadraticCurveTo(13, -4, 1, -6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Front Dug-In Leg (Thick Quad + Shorts)
      ctx.fillStyle = skinGrad;
      ctx.beginPath();
      ctx.moveTo(4, 10);
      ctx.quadraticCurveTo(18, 17, 23, 33);
      ctx.lineTo(11, 34);
      ctx.quadraticCurveTo(7, 22, -3, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Front Athletic Cleat Boot with Colored Trim
      ctx.fillStyle = slot.hex;
      ctx.beginPath();
      ctx.moveTo(9, 32);
      ctx.quadraticCurveTo(20, 29, 28, 34);
      ctx.quadraticCurveTo(29, 41, 20, 41);
      ctx.lineTo(8, 41);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Athletic Shorts
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(-12, 3);
      ctx.lineTo(12, 3);
      ctx.lineTo(15, 17);
      ctx.quadraticCurveTo(2, 19, -1, 14);
      ctx.quadraticCurveTo(-7, 19, -15, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Broad V-Tapered Muscular Torso & Athletic Singlet
      const singletGrad = ctx.createLinearGradient(-18, -24, 18, 8);
      singletGrad.addColorStop(0, '#FFFFFF');
      singletGrad.addColorStop(0.28, slot.hex);
      singletGrad.addColorStop(1, dark);
      ctx.fillStyle = singletGrad;
      ctx.beginPath();
      ctx.moveTo(-18, -21);
      ctx.quadraticCurveTo(0, -25, 16, -20);
      ctx.quadraticCurveTo(19, -6, 12, 6);
      ctx.lineTo(-12, 6);
      ctx.quadraticCurveTo(-19, -8, -18, -21);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Pectoral & Core Definition Highlight
      ctx.strokeStyle = 'rgba(9, 13, 22, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-9, -11);
      ctx.quadraticCurveTo(-2, -8, 2, -11);
      ctx.moveTo(3, -11);
      ctx.quadraticCurveTo(8, -8, 13, -11);
      ctx.stroke();

      // Sculpted Shoulder Deltoid & Flexing Bicep Arm
      ctx.fillStyle = skinGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(-8, -16, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-11, -11);
      ctx.quadraticCurveTo(-2, 4, 10, 1);
      ctx.quadraticCurveTo(19, -1, 25, -5);
      ctx.lineTo(22, 4);
      ctx.quadraticCurveTo(9, 11, -4, 7);
      ctx.quadraticCurveTo(-15, 2, -16, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Taped Athlete Knuckles Gripping the Rope
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.ellipse(26, -2, 6.2, 5.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Determined Athlete Head + Fluttering Headband
      ctx.fillStyle = skinGrad;
      ctx.beginPath();
      ctx.arc(0, -33, 13.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Athletic Headband + Trailing Ribbons
      ctx.fillStyle = slot.hex;
      ctx.beginPath();
      ctx.moveTo(-13.5, -36);
      ctx.quadraticCurveTo(0, -40, 13.5, -36);
      ctx.lineTo(13, -31);
      ctx.quadraticCurveTo(0, -34, -13, -31);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const wave = Math.sin(ropePulseWave * 1.4) * (2 + lean * 3);
      ctx.beginPath();
      ctx.moveTo(-13, -34);
      ctx.quadraticCurveTo(-24, -38 + wave, -31, -33 + wave);
      ctx.lineTo(-28, -28 + wave);
      ctx.quadraticCurveTo(-20, -32, -13, -31);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gritty Brow, Focused Eye & Grit Teeth
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(4, -31);
      ctx.lineTo(11, -28);
      ctx.stroke();

      ctx.fillStyle = '#090D16';
      ctx.beginPath();
      ctx.arc(8, -26, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(4, -22);
      ctx.quadraticCurveTo(7.5, -23, 10.5, -21.5);
      ctx.quadraticCurveTo(10.5, -18.8, 7.5, -18.5);
      ctx.quadraticCurveTo(4, -18.8, 4, -22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      ctx.save();
      ctx.font = '900 17px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      const tagText = isAi ? 'AI' : slot.label;
      ctx.strokeText(tagText, x, y - 110);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tagText, x, y - 110);
      ctx.restore();
    };

    const drawBraidedRope = (leftX: number, rightX: number, centerX: number, ropeY: number, vibY: number) => {
      const quadY = (t: number) => {
        const omt = 1 - t;
        return omt * omt * ropeY + 2 * omt * t * (ropeY + vibY) + t * t * ropeY;
      };

      // Tension Glow Aura behind rope proportional to speed & Power Surge
      const tensionIntensity = Math.min(1, Math.abs(ropeVel) / 220 + (surgeRemaining > 0 ? 0.5 : 0));
      if (tensionIntensity > 0.08) {
        ctx.save();
        ctx.strokeStyle = surgeRemaining > 0
          ? `rgba(250, 204, 21, ${0.35 + tensionIntensity * 0.4})`
          : `rgba(56, 189, 248, ${tensionIntensity * 0.45})`;
        ctx.lineWidth = 28 + tensionIntensity * 12;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(leftX, ropeY);
        ctx.quadraticCurveTo(centerX, ropeY + vibY, rightX, ropeY);
        ctx.stroke();
        ctx.restore();
      }

      // Drop shadow on deck
      ctx.strokeStyle = 'rgba(0,0,0,0.48)';
      ctx.lineWidth = 20;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(leftX, ropeY + 15);
      ctx.quadraticCurveTo(centerX, ropeY + 15 + vibY, rightX, ropeY + 15);
      ctx.stroke();

      // Core dark ink rope silhouette
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 21;
      ctx.beginPath();
      ctx.moveTo(leftX, ropeY);
      ctx.quadraticCurveTo(centerX, ropeY + vibY, rightX, ropeY);
      ctx.stroke();

      // Base warm hemp fiber body
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.moveTo(leftX, ropeY);
      ctx.quadraticCurveTo(centerX, ropeY + vibY, rightX, ropeY);
      ctx.stroke();

      // Two sinusoidal interwoven twisted strands
      const steps = 64;
      const drawStrand = (phase: number, color: string, width: number) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const sx = leftX + (rightX - leftX) * t;
          const baseSy = quadY(t);
          const sy = baseSy + Math.sin(t * Math.PI * 22 + phase) * 4.4;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      };

      drawStrand(0, '#F59E0B', 6.5);
      drawStrand(Math.PI, surgeRemaining > 0 ? '#FEF08A' : '#FDE68A', 5.2);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      ropePulseWave += dt * 7;

      if (countdown > 0) {
        countdown -= dt;
        const ceil = Math.ceil(countdown);
        if (ceil !== lastCountInt && ceil > 0) {
          lastCountInt = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdown <= 0) {
          setCountdownText('PULL!');
          soundEngine.playCountdownTick(true);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        if (surgeRemaining > 0) {
          surgeRemaining -= dt;
          if (surgeRemaining <= 0) setSurgeActive(false);
        } else {
          surgeTimer -= dt;
          if (surgeTimer <= 0) {
            surgeRemaining = 1.5;
            surgeTimer = 4.2;
            setSurgeActive(true);
            soundEngine.playDash();
          }
        }

        const boostMult = surgeRemaining > 0 ? 1.85 : 1;
        const deckY = ARENA_H * 0.5 + 80;

        for (const sid of leftSlots) {
          const count = pendingPullsRef.current[sid] ?? 0;
          if (count > 0) {
            pendingPullsRef.current[sid] = 0;
            totalCounts[sid] += count;
            ropeVel -= count * 68 * boostMult;
            ropeVibration = Math.min(10, ropeVibration + count * 3.5);
            shake = Math.max(shake, surgeRemaining > 0 ? 6 : 2.5);
            soundEngine.playPull(surgeRemaining > 0);
            spawnPullEffects(
              ARENA_W / 2 + ropeOffset - 105,
              ARENA_W / 2 + ropeOffset - 155,
              deckY,
              PLAYER_SLOTS.find((s) => s.id === sid)!.hex,
              -1,
              surgeRemaining > 0 ? 6 : 3
            );
          }
        }

        for (const sid of rightSlots) {
          if (rightIsAi) continue;
          const count = pendingPullsRef.current[sid] ?? 0;
          if (count > 0) {
            pendingPullsRef.current[sid] = 0;
            totalCounts[sid] += count;
            ropeVel += count * 68 * rightMultiplier * boostMult;
            ropeVibration = Math.min(10, ropeVibration + count * 3.5);
            shake = Math.max(shake, surgeRemaining > 0 ? 6 : 2.5);
            soundEngine.playPull(surgeRemaining > 0);
            spawnPullEffects(
              ARENA_W / 2 + ropeOffset + 105,
              ARENA_W / 2 + ropeOffset + 155,
              deckY,
              PLAYER_SLOTS.find((s) => s.id === sid)!.hex,
              1,
              surgeRemaining > 0 ? 6 : 3
            );
          }
        }

        if (rightIsAi) {
          const aiRate = surgeRemaining > 0 ? 5.9 : 4.5;
          aiAcc += dt * aiRate;
          if (aiAcc >= 1) {
            aiAcc -= 1;
            totalCounts[2] += 1;
            leanRef.current[2] = 1;
            ropeVel += 66 * boostMult;
            ropeVibration = Math.min(10, ropeVibration + 2.6);
            spawnPullEffects(
              ARENA_W / 2 + ropeOffset + 105,
              ARENA_W / 2 + ropeOffset + 155,
              deckY,
              '#2D8CFF',
              1,
              3
            );
          }
        }

        ropeOffset += ropeVel * dt;
        ropeVel *= Math.pow(0.06, dt);
        ropeVibration *= Math.pow(0.05, dt);

        for (const k of [1, 2, 3, 4]) {
          leanRef.current[k] = Math.max(0, (leanRef.current[k] ?? 0) - dt * 4.5);
        }

        if (Math.abs(ropeOffset) >= WIN_OFFSET) {
          finished = true;
          const leftWon = ropeOffset <= -WIN_OFFSET;
          const winningHumanIds = leftWon
            ? leftSlots
            : rightIsAi
              ? []
              : rightSlots;

          const entries = [
            ...leftSlots.map((id) => {
              const sl = PLAYER_SLOTS.find((s) => s.id === id)!;
              return {
                slotId: id,
                name: `${sl.label} ${sl.colorName} (Left)`,
                isAi: false,
                colorHex: sl.hex,
                scoreLabel: `${totalCounts[id]} Pulls`,
                numericScore: (leftWon ? 1000 : 0) + totalCounts[id],
                isWinner: leftWon,
              };
            }),
            ...rightSlots.map((id) => {
              const sl = PLAYER_SLOTS.find((s) => s.id === id)!;
              const isAi = rightIsAi && id === 2;
              return {
                slotId: id,
                name: isAi ? 'AI Challenger (Right)' : `${sl.label} ${sl.colorName} (Right)`,
                isAi,
                colorHex: sl.hex,
                scoreLabel: `${totalCounts[id]} Pulls`,
                numericScore: (!leftWon ? 1000 : 0) + totalCounts[id],
                isWinner: !leftWon,
              };
            }),
          ];

          const matchResult: MatchResult = {
            headline: leftWon
              ? playerCount >= 3
                ? 'Left Team (P1 + P3) Wins!'
                : 'P1 Red Wins!'
              : rightIsAi
                ? 'AI Wins the Tug!'
                : playerCount === 4
                  ? 'Right Team (P2 + P4) Wins!'
                  : 'P2 Blue Wins!',
            subline: 'Dragged opponents across the arena chasm!',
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
        if (!pt.isDust) pt.vy += 320 * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }

      shake *= Math.pow(0.02, dt);

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#180B1E',
        mid: '#150F2B',
        bottom: '#080B14',
      });

      ctx.save();
      if (shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      const vLeft = stage.visibleLeft - 20;
      const vTop = stage.visibleTop - 20;
      const vRight = stage.visibleRight + 20;
      const vBottom = stage.visibleBottom + 20;
      const deckY = ARENA_H * 0.5 + 80;

      const traceQuadPoly = (x: number, y: number, w: number, h: number) => {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y);
        ctx.lineTo(x + w, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
      };

      const leftBg = ctx.createLinearGradient(vLeft, vTop, ARENA_W / 2, vBottom);
      leftBg.addColorStop(0, '#4C0519');
      leftBg.addColorStop(0.55, '#881337');
      leftBg.addColorStop(1, '#1E0814');
      ctx.fillStyle = leftBg;
      traceQuadPoly(vLeft, vTop, ARENA_W / 2 - vLeft, vBottom - vTop);
      ctx.fill();

      const rightBg = ctx.createLinearGradient(ARENA_W / 2, vTop, vRight, vBottom);
      rightBg.addColorStop(0, '#172554');
      rightBg.addColorStop(0.55, '#1E3A8A');
      rightBg.addColorStop(1, '#091026');
      ctx.fillStyle = rightBg;
      traceQuadPoly(ARENA_W / 2, vTop, vRight - ARENA_W / 2, vBottom - vTop);
      ctx.fill();

      for (const beamX of [170, 430, 690]) {
        const beamGrad = ctx.createLinearGradient(beamX, vTop, beamX, deckY);
        beamGrad.addColorStop(0, 'rgba(255,255,255,0.14)');
        beamGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(beamX - 24, vTop);
        ctx.lineTo(beamX + 24, vTop);
        ctx.lineTo(beamX + 125, deckY);
        ctx.lineTo(beamX - 125, deckY);
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(9, 11, 22, 0.45)';
      traceQuadPoly(vLeft, deckY - 190, vRight - vLeft, 190);
      ctx.fill();
      for (let gx = Math.floor(vLeft / 34) * 34; gx < vRight; gx += 34) {
        for (let row = 0; row < 4; row++) {
          const gy = deckY - 165 + row * 30;
          const isLeft = gx < ARENA_W / 2;
          ctx.fillStyle = isLeft ? 'rgba(251, 113, 133, 0.24)' : 'rgba(96, 165, 250, 0.24)';
          ctx.beginPath();
          ctx.arc(gx + (row % 2) * 14, gy, 6.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const deckGrad = ctx.createLinearGradient(0, deckY, 0, vBottom);
      deckGrad.addColorStop(0, '#272448');
      deckGrad.addColorStop(0.22, '#15152C');
      deckGrad.addColorStop(1, '#070812');
      ctx.fillStyle = deckGrad;
      traceQuadPoly(vLeft, deckY, vRight - vLeft, vBottom - deckY);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(vLeft, deckY);
      ctx.lineTo(vRight, deckY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 2;
      for (let px = Math.floor(vLeft / 86) * 86; px < vRight; px += 86) {
        ctx.beginPath();
        ctx.moveTo(px, deckY);
        ctx.lineTo(px - 28, vBottom);
        ctx.stroke();
      }

      const chasmGrad = ctx.createLinearGradient(ARENA_W / 2 - 54, 0, ARENA_W / 2 + 54, 0);
      chasmGrad.addColorStop(0, 'rgba(9,5,20,0)');
      chasmGrad.addColorStop(0.5, surgeRemaining > 0 ? 'rgba(250,204,21,0.42)' : 'rgba(56,189,248,0.28)');
      chasmGrad.addColorStop(1, 'rgba(9,5,20,0)');
      ctx.fillStyle = chasmGrad;
      traceQuadPoly(ARENA_W / 2 - 54, vTop, 108, vBottom - vTop);
      ctx.fill();

      ctx.strokeStyle = 'rgba(255, 59, 92, 0.72)';
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(ARENA_W / 2 - WIN_OFFSET, deckY - 210);
      ctx.lineTo(ARENA_W / 2 - WIN_OFFSET, deckY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(45, 140, 255, 0.72)';
      ctx.beginPath();
      ctx.moveTo(ARENA_W / 2 + WIN_OFFSET, deckY - 210);
      ctx.lineTo(ARENA_W / 2 + WIN_OFFSET, deckY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = surgeRemaining > 0 ? '#FACC15' : '#38BDF8';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(ARENA_W / 2, vTop + 16);
      ctx.lineTo(ARENA_W / 2, vBottom - 16);
      ctx.stroke();

      const ropeY = deckY - 64;
      const vibY = (Math.random() - 0.5) * ropeVibration;
      const flagX = ARENA_W / 2 + ropeOffset;
      const ropeLeftX = flagX - 350;
      const ropeRightX = flagX + 350;

      drawBraidedRope(ropeLeftX, ropeRightX, flagX, ropeY, vibY);

      const flagY = ropeY + vibY * 0.5;
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(flagX - 6, flagY - 12);
      ctx.quadraticCurveTo(flagX, flagY - 14, flagX + 6, flagY - 12);
      ctx.quadraticCurveTo(flagX + 12, flagY, flagX + 6, flagY + 12);
      ctx.quadraticCurveTo(flagX, flagY + 14, flagX - 6, flagY + 12);
      ctx.quadraticCurveTo(flagX - 12, flagY, flagX - 6, flagY - 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FF3B5C';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(flagX, flagY + 8);
      ctx.lineTo(flagX, flagY + 62);
      ctx.lineTo(flagX + (ropeVel >= 0 ? 32 : -32), flagY + 40);
      ctx.lineTo(flagX, flagY + 18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      leftSlots.forEach((sid, idx) => {
        drawMuscularAthlete(
          flagX - 135 - idx * 96,
          ropeY + 18,
          sid,
          true,
          leanRef.current[sid] ?? 0,
          false
        );
      });

      rightSlots.forEach((sid, idx) => {
        drawMuscularAthlete(
          flagX + 135 + idx * 96,
          ropeY + 18,
          sid,
          false,
          leanRef.current[sid] ?? 0,
          rightIsAi && sid === 2
        );
      });

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = pt.isDust ? Math.max(0, pt.life * 0.85) : Math.max(0, pt.life * 2);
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
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
    };
  }, [matchSeed, playerCount, leftSlots, rightSlots, rightIsAi, rightMultiplier, onMatchComplete]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'escape' || k === 'p') {
        togglePause();
        return;
      }
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();

      if (['w', 'a', 's', 'd', ' '].includes(k)) {
        registerPull(1);
      } else if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'enter'].includes(k) && !rightIsAi) {
        registerPull(2);
      } else if (['i', 'j', 'k', 'l', 'u'].includes(k) && playerCount >= 3) {
        registerPull(3);
      } else if (['t', 'f', 'g', 'h', 'r'].includes(k) && playerCount === 4) {
        registerPull(4);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playerCount, rightIsAi, registerPull, togglePause]);

  const renderPullCorner = (slotId: 1 | 2 | 3 | 4, posClass: string, labelSide: string) => {
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const isAi = rightIsAi && slotId === 2;
    if (isAi) return null;
    if (slotId === 3 && playerCount < 3) return null;
    if (slotId === 4 && playerCount < 4) return null;

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          soundEngine.unlockNow();
          setPressedPads((p) => ({ ...p, [slotId]: true }));
          registerPull(slotId);
        }}
        onPointerUp={() => setPressedPads((p) => ({ ...p, [slotId]: false }))}
        onPointerCancel={() => setPressedPads((p) => ({ ...p, [slotId]: false }))}
        onPointerLeave={() => setPressedPads((p) => ({ ...p, [slotId]: false }))}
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
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="text-sm sm:text-base font-extrabold leading-none">
          {slot.label} {labelSide}
        </div>
        <div className="mt-1 font-mono text-xs sm:text-sm tabular-nums opacity-95">
          {pullCounts[slotId] ?? 0}
        </div>
        <div className="mt-0.5 text-[10px] sm:text-[11px] font-bold tracking-wide opacity-90">PULL</div>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Tug of War"
        subtitle={
          playerCount === 3
            ? '2v1 Balanced: P1+P3 vs Anchor P2 (1.65x)'
            : playerCount === 4
              ? '2v2 Squad Battle: Left (P1+P3) vs Right (P2+P4)'
              : 'Mash fast to pull rivals across the laser chasm'
        }
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          surgeActive ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-3 py-1 font-display text-xs sm:text-sm font-extrabold text-slate-950 shadow-[0_0_20px_rgba(250,204,21,0.75)] animate-pulse">
              <Zap className="h-4 w-4 fill-current" aria-hidden="true" />
              <span>POWER SURGE x2!</span>
            </span>
          ) : (
            <span className="rounded-full border border-stone-900/12 bg-white px-3 py-0.5 text-xs font-extrabold text-[#141824] shadow-xs">
              {playerCount >= 3 ? 'Left vs Right Squad' : '1v1 Rope Clash'}
            </span>
          )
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
          renderPullCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2', '◀')
        ) : playerCount === 2 ? (
          <>
            {renderPullCorner(1, 'absolute bottom-2.5 left-2.5', '◀')}
            {renderPullCorner(2, 'absolute top-2.5 right-2.5', '▶')}
          </>
        ) : (
          <>
            {renderPullCorner(1, 'absolute bottom-2.5 left-2.5', '◀')}
            {renderPullCorner(2, 'absolute bottom-2.5 right-2.5', '▶')}
            {renderPullCorner(3, 'absolute top-2.5 left-2.5', '◀')}
            {renderPullCorner(4, 'absolute top-2.5 right-2.5', '▶')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Tug of War"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Tug of War"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
