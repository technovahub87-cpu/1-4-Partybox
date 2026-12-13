import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Target, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface CupPongPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  baseX: number;
  baseY: number;
  aimAngle: number;
  aimCenter: number;
  aimSpan: number;
  power: number;
  charging: boolean;
  cooldown: number;
  score: number;
  cupsCleared: number;
  streak: number;
  aiTimer: number;
}

interface TableCup {
  id: number;
  ownerId: 1 | 2 | 3 | 4;
  x: number;
  y: number;
  radius: number;
  color: string;
  active: boolean;
  wobble: number;
  sinkAnim: number;
  splashRing: number;
}

interface PongBall {
  shooterId: 1 | 2 | 3 | 4;
  color: string;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  isBounceShot: boolean;
  bounced: boolean;
  isRicochet: boolean;
  ricochetAge: number;
  rx: number;
  ry: number;
  rvx: number;
  rvy: number;
  rh: number;
  rhv: number;
  spin: number;
  trail: Array<{ x: number; y: number; h: number }>;
}

interface SplashDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

const ARENA_W = 1040;
const ARENA_H = 620;
const MATCH_DURATION = 55;

export const CupPongGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<CupPongPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padHoldRef = useRef<Record<number, boolean>>({});
  const padSteerRef = useRef<Record<number, number>>({});
  const padOriginXRef = useRef<Record<number, { x: number; pointerId: number } | null>>({});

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
    const isFourWay = total >= 3 && selectedMode !== '2v2';

    const buildPlayers = (): CupPongPlayer[] => {
      if (!isFourWay) {
        if (selectedMode === '2v2') {
          const configs: Array<{
            id: 1 | 2 | 3 | 4;
            x: number;
            y: number;
            center: number;
          }> = [
            { id: 1, x: 145, y: 412, center: -0.14 },
            { id: 2, x: 895, y: 412, center: Math.PI + 0.14 },
            { id: 3, x: 145, y: 208, center: 0.14 },
            { id: 4, x: 895, y: 208, center: Math.PI - 0.14 },
          ];
          return configs.map((cfg, idx) => {
            const slot = PLAYER_SLOTS.find((s) => s.id === cfg.id)!;
            return {
              id: slot.id,
              name: `${slot.label} ${slot.colorName}`,
              isAi: false,
              color: slot.hex,
              baseX: cfg.x,
              baseY: cfg.y,
              aimAngle: cfg.center,
              aimCenter: cfg.center,
              aimSpan: 0.44,
              power: 0,
              charging: false,
              cooldown: 0,
              score: 0,
              cupsCleared: 0,
              streak: 0,
              aiTimer: 0.45 + idx * 0.15,
            };
          });
        }

        return [0, 1].map((idx) => {
          const slot = PLAYER_SLOTS[idx];
          const isAi = playerCount === 1 && slot.id > 1;
          const center = idx === 0 ? 0 : Math.PI;
          return {
            id: slot.id,
            name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
            isAi,
            color: slot.hex,
            baseX: idx === 0 ? 142 : 898,
            baseY: ARENA_H / 2,
            aimAngle: center,
            aimCenter: center,
            aimSpan: 0.5,
            power: 0,
            charging: false,
            cooldown: 0,
            score: 0,
            cupsCleared: 0,
            streak: 0,
            aiTimer: 0.5 + idx * 0.25,
          };
        });
      }

      const anchors: Array<{ x: number; y: number; center: number }> = [
        { x: 245, y: 500, center: -Math.PI * 0.34 },
        { x: 795, y: 500, center: -Math.PI * 0.66 },
        { x: 245, y: 120, center: Math.PI * 0.34 },
        { x: 795, y: 120, center: Math.PI * 0.66 },
      ];
      return PLAYER_SLOTS.slice(0, total).map((slot, idx) => ({
        id: slot.id,
        name: `${slot.label} ${slot.colorName}`,
        isAi: false,
        color: slot.hex,
        baseX: anchors[idx].x,
        baseY: anchors[idx].y,
        aimAngle: anchors[idx].center,
        aimCenter: anchors[idx].center,
        aimSpan: 0.58,
        power: 0,
        charging: false,
        cooldown: 0,
        score: 0,
        cupsCleared: 0,
        streak: 0,
        aiTimer: 0.5,
      }));
    };

    const players = buildPlayers();
    let nextCupId = 1;
    const cups: TableCup[] = [];

    const spawnCupRack = () => {
      cups.length = 0;
      if (!isFourWay) {
        const leftOwner = players.find((p) => p.id === 1)!;
        const rightOwner = players.find((p) => p.id === 2)!;
        const rowOffsets = [0, 1, 2];
        for (const col of rowOffsets) {
          const count = col + 1;
          const x = 335 - col * 52;
          for (let r = 0; r < count; r++) {
            const y = ARENA_H / 2 + (r - (count - 1) / 2) * 64;
            cups.push({
              id: nextCupId++,
              ownerId: leftOwner.id,
              x,
              y,
              radius: 27,
              color: leftOwner.color,
              active: true,
              wobble: 0,
              sinkAnim: 0,
              splashRing: 0,
            });
          }
        }
        for (const col of rowOffsets) {
          const count = col + 1;
          const x = 705 + col * 52;
          for (let r = 0; r < count; r++) {
            const y = ARENA_H / 2 + (r - (count - 1) / 2) * 64;
            cups.push({
              id: nextCupId++,
              ownerId: rightOwner.id,
              x,
              y,
              radius: 27,
              color: rightOwner.color,
              active: true,
              wobble: 0,
              sinkAnim: 0,
              splashRing: 0,
            });
          }
        }
      } else {
        const clusterCenters: Record<number, { cx: number; cy: number }> = {
          1: { cx: 382, cy: 392 },
          2: { cx: 658, cy: 392 },
          3: { cx: 382, cy: 228 },
          4: { cx: 658, cy: 228 },
        };
        const offsets = [
          { dx: 0, dy: -34 },
          { dx: -34, dy: 0 },
          { dx: 34, dy: 0 },
          { dx: 0, dy: 34 },
        ];
        for (const p of players) {
          const c = clusterCenters[p.id];
          for (const off of offsets) {
            cups.push({
              id: nextCupId++,
              ownerId: p.id,
              x: c.cx + off.dx,
              y: c.cy + off.dy,
              radius: 25,
              color: p.color,
              active: true,
              wobble: 0,
              sinkAnim: 0,
              splashRing: 0,
            });
          }
        }
      }
    };

    spawnCupRack();

    const balls: PongBall[] = [];
    const drops: SplashDrop[] = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    let countdownTimer = 2.1;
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

    const spawnSplash = (x: number, y: number, color: string, count = 22) => {
      if (drops.length > 90) drops.splice(0, drops.length - 90);
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 65 + Math.random() * 230;
        drops.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 45,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life: 0.45 + Math.random() * 0.35,
          size: 2.8 + Math.random() * 4.2,
        });
      }
    };

    const readControls = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      let steer = padSteerRef.current[id] ?? 0;
      let hold = Boolean(padHoldRef.current[id]);
      if (id === 1) {
        if (k.has('a') || k.has('w')) steer = -1;
        if (k.has('d') || k.has('s')) steer = 1;
        if (k.has(' ')) hold = true;
      } else if (id === 2) {
        if (k.has('arrowleft') || k.has('arrowup')) steer = -1;
        if (k.has('arrowright') || k.has('arrowdown')) steer = 1;
        if (k.has('enter')) hold = true;
      } else if (id === 3) {
        if (k.has('j') || k.has('i')) steer = -1;
        if (k.has('l') || k.has('k')) steer = 1;
        if (k.has('u')) hold = true;
      } else if (id === 4) {
        if (k.has('f') || k.has('t')) steer = -1;
        if (k.has('h') || k.has('g')) steer = 1;
        if (k.has('r')) hold = true;
      }
      return { steer, hold };
    };

    const getShotDistRange = () => {
      if (!isFourWay) return { min: 440, span: 310 };
      return { min: 230, span: 325 };
    };

    const shootBall = (p: CupPongPlayer) => {
      const { min, span } = getShotDistRange();
      const dist = min + Math.max(0.15, p.power) * span;
      const targetX = Math.max(175, Math.min(ARENA_W - 175, p.baseX + Math.cos(p.aimAngle) * dist));
      const targetY = Math.max(110, Math.min(ARENA_H - 110, p.baseY + Math.sin(p.aimAngle) * dist));
      const isBounceShot = p.power >= 0.28 && p.power <= 0.54;
      if (balls.length >= 16) balls.shift();
      balls.push({
        shooterId: p.id,
        color: p.color,
        startX: p.baseX,
        startY: p.baseY,
        targetX,
        targetY,
        progress: 0,
        isBounceShot,
        bounced: false,
        isRicochet: false,
        ricochetAge: 0,
        rx: targetX,
        ry: targetY,
        rvx: 0,
        rvy: 0,
        rh: 0,
        rhv: 0,
        spin: 0,
        trail: [],
      });
      p.charging = false;
      p.power = 0;
      p.cooldown = 0.4;
      soundEngine.playDiscThrow();
    };

    const isEnemyCup = (shooterId: 1 | 2 | 3 | 4, cupOwnerId: 1 | 2 | 3 | 4) => {
      if (selectedMode === '2v2') {
        const teamA = shooterId === 1 || shooterId === 3;
        const cupTeamA = cupOwnerId === 1 || cupOwnerId === 3;
        return teamA !== cupTeamA;
      }
      return shooterId !== cupOwnerId;
    };

    const sinkCupHit = (cup: TableCup, owner: CupPongPlayer | undefined, b: PongBall, wasBank = false) => {
      cup.active = false;
      cup.sinkAnim = 1;
      cup.splashRing = 1;
      if (!owner) return;

      owner.cupsCleared += 1;
      owner.streak += 1;
      const streakBonus = owner.streak >= 3 ? 1 : 0;
      const pts = (wasBank ? 3 : b.isBounceShot ? 2 : 1) + streakBonus;
      owner.score += pts;

      spawnSplash(cup.x, cup.y - 10, cup.color, 26);
      if (callouts.length >= 14) callouts.shift();
      callouts.push({
        x: cup.x,
        y: cup.y - 28,
        text: wasBank
          ? `+${pts} RIM BANK!`
          : b.isBounceShot
            ? `+${pts} BOUNCE!`
            : owner.streak >= 3
              ? `+${pts} ON FIRE!`
              : `+${pts} CUP!`,
        color: wasBank || b.isBounceShot ? '#FDE047' : owner.color,
        life: 1.0,
      });
      soundEngine.playCupSplash(b.isBounceShot || wasBank);

      const remainingEnemy = cups.filter((c) => c.active && isEnemyCup(owner.id, c.ownerId));
      if (remainingEnemy.length === 0) {
        owner.score += 3;
        callouts.push({
          x: ARENA_W / 2,
          y: ARENA_H / 2 - 40,
          text: `${owner.name} RACK CLEAR +3!`,
          color: '#FDE047',
          life: 1.4,
        });
        spawnCupRack();
      }
      syncHud();
    };

    const drawSculptedTablePath = (l: number, t: number, r: number, b: number, pinch: number) => {
      const mx = (l + r) * 0.5;
      const my = (t + b) * 0.5;
      ctx.beginPath();
      ctx.moveTo(l + 38, t);
      ctx.quadraticCurveTo(mx, t - pinch, r - 38, t);
      ctx.quadraticCurveTo(r, t, r, t + 38);
      ctx.quadraticCurveTo(r + pinch * 0.65, my, r, b - 38);
      ctx.quadraticCurveTo(r, b, r - 38, b);
      ctx.quadraticCurveTo(mx, b + pinch, l + 38, b);
      ctx.quadraticCurveTo(l, b, l, b - 38);
      ctx.quadraticCurveTo(l - pinch * 0.65, my, l, t + 38);
      ctx.quadraticCurveTo(l, t, l + 38, t);
      ctx.closePath();
    };

    const drawTableArena = (vLeft: number, vTop: number, vW: number, vH: number) => {
      const bg = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        60,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(vW, vH) * 0.72
      );
      bg.addColorStop(0, '#4F1434');
      bg.addColorStop(0.55, '#2A081B');
      bg.addColorStop(1, '#10030C');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(vLeft, vTop);
      ctx.lineTo(vLeft + vW, vTop);
      ctx.lineTo(vLeft + vW, vTop + vH);
      ctx.lineTo(vLeft, vTop + vH);
      ctx.closePath();
      ctx.fill();

      for (const lx of [260, 520, 780]) {
        const glow = ctx.createRadialGradient(lx, 120, 10, lx, 190, 240);
        glow.addColorStop(0, 'rgba(253, 224, 71, 0.14)');
        glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(lx, 190, 240, 0, Math.PI * 2);
        ctx.fill();
      }

      // Drop shadow under curved tournament stadium table
      ctx.save();
      drawSculptedTablePath(82, 54, ARENA_W - 82, ARENA_H - 36, 18);
      ctx.fillStyle = 'rgba(0,0,0,0.58)';
      ctx.fill();

      // Polished mahogany curved table frame
      const wood = ctx.createLinearGradient(80, 44, ARENA_W - 80, ARENA_H - 44);
      wood.addColorStop(0, '#B45309');
      wood.addColorStop(0.5, '#78350F');
      wood.addColorStop(1, '#451A03');
      ctx.fillStyle = wood;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 6;
      drawSculptedTablePath(80, 46, ARENA_W - 80, ARENA_H - 46, 18);
      ctx.fill();
      ctx.stroke();

      // Gold inlaid table rim
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 3;
      drawSculptedTablePath(88, 54, ARENA_W - 88, ARENA_H - 54, 15);
      ctx.stroke();

      // Crimson-velvet curved felt surface
      const felt = ctx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, 40, ARENA_W / 2, ARENA_H / 2, 480);
      felt.addColorStop(0, '#B91C1C');
      felt.addColorStop(0.65, '#7F1D1D');
      felt.addColorStop(1, '#450A0A');
      ctx.fillStyle = felt;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.5;
      drawSculptedTablePath(106, 70, ARENA_W - 106, ARENA_H - 70, 12);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Tournament center ring & midline
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.28)';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(ARENA_W / 2, 74);
      ctx.lineTo(ARENA_W / 2, ARENA_H - 74);
      ctx.stroke();
      if (isFourWay) {
        ctx.beginPath();
        ctx.moveTo(116, ARENA_H / 2);
        ctx.lineTo(ARENA_W - 116, ARENA_H / 2);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 68, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 52, 0, Math.PI * 2);
      ctx.stroke();

      // Coaster spots underneath cup locations
      for (const c of cups) {
        ctx.strokeStyle = c.active ? 'rgba(253, 224, 71, 0.22)' : 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y + 8, c.radius * 0.95, c.radius * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    const drawShadedCup = (cup: TableCup) => {
      if (!cup.active && cup.sinkAnim <= 0) return;

      const scale = (cup.active ? 1 : Math.max(0, cup.sinkAnim)) * 1.36;
      const r = cup.radius * scale;
      const cupH = 29 * scale;
      const wobX = Math.sin(elapsed * 28) * cup.wobble * 4.5;

      ctx.save();
      ctx.translate(cup.x + wobX, cup.y);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
      ctx.beginPath();
      ctx.ellipse(3, 14 * scale, r * 1.08, r * 0.54, 0, 0, Math.PI * 2);
      ctx.fill();

      const bodyGrad = ctx.createLinearGradient(-r, 0, r, 0);
      bodyGrad.addColorStop(0, '#090514');
      bodyGrad.addColorStop(0.24, cup.color);
      bodyGrad.addColorStop(0.58, '#FFFFFF');
      bodyGrad.addColorStop(0.76, cup.color);
      bodyGrad.addColorStop(1, '#1E1B4B');

      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-r, -cupH * 0.45);
      ctx.lineTo(-r * 0.74, cupH * 0.52);
      ctx.quadraticCurveTo(0, cupH * 0.76, r * 0.74, cupH * 0.52);
      ctx.lineTo(r, -cupH * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Molded horizontal grip ribs
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.lineWidth = 1.6;
      for (const frac of [-0.08, 0.16]) {
        ctx.beginPath();
        ctx.moveTo(-r * (0.9 - frac * 0.4), cupH * frac);
        ctx.quadraticCurveTo(0, cupH * (frac + 0.18), r * (0.9 - frac * 0.4), cupH * frac);
        ctx.stroke();
      }

      // Inner dark cup cavity + fizzy amber drink
      ctx.fillStyle = '#18050D';
      ctx.beginPath();
      ctx.ellipse(0, -cupH * 0.45, r, r * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();

      const liqGrad = ctx.createRadialGradient(-r * 0.2, -cupH * 0.42, 1, 0, -cupH * 0.39, r * 0.8);
      liqGrad.addColorStop(0, '#FEF08A');
      liqGrad.addColorStop(0.55, '#F59E0B');
      liqGrad.addColorStop(1, '#78350F');
      ctx.fillStyle = liqGrad;
      ctx.beginPath();
      ctx.ellipse(0, -cupH * 0.37, r * 0.76, r * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();

      // Foam bubbles on drink
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath();
      ctx.arc(-r * 0.3, -cupH * 0.42, 2.2, 0, Math.PI * 2);
      ctx.arc(r * 0.25, -cupH * 0.34, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Bold rolled white plastic rim
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.ellipse(0, -cupH * 0.45, r, r * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, -cupH * 0.45, r, r * 0.46, 0, 0, Math.PI * 2);
      ctx.stroke();

      if (cup.splashRing > 0) {
        ctx.strokeStyle = `rgba(254, 240, 138, ${cup.splashRing})`;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.ellipse(
          0,
          -cupH * 0.45,
          r * (1.2 + (1 - cup.splashRing) * 0.9),
          r * 0.56 * (1.2 + (1 - cup.splashRing) * 0.9),
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawPingPongBall = (
      x: number,
      y: number,
      h: number,
      spin: number,
      shadowX: number,
      shadowY: number,
      glowColor: string
    ) => {
      const shadowScale = Math.max(0.4, 1 - h / 210);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.44 * shadowScale})`;
      ctx.beginPath();
      ctx.ellipse(shadowX, shadowY + 9, 13 * shadowScale, 6.5 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      const r = 15 + h * 0.055;
      ctx.save();
      ctx.translate(x, y - h);

      const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.35, 1.5, 0, 0, r);
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.65, '#FEF3C7');
      grad.addColorStop(1, '#94A3B8');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.rotate(spin);
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.62, -0.4, 0.95);
      ctx.stroke();
      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...players.map((p) => p.score));
      const winners = players.filter((p) => p.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Rules the Table!` : 'Cup Pong Tie Showdown!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: CupPongPlayer) => p.score === topScore;

      if (selectedMode === '2v2') {
        const teamA = players
          .filter((p) => p.id === 1 || p.id === 3)
          .reduce((s, p) => s + p.score, 0);
        const teamB = players
          .filter((p) => p.id === 2 || p.id === 4)
          .reduce((s, p) => s + p.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (p) => p.id === 1 || p.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (p) => p.id === 2 || p.id === 4;
        } else {
          headline = `2v2 Cup Pong Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const matchResult: MatchResult = {
        headline,
        subline: 'Tournament Cup Pong complete with arc, bounce & bank shots.',
        winningHumanIds,
        entries: players.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} PTS · ${p.cupsCleared} CUPS`,
          numericScore: p.score,
          isWinner: isTeamWinner(p),
        })),
      };
      soundEngine.playVictory();
      setResult(matchResult);
      onMatchComplete(matchResult);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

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
          setCountdownText('SHOOT!');
          soundEngine.playCountdownTick(true);
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);

        for (const cup of cups) {
          cup.wobble = Math.max(0, cup.wobble - dt * 2.5);
          cup.splashRing = Math.max(0, cup.splashRing - dt * 1.8);
          if (!cup.active && cup.sinkAnim > 0) {
            cup.sinkAnim = Math.max(0, cup.sinkAnim - dt * 3.2);
          }
        }

        for (const p of players) {
          p.cooldown = Math.max(0, p.cooldown - dt);
          if (p.isAi) {
            const enemyCups = cups.filter((c) => c.active && isEnemyCup(p.id, c.ownerId));
            const pick = enemyCups[Math.floor((elapsed * 1.3 + p.id) % Math.max(1, enemyCups.length))];
            if (pick) {
              const targetA = Math.atan2(pick.y - p.baseY, pick.x - p.baseX);
              p.aimAngle += (targetA - p.aimAngle) * Math.min(1, dt * 4.5);
            }
            p.aiTimer -= dt;
            if (p.aiTimer <= 0 && p.cooldown <= 0 && pick) {
              const dist = Math.hypot(pick.x - p.baseX, pick.y - p.baseY);
              const { min, span } = getShotDistRange();
              const idealPower = Math.max(0.15, Math.min(0.95, (dist - min) / span));
              p.power = Math.max(0.18, Math.min(0.95, idealPower + (Math.random() - 0.5) * 0.14));
              shootBall(p);
              p.aiTimer = 0.72 + Math.random() * 0.48;
            }
          } else {
            const ctrl = readControls(p.id);
            if (Math.abs(ctrl.steer) > 0.08) {
              p.aimAngle = Math.max(
                p.aimCenter - p.aimSpan,
                Math.min(p.aimCenter + p.aimSpan, p.aimAngle + ctrl.steer * dt * 1.25)
              );
            } else if (!p.charging) {
              p.aimAngle = p.aimCenter + Math.sin(elapsed * 1.9 + p.id * 1.3) * (p.aimSpan * 0.85);
            }

            if (ctrl.hold && p.cooldown <= 0) {
              p.charging = true;
              p.power = Math.min(1, p.power + dt * 1.15);
              if (p.power >= 0.99) shootBall(p);
            } else if (p.charging) {
              shootBall(p);
            }
          }
        }

        // Update flying & ricocheting ping-pong balls
        for (let i = balls.length - 1; i >= 0; i--) {
          const b = balls[i];
          const owner = players.find((p) => p.id === b.shooterId);
          b.spin += dt * 22;

          if (!b.isRicochet) {
            b.progress = Math.min(1, b.progress + dt * 1.75);
            const t = b.progress;
            const gx = b.startX + (b.targetX - b.startX) * t;
            const gy = b.startY + (b.targetY - b.startY) * t;

            let h = 0;
            if (b.isBounceShot) {
              if (t < 0.56) {
                h = Math.sin((t / 0.56) * Math.PI) * 58;
              } else {
                if (!b.bounced) {
                  b.bounced = true;
                  soundEngine.playPingPongBounce();
                  spawnSplash(gx, gy, '#FEF08A', 7);
                }
                h = Math.sin(((t - 0.56) / 0.44) * Math.PI) * 95;
              }
            } else {
              h = Math.sin(t * Math.PI) * 135;
            }

            b.trail.push({ x: gx, y: gy, h });
            if (b.trail.length > 14) b.trail.shift();

            if (b.progress >= 1) {
              let hitCup: TableCup | null = null;
              let bestDist = 999;
              let grazeCup: TableCup | null = null;
              let grazeDist = 999;

              for (const c of cups) {
                if (!c.active || !isEnemyCup(b.shooterId, c.ownerId)) continue;
                const d = Math.hypot(b.targetX - c.x, b.targetY - c.y);
                if (d <= c.radius * 0.88 && d < bestDist) {
                  bestDist = d;
                  hitCup = c;
                } else if (d <= c.radius + 14 && d < grazeDist) {
                  grazeDist = d;
                  grazeCup = c;
                }
              }

              if (hitCup) {
                sinkCupHit(hitCup, owner, b, false);
                balls.splice(i, 1);
              } else if (grazeCup) {
                // Rim Ricochet hop! Can bank into a nearby cup
                grazeCup.wobble = 1;
                soundEngine.playPingPongBounce();
                spawnSplash(b.targetX, b.targetY, '#FEF08A', 8);
                const ang = Math.atan2(b.targetY - grazeCup.y, b.targetX - grazeCup.x) + (Math.random() - 0.5) * 0.4;
                b.isRicochet = true;
                b.ricochetAge = 0;
                b.rx = b.targetX;
                b.ry = b.targetY;
                b.rvx = Math.cos(ang) * 185;
                b.rvy = Math.sin(ang) * 185;
                b.rh = 12;
                b.rhv = 145;
              } else {
                if (owner) owner.streak = 0;
                soundEngine.playPingPongBounce();
                spawnSplash(b.targetX, b.targetY, '#E2E8F0', 6);
                balls.splice(i, 1);
              }
            }
          } else {
            b.ricochetAge += dt;
            b.rx += b.rvx * dt;
            b.ry += b.rvy * dt;
            b.rh += b.rhv * dt;
            b.rhv -= 540 * dt;
            b.trail.push({ x: b.rx, y: b.ry, h: Math.max(0, b.rh) });
            if (b.trail.length > 14) b.trail.shift();

            if (b.rh <= 0) {
              let bankCup: TableCup | null = null;
              for (const c of cups) {
                if (!c.active || !isEnemyCup(b.shooterId, c.ownerId)) continue;
                if (Math.hypot(b.rx - c.x, b.ry - c.y) <= c.radius * 0.92) {
                  bankCup = c;
                  break;
                }
              }
              if (bankCup) {
                sinkCupHit(bankCup, owner, b, true);
              } else {
                if (owner) owner.streak = 0;
                soundEngine.playPingPongBounce();
                spawnSplash(b.rx, b.ry, '#CBD5E1', 5);
              }
              balls.splice(i, 1);
            } else if (b.ricochetAge > 0.75) {
              balls.splice(i, 1);
            }
          }
        }

        hudSyncTimer += dt;
        if (hudSyncTimer >= 0.25) {
          hudSyncTimer = 0;
          setTimeLeft(Math.ceil(remaining));
        }

        if (remaining <= 0) {
          setTimeLeft(0);
          finishMatch();
        }
      }

      for (let i = drops.length - 1; i >= 0; i--) {
        const pt = drops[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 280 * dt;
        pt.life -= dt;
        if (pt.life <= 0) drops.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 30 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let padSide = 10;
      let padTop = 8;
      let padBot = cssW >= 640 ? 112 : 102;
      if (playerCount >= 2) {
        const wingW = Math.max(1, cssW - 232);
        const wingH = Math.max(1, cssH - 16);
        const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
        const bandTop = cssW >= 640 ? 110 : 100;
        const bandW = Math.max(1, cssW - 20);
        const bandH = Math.max(1, cssH - bandTop * 2);
        const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
        if (wingW >= 320 && sWing >= sBand) {
          padSide = 114;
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
      const scale = Math.min(availW / ARENA_W, availH / ARENA_H);
      const offsetX = padSide + (availW - ARENA_W * scale) * 0.5;
      const offsetY = padTop + (availH - ARENA_H * scale) * 0.5;
      const vLeft = -offsetX / scale;
      const vTop = -offsetY / scale;
      const vW = cssW / scale;
      const vH = cssH / scale;

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);

      drawTableArena(vLeft, vTop, vW, vH);

      const sortedCups = [...cups].sort((a, b) => a.y - b.y);
      for (const cup of sortedCups) drawShadedCup(cup);

      for (const p of players) {
        const { min, span } = getShotDistRange();
        const previewDist = min + p.power * span;
        const tx = Math.max(175, Math.min(ARENA_W - 175, p.baseX + Math.cos(p.aimAngle) * previewDist));
        const ty = Math.max(110, Math.min(ARENA_H - 110, p.baseY + Math.sin(p.aimAngle) * previewDist));

        if (!p.isAi) {
          const isBounce = p.power >= 0.28 && p.power <= 0.54;
          ctx.save();
          ctx.strokeStyle = p.charging ? (isBounce ? '#FDE047' : '#4ADE80') : p.color;
          ctx.globalAlpha = p.charging ? 0.9 : 0.42;
          ctx.lineWidth = p.charging ? 3.5 : 2.2;
          ctx.setLineDash([7, 6]);
          ctx.beginPath();
          ctx.moveTo(p.baseX, p.baseY);
          ctx.quadraticCurveTo(
            (p.baseX + tx) * 0.5,
            (p.baseY + ty) * 0.5 - (p.charging ? 78 : 44),
            tx,
            ty
          );
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.beginPath();
          ctx.ellipse(tx, ty, 18, 11, 0, 0, Math.PI * 2);
          ctx.stroke();

          // Power-Charge Arc Gauge around human paddle
          if (p.charging) {
            ctx.globalAlpha = 0.95;
            ctx.strokeStyle = '#090514';
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.arc(p.baseX, p.baseY, 36, -Math.PI * 0.8, Math.PI * 0.8);
            ctx.stroke();

            ctx.strokeStyle = isBounce ? '#FDE047' : '#4ADE80';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.arc(p.baseX, p.baseY, 36, -Math.PI * 0.8, -Math.PI * 0.8 + p.power * Math.PI * 1.6);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Sculpted Pro Ping-Pong Paddle & Shooter Gauntlet
        ctx.save();
        ctx.translate(p.baseX, p.baseY);
        ctx.rotate(p.aimAngle);
        ctx.scale(1.94, 1.94);

        // Contoured Wooden Paddle Handle
        const handleGrad = ctx.createLinearGradient(-26, -5, -8, 5);
        handleGrad.addColorStop(0, '#78350F');
        handleGrad.addColorStop(0.5, '#D97706');
        handleGrad.addColorStop(1, '#451A03');
        ctx.fillStyle = handleGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-26, -4.5);
        ctx.lineTo(-10, -6);
        ctx.lineTo(-10, 6);
        ctx.lineTo(-26, 4.5);
        ctx.quadraticCurveTo(-29, 0, -26, -4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Rubber-faced Tournament Paddle Blade
        const padGrad = ctx.createRadialGradient(-4, -5, 2, 2, 0, 22);
        padGrad.addColorStop(0, '#FFFFFF');
        padGrad.addColorStop(0.32, p.color);
        padGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = padGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-11, -7);
        ctx.quadraticCurveTo(-3, -24, 13, -18);
        ctx.quadraticCurveTo(22, 0, 13, 18);
        ctx.quadraticCurveTo(-3, 24, -11, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Inner Gold Paddle Rim Accent
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-7, -6);
        ctx.quadraticCurveTo(0, -18, 11, -13);
        ctx.quadraticCurveTo(17, 0, 11, 13);
        ctx.quadraticCurveTo(0, 18, -7, 6);
        ctx.stroke();

        // Aim arrow chevron nose
        ctx.fillStyle = '#FDE047';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(28, 0);
        ctx.lineTo(15, -7);
        ctx.lineTo(18, 0);
        ctx.lineTo(15, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      for (const b of balls) {
        for (let i = 0; i < b.trail.length; i++) {
          const tp = b.trail[i];
          ctx.save();
          ctx.globalAlpha = ((i + 1) / b.trail.length) * 0.4;
          ctx.fillStyle = b.isRicochet ? '#38BDF8' : b.isBounceShot ? '#FDE047' : b.color;
          ctx.beginPath();
          ctx.arc(tp.x, tp.y - tp.h, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        const cur = b.trail[b.trail.length - 1];
        if (cur) {
          drawPingPongBall(cur.x, cur.y, cur.h, b.spin, cur.x, cur.y, b.color);
        }
      }

      for (const pt of drops) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 1.6);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 22px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((k === 'escape' || k === 'p') && !e.repeat) {
        togglePause();
        return;
      }
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      keysHeldRef.current.add(k);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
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
    padHoldRef.current[slotId] = true;
    padOriginXRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padSteerRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginXRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    padSteerRef.current[slotId] = Math.abs(dx) > 12 ? Math.max(-1, Math.min(1, dx / 36)) : 0;
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padHoldRef.current[slotId] = false;
    padSteerRef.current[slotId] = 0;
    padOriginXRef.current[slotId] = null;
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
        aria-label={`${slot.label} aim and shoot pong ball`}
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
          <Target className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 font-mono text-xs font-extrabold tabular-nums">
          {hud.score} pts
        </span>
        <span className="mt-0.5 text-[10px] sm:text-[11px] font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {pressed ? 'Release!' : 'Aim & Shoot'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Cup Pong"
        subtitle="Drag pad to steer · Hold & release for Direct (+1) or Gold Bounce (+2) & Rim Banks (+3)!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-rose-200 shadow-xs">
              <Timer className="h-3 w-3 text-rose-400" />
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
                {p.streak >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
              </div>
            ))}
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(255,59,92,0.85)]">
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
          gameTitle="Cup Pong"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Cup Pong"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
