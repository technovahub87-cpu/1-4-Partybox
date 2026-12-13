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
  ring: 'outer' | 'inner';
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

const MATCH_DURATION = 48;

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

    const getStageMetrics = () => {
      const w = canvas.clientWidth || window.innerWidth || 1020;
      const h = canvas.clientHeight || window.innerHeight || 600;
      const isPortrait = h > w * 1.04;
      const arenaW = isPortrait ? 640 : 1020;
      const arenaH = isPortrait ? 860 : 590;
      const centerX = arenaW / 2;
      const centerY = arenaH / 2 + (isPortrait ? 4 : 6);
      const outerRadius = isPortrait ? 194 : 182;
      const innerRadius = isPortrait ? 96 : 88;
      return { isPortrait, arenaW, arenaH, centerX, centerY, outerRadius, innerRadius };
    };

    const initMetrics = getStageMetrics();

    const totalParticipants = playerCount === 1 ? 2 : playerCount;
    const baseCornerAngles: Record<1 | 2 | 3 | 4, number> = {
      1: Math.PI * 0.75,
      2: playerCount === 2 ? -Math.PI * 0.25 : Math.PI * 0.25,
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
        slashTargetX: initMetrics.centerX,
        slashTargetY: initMetrics.centerY,
        aiThinkTimer: 0.3 + i * 0.2,
      });
    }

    const pickRandomKind = (allowSpecial: boolean): FruitKind => {
      if (allowSpecial) {
        const r = Math.random();
        if (r < 0.11) return 'golden';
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
        ring: 'outer',
        scale: 1.06,
        spin: i * 0.6,
        hitFlash: 0,
        respawnTimer: 0,
      });
    }
    for (let i = 0; i < 3; i++) {
      fruits.push({
        id: 5 + i,
        kind: pickRandomKind(true),
        angle: (i * Math.PI * 2) / 3 + 0.4,
        ring: 'inner',
        scale: 0.94,
        spin: i * 0.9,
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
    let countdownClearTimer: number | null = null;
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
        if (particles.length >= 90) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const speed = 75 + Math.random() * 270;
        const life = 0.45 + Math.random() * 0.4;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed - 40,
          color,
          size: 3.5 + Math.random() * 5.5,
          life,
          maxLife: life,
        });
      }
    };

    const getFruitPos = (f: TrayFruit, m: ReturnType<typeof getStageMetrics>) => {
      const rot = f.ring === 'outer' ? platterRotation : innerRotation;
      const rad = f.ring === 'outer' ? m.outerRadius : m.innerRadius;
      const a = f.angle + rot;
      return {
        x: m.centerX + Math.cos(a) * rad,
        y: m.centerY + Math.sin(a) * rad,
      };
    };

    const getPlayerOrigin = (id: 1 | 2 | 3 | 4, m: ReturnType<typeof getStageMetrics>) => {
      if (playerCount === 1) {
        return id === 1
          ? { x: m.centerX, y: m.arenaH - (m.isPortrait ? 138 : 114) }
          : { x: m.centerX, y: m.isPortrait ? 86 : 74 };
      }
      const padX = m.isPortrait ? 132 : 168;
      const padYBottom = m.isPortrait ? 134 : 96;
      const padYTop = m.isPortrait ? 128 : 96;

      if (playerCount === 2) {
        // Diagonally opposite corners: P1 Left-Bottom, P2 Right-Top
        return id === 1
          ? { x: padX, y: m.arenaH - padYBottom }
          : { x: m.arenaW - padX, y: padYTop };
      }
      if (id === 1) return { x: padX, y: m.arenaH - padYBottom };
      if (id === 2) return { x: m.arenaW - padX, y: m.arenaH - padYBottom };
      if (id === 3) return { x: padX, y: padYTop };
      return { x: m.arenaW - padX, y: padYTop };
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

    const performSlice = (p: OrchardPlayer, m: ReturnType<typeof getStageMetrics>) => {
      if (p.sliceCooldown > 0) return;
      p.sliceCooldown = 0.32;
      const origin = getPlayerOrigin(p.id, m);
      const dirX = Math.cos(p.aimAngle);
      const dirY = Math.sin(p.aimAngle);

      let bestFruit: TrayFruit | null = null;
      let bestDistToBeam = 52;
      let bestAlong = 9999;

      for (const f of fruits) {
        if (f.respawnTimer > 0) continue;
        const pos = getFruitPos(f, m);
        const rx = pos.x - origin.x;
        const ry = pos.y - origin.y;
        const along = rx * dirX + ry * dirY;
        if (along < 36 || along > 660) continue;
        const perp = Math.abs(rx * -dirY + ry * dirX);
        if (perp < bestDistToBeam && along < bestAlong) {
          bestDistToBeam = perp;
          bestAlong = along;
          bestFruit = f;
        }
      }

      if (bestFruit) {
        const fPos = getFruitPos(bestFruit, m);
        p.slashAnim = 1;
        p.slashTargetX = fPos.x;
        p.slashTargetY = fPos.y;

        if (bestFruit.kind === 'bomb') {
          p.score = Math.max(0, p.score - 2);
          p.combo = 0;
          shake = 0.85;
          spawnBurst(fPos.x, fPos.y, '#EF4444', 24);
          spawnBurst(fPos.x, fPos.y, '#FACC15', 14);
          if (callouts.length >= 14) callouts.shift();
          callouts.push({ x: fPos.x, y: fPos.y - 14, text: '-2 OUCH!', color: '#FB7185', life: 0.9 });
          soundEngine.playFruitHazard();
        } else if (bestFruit.kind === 'golden') {
          p.score += 5;
          p.combo += 1;
          spawnBurst(fPos.x, fPos.y, '#FDE047', 26);
          if (callouts.length >= 14) callouts.shift();
          callouts.push({ x: fPos.x, y: fPos.y - 14, text: '+5 STAR FRUIT!', color: '#FDE047', life: 0.95 });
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
          spawnBurst(fPos.x, fPos.y, def.juice, 22);

          if (p.collectedKinds.length >= 5) {
            p.collectedKinds = [];
            p.score += 5;
            shake = 0.45;
            spawnBurst(fPos.x, fPos.y, '#FACC15', 30);
            if (callouts.length >= 14) callouts.shift();
            callouts.push({
              x: fPos.x,
              y: fPos.y - 20,
              text: '5-FRUIT MIX +5!',
              color: '#4ADE80',
              life: 1.15,
            });
            soundEngine.playFruitSlice(true);
          } else {
            if (callouts.length >= 14) callouts.shift();
            callouts.push({
              x: fPos.x,
              y: fPos.y - 14,
              text: isNewFor5 ? `+${pts} NEW!` : `+${pts}`,
              color: def.juice,
              life: 0.78,
            });
            soundEngine.playFruitSlice(false);
          }
        }

        bestFruit.respawnTimer = 0.72;
        bestFruit.hitFlash = 1;
        syncHud();
      } else {
        p.slashAnim = 0.75;
        p.slashTargetX = origin.x + dirX * 280;
        p.slashTargetY = origin.y + dirY * 280;
        soundEngine.playClick();
      }
    };

    const drawFruitMesh = (kind: FruitKind, x: number, y: number, r: number, spin: number) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(spin);

      // Ground contact shadow on pedestal
      ctx.fillStyle = 'rgba(9, 5, 20, 0.44)';
      ctx.beginPath();
      ctx.ellipse(2, r * 0.78, r * 0.88, r * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();

      if (kind === 'apple') {
        const g = ctx.createRadialGradient(-r * 0.32, -r * 0.34, 3, 0, 0, r * 1.12);
        g.addColorStop(0, '#FECACA');
        g.addColorStop(0.38, '#EF4444');
        g.addColorStop(1, '#991B1B');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.66);
        ctx.bezierCurveTo(r * 0.96, -r * 1.06, r * 1.14, r * 0.56, 0, r * 0.94);
        ctx.bezierCurveTo(-r * 1.14, r * 0.56, -r * 0.96, -r * 1.06, 0, -r * 0.66);
        ctx.fill();
        ctx.stroke();

        // Stem + rich green leaf
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.65);
        ctx.quadraticCurveTo(3, -r * 1.06, 7, -r * 1.18);
        ctx.stroke();

        ctx.fillStyle = '#22C55E';
        ctx.strokeStyle = '#052E16';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(10, -r * 0.95, 10, 5, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (kind === 'orange') {
        const g = ctx.createRadialGradient(-r * 0.34, -r * 0.34, 3, 0, 0, r);
        g.addColorStop(0, '#FEF08A');
        g.addColorStop(0.42, '#FB923C');
        g.addColorStop(1, '#C2410C');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 1.8;
        for (let s = 0; s < 6; s++) {
          const a = (s * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
          ctx.stroke();
        }
        ctx.fillStyle = '#16A34A';
        ctx.strokeStyle = '#052E16';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(7, -r * 0.94, 9, 4.5, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (kind === 'strawberry') {
        const g = ctx.createRadialGradient(-r * 0.28, -r * 0.28, 2, 0, 0, r);
        g.addColorStop(0, '#FBCFE8');
        g.addColorStop(0.45, '#F43F5E');
        g.addColorStop(1, '#9F1239');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.72);
        ctx.bezierCurveTo(r * 0.98, -r * 0.7, r * 0.88, r * 0.36, 0, r * 0.98);
        ctx.bezierCurveTo(-r * 0.88, r * 0.36, -r * 0.98, -r * 0.7, 0, -r * 0.72);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FDE047';
        for (const [sx, sy] of [
          [-10, -6],
          [10, -6],
          [-7, 7],
          [7, 7],
          [0, 17],
          [0, -4],
        ]) {
          ctx.beginPath();
          ctx.ellipse(sx, sy, 2, 3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#22C55E';
        ctx.strokeStyle = '#052E16';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-16, -r * 0.68);
        ctx.lineTo(-7, -r * 0.98);
        ctx.lineTo(0, -r * 0.72);
        ctx.lineTo(7, -r * 0.98);
        ctx.lineTo(16, -r * 0.68);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (kind === 'watermelon') {
        ctx.fillStyle = '#15803D';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, -r * 0.35, r * 1.08, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.lineTo(0, -r * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#DCFCE7';
        ctx.beginPath();
        ctx.arc(0, -r * 0.35, r * 0.92, 0.2 * Math.PI, 0.8 * Math.PI);
        ctx.lineTo(0, -r * 0.35);
        ctx.closePath();
        ctx.fill();

        const wg = ctx.createRadialGradient(0, -r * 0.1, 3, 0, r * 0.2, r * 0.92);
        wg.addColorStop(0, '#FB7185');
        wg.addColorStop(1, '#DC2626');
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.arc(0, -r * 0.35, r * 0.82, 0.21 * Math.PI, 0.79 * Math.PI);
        ctx.lineTo(0, -r * 0.35);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#0F172A';
        for (const [sx, sy] of [
          [-10, 9],
          [0, 16],
          [10, 9],
        ]) {
          ctx.beginPath();
          ctx.ellipse(sx, sy, 2.3, 3.5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (kind === 'grapes') {
        const orbs = [
          [-10, -8],
          [0, -10],
          [10, -8],
          [-6, 3],
          [6, 3],
          [0, 15],
        ];
        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, -12);
        ctx.lineTo(0, -r * 0.98);
        ctx.stroke();
        ctx.fillStyle = '#22C55E';
        ctx.strokeStyle = '#052E16';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(9, -r * 0.85, 9, 4.5, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        for (const [ox, oy] of orbs) {
          const gg = ctx.createRadialGradient(ox - 2.5, oy - 2.5, 1, ox, oy, 9.5);
          gg.addColorStop(0, '#F3E8FF');
          gg.addColorStop(0.45, '#A855F7');
          gg.addColorStop(1, '#581C87');
          ctx.fillStyle = gg;
          ctx.strokeStyle = '#090514';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(ox, oy, 9.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (kind === 'golden') {
        const g = ctx.createRadialGradient(-4, -4, 2, 0, 0, r * 1.18);
        g.addColorStop(0, '#FEF9C3');
        g.addColorStop(0.5, '#FACC15');
        g.addColorStop(1, '#B45309');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI) / 5 - Math.PI / 2;
          const rad = i % 2 === 0 ? r * 1.12 : r * 0.54;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        // Spiky Hazard Bomb
        const bg = ctx.createRadialGradient(-6, -6, 3, 0, 0, r * 0.98);
        bg.addColorStop(0, '#64748B');
        bg.addColorStop(0.5, '#1E293B');
        bg.addColorStop(1, '#020617');
        ctx.fillStyle = bg;
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#F87171';
        ctx.lineWidth = 3.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-9, -9);
        ctx.lineTo(9, 9);
        ctx.moveTo(9, -9);
        ctx.lineTo(-9, 9);
        ctx.stroke();

        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.arc(r * 0.64, -r * 0.72, 4.5 + Math.sin(elapsed * 22) * 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Gloss highlight arc
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.34, -r * 0.36, r * 0.22, r * 0.11, -0.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const drawHarvesterLauncher = (p: OrchardPlayer, ox: number, oy: number) => {
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(p.aimAngle);
      ctx.scale(1.65, 1.65);

      // Soft contact shadow
      ctx.fillStyle = 'rgba(9, 5, 20, 0.48)';
      ctx.beginPath();
      ctx.ellipse(-2, 4, 28, 22, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crossed Twin Katana Blades protruding forward
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.2;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(6, dir * 10);
        ctx.quadraticCurveTo(24, dir * 13, 39, dir * 4);
        ctx.lineTo(29, dir * 2);
        ctx.lineTo(8, dir * 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Broad Ninja Shoulder Armor & Flowing Headband Tails
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-16, -24);
      ctx.quadraticCurveTo(4, -22, 16, -10);
      ctx.lineTo(8, 0);
      ctx.lineTo(16, 10);
      ctx.quadraticCurveTo(4, 22, -16, 24);
      ctx.quadraticCurveTo(-24, 0, -16, -24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Angular Ninja Kabuto Helmet / Slicer Visor (Non-Circular!)
      const domeGrad = ctx.createLinearGradient(-12, -16, 16, 16);
      domeGrad.addColorStop(0, '#FFFFFF');
      domeGrad.addColorStop(0.45, p.color);
      domeGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = domeGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-14, -14);
      ctx.lineTo(2, -18);
      ctx.lineTo(17, -9);
      ctx.lineTo(21, 0);
      ctx.lineTo(17, 9);
      ctx.lineTo(2, 18);
      ctx.lineTo(-14, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Golden Kabuto Crest & Glowing Ninja Visor
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(2, -12);
      ctx.lineTo(15, -18);
      ctx.lineTo(10, -6);
      ctx.lineTo(10, 6);
      ctx.lineTo(15, 18);
      ctx.lineTo(2, 12);
      ctx.lineTo(6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = p.slashAnim > 0 ? '#FEF08A' : '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(8, -6);
      ctx.lineTo(18, 0);
      ctx.lineTo(8, 6);
      ctx.closePath();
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

      const m = getStageMetrics();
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
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 500);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        platterRotation += dt * (frenzyTimer > 0 ? 1.15 : 0.72);
        innerRotation -= dt * (frenzyTimer > 0 ? 1.52 : 1.05);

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

        for (const p of players) {
          p.sliceCooldown = Math.max(0, p.sliceCooldown - dt);
          p.slashAnim = Math.max(0, p.slashAnim - dt * 4.5);

          const origin = getPlayerOrigin(p.id, m);
          const centerAngle = Math.atan2(m.centerY - origin.y, m.centerX - origin.x);

          if (p.isAi) {
            p.aimAngle = centerAngle + Math.sin(elapsed * 1.9 + p.id) * 0.68;
            p.aiThinkTimer -= dt;
            if (p.aiThinkTimer <= 0 && p.sliceCooldown <= 0) {
              const dirX = Math.cos(p.aimAngle);
              const dirY = Math.sin(p.aimAngle);
              const goodTarget = fruits.find((f) => {
                if (f.respawnTimer > 0 || f.kind === 'bomb') return false;
                const pos = getFruitPos(f, m);
                const rx = pos.x - origin.x;
                const ry = pos.y - origin.y;
                const along = rx * dirX + ry * dirY;
                const perp = Math.abs(rx * -dirY + ry * dirX);
                return along > 42 && along < 580 && perp < 38;
              });
              if (goodTarget) {
                performSlice(p, m);
                p.aiThinkTimer = 0.42 + Math.random() * 0.32;
              }
            }
          } else {
            const ctrl = readControls(p.id);
            if (Math.abs(ctrl.steer) > 0.12) {
              p.aimAngle += ctrl.steer * dt * 2.15;
            } else {
              p.aimAngle = centerAngle + Math.sin(elapsed * 1.85 + p.id * 1.15) * 0.64;
            }
            if (ctrl.fire) {
              performSlice(p, m);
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
              name:
                selectedMode === '2v2'
                  ? `${p.name} · Team ${p.id === 1 || p.id === 3 ? 'A' : 'B'}`
                  : p.name,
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
        c.y -= 38 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      // === RENDER FULL-BLEED TROPICAL ORCHARD JUICE ARENA ===
      const stage = beginFullStage(ctx, canvas, m.arenaW, m.arenaH, {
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
        m.centerX,
        m.centerY,
        40,
        m.centerX,
        m.centerY,
        Math.max(vw, vh) * 0.72
      );
      bgGrad.addColorStop(0, frenzyTimer > 0 ? '#551438' : '#311528');
      bgGrad.addColorStop(0.62, '#1A0B18');
      bgGrad.addColorStop(1, '#09040D');
      ctx.fillStyle = bgGrad;
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.moveTo(vl, vt);
      ctx.lineTo(vr, vt);
      ctx.lineTo(vr, vb);
      ctx.lineTo(vl, vb);
      ctx.closePath();
      ctx.fill();

      // Subtle Diagonal Bamboo Deck Planks
      ctx.strokeStyle = 'rgba(255, 190, 120, 0.055)';
      ctx.lineWidth = 2.2;
      const startX = Math.floor((vl - 200) / 68) * 68;
      for (let x = startX; x < vr + 200; x += 68) {
        ctx.beginPath();
        ctx.moveTo(x, vt);
        ctx.lineTo(x + 128, vb);
        ctx.stroke();
      }

      // Central Spinning Mahogany & Brass Platter
      const outerPlatterGrad = ctx.createRadialGradient(
        m.centerX - 42,
        m.centerY - 42,
        24,
        m.centerX,
        m.centerY,
        m.outerRadius + 58
      );
      outerPlatterGrad.addColorStop(0, '#9A4410');
      outerPlatterGrad.addColorStop(0.7, '#78350F');
      outerPlatterGrad.addColorStop(1, '#451A03');
      ctx.fillStyle = outerPlatterGrad;
      ctx.strokeStyle = frenzyTimer > 0 ? '#FDE047' : '#F59E0B';
      ctx.lineWidth = frenzyTimer > 0 ? 6 : 4;
      ctx.beginPath();
      ctx.arc(m.centerX, m.centerY, m.outerRadius + 52, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Carved Wood Grain & Brass Ring
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.34)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(m.centerX, m.centerY, m.innerRadius + 38, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(251, 146, 60, 0.16)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(m.centerX, m.centerY, m.outerRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Center Juice Emblem
      const hubGrad = ctx.createRadialGradient(
        m.centerX - 6,
        m.centerY - 6,
        4,
        m.centerX,
        m.centerY,
        40
      );
      hubGrad.addColorStop(0, '#FEF08A');
      hubGrad.addColorStop(0.55, '#F97316');
      hubGrad.addColorStop(1, '#9A3412');
      ctx.fillStyle = hubGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(m.centerX, m.centerY, 37, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 13px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(frenzyTimer > 0 ? '5x!' : '5 FRUITS', m.centerX, m.centerY);

      // Pedestal Discs & Rich Shaded Fruits
      for (const f of fruits) {
        const pos = getFruitPos(f, m);
        ctx.fillStyle = 'rgba(15, 6, 4, 0.5)';
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.34)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 43 * f.scale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (f.respawnTimer <= 0) {
          drawFruitMesh(f.kind, pos.x, pos.y, 35 * f.scale, f.spin);
        }
      }

      // Player Aim Beams, Sculpted Harvesters & Slash Trails
      for (const p of players) {
        const origin = getPlayerOrigin(p.id, m);
        const beamLen = 460;
        const bx = origin.x + Math.cos(p.aimAngle) * beamLen;
        const by = origin.y + Math.sin(p.aimAngle) * beamLen;

        ctx.save();
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = 0.36;
        ctx.lineWidth = 3.2;
        ctx.setLineDash([9, 9]);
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
          ctx.lineWidth = 9 * p.slashAnim;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(origin.x, origin.y);
          ctx.lineTo(p.slashTargetX, p.slashTargetY);
          ctx.stroke();

          ctx.strokeStyle = p.color;
          ctx.lineWidth = 4.5 * p.slashAnim;
          ctx.beginPath();
          ctx.arc(p.slashTargetX, p.slashTargetY, 38 * (1 - p.slashAnim * 0.4), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        drawHarvesterLauncher(p, origin.x, origin.y);

        // Player 5-Fruit Recipe Mini Slots (placed inward so corner pads never hide them)
        const slotStartX = origin.x - 38;
        const slotY = origin.y > m.centerY ? origin.y - 36 : origin.y + 36;
        for (let s = 0; s < 5; s++) {
          const sx = slotStartX + s * 19;
          const filledKind = p.collectedKinds[s];
          const def = TARGET_FRUITS.find((t) => t.kind === filledKind);
          ctx.fillStyle = def ? def.accent : 'rgba(15, 23, 42, 0.88)';
          ctx.strokeStyle = def ? '#FFFFFF' : 'rgba(255,255,255,0.34)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(sx, slotY, 7.2, 0, Math.PI * 2);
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
        ctx.font = '900 22px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#09040D';
        ctx.lineWidth = 5.5;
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
          {`${hud.score} pts · ${hud.collectedKinds.length}/5`}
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
