import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Apple, Flame, Hand, Sparkles } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

type FruitKind = 'apple' | 'orange' | 'strawberry' | 'watermelon' | 'grapes' | 'golden' | 'bomb';

interface FruitDef {
  kind: FruitKind;
  label: string;
  accent: string;
  juice: string;
}

const TARGET_FRUITS: FruitDef[] = [
  { kind: 'apple', label: 'Crimson Apple', accent: '#EF4444', juice: '#FB7185' },
  { kind: 'orange', label: 'Sunny Citrus', accent: '#F97316', juice: '#FDBA74' },
  { kind: 'strawberry', label: 'Ruby Berry', accent: '#EC4899', juice: '#F472B6' },
  { kind: 'watermelon', label: 'Melon Wedge', accent: '#22C55E', juice: '#4ADE80' },
  { kind: 'grapes', label: 'Royal Grapes', accent: '#A855F7', juice: '#C084FC' },
];

interface TrayFruit {
  id: number;
  kind: FruitKind;
  angle: number;
  radius: number;
  scale: number;
  spin: number;
  hitFlash: number;
  respawnTimer: number;
}

interface OrchardPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  metallicGradient: string;
  metallicRim: string;
  score: number;
  combo: number;
  collectedKinds: FruitKind[];
  aimAngle: number;
  aimDir: number;
  sliceCooldown: number;
  slashAnim: number;
  slashTargetX: number;
  slashTargetY: number;
  aiThinkTimer: number;
}

interface JuiceParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

interface FloatingCallout {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 48;
const CENTER_X = ARENA_W / 2;
const CENTER_Y = ARENA_H / 2 + 22;
const PLATTER_RADIUS = 174;

export const FiveFruitsGame: React.FC<ActiveGameProps> = ({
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
  const [frenzyActive, setFrenzyActive] = useState(false);
  const [hudPlayers, setHudPlayers] = useState<OrchardPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padActionRef = useRef<Record<number, boolean>>({});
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
    setFrenzyActive(false);
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const totalParticipants = playerCount === 1 ? 2 : playerCount;
    const baseCornerAngles: Record<1 | 2 | 3 | 4, number> = {
      1: Math.PI * 0.75,
      2: Math.PI * 0.25,
      3: -Math.PI * 0.75,
      4: -Math.PI * 0.25,
    };

    const players: OrchardPlayer[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const startAngle =
        playerCount === 1
          ? slot.id === 1
            ? Math.PI * 0.5
            : -Math.PI * 0.5
          : baseCornerAngles[slot.id];
      players.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        metallicGradient: slot.metallicGradient,
        metallicRim: slot.metallicRim,
        score: 0,
        combo: 0,
        collectedKinds: [],
        aimAngle: startAngle + Math.PI,
        aimDir: i % 2 === 0 ? 1 : -1,
        sliceCooldown: 0,
        slashAnim: 0,
        slashTargetX: CENTER_X,
        slashTargetY: CENTER_Y,
        aiThinkTimer: 0.3 + i * 0.2,
      });
    }

    const pickRandomKind = (allowSpecial: boolean): FruitKind => {
      if (allowSpecial) {
        const r = Math.random();
        if (r < 0.1) return 'golden';
        if (r < 0.23) return 'bomb';
      }
      return TARGET_FRUITS[Math.floor(Math.random() * TARGET_FRUITS.length)].kind;
    };

    // 5 outer platter pedestals + 3 inner fast carousel fruits
    const fruits: TrayFruit[] = [];
    for (let i = 0; i < 5; i++) {
      fruits.push({
        id: i,
        kind: TARGET_FRUITS[i].kind,
        angle: (i * Math.PI * 2) / 5,
        radius: PLATTER_RADIUS,
        scale: 1,
        spin: 0,
        hitFlash: 0,
        respawnTimer: 0,
      });
    }
    for (let i = 0; i < 3; i++) {
      fruits.push({
        id: 5 + i,
        kind: pickRandomKind(true),
        angle: (i * Math.PI * 2) / 3 + 0.4,
        radius: 86,
        scale: 0.92,
        spin: 0,
        hitFlash: 0,
        respawnTimer: 0,
      });
    }

    const particles: JuiceParticle[] = [];
    const callouts: FloatingCallout[] = [];
    let frenzyTimer = 0;
    let frenzyCooldown = 11;
    let frenzyKind: FruitKind = 'watermelon';
    let platterRotation = 0;
    let innerRotation = 0;
    let shake = 0;
    let countdownTimer = 2.4;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let finished = false;
    let hudSyncTimer = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const syncHud = () => {
      setHudPlayers(
        players.map((p) => ({ ...p, collectedKinds: [...p.collectedKinds] }))
      );
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const speed = 70 + Math.random() * 260;
        const life = 0.45 + Math.random() * 0.4;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed - 40,
          color,
          size: 3 + Math.random() * 5,
          life,
          maxLife: life,
        });
      }
    };

    const getFruitPos = (f: TrayFruit) => {
      const rot = f.radius > 120 ? platterRotation : innerRotation;
      const a = f.angle + rot;
      return {
        x: CENTER_X + Math.cos(a) * f.radius,
        y: CENTER_Y + Math.sin(a) * f.radius,
      };
    };

    const getPlayerOrigin = (id: 1 | 2 | 3 | 4) => {
      if (playerCount === 1) {
        return id === 1 ? { x: CENTER_X, y: ARENA_H - 42 } : { x: CENTER_X, y: 84 };
      }
      if (id === 1) return { x: 148, y: ARENA_H - 72 };
      if (id === 2) return { x: ARENA_W - 148, y: ARENA_H - 72 };
      if (id === 3) return { x: 148, y: 108 };
      return { x: ARENA_W - 148, y: 108 };
    };

    const readControls = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      let steer = padSteerRef.current[id] ?? 0;
      let fire = Boolean(padActionRef.current[id]);
      if (id === 1) {
        if (k.has('a')) steer = -1;
        if (k.has('d')) steer = 1;
        if (k.has(' ')) fire = true;
      } else if (id === 2) {
        if (k.has('arrowleft')) steer = -1;
        if (k.has('arrowright')) steer = 1;
        if (k.has('enter')) fire = true;
      } else if (id === 3) {
        if (k.has('j')) steer = -1;
        if (k.has('l')) steer = 1;
        if (k.has('u')) fire = true;
      } else if (id === 4) {
        if (k.has('f')) steer = -1;
        if (k.has('h')) steer = 1;
        if (k.has('r')) fire = true;
      }
      return { steer, fire };
    };

    const performSlice = (p: OrchardPlayer) => {
      if (p.sliceCooldown > 0) return;
      p.sliceCooldown = 0.34;
      const origin = getPlayerOrigin(p.id);
      const dirX = Math.cos(p.aimAngle);
      const dirY = Math.sin(p.aimAngle);

      // Find closest active fruit along the slice beam
      let bestFruit: TrayFruit | null = null;
      let bestDistToBeam = 46;
      let bestAlong = 9999;

      for (const f of fruits) {
        if (f.respawnTimer > 0) continue;
        const pos = getFruitPos(f);
        const rx = pos.x - origin.x;
        const ry = pos.y - origin.y;
        const along = rx * dirX + ry * dirY;
        if (along < 40 || along > 560) continue;
        const perp = Math.abs(rx * -dirY + ry * dirX);
        if (perp < bestDistToBeam && along < bestAlong) {
          bestDistToBeam = perp;
          bestAlong = along;
          bestFruit = f;
        }
      }

      if (bestFruit) {
        const fPos = getFruitPos(bestFruit);
        p.slashAnim = 1;
        p.slashTargetX = fPos.x;
        p.slashTargetY = fPos.y;

        if (bestFruit.kind === 'bomb') {
          p.score = Math.max(0, p.score - 2);
          p.combo = 0;
          shake = 0.85;
          spawnBurst(fPos.x, fPos.y, '#EF4444', 24);
          spawnBurst(fPos.x, fPos.y, '#FACC15', 14);
          callouts.push({ x: fPos.x, y: fPos.y - 12, text: '-2 OUCH!', color: '#FB7185', life: 0.9 });
          soundEngine.playFruitHazard();
        } else if (bestFruit.kind === 'golden') {
          p.score += 5;
          p.combo += 1;
          spawnBurst(fPos.x, fPos.y, '#FDE047', 26);
          callouts.push({ x: fPos.x, y: fPos.y - 12, text: '+5 STAR FRUIT!', color: '#FDE047', life: 0.95 });
          soundEngine.playFruitSlice(true);
        } else {
          const def = TARGET_FRUITS.find((t) => t.kind === bestFruit!.kind)!;
          const isNewFor5 = !p.collectedKinds.includes(bestFruit.kind);
          if (isNewFor5) {
            p.collectedKinds.push(bestFruit.kind);
          }
          const pts = frenzyTimer > 0 ? 3 : isNewFor5 ? 2 : 1;
          p.score += pts;
          p.combo += 1;
          spawnBurst(fPos.x, fPos.y, def.juice, 20);

          if (p.collectedKinds.length >= 5) {
            p.collectedKinds = [];
            p.score += 5;
            shake = 0.45;
            spawnBurst(fPos.x, fPos.y, '#FACC15', 32);
            callouts.push({
              x: fPos.x,
              y: fPos.y - 18,
              text: '5-FRUIT MIX +5!',
              color: '#4ADE80',
              life: 1.15,
            });
            soundEngine.playFruitSlice(true);
          } else {
            callouts.push({
              x: fPos.x,
              y: fPos.y - 12,
              text: isNewFor5 ? `+${pts} NEW!` : `+${pts}`,
              color: def.juice,
              life: 0.75,
            });
            soundEngine.playFruitSlice(false);
          }
        }

        bestFruit.respawnTimer = 0.75;
        bestFruit.hitFlash = 1;
        syncHud();
      } else {
        // Missed slice whiff
        p.slashAnim = 0.75;
        p.slashTargetX = origin.x + dirX * 260;
        p.slashTargetY = origin.y + dirY * 260;
        soundEngine.playClick();
      }
    };

    const drawFruitMesh = (kind: FruitKind, x: number, y: number, r: number, spin: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(spin);

      // Soft tray shadow
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(3, r * 0.82, r * 0.85, r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();

      if (kind === 'apple') {
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 3, 0, 0, r * 1.1);
        g.addColorStop(0, '#FCA5A5');
        g.addColorStop(0.45, '#EF4444');
        g.addColorStop(1, '#991B1B');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#450A0A';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.65);
        ctx.bezierCurveTo(r * 0.9, -r * 1.05, r * 1.1, r * 0.55, 0, r * 0.92);
        ctx.bezierCurveTo(-r * 1.1, r * 0.55, -r * 0.9, -r * 1.05, 0, -r * 0.65);
        ctx.fill();
        ctx.stroke();

        // Stem + leaf
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.65);
        ctx.quadraticCurveTo(3, -r * 1.05, 6, -r * 1.15);
        ctx.stroke();
        ctx.fillStyle = '#22C55E';
        ctx.beginPath();
        ctx.ellipse(9, -r * 0.95, 9, 4.5, -0.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'orange') {
        const g = ctx.createRadialGradient(-r * 0.32, -r * 0.32, 3, 0, 0, r);
        g.addColorStop(0, '#FEF08A');
        g.addColorStop(0.45, '#F97316');
        g.addColorStop(1, '#C2410C');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#7C2D12';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Citrus segment gleam
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 1.6;
        for (let s = 0; s < 6; s++) {
          const a = (s * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
          ctx.stroke();
        }
        ctx.fillStyle = '#16A34A';
        ctx.beginPath();
        ctx.ellipse(6, -r * 0.94, 8, 4, -0.35, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'strawberry') {
        const g = ctx.createRadialGradient(-r * 0.25, -r * 0.25, 2, 0, 0, r);
        g.addColorStop(0, '#F9A8D4');
        g.addColorStop(0.45, '#F43F5E');
        g.addColorStop(1, '#9F1239');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#4C0519';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.72);
        ctx.bezierCurveTo(r * 0.95, -r * 0.7, r * 0.85, r * 0.35, 0, r * 0.96);
        ctx.bezierCurveTo(-r * 0.85, r * 0.35, -r * 0.95, -r * 0.7, 0, -r * 0.72);
        ctx.fill();
        ctx.stroke();

        // Golden seeds
        ctx.fillStyle = '#FDE047';
        for (const [sx, sy] of [
          [-9, -6],
          [9, -6],
          [-6, 6],
          [6, 6],
          [0, 15],
          [0, -4],
        ]) {
          ctx.beginPath();
          ctx.ellipse(sx, sy, 1.8, 2.6, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        // Scalloped green crown
        ctx.fillStyle = '#22C55E';
        ctx.beginPath();
        ctx.moveTo(-14, -r * 0.68);
        ctx.lineTo(-6, -r * 0.96);
        ctx.lineTo(0, -r * 0.72);
        ctx.lineTo(6, -r * 0.96);
        ctx.lineTo(14, -r * 0.68);
        ctx.closePath();
        ctx.fill();
      } else if (kind === 'watermelon') {
        // Thick wedge slice: green rind + pale pith + juicy crimson flesh + seeds
        ctx.fillStyle = '#15803D';
        ctx.strokeStyle = '#052E16';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -r * 0.35, r * 1.05, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.lineTo(0, -r * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#DCFCE7';
        ctx.beginPath();
        ctx.arc(0, -r * 0.35, r * 0.9, 0.2 * Math.PI, 0.8 * Math.PI);
        ctx.lineTo(0, -r * 0.35);
        ctx.closePath();
        ctx.fill();

        const wg = ctx.createRadialGradient(0, -r * 0.1, 3, 0, r * 0.2, r * 0.9);
        wg.addColorStop(0, '#FB7185');
        wg.addColorStop(1, '#DC2626');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.arc(0, -r * 0.35, r * 0.8, 0.21 * Math.PI, 0.79 * Math.PI);
        ctx.lineTo(0, -r * 0.35);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#0F172A';
        for (const [sx, sy] of [
          [-9, 8],
          [0, 14],
          [9, 8],
        ]) {
          ctx.beginPath();
          ctx.ellipse(sx, sy, 2.1, 3.2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind === 'grapes') {
        const orbs = [
          [-9, -7],
          [0, -9],
          [9, -7],
          [-6, 3],
          [6, 3],
          [0, 13],
        ];
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, -12);
        ctx.lineTo(0, -r * 0.98);
        ctx.stroke();
        ctx.fillStyle = '#22C55E';
        ctx.beginPath();
        ctx.ellipse(8, -r * 0.85, 8, 4, -0.35, 0, Math.PI * 2);
        ctx.fill();

        for (const [ox, oy] of orbs) {
          const gg = ctx.createRadialGradient(ox - 2.5, oy - 2.5, 1, ox, oy, 8.5);
          gg.addColorStop(0, '#E9D5FF');
          gg.addColorStop(0.5, '#A855F7');
          gg.addColorStop(1, '#581C87');
          ctx.fillStyle = gg;
          ctx.strokeStyle = '#3B0764';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(ox, oy, 8.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (kind === 'golden') {
        // Radiant 5-point Star-Fruit Crown
        const g = ctx.createRadialGradient(-4, -4, 2, 0, 0, r * 1.15);
        g.addColorStop(0, '#FEF9C3');
        g.addColorStop(0.5, '#FACC15');
        g.addColorStop(1, '#B45309');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          const rad = i % 2 === 0 ? r * 1.08 : r * 0.52;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // Spiky Rotten Hazard Bomb
        const bg = ctx.createRadialGradient(-6, -6, 3, 0, 0, r * 0.95);
        bg.addColorStop(0, '#475569');
        bg.addColorStop(0.55, '#1E293B');
        bg.addColorStop(1, '#020617');
        ctx.fillStyle = bg;
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Danger X & Fuse Spark
        ctx.strokeStyle = '#F87171';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-8, -8);
        ctx.lineTo(8, 8);
        ctx.moveTo(8, -8);
        ctx.lineTo(-8, 8);
        ctx.stroke();

        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.arc(r * 0.62, -r * 0.72, 4 + Math.sin(elapsed * 22) * 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Specular rim gloss
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.34, -r * 0.36, r * 0.2, r * 0.1, -0.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      elapsed += dt;
      shake = Math.max(0, shake - dt * 2.5);

      if (countdownTimer > 0) {
        countdownTimer -= dt;
        const ceil = Math.ceil(countdownTimer);
        if (ceil !== lastCountdown && ceil > 0) {
          lastCountdown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('SLICE!');
          soundEngine.playCountdownTick(true);
          window.setTimeout(() => setCountdownText(''), 500);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        platterRotation += dt * (frenzyTimer > 0 ? 1.15 : 0.72);
        innerRotation -= dt * (frenzyTimer > 0 ? 1.5 : 1.05);

        // Periodic 5-Fruit Frenzy event
        if (frenzyTimer > 0) {
          frenzyTimer = Math.max(0, frenzyTimer - dt);
          if (frenzyTimer <= 0) setFrenzyActive(false);
        } else {
          frenzyCooldown -= dt;
          if (frenzyCooldown <= 0) {
            frenzyTimer = 5.5;
            frenzyCooldown = 14;
            frenzyKind = TARGET_FRUITS[Math.floor(Math.random() * TARGET_FRUITS.length)].kind;
            for (let i = 0; i < 5; i++) {
              fruits[i].kind = frenzyKind;
              fruits[i].respawnTimer = 0;
            }
            setFrenzyActive(true);
            soundEngine.playPowerUp();
          }
        }

        // Update fruit respawns
        for (const f of fruits) {
          f.spin += dt * 0.7;
          f.hitFlash = Math.max(0, f.hitFlash - dt * 4);
          if (f.respawnTimer > 0) {
            f.respawnTimer -= dt;
            if (f.respawnTimer <= 0) {
              f.respawnTimer = 0;
              f.kind =
                frenzyTimer > 0 && f.id < 5
                  ? frenzyKind
                  : pickRandomKind(f.id >= 5 || Math.random() < 0.35);
            }
          }
        }

        // Player aiming & slicing
        for (const p of players) {
          p.sliceCooldown = Math.max(0, p.sliceCooldown - dt);
          p.slashAnim = Math.max(0, p.slashAnim - dt * 4.5);

          const origin = getPlayerOrigin(p.id);
          const centerAngle = Math.atan2(CENTER_Y - origin.y, CENTER_X - origin.x);

          if (p.isAi) {
            p.aimAngle = centerAngle + Math.sin(elapsed * 1.9 + p.id) * 0.68;
            p.aiThinkTimer -= dt;
            if (p.aiThinkTimer <= 0 && p.sliceCooldown <= 0) {
              // Check if a non-bomb fruit lies near AI beam
              const dirX = Math.cos(p.aimAngle);
              const dirY = Math.sin(p.aimAngle);
              const goodTarget = fruits.find((f) => {
                if (f.respawnTimer > 0 || f.kind === 'bomb') return false;
                const pos = getFruitPos(f);
                const rx = pos.x - origin.x;
                const ry = pos.y - origin.y;
                const along = rx * dirX + ry * dirY;
                const perp = Math.abs(rx * -dirY + ry * dirX);
                return along > 45 && along < 520 && perp < 34;
              });
              if (goodTarget) {
                performSlice(p);
                p.aiThinkTimer = 0.42 + Math.random() * 0.32;
              }
            }
          } else {
            const ctrl = readControls(p.id);
            if (Math.abs(ctrl.steer) > 0.12) {
              p.aimAngle += ctrl.steer * dt * 2.15;
            } else {
              // Gentle auto-sweep around center platter so tapping corner button feels great!
              p.aimAngle = centerAngle + Math.sin(elapsed * 1.8 + p.id * 1.1) * 0.62;
            }
            if (ctrl.fire) {
              performSlice(p);
            }
          }
        }

        hudSyncTimer += dt;
        if (hudSyncTimer >= 0.25) {
          hudSyncTimer = 0;
          setTimeLeft(Math.ceil(remaining));
        }

        if (remaining <= 0) {
          finished = true;
          setTimeLeft(0);
          const topScore = Math.max(...players.map((p) => p.score));
          const winners = players.filter((p) => p.score === topScore);
          let headline =
            winners.length === 1
              ? `${winners[0].name} Wins the Orchard!`
              : '5 Fruits Tie Match!';
          let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
          let isTeamWinner = (p: OrchardPlayer) => p.score === topScore;

          if (selectedMode === '2v2') {
            const teamA = players
              .filter((p) => p.id === 1 || p.id === 3)
              .reduce((sum, p) => sum + p.score, 0);
            const teamB = players
              .filter((p) => p.id === 2 || p.id === 4)
              .reduce((sum, p) => sum + p.score, 0);
            if (teamA > teamB) {
              headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
              winningHumanIds = [1, 3];
              isTeamWinner = (p) => p.id === 1 || p.id === 3;
            } else if (teamB > teamA) {
              headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
              winningHumanIds = [2, 4];
              isTeamWinner = (p) => p.id === 2 || p.id === 4;
            } else {
              headline = `2v2 Orchard Draw (${teamA}-${teamB})!`;
              winningHumanIds = [1, 2, 3, 4];
              isTeamWinner = () => true;
            }
          }

          const matchResult: MatchResult = {
            headline,
            subline: '5-Fruit Tropical Juice Blitz complete.',
            winningHumanIds,
            entries: players.map((p) => ({
              slotId: p.id,
              name: p.name,
              isAi: p.isAi,
              colorHex: p.color,
              scoreLabel: `${p.score} PTS`,
              numericScore: p.score,
              isWinner: isTeamWinner(p),
            })),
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
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 36 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      // === RENDER TROPICAL ORCHARD JUICE ARENA ===
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: '#2D1422',
        mid: '#190A17',
        bottom: '#09040D',
      });
      const vl = stage.visibleLeft;
      const vt = stage.visibleTop;
      const vr = stage.visibleRight;
      const vb = stage.visibleBottom;
      const vw = stage.visibleW;
      const vh = stage.visibleH;

      ctx.save();
      if (shake > 0) {
        ctx.translate(
          (Math.random() - 0.5) * shake * 10,
          (Math.random() - 0.5) * shake * 10
        );
      }

      const bgGrad = ctx.createRadialGradient(
        CENTER_X,
        CENTER_Y,
        40,
        CENTER_X,
        CENTER_Y,
        Math.max(vw, vh) * 0.7,
      );
      bgGrad.addColorStop(0, frenzyTimer > 0 ? '#4A1230' : '#2D1422');
      bgGrad.addColorStop(0.65, '#190A17');
      bgGrad.addColorStop(1, '#09040D');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(vl, vt, vw, vh);

      // Subtle Diagonal Bamboo Deck Planks
      ctx.strokeStyle = 'rgba(255, 190, 120, 0.05)';
      ctx.lineWidth = 2;
      const startX = Math.floor((vl - 200) / 64) * 64;
      for (let x = startX; x < vr + 200; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, vt);
        ctx.lineTo(x + 120, vb);
        ctx.stroke();
      }

      // Central Spinning Wooden Platter
      const outerPlatterGrad = ctx.createRadialGradient(
        CENTER_X - 40,
        CENTER_Y - 40,
        24,
        CENTER_X,
        CENTER_Y,
        PLATTER_RADIUS + 54
      );
      outerPlatterGrad.addColorStop(0, '#92400E');
      outerPlatterGrad.addColorStop(0.7, '#78350F');
      outerPlatterGrad.addColorStop(1, '#451A03');
      ctx.fillStyle = outerPlatterGrad;
      ctx.strokeStyle = frenzyTimer > 0 ? '#FDE047' : '#F59E0B';
      ctx.lineWidth = frenzyTimer > 0 ? 5 : 3;
      ctx.beginPath();
      ctx.arc(CENTER_X, CENTER_Y, PLATTER_RADIUS + 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Inner Carved Brass Ring
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.32)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(CENTER_X, CENTER_Y, 126, 0, Math.PI * 2);
      ctx.stroke();

      // Center Juice Emblem
      const hubGrad = ctx.createRadialGradient(CENTER_X - 6, CENTER_Y - 6, 4, CENTER_X, CENTER_Y, 36);
      hubGrad.addColorStop(0, '#FEF08A');
      hubGrad.addColorStop(0.55, '#F97316');
      hubGrad.addColorStop(1, '#9A3412');
      ctx.fillStyle = hubGrad;
      ctx.beginPath();
      ctx.arc(CENTER_X, CENTER_Y, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(frenzyTimer > 0 ? '5x!' : '5 FRUITS', CENTER_X, CENTER_Y);

      // Pedestal Discs & Fruits
      for (const f of fruits) {
        const pos = getFruitPos(f);
        ctx.fillStyle = 'rgba(15, 6, 4, 0.45)';
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.25)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 38 * f.scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (f.respawnTimer <= 0) {
          drawFruitMesh(f.kind, pos.x, pos.y, 31 * f.scale, f.spin);
        }
      }

      // Player Aim Beams, Harvester Blasters & Slash Trails
      for (const p of players) {
        const origin = getPlayerOrigin(p.id);
        const beamLen = 420;
        const bx = origin.x + Math.cos(p.aimAngle) * beamLen;
        const by = origin.y + Math.sin(p.aimAngle) * beamLen;

        ctx.save();
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 0.32;
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(origin.x, origin.y);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        if (p.slashAnim > 0) {
          ctx.save();
          ctx.globalAlpha = p.slashAnim;
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 8 * p.slashAnim;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(origin.x, origin.y);
          ctx.lineTo(p.slashTargetX, p.slashTargetY);
          ctx.stroke();

          ctx.strokeStyle = p.color;
          ctx.lineWidth = 4 * p.slashAnim;
          ctx.beginPath();
          ctx.arc(p.slashTargetX, p.slashTargetY, 34 * (1 - p.slashAnim * 0.4), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Beveled Metallic Turret Launcher
        ctx.save();
        ctx.translate(origin.x, origin.y);
        ctx.rotate(p.aimAngle);
        ctx.scale(1.24, 1.24);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-14, -14, 34, 28, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(4, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Player 5-Fruit Recipe Mini Slots
        const slotStartX = origin.x - 36;
        const slotY = origin.y > CENTER_Y ? origin.y - 34 : origin.y + 34;
        for (let s = 0; s < 5; s++) {
          const sx = slotStartX + s * 18;
          const filledKind = p.collectedKinds[s];
          const def = TARGET_FRUITS.find((t) => t.kind === filledKind);
          ctx.fillStyle = def ? def.accent : 'rgba(15, 23, 42, 0.85)';
          ctx.strokeStyle = def ? '#FFFFFF' : 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(sx, slotY, 6.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Juice Particles & Floating Callouts
      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 20px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#09040D';
        ctx.lineWidth = 5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore();
      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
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
    padActionRef.current[slotId] = true;
    padOriginXRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padSteerRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginXRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    padSteerRef.current[slotId] = Math.abs(dx) > 8 ? Math.max(-1, Math.min(1, dx / 24)) : 0;
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padActionRef.current[slotId] = false;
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
        aria-label={`${slot.label} slice fruit`}
        style={{
          ...(pressed
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 34px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Apple className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1">
          <Hand className="h-3 w-3" aria-hidden="true" />
          Slice!
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="5 Fruits"
        subtitle={
          frenzyActive
            ? '5-FRUIT FRENZY! Slice matching trays for +3 pts!'
            : 'Collect 5 distinct fruits for +5 Smoothie Bonus · Dodge Bombs!'
        }
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/45 bg-[#141824] px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums text-rose-200 shadow-xs">
              {frenzyActive ? <Sparkles className="h-3 w-3 text-amber-300" /> : <Flame className="h-3 w-3 text-rose-400" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(251,191,36,0.85)]">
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
          gameTitle="5 Fruits"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="5 Fruits"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
