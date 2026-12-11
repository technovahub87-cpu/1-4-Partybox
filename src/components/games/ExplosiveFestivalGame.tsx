import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Sparkles, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface PyroPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  fireCooldown: number;
  stunTimer: number;
  score: number;
  hitsLanded: number;
  lanternsLit: number;
}

interface FestivalRocket {
  ownerId: number;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  distLeft: number;
}

interface FireworkBlast {
  ownerId: number;
  x: number;
  y: number;
  color: string;
  radius: number;
  life: number;
  maxLife: number;
  hitIds: Set<number>;
}

interface SkyLantern {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  bobPhase: number;
  color: string;
}

interface PetalFX {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
}

interface SparkFX {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

interface FloatScore {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 48;
const PLAZA_L = 86;
const PLAZA_R = ARENA_W - 86;
const PLAZA_T = 68;
const PLAZA_B = ARENA_H - 64;

export const ExplosiveFestivalGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<PyroPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padFireQueueRef = useRef<Record<number, boolean>>({});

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
    const spawns = [
      { x: 240, y: 450, face: -0.6 },
      { x: 800, y: 170, face: 2.5 },
      { x: 240, y: 170, face: 0.6 },
      { x: 800, y: 450, face: -2.5 },
    ];

    const players: PyroPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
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
        fireCooldown: 0,
        stunTimer: 0,
        score: 0,
        hitsLanded: 0,
        lanternsLit: 0,
      };
    });

    const rockets: FestivalRocket[] = [];
    const blasts: FireworkBlast[] = [];
    const lanterns: SkyLantern[] = [];
    const sparks: SparkFX[] = [];
    const floats: FloatScore[] = [];
    const petals: PetalFX[] = Array.from({ length: 24 }, () => ({
      x: Math.random() * ARENA_W,
      y: Math.random() * ARENA_H,
      vx: -18 - Math.random() * 20,
      vy: 16 + Math.random() * 22,
      rot: Math.random() * Math.PI * 2,
    }));

    let lanternIdSeq = 1;
    let lanternSpawnTimer = 0.5;
    let countdownTimer = 1.65;
    let lastCountMark = 3;
    let remaining = MATCH_DURATION;
    let finished = false;
    let hudSync = 0;
    let countdownClearTimer: number | null = null;

    const spawnLantern = () => {
      if (lanterns.length >= 14) lanterns.shift();
      const cols = ['#FACC15', '#FB7185', '#38BDF8', '#A78BFA'];
      lanterns.push({
        id: lanternIdSeq++,
        x: PLAZA_L + 60 + Math.random() * (PLAZA_R - PLAZA_L - 120),
        y: PLAZA_T + 50 + Math.random() * (PLAZA_B - PLAZA_T - 100),
        vx: (Math.random() - 0.5) * 44,
        vy: (Math.random() - 0.5) * 38,
        bobPhase: Math.random() * Math.PI * 2,
        color: cols[Math.floor(Math.random() * cols.length)],
      });
    };

    for (let i = 0; i < 6; i++) spawnLantern();

    const spawnSparks = (x: number, y: number, color: string, count = 18) => {
      const palette = [color, '#FDE047', '#FFFFFF'];
      for (let i = 0; i < count; i++) {
        if (sparks.length >= 90) sparks.shift();
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.35;
        const spd = 75 + Math.random() * 220;
        sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color: palette[i % palette.length],
          life: 0.5 + Math.random() * 0.3,
          size: 2.5 + Math.random() * 3.5,
        });
      }
    };

    const spawnFloat = (x: number, y: number, text: string, color: string) => {
      if (floats.length >= 14) floats.shift();
      floats.push({ x, y, text, color, life: 0.9 });
    };

    const detonateRocket = (x: number, y: number, ownerId: number, color: string) => {
      soundEngine.playFestivalBoom();
      spawnSparks(x, y, color, 26);
      if (blasts.length >= 20) blasts.shift();
      blasts.push({
        ownerId,
        x,
        y,
        color,
        radius: 76,
        life: 0.42,
        maxLife: 0.42,
        hitIds: new Set(),
      });
    };

    setHudPlayers([...players]);
    setTimeLeft(MATCH_DURATION);

    const keyDown = (e: KeyboardEvent) => {
      keysHeldRef.current.add(e.key.toLowerCase());
      keysHeldRef.current.add(e.code);
      if (e.key === ' ') {
        e.preventDefault();
        padFireQueueRef.current[1] = true;
      } else if (e.key === 'Enter') {
        e.preventDefault();
        padFireQueueRef.current[2] = true;
      } else if (e.key.toLowerCase() === 'u') {
        padFireQueueRef.current[3] = true;
      } else if (e.code === 'Numpad0' || e.key.toLowerCase() === 'r') {
        padFireQueueRef.current[4] = true;
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
      keysHeldRef.current.delete(e.code);
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    const getSteer = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      const p = padSteerRef.current[id] ?? { x: 0, y: 0 };
      let x = p.x;
      let y = p.y;
      if (id === 1) {
        if (k.has('a')) x -= 1;
        if (k.has('d')) x += 1;
        if (k.has('w')) y -= 1;
        if (k.has('s')) y += 1;
      } else if (id === 2) {
        if (k.has('arrowleft')) x -= 1;
        if (k.has('arrowright')) x += 1;
        if (k.has('arrowup')) y -= 1;
        if (k.has('arrowdown')) y += 1;
      } else if (id === 3) {
        if (k.has('j')) x -= 1;
        if (k.has('l')) x += 1;
        if (k.has('i')) y -= 1;
        if (k.has('k')) y += 1;
      } else {
        if (k.has('Numpad4')) x -= 1;
        if (k.has('Numpad6')) x += 1;
        if (k.has('Numpad8')) y -= 1;
        if (k.has('Numpad2')) y += 1;
      }
      const mag = Math.hypot(x, y);
      if (mag > 1) {
        x /= mag;
        y /= mag;
      }
      return { x, y };
    };

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      let winningHumanIds: (1 | 2 | 3 | 4)[] = [];
      let headline = '';
      let subline = 'Grand Festival Finale!';

      if (selectedMode === '2v2') {
        const teamA = (players[0]?.score ?? 0) + (players[2]?.score ?? 0);
        const teamB = (players[1]?.score ?? 0) + (players[3]?.score ?? 0);
        const aWins = teamA >= teamB;
        headline = aWins ? 'Team Red (P1 + P3) Wins!' : 'Team Blue (P2 + P4) Wins!';
        winningHumanIds = aWins ? [1, 3] : [2, 4];
        subline = `Team Firework Score: ${teamA} vs ${teamB}`;
      } else {
        const ranked = [...players].sort((a, b) => b.score - a.score);
        const top = ranked[0];
        headline = `${top.name} Wins!`;
        winningHumanIds = players
          .filter((p) => !p.isAi && p.score === top.score)
          .map((p) => p.id);
        subline = `${top.hitsLanded} firework hits · ${top.lanternsLit} lanterns lit!`;
      }

      const ranked = [...players].sort((a, b) => b.score - a.score);
      const topScore = ranked[0]?.score ?? 0;
      const entries = ranked.map((p) => ({
        slotId: p.id,
        name: p.name,
        isAi: p.isAi,
        colorHex: p.color,
        scoreLabel: `${p.score} pts`,
        numericScore: p.score,
        isWinner:
          selectedMode === '2v2'
            ? winningHumanIds.includes(p.id)
            : p.score === topScore,
      }));

      const highlights = [
        `Pyro Ace: ${[...players].sort((a, b) => b.hitsLanded - a.hitsLanded)[0]?.name ?? 'P1'}`,
        `Lanterns Lit: ${players.reduce((s, p) => s + p.lanternsLit, 0)}`,
      ];

      const res: MatchResult = {
        headline,
        subline,
        highlights,
        entries,
        winningHumanIds,
      };
      soundEngine.playVictory();
      setResult(res);
      onMatchComplete(res);
    };

    const renderScene = () => {
      const finale = remaining <= 10;
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#1B0C29',
        bottom: '#0B0615',
      });
      const vl = stage.visibleLeft;
      const vt = stage.visibleTop;
      const vw = stage.visibleW;
      const vh = stage.visibleH;

      // Moonlit Lantern Festival Plaza Sky & Cobblestone Courtyard
      const bg = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        40,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(vw, vh) * 0.68,
      );
      bg.addColorStop(0, '#2E1338');
      bg.addColorStop(0.55, '#1B0C29');
      bg.addColorStop(1, '#0B0615');
      ctx.fillStyle = bg;
      ctx.fillRect(vl, vt, vw, vh);

      // Plaza Concentric Paver Rings
      ctx.strokeStyle = 'rgba(251, 113, 133, 0.14)';
      ctx.lineWidth = 2;
      [90, 175, 255].forEach((r) => {
        ctx.beginPath();
        ctx.arc(ARENA_W / 2, ARENA_H / 2 + 4, r, 0, Math.PI * 2);
        ctx.stroke();
      });

      // Plaza Stone Border & Hanging Festive Lantern Trim
      ctx.strokeStyle = finale ? '#FACC15' : '#FB7185';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(PLAZA_L, PLAZA_T, PLAZA_R - PLAZA_L, PLAZA_B - PLAZA_T, 24);
      ctx.stroke();

      if (finale) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
        ctx.font = '900 22px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('GRAND FINALE · 2X POINTS!', ARENA_W / 2, PLAZA_T + 30);
      }

      // Drifting Sakura Petals
      ctx.fillStyle = 'rgba(253, 164, 175, 0.55)';
      for (const pt of petals) {
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, 5, 2.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Floating Glowing Paper Lanterns
      for (const l of lanterns) {
        const by = l.y + Math.sin(l.bobPhase) * 4;
        ctx.save();
        ctx.translate(l.x, by);
        ctx.scale(1.22, 1.22);
        const lg = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
        lg.addColorStop(0, l.color);
        lg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(0, 0, 34, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = l.color;
        ctx.strokeStyle = '#FEF9C3';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 14, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#78350F';
        ctx.beginPath();
        ctx.roundRect(-7, -20, 14, 4, 2);
        ctx.roundRect(-7, 16, 14, 4, 2);
        ctx.fill();
        ctx.restore();
      }

      // Firework Starburst Blasts
      for (const b of blasts) {
        const prog = 1 - b.life / b.maxLife;
        const curR = b.radius * (0.35 + prog * 0.65);
        ctx.save();
        ctx.globalAlpha = Math.max(0, b.life / b.maxLife);
        const bgGrad = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, curR);
        bgGrad.addColorStop(0, '#FFFFFF');
        bgGrad.addColorStop(0.4, b.color);
        bgGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bgGrad;
        ctx.beginPath();
        ctx.arc(b.x, b.y, curR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.x, b.y, curR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Bamboo Rockets in Flight
      for (const r of rockets) {
        ctx.save();
        ctx.translate(r.x, r.y);
        ctx.rotate(Math.atan2(r.vy, r.vx));
        ctx.scale(1.24, 1.24);
        // Flame tail
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.moveTo(-10, -4);
        ctx.lineTo(-24, 0);
        ctx.lineTo(-10, 4);
        ctx.closePath();
        ctx.fill();
        // Rocket body
        ctx.fillStyle = r.color;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-12, -5, 20, 10, 4);
        ctx.fill();
        ctx.stroke();
        // Cone nose
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.moveTo(8, -6);
        ctx.lineTo(18, 0);
        ctx.lineTo(8, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Pyro Sprinters
      for (const p of players) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(1.28, 1.28);

        // Shadow
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.ellipse(0, 15, 22, 9, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(p.facing);

        // Bamboo Sparkler Tube held right
        ctx.fillStyle = '#D97706';
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(6, 10, 22, 7, 3);
        ctx.fill();
        ctx.stroke();

        // Sparkler tip ember
        ctx.fillStyle = p.fireCooldown <= 0.1 ? '#FDE047' : '#94A3B8';
        ctx.beginPath();
        ctx.arc(28, 13.5, 4, 0, Math.PI * 2);
        ctx.fill();

        // Shaded Sprinter Body + Festival Hat Trim
        const pg = ctx.createRadialGradient(-4, -5, 3, 0, 0, 21);
        pg.addColorStop(0, '#FFFFFF');
        pg.addColorStop(0.35, p.color);
        pg.addColorStop(1, '#090D16');
        ctx.fillStyle = pg;
        ctx.strokeStyle = p.stunTimer > 0 ? '#FB7185' : '#FFFFFF';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Eyes
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(8, -6, 4, 0, Math.PI * 2);
        ctx.arc(8, 6, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#090514';
        ctx.beginPath();
        ctx.arc(9.5, -6, 2, 0, Math.PI * 2);
        ctx.arc(9.5, 6, 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();

        // Score Pill
        ctx.save();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '900 13px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3.5;
        const label = `${p.isAi ? 'AI' : `P${p.id}`} · ${p.score}`;
        ctx.strokeText(label, p.x, p.y - 38);
        ctx.fillText(label, p.x, p.y - 38);
        ctx.restore();
      }

      // Sparks & Floating Popups
      for (const sp of sparks) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, sp.life * 1.4));
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const fl of floats) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, fl.life * 1.3));
        ctx.font = '900 18px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        ctx.strokeText(fl.text, fl.x, fl.y);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, fl.x, fl.y);
        ctx.restore();
      }
      endFullStage(ctx);
    };

    let lastTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!isPausedRef.current && !finished) {
        for (const pt of petals) {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.rot += dt * 1.4;
          if (pt.x < -10) pt.x = ARENA_W + 10;
          if (pt.y > ARENA_H + 10) pt.y = -10;
        }

        if (countdownTimer > 0) {
          countdownTimer -= dt;
          const n = Math.ceil(countdownTimer * 1.8);
          if (n !== lastCountMark && n >= 1 && n <= 3) {
            lastCountMark = n;
            soundEngine.playCountdownTick(false);
            setCountdownText(String(n));
          }
          if (countdownTimer <= 0) {
            soundEngine.playCountdownTick(true);
            setCountdownText('IGNITE!');
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          if (remaining <= 0) {
            finalizeMatch();
          }

          const mult = remaining <= 10 ? 2 : 1;

          lanternSpawnTimer -= dt;
          if (lanternSpawnTimer <= 0 && lanterns.length < (remaining <= 10 ? 10 : 6)) {
            lanternSpawnTimer = remaining <= 10 ? 1.1 : 1.9;
            spawnLantern();
          }

          // Players Move & Fire Rockets
          for (const p of players) {
            p.fireCooldown = Math.max(0, p.fireCooldown - dt);
            p.stunTimer = Math.max(0, p.stunTimer - dt);

            if (p.stunTimer > 0) {
              p.vx *= 0.88;
              p.vy *= 0.88;
            } else {
              let sx = 0;
              let sy = 0;
              let wantsFire = false;

              if (p.isAi) {
                // Target nearest rival or sky lantern
                let tx = ARENA_W / 2;
                let ty = ARENA_H / 2;
                let bestD = Infinity;
                for (const other of players) {
                  if (other.id === p.id) continue;
                  const d = Math.hypot(other.x - p.x, other.y - p.y);
                  if (d < bestD) {
                    bestD = d;
                    tx = other.x;
                    ty = other.y;
                  }
                }
                for (const l of lanterns) {
                  const d = Math.hypot(l.x - p.x, l.y - p.y) * 0.85;
                  if (d < bestD) {
                    bestD = d;
                    tx = l.x;
                    ty = l.y;
                  }
                }

                const ang = Math.atan2(ty - p.y, tx - p.x);
                sx = Math.cos(ang);
                sy = Math.sin(ang);

                // Dodge active blasts
                for (const b of blasts) {
                  if (b.ownerId !== p.id && Math.hypot(b.x - p.x, b.y - p.y) < 120) {
                    const away = Math.atan2(p.y - b.y, p.x - b.x);
                    sx += Math.cos(away) * 1.5;
                    sy += Math.sin(away) * 1.5;
                  }
                }

                if (p.fireCooldown <= 0 && bestD < 290) {
                  p.facing = ang;
                  wantsFire = true;
                }
              } else {
                const st = getSteer(p.id);
                sx = st.x;
                sy = st.y;
                if (padFireQueueRef.current[p.id]) {
                  padFireQueueRef.current[p.id] = false;
                  wantsFire = true;
                }
              }

              const mag = Math.hypot(sx, sy);
              if (mag > 0.05) {
                sx /= mag;
                sy /= mag;
                if (!p.isAi || !wantsFire) {
                  p.facing = Math.atan2(sy, sx);
                }
              }

              const spd = 255;
              p.vx += (sx * spd - p.vx) * Math.min(1, dt * 11);
              p.vy += (sy * spd - p.vy) * Math.min(1, dt * 11);

              if (wantsFire && p.fireCooldown <= 0) {
                p.fireCooldown = 0.55;
                soundEngine.playFestivalRocket();
                if (rockets.length >= 24) rockets.shift();
                rockets.push({
                  ownerId: p.id,
                  color: p.color,
                  x: p.x + Math.cos(p.facing) * 26,
                  y: p.y + Math.sin(p.facing) * 26,
                  vx: Math.cos(p.facing) * 520,
                  vy: Math.sin(p.facing) * 520,
                  distLeft: 260,
                });
              }
            }

            p.x = Math.max(PLAZA_L + 22, Math.min(PLAZA_R - 22, p.x + p.vx * dt));
            p.y = Math.max(PLAZA_T + 22, Math.min(PLAZA_B - 22, p.y + p.vy * dt));
          }

          // Sky Lantern drift & touch pickup
          for (let i = lanterns.length - 1; i >= 0; i--) {
            const l = lanterns[i];
            l.bobPhase += dt * 3;
            l.x += l.vx * dt;
            l.y += l.vy * dt;
            if (l.x < PLAZA_L + 24 || l.x > PLAZA_R - 24) l.vx *= -1;
            if (l.y < PLAZA_T + 24 || l.y > PLAZA_B - 24) l.vy *= -1;

            let popped = false;
            for (const p of players) {
              if (Math.hypot(p.x - l.x, p.y - l.y) < 34) {
                const pts = 20 * mult;
                p.score += pts;
                p.lanternsLit += 1;
                soundEngine.playPowerUp();
                spawnSparks(l.x, l.y, l.color, 16);
                spawnFloat(l.x, l.y - 16, `+${pts}`, l.color);
                popped = true;
                break;
              }
            }
            if (popped) lanterns.splice(i, 1);
          }

          // Rockets flight & detonation
          for (let i = rockets.length - 1; i >= 0; i--) {
            const r = rockets[i];
            const stepX = r.vx * dt;
            const stepY = r.vy * dt;
            r.x += stepX;
            r.y += stepY;
            r.distLeft -= Math.hypot(stepX, stepY);

            let hit = false;
            if (r.x < PLAZA_L || r.x > PLAZA_R || r.y < PLAZA_T || r.y > PLAZA_B || r.distLeft <= 0) {
              hit = true;
            }
            if (!hit) {
              for (const p of players) {
                if (p.id !== r.ownerId && Math.hypot(p.x - r.x, p.y - r.y) < 26) {
                  hit = true;
                  break;
                }
              }
            }
            if (!hit) {
              for (let j = lanterns.length - 1; j >= 0; j--) {
                const l = lanterns[j];
                if (Math.hypot(l.x - r.x, l.y - r.y) < 24) {
                  const owner = players.find((pl) => pl.id === r.ownerId);
                  if (owner) {
                    const pts = 20 * mult;
                    owner.score += pts;
                    owner.lanternsLit += 1;
                    spawnFloat(l.x, l.y - 16, `LANTERN +${pts}`, '#FDE047');
                  }
                  lanterns.splice(j, 1);
                  hit = true;
                  break;
                }
              }
            }

            if (hit) {
              detonateRocket(r.x, r.y, r.ownerId, r.color);
              rockets.splice(i, 1);
            }
          }

          // Blasts damage rivals
          for (let i = blasts.length - 1; i >= 0; i--) {
            const b = blasts[i];
            b.life -= dt;
            for (const p of players) {
              if (p.id === b.ownerId || b.hitIds.has(p.id)) continue;
              if (Math.hypot(p.x - b.x, p.y - b.y) <= b.radius) {
                b.hitIds.add(p.id);
                p.stunTimer = 0.45;
                const ang = Math.atan2(p.y - b.y, p.x - b.x);
                p.vx = Math.cos(ang) * 340;
                p.vy = Math.sin(ang) * 340;
                p.score = Math.max(0, p.score - 10);

                const owner = players.find((pl) => pl.id === b.ownerId);
                if (owner) {
                  const pts = 30 * mult;
                  owner.score += pts;
                  owner.hitsLanded += 1;
                  spawnFloat(p.x, p.y - 26, `BOOM! +${pts}`, owner.color);
                }
              }
            }
            if (b.life <= 0) blasts.splice(i, 1);
          }
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
          const sp = sparks[i];
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vx *= 0.94;
          sp.vy *= 0.94;
          sp.life -= dt;
          if (sp.life <= 0) sparks.splice(i, 1);
        }

        for (let i = floats.length - 1; i >= 0; i--) {
          const fl = floats[i];
          fl.y -= 30 * dt;
          fl.life -= dt;
          if (fl.life <= 0) floats.splice(i, 1);
        }

        hudSync += dt;
        if (hudSync >= 0.1) {
          hudSync = 0;
          setTimeLeft(Math.ceil(remaining));
          setHudPlayers(players.map((p) => ({ ...p })));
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
    padFireQueueRef.current[slotId] = true;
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
        aria-label={`${slot.label} fire festival rocket`}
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
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1 tabular-nums">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Explosive Festival"
        subtitle="Drag pad / steer keys to sprint · Tap corner / Space to Fire Festival Rockets & light sky lanterns!"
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
                  : 'border-rose-400/50 bg-[#141824] text-rose-200'
              }`}
            >
              <Timer className="h-3 w-3 text-rose-300" />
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
                {p.hitsLanded >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-rose-300 drop-shadow-[0_6px_28px_rgba(251,113,133,0.85)]">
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
          gameTitle="Explosive Festival"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Explosive Festival"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
