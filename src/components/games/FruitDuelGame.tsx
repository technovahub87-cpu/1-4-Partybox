import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Swords, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, clientToArena, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type FruitKind = 'watermelon' | 'pineapple' | 'strawberry' | 'orange' | 'starfruit' | 'bomb';

interface AirborneItem {
  id: number;
  kind: FruitKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  radius: number;
  points: number;
  sliced: boolean;
}

interface SlicedHalf {
  kind: FruitKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  radius: number;
  side: -1 | 1;
  life: number;
}

interface DojoPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  slashTimer: number;
  slashCooldown: number;
  slashAngle: number;
  score: number;
  fruitsSliced: number;
  combo: number;
  maxCombo: number;
  bombsHit: number;
  trail: Array<{ x: number; y: number }>;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;

export const FruitDuelGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<DojoPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padSlashQueueRef = useRef<Record<number, boolean>>({});
  const canvasPointerTargetRef = useRef<{ active: boolean; x: number; y: number; slash: boolean }>({
    active: false,
    x: ARENA_W / 2,
    y: ARENA_H / 2,
    slash: false,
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

    const total = playerCount === 1 ? 2 : playerCount;
    const spawns = [
      { x: ARENA_W * 0.3, y: ARENA_H * 0.62 },
      { x: ARENA_W * 0.7, y: ARENA_H * 0.62 },
      { x: ARENA_W * 0.3, y: ARENA_H * 0.36 },
      { x: ARENA_W * 0.7, y: ARENA_H * 0.36 },
    ];

    const players: DojoPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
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
        slashTimer: 0,
        slashCooldown: 0,
        slashAngle: 0,
        score: 0,
        fruitsSliced: 0,
        combo: 0,
        maxCombo: 0,
        bombsHit: 0,
        trail: [],
      };
    });

    const items: AirborneItem[] = [];
    const halves: SlicedHalf[] = [];
    const splashes: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      size: number;
    }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let nextItemId = 1;
    let waveTimer = 0.4;
    let screenShake = 0;

    let countdownTimer = 1.9;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p, trail: [] })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const fruitColor = (kind: FruitKind): string => {
      switch (kind) {
        case 'watermelon':
          return '#EF4444';
        case 'pineapple':
          return '#FACC15';
        case 'strawberry':
          return '#FB7185';
        case 'orange':
          return '#FB923C';
        case 'starfruit':
          return '#FDE047';
        case 'bomb':
          return '#475569';
      }
    };

    const spawnJuice = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 240;
        splashes.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 40,
          color: i % 4 === 0 ? '#FFFFFF' : color,
          life: 0.45 + Math.random() * 0.35,
          size: 3 + Math.random() * 5,
        });
      }
    };

    const spawnWave = (isFinalTen: boolean) => {
      const count = isFinalTen ? 3 + Math.floor(Math.random() * 3) : 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < count; i++) {
        const roll = Math.random();
        let kind: FruitKind = 'watermelon';
        let radius = 38;
        let points = 12;
        if (roll < 0.14) {
          kind = 'bomb';
          radius = 32;
          points = -18;
        } else if (roll < 0.24) {
          kind = 'starfruit';
          radius = 33;
          points = 25;
        } else if (roll < 0.44) {
          kind = 'pineapple';
          radius = 37;
          points = 15;
        } else if (roll < 0.65) {
          kind = 'orange';
          radius = 32;
          points = 10;
        } else if (roll < 0.82) {
          kind = 'strawberry';
          radius = 30;
          points = 11;
        }

        const startX = 165 + Math.random() * (ARENA_W - 330);
        const targetApexX = ARENA_W * 0.5 + (Math.random() - 0.5) * 420;
        const vx = (targetApexX - startX) * 0.72;
        const vy = -(580 + Math.random() * 145);

        items.push({
          id: nextItemId++,
          kind,
          x: startX,
          y: ARENA_H + 38,
          vx,
          vy,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 4.5,
          radius,
          points,
          sliced: false,
        });
      }
    };

    const performSlash = (p: DojoPlayer, isFinalTen: boolean) => {
      if (p.slashCooldown > 0) return;
      p.slashTimer = 0.22;
      p.slashCooldown = 0.28;
      p.slashAngle = Math.atan2(p.vy, p.vx) || p.slashAngle + 0.8;

      const mult = isFinalTen ? 2 : 1;
      let hitCount = 0;

      for (const item of items) {
        if (item.sliced) continue;
        const d = Math.hypot(item.x - p.x, item.y - p.y);
        if (d <= item.radius + 54) {
          item.sliced = true;
          if (item.kind === 'bomb') {
            p.score = Math.max(0, p.score + item.points);
            p.combo = 0;
            p.bombsHit += 1;
            screenShake = 0.55;
            soundEngine.playBombHit();
            spawnJuice(item.x, item.y, '#EF4444', 24);
            callouts.push({
              x: item.x,
              y: item.y - 24,
              text: `BOMB! ${item.points}`,
              color: '#FCA5A5',
              life: 1.0,
            });
          } else {
            hitCount++;
            p.fruitsSliced += 1;
            p.combo = Math.min(5, p.combo + 1);
            if (p.combo > p.maxCombo) p.maxCombo = p.combo;
            const comboBonus = p.combo >= 2 ? (p.combo - 1) * 3 : 0;
            const pts = (item.points + comboBonus) * mult;
            p.score += pts;

            soundEngine.playFruitSlash(p.combo);
            spawnJuice(item.x, item.y, fruitColor(item.kind), 16);

            // Spawn 2 spinning sliced halves
            for (const side of [-1, 1] as const) {
              halves.push({
                kind: item.kind,
                x: item.x + side * 8,
                y: item.y,
                vx: item.vx + side * (95 + Math.random() * 55),
                vy: item.vy - 45,
                rot: item.rot,
                vRot: side * 4.2,
                radius: item.radius,
                side,
                life: 1.2,
              });
            }

            callouts.push({
              x: item.x,
              y: item.y - 24,
              text:
                p.combo >= 3
                  ? `+${pts} · ${p.combo}x SLICE!`
                  : item.kind === 'starfruit'
                  ? `+${pts} STARFRUIT!`
                  : `+${pts}`,
              color: item.kind === 'starfruit' ? '#FEF08A' : '#4ADE80',
              life: 0.9,
            });
          }
        }
      }

      if (hitCount === 0) {
        soundEngine.playFruitSlash(1);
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
        if (p1) performSlash(p1, isFinalTen);
      } else if (code === 'Enter') {
        e.preventDefault();
        const p2 = players.find((p) => p.id === 2 && !p.isAi);
        if (p2) performSlash(p2, isFinalTen);
      } else if (code === 'KeyU') {
        const p3 = players.find((p) => p.id === 3 && !p.isAi);
        if (p3) performSlash(p3, isFinalTen);
      } else if (code === 'KeyR') {
        const p4 = players.find((p) => p.id === 4 && !p.isAi);
        if (p4) performSlash(p4, isFinalTen);
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const getCanvasXY = (clientX: number, clientY: number) =>
      clientToArena(canvas, clientX, clientY, ARENA_W, ARENA_H);

    const onCanvasPointerDown = (e: PointerEvent) => {
      if (playerCount !== 1 || countdownTimer > 0 || isPausedRef.current || finished) return;
      const pt = getCanvasXY(e.clientX, e.clientY);
      canvasPointerTargetRef.current = { active: true, x: pt.x, y: pt.y, slash: true };
    };

    const onCanvasPointerMove = (e: PointerEvent) => {
      if (!canvasPointerTargetRef.current.active || playerCount !== 1) return;
      const pt = getCanvasXY(e.clientX, e.clientY);
      canvasPointerTargetRef.current.x = pt.x;
      canvasPointerTargetRef.current.y = pt.y;
      canvasPointerTargetRef.current.slash = true;
    };

    const onCanvasPointerUp = () => {
      canvasPointerTargetRef.current.active = false;
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    window.addEventListener('pointermove', onCanvasPointerMove);
    window.addEventListener('pointerup', onCanvasPointerUp);
    window.addEventListener('pointercancel', onCanvasPointerUp);

    const drawFruitShape = (
      kind: FruitKind,
      x: number,
      y: number,
      rot: number,
      radius: number,
      halfSide?: -1 | 1
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);

      if (halfSide !== undefined) {
        ctx.beginPath();
        ctx.rect(halfSide === -1 ? -radius - 8 : 0, -radius - 16, radius + 10, radius * 2 + 32);
        ctx.clip();
      }

      if (kind === 'watermelon') {
        // Rind & juicy crimson flesh
        const g = ctx.createRadialGradient(-6, -6, 3, 0, 0, radius);
        g.addColorStop(0, '#4ADE80');
        g.addColorStop(0.75, '#15803D');
        g.addColorStop(1, '#052E16');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();

        if (halfSide !== undefined) {
          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.arc(0, 0, radius * 0.82, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0F172A';
          for (const [sx, sy] of [
            [-9, -8],
            [8, -6],
            [-6, 9],
            [9, 8],
          ]) {
            ctx.beginPath();
            ctx.ellipse(sx, sy, 2.2, 1.3, 0.5, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // Dark green stripes
          ctx.strokeStyle = '#064E3B';
          ctx.lineWidth = 4;
          for (const offset of [-11, 0, 11]) {
            ctx.beginPath();
            ctx.arc(offset, 0, radius * 0.72, -0.8, 0.8);
            ctx.stroke();
          }
        }
      } else if (kind === 'pineapple') {
        // Leafy crown
        ctx.fillStyle = '#16A34A';
        for (const a of [-0.45, 0, 0.45]) {
          ctx.save();
          ctx.translate(0, -radius + 4);
          ctx.rotate(a);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(-6, -15);
          ctx.lineTo(6, -15);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        const g = ctx.createRadialGradient(-6, -6, 3, 0, 0, radius);
        g.addColorStop(0, '#FEF08A');
        g.addColorStop(0.65, '#F59E0B');
        g.addColorStop(1, '#92400E');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * 0.84, radius, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(120, 53, 15, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-14, -12);
        ctx.lineTo(14, 12);
        ctx.moveTo(14, -12);
        ctx.lineTo(-14, 12);
        ctx.stroke();
      } else if (kind === 'strawberry') {
        ctx.fillStyle = '#15803D';
        ctx.beginPath();
        ctx.ellipse(0, -radius + 3, 12, 5, 0, 0, Math.PI * 2);
        ctx.fill();

        const g = ctx.createRadialGradient(-5, -5, 2, 0, 0, radius);
        g.addColorStop(0, '#FDA4AF');
        g.addColorStop(0.6, '#E11D48');
        g.addColorStop(1, '#881337');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, radius);
        ctx.quadraticCurveTo(radius * 1.05, 0, radius * 0.72, -radius * 0.72);
        ctx.quadraticCurveTo(0, -radius, -radius * 0.72, -radius * 0.72);
        ctx.quadraticCurveTo(-radius * 1.05, 0, 0, radius);
        ctx.fill();

        ctx.fillStyle = '#FEF08A';
        for (const [sx, sy] of [
          [-7, -5],
          [7, -5],
          [0, 2],
          [-5, 9],
          [5, 9],
        ]) {
          ctx.beginPath();
          ctx.arc(sx, sy, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind === 'orange') {
        const g = ctx.createRadialGradient(-7, -7, 3, 0, 0, radius);
        g.addColorStop(0, '#FED7AA');
        g.addColorStop(0.55, '#F97316');
        g.addColorStop(1, '#9A3412');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#15803D';
        ctx.beginPath();
        ctx.ellipse(4, -radius + 2, 7, 3.5, -0.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'starfruit') {
        ctx.shadowColor = '#FEF08A';
        ctx.shadowBlur = 18;
        const g = ctx.createRadialGradient(0, 0, 3, 0, 0, radius);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(0.45, '#FDE047');
        g.addColorStop(1, '#CA8A04');
        ctx.fillStyle = g;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? radius * 1.08 : radius * 0.48;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.shadowBlur = 0;
      } else {
        // Spiked Iron Bomb
        const g = ctx.createRadialGradient(-6, -6, 3, 0, 0, radius);
        g.addColorStop(0, '#64748B');
        g.addColorStop(0.65, '#1E293B');
        g.addColorStop(1, '#020617');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Danger X
        ctx.strokeStyle = '#FCA5A5';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-9, -9);
        ctx.lineTo(9, 9);
        ctx.moveTo(9, -9);
        ctx.lineTo(-9, 9);
        ctx.stroke();

        // Fuse spark
        ctx.fillStyle = Math.sin(elapsed * 26) > 0 ? '#FEF08A' : '#EF4444';
        ctx.beginPath();
        ctx.arc(radius * 0.72, -radius * 0.78, 5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Specular gloss pill on whole fruits
      if (halfSide === undefined && kind !== 'bomb') {
        ctx.fillStyle = 'rgba(255,255,255,0.34)';
        ctx.beginPath();
        ctx.ellipse(-radius * 0.32, -radius * 0.34, radius * 0.25, radius * 0.13, -0.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const drawDojoPlayer = (p: DojoPlayer) => {
      // Blade ribbon trail
      if (p.trail.length > 1) {
        for (let i = 0; i < p.trail.length - 1; i++) {
          const alpha = ((i + 1) / p.trail.length) * (p.slashTimer > 0 ? 0.85 : 0.32);
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = 3 + i * 1.1;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.trail[i].x, p.trail[i].y);
          ctx.lineTo(p.trail[i + 1].x, p.trail[i + 1].y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      ctx.save();
      ctx.translate(p.x, p.y);

      // Crescent Katana Slash Arc
      if (p.slashTimer > 0) {
        const prog = 1 - p.slashTimer / 0.22;
        ctx.save();
        ctx.rotate(p.slashAngle + prog * 1.3);
        ctx.strokeStyle = '#FFFFFF';
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 18;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(0, 0, 68, -1.1, 1.1);
        ctx.stroke();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 74, -0.95, 0.95);
        ctx.stroke();
        ctx.restore();
      }

      // Blade Crest Emblem
      const crest = ctx.createRadialGradient(-5, -6, 2, 0, 0, 23);
      crest.addColorStop(0, '#FFFFFF');
      crest.addColorStop(0.35, p.color);
      crest.addColorStop(1, '#0F172A');
      ctx.fillStyle = crest;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // Crossed katana silhouette inside crest
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-9, 9);
      ctx.lineTo(9, -9);
      ctx.moveTo(-9, -9);
      ctx.lineTo(9, 9);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, 0, 38);

      ctx.restore();
    };

    const renderScene = () => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#2B180B');
      ctx.save();
      if (screenShake > 0) {
        const mag = screenShake * 10;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Sunlit Bamboo Dojo Veranda backdrop
      const sky = ctx.createLinearGradient(0, stage.visibleTop, 0, stage.visibleBottom);
      sky.addColorStop(0, '#432818');
      sky.addColorStop(0.55, '#6F4518');
      sky.addColorStop(1, '#2B180B');
      ctx.fillStyle = sky;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Shoji lattice & warm wood planks
      ctx.fillStyle = 'rgba(254, 243, 199, 0.08)';
      const startLatticeX = Math.floor(stage.visibleLeft / 150) * 150;
      for (let x = startLatticeX; x < stage.visibleRight; x += 150) {
        ctx.fillRect(x, stage.visibleTop + 20, 118, stage.visibleH - 90);
      }

      // Cedar cutting board stage planks
      const plankGrad = ctx.createLinearGradient(0, 56, 0, ARENA_H - 36);
      plankGrad.addColorStop(0, '#92400E');
      plankGrad.addColorStop(0.5, '#78350F');
      plankGrad.addColorStop(1, '#451A03');
      ctx.fillStyle = plankGrad;
      ctx.beginPath();
      ctx.roundRect(42, 42, ARENA_W - 84, ARENA_H - 84, 26);
      ctx.fill();

      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(254, 240, 138, 0.1)';
      ctx.lineWidth = 1.5;
      for (let y = 92; y < ARENA_H - 60; y += 46) {
        ctx.beginPath();
        ctx.moveTo(64, y);
        ctx.lineTo(ARENA_W - 64, y);
        ctx.stroke();
      }

      // Hanging paper lanterns in corners
      for (const lx of [115, ARENA_W - 115]) {
        const lg = ctx.createRadialGradient(lx, 76, 4, lx, 76, 56);
        lg.addColorStop(0, 'rgba(253, 224, 71, 0.45)');
        lg.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, 76, 56, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sliced halves
      for (const h of halves) {
        ctx.globalAlpha = Math.max(0, Math.min(1, h.life * 1.2));
        drawFruitShape(h.kind, h.x, h.y, h.rot, h.radius, h.side);
      }
      ctx.globalAlpha = 1;

      // Airborne fruits & bombs
      for (const item of items) {
        if (!item.sliced) {
          drawFruitShape(item.kind, item.x, item.y, item.rot, item.radius);
        }
      }

      // Juice splashes
      for (const sp of splashes) {
        ctx.globalAlpha = Math.max(0, sp.life * 1.4);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Players
      players.forEach(drawDojoPlayer);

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
        scoreLabel: `${p.score} pts · ${p.fruitsSliced} sliced`,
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
            ? '2v2 Dojo Standoff!'
            : aWins
            ? 'Team A (P1 + P3) Masters the Blade!'
            : 'Team B (P2 + P4) Masters the Blade!';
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
          winners.length > 1 ? 'Twin Blade Masters!' : `${winners[0].name} Wins the Fruit Duel!`;
        subline = `${topScore} pts · ${winners[0].fruitsSliced} fruits sliced`;
      }

      const totalSliced = players.reduce((acc, p) => acc + p.fruitsSliced, 0);
      const peakCombo = Math.max(...players.map((p) => p.maxCombo), 0);
      const totalBombs = players.reduce((acc, p) => acc + p.bombsHit, 0);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Fruits Sliced: ${totalSliced}`,
          `Peak Combo: ${peakCombo}x`,
          `Bombs Triggered: ${totalBombs}`,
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

        for (let i = splashes.length - 1; i >= 0; i--) {
          const sp = splashes[i];
          sp.vy += 320 * dt;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.life -= dt;
          if (sp.life <= 0) splashes.splice(i, 1);
        }

        for (let i = halves.length - 1; i >= 0; i--) {
          const h = halves[i];
          h.vy += 580 * dt;
          h.x += h.vx * dt;
          h.y += h.vy * dt;
          h.rot += h.vRot * dt;
          h.life -= dt;
          if (h.life <= 0 || h.y > ARENA_H + 80) halves.splice(i, 1);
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

          waveTimer -= dt;
          if (waveTimer <= 0) {
            waveTimer = isFinalTen ? 0.92 : 1.32;
            spawnWave(isFinalTen);
          }

          // Physics for airborne fruits
          for (let i = items.length - 1; i >= 0; i--) {
            const it = items[i];
            it.vy += 560 * dt;
            it.x += it.vx * dt;
            it.y += it.vy * dt;
            it.rot += it.vRot * dt;
            if (it.sliced || it.y > ARENA_H + 90) {
              items.splice(i, 1);
            }
          }

          const keys = keysHeldRef.current;

          // Update players
          players.forEach((p) => {
            if (p.slashCooldown > 0) p.slashCooldown = Math.max(0, p.slashCooldown - dt);
            if (p.slashTimer > 0) p.slashTimer = Math.max(0, p.slashTimer - dt);

            if (padSlashQueueRef.current[p.id]) {
              padSlashQueueRef.current[p.id] = false;
              performSlash(p, isFinalTen);
            }

            let ix = 0;
            let iy = 0;

            if (p.isAi) {
              // Smart Ninja AI: track highest value fruit, avoid bombs
              let bestFruit: AirborneItem | null = null;
              let bestScore = -Infinity;
              for (const it of items) {
                if (it.sliced || it.kind === 'bomb') continue;
                const d = Math.hypot(it.x - p.x, it.y - p.y);
                const val = it.points * 8 - d;
                if (val > bestScore) {
                  bestScore = val;
                  bestFruit = it;
                }
              }
              if (bestFruit) {
                ix = bestFruit.x - p.x;
                iy = bestFruit.y - p.y;
                const d = Math.hypot(ix, iy);
                // Check nearby bomb safety before slashing
                const bombNear = items.some(
                  (b) => b.kind === 'bomb' && !b.sliced && Math.hypot(b.x - p.x, b.y - p.y) < 72
                );
                if (d < bestFruit.radius + 45 && !bombNear && p.slashCooldown <= 0) {
                  performSlash(p, isFinalTen);
                }
              } else {
                ix = ARENA_W * 0.5 - p.x;
                iy = ARENA_H * 0.52 - p.y;
              }
            } else if (playerCount === 1 && canvasPointerTargetRef.current.active) {
              const tgt = canvasPointerTargetRef.current;
              ix = tgt.x - p.x;
              iy = tgt.y - p.y;
              if (tgt.slash && p.slashCooldown <= 0) {
                tgt.slash = false;
                performSlash(p, isFinalTen);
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
              const spd = playerCount === 1 && canvasPointerTargetRef.current.active ? Math.min(480, mag * 14) : 340;
              p.vx = (ix / mag) * spd;
              p.vy = (iy / mag) * spd;
            } else {
              p.vx *= 0.8;
              p.vy *= 0.8;
            }

            p.x = Math.max(70, Math.min(ARENA_W - 70, p.x + p.vx * dt));
            p.y = Math.max(70, Math.min(ARENA_H - 70, p.y + p.vy * dt));

            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 8) p.trail.shift();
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
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    padSlashQueueRef.current[slotId] = true;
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
        aria-label={`${slot.label} move and slash`}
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
          <Swords className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          Slash!
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Fruit Duel"
        subtitle="Drag pad / steer keys to aim blade · Tap corner / Space to Slash fruit & dodge bombs!"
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
                {p.combo >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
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
          gameTitle="Fruit Duel"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Fruit Duel"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
