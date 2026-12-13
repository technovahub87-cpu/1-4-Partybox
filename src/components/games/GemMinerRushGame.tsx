import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Gem, Hand, Sparkles, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface MinerPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  anchorX: number;
  anchorY: number;
  angle: number;
  swingDir: number;
  hookState: 'IDLE' | 'SHOOTING' | 'RETRACTING';
  hookLen: number;
  grabbedGemId: number | null;
  stunTimer: number;
  score: number;
  gemsReeled: number;
  combo: number;
  maxCombo: number;
}

interface CavernVein {
  id: number;
  kind: 'diamond' | 'emerald' | 'ruby' | 'gold' | 'boulder';
  x: number;
  y: number;
  vx: number;
  radius: number;
  value: number;
  weight: number;
  phase: number;
  grabbedBy: number | null;
}

interface RockShard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

const ARENA_W = 900;
const ARENA_H = 560;
const MATCH_DURATION = 45;
const FEVER_THRESHOLD = 10;

function lerpHex(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) * (1 - c) + ((b >> 16) & 255) * c);
  const g = Math.round(((a >> 8) & 255) * (1 - c) + ((b >> 8) & 255) * c);
  const bl = Math.round((a & 255) * (1 - c) + (b & 255) * c);
  return `rgb(${r}, ${g}, ${bl})`;
}

function computeSafeStage(cssW: number, cssH: number, playerCount: number) {
  let padSide = 12;
  let padTop = 10;
  let padBot = cssW >= 640 ? 124 : 114;
  if (playerCount >= 2) {
    const wingW = Math.max(1, cssW - 248);
    const wingH = Math.max(1, cssH - 18);
    const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
    const bandTop = cssW >= 640 ? 122 : 114;
    const bandW = Math.max(1, cssW - 24);
    const bandH = Math.max(1, cssH - bandTop * 2);
    const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
    if (wingW >= 320 && sWing >= sBand) {
      padSide = cssW >= 640 ? 124 : 114;
      padTop = 10;
      padBot = 10;
    } else {
      padSide = 12;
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

function tracePolygonPath(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  right: number,
  bottom: number
) {
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, bottom);
  ctx.lineTo(left, bottom);
  ctx.closePath();
}

export const GemMinerRushGame: React.FC<ActiveGameProps> = ({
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
  const [isFeverHud, setIsFeverHud] = useState(false);
  const [hudPlayers, setHudPlayers] = useState<MinerPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerXRef = useRef<Record<number, number>>({});
  const padOriginRef = useRef<Record<number, { x: number; pointerId: number } | null>>({});
  const launchQueueRef = useRef<Record<number, boolean>>({});

  // Lock intended landscape orientation when supported
  useEffect(() => {
    const ori = (window.screen as unknown as {
      orientation?: { lock?: (o: string) => Promise<void>; unlock?: () => void };
    })?.orientation;
    let locked = false;
    if (ori?.lock) {
      ori
        .lock('landscape')
        .then(() => {
          locked = true;
        })
        .catch(() => {});
    }
    return () => {
      if (locked) {
        try {
          ori?.unlock?.();
        } catch {
          // Ignore unlock errors
        }
      }
    };
  }, []);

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
    setIsFeverHud(false);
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
    const players: MinerPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const anchorX = ARENA_W * (0.19 + ((idx + 0.5) / total) * 0.62);
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        anchorX,
        anchorY: 104,
        angle: Math.PI * 0.5,
        swingDir: idx % 2 === 0 ? 1 : -1,
        hookState: 'IDLE',
        hookLen: 76,
        grabbedGemId: null,
        stunTimer: 0,
        score: 0,
        gemsReeled: 0,
        combo: 0,
        maxCombo: 1,
      };
    });

    const veins: CavernVein[] = [];
    const shards: RockShard[] = [];
    let nextVeinId = 1;
    let spawnTimer = 0.2;
    let stageLevel = 1;
    let themeBlend = 0;
    let feverTriggered = false;
    let screenShake = 0;

    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      rot: number;
      life: number;
      maxLife: number;
      color: string;
    }> = [];

    const rings: Array<{
      x: number;
      y: number;
      r: number;
      maxR: number;
      life: number;
      color: string;
    }> = [];

    const callouts: Array<{
      x: number;
      y: number;
      text: string;
      color: string;
      life: number;
      scale: number;
    }> = [];

    const spawnBurst = (x: number, y: number, color: string, count = 20) => {
      for (let i = 0; i < count; i++) {
        if (particles.length > 200) particles.shift();
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const spd = 95 + Math.random() * 215;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: 4.5 + Math.random() * 5.5,
          rot: a,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
          color,
        });
      }
    };

    const spawnRockShatter = (x: number, y: number, color: string) => {
      for (let i = 0; i < 7; i++) {
        if (shards.length > 48) shards.shift();
        const a = (i / 7) * Math.PI * 2 + Math.random() * 0.5;
        const spd = 120 + Math.random() * 190;
        shards.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 40,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 11,
          size: 10 + Math.random() * 8,
          color,
          life: 0.55,
          maxLife: 0.55,
        });
      }
    };

    const spawnRingFx = (x: number, y: number, color: string, maxR = 112) => {
      if (rings.length > 28) rings.shift();
      rings.push({ x, y, r: 16, maxR, life: 0.42, color });
    };

    const spawnVein = (inFever: boolean) => {
      if (veins.length >= 16) return;
      const roll = Math.random();
      const kind: CavernVein['kind'] =
        roll > (inFever ? 0.68 : 0.8)
          ? 'diamond'
          : roll < 0.16
            ? 'boulder'
            : roll < 0.4
              ? 'gold'
              : roll < 0.68
                ? 'emerald'
                : 'ruby';
      const y = 242 + Math.random() * (ARENA_H - 302);
      const depthBoost = (y - 220) / (ARENA_H - 220);
      const value =
        kind === 'diamond'
          ? 34
          : kind === 'emerald'
            ? 20
            : kind === 'ruby'
              ? 18
              : kind === 'gold'
                ? 14
                : 0;
      const radius =
        kind === 'diamond' ? 38 : kind === 'boulder' ? 40 : kind === 'gold' ? 33 : 35;
      const weight =
        kind === 'boulder' ? 2.0 : kind === 'diamond' ? 1.32 : 0.95 + depthBoost * 0.3;
      veins.push({
        id: nextVeinId++,
        kind,
        x: 76 + Math.random() * (ARENA_W - 152),
        y,
        vx: (Math.random() > 0.5 ? 1 : -1) * (18 + Math.random() * 26),
        radius,
        value,
        weight,
        phase: Math.random() * Math.PI * 2,
        grabbedBy: null,
      });
    };

    for (let i = 0; i < 11; i++) spawnVein(false);

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p })));
    syncHud();

    const keyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        e.preventDefault();
        togglePause();
        return;
      }
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
      }
      keysHeldRef.current.add(k);
      if (k === ' ' || k === 's') launchQueueRef.current[1] = true;
      if (k === 'enter' || k === 'arrowdown') launchQueueRef.current[2] = true;
      if (k === 'u' || k === 'k') launchQueueRef.current[3] = true;
      if (k === 'r' || k === 'g') launchQueueRef.current[4] = true;
    };

    const keyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.key.toLowerCase());
    };

    window.addEventListener('keydown', keyDown);
    window.addEventListener('keyup', keyUp);

    let elapsed = 0;
    let countdownStep = 3;
    let phase: 'COUNTDOWN' | 'PLAYING' | 'DONE' = 'COUNTDOWN';
    let lastTs = performance.now();
    let rafId = 0;
    let finished = false;
    let hudSyncTimer = 0;
    let countdownClearTimer: number | null = null;

    soundEngine.playCountdownTick(false);

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;
      phase = 'DONE';

      const is2v2 = selectedMode === '2v2' && players.length === 4;
      let winningHumanIds: Array<1 | 2 | 3 | 4> = [];
      let headline = 'Motherlode Claimed!';
      let subline = 'Deep cavern crystals reeled in before collapse!';

      if (is2v2) {
        const teamA = players[0].score + players[2].score;
        const teamB = players[1].score + players[3].score;
        if (teamA > teamB) {
          winningHumanIds = [1, 3];
          headline = 'Team Red & Green Struck Diamond!';
          subline = `Team A hauled ${teamA} vs ${teamB} pts.`;
        } else if (teamB > teamA) {
          winningHumanIds = [2, 4];
          headline = 'Team Blue & Yellow Struck Diamond!';
          subline = `Team B hauled ${teamB} vs ${teamA} pts.`;
        } else {
          winningHumanIds = [1, 2, 3, 4];
          headline = 'Cavern Gold Tie!';
          subline = `Both mining crews tied at ${teamA} pts!`;
        }
      } else {
        const bestScore = Math.max(...players.map((p) => p.score));
        const winners = players.filter((p) => p.score === bestScore);
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        if (winners.length > 1) {
          headline = 'Diamond Tie!';
          subline = `Miners tied at ${bestScore} pts!`;
        } else if (winners[0].isAi) {
          headline = `${winners[0].name} Won the Dig!`;
          subline = `Claimed the richest veins with ${bestScore} pts.`;
        } else {
          headline = `${winners[0].name} Is Gem Baron!`;
          subline = `Reeled ${winners[0].gemsReeled} crystals for ${bestScore} pts!`;
        }
      }

      soundEngine.playVictory();
      const matchRes: MatchResult = {
        headline,
        subline,
        highlights: [
          `Peak grapple streak: x${Math.max(...players.map((p) => p.maxCombo))}`,
          `Total crystals hauled: ${players.reduce((s, p) => s + p.gemsReeled, 0)}`,
        ],
        winningHumanIds,
        entries: [...players]
          .sort((a, b) => b.score - a.score)
          .map((p) => ({
            slotId: p.id,
            name: p.name,
            isAi: p.isAi,
            colorHex: p.color,
            scoreLabel: `${p.score} pts`,
            numericScore: p.score,
            isWinner: is2v2
              ? winningHumanIds.includes(p.id)
              : p.score === Math.max(...players.map((x) => x.score)),
          })),
      };
      setResult(matchRes);
      onMatchComplete(matchRes);
    };

    const drawVein = (v: CavernVein, t: number) => {
      ctx.save();
      const glowPulse = 0.3 + Math.sin(t * 4 + v.phase) * 0.12;
      ctx.translate(v.x, v.y);

      if (v.kind === 'boulder') {
        const rockGrad = ctx.createRadialGradient(-10, -10, 6, 0, 0, v.radius);
        rockGrad.addColorStop(0, '#64748B');
        rockGrad.addColorStop(0.65, '#334155');
        rockGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = rockGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const r = v.radius * (0.88 + Math.sin(i * 2.1 + v.phase) * 0.14);
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(-v.radius * 0.4, -v.radius * 0.3);
        ctx.lineTo(0, 2);
        ctx.lineTo(v.radius * 0.35, -v.radius * 0.25);
        ctx.stroke();
        ctx.restore();
        return;
      }

      const aura =
        v.kind === 'diamond'
          ? `rgba(103, 232, 249, ${glowPulse})`
          : v.kind === 'emerald'
            ? `rgba(52, 211, 153, ${glowPulse})`
            : v.kind === 'ruby'
              ? `rgba(251, 113, 133, ${glowPulse})`
              : `rgba(250, 204, 21, ${glowPulse})`;
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.ellipse(0, 0, v.radius + 16, v.radius + 14, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 5;

      if (v.kind === 'diamond') {
        const g = ctx.createRadialGradient(-7, -9, 4, 0, 0, v.radius);
        g.addColorStop(0, '#FFFFFF');
        g.addColorStop(0.55, '#67E8F9');
        g.addColorStop(1, '#0284C7');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-23, -24);
        ctx.lineTo(23, -24);
        ctx.lineTo(38, -3);
        ctx.lineTo(0, 35);
        ctx.lineTo(-38, -3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255,255,255,0.68)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-14, -22);
        ctx.lineTo(0, 32);
        ctx.lineTo(14, -22);
        ctx.stroke();
      } else if (v.kind === 'gold') {
        // Multi-Nugget 3D Faceted Gold Ore Cluster (Zero flat circles!)
        const g = ctx.createRadialGradient(-8, -8, 4, 0, 0, v.radius + 4);
        g.addColorStop(0, '#FEF9C3');
        g.addColorStop(0.55, '#FACC15');
        g.addColorStop(1, '#B45309');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-28, 6);
        ctx.lineTo(-20, -22);
        ctx.lineTo(2, -30);
        ctx.lineTo(24, -18);
        ctx.lineTo(32, 8);
        ctx.lineTo(14, 28);
        ctx.lineTo(-14, 26);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-14, -12);
        ctx.lineTo(2, -4);
        ctx.lineTo(18, -14);
        ctx.moveTo(2, -4);
        ctx.lineTo(2, 18);
        ctx.stroke();
      } else {
        const g = ctx.createRadialGradient(-6, -7, 4, 0, 0, v.radius);
        if (v.kind === 'emerald') {
          g.addColorStop(0, '#D1FAE5');
          g.addColorStop(0.55, '#34D399');
          g.addColorStop(1, '#047857');
        } else {
          g.addColorStop(0, '#FFE4E6');
          g.addColorStop(0.55, '#FB7185');
          g.addColorStop(1, '#BE123C');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, -v.radius);
        ctx.lineTo(v.radius * 0.85, -5);
        ctx.lineTo(v.radius * 0.55, v.radius * 0.9);
        ctx.lineTo(-v.radius * 0.55, v.radius * 0.9);
        ctx.lineTo(-v.radius * 0.85, -5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawMiner = (p: MinerPlayer, t: number) => {
      const tipX = p.anchorX + Math.cos(p.angle) * p.hookLen;
      const tipY = p.anchorY + Math.sin(p.angle) * p.hookLen;

      // Volumetric Headlamp Cone sweeping along aim vector
      ctx.save();
      ctx.translate(p.anchorX, p.anchorY - 14);
      ctx.rotate(p.angle);
      const beamCone = ctx.createRadialGradient(14, 0, 6, 95, 0, 210);
      beamCone.addColorStop(0, 'rgba(254, 240, 138, 0.24)');
      beamCone.addColorStop(0.65, 'rgba(254, 240, 138, 0.08)');
      beamCone.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = beamCone;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.arc(10, 0, 210, -0.32, 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Dynamic Braided Grapple Tether + Tension Coils
      ctx.save();
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 13;
      ctx.beginPath();
      ctx.moveTo(p.anchorX, p.anchorY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      ctx.strokeStyle = p.hookState === 'IDLE' ? '#94A3B8' : p.color;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(p.anchorX, p.anchorY);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();

      // Crackling Energy Coils along tether when pulling/shooting
      if (p.hookState !== 'IDLE') {
        ctx.strokeStyle = p.hookState === 'RETRACTING' ? '#FEF08A' : '#67E8F9';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        const segs = Math.max(4, Math.floor(p.hookLen / 24));
        for (let i = 0; i <= segs; i++) {
          const frac = i / segs;
          const wave = i === 0 || i === segs ? 0 : Math.sin(t * 28 + i * 1.9) * 8;
          const px = p.anchorX + Math.cos(p.angle) * (p.hookLen * frac) - Math.sin(p.angle) * wave;
          const py = p.anchorY + Math.sin(p.angle) * (p.hookLen * frac) + Math.cos(p.angle) * wave;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Articulated 3-Prong Mechanical Extractor Claw
      ctx.translate(tipX, tipY);
      ctx.rotate(p.angle - Math.PI * 0.5);
      ctx.scale(1.95, 1.95);
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.5;
      const clampClose = p.grabbedGemId !== null ? 0.35 : 0;

      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.moveTo(-18 + clampClose * 6, 16);
      ctx.quadraticCurveTo(-21, -4, 0, -9);
      ctx.quadraticCurveTo(21, -4, 18 - clampClose * 6, 16);
      ctx.lineTo(10 - clampClose * 4, 21);
      ctx.lineTo(0, 6);
      ctx.lineTo(-10 + clampClose * 4, 21);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Center Claw Laser Node
      ctx.fillStyle = p.grabbedGemId !== null ? '#FEF08A' : '#22D3EE';
      ctx.beginPath();
      ctx.moveTo(0, -3);
      ctx.lineTo(5, 3);
      ctx.lineTo(0, 9);
      ctx.lineTo(-5, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Expressive Shaded Miner Character (Helmet / Goggles / Backpack / Launcher!)
      ctx.save();
      ctx.translate(p.anchorX, p.anchorY - 10);
      ctx.scale(1.95, 1.95);
      if (p.stunTimer > 0 && Math.floor(t * 16) % 2 === 0) ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.4;

      // Winch & Oxygen Backpack behind Miner
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(-22, -12);
      ctx.lineTo(22, -12);
      ctx.lineTo(20, 14);
      ctx.lineTo(-20, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Armored Mining Vest / Torso
      const vestGrad = ctx.createLinearGradient(-16, -6, 16, 18);
      vestGrad.addColorStop(0, '#FFFFFF');
      vestGrad.addColorStop(0.38, p.color);
      vestGrad.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = vestGrad;
      ctx.beginPath();
      ctx.moveTo(-18, -4);
      ctx.lineTo(18, -4);
      ctx.lineTo(15, 16);
      ctx.lineTo(-15, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Pneumatic Grapple Launcher Mount aiming along p.angle
      ctx.save();
      ctx.translate(0, 10);
      ctx.rotate(p.angle);
      ctx.fillStyle = '#94A3B8';
      ctx.beginPath();
      ctx.moveTo(-4, -7);
      ctx.lineTo(22, -5);
      ctx.lineTo(26, 0);
      ctx.lineTo(22, 5);
      ctx.lineTo(-4, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Expressive Miner Face & Jaw Silhouette
      ctx.fillStyle = '#FDBA74';
      ctx.beginPath();
      ctx.moveTo(-12, -16);
      ctx.lineTo(12, -16);
      ctx.lineTo(11, -2);
      ctx.lineTo(0, 4);
      ctx.lineTo(-11, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Aviator Mining Goggles (Twin Beveled Lenses!)
      ctx.fillStyle = '#67E8F9';
      ctx.beginPath();
      ctx.moveTo(-11, -14);
      ctx.lineTo(-2, -14);
      ctx.lineTo(-2, -7);
      ctx.lineTo(-10, -7);
      ctx.closePath();
      ctx.moveTo(2, -14);
      ctx.lineTo(11, -14);
      ctx.lineTo(10, -7);
      ctx.lineTo(2, -7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Beveled Hard-Hat Mining Helmet + Brim
      const hatGrad = ctx.createLinearGradient(-16, -30, 16, -13);
      hatGrad.addColorStop(0, '#FEF08A');
      hatGrad.addColorStop(0.55, p.color);
      hatGrad.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = hatGrad;
      ctx.beginPath();
      ctx.moveTo(-17, -14);
      ctx.lineTo(-14, -27);
      ctx.lineTo(0, -32);
      ctx.lineTo(14, -27);
      ctx.lineTo(17, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing Headlamp Dome on Helmet Front
      ctx.fillStyle = '#FEF9C3';
      ctx.beginPath();
      ctx.moveTo(-6, -24);
      ctx.lineTo(6, -24);
      ctx.lineTo(8, -17);
      ctx.lineTo(-8, -17);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Crisp Player Tag above Helmet
      ctx.font = '900 11px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      const tag = p.isAi ? 'AI' : `P${p.id}`;
      ctx.strokeText(tag, 0, -36);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, 0, -36);
      ctx.restore();
    };

    const renderScene = () => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const t = performance.now() / 1000;
      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);

      const visLeft = -offsetX / scaleView;
      const visTop = -offsetY / scaleView;
      const visRight = (cssW - offsetX) / scaleView;
      const visBottom = (cssH - offsetY) / scaleView;

      // Smooth 3-Stage Cavern Lighting: Amethyst -> Sapphire Grotto -> Golden Motherlode 2X
      const s1 = Math.min(1, themeBlend * 2);
      const s2 = Math.max(0, Math.min(1, (themeBlend - 0.5) * 2));
      const cCenter =
        themeBlend < 0.5
          ? lerpHex('#311D59', '#0F4C81', s1)
          : lerpHex('#0F4C81', '#92400E', s2);
      const cMid =
        themeBlend < 0.5
          ? lerpHex('#1E133A', '#1E1B4B', s1)
          : lerpHex('#1E1B4B', '#4C1D95', s2);
      const cEdge =
        themeBlend < 0.5
          ? lerpHex('#0C0818', '#090B1A', s1)
          : lerpHex('#090B1A', '#120824', s2);

      ctx.save();
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      const bg = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.25,
        40,
        cssW * 0.5,
        cssH * 0.55,
        Math.max(cssW, cssH) * 0.72
      );
      bg.addColorStop(0, cCenter);
      bg.addColorStop(0.55, cMid);
      bg.addColorStop(1, cEdge);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.restore();

      const shakeX = screenShake > 0 ? (Math.random() - 0.5) * 12 * screenShake : 0;
      const shakeY = screenShake > 0 ? (Math.random() - 0.5) * 12 * screenShake : 0;

      ctx.save();
      ctx.translate(offsetX + shakeX, offsetY + shakeY);
      ctx.scale(scaleView, scaleView);

      // Cavern Strata Ripples
      for (let s = 0; s < 5; s++) {
        const sy = 155 + s * 95;
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.12)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        for (let x = visLeft - 20; x <= visRight + 20; x += 60) {
          const y = sy + Math.sin(x * 0.01 + s) * 16;
          if (x === visLeft - 20) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Sculpted Overhead Mining Gantry Track
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(visLeft - 20, 76);
      ctx.lineTo(visRight + 20, 76);
      ctx.stroke();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(visLeft - 20, 76);
      ctx.lineTo(visRight + 20, 76);
      ctx.stroke();

      // Ceiling Crystal Stalactites & Floor Crystal Spires
      for (let sx = Math.floor(visLeft / 68) * 68; sx <= visRight + 68; sx += 68) {
        const sh = 26 + (Math.abs(Math.round(sx / 68)) % 3) * 16;
        ctx.fillStyle = Math.abs(Math.round(sx / 68)) % 2 === 0 ? 'rgba(139, 92, 246, 0.34)' : 'rgba(56, 189, 248, 0.28)';
        ctx.beginPath();
        ctx.moveTo(sx - 20, visTop);
        ctx.lineTo(sx, visTop + sh + 22);
        ctx.lineTo(sx + 20, visTop);
        ctx.closePath();
        ctx.fill();
      }

      for (let bx = Math.floor(visLeft / 84) * 84; bx <= visRight + 84; bx += 84) {
        const bh = 24 + (Math.abs(Math.round(bx / 84)) % 3) * 16;
        ctx.fillStyle = 'rgba(168, 85, 247, 0.24)';
        ctx.beginPath();
        ctx.moveTo(bx - 22, visBottom);
        ctx.lineTo(bx, visBottom - bh);
        ctx.lineTo(bx + 22, visBottom);
        ctx.closePath();
        ctx.fill();
      }

      for (const v of veins) drawVein(v, t);

      for (const sh of shards) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sh.life / sh.maxLife);
        ctx.translate(sh.x, sh.y);
        ctx.rotate(sh.rot);
        ctx.fillStyle = sh.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(0, -sh.size);
        ctx.lineTo(sh.size * 0.85, sh.size * 0.5);
        ctx.lineTo(-sh.size * 0.75, sh.size * 0.75);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      for (const rg of rings) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, rg.life / 0.42);
        ctx.strokeStyle = rg.color;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.moveTo(0, -pt.r);
        ctx.lineTo(pt.r * 0.6, 0);
        ctx.lineTo(0, pt.r);
        ctx.lineTo(-pt.r * 0.6, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      for (const p of players) drawMiner(p, t);

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.6);
        ctx.font = `900 ${Math.round(20 * c.scale)}px Outfit, sans-serif`;
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 5.5;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const dt = isPausedRef.current ? 0 : rawDt;

      if (dt > 0 && !finished) {
        elapsed += dt;
        screenShake = Math.max(0, screenShake - dt * 1.9);

        if (phase === 'COUNTDOWN') {
          const nextCount = Math.ceil(3 - elapsed);
          if (nextCount > 0 && nextCount !== countdownStep) {
            countdownStep = nextCount;
            setCountdownText(String(nextCount));
            soundEngine.playCountdownTick(false);
          } else if (elapsed >= 3) {
            phase = 'PLAYING';
            elapsed = 0;
            setCountdownText('MINE!');
            soundEngine.playStartGame();
            countdownClearTimer = window.setTimeout(() => setCountdownText(''), 580);
          }
        } else if (phase === 'PLAYING') {
          const remaining = Math.max(0, MATCH_DURATION - elapsed);
          themeBlend = Math.min(1, elapsed / MATCH_DURATION);
          const inFever = remaining <= FEVER_THRESHOLD;
          const feverMult = inFever ? 2 : 1;

          if (remaining <= 28 && stageLevel === 1) {
            stageLevel = 2;
            soundEngine.playPowerUp();
            callouts.push({
              x: ARENA_W * 0.5,
              y: ARENA_H * 0.35,
              text: 'SAPPHIRE CAVERN!',
              color: '#67E8F9',
              life: 1.25,
              scale: 1.45,
            });
          }

          if (inFever && !feverTriggered) {
            feverTriggered = true;
            stageLevel = 3;
            setIsFeverHud(true);
            soundEngine.playFrenzyAlert();
            screenShake = 0.55;
            callouts.push({
              x: ARENA_W * 0.5,
              y: ARENA_H * 0.35,
              text: 'MOTHERLODE RUSH 2X!',
              color: '#FEF08A',
              life: 1.35,
              scale: 1.55,
            });
          }

          spawnTimer -= dt;
          if (spawnTimer <= 0) {
            spawnTimer = inFever ? 0.55 : 0.85;
            spawnVein(inFever);
          }

          for (const v of veins) {
            if (v.grabbedBy === null) {
              v.x += v.vx * dt;
              if (v.x < 72 || v.x > ARENA_W - 72) v.vx *= -1;
            }
          }

          const held = keysHeldRef.current;

          for (const p of players) {
            p.stunTimer = Math.max(0, p.stunTimer - dt);

            if (p.hookState === 'IDLE') {
              let steer = 0;
              if (p.isAi) {
                let bestVein: CavernVein | null = null;
                let bestDiff = 99;
                for (const v of veins) {
                  if (v.grabbedBy !== null || v.kind === 'boulder') continue;
                  const targetAngle = Math.atan2(v.y - p.anchorY, v.x - p.anchorX);
                  if (targetAngle < 0.35 || targetAngle > Math.PI - 0.35) continue;
                  const diff = Math.abs(targetAngle - p.angle);
                  const weightedDiff = diff - (v.kind === 'diamond' ? 0.14 : 0);
                  if (weightedDiff < bestDiff) {
                    bestDiff = weightedDiff;
                    bestVein = v;
                  }
                }
                if (bestVein) {
                  const targetAngle = Math.atan2(bestVein.y - p.anchorY, bestVein.x - p.anchorX);
                  steer = Math.max(-1, Math.min(1, (p.angle - targetAngle) * 3.5));
                  if (Math.abs(targetAngle - p.angle) < 0.08 && p.stunTimer <= 0) {
                    launchQueueRef.current[p.id] = true;
                  }
                }
              } else {
                steer = padSteerXRef.current[p.id] ?? 0;
                if (p.id === 1) {
                  if (held.has('a')) steer -= 1;
                  if (held.has('d')) steer += 1;
                } else if (p.id === 2) {
                  if (held.has('arrowleft')) steer -= 1;
                  if (held.has('arrowright')) steer += 1;
                } else if (p.id === 3) {
                  if (held.has('j')) steer -= 1;
                  if (held.has('l')) steer += 1;
                } else if (p.id === 4) {
                  if (held.has('f')) steer -= 1;
                  if (held.has('h')) steer += 1;
                }
              }

              if (Math.abs(steer) > 0.08) {
                p.angle -= steer * 1.9 * dt;
              } else {
                p.angle += p.swingDir * 1.28 * dt;
                if (p.angle > Math.PI - 0.32) {
                  p.angle = Math.PI - 0.32;
                  p.swingDir = -1;
                } else if (p.angle < 0.32) {
                  p.angle = 0.32;
                  p.swingDir = 1;
                }
              }
              p.angle = Math.max(0.32, Math.min(Math.PI - 0.32, p.angle));

              if (launchQueueRef.current[p.id]) {
                launchQueueRef.current[p.id] = false;
                if (p.stunTimer <= 0) {
                  p.hookState = 'SHOOTING';
                  soundEngine.playDash();
                }
              }
            } else if (p.hookState === 'SHOOTING') {
              p.hookLen += (inFever ? 700 : 580) * dt;
              const tipX = p.anchorX + Math.cos(p.angle) * p.hookLen;
              const tipY = p.anchorY + Math.sin(p.angle) * p.hookLen;

              if (launchQueueRef.current[p.id]) {
                launchQueueRef.current[p.id] = false;
                p.hookState = 'RETRACTING';
              }

              for (const v of veins) {
                if (v.grabbedBy !== null) continue;
                if (Math.hypot(tipX - v.x, tipY - v.y) <= v.radius + 20) {
                  v.grabbedBy = p.id;
                  p.grabbedGemId = v.id;
                  p.hookState = 'RETRACTING';
                  soundEngine.playPuckHit();
                  spawnRingFx(v.x, v.y, p.color, 78);
                  break;
                }
              }

              if (tipX < 24 || tipX > ARENA_W - 24 || tipY > ARENA_H - 24) {
                p.hookState = 'RETRACTING';
                p.combo = 0;
              }
            } else if (p.hookState === 'RETRACTING') {
              const grabbed = p.grabbedGemId !== null ? veins.find((v) => v.id === p.grabbedGemId) : null;
              const reelSpeed = (inFever ? 670 : 550) / (grabbed ? grabbed.weight : 0.72);
              p.hookLen -= reelSpeed * dt;

              if (grabbed) {
                grabbed.x = p.anchorX + Math.cos(p.angle) * p.hookLen;
                grabbed.y = p.anchorY + Math.sin(p.angle) * p.hookLen;
                if (Math.random() < 0.4) {
                  spawnBurst(grabbed.x, grabbed.y, grabbed.kind === 'boulder' ? '#94A3B8' : '#FEF08A', 2);
                }
              }

              if (p.hookLen <= 76) {
                p.hookLen = 76;
                p.hookState = 'IDLE';

                if (grabbed) {
                  const idx = veins.findIndex((v) => v.id === grabbed.id);
                  if (idx !== -1) veins.splice(idx, 1);
                  p.grabbedGemId = null;

                  if (grabbed.kind === 'boulder') {
                    p.stunTimer = 0.75;
                    p.combo = 0;
                    p.score = Math.max(0, p.score - 6);
                    screenShake = Math.max(screenShake, 0.38);
                    soundEngine.playBombHit();
                    spawnRockShatter(p.anchorX, p.anchorY + 36, '#64748B');
                    spawnBurst(p.anchorX, p.anchorY + 32, '#94A3B8', 18);
                    callouts.push({
                      x: p.anchorX,
                      y: p.anchorY + 56,
                      text: 'ROCK SHATTER!',
                      color: '#FDA4AF',
                      life: 0.78,
                      scale: 1.08,
                    });
                  } else {
                    p.gemsReeled += 1;
                    p.combo += 1;
                    const mult = Math.min(4, p.combo);
                    if (mult > p.maxCombo) p.maxCombo = mult;
                    const pts = grabbed.value * mult * feverMult;
                    p.score += pts;
                    soundEngine.playVaultCoin();
                    if (mult >= 2) soundEngine.playStreakChime(mult);
                    spawnBurst(p.anchorX, p.anchorY + 32, '#67E8F9', 22);
                    spawnRingFx(p.anchorX, p.anchorY + 32, p.color, 96);
                    callouts.push({
                      x: p.anchorX,
                      y: p.anchorY + 58,
                      text: mult >= 2 ? `+${pts} x${mult}!` : `+${pts}`,
                      color: grabbed.kind === 'diamond' ? '#67E8F9' : '#FEF08A',
                      life: 0.85,
                      scale: grabbed.kind === 'diamond' ? 1.26 : 1.1,
                    });
                  }
                  syncHud();
                }
              }
            }
          }

          for (let i = shards.length - 1; i >= 0; i--) {
            const sh = shards[i];
            sh.x += sh.vx * dt;
            sh.y += sh.vy * dt;
            sh.vy += 320 * dt;
            sh.rot += sh.vRot * dt;
            sh.life -= dt;
            if (sh.life <= 0) shards.splice(i, 1);
          }
          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.life -= dt;
            if (pt.life <= 0) particles.splice(i, 1);
          }
          for (let i = rings.length - 1; i >= 0; i--) {
            const rg = rings[i];
            rg.r += (rg.maxR - rg.r) * Math.min(1, dt * 10);
            rg.life -= dt;
            if (rg.life <= 0) rings.splice(i, 1);
          }
          for (let i = callouts.length - 1; i >= 0; i--) {
            const c = callouts[i];
            c.y -= 30 * dt;
            c.life -= dt;
            if (c.life <= 0) callouts.splice(i, 1);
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
  }, [matchSeed, onMatchComplete, playerCount, selectedMode, togglePause]);

  const startRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    soundEngine.unlockNow();
    e.currentTarget.setPointerCapture(e.pointerId);
    padOriginRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padSteerXRef.current[slotId] = 0;
    launchQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerXRef.current[slotId] = Math.max(-1, Math.min(1, (e.clientX - origin.x) / 28));
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerXRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const mult = Math.min(4, Math.max(1, hud.combo));

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} aim claw and launch grapple`}
        style={{
          ...(pressed
            ? {
                borderColor: '#67E8F9',
                boxShadow: `0 0 36px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Gem className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
          {mult >= 2 && (
            <span className="rounded-full bg-cyan-300 px-1.5 text-[10px] font-black text-slate-950">
              x{mult}
            </span>
          )}
        </div>
        <span className="mt-0.5 inline-flex items-center gap-0.5 text-[11px] sm:text-xs font-bold opacity-95">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {`${hud.score} pts`}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Gem Miner Rush"
        subtitle="Drag Left/Right or let claw sweep · Tap / Space to Launch Grapple & reel diamonds!"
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
                isFeverHud
                  ? 'border-cyan-300 bg-purple-950 text-cyan-200 animate-pulse'
                  : 'border-violet-400/50 bg-[#141824] text-violet-200'
              }`}
            >
              <Timer className="h-3 w-3 text-violet-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-amber-200 animate-pulse">
                <Zap className="h-3 w-3 text-amber-300" />
                MOTHERLODE 2X
              </span>
            )}
            {hudPlayers.map((p) => {
              const mult = Math.min(4, Math.max(1, p.combo));
              return (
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
                  {mult >= 2 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] text-cyan-300">
                      <Sparkles className="h-3 w-3" />x{mult}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        }
      />

      <div className="relative flex flex-1 h-full w-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-cyan-300 drop-shadow-[0_6px_28px_rgba(34,211,238,0.85)]">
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
          gameTitle="Gem Miner Rush"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Gem Miner Rush"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
