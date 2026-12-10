import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface FoundryRunner {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  stride: number;
  dashTimer: number;
  dashCooldown: number;
  stunTimer: number;
  score: number;
  passes: number;
  blastsSurvived: number;
  orbs: number;
  trail: Array<{ x: number; y: number }>;
}

interface CoolantOrb {
  id: number;
  x: number;
  y: number;
  phase: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 48;
const DECK_PAD_X = 110;
const DECK_PAD_Y = 74;

export const HotPotatoGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<FoundryRunner[]>([]);
  const [holderId, setHolderId] = useState<number>(1);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padDashQueueRef = useRef<Record<number, boolean>>({});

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

    const deckL = DECK_PAD_X;
    const deckR = ARENA_W - DECK_PAD_X;
    const deckT = DECK_PAD_Y;
    const deckB = ARENA_H - DECK_PAD_Y;
    const deckW = deckR - deckL;
    const deckH = deckB - deckT;

    const total = playerCount === 1 ? 2 : playerCount;
    const spawns = [
      { x: deckL + 135, y: deckB - 105 },
      { x: deckR - 135, y: deckT + 105 },
      { x: deckL + 135, y: deckT + 105 },
      { x: deckR - 135, y: deckB - 105 },
    ];

    const players: FoundryRunner[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const sp = spawns[idx % spawns.length];
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        facing: idx % 2 === 0 ? 0 : Math.PI,
        stride: idx * 1.1,
        dashTimer: 0,
        dashCooldown: 0,
        stunTimer: 0,
        score: 0,
        passes: 0,
        blastsSurvived: 0,
        orbs: 0,
        trail: [],
      };
    });

    const isTeammate = (a: FoundryRunner, b: FoundryRunner) => {
      if (selectedMode !== '2v2') return false;
      return (a.id === 1 || a.id === 3) === (b.id === 1 || b.id === 3);
    };

    let currentHolderIdx = Math.floor(Math.random() * players.length);
    let fuseMax = 6.8;
    let fuseLeft = fuseMax;
    let passImmunity = 0;
    let tickAccum = 0;
    let screenShake = 0;

    const orbs: CoolantOrb[] = [];
    let orbSpawnTimer = 2.0;
    let nextOrbId = 1;

    const embers = Array.from({ length: 28 }, (_, i) => ({
      x: ((i * 137) % ARENA_W),
      y: ((i * 89) % ARENA_H),
      r: 1.5 + (i % 3) * 0.9,
      vy: 18 + (i % 4) * 9,
      phase: i * 0.7,
    }));

    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      size: number;
    }> = [];
    const shockwaves: Array<{ x: number; y: number; r: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 1.9;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p, trail: [] })));
      setHolderId(players[currentHolderIdx].id);
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 240;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.4 + Math.random() * 0.35,
          size: 3 + Math.random() * 4.5,
        });
      }
    };

    const triggerDash = (p: FoundryRunner) => {
      if (p.dashCooldown > 0 || p.stunTimer > 0) return;
      p.dashTimer = 0.24;
      p.dashCooldown = 1.1;
      soundEngine.playJump();
      spawnBurst(p.x, p.y, p.color, 8);
    };

    const keyDown = (e: KeyboardEvent) => {
      keysHeldRef.current.add(e.code);
      if (e.repeat || isPausedRef.current || finished || countdownTimer > 0) return;
      const code = e.code;
      if (code === 'Space') {
        e.preventDefault();
        const p1 = players.find((p) => p.id === 1 && !p.isAi);
        if (p1) triggerDash(p1);
      } else if (code === 'Enter') {
        e.preventDefault();
        const p2 = players.find((p) => p.id === 2 && !p.isAi);
        if (p2) triggerDash(p2);
      } else if (code === 'KeyU') {
        const p3 = players.find((p) => p.id === 3 && !p.isAi);
        if (p3) triggerDash(p3);
      } else if (code === 'KeyR') {
        const p4 = players.find((p) => p.id === 4 && !p.isAi);
        if (p4) triggerDash(p4);
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    const drawRunner = (p: FoundryRunner, hasPotato: boolean) => {
      ctx.save();

      // Cape / dash scarf trail
      if (p.trail.length > 1) {
        for (let i = 0; i < p.trail.length - 1; i++) {
          const alpha = ((i + 1) / p.trail.length) * (p.dashTimer > 0 ? 0.55 : 0.28);
          ctx.fillStyle = p.color;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(p.trail[i].x, p.trail[i].y, 6 + i * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 16, 18, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Holder warning halo under feet
      if (hasPotato) {
        const urgency = 1 - fuseLeft / fuseMax;
        const pulse = 28 + Math.sin(elapsed * (10 + urgency * 16)) * 5;
        ctx.strokeStyle = urgency > 0.68 ? '#EF4444' : '#F59E0B';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y + 4, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.translate(p.x, p.y);
      ctx.scale(1.32, 1.32);
      if (p.stunTimer > 0) {
        ctx.globalAlpha = 0.65;
        ctx.rotate(Math.sin(elapsed * 28) * 0.2);
      }

      // Articulated boots stepping with stride
      const stepOffset = Math.sin(p.stride) * 5;
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.ellipse(-7, 11 + stepOffset * 0.5, 6.5, 4.5, 0, 0, Math.PI * 2);
      ctx.ellipse(7, 11 - stepOffset * 0.5, 6.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Shaded armored torso / helmet dome
      const bodyGrad = ctx.createRadialGradient(-5, -8, 3, 0, 0, 20);
      bodyGrad.addColorStop(0, '#FFFFFF');
      bodyGrad.addColorStop(0.28, p.color);
      bodyGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.arc(0, -1, 17, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = hasPotato ? '#FDE047' : 'rgba(255,255,255,0.5)';
      ctx.lineWidth = hasPotato ? 2.5 : 1.5;
      ctx.stroke();

      // Visor aligned to facing direction
      const vx = Math.cos(p.facing) * 6;
      const vy = Math.sin(p.facing) * 5;
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.ellipse(vx, vy - 2, 10, 6.5, p.facing, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = hasPotato ? '#FCA5A5' : '#E0F2FE';
      ctx.beginPath();
      ctx.arc(vx - 2, vy - 3, 2.2, 0, Math.PI * 2);
      ctx.arc(vx + 3, vy - 1, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Floating tag label
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, p.x, p.y + 37);

      // Draw Molten Hot Potato right overhead if holder!
      if (hasPotato) {
        const urgency = Math.max(0, Math.min(1, 1 - fuseLeft / fuseMax));
        const px = p.x;
        const py = p.y - 42 + Math.sin(elapsed * 14) * 3;

        ctx.save();
        ctx.translate(px, py);
        ctx.scale(1.22, 1.22);
        ctx.translate(-px, -py);
        // Radial heat glow
        const glow = ctx.createRadialGradient(px, py, 4, px, py, 34);
        glow.addColorStop(0, urgency > 0.65 ? 'rgba(239,68,68,0.85)' : 'rgba(249,115,22,0.7)');
        glow.addColorStop(1, 'rgba(239,68,68,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(px, py, 34, 0, Math.PI * 2);
        ctx.fill();

        // Potato body
        const potGrad = ctx.createRadialGradient(px - 4, py - 5, 3, px, py, 16);
        potGrad.addColorStop(0, urgency > 0.7 ? '#FECACA' : '#FDE047');
        potGrad.addColorStop(0.5, urgency > 0.55 ? '#EF4444' : '#EA580C');
        potGrad.addColorStop(1, '#7C2D12');
        ctx.fillStyle = potGrad;
        ctx.beginPath();
        ctx.ellipse(px, py, 16, 13, Math.sin(elapsed * 12) * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Braided fuse + spark tip
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(px + 2, py - 12);
        ctx.quadraticCurveTo(px + 8, py - 21, px + 14, py - 18);
        ctx.stroke();

        ctx.fillStyle = Math.sin(elapsed * 30) > 0 ? '#FEF08A' : '#F97316';
        ctx.beginPath();
        ctx.arc(px + 14, py - 18, 4.5 + urgency * 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Panicked eyes
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(px - 4.5, py - 1, 3.2, 0, Math.PI * 2);
        ctx.arc(px + 4.5, py - 1, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(px - 4.5, py - 1, 1.5, 0, Math.PI * 2);
        ctx.arc(px + 4.5, py - 1, 1.5, 0, Math.PI * 2);
        ctx.fill();

        // Fuse countdown ring badge
        ctx.fillStyle = urgency > 0.65 ? '#FCA5A5' : '#FEF08A';
        ctx.font = '900 12px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${fuseLeft.toFixed(1)}s`, px, py - 24);
        ctx.restore();
      }
    };

    const renderScene = () => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#431407',
        mid: '#7C2D12',
        bottom: '#1C0A05',
      });
      const vl = stage.visibleLeft;
      const vt = stage.visibleTop;
      const vw = stage.visibleW;
      const vh = stage.visibleH;

      ctx.save();
      if (screenShake > 0) {
        const mag = screenShake * 11;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Volcanic Magma Moat backdrop
      const magma = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        120,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(vw, vh) * 0.68
      );
      magma.addColorStop(0, '#431407');
      magma.addColorStop(0.55, '#7C2D12');
      magma.addColorStop(1, '#1C0A05');
      ctx.fillStyle = magma;
      ctx.fillRect(vl, vt, vw, vh);

      // Rising volcanic embers in outer moat
      for (const em of embers) {
        ctx.fillStyle = 'rgba(251, 146, 60, 0.45)';
        ctx.beginPath();
        ctx.arc(
          vl + (((em.x + Math.sin(elapsed * 2 + em.phase) * 14) % vw + vw) % vw),
          vt + (((em.y - elapsed * em.vy) % vh + vh) % vh),
          em.r,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }

      // Foundry Steel-Trimmed Stone Platform
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.shadowColor = 'rgba(249, 115, 22, 0.45)';
      ctx.shadowBlur = 32;
      ctx.beginPath();
      ctx.roundRect(deckL - 10, deckT - 10, deckW + 20, deckH + 20, 34);
      ctx.fill();
      ctx.restore();

      const deckGrad = ctx.createLinearGradient(deckL, deckT, deckR, deckB);
      deckGrad.addColorStop(0, '#1E293B');
      deckGrad.addColorStop(0.5, '#0F172A');
      deckGrad.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = deckGrad;
      ctx.beginPath();
      ctx.roundRect(deckL, deckT, deckW, deckH, 28);
      ctx.fill();

      // Beveled industrial hazard rim
      ctx.strokeStyle = '#F97316';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Floor plate seams & corner vents
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1.5;
      for (let x = deckL + 100; x < deckR; x += 100) {
        ctx.beginPath();
        ctx.moveTo(x, deckT + 14);
        ctx.lineTo(x, deckB - 14);
        ctx.stroke();
      }
      for (let y = deckT + 90; y < deckB; y += 90) {
        ctx.beginPath();
        ctx.moveTo(deckL + 14, y);
        ctx.lineTo(deckR - 14, y);
        ctx.stroke();
      }

      // Center forge emblem
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 74, 0, Math.PI * 2);
      ctx.stroke();

      // Coolant Orbs
      for (const orb of orbs) {
        const bob = Math.sin(elapsed * 4 + orb.phase) * 4;
        const glow = ctx.createRadialGradient(orb.x, orb.y + bob, 2, orb.x, orb.y + bob, 20);
        glow.addColorStop(0, '#E0F2FE');
        glow.addColorStop(0.45, '#38BDF8');
        glow.addColorStop(1, 'rgba(56,189,248,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y + bob, 20, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#7DD3FC';
        ctx.beginPath();
        ctx.arc(orb.x, orb.y + bob, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Shockwaves
      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 1.8);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Players
      players.forEach((p, idx) => drawRunner(p, idx === currentHolderIdx));

      // Sparks & floating callouts
      for (const pt of particles) {
        ctx.globalAlpha = Math.max(0, pt.life * 1.5);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.fillStyle = c.color;
        ctx.font = '900 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.shadowColor = 'rgba(0,0,0,0.85)';
        ctx.shadowBlur = 8;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore();
      endFullStage(ctx);
    };

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      const is2v2 = selectedMode === '2v2';
      let headline = '';
      let subline = '';
      let entries = players.map((p) => ({
        slotId: p.id,
        name: p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `${p.score} pts · ${p.passes} passes`,
        numericScore: p.score,
        isWinner: false,
      }));
      let winningHumanIds: Array<1 | 2 | 3 | 4> = [];

      if (is2v2) {
        const teamA = (players[0]?.score ?? 0) + (players[2]?.score ?? 0);
        const teamB = (players[1]?.score ?? 0) + (players[3]?.score ?? 0);
        const aWins = teamA >= teamB;
        const bWins = teamB >= teamA;
        headline =
          teamA === teamB
            ? '2v2 Foundry Tie!'
            : aWins
            ? 'Team A (P1 + P3) Keeps Cool!'
            : 'Team B (P2 + P4) Keeps Cool!';
        subline = `Team A ${teamA} pts vs Team B ${teamB} pts`;
        entries = entries.map((e) => {
          const isA = e.slotId === 1 || e.slotId === 3;
          return { ...e, isWinner: isA ? aWins : bWins };
        });
        winningHumanIds = entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId);
      } else {
        const topScore = Math.max(...players.map((p) => p.score));
        const winners = players.filter((p) => p.score === topScore);
        entries = entries.map((e) => ({ ...e, isWinner: e.numericScore === topScore }));
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        headline =
          winners.length > 1 ? 'Foundry Co-Champions!' : `${winners[0].name} Dodged the Blast!`;
        subline = `${topScore} pts · ${winners[0].blastsSurvived} blasts survived`;
      }

      const totalPasses = players.reduce((acc, p) => acc + p.passes, 0);
      const maxSurvived = Math.max(...players.map((p) => p.blastsSurvived), 0);
      const totalOrbs = players.reduce((acc, p) => acc + p.orbs, 0);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Hot Passes: ${totalPasses}`,
          `Blasts Survived: ${maxSurvived}`,
          `Coolant Orbs: ${totalOrbs}`,
        ],
        winningHumanIds,
        entries,
      };
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        elapsed += dt;
        if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 2.5);

        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          shockwaves[i].r += 280 * dt;
          shockwaves[i].life -= dt;
          if (shockwaves[i].life <= 0) shockwaves.splice(i, 1);
        }

        for (let i = callouts.length - 1; i >= 0; i--) {
          callouts[i].y -= 28 * dt;
          callouts[i].life -= dt;
          if (callouts[i].life <= 0) callouts.splice(i, 1);
        }

        if (countdownTimer > 0) {
          countdownTimer -= dt;
          const step = Math.ceil(countdownTimer * 1.45);
          if (step !== lastCountdown && step >= 1 && step <= 3) {
            lastCountdown = step;
            setCountdownText(String(step));
            soundEngine.playCountdownTick(false);
          }
          if (countdownTimer <= 0) {
            setCountdownText('GO!');
            soundEngine.playCountdownTick(true);
            setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          const isFinalTen = remaining <= 10;
          const mult = isFinalTen ? 2 : 1;

          // Spawn Coolant Orbs
          orbSpawnTimer -= dt;
          if (orbSpawnTimer <= 0 && orbs.length < 3) {
            orbSpawnTimer = 3.1;
            orbs.push({
              id: nextOrbId++,
              x: deckL + 60 + Math.random() * (deckW - 120),
              y: deckT + 60 + Math.random() * (deckH - 120),
              phase: Math.random() * Math.PI * 2,
            });
          }

          if (passImmunity > 0) passImmunity = Math.max(0, passImmunity - dt);

          // Update Potato Fuse
          fuseLeft -= dt;
          tickAccum += dt;
          const tickInterval = fuseLeft < 2.2 ? 0.24 : 0.6;
          if (tickAccum >= tickInterval && fuseLeft > 0.1) {
            tickAccum = 0;
            soundEngine.playPotatoTick(fuseLeft < 2.5);
          }

          if (fuseLeft <= 0) {
            const holder = players[currentHolderIdx];
            soundEngine.playPotatoBoom();
            screenShake = 0.65;
            holder.score = Math.max(0, holder.score - 20);
            holder.stunTimer = 1.1;
            spawnBurst(holder.x, holder.y, '#EF4444', 32);
            shockwaves.push({ x: holder.x, y: holder.y, r: 22, color: '#F97316', life: 0.6 });
            callouts.push({
              x: holder.x,
              y: holder.y - 34,
              text: 'BOOM! -20',
              color: '#FCA5A5',
              life: 1.1,
            });

            // Non-teammate survivors earn survivor bonus
            for (const other of players) {
              if (other.id === holder.id) continue;
              if (isTeammate(other, holder)) continue;
              const bonus = 25 * mult;
              other.score += bonus;
              other.blastsSurvived += 1;
              callouts.push({
                x: other.x,
                y: other.y - 26,
                text: isFinalTen ? `+${bonus} OVERHEAT!` : `+${bonus} SURVIVED!`,
                color: '#4ADE80',
                life: 1.0,
              });
            }

            // Pick next random holder
            currentHolderIdx = Math.floor(Math.random() * players.length);
            fuseMax = Math.max(5.2, 7.2 - (MATCH_DURATION - remaining) * 0.03);
            fuseLeft = fuseMax;
            passImmunity = 0.7;
            syncHud();
          }

          const keys = keysHeldRef.current;
          const holder = players[currentHolderIdx];

          // Update each player movement
          players.forEach((p, idx) => {
            if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
            if (p.dashTimer > 0) p.dashTimer = Math.max(0, p.dashTimer - dt);
            if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);

            if (padDashQueueRef.current[p.id]) {
              padDashQueueRef.current[p.id] = false;
              triggerDash(p);
            }

            let ix = 0;
            let iy = 0;

            if (p.isAi) {
              if (idx === currentHolderIdx) {
                // Chase nearest non-teammate target
                let bestTarget: FoundryRunner | null = null;
                let bestDist = Infinity;
                for (const o of players) {
                  if (o.id === p.id || isTeammate(p, o)) continue;
                  const d = Math.hypot(o.x - p.x, o.y - p.y);
                  if (d < bestDist) {
                    bestDist = d;
                    bestTarget = o;
                  }
                }
                if (bestTarget) {
                  ix = bestTarget.x - p.x;
                  iy = bestTarget.y - p.y;
                  if (bestDist < 145 && bestDist > 48 && p.dashCooldown <= 0) {
                    triggerDash(p);
                  }
                }
              } else {
                // Evade current holder + grab nearby coolant orbs
                const dx = p.x - holder.x;
                const dy = p.y - holder.y;
                const distToHolder = Math.hypot(dx, dy);
                if (distToHolder < 240) {
                  ix = dx;
                  iy = dy;
                  // Keep off walls with gentle center steer
                  ix += (ARENA_W / 2 - p.x) * 0.35;
                  iy += (ARENA_H / 2 - p.y) * 0.35;
                } else if (orbs.length > 0) {
                  const orb = orbs[0];
                  ix = orb.x - p.x;
                  iy = orb.y - p.y;
                } else {
                  ix = Math.cos(elapsed * 1.4 + p.id) * 0.6;
                  iy = Math.sin(elapsed * 1.7 + p.id) * 0.6;
                }
              }
            } else {
              const pad = padSteerRef.current[p.id] ?? { x: 0, y: 0 };
              ix += pad.x;
              iy += pad.y;
              if (p.id === 1) {
                if (keys.has('KeyA') || (playerCount === 1 && keys.has('ArrowLeft'))) ix -= 1;
                if (keys.has('KeyD') || (playerCount === 1 && keys.has('ArrowRight'))) ix += 1;
                if (keys.has('KeyW') || (playerCount === 1 && keys.has('ArrowUp'))) iy -= 1;
                if (keys.has('KeyS') || (playerCount === 1 && keys.has('ArrowDown'))) iy += 1;
              } else if (p.id === 2) {
                if (keys.has('ArrowLeft')) ix -= 1;
                if (keys.has('ArrowRight')) ix += 1;
                if (keys.has('ArrowUp')) iy -= 1;
                if (keys.has('ArrowDown')) iy += 1;
              } else if (p.id === 3) {
                if (keys.has('KeyJ')) ix -= 1;
                if (keys.has('KeyL')) ix += 1;
                if (keys.has('KeyI')) iy -= 1;
                if (keys.has('KeyK')) iy += 1;
              } else if (p.id === 4) {
                if (keys.has('KeyF')) ix -= 1;
                if (keys.has('KeyH')) ix += 1;
                if (keys.has('KeyT')) iy -= 1;
                if (keys.has('KeyG')) iy += 1;
              }
            }

            const mag = Math.hypot(ix, iy);
            if (mag > 0.08 && p.stunTimer <= 0) {
              const nx = ix / mag;
              const ny = iy / mag;
              const holderBoost = idx === currentHolderIdx ? 1.18 : 1;
              const dashBoost = p.dashTimer > 0 ? 1.72 : 1;
              const spd = 245 * holderBoost * dashBoost;
              p.vx = nx * spd;
              p.vy = ny * spd;
              p.facing = Math.atan2(ny, nx);
              p.stride += dt * 15;
            } else {
              p.vx *= 0.82;
              p.vy *= 0.82;
            }

            p.x = Math.max(deckL + 22, Math.min(deckR - 22, p.x + p.vx * dt));
            p.y = Math.max(deckT + 22, Math.min(deckB - 22, p.y + p.vy * dt));

            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 7) p.trail.shift();

            // Collect Coolant Orbs
            for (let oi = orbs.length - 1; oi >= 0; oi--) {
              if (Math.hypot(p.x - orbs[oi].x, p.y - orbs[oi].y) < 28) {
                const pts = 10 * mult;
                p.score += pts;
                p.orbs += 1;
                soundEngine.playOrbEat();
                spawnBurst(orbs[oi].x, orbs[oi].y, '#38BDF8', 12);
                callouts.push({
                  x: orbs[oi].x,
                  y: orbs[oi].y - 16,
                  text: `+${pts} COOLANT!`,
                  color: '#7DD3FC',
                  life: 0.85,
                });
                orbs.splice(oi, 1);
              }
            }
          });

          // Check Hot Potato pass collision
          if (passImmunity <= 0) {
            const h = players[currentHolderIdx];
            for (let i = 0; i < players.length; i++) {
              if (i === currentHolderIdx) continue;
              const target = players[i];
              if (isTeammate(h, target)) continue;
              const dist = Math.hypot(h.x - target.x, h.y - target.y);
              if (dist < 38) {
                const pts = 8 * mult;
                h.score += pts;
                h.passes += 1;
                currentHolderIdx = i;
                passImmunity = 0.58;
                soundEngine.playPotatoTick(true);
                spawnBurst(target.x, target.y, '#FB923C', 14);
                shockwaves.push({ x: target.x, y: target.y, r: 16, color: '#FDE047', life: 0.35 });
                callouts.push({
                  x: target.x,
                  y: target.y - 34,
                  text: `HOT PASS! +${pts}`,
                  color: '#FDE047',
                  life: 0.85,
                });
                // Knockback push apart
                const ang = Math.atan2(target.y - h.y, target.x - h.x);
                target.x = Math.max(deckL + 22, Math.min(deckR - 22, target.x + Math.cos(ang) * 20));
                target.y = Math.max(deckT + 22, Math.min(deckB - 22, target.y + Math.sin(ang) * 20));
                syncHud();
                break;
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
            finalizeMatch();
          }
        }
      }

      renderScene();
      if (!finished) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    padDashQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = {
      x: Math.max(-1, Math.min(1, (e.clientX - origin.x) / 26)),
      y: Math.max(-1, Math.min(1, (e.clientY - origin.y) / 26)),
    };
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const isHot = holderId === slotId;

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} move and dash`}
        style={{
          ...(pressed || isHot
            ? {
                borderColor: isHot ? '#EF4444' : '#FDE047',
                boxShadow: `0 0 36px ${isHot ? '#EF4444' : slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Flame className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {isHot ? 'Pass!' : 'Dash'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Hot Potato"
        subtitle="Drag pad / steer keys to run · Tap corner / Space to Dash · Pass the molten core before BOOM!"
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
                timeLeft <= 10
                  ? 'border-amber-400 bg-rose-950 text-amber-300 animate-pulse'
                  : 'border-orange-400/50 bg-[#141824] text-orange-200'
              }`}
            >
              <Timer className="h-3 w-3 text-orange-300" />
              {timeLeft}s
            </span>
            {hudPlayers.map((p) => (
              <div
                key={p.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs ${
                  holderId === p.id ? 'ring-2 ring-red-400 animate-pulse' : ''
                }`}
                style={{ borderColor: p.color }}
              >
                <span
                  className={`player-badge-round p${p.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: p.id === 4 ? '#422006' : p.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {p.isAi ? 'AI' : `P${p.id}`}
                </span>
                <span>{p.score}</span>
                {holderId === p.id && <Flame className="h-3 w-3 text-red-400" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(239,68,68,0.85)]">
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
          gameTitle="Hot Potato"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Hot Potato"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
