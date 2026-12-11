import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hammer, Hand, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type MoleKind = 'normal' | 'golden' | 'helmet';

interface Burrow {
  id: number;
  cx: number;
  cy: number;
  state: 'empty' | 'rising' | 'up' | 'sinking';
  kind: MoleKind;
  pop: number; // 0..1 height
  upTimer: number;
  bonked: boolean;
  waitTimer: number;
}

interface MalletPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  swingTimer: number;
  swingCooldown: number;
  stunTimer: number;
  score: number;
  bonks: number;
  goldenBonks: number;
  combo: number;
  maxCombo: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;

export const WhackAMoleGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<MalletPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padWhackQueueRef = useRef<Record<number, boolean>>({});
  const canvasTapTargetRef = useRef<{ active: boolean; x: number; y: number; whack: boolean }>({
    active: false,
    x: ARENA_W / 2,
    y: ARENA_H / 2,
    whack: false,
  });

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

    // 3x3 garden burrow layout
    const burrows: Burrow[] = [];
    const cols = 3;
    const rows = 3;
    const spanX = 250;
    const spanY = 148;
    const x0 = ARENA_W / 2 - spanX;
    const y0 = ARENA_H / 2 - spanY + 34;

    let bid = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        burrows.push({
          id: bid++,
          cx: x0 + c * spanX + (r % 2 === 1 ? 18 : -18),
          cy: y0 + r * spanY,
          state: 'empty',
          kind: 'normal',
          pop: 0,
          upTimer: 0,
          bonked: false,
          waitTimer: 0.4 + Math.random() * 1.6,
        });
      }
    }

    const total = playerCount === 1 ? 2 : playerCount;
    const spawns = [
      { x: ARENA_W * 0.34, y: ARENA_H * 0.65 },
      { x: ARENA_W * 0.66, y: ARENA_H * 0.65 },
      { x: ARENA_W * 0.34, y: ARENA_H * 0.38 },
      { x: ARENA_W * 0.66, y: ARENA_H * 0.38 },
    ];

    const players: MalletPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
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
        swingTimer: 0,
        swingCooldown: 0,
        stunTimer: 0,
        score: 0,
        bonks: 0,
        goldenBonks: 0,
        combo: 0,
        maxCombo: 0,
      };
    });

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

    const flowers = Array.from({ length: 18 }, (_, i) => ({
      x: 75 + ((i * 187) % (ARENA_W - 150)),
      y: 120 + ((i * 93) % (ARENA_H - 170)),
      color: i % 3 === 0 ? '#FEF08A' : i % 3 === 1 ? '#F9A8D4' : '#BAE6FD',
      phase: i * 0.7,
    }));

    let countdownTimer = 1.9;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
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
          vy: Math.sin(a) * spd - 45,
          color: i % 3 === 0 ? '#FEF08A' : color,
          life: 0.4 + Math.random() * 0.35,
          size: 3 + Math.random() * 4.5,
        });
      }
    };

    const whackAt = (p: MalletPlayer, isFinalTen: boolean) => {
      if (p.swingCooldown > 0 || p.stunTimer > 0) return;
      p.swingTimer = 0.22;
      p.swingCooldown = 0.26;
      const mult = isFinalTen ? 2 : 1;

      let hitBurrow: Burrow | null = null;
      let bestDist = 74;
      for (const b of burrows) {
        if (b.state === 'empty' || b.bonked || b.pop < 0.28) continue;
        const d = Math.hypot(p.x - b.cx, p.y - (b.cy - b.pop * 26));
        if (d < bestDist) {
          bestDist = d;
          hitBurrow = b;
        }
      }

      if (!hitBurrow) {
        soundEngine.playClick();
        if (shockwaves.length >= 16) shockwaves.shift();
        shockwaves.push({ x: p.x, y: p.y, r: 10, color: 'rgba(255,255,255,0.45)', life: 0.25 });
        return;
      }

      hitBurrow.bonked = true;
      hitBurrow.state = 'sinking';

      if (hitBurrow.kind === 'helmet') {
        p.score = Math.max(0, p.score - 15);
        p.combo = 0;
        p.stunTimer = 0.55;
        soundEngine.playMoleBonk('helmet');
        spawnBurst(hitBurrow.cx, hitBurrow.cy - 22, '#94A3B8', 16);
        if (shockwaves.length >= 16) shockwaves.shift();
        shockwaves.push({ x: hitBurrow.cx, y: hitBurrow.cy - 18, r: 16, color: '#EF4444', life: 0.38 });
        if (callouts.length >= 14) callouts.shift();
        callouts.push({
          x: hitBurrow.cx,
          y: hitBurrow.cy - 48,
          text: 'HELMET CLANG! -15',
          color: '#FCA5A5',
          life: 1.0,
        });
      } else {
        p.bonks += 1;
        p.combo = Math.min(6, p.combo + 1);
        if (p.combo > p.maxCombo) p.maxCombo = p.combo;
        const isGold = hitBurrow.kind === 'golden';
        if (isGold) p.goldenBonks += 1;
        const base = isGold ? 30 : 12;
        const comboBonus = p.combo >= 2 ? (p.combo - 1) * 3 : 0;
        const pts = (base + comboBonus) * mult;
        p.score += pts;

        soundEngine.playMoleBonk(isGold ? 'golden' : 'normal');
        spawnBurst(hitBurrow.cx, hitBurrow.cy - 24, isGold ? '#FACC15' : p.color, isGold ? 22 : 14);
        if (shockwaves.length >= 16) shockwaves.shift();
        shockwaves.push({
          x: hitBurrow.cx,
          y: hitBurrow.cy - 16,
          r: 14,
          color: isGold ? '#FDE047' : p.color,
          life: 0.36,
        });
        if (callouts.length >= 14) callouts.shift();
        callouts.push({
          x: hitBurrow.cx,
          y: hitBurrow.cy - 52,
          text: isGold
            ? `+${pts} GOLDEN MOLE!`
            : p.combo >= 3
            ? `+${pts} · ${p.combo}x BONK!`
            : `+${pts}`,
          color: isGold ? '#FEF08A' : '#86EFAC',
          life: 0.95,
        });
      }
      syncHud();
    };

    const keyDown = (e: KeyboardEvent) => {
      keysHeldRef.current.add(e.code);
      if (e.repeat || isPausedRef.current || finished || countdownTimer > 0) return;
      const isFinalTen = remaining <= 10;
      const code = e.code;
      if (code === 'Space') {
        e.preventDefault();
        const p1 = players.find((p) => p.id === 1 && !p.isAi);
        if (p1) whackAt(p1, isFinalTen);
      } else if (code === 'Enter') {
        e.preventDefault();
        const p2 = players.find((p) => p.id === 2 && !p.isAi);
        if (p2) whackAt(p2, isFinalTen);
      } else if (code === 'KeyU') {
        const p3 = players.find((p) => p.id === 3 && !p.isAi);
        if (p3) whackAt(p3, isFinalTen);
      } else if (code === 'KeyR') {
        const p4 = players.find((p) => p.id === 4 && !p.isAi);
        if (p4) whackAt(p4, isFinalTen);
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (playerCount !== 1 || isPausedRef.current || finished || countdownTimer > 0) return;
      const { x, y } = clientToArena(canvas, e.clientX, e.clientY, ARENA_W, ARENA_H);
      canvasTapTargetRef.current = { active: true, x, y, whack: true };
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);

    const drawBurrow = (b: Burrow) => {
      ctx.save();
      ctx.translate(b.cx, b.cy);
      ctx.scale(1.16, 1.16);
      ctx.translate(-b.cx, -b.cy);
      // Back earthen rim
      ctx.fillStyle = '#451A03';
      ctx.beginPath();
      ctx.ellipse(b.cx, b.cy, 62, 24, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1C0D05';
      ctx.beginPath();
      ctx.ellipse(b.cx, b.cy + 2, 52, 18, 0, 0, Math.PI * 2);
      ctx.fill();

      // Clip mole inside burrow mouth
      if (b.pop > 0.02) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(b.cx - 56, b.cy - 115, 112, 118);
        ctx.clip();

        const moleY = b.cy + 42 - b.pop * 72;
        const bodyGrad = ctx.createRadialGradient(b.cx - 10, moleY - 12, 5, b.cx, moleY + 8, 44);
        if (b.kind === 'golden') {
          bodyGrad.addColorStop(0, '#FEF9C3');
          bodyGrad.addColorStop(0.5, '#FACC15');
          bodyGrad.addColorStop(1, '#A16207');
        } else {
          bodyGrad.addColorStop(0, '#D97706');
          bodyGrad.addColorStop(0.55, '#92400E');
          bodyGrad.addColorStop(1, '#451A03');
        }

        // Mole dome
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.arc(b.cx, moleY + 6, 34, Math.PI, 0);
        ctx.lineTo(b.cx + 34, moleY + 54);
        ctx.lineTo(b.cx - 34, moleY + 54);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = b.kind === 'golden' ? '#FEF08A' : '#78350F';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Tiny paws
        ctx.fillStyle = '#FDBA74';
        ctx.beginPath();
        ctx.ellipse(b.cx - 22, moleY + 28, 8, 5, -0.3, 0, Math.PI * 2);
        ctx.ellipse(b.cx + 22, moleY + 28, 8, 5, 0.3, 0, Math.PI * 2);
        ctx.fill();

        if (b.kind === 'helmet') {
          // Riveted Steel Hard-Hat
          const helm = ctx.createLinearGradient(b.cx - 38, moleY - 30, b.cx + 38, moleY + 4);
          helm.addColorStop(0, '#F8FAFC');
          helm.addColorStop(0.5, '#94A3B8');
          helm.addColorStop(1, '#334155');
          ctx.fillStyle = helm;
          ctx.beginPath();
          ctx.arc(b.cx, moleY + 4, 37, Math.PI, 0);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.stroke();
          // Brim
          ctx.fillStyle = '#475569';
          ctx.beginPath();
          ctx.roundRect(b.cx - 42, moleY + 1, 84, 7, 3.5);
          ctx.fill();
        } else if (b.kind === 'golden') {
          // Tiny Ruby Crown
          ctx.fillStyle = '#FEF08A';
          ctx.beginPath();
          ctx.moveTo(b.cx - 14, moleY - 24);
          ctx.lineTo(b.cx - 10, moleY - 38);
          ctx.lineTo(b.cx - 3, moleY - 28);
          ctx.lineTo(b.cx, moleY - 41);
          ctx.lineTo(b.cx + 3, moleY - 28);
          ctx.lineTo(b.cx + 10, moleY - 38);
          ctx.lineTo(b.cx + 14, moleY - 24);
          ctx.closePath();
          ctx.fill();
        }

        // Expressive eyes + rosy snout
        if (b.bonked) {
          ctx.strokeStyle = '#0F172A';
          ctx.lineWidth = 2.6;
          for (const ex of [b.cx - 11, b.cx + 11]) {
            ctx.beginPath();
            ctx.moveTo(ex - 4, moleY + 2);
            ctx.lineTo(ex + 4, moleY + 10);
            ctx.moveTo(ex + 4, moleY + 2);
            ctx.lineTo(ex - 4, moleY + 10);
            ctx.stroke();
          }
        } else {
          ctx.fillStyle = '#0F172A';
          ctx.beginPath();
          ctx.arc(b.cx - 11, moleY + 6, 4.2, 0, Math.PI * 2);
          ctx.arc(b.cx + 11, moleY + 6, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(b.cx - 12.2, moleY + 4.5, 1.5, 0, Math.PI * 2);
          ctx.arc(b.cx + 9.8, moleY + 4.5, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Snout & nose
        ctx.fillStyle = '#FDE68A';
        ctx.beginPath();
        ctx.ellipse(b.cx, moleY + 17, 13, 8.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FB7185';
        ctx.beginPath();
        ctx.ellipse(b.cx, moleY + 14, 6, 4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      // Front raised soil lip
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(b.cx, b.cy + 2, 58, 21, 0, 0.1, Math.PI - 0.1);
      ctx.stroke();
      ctx.restore();
    };

    const drawMallet = (p: MalletPlayer) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1.26, 1.26);

      // Soft ground target ring
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(0, 6, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      const swingAngle = p.swingTimer > 0 ? -0.95 * Math.sin((p.swingTimer / 0.22) * Math.PI) : 0.22;
      ctx.rotate(swingAngle);

      // Ash wood handle
      const handle = ctx.createLinearGradient(10, -2, 42, 34);
      handle.addColorStop(0, '#FDE68A');
      handle.addColorStop(1, '#92400E');
      ctx.fillStyle = handle;
      ctx.beginPath();
      ctx.roundRect(6, -5, 42, 10, 5);
      ctx.fill();

      // Cushioned Mallet Barrel Head
      const headGrad = ctx.createLinearGradient(-22, -22, 22, 22);
      headGrad.addColorStop(0, '#FFFFFF');
      headGrad.addColorStop(0.22, p.color);
      headGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.roundRect(-24, -18, 36, 36, 10);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Player label on mallet cap
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, -6, 0);

      ctx.restore();
    };

    const renderScene = () => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#064E3B');

      // Sunlit sky & distant rolling hills
      const sky = ctx.createLinearGradient(0, stage.visibleTop, 0, stage.visibleBottom);
      sky.addColorStop(0, '#38BDF8');
      sky.addColorStop(0.24, '#BAE6FD');
      sky.addColorStop(0.26, '#15803D');
      sky.addColorStop(1, '#064E3B');
      ctx.fillStyle = sky;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Rolling emerald meadow turf
      const lawnRx = Math.max(620, stage.visibleW * 0.68);
      const lawn = ctx.createRadialGradient(ARENA_W / 2, ARENA_H * 0.6, 80, ARENA_W / 2, ARENA_H * 0.6, lawnRx);
      lawn.addColorStop(0, '#22C55E');
      lawn.addColorStop(0.65, '#15803D');
      lawn.addColorStop(1, '#052E16');
      ctx.fillStyle = lawn;
      ctx.beginPath();
      ctx.ellipse(ARENA_W / 2, ARENA_H * 0.62, lawnRx, Math.max(310, stage.visibleH * 0.56), 0, 0, Math.PI * 2);
      ctx.fill();

      // Wooden Garden Fence along horizon
      ctx.fillStyle = '#FEF3C7';
      ctx.beginPath();
      ctx.roundRect(stage.visibleLeft, 86, stage.visibleW, 12, 4);
      ctx.fill();
      const startFenceX = Math.floor(stage.visibleLeft / 44) * 44 + 18;
      for (let fx = startFenceX; fx < stage.visibleRight; fx += 44) {
        ctx.beginPath();
        ctx.moveTo(fx, 104);
        ctx.lineTo(fx, 68);
        ctx.lineTo(fx + 13, 56);
        ctx.lineTo(fx + 26, 68);
        ctx.lineTo(fx + 26, 104);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#D97706';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // Swaying meadow wildflowers
      for (const fl of flowers) {
        const sway = Math.sin(elapsed * 2.5 + fl.phase) * 3;
        ctx.fillStyle = fl.color;
        ctx.beginPath();
        ctx.arc(fl.x + sway, fl.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(fl.x + sway, fl.y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Burrows & popping moles
      burrows.forEach(drawBurrow);

      // Shockwaves
      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Mallets
      players.forEach(drawMallet);

      // Star/soil bursts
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
        scoreLabel: `${p.score} pts · ${p.bonks} bonks`,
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
            ? '2v2 Meadow Draw!'
            : aWins
            ? 'Team A (P1 + P3) Rules the Garden!'
            : 'Team B (P2 + P4) Rules the Garden!';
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
          winners.length > 1 ? 'Garden Mallet Tie!' : `${winners[0].name} Wins the Meadow!`;
        subline = `${topScore} pts · ${winners[0].bonks} moles bonked`;
      }

      const totalBonks = players.reduce((acc, p) => acc + p.bonks, 0);
      const totalGold = players.reduce((acc, p) => acc + p.goldenBonks, 0);
      const topCombo = Math.max(...players.map((p) => p.maxCombo), 0);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Moles Bonked: ${totalBonks}`,
          `Golden Moles: ${totalGold}`,
          `Peak Combo: ${topCombo}x`,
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

        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.vy += 320 * dt;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          shockwaves[i].r += 210 * dt;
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
            if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          const isFinalTen = remaining <= 10;

          // Update burrows
          for (const b of burrows) {
            if (b.state === 'empty') {
              b.waitTimer -= dt;
              if (b.waitTimer <= 0) {
                const roll = Math.random();
                b.kind = roll < 0.16 ? 'helmet' : roll < 0.34 ? 'golden' : 'normal';
                b.bonked = false;
                b.state = 'rising';
                b.pop = 0;
                b.upTimer = isFinalTen ? 0.95 + Math.random() * 0.45 : 1.15 + Math.random() * 0.55;
              }
            } else if (b.state === 'rising') {
              b.pop = Math.min(1, b.pop + dt * 5.2);
              if (b.pop >= 1) b.state = 'up';
            } else if (b.state === 'up') {
              b.upTimer -= dt;
              if (b.upTimer <= 0) b.state = 'sinking';
            } else if (b.state === 'sinking') {
              b.pop = Math.max(0, b.pop - dt * (b.bonked ? 7.5 : 4.2));
              if (b.pop <= 0) {
                b.state = 'empty';
                b.waitTimer = (isFinalTen ? 0.32 : 0.65) + Math.random() * 1.1;
              }
            }
          }

          const keys = keysHeldRef.current;

          players.forEach((p) => {
            if (p.swingTimer > 0) p.swingTimer = Math.max(0, p.swingTimer - dt);
            if (p.swingCooldown > 0) p.swingCooldown = Math.max(0, p.swingCooldown - dt);
            if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);

            if (padWhackQueueRef.current[p.id]) {
              padWhackQueueRef.current[p.id] = false;
              whackAt(p, isFinalTen);
            }

            let ix = 0;
            let iy = 0;

            if (p.isAi) {
              // Smart AI targets golden moles first, skips helmeted decoys
              let bestBurrow: Burrow | null = null;
              let bestVal = -Infinity;
              for (const b of burrows) {
                if (b.state === 'empty' || b.bonked || b.kind === 'helmet' || b.pop < 0.2) continue;
                const d = Math.hypot(b.cx - p.x, b.cy - 20 - p.y);
                const val = (b.kind === 'golden' ? 260 : 120) - d;
                if (val > bestVal) {
                  bestVal = val;
                  bestBurrow = b;
                }
              }
              if (bestBurrow) {
                ix = bestBurrow.cx - p.x;
                iy = bestBurrow.cy - 20 - p.y;
                if (Math.hypot(ix, iy) < 36 && p.swingCooldown <= 0) {
                  whackAt(p, isFinalTen);
                }
              } else {
                ix = ARENA_W * 0.5 - p.x;
                iy = ARENA_H * 0.55 - p.y;
              }
            } else if (playerCount === 1 && canvasTapTargetRef.current.active) {
              const tgt = canvasTapTargetRef.current;
              p.x = Math.max(70, Math.min(ARENA_W - 70, tgt.x));
              p.y = Math.max(120, Math.min(ARENA_H - 60, tgt.y));
              if (tgt.whack) {
                tgt.whack = false;
                tgt.active = false;
                whackAt(p, isFinalTen);
              }
              return;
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
              const spd = p.isAi ? 330 : 375;
              p.vx = (ix / mag) * spd;
              p.vy = (iy / mag) * spd;
            } else {
              p.vx *= 0.8;
              p.vy *= 0.8;
            }

            p.x = Math.max(70, Math.min(ARENA_W - 70, p.x + p.vx * dt));
            p.y = Math.max(120, Math.min(ARENA_H - 60, p.y + p.vy * dt));
          });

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
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    padWhackQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = {
      x: Math.max(-1, Math.min(1, (e.clientX - origin.x) / 40)),
      y: Math.max(-1, Math.min(1, (e.clientY - origin.y) / 40)),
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

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} move mallet and whack`}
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
          <Hammer className="h-4 w-4" aria-hidden="true" />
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
        title="Whack A Mole"
        subtitle="Drag pad / keys to move mallet · Tap corner / Space (or tap moles in 1P) to Whack · Dodge helmets!"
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(245,158,11,0.85)]">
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
          gameTitle="Whack A Mole"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Whack A Mole"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
