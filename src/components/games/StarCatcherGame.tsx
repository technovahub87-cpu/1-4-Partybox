import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Sparkles, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type SkyObjectKind = 'star' | 'comet' | 'magnet' | 'meteor';

interface FallingSkyObj {
  id: number;
  kind: SkyObjectKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  radius: number;
  trail: Array<{ x: number; y: number }>;
}

interface CatcherPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  dashTimer: number;
  dashCooldown: number;
  magnetTimer: number;
  stunTimer: number;
  score: number;
  starsCaught: number;
  cometsCaught: number;
  combo: number;
  maxCombo: number;
  trail: Array<{ x: number; y: number }>;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;
const RAIL_Y = ARENA_H - 94;

export const StarCatcherGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<CatcherPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, number>>({});
  const padOriginRef = useRef<Record<number, { x: number; pointerId: number } | null>>({});
  const padDashQueueRef = useRef<Record<number, boolean>>({});
  const canvasPointerXRef = useRef<{ active: boolean; x: number }>({ active: false, x: ARENA_W / 2 });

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
    const players: CatcherPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const startX = ((idx + 1) / (total + 1)) * ARENA_W;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: startX,
        y: RAIL_Y + (idx % 2 === 0 ? 0 : -14),
        vx: 0,
        dashTimer: 0,
        dashCooldown: 0,
        magnetTimer: 0,
        stunTimer: 0,
        score: 0,
        starsCaught: 0,
        cometsCaught: 0,
        combo: 0,
        maxCombo: 0,
        trail: [],
      };
    });

    const skyObjects: FallingSkyObj[] = [];
    let nextObjId = 1;
    let spawnTimer = 0.35;
    let screenShake = 0;

    const bgStars = Array.from({ length: 58 }, (_, i) => ({
      x: ((i * 197) % (ARENA_W - 20)) + 10,
      y: ((i * 83) % (ARENA_H - 140)) + 12,
      r: 0.9 + (i % 3) * 0.75,
      phase: i * 0.65,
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
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 1.9;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p, trail: [] })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 14) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 90) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 210;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life: 0.4 + Math.random() * 0.35,
          size: 2.5 + Math.random() * 4,
        });
      }
    };

    const triggerDash = (p: CatcherPlayer) => {
      if (p.dashCooldown > 0 || p.stunTimer > 0) return;
      p.dashTimer = 0.25;
      p.dashCooldown = 1.05;
      soundEngine.playDash();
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

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (playerCount !== 1 || countdownTimer > 0 || isPausedRef.current || finished) return;
      const pt = clientToArena(canvas, e.clientX, e.clientY, ARENA_W, ARENA_H);
      canvasPointerXRef.current = { active: true, x: pt.x };
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      if (!canvasPointerXRef.current.active || playerCount !== 1) return;
      const pt = clientToArena(canvas, e.clientX, e.clientY, ARENA_W, ARENA_H);
      canvasPointerXRef.current.x = pt.x;
    };

    const onCanvasPointerUp = () => {
      canvasPointerXRef.current.active = false;
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointermove', onCanvasPointerMove);
    window.addEventListener('pointerup', onCanvasPointerUp);
    window.addEventListener('pointercancel', onCanvasPointerUp);

    const drawStarPoly = (cx: number, cy: number, outerR: number, innerR: number, pts = 5) => {
      ctx.beginPath();
      for (let i = 0; i < pts * 2; i++) {
        const r = i % 2 === 0 ? outerR : innerR;
        const a = (i * Math.PI) / pts - Math.PI / 2;
        if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      }
      ctx.closePath();
    };

    const drawSkyObj = (obj: FallingSkyObj) => {
      // Glowing trail behind object
      if (obj.trail.length > 1) {
        const tCol =
          obj.kind === 'comet'
            ? '#38BDF8'
            : obj.kind === 'magnet'
            ? '#E879F9'
            : obj.kind === 'meteor'
            ? '#EF4444'
            : '#FDE047';
        for (let i = 0; i < obj.trail.length - 1; i++) {
          ctx.strokeStyle = tCol;
          ctx.globalAlpha = ((i + 1) / obj.trail.length) * 0.45;
          ctx.lineWidth = (i + 1) * 1.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(obj.trail[i].x, obj.trail[i].y);
          ctx.lineTo(obj.trail[i + 1].x, obj.trail[i + 1].y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      ctx.save();
      ctx.translate(obj.x, obj.y);
      ctx.rotate(obj.rot);
      ctx.scale(1.26, 1.26);

      if (obj.kind === 'star' || obj.kind === 'comet') {
        const isComet = obj.kind === 'comet';
        ctx.shadowColor = isComet ? '#38BDF8' : '#FACC15';
        ctx.shadowBlur = 18;
        const sg = ctx.createRadialGradient(-4, -4, 2, 0, 0, obj.radius);
        sg.addColorStop(0, '#FFFFFF');
        sg.addColorStop(0.5, isComet ? '#38BDF8' : '#FACC15');
        sg.addColorStop(1, isComet ? '#0284C7' : '#CA8A04');
        ctx.fillStyle = sg;
        drawStarPoly(0, 0, obj.radius, obj.radius * 0.46, isComet ? 6 : 5);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else if (obj.kind === 'magnet') {
        ctx.shadowColor = '#E879F9';
        ctx.shadowBlur = 16;
        const mg = ctx.createRadialGradient(-4, -4, 2, 0, 0, obj.radius);
        mg.addColorStop(0, '#FDF4FF');
        mg.addColorStop(0.55, '#D946EF');
        mg.addColorStop(1, '#701A75');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(0, 0, obj.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('M', 0, 1);
      } else {
        // Jagged blazing meteor
        ctx.shadowColor = '#EF4444';
        ctx.shadowBlur = 14;
        const rg = ctx.createRadialGradient(-5, -5, 2, 0, 0, obj.radius);
        rg.addColorStop(0, '#FCA5A5');
        rg.addColorStop(0.5, '#7F1D1D');
        rg.addColorStop(1, '#1E293B');
        ctx.fillStyle = rg;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = obj.radius * (i % 2 === 0 ? 1.05 : 0.78);
          const a = (i * Math.PI) / 4;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#FB923C';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.restore();
    };

    const drawVessel = (p: CatcherPlayer) => {
      // Dash ribbon trail
      if (p.trail.length > 1) {
        for (let i = 0; i < p.trail.length - 1; i++) {
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = ((i + 1) / p.trail.length) * (p.dashTimer > 0 ? 0.65 : 0.28);
          ctx.lineWidth = 5 + i * 1.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.trail[i].x, p.trail[i].y + 8);
          ctx.lineTo(p.trail[i + 1].x, p.trail[i + 1].y + 8);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1.28, 1.28);
      if (p.stunTimer > 0) {
        ctx.globalAlpha = 0.6;
        ctx.rotate(Math.sin(elapsed * 26) * 0.16);
      }

      // Magnet Aura Ring
      if (p.magnetTimer > 0) {
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.72)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 56 + Math.sin(elapsed * 10) * 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Thruster flame below basket
      ctx.fillStyle = p.dashTimer > 0 ? '#FEF08A' : '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(-12, 18);
      ctx.lineTo(0, 28 + Math.sin(elapsed * 28) * 5 + (p.dashTimer > 0 ? 12 : 0));
      ctx.lineTo(12, 18);
      ctx.closePath();
      ctx.fill();

      // Trapezoid metallic Star-Catcher Vessel Basket
      const vg = ctx.createLinearGradient(-44, -18, 44, 18);
      vg.addColorStop(0, '#FFFFFF');
      vg.addColorStop(0.28, p.color);
      vg.addColorStop(1, '#0F172A');
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.moveTo(-46, -16);
      ctx.lineTo(46, -16);
      ctx.lineTo(32, 18);
      ctx.lineTo(-32, 18);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Glowing Basket Catch Rim
      ctx.fillStyle = '#FEF08A';
      ctx.beginPath();
      ctx.ellipse(0, -16, 44, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Player Tag
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, 0, 2);

      ctx.restore();
    };

    const renderScene = () => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#07051A',
        mid: '#171342',
        bottom: '#2E1065',
        glow: 'rgba(168, 85, 247, 0.14)',
      });
      ctx.save();
      if (screenShake > 0) {
        const mag = screenShake * 10;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Deep Twilight Cosmic Gradient across full visible stage
      const sky = ctx.createLinearGradient(0, stage.visibleTop, 0, stage.visibleBottom);
      sky.addColorStop(0, '#07051A');
      sky.addColorStop(0.55, '#171342');
      sky.addColorStop(1, '#2E1065');
      ctx.fillStyle = sky;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Aurora Nebula Ribbon
      const aurora = ctx.createLinearGradient(stage.visibleLeft, 60, stage.visibleRight, 240);
      aurora.addColorStop(0, 'rgba(56, 189, 248, 0.08)');
      aurora.addColorStop(0.5, 'rgba(168, 85, 247, 0.16)');
      aurora.addColorStop(1, 'rgba(244, 63, 94, 0.08)');
      ctx.fillStyle = aurora;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, 140);
      ctx.bezierCurveTo(320, 40, 720, 240, stage.visibleRight, 110);
      ctx.lineTo(stage.visibleRight, 250);
      ctx.bezierCurveTo(700, 320, 340, 150, stage.visibleLeft, 230);
      ctx.closePath();
      ctx.fill();

      // Twinkling distant stars
      for (const s of bgStars) {
        const alpha = 0.35 + 0.6 * Math.abs(Math.sin(elapsed * 2 + s.phase));
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Distant mountain horizon ridge across full width
      ctx.fillStyle = '#0F0B29';
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, stage.visibleBottom);
      ctx.lineTo(stage.visibleLeft, ARENA_H - 95);
      ctx.lineTo(180, ARENA_H - 148);
      ctx.lineTo(360, ARENA_H - 102);
      ctx.lineTo(540, ARENA_H - 165);
      ctx.lineTo(760, ARENA_H - 108);
      ctx.lineTo(930, ARENA_H - 146);
      ctx.lineTo(stage.visibleRight, ARENA_H - 96);
      ctx.lineTo(stage.visibleRight, stage.visibleBottom);
      ctx.closePath();
      ctx.fill();

      // Glowing Sky-Rail Track
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.32)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft + 24, RAIL_Y + 20);
      ctx.lineTo(stage.visibleRight - 24, RAIL_Y + 20);
      ctx.stroke();

      // Falling Objects
      skyObjects.forEach(drawSkyObj);

      // Players
      players.forEach(drawVessel);

      // Sparkles
      for (const pt of particles) {
        ctx.globalAlpha = Math.max(0, pt.life * 1.5);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Callouts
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
        scoreLabel: `${p.score} pts · ${p.starsCaught} stars`,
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
            ? '2v2 Cosmic Draw!'
            : aWins
            ? 'Team A (P1 + P3) Rules the Skies!'
            : 'Team B (P2 + P4) Rules the Skies!';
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
          winners.length > 1 ? 'Co-Starlight Champions!' : `${winners[0].name} Owns the Cosmos!`;
        subline = `${topScore} pts · ${winners[0].starsCaught} stars caught`;
      }

      const totalStars = players.reduce((acc, p) => acc + p.starsCaught, 0);
      const totalComets = players.reduce((acc, p) => acc + p.cometsCaught, 0);
      const peakCombo = Math.max(...players.map((p) => p.maxCombo), 0);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Stars Caught: ${totalStars}`,
          `Comets Snagged: ${totalComets}`,
          `Peak Streak: ${peakCombo}x`,
        ],
        winningHumanIds,
        entries,
      };
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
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
            if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          const isFinalTen = remaining <= 10;
          const mult = isFinalTen ? 2 : 1;

          spawnTimer -= dt;
          if (spawnTimer <= 0) {
            spawnTimer = isFinalTen ? 0.32 : 0.48;
            const roll = Math.random();
            let kind: SkyObjectKind = 'star';
            let radius = 20;
            let vy = 225 + Math.random() * 95;
            let vx = (Math.random() - 0.5) * 75;
            if (roll < 0.17) {
              kind = 'meteor';
              radius = 22;
              vy = 250 + Math.random() * 110;
            } else if (roll < 0.25) {
              kind = 'magnet';
              radius = 18;
              vy = 210;
            } else if (roll < 0.41) {
              kind = 'comet';
              radius = 22;
              vy = 310 + Math.random() * 85;
              vx = (Math.random() - 0.5) * 165;
            }

            if (skyObjects.length >= 26) skyObjects.shift();
            skyObjects.push({
              id: nextObjId++,
              kind,
              x: 80 + Math.random() * (ARENA_W - 160),
              y: -30,
              vx,
              vy,
              rot: Math.random() * Math.PI * 2,
              vRot: (Math.random() - 0.5) * 3.8,
              radius,
              trail: [],
            });
          }

          const keys = keysHeldRef.current;

          players.forEach((p) => {
            if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
            if (p.dashTimer > 0) p.dashTimer = Math.max(0, p.dashTimer - dt);
            if (p.magnetTimer > 0) p.magnetTimer = Math.max(0, p.magnetTimer - dt);
            if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);

            if (padDashQueueRef.current[p.id]) {
              padDashQueueRef.current[p.id] = false;
              triggerDash(p);
            }

            let ix = 0;

            if (p.isAi) {
              // Smart AI seeks best star/comet/magnet and dodges nearby meteors
              let bestTarget: FallingSkyObj | null = null;
              let bestVal = -Infinity;
              for (const obj of skyObjects) {
                if (obj.kind === 'meteor') continue;
                const val =
                  (obj.kind === 'comet' ? 180 : obj.kind === 'magnet' ? 150 : 95) -
                  Math.abs(obj.x - p.x) * 0.45 -
                  Math.abs(p.y - obj.y) * 0.25;
                if (val > bestVal) {
                  bestVal = val;
                  bestTarget = obj;
                }
              }
              if (bestTarget) {
                ix = Math.sign(bestTarget.x - p.x) * (Math.abs(bestTarget.x - p.x) > 12 ? 1 : 0);
              }
              // Avoid falling meteor directly above
              for (const m of skyObjects) {
                if (m.kind === 'meteor' && m.y > p.y - 140 && m.y < p.y + 15 && Math.abs(m.x - p.x) < 58) {
                  ix = p.x >= m.x ? 1 : -1;
                  if (p.dashCooldown <= 0) triggerDash(p);
                }
              }
            } else if (playerCount === 1 && canvasPointerXRef.current.active) {
              const dx = canvasPointerXRef.current.x - p.x;
              if (Math.abs(dx) > 6) ix = Math.max(-1, Math.min(1, dx / 45));
            } else {
              ix += padSteerRef.current[p.id] ?? 0;
              if (p.id === 1) {
                if (keys.has('KeyA') || (playerCount === 1 && keys.has('ArrowLeft'))) ix -= 1;
                if (keys.has('KeyD') || (playerCount === 1 && keys.has('ArrowRight'))) ix += 1;
              } else if (p.id === 2) {
                if (keys.has('ArrowLeft')) ix -= 1;
                if (keys.has('ArrowRight')) ix += 1;
              } else if (p.id === 3) {
                if (keys.has('KeyJ')) ix -= 1;
                if (keys.has('KeyL')) ix += 1;
              } else if (p.id === 4) {
                if (keys.has('KeyF')) ix -= 1;
                if (keys.has('KeyH')) ix += 1;
              }
            }

            if (p.stunTimer <= 0 && Math.abs(ix) > 0.08) {
              const spd = 430 * (p.dashTimer > 0 ? 1.8 : 1);
              p.vx = Math.max(-1, Math.min(1, ix)) * spd;
            } else {
              p.vx *= 0.82;
            }

            p.x = Math.max(58, Math.min(ARENA_W - 58, p.x + p.vx * dt));
            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 7) p.trail.shift();
          });

          // Update & collide falling objects
          for (let i = skyObjects.length - 1; i >= 0; i--) {
            const obj = skyObjects[i];

            // Magnet attraction for non-meteors
            if (obj.kind !== 'meteor') {
              for (const p of players) {
                if (p.magnetTimer > 0) {
                  const dx = p.x - obj.x;
                  const dy = p.y - obj.y;
                  const dist = Math.hypot(dx, dy);
                  if (dist < 240 && dist > 1) {
                    obj.x += (dx / dist) * 280 * dt;
                    obj.y += (dy / dist) * 180 * dt;
                  }
                }
              }
            }

            obj.x += obj.vx * dt;
            obj.y += obj.vy * dt;
            obj.rot += obj.vRot * dt;
            if (obj.x < 35 || obj.x > ARENA_W - 35) obj.vx *= -1;

            obj.trail.push({ x: obj.x, y: obj.y });
            if (obj.trail.length > 6) obj.trail.shift();

            let caught = false;
            for (const p of players) {
              const dx = Math.abs(obj.x - p.x);
              const dy = Math.abs(obj.y - p.y);
              if (dx < 46 + obj.radius * 0.5 && dy < 24 + obj.radius * 0.5) {
                caught = true;
                if (obj.kind === 'meteor') {
                  p.score = Math.max(0, p.score - 16);
                  p.combo = 0;
                  p.stunTimer = 0.6;
                  screenShake = 0.45;
                  soundEngine.playMeteorHit();
                  spawnBurst(obj.x, obj.y, '#EF4444', 20);
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: obj.x,
                    y: obj.y - 24,
                    text: 'METEOR! -16',
                    color: '#FCA5A5',
                    life: 0.95,
                  });
                } else if (obj.kind === 'magnet') {
                  p.magnetTimer = 5.5;
                  p.score += 10 * mult;
                  soundEngine.playPowerUp();
                  spawnBurst(obj.x, obj.y, '#E879F9', 16);
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: obj.x,
                    y: obj.y - 24,
                    text: 'STAR MAGNET!',
                    color: '#F5D0FE',
                    life: 1.0,
                  });
                } else {
                  const isComet = obj.kind === 'comet';
                  p.starsCaught += 1;
                  if (isComet) p.cometsCaught += 1;
                  p.combo = Math.min(6, p.combo + 1);
                  if (p.combo > p.maxCombo) p.maxCombo = p.combo;
                  const pts = ((isComet ? 28 : 12) + (p.combo >= 2 ? (p.combo - 1) * 2 : 0)) * mult;
                  p.score += pts;
                  soundEngine.playStarCatch(isComet);
                  spawnBurst(obj.x, obj.y, isComet ? '#38BDF8' : '#FACC15', isComet ? 20 : 12);
                  if (callouts.length >= 14) callouts.shift();
                  callouts.push({
                    x: obj.x,
                    y: obj.y - 24,
                    text: isComet ? `+${pts} COMET!` : `+${pts}`,
                    color: isComet ? '#BAE6FD' : '#FEF08A',
                    life: 0.85,
                  });
                }
                syncHud();
                break;
              }
            }

            if (caught || obj.y > ARENA_H + 50) {
              skyObjects.splice(i, 1);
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
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      window.removeEventListener('pointermove', onCanvasPointerMove);
      window.removeEventListener('pointerup', onCanvasPointerUp);
      window.removeEventListener('pointercancel', onCanvasPointerUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padSteerRef.current[slotId] = 0;
    padDashQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = Math.max(-1, Math.min(1, (e.clientX - origin.x) / 26));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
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
        aria-label={`${slot.label} steer left/right and star dash`}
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
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Star Catcher"
        subtitle="Drag pad / keys Left-Right to catch stars & comets · Tap corner / Space to Dash · Dodge meteors!"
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
                  : 'border-amber-400/50 bg-[#141824] text-amber-200'
              }`}
            >
              <Timer className="h-3 w-3 text-amber-300" />
              {timeLeft}s
            </span>
            {hudPlayers.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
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
                {p.combo >= 3 && <Flame className="h-3 w-3 text-amber-300" />}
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
          gameTitle="Star Catcher"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Star Catcher"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
