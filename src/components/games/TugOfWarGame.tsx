import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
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
const ARENA_H = 440;
const WIN_OFFSET = 225;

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
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.ellipse(0, 39, 30, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(tilt);

      // Back Leg & Armored Boot
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-12 * dir - 5, 10, 11, 23, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(-14 * dir - 7, 29, 17, 9, 4);
      ctx.fill();
      ctx.stroke();

      // Front Braced Leg & Armored Boot
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.roundRect(9 * dir - 5, 11, 11, 22, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = slot.hex;
      ctx.beginPath();
      ctx.roundRect(11 * dir - 6, 29, 18, 9, 4);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      // Sculpted Armored Torso
      const bodyGrad = ctx.createLinearGradient(-17, -18, 17, 18);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.28, slot.hex);
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-16, -17, 32, 31, 11);
      ctx.fill();
      ctx.stroke();

      // Chest Power Plate
      ctx.fillStyle = 'rgba(9,5,20,0.55)';
      ctx.beginPath();
      ctx.roundRect(-8, -9, 16, 12, 4);
      ctx.fill();
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(0, -3, 3, 0, Math.PI * 2);
      ctx.fill();

      // Shoulder Pauldron
      ctx.fillStyle = slot.hex;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(-4 * dir, -10, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Sculpted Helmet Head + Glowing Visor
      const headGrad = ctx.createRadialGradient(-4, -36, 3, 0, -32, 16);
      headGrad.addColorStop(0, '#FFFFFF');
      headGrad.addColorStop(0.35, slot.hex);
      headGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = headGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -32, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Helmet Visor
      ctx.fillStyle = '#090514';
      ctx.beginPath();
      ctx.roundRect(facingRight ? 1 : -13, -37, 12, 8, 4);
      ctx.fill();
      ctx.fillStyle = lean > 0.25 ? '#FACC15' : '#38BDF8';
      ctx.beginPath();
      ctx.roundRect(facingRight ? 4 : -10, -35, 6, 4, 2);
      ctx.fill();

      // Sculpted Forearm + Gloved Hand Gripping Rope
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(facingRight ? 2 : -24, -6, 22, 9, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = slot.hex;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(facingRight ? 24 : -24, -1, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      ctx.save();
      ctx.font = '800 12px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = 'rgba(0,0,0,0.85)';
      ctx.shadowBlur = 4;
      ctx.fillText(isAi ? 'AI' : slot.label, x, y - 58);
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

      ctx.clearRect(0, 0, ARENA_W, ARENA_H);
      ctx.save();
      if (shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      const leftBg = ctx.createLinearGradient(0, 0, ARENA_W / 2, ARENA_H);
      leftBg.addColorStop(0, '#7C2D12');
      leftBg.addColorStop(1, '#2D0916');
      ctx.fillStyle = leftBg;
      ctx.fillRect(0, 0, ARENA_W / 2, ARENA_H);

      const rightBg = ctx.createLinearGradient(ARENA_W / 2, 0, ARENA_W, ARENA_H);
      rightBg.addColorStop(0, '#12123A');
      rightBg.addColorStop(1, '#1E3A8A');
      ctx.fillStyle = rightBg;
      ctx.fillRect(ARENA_W / 2, 0, ARENA_W / 2, ARENA_H);

      // Textured Metal Deck Platform
      const deckGrad = ctx.createLinearGradient(0, ARENA_H / 2 + 52, 0, ARENA_H);
      deckGrad.addColorStop(0, '#1E1B4B');
      deckGrad.addColorStop(1, '#090514');
      ctx.fillStyle = deckGrad;
      ctx.fillRect(0, ARENA_H / 2 + 52, ARENA_W, ARENA_H);

      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, ARENA_H / 2 + 52);
      ctx.lineTo(ARENA_W, ARENA_H / 2 + 52);
      ctx.stroke();

      const chasmGrad = ctx.createLinearGradient(ARENA_W / 2 - 42, 0, ARENA_W / 2 + 42, 0);
      chasmGrad.addColorStop(0, 'rgba(9,5,20,0)');
      chasmGrad.addColorStop(0.5, surgeRemaining > 0 ? 'rgba(250,204,21,0.35)' : 'rgba(56,189,248,0.22)');
      chasmGrad.addColorStop(1, 'rgba(9,5,20,0)');
      ctx.fillStyle = chasmGrad;
      ctx.fillRect(ARENA_W / 2 - 42, 0, 84, ARENA_H);

      ctx.strokeStyle = 'rgba(255, 59, 92, 0.55)';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(ARENA_W / 2 - WIN_OFFSET, 40);
      ctx.lineTo(ARENA_W / 2 - WIN_OFFSET, ARENA_H / 2 + 52);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(45, 140, 255, 0.55)';
      ctx.beginPath();
      ctx.moveTo(ARENA_W / 2 + WIN_OFFSET, 40);
      ctx.lineTo(ARENA_W / 2 + WIN_OFFSET, ARENA_H / 2 + 52);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = surgeRemaining > 0 ? '#FACC15' : '#38BDF8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ARENA_W / 2, 24);
      ctx.lineTo(ARENA_W / 2, ARENA_H - 24);
      ctx.stroke();

      // Braided Multi-Strand Taut Rope with Vibration & Strain Pulses
      const ropeY = ARENA_H / 2 + 12;
      const vibY = (Math.random() - 0.5) * ropeVibration;
      const ropeLeftX = ARENA_W / 2 + ropeOffset - 310;
      const ropeRightX = ARENA_W / 2 + ropeOffset + 310;

      ctx.strokeStyle = 'rgba(0,0,0,0.48)';
      ctx.lineWidth = 15;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ropeLeftX, ropeY + 11);
      ctx.quadraticCurveTo(ARENA_W / 2 + ropeOffset, ropeY + 11 + vibY, ropeRightX, ropeY + 11);
      ctx.stroke();

      ctx.strokeStyle = '#92400E';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(ropeLeftX, ropeY);
      ctx.quadraticCurveTo(ARENA_W / 2 + ropeOffset, ropeY + vibY, ropeRightX, ropeY);
      ctx.stroke();

      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(ropeLeftX, ropeY);
      ctx.quadraticCurveTo(ARENA_W / 2 + ropeOffset, ropeY + vibY, ropeRightX, ropeY);
      ctx.stroke();

      // Diagonal Twist Weave Strands
      ctx.strokeStyle = surgeRemaining > 0 ? '#FFFFFF' : '#FEF08A';
      ctx.lineWidth = 4.5;
      ctx.setLineDash([10, 10]);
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
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(flagX - 7, flagY - 9, 14, 18, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FF3B5C';
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(flagX, flagY + 6);
      ctx.lineTo(flagX, flagY + 46);
      ctx.lineTo(flagX + (ropeVel >= 0 ? 24 : -24), flagY + 30);
      ctx.lineTo(flagX, flagY + 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      leftSlots.forEach((sid, idx) => {
        drawTugger(
          flagX - 115 - idx * 64,
          ropeY + 14,
          sid,
          true,
          leanRef.current[sid] ?? 0,
          false
        );
      });

      rightSlots.forEach((sid, idx) => {
        drawTugger(
          flagX + 115 + idx * 64,
          ropeY + 14,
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
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-20 w-20 sm:h-24 sm:w-24 flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="text-xs sm:text-sm font-extrabold">
          {slot.label} {labelSide}
        </div>
        <div className="mt-0.5 font-mono text-[10px] sm:text-xs tabular-nums opacity-95">
          {pullCounts[slotId] ?? 0}
        </div>
        <div className="text-[9px] font-bold opacity-85">PULL</div>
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

      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-1 sm:p-1.5">
        <canvas
          ref={canvasRef}
          width={ARENA_W}
          height={ARENA_H}
          className="h-full w-full object-contain rounded-2xl"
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
