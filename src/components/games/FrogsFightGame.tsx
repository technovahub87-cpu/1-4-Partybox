import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Sparkles, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface PondFrog {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  hopTimer: number;
  tongueTimer: number;
  tongueCooldown: number;
  tongueReach: number;
  respawnTimer: number;
  score: number;
  fliesCaught: number;
  knockouts: number;
  streak: number;
}

interface PondFly {
  id: number;
  x: number;
  y: number;
  golden: boolean;
  phase: number;
}

interface LilyPad {
  cx: number;
  cy: number;
  r: number;
  notchAngle: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;
const POND_R = 258;

export const FrogsFightGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<PondFrog[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padTongueQueueRef = useRef<Record<number, boolean>>({});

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

    const cx0 = ARENA_W / 2;
    const cy0 = ARENA_H / 2 + 8;

    const lilyPads: LilyPad[] = [
      { cx: cx0, cy: cy0, r: 108, notchAngle: 0.4 },
      { cx: cx0 - 135, cy: cy0 - 68, r: 84, notchAngle: 2.3 },
      { cx: cx0 + 135, cy: cy0 - 68, r: 84, notchAngle: -0.9 },
      { cx: cx0 - 135, cy: cy0 + 78, r: 84, notchAngle: 1.5 },
      { cx: cx0 + 135, cy: cy0 + 78, r: 84, notchAngle: -2.1 },
    ];

    const total = playerCount === 1 ? 2 : playerCount;
    const spawns = [
      { x: cx0 - 125, y: cy0 + 70, face: -0.6 },
      { x: cx0 + 125, y: cy0 - 65, face: 2.5 },
      { x: cx0 - 125, y: cy0 - 65, face: 0.6 },
      { x: cx0 + 125, y: cy0 + 70, face: -2.5 },
    ];

    const players: PondFrog[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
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
        facing: sp.face,
        hopTimer: 0,
        tongueTimer: 0,
        tongueCooldown: 0,
        tongueReach: 0,
        respawnTimer: 0,
        score: 0,
        fliesCaught: 0,
        knockouts: 0,
        streak: 0,
      };
    });

    const isTeammate = (a: PondFrog, b: PondFrog) => {
      if (selectedMode !== '2v2') return false;
      return (a.id === 1 || a.id === 3) === (b.id === 1 || b.id === 3);
    };

    const flies: PondFly[] = [];
    let nextFlyId = 1;
    let flySpawnTimer = 0.6;

    const ripples: Array<{ x: number; y: number; r: number; color: string; life: number }> = [];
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

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 90) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 60 + Math.random() * 195;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life: 0.4 + Math.random() * 0.35,
          size: 3 + Math.random() * 4,
        });
      }
    };

    const snapTongue = (p: PondFrog, isFinalTen: boolean) => {
      if (p.tongueCooldown > 0 || p.respawnTimer > 0) return;
      p.tongueTimer = 0.24;
      p.tongueCooldown = 0.46;
      p.tongueReach = 0;
      const mult = isFinalTen ? 2 : 1;

      soundEngine.playFrogTongue();
      if (ripples.length >= 18) ripples.shift();
      ripples.push({ x: p.x, y: p.y, r: 22, color: 'rgba(134, 239, 172, 0.7)', life: 0.4 });

      const tipMax = 148;
      const ux = Math.cos(p.facing);
      const uy = Math.sin(p.facing);

      // Check catching dragonflies along tongue ray
      for (let fi = flies.length - 1; fi >= 0; fi--) {
        const f = flies[fi];
        const dx = f.x - p.x;
        const dy = f.y - p.y;
        const proj = dx * ux + dy * uy;
        const perp = Math.abs(dx * -uy + dy * ux);
        if (proj > 10 && proj < tipMax + 18 && perp < 32) {
          const pts = (f.golden ? 22 : 12) * mult;
          p.score += pts;
          p.fliesCaught += 1;
          p.streak += 1;
          soundEngine.playOrbEat(f.golden ? 'gold' : 'pearl');
          spawnBurst(f.x, f.y, f.golden ? '#FACC15' : '#4ADE80', 14);
          if (callouts.length >= 14) callouts.shift();
          callouts.push({
            x: f.x,
            y: f.y - 20,
            text: f.golden ? `+${pts} GOLDEN FLY!` : `+${pts}`,
            color: f.golden ? '#FEF08A' : '#86EFAC',
            life: 0.9,
          });
          flies.splice(fi, 1);
          syncHud();
          return;
        }
      }

      // Check tongue-shoving rival frogs
      for (const other of players) {
        if (other.id === p.id || other.respawnTimer > 0 || isTeammate(p, other)) continue;
        const dx = other.x - p.x;
        const dy = other.y - p.y;
        const proj = dx * ux + dy * uy;
        const perp = Math.abs(dx * -uy + dy * ux);
        if (proj > 12 && proj < tipMax + 16 && perp < 34) {
          const shove = 420;
          other.vx += ux * shove;
          other.vy += uy * shove;
          const pts = 10 * mult;
          p.score += pts;
          soundEngine.playClash(1.1);
          if (ripples.length >= 18) ripples.shift();
          ripples.push({ x: other.x, y: other.y, r: 18, color: '#FB7185', life: 0.45 });
          spawnBurst(other.x, other.y, '#FB7185', 14);
          if (callouts.length >= 14) callouts.shift();
          callouts.push({
            x: other.x,
            y: other.y - 26,
            text: `TONGUE SLAP! +${pts}`,
            color: '#FDE047',
            life: 0.85,
          });

          // If pushed beyond pond edge -> instant knockout!
          if (Math.hypot(other.x + ux * 28 - cx0, other.y + uy * 28 - cy0) > POND_R - 10) {
            const koPts = 25 * mult;
            p.score += koPts;
            p.knockouts += 1;
            p.streak += 1;
            other.respawnTimer = 1.25;
            soundEngine.playFrogSplash();
            spawnBurst(other.x, other.y, '#38BDF8', 22);
            if (callouts.length >= 14) callouts.shift();
            callouts.push({
              x: other.x,
              y: other.y - 44,
              text: `SPLASH KO! +${koPts}`,
              color: '#38BDF8',
              life: 1.15,
            });
          }
          syncHud();
          break;
        }
      }
    };

    const keyDown = (e: KeyboardEvent) => {
      keysHeldRef.current.add(e.code);
      if (e.repeat || isPausedRef.current || finished || countdownTimer > 0) return;
      const isFinalTen = remaining <= 10;
      const code = e.code;
      if (code === 'Space') {
        e.preventDefault();
        const p1 = players.find((p) => p.id === 1 && !p.isAi);
        if (p1) snapTongue(p1, isFinalTen);
      } else if (code === 'Enter') {
        e.preventDefault();
        const p2 = players.find((p) => p.id === 2 && !p.isAi);
        if (p2) snapTongue(p2, isFinalTen);
      } else if (code === 'KeyU') {
        const p3 = players.find((p) => p.id === 3 && !p.isAi);
        if (p3) snapTongue(p3, isFinalTen);
      } else if (code === 'KeyR') {
        const p4 = players.find((p) => p.id === 4 && !p.isAi);
        if (p4) snapTongue(p4, isFinalTen);
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    const drawFrog = (p: PondFrog) => {
      if (p.respawnTimer > 0) return;
      ctx.save();

      // Elastic Pink Tongue Snap
      if (p.tongueTimer > 0) {
        const prog = Math.sin((p.tongueTimer / 0.24) * Math.PI);
        const reach = prog * 145;
        const tx = p.x + Math.cos(p.facing) * reach;
        const ty = p.y + Math.sin(p.facing) * reach;

        ctx.strokeStyle = '#FB7185';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x + Math.cos(p.facing) * 14, p.y + Math.sin(p.facing) * 14);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.fillStyle = '#F43F5E';
        ctx.beginPath();
        ctx.arc(tx, ty, 7.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.translate(p.x, p.y);
      ctx.rotate(p.facing);

      const hopStretch = 1 + Math.sin(p.hopTimer) * 0.08;
      ctx.scale(hopStretch * 1.32, (2 - hopStretch) * 1.32);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(-2, 5, 23, 19, 0, 0, Math.PI * 2);
      ctx.fill();

      // Articulated hind legs
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#052E16';
      ctx.lineWidth = 2;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(-10, side * 16, 11, 6.5, side * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Glossy Frog Body
      const fg = ctx.createRadialGradient(-4, -5, 3, 0, 0, 22);
      fg.addColorStop(0, '#FFFFFF');
      fg.addColorStop(0.28, p.color);
      fg.addColorStop(1, '#0F172A');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.ellipse(0, 0, 21, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Rosy cheeks
      ctx.fillStyle = 'rgba(251, 113, 133, 0.55)';
      ctx.beginPath();
      ctx.arc(8, -11, 3.5, 0, Math.PI * 2);
      ctx.arc(8, 11, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Bulging Frog Eyes
      for (const ey of [-8.5, 8.5]) {
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(10, ey, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(11.8, ey, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Player Tag
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, p.x, p.y + 42);
    };

    const renderScene = () => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#0D9488',
        mid: '#0F766E',
        bottom: '#042F2E',
      });
      // Deep Emerald Pond Water across full visible stage
      const pondBg = ctx.createRadialGradient(
        cx0,
        cy0,
        60,
        cx0,
        cy0,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      pondBg.addColorStop(0, '#0D9488');
      pondBg.addColorStop(0.55, '#0F766E');
      pondBg.addColorStop(1, '#042F2E');
      ctx.fillStyle = pondBg;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Pond Safe Zone Water Ring
      ctx.strokeStyle = 'rgba(153, 246, 228, 0.25)';
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(cx0, cy0, POND_R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Animated Water Ripples
      for (const rp of ripples) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, rp.life * 1.8);
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Lush Overlapping Lily Pads
      for (const pad of lilyPads) {
        ctx.save();
        ctx.translate(pad.cx, pad.cy);
        ctx.rotate(pad.notchAngle + Math.sin(elapsed * 1.2 + pad.cx) * 0.04);

        // Soft shadow under pad
        ctx.fillStyle = 'rgba(2, 44, 34, 0.45)';
        ctx.beginPath();
        ctx.arc(3, 6, pad.r, 0.24, Math.PI * 2 - 0.24);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();

        const lg = ctx.createRadialGradient(-18, -18, 12, 0, 0, pad.r);
        lg.addColorStop(0, '#4ADE80');
        lg.addColorStop(0.65, '#16A34A');
        lg.addColorStop(1, '#14532D');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(0, 0, pad.r, 0.24, Math.PI * 2 - 0.24);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = '#86EFAC';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Radial lily veins
        ctx.strokeStyle = 'rgba(187, 247, 208, 0.26)';
        ctx.lineWidth = 1.4;
        for (let a = 0.6; a < Math.PI * 2 - 0.5; a += 0.78) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * (pad.r * 0.8), Math.sin(a) * (pad.r * 0.8));
          ctx.stroke();
        }
        ctx.restore();
      }

      // Hovering Dragonflies
      for (const f of flies) {
        const bobX = f.x + Math.sin(elapsed * 5 + f.phase) * 6;
        const bobY = f.y + Math.cos(elapsed * 6 + f.phase) * 5;
        const wingBeat = Math.sin(elapsed * 32) * 3;

        ctx.save();
        ctx.translate(bobX, bobY);
        ctx.scale(1.32, 1.32);
        // Translucent wings
        ctx.fillStyle = 'rgba(224, 242, 254, 0.82)';
        ctx.beginPath();
        ctx.ellipse(-6, -5 + wingBeat * 0.3, 8, 3.5, -0.5, 0, Math.PI * 2);
        ctx.ellipse(6, -5 - wingBeat * 0.3, 8, 3.5, 0.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = f.golden ? '#FACC15' : '#4ADE80';
        ctx.shadowColor = f.golden ? '#FDE047' : '#4ADE80';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.5, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }

      // Frogs
      players.forEach(drawFrog);

      // Droplets & bursts
      for (const pt of particles) {
        ctx.globalAlpha = Math.max(0, pt.life * 1.4);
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
        scoreLabel: `${p.score} pts · ${p.knockouts} KO`,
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
            ? '2v2 Pond Draw!'
            : aWins
            ? 'Team A (P1 + P3) Rules the Pond!'
            : 'Team B (P2 + P4) Rules the Pond!';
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
          winners.length > 1 ? 'Co-Kings of the Lily Pond!' : `${winners[0].name} Rules the Pond!`;
        subline = `${topScore} pts · ${winners[0].fliesCaught} flies & ${winners[0].knockouts} splash KOs`;
      }

      const totalFlies = players.reduce((acc, p) => acc + p.fliesCaught, 0);
      const totalKos = players.reduce((acc, p) => acc + p.knockouts, 0);
      const bestStreak = Math.max(...players.map((p) => p.streak), 0);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Flies Snagged: ${totalFlies}`,
          `Splash KOs: ${totalKos}`,
          `Top Streak: ${bestStreak}x`,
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
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
        }

        for (let i = ripples.length - 1; i >= 0; i--) {
          ripples[i].r += 160 * dt;
          ripples[i].life -= dt;
          if (ripples[i].life <= 0) ripples.splice(i, 1);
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

          flySpawnTimer -= dt;
          if (flySpawnTimer <= 0 && flies.length < 4) {
            flySpawnTimer = isFinalTen ? 0.95 : 1.35;
            const ang = Math.random() * Math.PI * 2;
            const rad = 25 + Math.random() * (POND_R - 75);
            flies.push({
              id: nextFlyId++,
              x: cx0 + Math.cos(ang) * rad,
              y: cy0 + Math.sin(ang) * rad,
              golden: Math.random() < 0.34,
              phase: Math.random() * Math.PI * 2,
            });
          }

          const keys = keysHeldRef.current;

          players.forEach((p, idx) => {
            if (p.tongueTimer > 0) p.tongueTimer = Math.max(0, p.tongueTimer - dt);
            if (p.tongueCooldown > 0) p.tongueCooldown = Math.max(0, p.tongueCooldown - dt);

            if (p.respawnTimer > 0) {
              p.respawnTimer -= dt;
              if (p.respawnTimer <= 0) {
                p.respawnTimer = 0;
                const sp = spawns[idx % spawns.length];
                p.x = sp.x;
                p.y = sp.y;
                p.vx = 0;
                p.vy = 0;
                if (ripples.length >= 18) ripples.shift();
                ripples.push({ x: p.x, y: p.y, r: 16, color: p.color, life: 0.45 });
              }
              return;
            }

            if (padTongueQueueRef.current[p.id]) {
              padTongueQueueRef.current[p.id] = false;
              snapTongue(p, isFinalTen);
            }

            let ix = 0;
            let iy = 0;

            if (p.isAi) {
              // Smart Frog AI: hunt nearest fly or push edge opponent
              let targetX = cx0;
              let targetY = cy0;
              let bestDist = Infinity;
              for (const f of flies) {
                const d = Math.hypot(f.x - p.x, f.y - p.y) - (f.golden ? 65 : 0);
                if (d < bestDist) {
                  bestDist = d;
                  targetX = f.x;
                  targetY = f.y;
                }
              }
              if (flies.length === 0) {
                const foe = players.find((o) => o.id !== p.id && o.respawnTimer <= 0);
                if (foe) {
                  targetX = foe.x;
                  targetY = foe.y;
                }
              }
              ix = targetX - p.x;
              iy = targetY - p.y;
              const d = Math.hypot(ix, iy);
              if (d < 138 && p.tongueCooldown <= 0) {
                p.facing = Math.atan2(iy, ix);
                snapTongue(p, isFinalTen);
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
            if (mag > 0.08) {
              const nx = ix / mag;
              const ny = iy / mag;
              p.vx += nx * 820 * dt;
              p.vy += ny * 820 * dt;
              p.facing = Math.atan2(ny, nx);
              p.hopTimer += dt * 14;
            }

            p.vx *= Math.pow(0.06, dt);
            p.vy *= Math.pow(0.06, dt);
            p.x += p.vx * dt;
            p.y += p.vy * dt;

            // Check pond ring boundary knockout
            if (Math.hypot(p.x - cx0, p.y - cy0) > POND_R) {
              p.respawnTimer = 1.2;
              p.score = Math.max(0, p.score - 10);
              soundEngine.playFrogSplash();
              if (ripples.length >= 18) ripples.shift();
              ripples.push({ x: p.x, y: p.y, r: 20, color: '#38BDF8', life: 0.5 });
              spawnBurst(p.x, p.y, '#38BDF8', 18);
              if (callouts.length >= 14) callouts.shift();
              callouts.push({
                x: p.x,
                y: p.y - 24,
                text: 'SPLASH! -10',
                color: '#7DD3FC',
                life: 0.9,
              });
            }
          });

          // Frog-to-frog elastic bump
          for (let i = 0; i < players.length; i++) {
            for (let j = i + 1; j < players.length; j++) {
              const a = players[i];
              const b = players[j];
              if (a.respawnTimer > 0 || b.respawnTimer > 0) continue;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const dist = Math.hypot(dx, dy);
              if (dist < 42 && dist > 0.01) {
                const nx = dx / dist;
                const ny = dy / dist;
                const push = (42 - dist) * 0.5;
                a.x -= nx * push;
                a.y -= ny * push;
                b.x += nx * push;
                b.y += ny * push;
                a.vx -= nx * 130;
                a.vy -= ny * 130;
                b.vx += nx * 130;
                b.vy += ny * 130;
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
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    padTongueQueueRef.current[slotId] = true;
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

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} hop and snap tongue`}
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
        title="Frogs Fight"
        subtitle="Drag pad / steer keys to hop across lily pads · Tap corner / Space to Snap Tongue & shove rivals!"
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
                  : 'border-emerald-400/50 bg-[#141824] text-emerald-200'
              }`}
            >
              <Timer className="h-3 w-3 text-emerald-300" />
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
                {p.knockouts >= 1 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(34,197,94,0.85)]">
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
          gameTitle="Frogs Fight"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Frogs Fight"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
