import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Swords, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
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
  facing: number;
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
const SURGE_THRESHOLD = 12;

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 10;
  let padTop = 8;
  let padBot = cssW >= 640 ? 116 : 106;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 236);
    const wingH = Math.max(1, cssH - 16);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 114 : 104;
    const bandW = Math.max(1, cssW - 20);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 320 && sWing >= sBand) {
      padSide = 118;
      padTop = 8;
      padBot = 8;
    } else {
      padSide = 10;
      padTop = bandTop;
      padBot = bandTop;
    }
  }
  const availW = Math.max(1, cssW - padSide * 2);
  const availH = Math.max(1, cssH - padTop - padBot);
  const scaleView = Math.min(availW / ARENA_W, availH / ARENA_H);
  const offsetX = padSide + (availW - ARENA_W * scaleView) * 0.5;
  const offsetY = padTop + (availH - ARENA_H * scaleView) * 0.5;
  return { scaleView, offsetX, offsetY };
}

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
        facing: idx % 2 === 0 ? 0 : Math.PI,
        slashTimer: 0,
        slashCooldown: 0,
        slashAngle: 0,
        score: 0,
        fruitsSliced: 0,
        combo: 1,
        maxCombo: 1,
        bombsHit: 0,
        trail: [],
      };
    });

    const isTeammate = (a: DojoPlayer, b: DojoPlayer) => {
      if (selectedMode !== '2v2') return false;
      return (a.id === 1 || a.id === 3) === (b.id === 1 || b.id === 3);
    };

    const nextMultiplier = (cur: number) => {
      if (cur < 2) return 2;
      if (cur < 3) return 3;
      return 5;
    };

    const items: AirborneItem[] = [];
    const halves: SlicedHalf[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; color: string; life: number }> = [];
    const splashes: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      maxLife: number;
      size: number;
    }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];
    const petals = Array.from({ length: 24 }, (_, i) => ({
      x: (i * 119) % ARENA_W,
      y: (i * 73) % ARENA_H,
      vx: 22 + (i % 3) * 12,
      vy: 26 + (i % 4) * 9,
      phase: i * 0.8,
    }));

    let nextItemId = 1;
    let waveTimer = 0.35;
    let clashCooldown = 0;
    let surgeAnnounced = false;
    let screenShake = 0;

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
        if (splashes.length >= 110) splashes.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 75 + Math.random() * 255;
        const life = 0.42 + Math.random() * 0.35;
        splashes.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 45,
          color: i % 4 === 0 ? '#FFFFFF' : color,
          life,
          maxLife: life,
          size: 3.4 + Math.random() * 5.2,
        });
      }
    };

    const spawnWave = (isFinalSurge: boolean) => {
      const count = isFinalSurge
        ? 3 + Math.floor(Math.random() * 3)
        : 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < count; i++) {
        const roll = Math.random();
        let kind: FruitKind = 'watermelon';
        let radius = 48;
        let points = 12;
        if (roll < 0.14) {
          kind = 'bomb';
          radius = 40;
          points = -18;
        } else if (roll < (isFinalSurge ? 0.36 : 0.25)) {
          kind = 'starfruit';
          radius = 44;
          points = 22;
        } else if (roll < 0.52) {
          kind = 'pineapple';
          radius = 46;
          points = 15;
        } else if (roll < 0.72) {
          kind = 'orange';
          radius = 42;
          points = 10;
        } else if (roll < 0.86) {
          kind = 'strawberry';
          radius = 39;
          points = 11;
        }

        const startX = 165 + Math.random() * (ARENA_W - 330);
        const targetApexX = ARENA_W * 0.5 + (Math.random() - 0.5) * 440;
        const vx = (targetApexX - startX) * 0.72;
        const vy = -(590 + Math.random() * 145);

        if (items.length >= 24) items.shift();
        items.push({
          id: nextItemId++,
          kind,
          x: startX,
          y: ARENA_H + 40,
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

    const performSlash = (p: DojoPlayer, isFinalSurge: boolean) => {
      if (p.slashCooldown > 0) return;
      p.slashTimer = 0.23;
      p.slashCooldown = 0.26;
      p.slashAngle =
        Math.hypot(p.vx, p.vy) > 15 ? Math.atan2(p.vy, p.vx) : p.slashAngle + 0.9;

      const mult = isFinalSurge ? 2 : 1;
      let hitCount = 0;

      for (const item of items) {
        if (item.sliced) continue;
        const d = Math.hypot(item.x - p.x, item.y - p.y);
        if (d <= item.radius + 64) {
          item.sliced = true;
          if (item.kind === 'bomb') {
            p.score = Math.max(0, p.score + item.points);
            p.combo = 1;
            p.bombsHit += 1;
            screenShake = 0.58;
            soundEngine.playBombHit();
            spawnJuice(item.x, item.y, '#EF4444', 26);
            if (shockwaves.length >= 18) shockwaves.shift();
            shockwaves.push({ x: item.x, y: item.y, r: 14, color: '#EF4444', life: 0.42 });
            if (callouts.length >= 16) callouts.shift();
            callouts.push({
              x: item.x,
              y: item.y - 26,
              text: `BOMB! ${item.points}`,
              color: '#FCA5A5',
              life: 1.0,
            });
          } else {
            hitCount++;
            p.fruitsSliced += 1;
            p.combo = nextMultiplier(p.combo);
            p.maxCombo = Math.max(p.maxCombo, p.combo);
            const blitzBonus = hitCount >= 2 ? hitCount * 10 : 0;
            const pts = (item.points * p.combo + blitzBonus) * mult;
            p.score += pts;

            soundEngine.playFruitSlice(item.kind === 'starfruit' || hitCount >= 2);
            spawnJuice(item.x, item.y, fruitColor(item.kind), 18);
            if (shockwaves.length >= 18) shockwaves.shift();
            shockwaves.push({
              x: item.x,
              y: item.y,
              r: 12,
              color: fruitColor(item.kind),
              life: 0.34,
            });

            for (const side of [-1, 1] as const) {
              if (halves.length >= 30) halves.shift();
              halves.push({
                kind: item.kind,
                x: item.x + side * 9,
                y: item.y,
                vx: item.vx + side * (105 + Math.random() * 55),
                vy: item.vy - 45,
                rot: item.rot,
                vRot: side * 4.4,
                radius: item.radius,
                side,
                life: 1.2,
              });
            }

            if (callouts.length >= 16) callouts.shift();
            callouts.push({
              x: item.x,
              y: item.y - 26,
              text:
                hitCount >= 2
                  ? `${hitCount}x BLITZ! +${pts}`
                  : p.combo >= 2
                    ? `+${pts} x${p.combo}!`
                    : item.kind === 'starfruit'
                      ? `+${pts} STAR!`
                      : `+${pts}`,
              color: item.kind === 'starfruit' || hitCount >= 2 ? '#FEF08A' : '#4ADE80',
              life: 0.92,
            });
          }
        }
      }

      if (hitCount >= 2) {
        soundEngine.playStreakChime(p.combo);
      } else if (hitCount === 0) {
        soundEngine.playFruitSlash(1);
      }
      syncHud();
    };

    const keyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      keysHeldRef.current.add(e.code);
      if (e.repeat || isPausedRef.current || finished || countdownTimer > 0) return;
      const isFinalSurge = remaining <= SURGE_THRESHOLD;
      const code = e.code;
      if (code === 'Space') {
        e.preventDefault();
        const p1 = players.find((p) => p.id === 1 && !p.isAi);
        if (p1) performSlash(p1, isFinalSurge);
      } else if (code === 'Enter') {
        e.preventDefault();
        const p2 = players.find((p) => p.id === 2 && !p.isAi);
        if (p2) performSlash(p2, isFinalSurge);
      } else if (code === 'KeyU') {
        const p3 = players.find((p) => p.id === 3 && !p.isAi);
        if (p3) performSlash(p3, isFinalSurge);
      } else if (code === 'KeyR') {
        const p4 = players.find((p) => p.id === 4 && !p.isAi);
        if (p4) performSlash(p4, isFinalSurge);
      }
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const getCanvasXY = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      const { scaleView, offsetX, offsetY } = computeSafeStage(w, h, playerCount);
      return {
        x: (clientX - rect.left - offsetX) / scaleView,
        y: (clientY - rect.top - offsetY) / scaleView,
      };
    };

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

      // Curved organic slice clip (zero rect!)
      if (halfSide !== undefined) {
        ctx.beginPath();
        ctx.arc(
          0,
          0,
          radius + 18,
          halfSide === -1 ? Math.PI * 0.5 : -Math.PI * 0.5,
          halfSide === -1 ? Math.PI * 1.5 : Math.PI * 0.5
        );
        ctx.closePath();
        ctx.clip();
      }

      if (kind === 'watermelon') {
        const g = ctx.createRadialGradient(-7, -7, 3, 0, 0, radius);
        g.addColorStop(0, '#4ADE80');
        g.addColorStop(0.75, '#15803D');
        g.addColorStop(1, '#052E16');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (halfSide !== undefined) {
          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.arc(0, 0, radius * 0.82, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#090514';
          for (const [sx, sy] of [
            [-10, -8],
            [9, -7],
            [-7, 10],
            [10, 9],
          ]) {
            ctx.beginPath();
            ctx.ellipse(sx, sy, 2.5, 1.5, 0.5, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.strokeStyle = '#064E3B';
          ctx.lineWidth = 4.2;
          for (const offset of [-12, 0, 12]) {
            ctx.beginPath();
            ctx.arc(offset, 0, radius * 0.72, -0.8, 0.8);
            ctx.stroke();
          }
        }
      } else if (kind === 'pineapple') {
        ctx.fillStyle = '#16A34A';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.2;
        for (const a of [-0.48, 0, 0.48]) {
          ctx.save();
          ctx.translate(0, -radius + 4);
          ctx.rotate(a);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(-7, -9, -5, -17);
          ctx.lineTo(5, -17);
          ctx.quadraticCurveTo(7, -9, 0, 0);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        const g = ctx.createRadialGradient(-7, -7, 3, 0, 0, radius);
        g.addColorStop(0, '#FEF08A');
        g.addColorStop(0.65, '#F59E0B');
        g.addColorStop(1, '#92400E');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * 0.84, radius, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(120, 53, 15, 0.5)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-15, -13);
        ctx.lineTo(15, 13);
        ctx.moveTo(15, -13);
        ctx.lineTo(-15, 13);
        ctx.stroke();
      } else if (kind === 'strawberry') {
        ctx.fillStyle = '#15803D';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, -radius + 3, 13, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        const g = ctx.createRadialGradient(-5, -5, 2, 0, 0, radius);
        g.addColorStop(0, '#FDA4AF');
        g.addColorStop(0.6, '#E11D48');
        g.addColorStop(1, '#881337');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(0, radius);
        ctx.quadraticCurveTo(radius * 1.05, 0, radius * 0.72, -radius * 0.72);
        ctx.quadraticCurveTo(0, -radius, -radius * 0.72, -radius * 0.72);
        ctx.quadraticCurveTo(-radius * 1.05, 0, 0, radius);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FEF08A';
        for (const [sx, sy] of [
          [-8, -5],
          [8, -5],
          [0, 3],
          [-6, 10],
          [6, 10],
        ]) {
          ctx.beginPath();
          ctx.arc(sx, sy, 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind === 'orange') {
        const g = ctx.createRadialGradient(-8, -8, 3, 0, 0, radius);
        g.addColorStop(0, '#FED7AA');
        g.addColorStop(0.55, '#F97316');
        g.addColorStop(1, '#9A3412');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#15803D';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(5, -radius + 2, 8, 4, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (kind === 'starfruit') {
        ctx.shadowColor = '#FEF08A';
        ctx.shadowBlur = 18;
        const g = ctx.createRadialGradient(0, 0, 3, 0, 0, radius);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(0.45, '#FDE047');
        g.addColorStop(1, '#CA8A04');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? radius * 1.1 : radius * 0.5;
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else {
        const g = ctx.createRadialGradient(-6, -6, 3, 0, 0, radius);
        g.addColorStop(0, '#64748B');
        g.addColorStop(0.65, '#1E293B');
        g.addColorStop(1, '#020617');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#FCA5A5';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-10, -10);
        ctx.lineTo(10, 10);
        ctx.moveTo(10, -10);
        ctx.lineTo(-10, 10);
        ctx.stroke();

        ctx.fillStyle = Math.sin(elapsed * 26) > 0 ? '#FEF08A' : '#EF4444';
        ctx.beginPath();
        ctx.arc(radius * 0.72, -radius * 0.78, 5.5, 0, Math.PI * 2);
        ctx.fill();
      }

      if (halfSide === undefined && kind !== 'bomb') {
        ctx.fillStyle = 'rgba(255,255,255,0.38)';
        ctx.beginPath();
        ctx.ellipse(-radius * 0.32, -radius * 0.34, radius * 0.25, radius * 0.13, -0.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    const drawDojoPlayer = (p: DojoPlayer) => {
      // Tapered katana ribbon trail
      if (p.trail.length >= 2) {
        ctx.save();
        const tg = ctx.createLinearGradient(p.trail[0].x, p.trail[0].y, p.x, p.y);
        tg.addColorStop(0, 'rgba(255,255,255,0)');
        tg.addColorStop(1, p.slashTimer > 0 ? '#FEF08A' : p.color);
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.moveTo(p.trail[0].x, p.trail[0].y);
        for (let i = 1; i < p.trail.length; i++) {
          const w = (i / p.trail.length) * (p.slashTimer > 0 ? 11 : 6);
          ctx.lineTo(p.trail[i].x, p.trail[i].y - w);
        }
        ctx.lineTo(p.x, p.y - 8);
        ctx.lineTo(p.x, p.y + 8);
        for (let i = p.trail.length - 1; i >= 0; i--) {
          const w = (i / p.trail.length) * (p.slashTimer > 0 ? 11 : 6);
          ctx.lineTo(p.trail[i].x, p.trail[i].y + w);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.x, p.y);

      // Crescent Katana Slash Arc
      if (p.slashTimer > 0) {
        const prog = 1 - p.slashTimer / 0.23;
        ctx.save();
        ctx.rotate(p.slashAngle + prog * 1.3);
        ctx.strokeStyle = '#FFFFFF';
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 20;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, 86, -1.15, 1.15);
        ctx.stroke();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(0, 0, 92, -1.0, 1.0);
        ctx.stroke();
        ctx.restore();
      }

      ctx.scale(1.68, 1.68);

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.ellipse(0, 22, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Trailing headband sash
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-10, -6);
      ctx.quadraticCurveTo(-24, -10 + Math.sin(elapsed * 16) * 4, -30, -2);
      ctx.quadraticCurveTo(-20, 0, -10, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Ninja Hakama Tunic Shoulders
      const robeGrad = ctx.createLinearGradient(-15, -4, 15, 15);
      robeGrad.addColorStop(0, '#FFFFFF');
      robeGrad.addColorStop(0.32, p.color);
      robeGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = robeGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-14, 14);
      ctx.quadraticCurveTo(-16, 0, -9, -6);
      ctx.quadraticCurveTo(0, -9, 9, -6);
      ctx.quadraticCurveTo(16, 0, 14, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Conical Bamboo Ninja Hat with gold trim
      const hatGrad = ctx.createLinearGradient(-22, -20, 22, -4);
      hatGrad.addColorStop(0, '#FEF08A');
      hatGrad.addColorStop(0.5, '#D97706');
      hatGrad.addColorStop(1, '#78350F');
      ctx.fillStyle = hatGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-22, -5);
      ctx.quadraticCurveTo(-5, -22, 0, -24);
      ctx.quadraticCurveTo(5, -22, 22, -5);
      ctx.quadraticCurveTo(0, -1, -22, -5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Katana hilt diagonal across back
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(10, -14);
      ctx.lineTo(18, -22);
      ctx.stroke();

      ctx.restore();

      // Crisp outlined tag
      ctx.save();
      ctx.font = '900 14px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      const tag = p.isAi ? 'AI' : `P${p.id}`;
      ctx.strokeText(tag, p.x, p.y + 52);
      ctx.fillStyle = p.color;
      ctx.fillText(tag, p.x, p.y + 52);
      ctx.restore();
    };

    const traceDojoStagePath = (inset = 0) => {
      const cx = ARENA_W / 2;
      const cy = ARENA_H / 2;
      const rx = (ARENA_W - 96) * 0.5 - inset;
      const ry = (ARENA_H - 92) * 0.5 - inset;
      const c = 0.62;
      ctx.beginPath();
      ctx.moveTo(cx, cy - ry);
      ctx.bezierCurveTo(cx + rx * c, cy - ry, cx + rx, cy - ry * c, cx + rx, cy);
      ctx.bezierCurveTo(cx + rx, cy + ry * c, cx + rx * c, cy + ry, cx, cy + ry);
      ctx.bezierCurveTo(cx - rx * c, cy + ry, cx - rx, cy + ry * c, cx - rx, cy);
      ctx.bezierCurveTo(cx - rx, cy - ry * c, cx - rx * c, cy - ry, cx, cy - ry);
      ctx.closePath();
    };

    const renderScene = (surge: boolean) => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);
      const vl = -offsetX / scaleView - 20;
      const vt = -offsetY / scaleView - 20;
      const vr = (cssW - offsetX) / scaleView + 20;
      const vb = (cssH - offsetY) / scaleView + 20;

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scaleView, scaleView);
      if (screenShake > 0) {
        const mag = screenShake * 10;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      // Sunlit Bamboo Dojo Veranda Backdrop
      const sky = ctx.createLinearGradient(0, vt, 0, vb);
      sky.addColorStop(0, surge ? '#4C1D95' : '#432818');
      sky.addColorStop(0.55, surge ? '#7C2D12' : '#6F4518');
      sky.addColorStop(1, '#2B180B');
      ctx.fillStyle = sky;
      ctx.beginPath();
      ctx.moveTo(vl, vt);
      ctx.lineTo(vr, vt);
      ctx.lineTo(vr, vb);
      ctx.lineTo(vl, vb);
      ctx.closePath();
      ctx.fill();

      // Curved Bamboo Pagoda Archway Eaves along top edge
      ctx.fillStyle = 'rgba(254, 243, 199, 0.08)';
      const archStep = 220;
      for (let x = Math.floor(vl / archStep) * archStep; x < vr; x += archStep) {
        ctx.beginPath();
        ctx.moveTo(x, vt);
        ctx.lineTo(x + archStep, vt);
        ctx.lineTo(x + archStep, vt + 74);
        ctx.quadraticCurveTo(x + archStep * 0.5, vt + 115, x, vt + 74);
        ctx.closePath();
        ctx.fill();
      }

      // Sculpted Curved Cedar Dueling Terrace (zero roundRect!)
      ctx.save();
      ctx.shadowColor = surge ? 'rgba(250, 204, 21, 0.55)' : 'rgba(245, 158, 11, 0.42)';
      ctx.shadowBlur = 32;
      ctx.fillStyle = '#090514';
      traceDojoStagePath(-10);
      ctx.fill();
      ctx.restore();

      const plankGrad = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        40,
        ARENA_W / 2,
        ARENA_H / 2,
        ARENA_W * 0.5
      );
      plankGrad.addColorStop(0, '#92400E');
      plankGrad.addColorStop(0.65, '#78350F');
      plankGrad.addColorStop(1, '#451A03');
      ctx.fillStyle = plankGrad;
      traceDojoStagePath(0);
      ctx.fill();

      ctx.strokeStyle = surge ? '#FDE047' : '#F59E0B';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Carved curved cedar dojo ring inlays
      ctx.strokeStyle = 'rgba(254, 240, 138, 0.14)';
      ctx.lineWidth = 2;
      traceDojoStagePath(24);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(254, 240, 138, 0.2)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 130, 0, Math.PI * 2);
      ctx.stroke();

      // Glowing Hanging Paper Lanterns
      for (const lx of [125, ARENA_W - 125]) {
        const lg = ctx.createRadialGradient(lx, 78, 4, lx, 78, 62);
        lg.addColorStop(0, 'rgba(253, 224, 71, 0.52)');
        lg.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, 78, 62, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#EF4444';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(lx, 78, 16, 20, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Drifting cherry blossom petals
      ctx.fillStyle = 'rgba(251, 207, 232, 0.55)';
      for (const pt of petals) {
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(elapsed * 2 + pt.phase);
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.5, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const h of halves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, h.life * 1.2));
        drawFruitShape(h.kind, h.x, h.y, h.rot, h.radius, h.side);
        ctx.restore();
      }

      for (const item of items) {
        if (!item.sliced) {
          drawFruitShape(item.kind, item.x, item.y, item.rot, item.radius);
        }
      }

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const sp of splashes) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sp.life / sp.maxLife);
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      players.forEach(drawDojoPlayer);

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      if (surge && !finished) {
        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        const msg = '🍉 GOLDEN FRUIT FRENZY · 2X POINTS! 🍉';
        ctx.strokeText(msg, ARENA_W / 2, 34);
        ctx.fillStyle = '#FDE047';
        ctx.fillText(msg, ARENA_W / 2, 34);
        ctx.restore();
      }

      ctx.restore();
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
      const peakCombo = Math.max(...players.map((p) => p.maxCombo), 1);
      const totalBombs = players.reduce((acc, p) => acc + p.bombsHit, 0);

      soundEngine.playVictory();
      const matchResult: MatchResult = {
        headline,
        subline,
        highlights: [
          `Fruits Sliced: ${totalSliced}`,
          `Peak Streak: x${peakCombo}`,
          `Bombs Triggered: ${totalBombs}`,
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
        if (clashCooldown > 0) clashCooldown = Math.max(0, clashCooldown - dt);

        for (const pt of petals) {
          pt.x = (pt.x + pt.vx * dt) % (ARENA_W + 40);
          pt.y = (pt.y + pt.vy * dt) % (ARENA_H + 40);
        }

        for (let i = shockwaves.length - 1; i >= 0; i--) {
          shockwaves[i].r += 170 * dt;
          shockwaves[i].life -= dt;
          if (shockwaves[i].life <= 0) shockwaves.splice(i, 1);
        }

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
            if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
          }
        } else {
          remaining = Math.max(0, remaining - dt);
          const isFinalSurge = remaining <= SURGE_THRESHOLD;

          if (isFinalSurge && !surgeAnnounced) {
            surgeAnnounced = true;
            soundEngine.playFrenzyAlert();
            screenShake = 0.42;
            if (callouts.length >= 16) callouts.shift();
            callouts.push({
              x: ARENA_W / 2,
              y: ARENA_H / 2 - 20,
              text: 'FRUIT FRENZY · 2X POINTS!',
              color: '#FDE047',
              life: 1.2,
            });
          }

          waveTimer -= dt;
          if (waveTimer <= 0) {
            waveTimer = isFinalSurge ? 0.85 : 1.24;
            spawnWave(isFinalSurge);
          }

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

          players.forEach((p) => {
            if (p.slashCooldown > 0) p.slashCooldown = Math.max(0, p.slashCooldown - dt);
            if (p.slashTimer > 0) p.slashTimer = Math.max(0, p.slashTimer - dt);

            if (padSlashQueueRef.current[p.id]) {
              padSlashQueueRef.current[p.id] = false;
              performSlash(p, isFinalSurge);
            }

            let ix = 0;
            let iy = 0;

            if (p.isAi) {
              let bestFruit: AirborneItem | null = null;
              let bestScore = -Infinity;
              for (const it of items) {
                if (it.sliced || it.kind === 'bomb') continue;
                const d = Math.hypot(it.x - p.x, it.y - p.y);
                const val = it.points * 9 - d;
                if (val > bestScore) {
                  bestScore = val;
                  bestFruit = it;
                }
              }
              if (bestFruit) {
                ix = bestFruit.x - p.x;
                iy = bestFruit.y - p.y;
                const d = Math.hypot(ix, iy);
                const bombNear = items.some(
                  (b) => b.kind === 'bomb' && !b.sliced && Math.hypot(b.x - p.x, b.y - p.y) < 76
                );
                if (d < bestFruit.radius + 50 && !bombNear && p.slashCooldown <= 0) {
                  performSlash(p, isFinalSurge);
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
                performSlash(p, isFinalSurge);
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
              const spd =
                playerCount === 1 && canvasPointerTargetRef.current.active
                  ? Math.min(480, mag * 14)
                  : 350;
              p.vx = (ix / mag) * spd;
              p.vy = (iy / mag) * spd;
              p.facing = Math.atan2(p.vy, p.vx);
            } else {
              p.vx *= 0.8;
              p.vy *= 0.8;
            }

            p.x = Math.max(76, Math.min(ARENA_W - 76, p.x + p.vx * dt));
            p.y = Math.max(76, Math.min(ARENA_H - 76, p.y + p.vy * dt));

            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 8) p.trail.shift();
          });

          // Blade-to-blade rival clash sparks
          if (clashCooldown <= 0) {
            for (let i = 0; i < players.length; i++) {
              const a = players[i];
              for (let j = i + 1; j < players.length; j++) {
                const b = players[j];
                if (isTeammate(a, b)) continue;
                const d = Math.hypot(b.x - a.x, b.y - a.y);
                if (d < 56 && (a.slashTimer > 0 || b.slashTimer > 0)) {
                  clashCooldown = 0.4;
                  const ang = Math.atan2(b.y - a.y, b.x - a.x);
                  const mx = (a.x + b.x) * 0.5;
                  const my = (a.y + b.y) * 0.5;
                  a.x = Math.max(76, Math.min(ARENA_W - 76, a.x - Math.cos(ang) * 28));
                  a.y = Math.max(76, Math.min(ARENA_H - 76, a.y - Math.sin(ang) * 28));
                  b.x = Math.max(76, Math.min(ARENA_W - 76, b.x + Math.cos(ang) * 28));
                  b.y = Math.max(76, Math.min(ARENA_H - 76, b.y + Math.sin(ang) * 28));
                  spawnJuice(mx, my, '#FEF08A', 14);
                  shockwaves.push({ x: mx, y: my, r: 12, color: '#FEF08A', life: 0.34 });
                  soundEngine.playKnifeClang();
                  break;
                }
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

      renderScene(remaining <= SURGE_THRESHOLD && countdownTimer <= 0);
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
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    soundEngine.unlockNow();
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
      x: Math.max(-1, Math.min(1, (e.clientX - origin.x) / 36)),
      y: Math.max(-1, Math.min(1, (e.clientY - origin.y) / 36)),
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
          {`${hud.score} pts`}
        </span>
        {hud.combo >= 2 && (
          <span className="text-[10px] font-black text-amber-200">{`x${hud.combo} STREAK`}</span>
        )}
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Fruit Duel"
        subtitle="Drag pad / steer keys to aim · Tap corner / Space to Slash combos x2–x5 & dodge bombs!"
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
                timeLeft <= SURGE_THRESHOLD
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
                {p.combo >= 2 && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-amber-300">
                    <Flame className="h-3 w-3" />
                    x{p.combo}
                  </span>
                )}
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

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
