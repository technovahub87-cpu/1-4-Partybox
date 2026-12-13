import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface RacerState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  metallicGradient: string;
  metallicRim: string;
  progress: number; // 0 to 1
  speed: number;
  points: number;
  reactionMs: number | null;
  falseStartPenalty: number;
  finishedHeat: boolean;
  heatRank: number;
  thrustFlame: number;
  aiReactDelay: number;
  aiTapAccum: number;
}

const TOTAL_HEATS = 4;

export const ReflexRaceGame: React.FC<ActiveGameProps> = ({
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
  const [heatNumber, setHeatNumber] = useState<number>(1);
  const [signalState, setSignalState] = useState<'HOLD' | 'STEADY' | 'GO' | 'FINISH'>('HOLD');
  const [hudRacers, setHudRacers] = useState<RacerState[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const tapQueueRef = useRef<Record<number, number>>({ 1: 0, 2: 0, 3: 0, 4: 0 });
  const padHoldRef = useRef<Record<number, boolean>>({});
  const keysHeldRef = useRef<Set<string>>(new Set());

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
    setHeatNumber(1);
    setSignalState('HOLD');
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const getStageMetrics = () => {
      const w = canvas.clientWidth || window.innerWidth || 980;
      const h = canvas.clientHeight || window.innerHeight || 620;
      const isPortrait = h > w * 1.04;
      const arenaW = isPortrait ? 640 : 980;
      const arenaH = isPortrait ? 860 : 620;
      const startX = isPortrait ? 96 : 138;
      const finishX = isPortrait ? 556 : 856;
      const trackSpan = finishX - startX;
      const laneTop = isPortrait ? 250 : 210;
      const laneBottom = isPortrait ? 702 : 542;
      return {
        isPortrait,
        arenaW,
        arenaH,
        startX,
        finishX,
        trackSpan,
        laneTop,
        laneBottom,
      };
    };

    const racers: RacerState[] = PLAYER_SLOTS.slice(0, playerCount === 1 ? 4 : playerCount).map(
      (slot) => {
        const isAi = playerCount === 1 && slot.id > 1;
        return {
          id: slot.id,
          name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
          isAi,
          color: slot.hex,
          glow: slot.glowRgba,
          metallicGradient: slot.metallicGradient,
          metallicRim: slot.metallicRim,
          progress: 0,
          speed: 0,
          points: 0,
          reactionMs: null,
          falseStartPenalty: 0,
          finishedHeat: false,
          heatRank: 0,
          thrustFlame: 0,
          aiReactDelay: 0.22 + Math.random() * 0.24,
          aiTapAccum: 0,
        };
      }
    );

    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      size: number;
    }> = [];

    let currentHeat = 1;
    let phase: 'WAIT' | 'STEADY' | 'GO' | 'HEAT_OVER' = 'WAIT';
    let phaseTimer = 0;
    let steadyDuration = 1.4;
    let goElapsed = 0;
    let heatFinishOrder = 0;
    let bannerText = 'HOLD AT BLOCKS...';
    let bannerColor = '#FACC15';
    let countdownTimer = 2.1;
    let lastCountdown = 3;
    let elapsed = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    const syncHud = () => {
      setHudRacers(racers.map((r) => ({ ...r })));
    };

    const startHeat = (heatIdx: number) => {
      currentHeat = heatIdx;
      setHeatNumber(heatIdx);
      phase = 'WAIT';
      phaseTimer = 0;
      steadyDuration = 1.15 + Math.random() * 1.95;
      goElapsed = 0;
      heatFinishOrder = 0;
      bannerText = `HEAT ${heatIdx}/${TOTAL_HEATS} · WAIT FOR GREEN!`;
      bannerColor = '#F87171';
      setSignalState('HOLD');
      tapQueueRef.current = { 1: 0, 2: 0, 3: 0, 4: 0 };

      for (const r of racers) {
        r.progress = 0;
        r.speed = 0;
        r.reactionMs = null;
        r.falseStartPenalty = 0;
        r.finishedHeat = false;
        r.heatRank = 0;
        r.thrustFlame = 0;
        r.aiReactDelay = 0.2 + Math.random() * 0.25;
        r.aiTapAccum = 0;
      }
      syncHud();
    };

    startHeat(1);
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 90) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const s = 60 + Math.random() * 240;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          color,
          life: 0.4 + Math.random() * 0.3,
          size: 2.5 + Math.random() * 4.5,
        });
      }
    };

    const getLaneY = (
      idx: number,
      total: number,
      m: ReturnType<typeof getStageMetrics>
    ) => {
      const spacing = (m.laneBottom - m.laneTop) / total;
      return m.laneTop + spacing * (idx + 0.5);
    };

    const drawAeroSprinter = (
      x: number,
      y: number,
      r: RacerState,
      laneHeight: number
    ) => {
      const scale = Math.min(2.2, laneHeight / 42);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      // Ground hover shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.46)';
      ctx.beginPath();
      ctx.ellipse(-2, 22, 36, 8.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Speed trail & plasma thruster exhaust
      if (r.speed > 0.04 || r.thrustFlame > 0.1) {
        const flameLen = 22 + r.speed * 78 + r.thrustFlame * 30 + Math.sin(elapsed * 45) * 6;
        const fGrad = ctx.createLinearGradient(-28, 0, -28 - flameLen, 0);
        fGrad.addColorStop(0, '#FFFFFF');
        fGrad.addColorStop(0.28, '#38BDF8');
        fGrad.addColorStop(0.72, r.color);
        fGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fGrad;
        ctx.beginPath();
        ctx.moveTo(-26, -7);
        ctx.quadraticCurveTo(-26 - flameLen * 0.5, -3, -26 - flameLen, 0);
        ctx.quadraticCurveTo(-26 - flameLen * 0.5, 3, -26, 7);
        ctx.closePath();
        ctx.fill();

        if (r.thrustFlame > 0.25) {
          ctx.save();
          ctx.globalAlpha = Math.min(0.65, r.thrustFlame * 0.65);
          ctx.strokeStyle = '#FDE047';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(-26, 0, 5, 13 + r.thrustFlame * 4, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // False start stun halo
      if (r.falseStartPenalty > 0) {
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 38 + Math.sin(elapsed * 32) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Sculpted Swept Hydro-Wings & Tapered Plasma Nacelles
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-2, -11);
      ctx.quadraticCurveTo(-18, -21, -33, -15);
      ctx.quadraticCurveTo(-36, -11, -24, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-2, 11);
      ctx.quadraticCurveTo(-18, 21, -33, 15);
      ctx.quadraticCurveTo(-36, 11, -24, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Wing accent trim
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-12, -13);
      ctx.lineTo(-29, -13);
      ctx.moveTo(-12, 13);
      ctx.lineTo(-29, 13);
      ctx.stroke();

      // Sculpted futuristic aero-runner fuselage
      const bodyGrad = ctx.createLinearGradient(-32, -16, 34, 16);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.36, r.color);
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(36, 0);
      ctx.bezierCurveTo(22, -15, -4, -17, -26, -10);
      ctx.quadraticCurveTo(-33, 0, -26, 10);
      ctx.bezierCurveTo(-4, 17, 22, 15, 36, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner white rim highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Tinted cyber-visor cockpit canopy
      const visorGrad = ctx.createLinearGradient(0, -9, 18, 9);
      visorGrad.addColorStop(0, '#E0F2FE');
      visorGrad.addColorStop(0.5, '#0284C7');
      visorGrad.addColorStop(1, '#090514');
      ctx.fillStyle = visorGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(8, 0, 14, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Player Tag
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 10px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(r.isAi ? 'AI' : `P${r.id}`, -12, 0.5);

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const m = getStageMetrics();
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
          setCountdownText('');
        }
      } else if (!finished) {
        phaseTimer += dt;

        for (const r of racers) {
          r.falseStartPenalty = Math.max(0, r.falseStartPenalty - dt);
          r.thrustFlame = Math.max(0, r.thrustFlame - dt * 3.5);
          const taps = tapQueueRef.current[r.id] ?? 0;
          tapQueueRef.current[r.id] = 0;

          if (phase === 'WAIT' || phase === 'STEADY') {
            if (taps > 0 && r.falseStartPenalty <= 0) {
              r.falseStartPenalty = 0.65;
              const laneIdx = racers.indexOf(r);
              const ly = getLaneY(laneIdx, racers.length, m);
              spawnBurst(m.startX + 20, ly, '#EF4444', 18);
              soundEngine.playFalseStart();
            }
          } else if (phase === 'GO' && !r.finishedHeat) {
            if (r.isAi) {
              if (goElapsed >= r.aiReactDelay) {
                if (r.reactionMs === null) {
                  r.reactionMs = Math.round(r.aiReactDelay * 1000);
                  r.speed = 0.34;
                  r.thrustFlame = 1;
                }
                r.aiTapAccum += dt * (4.8 + Math.random() * 2.5);
                if (r.aiTapAccum >= 1) {
                  r.aiTapAccum -= 1;
                  r.speed = Math.min(0.56, r.speed + 0.055);
                  r.thrustFlame = 0.9;
                }
              }
            } else {
              const holding = Boolean(padHoldRef.current[r.id]);
              if ((taps > 0 || holding) && r.falseStartPenalty <= 0) {
                if (r.reactionMs === null) {
                  r.reactionMs = Math.max(85, Math.round(goElapsed * 1000));
                  const launchBonus = Math.max(0.16, 0.46 - goElapsed * 0.35);
                  r.speed = launchBonus;
                  r.thrustFlame = 1.2;
                  const laneIdx = racers.indexOf(r);
                  spawnBurst(m.startX + 24, getLaneY(laneIdx, racers.length, m), r.color, 18);
                }
                if (taps > 0) {
                  r.speed = Math.min(0.62, r.speed + taps * 0.068);
                  r.thrustFlame = 1;
                  soundEngine.playDash();
                } else if (holding) {
                  r.speed = Math.min(0.46, r.speed + dt * 0.24);
                  r.thrustFlame = Math.max(r.thrustFlame, 0.55);
                }
              }
            }

            if (r.falseStartPenalty <= 0) {
              r.progress = Math.min(1, r.progress + r.speed * dt);
              r.speed = Math.max(0.08 * (r.reactionMs !== null ? 1 : 0), r.speed - dt * 0.16);
              if (r.progress >= 1) {
                r.finishedHeat = true;
                heatFinishOrder += 1;
                r.heatRank = heatFinishOrder;
                const award =
                  heatFinishOrder === 1 ? 4 : heatFinishOrder === 2 ? 2 : heatFinishOrder === 3 ? 1 : 0;
                r.points += award;
                const laneIdx = racers.indexOf(r);
                spawnBurst(m.finishX, getLaneY(laneIdx, racers.length, m), r.color, 26);
                soundEngine.playLapComplete();
                syncHud();
              }
            }
          }
        }

        if (phase === 'WAIT' && phaseTimer > 0.75) {
          phase = 'STEADY';
          phaseTimer = 0;
          bannerText = 'STEADY...';
          bannerColor = '#FACC15';
          setSignalState('STEADY');
          soundEngine.playRaceSteady();
        } else if (phase === 'STEADY' && phaseTimer >= steadyDuration) {
          phase = 'GO';
          phaseTimer = 0;
          goElapsed = 0;
          bannerText = 'GO! TAP TO SURGE!';
          bannerColor = '#4ADE80';
          setSignalState('GO');
          soundEngine.playRaceGo();
        } else if (phase === 'GO') {
          goElapsed += dt;
          if (racers.every((r) => r.finishedHeat) || goElapsed > 7.5) {
            const remainingRacers = racers
              .filter((r) => !r.finishedHeat)
              .sort((a, b) => b.progress - a.progress);
            for (const rr of remainingRacers) {
              heatFinishOrder += 1;
              rr.finishedHeat = true;
              rr.heatRank = heatFinishOrder;
              const award =
                heatFinishOrder === 1 ? 4 : heatFinishOrder === 2 ? 2 : heatFinishOrder === 3 ? 1 : 0;
              rr.points += award;
            }
            const reacted = racers.filter((r) => r.reactionMs !== null && r.falseStartPenalty <= 0);
            if (reacted.length > 0) {
              reacted.sort((a, b) => (a.reactionMs ?? 9999) - (b.reactionMs ?? 9999));
              reacted[0].points += 1;
              bannerText = `HEAT ${currentHeat} WINNER · BEST REFLEX: ${reacted[0].reactionMs}ms!`;
            } else {
              bannerText = `HEAT ${currentHeat} COMPLETE!`;
            }
            bannerColor = '#38BDF8';
            phase = 'HEAT_OVER';
            phaseTimer = 0;
            setSignalState('FINISH');
            syncHud();
          }
        } else if (phase === 'HEAT_OVER' && phaseTimer > 1.75) {
          if (currentHeat < TOTAL_HEATS) {
            startHeat(currentHeat + 1);
          } else {
            finished = true;
            const topPts = Math.max(...racers.map((r) => r.points));
            const winners = racers.filter((r) => r.points === topPts);
            let headline =
              winners.length === 1
                ? `${winners[0].name} Wins Reflex Race!`
                : 'Reflex Race Photo Finish!';
            let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
            let isTeamWinner = (r: RacerState) => r.points === topPts;

            if (selectedMode === '2v2') {
              const teamA = racers
                .filter((r) => r.id === 1 || r.id === 3)
                .reduce((sum, r) => sum + r.points, 0);
              const teamB = racers
                .filter((r) => r.id === 2 || r.id === 4)
                .reduce((sum, r) => sum + r.points, 0);
              if (teamA > teamB) {
                headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
                winningHumanIds = [1, 3];
                isTeamWinner = (r) => r.id === 1 || r.id === 3;
              } else if (teamB > teamA) {
                headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
                winningHumanIds = [2, 4];
                isTeamWinner = (r) => r.id === 2 || r.id === 4;
              } else {
                headline = `2v2 Sprint Draw (${teamA}-${teamB})!`;
                winningHumanIds = [1, 2, 3, 4];
                isTeamWinner = () => true;
              }
            }

            const matchResult: MatchResult = {
              headline,
              subline: `${TOTAL_HEATS} Neon Sprint Heats complete.`,
              winningHumanIds,
              entries: racers.map((r) => ({
                slotId: r.id,
                name:
                  selectedMode === '2v2'
                    ? `${r.name} · Team ${r.id === 1 || r.id === 3 ? 'A' : 'B'}`
                    : r.name,
                isAi: r.isAi,
                colorHex: r.color,
                scoreLabel: `${r.points} PTS`,
                numericScore: r.points,
                isWinner: isTeamWinner(r),
              })),
            };
            soundEngine.playVictory();
            setResult(matchResult);
            onMatchComplete(matchResult);
          }
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }

      // === RENDER NEON GRAND PRIX REFLEX TRACK FULL-BLEED ===
      const stage = beginFullStage(ctx, canvas, m.arenaW, m.arenaH, {
        top: '#090418',
        mid: '#1E103C',
        bottom: '#060A17',
      });
      const vLeft = stage.visibleLeft - 24;
      const vTop = stage.visibleTop - 24;
      const vRight = stage.visibleRight + 24;
      const vBottom = stage.visibleBottom + 24;
      const horizonY = m.laneTop - 10;

      const sky = ctx.createLinearGradient(0, vTop, 0, horizonY);
      sky.addColorStop(0, '#090418');
      sky.addColorStop(0.55, '#1E103C');
      sky.addColorStop(1, '#3B1D5E');
      ctx.fillStyle = sky;
      ctx.beginPath();
      ctx.moveTo(vLeft, vTop);
      ctx.lineTo(vRight, vTop);
      ctx.lineTo(vRight, horizonY);
      ctx.lineTo(vLeft, horizonY);
      ctx.closePath();
      ctx.fill();

      // Glowing Sunset Horizon Disc
      const sunGrad = ctx.createLinearGradient(0, horizonY - 120, 0, horizonY);
      sunGrad.addColorStop(0, '#FDE047');
      sunGrad.addColorStop(0.55, '#FB7185');
      sunGrad.addColorStop(1, '#C026D3');
      ctx.fillStyle = sunGrad;
      ctx.beginPath();
      ctx.arc(m.arenaW / 2, horizonY - 8, m.isPortrait ? 84 : 96, Math.PI, Math.PI * 2);
      ctx.fill();

      // Aerodynamic Contoured Starting Gantry Bridge (centered clear of corner pads)
      const gantryCx = m.arenaW / 2;
      const gantryY = m.isPortrait ? 88 : 56;
      const gantryGrad = ctx.createLinearGradient(0, gantryY - 36, 0, gantryY + 36);
      gantryGrad.addColorStop(0, '#1E293B');
      gantryGrad.addColorStop(1, '#090D16');
      ctx.fillStyle = gantryGrad;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(gantryCx - 160, gantryY + 12);
      ctx.quadraticCurveTo(gantryCx - 138, gantryY - 34, gantryCx, gantryY - 36);
      ctx.quadraticCurveTo(gantryCx + 138, gantryY - 34, gantryCx + 160, gantryY + 12);
      ctx.quadraticCurveTo(gantryCx + 136, gantryY + 38, gantryCx, gantryY + 34);
      ctx.quadraticCurveTo(gantryCx - 136, gantryY + 38, gantryCx - 160, gantryY + 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const lamps = [
        { x: gantryCx - 86, color: '#EF4444', lit: phase === 'WAIT' || phase === 'STEADY' },
        { x: gantryCx, color: '#FACC15', lit: phase === 'STEADY' },
        { x: gantryCx + 86, color: '#22C55E', lit: phase === 'GO' },
      ];
      for (const lamp of lamps) {
        ctx.save();
        if (lamp.lit) {
          ctx.shadowColor = lamp.color;
          ctx.shadowBlur = 28;
        }
        ctx.fillStyle = lamp.lit ? lamp.color : '#1E293B';
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(lamp.x, gantryY, 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Banner Callout under Gantry
      ctx.font = `900 ${m.isPortrait ? 20 : 24}px "Outfit", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = '#070312';
      ctx.lineWidth = 5.5;
      ctx.strokeText(bannerText, gantryCx, gantryY + 68);
      ctx.fillStyle = bannerColor;
      ctx.fillText(bannerText, gantryCx, gantryY + 68);

      // Full-Bleed Track Asphalt Surface
      const trackGrad = ctx.createLinearGradient(0, horizonY, 0, vBottom);
      trackGrad.addColorStop(0, '#0F172A');
      trackGrad.addColorStop(1, '#060A17');
      ctx.fillStyle = trackGrad;
      ctx.beginPath();
      ctx.moveTo(vLeft, horizonY);
      ctx.lineTo(vRight, horizonY);
      ctx.lineTo(vRight, vBottom);
      ctx.lineTo(vLeft, vBottom);
      ctx.closePath();
      ctx.fill();

      // Track Horizon Glowing Curb
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(vLeft, horizonY);
      ctx.lineTo(vRight, horizonY);
      ctx.stroke();

      // Starting Line & Waving Checkered Finish Ribbon
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(m.startX + 20, m.laneTop - 4);
      ctx.lineTo(m.startX + 20, m.laneBottom + 4);
      ctx.stroke();

      const checkRows = 24;
      const checkSpanY = (m.laneBottom - m.laneTop + 8) / checkRows;
      for (let row = 0; row < checkRows; row++) {
        for (let col = 0; col < 2; col++) {
          ctx.fillStyle = (row + col) % 2 === 0 ? '#FFFFFF' : '#0F172A';
          ctx.beginPath();
          ctx.ellipse(
            m.finishX + col * 11 + 5,
            m.laneTop - 4 + (row + 0.5) * checkSpanY,
            5.5,
            checkSpanY * 0.48,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      }

      // Lanes & Aero-Sprinters
      const laneH = (m.laneBottom - m.laneTop) / racers.length;
      racers.forEach((r, idx) => {
        const ly = getLaneY(idx, racers.length, m);
        ctx.fillStyle = idx % 2 === 0 ? 'rgba(30, 41, 59, 0.54)' : 'rgba(15, 23, 42, 0.64)';
        ctx.beginPath();
        ctx.moveTo(vLeft, ly - laneH * 0.44);
        ctx.lineTo(vRight, ly - laneH * 0.44);
        ctx.lineTo(vRight, ly + laneH * 0.44);
        ctx.lineTo(vLeft, ly + laneH * 0.44);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = `${r.color}50`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(vLeft, ly - laneH * 0.44);
        ctx.lineTo(vRight, ly - laneH * 0.44);
        ctx.moveTo(vLeft, ly + laneH * 0.44);
        ctx.lineTo(vRight, ly + laneH * 0.44);
        ctx.stroke();

        // Center lane dashed speed lines
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.setLineDash([7, 9]);
        ctx.beginPath();
        ctx.moveTo(m.startX + 22, ly);
        ctx.lineTo(m.finishX, ly);
        ctx.stroke();
        ctx.setLineDash([]);

        const rx = m.startX + r.progress * m.trackSpan;
        drawAeroSprinter(rx, ly, r, laneH);

        if (r.falseStartPenalty > 0) {
          ctx.fillStyle = '#EF4444';
          ctx.font = '900 15px "Outfit", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText('FALSE START!', rx + 54, ly);
        } else if (r.reactionMs !== null) {
          ctx.fillStyle = '#E2E8F0';
          ctx.font = '800 14px monospace';
          ctx.textAlign = 'right';
          ctx.fillText(
            r.heatRank > 0 ? `#${r.heatRank} · ${r.reactionMs}ms` : `${r.reactionMs}ms`,
            m.finishX - 18,
            ly - laneH * 0.25
          );
        }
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

      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  useEffect(() => {
    const keyMap: Record<string, 1 | 2 | 3 | 4> = {
      ' ': 1,
      w: 1,
      enter: 2,
      arrowup: 2,
      u: 3,
      i: 3,
      r: 4,
      t: 4,
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      if (!e.repeat && keyMap[k]) {
        const pid = keyMap[k];
        tapQueueRef.current[pid] = (tapQueueRef.current[pid] ?? 0) + 1;
        padHoldRef.current[pid] = true;
      }
      keysHeldRef.current.add(k);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keysHeldRef.current.delete(k);
      if (keyMap[k]) {
        padHoldRef.current[keyMap[k]] = false;
      }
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
    tapQueueRef.current[slotId] = (tapQueueRef.current[slotId] ?? 0) + 1;
    padHoldRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padHoldRef.current[slotId] = false;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudRacers.find((h) => h.id === slotId);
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
        aria-label={`${slot.label} sprint boost`}
        style={{
          ...(pressed || signalState === 'GO'
            ? {
                borderColor: '#4ADE80',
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
        <span className="mt-1 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1">
          <Hand className="h-3.5 w-3.5" aria-hidden="true" />
          {`${hud.points} pts · ${signalState === 'GO' ? 'BOOST!' : 'WAIT'}`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Reflex Race"
        subtitle="Wait for GREEN light, then mash or hold to surge across the finish line!"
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
              Heat {heatNumber}/{TOTAL_HEATS}
            </span>
            {hudRacers.map((r) => (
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
                <span>{r.points}</span>
                {r.heatRank === 1 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-sky-300 drop-shadow-[0_6px_28px_rgba(56,189,248,0.85)]">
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
          gameTitle="Reflex Race"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Reflex Race"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
