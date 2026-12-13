import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Ghost, Hand, Sparkles, Timer, Zap } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface HunterPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  beamTimer: number;
  beamCooldown: number;
  stunTimer: number;
  score: number;
  ghostsCaught: number;
  combo: number;
  maxCombo: number;
  trail: Array<{ x: number; y: number }>;
}

interface CourtyardGhost {
  id: number;
  kind: 'wisp' | 'king' | 'lantern' | 'cursed';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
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

export const GhostBustersDashGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<HunterPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padVecRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const pulseQueueRef = useRef<Record<number, boolean>>({});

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
    const players: HunterPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const angle = (idx / total) * Math.PI * 2 + Math.PI * 0.25;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: ARENA_W * 0.5 + Math.cos(angle) * 190,
        y: ARENA_H * 0.5 + Math.sin(angle) * 130,
        vx: 0,
        vy: 0,
        facing: angle + Math.PI,
        beamTimer: 0,
        beamCooldown: 0,
        stunTimer: 0,
        score: 0,
        ghostsCaught: 0,
        combo: 0,
        maxCombo: 1,
        trail: [],
      };
    });

    const ghosts: CourtyardGhost[] = [];
    let nextGhostId = 1;
    let spawnTimer = 0.2;
    let stageLevel = 1;
    let themeBlend = 0;
    let feverTriggered = false;
    let screenShake = 0;

    const lanterns = [
      { x: 96, y: 96 },
      { x: ARENA_W - 96, y: 96 },
      { x: 96, y: ARENA_H - 96 },
      { x: ARENA_W - 96, y: ARENA_H - 96 },
    ];

    const flagstones = Array.from({ length: 18 }, (_, i) => ({
      x: 110 + (i % 6) * 136 + (i % 2) * 32,
      y: 95 + Math.floor(i / 6) * 168 + (i % 3) * 18,
      rx: 38 + (i % 3) * 11,
      ry: 24 + (i % 2) * 8,
      rot: ((i * 37) % 10) * 0.08 - 0.4,
    }));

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

    const zaps: Array<{
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      color: string;
      life: number;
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

    const spawnRing = (x: number, y: number, color: string, maxR = 118) => {
      if (rings.length > 28) rings.shift();
      rings.push({ x, y, r: 18, maxR, life: 0.42, color });
    };

    const spawnGhost = (inFever: boolean) => {
      if (ghosts.length >= (inFever ? 16 : 12)) return;
      const roll = Math.random();
      const kind: CourtyardGhost['kind'] =
        roll > (inFever ? 0.7 : 0.82)
          ? 'king'
          : roll < 0.16
            ? 'cursed'
            : roll < 0.38
              ? 'lantern'
              : 'wisp';
      const angle = Math.random() * Math.PI * 2;
      const speed = kind === 'king' ? 132 : kind === 'cursed' ? 92 : 80;
      ghosts.push({
        id: nextGhostId++,
        kind,
        x: 92 + Math.random() * (ARENA_W - 184),
        y: 88 + Math.random() * (ARENA_H - 176),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: kind === 'king' ? 40 : kind === 'lantern' ? 30 : 35,
        phase: Math.random() * Math.PI * 2,
      });
    };

    for (let i = 0; i < 8; i++) spawnGhost(false);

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
      if (k === ' ') pulseQueueRef.current[1] = true;
      if (k === 'enter') pulseQueueRef.current[2] = true;
      if (k === 'u') pulseQueueRef.current[3] = true;
      if (k === 'r') pulseQueueRef.current[4] = true;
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
      let headline = 'Courtyard Cleared!';
      let subline = 'Spirits captured under the harvest moon!';

      if (is2v2) {
        const teamA = players[0].score + players[2].score;
        const teamB = players[1].score + players[3].score;
        if (teamA > teamB) {
          winningHumanIds = [1, 3];
          headline = 'Team Red & Green Busted the Manor!';
          subline = `Team A captured ${teamA} vs ${teamB} pts.`;
        } else if (teamB > teamA) {
          winningHumanIds = [2, 4];
          headline = 'Team Blue & Yellow Busted the Manor!';
          subline = `Team B captured ${teamB} vs ${teamA} pts.`;
        } else {
          winningHumanIds = [1, 2, 3, 4];
          headline = 'Spectral Standoff!';
          subline = `Both ghost squads tied at ${teamA} pts!`;
        }
      } else {
        const bestScore = Math.max(...players.map((p) => p.score));
        const winners = players.filter((p) => p.score === bestScore);
        winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
        if (winners.length > 1) {
          headline = 'Phantom Tie!';
          subline = `Hunters tied at ${bestScore} pts!`;
        } else if (winners[0].isAi) {
          headline = `${winners[0].name} Won the Hunt!`;
          subline = `Swept the courtyard with ${bestScore} pts.`;
        } else {
          headline = `${winners[0].name} Is Master Buster!`;
          subline = `Captured ${winners[0].ghostsCaught} spirits for ${bestScore} pts!`;
        }
      }

      soundEngine.playVictory();
      const matchRes: MatchResult = {
        headline,
        subline,
        highlights: [
          `Peak capture combo: x${Math.max(...players.map((p) => p.maxCombo))}`,
          `Total ghosts busted: ${players.reduce((s, p) => s + p.ghostsCaught, 0)}`,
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

    const drawGhost = (g: CourtyardGhost, t: number) => {
      ctx.save();
      const hover = Math.sin(t * 4.5 + g.phase) * 7;
      ctx.translate(g.x, g.y + hover);

      // Sculpted Horned Spectral Flame-Lantern Wisp (Zero plain circles!)
      if (g.kind === 'lantern') {
        const lanternGrad = ctx.createRadialGradient(0, -4, 4, 0, 2, g.radius + 6);
        lanternGrad.addColorStop(0, '#FFFFFF');
        lanternGrad.addColorStop(0.55, '#5EEAD4');
        lanternGrad.addColorStop(1, '#0F766E');
        ctx.fillStyle = lanternGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4.6;
        ctx.beginPath();
        ctx.moveTo(0, -g.radius - 10);
        ctx.quadraticCurveTo(22, -16, g.radius * 0.85, 6);
        ctx.lineTo(12, g.radius * 0.88);
        ctx.lineTo(0, g.radius * 0.55);
        ctx.lineTo(-12, g.radius * 0.88);
        ctx.lineTo(-g.radius * 0.85, 6);
        ctx.quadraticCurveTo(-22, -16, 0, -g.radius - 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Mischievous glowing eyes
        ctx.fillStyle = '#090514';
        ctx.beginPath();
        ctx.moveTo(-11, -3);
        ctx.lineTo(-4, 1);
        ctx.lineTo(-9, 6);
        ctx.closePath();
        ctx.moveTo(11, -3);
        ctx.lineTo(4, 1);
        ctx.lineTo(9, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        return;
      }

      const auraColor =
        g.kind === 'king'
          ? 'rgba(250, 204, 21, 0.34)'
          : g.kind === 'cursed'
            ? 'rgba(244, 63, 94, 0.4)'
            : 'rgba(103, 232, 249, 0.3)';
      ctx.fillStyle = auraColor;
      ctx.beginPath();
      ctx.ellipse(0, 0, g.radius + 16, g.radius + 13, 0, 0, Math.PI * 2);
      ctx.fill();

      const bodyGrad = ctx.createRadialGradient(-9, -11, 4, 0, 0, g.radius + 9);
      if (g.kind === 'king') {
        bodyGrad.addColorStop(0, '#FEF9C3');
        bodyGrad.addColorStop(0.6, '#FACC15');
        bodyGrad.addColorStop(1, '#B45309');
      } else if (g.kind === 'cursed') {
        bodyGrad.addColorStop(0, '#FDA4AF');
        bodyGrad.addColorStop(0.55, '#E11D48');
        bodyGrad.addColorStop(1, '#4C0519');
      } else {
        bodyGrad.addColorStop(0, '#FFFFFF');
        bodyGrad.addColorStop(0.65, '#A5F3FC');
        bodyGrad.addColorStop(1, '#0284C7');
      }

      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.8;
      const wave = Math.sin(t * 9 + g.phase) * 7;

      // Sculpted Ghostly Claws / Arms
      ctx.beginPath();
      ctx.moveTo(-g.radius * 0.72, -2);
      ctx.quadraticCurveTo(-g.radius * 1.35, -10 + wave * 0.5, -g.radius * 1.15, 10);
      ctx.quadraticCurveTo(-g.radius * 0.85, 12, -g.radius * 0.72, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(g.radius * 0.72, -2);
      ctx.quadraticCurveTo(g.radius * 1.35, -10 - wave * 0.5, g.radius * 1.15, 10);
      ctx.quadraticCurveTo(g.radius * 0.85, 12, g.radius * 0.72, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Main Sculpted Spirit Mantle + Wavy Ectoplasm Tail
      ctx.beginPath();
      ctx.moveTo(0, -g.radius * 0.96);
      ctx.quadraticCurveTo(g.radius * 0.95, -g.radius * 0.82, g.radius * 0.9, 17);
      ctx.quadraticCurveTo(g.radius * 0.48, 33 + wave, 0, 19);
      ctx.quadraticCurveTo(-g.radius * 0.48, 33 - wave, -g.radius * 0.9, 17);
      ctx.quadraticCurveTo(-g.radius * 0.95, -g.radius * 0.82, 0, -g.radius * 0.96);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Expressive Ghost Eyes & Mischievous Grin
      ctx.fillStyle = g.kind === 'cursed' ? '#FEF08A' : '#090514';
      ctx.beginPath();
      ctx.ellipse(-9, -6, 5.2, 7.2, -0.15, 0, Math.PI * 2);
      ctx.ellipse(9, -6, 5.2, 7.2, 0.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(-10, -8, 2.2, 2.5, 0, 0, Math.PI * 2);
      ctx.ellipse(8, -8, 2.2, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-8, 6);
      ctx.quadraticCurveTo(0, 13, 8, 6);
      ctx.stroke();

      if (g.kind === 'king') {
        const crownGrad = ctx.createLinearGradient(0, -g.radius - 22, 0, -g.radius * 0.8);
        crownGrad.addColorStop(0, '#FEF9C3');
        crownGrad.addColorStop(1, '#F59E0B');
        ctx.fillStyle = crownGrad;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-20, -g.radius * 0.86);
        ctx.lineTo(-24, -g.radius - 16);
        ctx.lineTo(-8, -g.radius * 0.9 - 4);
        ctx.lineTo(0, -g.radius - 24);
        ctx.lineTo(8, -g.radius * 0.9 - 4);
        ctx.lineTo(24, -g.radius - 16);
        ctx.lineTo(20, -g.radius * 0.86);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawHunter = (p: HunterPlayer, t: number) => {
      // Tapered spectral dash wake
      if (p.trail.length >= 2) {
        ctx.save();
        ctx.strokeStyle = p.beamTimer > 0 ? '#67E8F9' : p.color;
        ctx.lineCap = 'round';
        for (let i = 1; i < p.trail.length; i++) {
          const prev = p.trail[i - 1];
          const cur = p.trail[i];
          const frac = i / p.trail.length;
          ctx.globalAlpha = frac * 0.42;
          ctx.lineWidth = 4 + frac * 18;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(cur.x, cur.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(2.16, 2.16);
      if (p.stunTimer > 0 && Math.floor(t * 16) % 2 === 0) ctx.globalAlpha = 0.45;

      if (p.beamTimer > 0) {
        ctx.save();
        ctx.rotate(p.facing);
        const coneGrad = ctx.createRadialGradient(22, 0, 8, 86, 0, 182);
        coneGrad.addColorStop(0, 'rgba(103, 232, 249, 0.96)');
        coneGrad.addColorStop(0.55, 'rgba(167, 139, 250, 0.58)');
        coneGrad.addColorStop(1, 'rgba(103, 232, 249, 0)');
        ctx.fillStyle = coneGrad;
        ctx.beginPath();
        ctx.moveTo(20, 0);
        ctx.arc(20, 0, 175, -0.65, 0.65);
        ctx.closePath();
        ctx.fill();

        // Pulsing Proton Capture Shockwave Arcs inside Beam
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.72)';
        ctx.lineWidth = 3.5;
        for (const rArc of [68, 118]) {
          ctx.beginPath();
          ctx.arc(20, 0, rArc + Math.sin(t * 36) * 8, -0.45, 0.45);
          ctx.stroke();
        }

        ctx.strokeStyle = '#67E8F9';
        ctx.lineWidth = 4.6;
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.quadraticCurveTo(78, Math.sin(t * 44) * 22, 168, 0);
        ctx.stroke();

        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.quadraticCurveTo(78, -Math.sin(t * 44) * 20, 164, 0);
        ctx.stroke();
        ctx.restore();
      }

      ctx.rotate(p.facing);
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 3.4;

      // Stride Boots (animated by speed)
      const stride = Math.sin(t * 16 + p.id) * Math.min(1, Math.hypot(p.vx, p.vy) / 220) * 6;
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.ellipse(stride, -14, 7, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(-stride, 14, 7, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Twin-Coil Proton Containment Backpack (Angular, Beveled!)
      const packGrad = ctx.createLinearGradient(-26, -15, -10, 15);
      packGrad.addColorStop(0, '#64748B');
      packGrad.addColorStop(0.5, '#334155');
      packGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = packGrad;
      ctx.beginPath();
      ctx.moveTo(-24, -14);
      ctx.lineTo(-10, -16);
      ctx.lineTo(-8, 16);
      ctx.lineTo(-24, 14);
      ctx.lineTo(-27, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Spinning Cyan Energy Core + Twin Crackling Coils inside Pack
      ctx.fillStyle = p.beamTimer > 0 ? '#FEF08A' : '#22D3EE';
      ctx.beginPath();
      ctx.moveTo(-16, -6);
      ctx.lineTo(-11, 0);
      ctx.lineTo(-16, 6);
      ctx.lineTo(-21, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = p.beamTimer > 0 ? '#FEF08A' : '#67E8F9';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-21, -10);
      ctx.lineTo(-13, -10);
      ctx.moveTo(-21, 10);
      ctx.lineTo(-13, 10);
      ctx.stroke();

      // Broad Shouldered Containment Suit / Trench Shoulders
      const suitGrad = ctx.createLinearGradient(-10, -18, 12, 18);
      suitGrad.addColorStop(0, '#FFFFFF');
      suitGrad.addColorStop(0.38, p.color);
      suitGrad.addColorStop(1, '#1E1B4B');
      ctx.fillStyle = suitGrad;
      ctx.beginPath();
      ctx.moveTo(-10, -16);
      ctx.lineTo(7, -18);
      ctx.lineTo(13, -7);
      ctx.lineTo(13, 7);
      ctx.lineTo(7, 18);
      ctx.lineTo(-10, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gloved Arms + Sculpted Proton Blaster Cannon
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(8, 3);
      ctx.lineTo(31, 4);
      ctx.lineTo(34, 9);
      ctx.lineTo(31, 14);
      ctx.lineTo(8, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Blaster Emitter Tip
      ctx.fillStyle = p.beamTimer > 0 ? '#FEF08A' : '#67E8F9';
      ctx.beginPath();
      ctx.moveTo(31, 4);
      ctx.lineTo(37, 9);
      ctx.lineTo(31, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Angular Ghost-Buster Helmet / Cap (Non-Circular!)
      const capGrad = ctx.createLinearGradient(-10, -12, 15, 12);
      capGrad.addColorStop(0, '#FFFFFF');
      capGrad.addColorStop(0.45, p.color);
      capGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = capGrad;
      ctx.beginPath();
      ctx.moveTo(-11, -9);
      ctx.lineTo(0, -13);
      ctx.lineTo(14, -9);
      ctx.lineTo(17, 0);
      ctx.lineTo(14, 9);
      ctx.lineTo(0, 13);
      ctx.lineTo(-11, 9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing Spirit-Tracker Goggles
      ctx.fillStyle = '#67E8F9';
      ctx.beginPath();
      ctx.moveTo(6, -10);
      ctx.lineTo(15, -7);
      ctx.lineTo(15, -2);
      ctx.lineTo(6, -3);
      ctx.closePath();
      ctx.moveTo(6, 10);
      ctx.lineTo(15, 7);
      ctx.lineTo(15, 2);
      ctx.lineTo(6, 3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      ctx.save();
      ctx.font = '900 17px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 5;
      const tag = p.isAi ? 'AI' : `P${p.id}`;
      ctx.strokeText(tag, p.x, p.y - 56);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(tag, p.x, p.y - 56);
      ctx.restore();
    };

    const renderScene = () => {
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const t = performance.now() / 1000;
      const { scaleView, offsetX, offsetY } = computeSafeStage(cssW, cssH, playerCount);

      // Gradual 3-Stage Haunted Courtyard Theme Shift
      const s1 = Math.min(1, themeBlend * 2);
      const s2 = Math.max(0, Math.min(1, (themeBlend - 0.5) * 2));
      const cCenter =
        themeBlend < 0.5
          ? lerpHex('#282052', '#134E4A', s1)
          : lerpHex('#134E4A', '#581C87', s2);
      const cMid =
        themeBlend < 0.5
          ? lerpHex('#181438', '#1E1B4B', s1)
          : lerpHex('#1E1B4B', '#2E1065', s2);
      const cEdge =
        themeBlend < 0.5
          ? lerpHex('#0D0B1F', '#090B1A', s1)
          : lerpHex('#090B1A', '#110726', s2);

      ctx.save();
      tracePolygonPath(ctx, 0, 0, cssW, cssH);
      const bg = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.45,
        35,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.72
      );
      bg.addColorStop(0, cCenter);
      bg.addColorStop(0.55, cMid);
      bg.addColorStop(1, cEdge);
      ctx.fillStyle = bg;
      ctx.fill();

      for (let s = 0; s < 4; s++) {
        ctx.fillStyle = isFeverHud
          ? 'rgba(250, 204, 21, 0.09)'
          : stageLevel === 2
            ? 'rgba(94, 234, 212, 0.08)'
            : 'rgba(103, 232, 249, 0.07)';
        ctx.beginPath();
        const x0 = cssW * (0.08 + s * 0.25);
        ctx.moveTo(x0, 0);
        ctx.lineTo(x0 + 130, 0);
        ctx.lineTo(x0 + 260, cssH);
        ctx.lineTo(x0 + 90, cssH);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      const shakeX = screenShake > 0 ? (Math.random() - 0.5) * 12 * screenShake : 0;
      const shakeY = screenShake > 0 ? (Math.random() - 0.5) * 12 * screenShake : 0;

      ctx.save();
      ctx.translate(offsetX + shakeX, offsetY + shakeY);
      ctx.scale(scaleView, scaleView);

      // Organic Flagstone Paving (no rectangular grid!)
      for (const fl of flagstones) {
        ctx.save();
        ctx.translate(fl.x, fl.y);
        ctx.rotate(fl.rot);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.08)';
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-fl.rx, -fl.ry * 0.4);
        ctx.lineTo(-fl.rx * 0.3, -fl.ry);
        ctx.lineTo(fl.rx * 0.85, -fl.ry * 0.65);
        ctx.lineTo(fl.rx, fl.ry * 0.5);
        ctx.lineTo(-fl.rx * 0.2, fl.ry);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Spectral Courtyard Rune Circles
      ctx.save();
      ctx.translate(ARENA_W * 0.5, ARENA_H * 0.5);
      ctx.strokeStyle = isFeverHud ? 'rgba(250, 204, 21, 0.28)' : 'rgba(165, 243, 252, 0.22)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 176, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 114, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Corner Spirit-Ward Braziers
      for (const ln of lanterns) {
        const glow = ctx.createRadialGradient(ln.x, ln.y, 4, ln.x, ln.y, 84);
        glow.addColorStop(0, 'rgba(103, 232, 249, 0.38)');
        glow.addColorStop(1, 'rgba(103, 232, 249, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ln.x, ln.y, 84, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(ln.x, ln.y);
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          if (i === 0) ctx.moveTo(Math.cos(a) * 24, Math.sin(a) * 24);
          else ctx.lineTo(Math.cos(a) * 24, Math.sin(a) * 24);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#67E8F9';
        ctx.beginPath();
        const flameR = 12 + Math.sin(t * 7 + ln.x) * 2;
        ctx.moveTo(0, -flameR - 4);
        ctx.lineTo(flameR * 0.8, 4);
        ctx.lineTo(0, flameR * 0.7);
        ctx.lineTo(-flameR * 0.8, 4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      for (const g of ghosts) drawGhost(g, t);

      // Crackling energy capture tethers
      for (const z of zaps) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, z.life / 0.25);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(z.x1, z.y1);
        ctx.quadraticCurveTo((z.x1 + z.x2) * 0.5 + 16, (z.y1 + z.y2) * 0.5 - 16, z.x2, z.y2);
        ctx.stroke();

        ctx.strokeStyle = z.color;
        ctx.lineWidth = 3.5;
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

      for (const p of players) drawHunter(p, t);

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
            setCountdownText('HUNT!');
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
              text: 'HAUNTED MIST!',
              color: '#5EEAD4',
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
              text: 'ECTOPLASM FRENZY 2X!',
              color: '#FDE047',
              life: 1.35,
              scale: 1.6,
            });
          }

          spawnTimer -= dt;
          if (spawnTimer <= 0) {
            spawnTimer = inFever ? 0.38 : 0.65;
            spawnGhost(inFever);
          }

          const held = keysHeldRef.current;

          for (const p of players) {
            p.beamTimer = Math.max(0, p.beamTimer - dt);
            p.beamCooldown = Math.max(0, p.beamCooldown - dt);
            p.stunTimer = Math.max(0, p.stunTimer - dt);

            let dirX = 0;
            let dirY = 0;

            if (p.isAi) {
              let bestTarget: CourtyardGhost | null = null;
              let bestVal = -9999;
              for (const g of ghosts) {
                if (g.kind === 'cursed') continue;
                const d = Math.hypot(g.x - p.x, g.y - p.y);
                const val = (g.kind === 'king' ? 250 : 120) - d * 0.52;
                if (val > bestVal) {
                  bestVal = val;
                  bestTarget = g;
                }
              }
              if (bestTarget) {
                const dx = bestTarget.x - p.x;
                const dy = bestTarget.y - p.y;
                const d = Math.max(1, Math.hypot(dx, dy));
                dirX = dx / d;
                dirY = dy / d;
                if (d < 165 && p.beamCooldown <= 0) pulseQueueRef.current[p.id] = true;
              }
              for (const g of ghosts) {
                if (g.kind === 'cursed') {
                  const d = Math.hypot(p.x - g.x, p.y - g.y);
                  if (d < 96) {
                    dirX += ((p.x - g.x) / Math.max(1, d)) * 1.9;
                    dirY += ((p.y - g.y) / Math.max(1, d)) * 1.9;
                  }
                }
              }
            } else {
              const pad = padVecRef.current[p.id] ?? { x: 0, y: 0 };
              dirX = pad.x;
              dirY = pad.y;
              if (p.id === 1) {
                if (held.has('a')) dirX -= 1;
                if (held.has('d')) dirX += 1;
                if (held.has('w')) dirY -= 1;
                if (held.has('s')) dirY += 1;
              } else if (p.id === 2) {
                if (held.has('arrowleft')) dirX -= 1;
                if (held.has('arrowright')) dirX += 1;
                if (held.has('arrowup')) dirY -= 1;
                if (held.has('arrowdown')) dirY += 1;
              } else if (p.id === 3) {
                if (held.has('j')) dirX -= 1;
                if (held.has('l')) dirX += 1;
                if (held.has('i')) dirY -= 1;
                if (held.has('k')) dirY += 1;
              } else if (p.id === 4) {
                if (held.has('f')) dirX -= 1;
                if (held.has('h')) dirX += 1;
                if (held.has('t')) dirY -= 1;
                if (held.has('g')) dirY += 1;
              }
            }

            const mag = Math.hypot(dirX, dirY);
            if (mag > 1) {
              dirX /= mag;
              dirY /= mag;
            }

            if (pulseQueueRef.current[p.id]) {
              pulseQueueRef.current[p.id] = false;
              if (p.beamCooldown <= 0 && p.stunTimer <= 0) {
                p.beamTimer = 0.28;
                p.beamCooldown = 0.48;
                const boostX = mag > 0.1 ? dirX : Math.cos(p.facing);
                const boostY = mag > 0.1 ? dirY : Math.sin(p.facing);
                p.vx += boostX * 345;
                p.vy += boostY * 345;
                soundEngine.playLaserZap();
                spawnRing(p.x, p.y, '#67E8F9', 96);
              }
            }

            const speedCap = (p.stunTimer > 0 ? 155 : 365) * (p.beamTimer > 0 ? 1.32 : 1);
            p.vx += (dirX * speedCap - p.vx) * Math.min(1, dt * 9.5);
            p.vy += (dirY * speedCap - p.vy) * Math.min(1, dt * 9.5);
            if (Math.hypot(p.vx, p.vy) > 16) p.facing = Math.atan2(p.vy, p.vx);

            p.x = Math.max(58, Math.min(ARENA_W - 58, p.x + p.vx * dt));
            p.y = Math.max(62, Math.min(ARENA_H - 62, p.y + p.vy * dt));

            p.trail.push({ x: p.x, y: p.y });
            if (p.trail.length > 9) p.trail.shift();
          }

          for (let i = ghosts.length - 1; i >= 0; i--) {
            const g = ghosts[i];
            g.x += g.vx * dt;
            g.y += g.vy * dt;
            if (g.x < 65 || g.x > ARENA_W - 65) g.vx *= -1;
            if (g.y < 65 || g.y > ARENA_H - 65) g.vy *= -1;

            let captured = false;
            for (const p of players) {
              if (p.stunTimer > 0) continue;
              const dx = g.x - p.x;
              const dy = g.y - p.y;
              const dist = Math.hypot(dx, dy);
              const inBeam =
                p.beamTimer > 0 &&
                dist <= 225 &&
                Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - p.facing), Math.cos(Math.atan2(dy, dx) - p.facing))) <= 0.72;
              const touched = dist <= g.radius + 42;

              if (g.kind === 'cursed' && touched && p.beamTimer <= 0) {
                captured = true;
                p.stunTimer = 0.9;
                p.combo = 0;
                p.score = Math.max(0, p.score - 10);
                screenShake = Math.max(screenShake, 0.35);
                soundEngine.playBombHit();
                spawnBurst(g.x, g.y, '#F43F5E', 20);
                callouts.push({
                  x: p.x,
                  y: p.y - 40,
                  text: 'SPOOKED!',
                  color: '#FDA4AF',
                  life: 0.85,
                  scale: 1.15,
                });
                syncHud();
                break;
              }

              if ((inBeam || touched) && (g.kind !== 'cursed' || p.beamTimer > 0)) {
                captured = true;
                p.ghostsCaught += 1;
                p.combo += 1;
                const mult = Math.min(4, p.combo);
                if (mult > p.maxCombo) p.maxCombo = mult;
                const base = g.kind === 'king' ? 30 : g.kind === 'cursed' ? 18 : g.kind === 'lantern' ? 10 : 14;
                const pts = base * mult * feverMult;
                p.score += pts;
                soundEngine.playPrismBeam();
                if (mult >= 2) soundEngine.playStreakChime(mult);
                if (g.kind === 'king') screenShake = Math.max(screenShake, 0.25);
                zaps.push({ x1: p.x, y1: p.y, x2: g.x, y2: g.y, color: p.color, life: 0.25 });
                spawnBurst(g.x, g.y, g.kind === 'king' ? '#FACC15' : '#67E8F9', 22);
                spawnRing(g.x, g.y, p.color, 108);
                callouts.push({
                  x: g.x,
                  y: g.y - 28,
                  text: mult >= 2 ? `+${pts} x${mult}!` : `+${pts}`,
                  color: g.kind === 'king' ? '#FEF08A' : '#A5F3FC',
                  life: 0.8,
                  scale: g.kind === 'king' ? 1.26 : 1.08,
                });
                syncHud();
                break;
              }
            }
            if (captured) ghosts.splice(i, 1);
          }

          for (let i = zaps.length - 1; i >= 0; i--) {
            zaps[i].life -= dt;
            if (zaps[i].life <= 0) zaps.splice(i, 1);
          }
          for (let i = particles.length - 1; i >= 0; i--) {
            const pt = particles[i];
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.vx *= 0.94;
            pt.vy *= 0.94;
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
            c.y -= 36 * dt;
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
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padVecRef.current[slotId] = { x: 0, y: 0 };
    pulseQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) {
      padVecRef.current[slotId] = { x: 0, y: 0 };
      return;
    }
    const scale = Math.min(1, dist / 28);
    padVecRef.current[slotId] = { x: (dx / dist) * scale, y: (dy / dist) * scale };
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padVecRef.current[slotId] = { x: 0, y: 0 };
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
        aria-label={`${slot.label} ghost dash and proton capture`}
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
          <Ghost className="h-4 w-4" aria-hidden="true" />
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
        title="Ghost Busters Dash"
        subtitle="Drag pad / keys to move · Tap / Space to fire Proton Dash & capture spirits!"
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
                  ? 'border-cyan-300 bg-violet-950 text-cyan-200 animate-pulse'
                  : 'border-cyan-400/50 bg-[#141824] text-cyan-200'
              }`}
            >
              <Timer className="h-3 w-3 text-cyan-300" />
              {timeLeft}s
            </span>
            {isFeverHud && (
              <span className="inline-flex items-center gap-1 rounded-full border border-cyan-300 bg-cyan-500/20 px-2 py-0.5 font-display text-[11px] font-extrabold text-cyan-200 animate-pulse">
                <Zap className="h-3 w-3 text-cyan-300" />
                FRENZY 2X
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
          gameTitle="Ghost Busters Dash"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Ghost Busters Dash"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
