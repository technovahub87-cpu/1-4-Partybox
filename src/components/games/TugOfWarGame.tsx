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
    let lastTime = performance.now();

    soundEngine.playCountdownTick(false);

    const spawnPullSparks = (x: number, y: number, color: string, dir: number, count: number) => {
      for (let i = 0; i < count; i++) {
        particles.push({
          x,
          y: y + (Math.random() - 0.5) * 24,
          vx: dir * (70 + Math.random() * 170),
          vy: -40 - Math.random() * 120,
          color,
          life: 0.35 + Math.random() * 0.25,
          size: 3 + Math.random() * 3.5,
        });
      }
    };

    const drawTugger = (
      x: number,
      y: number,
      slotId: 1 | 2 | 3 | 4,
      facingRight: boolean,
      lean: number,
      isAi: boolean
    ) => {
      const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
      const dir = facingRight ? 1 : -1;
      const pullDir = -dir;
      const tilt = pullDir * (0.2 + lean * 0.3);

      ctx.save();
      ctx.translate(x, y);

      // Ground Shadow Ellipse
      ctx.fillStyle = 'rgba(0,0,0,0.52)';
      ctx.beginPath();
      ctx.ellipse(0, 66, 52, 15, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(1.72, 1.72);
      ctx.rotate(tilt);

      // Back Leg & Armored Boot
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-13 * dir - 5, 10, 12, 24, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(-15 * dir - 7, 29, 18, 10, 4);
      ctx.fill();
      ctx.stroke();

      // Front Braced Leg & Armored Boot
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(10 * dir - 5, 11, 12, 23, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = slot.hex;
      ctx.beginPath();
      ctx.roundRect(12 * dir - 6, 29, 19, 10, 4);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      // Muscular Sculpted Armored Torso
      const bodyGrad = ctx.createLinearGradient(-20, -20, 20, 18);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.28, slot.hex);
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-19, -19, 38, 33, 12);
      ctx.fill();
      ctx.stroke();

      // Chest Power Core Plate
      ctx.fillStyle = 'rgba(9,5,20,0.62)';
      ctx.beginPath();
      ctx.roundRect(-9, -10, 18, 13, 4);
      ctx.fill();
      ctx.fillStyle = lean > 0.25 ? '#FACC15' : '#38BDF8';
      ctx.beginPath();
      ctx.arc(0, -3.5, 3.6, 0, Math.PI * 2);
      ctx.fill();

      // Heavy Shoulder Pauldron
      ctx.fillStyle = slot.hex;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-6 * dir, -12, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Sculpted Gladiator Helmet + Glowing Visor
      const headGrad = ctx.createRadialGradient(-4, -38, 3, 0, -34, 17);
      headGrad.addColorStop(0, '#FFFFFF');
      headGrad.addColorStop(0.35, slot.hex);
      headGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = headGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, -34, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Helmet Crest Fin
      ctx.fillStyle = lean > 0.2 ? '#FACC15' : '#E2E8F0';
      ctx.beginPath();
      ctx.roundRect(-4, -54, 8, 8, 3);
      ctx.fill();

      // Helmet Visor
      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.roundRect(facingRight ? 1 : -14, -39, 13, 8.5, 4);
      ctx.fill();
      ctx.fillStyle = lean > 0.25 ? '#FACC15' : '#38BDF8';
      ctx.beginPath();
      ctx.roundRect(facingRight ? 4 : -11, -37, 7, 4.5, 2);
      ctx.fill();

      // Muscular Forearm + Heavy Gauntlet Gripping Rope
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(facingRight ? 3 : -27, -7, 24, 10, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = slot.hex;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(facingRight ? 26 : -26, -1, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      ctx.save();
      ctx.font = '900 17px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      const tagText = isAi ? 'AI' : slot.label;
      ctx.strokeText(tagText, x, y - 102);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tagText, x, y - 102);
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.035, (now - lastTime) / 1000);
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
          window.setTimeout(() => setCountdownText(''), 550);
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

        for (const sid of leftSlots) {
          const count = pendingPullsRef.current[sid] ?? 0;
          if (count > 0) {
            pendingPullsRef.current[sid] = 0;
            totalCounts[sid] += count;
            ropeVel -= count * 68 * boostMult;
            ropeVibration = Math.min(10, ropeVibration + count * 3.5);
            shake = Math.max(shake, surgeRemaining > 0 ? 6 : 2.5);
            soundEngine.playPull(surgeRemaining > 0);
            spawnPullSparks(
              ARENA_W / 2 + ropeOffset - 110,
              ARENA_H / 2 + 28,
              PLAYER_SLOTS.find((s) => s.id === sid)!.hex,
              -1,
              surgeRemaining > 0 ? 7 : 3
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
            spawnPullSparks(
              ARENA_W / 2 + ropeOffset + 110,
              ARENA_H / 2 + 28,
              PLAYER_SLOTS.find((s) => s.id === sid)!.hex,
              1,
              surgeRemaining > 0 ? 7 : 3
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
            spawnPullSparks(ARENA_W / 2 + ropeOffset + 110, ARENA_H / 2 + 28, '#2D8CFF', 1, 3);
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
            subline: 'Dragged opponents across the laser chasm!',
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
        pt.vy += 320 * dt;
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

      // Full-Bleed Crimson vs Cobalt Stadium Backdrops
      const leftBg = ctx.createLinearGradient(vLeft, vTop, ARENA_W / 2, vBottom);
      leftBg.addColorStop(0, '#4C0519');
      leftBg.addColorStop(0.55, '#881337');
      leftBg.addColorStop(1, '#1E0814');
      ctx.fillStyle = leftBg;
      ctx.fillRect(vLeft, vTop, ARENA_W / 2 - vLeft, vBottom - vTop);

      const rightBg = ctx.createLinearGradient(ARENA_W / 2, vTop, vRight, vBottom);
      rightBg.addColorStop(0, '#172554');
      rightBg.addColorStop(0.55, '#1E3A8A');
      rightBg.addColorStop(1, '#091026');
      ctx.fillStyle = rightBg;
      ctx.fillRect(ARENA_W / 2, vTop, vRight - ARENA_W / 2, vBottom - vTop);

      // Sweeping Stadium Overhead Floodlights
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

      // Stylized Stadium Tier Bleachers & Crowd Sparkles
      ctx.fillStyle = 'rgba(9, 11, 22, 0.45)';
      ctx.fillRect(vLeft, deckY - 190, vRight - vLeft, 190);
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

      // Heavy Textured Armored Battle Deck Platform extending to bottom edge
      const deckGrad = ctx.createLinearGradient(0, deckY, 0, vBottom);
      deckGrad.addColorStop(0, '#272448');
      deckGrad.addColorStop(0.22, '#15152C');
      deckGrad.addColorStop(1, '#070812');
      ctx.fillStyle = deckGrad;
      ctx.fillRect(vLeft, deckY, vRight - vLeft, vBottom - deckY);

      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(vLeft, deckY);
      ctx.lineTo(vRight, deckY);
      ctx.stroke();

      // Deck Steel Seam Plates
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
      ctx.fillRect(ARENA_W / 2 - 54, vTop, 108, vBottom - vTop);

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

      // Thick Braided Multi-Strand Taut Rope with Vibration & Strain Pulses
      const ropeY = deckY - 64;
      const vibY = (Math.random() - 0.5) * ropeVibration;
      const ropeLeftX = ARENA_W / 2 + ropeOffset - 350;
      const ropeRightX = ARENA_W / 2 + ropeOffset + 350;

      ctx.strokeStyle = 'rgba(0,0,0,0.52)';
      ctx.lineWidth = 22;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ropeLeftX, ropeY + 14);
      ctx.quadraticCurveTo(ARENA_W / 2 + ropeOffset, ropeY + 14 + vibY, ropeRightX, ropeY + 14);
      ctx.stroke();

      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 20;
      ctx.beginPath();
      ctx.moveTo(ropeLeftX, ropeY);
      ctx.quadraticCurveTo(ARENA_W / 2 + ropeOffset, ropeY + vibY, ropeRightX, ropeY);
      ctx.stroke();

      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 13;
      ctx.beginPath();
      ctx.moveTo(ropeLeftX, ropeY);
      ctx.quadraticCurveTo(ARENA_W / 2 + ropeOffset, ropeY + vibY, ropeRightX, ropeY);
      ctx.stroke();

      // Diagonal Twist Weave Strands
      ctx.strokeStyle = surgeRemaining > 0 ? '#FFFFFF' : '#FEF08A';
      ctx.lineWidth = 6;
      ctx.setLineDash([12, 12]);
      ctx.lineDashOffset = -ropePulseWave * 6;
      ctx.beginPath();
      ctx.moveTo(ropeLeftX, ropeY);
      ctx.quadraticCurveTo(ARENA_W / 2 + ropeOffset, ropeY + vibY, ropeRightX, ropeY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Center Metallic Rope Clamp + Fluttering Pennant Flag
      const flagX = ARENA_W / 2 + ropeOffset;
      const flagY = ropeY + vibY * 0.5;
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(flagX - 10, flagY - 12, 20, 24, 5);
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
        drawTugger(
          flagX - 135 - idx * 96,
          ropeY + 18,
          sid,
          true,
          leanRef.current[sid] ?? 0,
          false
        );
      });

      rightSlots.forEach((sid, idx) => {
        drawTugger(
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
        ctx.globalAlpha = Math.max(0, pt.life * 2);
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
          renderPullCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2', '◀')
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
