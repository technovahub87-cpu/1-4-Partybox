import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Sparkles, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { beginFullStage, endFullStage, StageFrame } from '../../utils/canvasStage';
import { soundEngine } from '../../utils/sound';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface HexTile {
  id: number;
  cx: number;
  cy: number;
  r: number;
  state: 'intact' | 'cracked' | 'critical' | 'falling' | 'gone';
  crackTimer: number;
  fallOffset: number;
  respawnTimer: number;
  shimmerPhase: number;
}

interface SkyGem {
  id: number;
  tileId: number;
  x: number;
  y: number;
  golden: boolean;
  active: boolean;
}

interface HopperPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  leapTimer: number;
  leapCooldown: number;
  fallTimer: number;
  invulnTimer: number;
  score: number;
  gems: number;
  falls: number;
  tilesBroken: number;
  stride: number;
  survivorAccum: number;
  scarfTrail: Array<{ x: number; y: number }>;
}

interface ShardParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
  rot: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;
const HEX_R = 46;

function buildHexGrid(): HexTile[] {
  const tiles: HexTile[] = [];
  const dx = HEX_R * Math.sqrt(3) + 6;
  const dy = HEX_R * 1.5 + 5;
  const rows = [7, 8, 9, 8, 7];
  const startY = ARENA_H / 2 - ((rows.length - 1) * dy) / 2 + 8;

  let id = 1;
  rows.forEach((cols, rIdx) => {
    const cy = startY + rIdx * dy;
    const rowWidth = (cols - 1) * dx;
    const startX = ARENA_W / 2 - rowWidth / 2;
    for (let c = 0; c < cols; c++) {
      tiles.push({
        id: id++,
        cx: startX + c * dx,
        cy,
        r: HEX_R,
        state: 'intact',
        crackTimer: 0,
        fallOffset: 0,
        respawnTimer: 0,
        shimmerPhase: (id * 0.7) % (Math.PI * 2),
      });
    }
  });
  return tiles;
}

export const BrokenTilesGame: React.FC<ActiveGameProps> = ({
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
  const [hudPlayers, setHudPlayers] = useState<HopperPlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padLeapQueueRef = useRef<Record<number, boolean>>({});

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

    const tiles = buildHexGrid();
    const total = playerCount === 1 ? 2 : playerCount;
    const spawnTileIndices = [10, 28, 8, 30];

    const players: HopperPlayer[] = PLAYER_SLOTS.slice(0, total).map((slot, idx) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const t = tiles[spawnTileIndices[idx] % tiles.length];
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: t.cx,
        y: t.cy,
        vx: 0,
        vy: 0,
        facing: idx % 2 === 0 ? 0 : Math.PI,
        leapTimer: 0,
        leapCooldown: 0,
        fallTimer: 0,
        invulnTimer: 0,
        score: 0,
        gems: 0,
        falls: 0,
        tilesBroken: 0,
        stride: idx * 1.2,
        survivorAccum: 0,
        scarfTrail: [],
      };
    });

    const gems: SkyGem[] = [];
    let nextGemId = 1;
    let gemSpawnTimer = 0.8;
    const particles: ShardParticle[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    const stars = Array.from({ length: 36 }, (_, i) => ({
      x: ((i * 173) % (ARENA_W - 40)) + 20,
      y: ((i * 97) % (ARENA_H - 40)) + 20,
      r: 1 + (i % 3) * 0.8,
      phase: i * 0.6,
    }));

    let countdownTimer = 2.1;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p, scarfTrail: [] })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const isTeammate = (a: HopperPlayer, b: HopperPlayer) => {
      if (selectedMode !== '2v2') return false;
      const teamA = (id: number) => id === 1 || id === 3;
      return teamA(a.id) === teamA(b.id);
    };

    const spawnShards = (x: number, y: number, color: string, count = 12) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 55 + Math.random() * 210;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life: 0.4 + Math.random() * 0.35,
          size: 3 + Math.random() * 4.5,
          rot: Math.random() * Math.PI,
        });
      }
    };

    const findTileUnder = (px: number, py: number): HexTile | null => {
      let best: HexTile | null = null;
      let bestD = Infinity;
      for (const t of tiles) {
        if (t.state === 'falling' || t.state === 'gone') continue;
        const d = Math.hypot(px - t.cx, py - t.cy);
        if (d < t.r * 0.92 && d < bestD) {
          bestD = d;
          best = t;
        }
      }
      return best;
    };

    const triggerLeap = (p: HopperPlayer) => {
      if (p.fallTimer > 0 || p.leapTimer > 0 || p.leapCooldown > 0) return;
      p.leapTimer = 0.28;
      p.leapCooldown = 0.55;
      p.vx = Math.cos(p.facing) * 430;
      p.vy = Math.sin(p.facing) * 430;
      shockwaves.push({ x: p.x, y: p.y, r: 8, color: p.color, life: 0.32 });
      spawnShards(p.x, p.y + 8, '#38BDF8', 7);
      soundEngine.playJump();
    };

    const drawAbyssBackground = (stage: StageFrame, frenzy: boolean) => {
      const vl = stage.visibleLeft;
      const vt = stage.visibleTop;
      const vw = stage.visibleW;
      const vh = stage.visibleH;
      const vb = stage.visibleBottom;

      const bg = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        60,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(vw, vh) * 0.72,
      );
      bg.addColorStop(0, frenzy ? '#2E1038' : '#0B243D');
      bg.addColorStop(0.6, frenzy ? '#1A0B26' : '#071728');
      bg.addColorStop(1, '#020812');
      ctx.fillStyle = bg;
      ctx.fillRect(vl, vt, vw, vh);

      // Volumetric aurora shafts descending into the chasm
      for (const beam of [220, 520, 820]) {
        const g = ctx.createLinearGradient(beam, vt, beam + 90, vb);
        g.addColorStop(0, frenzy ? 'rgba(244, 63, 94, 0.14)' : 'rgba(34, 211, 238, 0.11)');
        g.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(beam - 45, vt);
        ctx.lineTo(beam + 45, vt);
        ctx.lineTo(beam + 185, vb);
        ctx.lineTo(beam + 15, vb);
        ctx.closePath();
        ctx.fill();
      }

      // Shimmering deep-chasm motes
      for (const s of stars) {
        const alpha = 0.2 + Math.sin(elapsed * 2 + s.phase) * 0.15;
        ctx.fillStyle = `rgba(186, 230, 253, ${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawHexTile = (t: HexTile, frenzy: boolean) => {
      if (t.state === 'gone') {
        // Subtle faint ghost outline showing where crystal will regenerate
        ctx.save();
        ctx.globalAlpha = t.respawnTimer < 1.2 ? 0.35 : 0.1;
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i - Math.PI / 6;
          const px = t.cx + Math.cos(a) * (t.r - 4);
          const py = t.cy + Math.sin(a) * (t.r - 4);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
        return;
      }

      const shakeX =
        t.state === 'critical'
          ? Math.sin(elapsed * 55 + t.id) * 3.2
          : t.state === 'cracked'
            ? Math.sin(elapsed * 32 + t.id) * 1.4
            : 0;
      const scale = t.state === 'falling' ? Math.max(0.2, 1 - t.fallOffset / 240) : 1;
      const cx = t.cx + shakeX;
      const cy = t.cy + t.fallOffset;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      if (t.state === 'falling') ctx.globalAlpha = Math.max(0, 1 - t.fallOffset / 190);

      const pts: Array<{ x: number; y: number }> = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        pts.push({ x: Math.cos(a) * t.r, y: Math.sin(a) * t.r });
      }

      // 3D Extruded Crystal Cliff Skirt (lower vertices 1..4)
      const depth = 13;
      const skirtColor =
        t.state === 'critical'
          ? '#9F1239'
          : t.state === 'cracked'
            ? '#B45309'
            : frenzy
              ? '#4C1D95'
              : '#0E7490';
      ctx.fillStyle = skirtColor;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.lineTo(pts[3].x, pts[3].y + depth);
      ctx.lineTo(pts[2].x, pts[2].y + depth);
      ctx.lineTo(pts[1].x, pts[1].y + depth);
      ctx.lineTo(pts[0].x, pts[0].y + depth);
      ctx.closePath();
      ctx.fill();

      // Top Crystal Facet Gradient
      const topGrad = ctx.createLinearGradient(-t.r, -t.r, t.r, t.r);
      if (t.state === 'critical') {
        topGrad.addColorStop(0, '#FB7185');
        topGrad.addColorStop(1, '#BE123C');
      } else if (t.state === 'cracked') {
        topGrad.addColorStop(0, '#FDE047');
        topGrad.addColorStop(1, '#D97706');
      } else {
        topGrad.addColorStop(0, frenzy ? '#A78BFA' : '#67E8F9');
        topGrad.addColorStop(0.5, frenzy ? '#6D28D9' : '#0EA5E9');
        topGrad.addColorStop(1, frenzy ? '#3B0764' : '#0369A1');
      }

      ctx.fillStyle = topGrad;
      ctx.strokeStyle = t.state === 'critical' ? '#FECDD3' : '#E0F2FE';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner crystal bevel highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        const px = Math.cos(a) * (t.r * 0.72);
        const py = Math.sin(a) * (t.r * 0.72);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      // Jagged Fissure Cracks when cracked / critical
      if (t.state === 'cracked' || t.state === 'critical') {
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = t.state === 'critical' ? 3 : 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-20, -14);
        ctx.lineTo(-4, 2);
        ctx.lineTo(-14, 18);
        ctx.moveTo(-4, 2);
        ctx.lineTo(18, -8);
        ctx.moveTo(6, -3);
        ctx.lineTo(16, 16);
        ctx.stroke();
      }

      ctx.restore();
    };

    const drawSkyGem = (g: SkyGem) => {
      if (!g.active) return;
      const bob = Math.sin(elapsed * 5 + g.id) * 4;
      ctx.save();
      ctx.translate(g.x, g.y - 12 + bob);
      ctx.scale(1.24, 1.24);

      // Soft hex shadow on tile
      ctx.fillStyle = 'rgba(4,16,30,0.4)';
      ctx.beginPath();
      ctx.ellipse(0, 16 - bob, 11, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Faceted diamond crystal
      const gemGrad = ctx.createLinearGradient(-12, -14, 12, 14);
      gemGrad.addColorStop(0, '#FEF08A');
      gemGrad.addColorStop(0.5, g.golden ? '#F59E0B' : '#38BDF8');
      gemGrad.addColorStop(1, g.golden ? '#B45309' : '#0284C7');
      ctx.fillStyle = gemGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(13, 0);
      ctx.lineTo(0, 16);
      ctx.lineTo(-13, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner specular facet
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(6, -1);
      ctx.lineTo(0, 3);
      ctx.lineTo(-6, -1);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    };

    const drawHopper = (p: HopperPlayer) => {
      if (p.invulnTimer > 0 && Math.floor(elapsed * 18) % 2 === 0) return;

      // Flowing scarf ribbon trail
      for (let i = 1; i < p.scarfTrail.length; i++) {
        const pt = p.scarfTrail[i];
        ctx.save();
        ctx.globalAlpha = (i / p.scarfTrail.length) * 0.45;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y - 6, 5 * (i / p.scarfTrail.length), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const fallShrink = p.fallTimer > 0 ? Math.max(0.15, p.fallTimer / 1.1) : 1;
      const leapLift = p.leapTimer > 0 ? Math.sin((p.leapTimer / 0.28) * Math.PI) * 26 : 0;

      ctx.save();
      ctx.translate(p.x, p.y);

      // Ground drop shadow
      if (p.fallTimer <= 0) {
        const sScale = Math.max(0.5, 1 - leapLift / 55);
        ctx.fillStyle = 'rgba(4, 16, 30, 0.48)';
        ctx.beginPath();
        ctx.ellipse(0, 14, 16 * sScale, 7 * sScale, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.translate(0, -leapLift + (p.fallTimer > 0 ? (1.1 - p.fallTimer) * 75 : 0));
      ctx.scale(fallShrink * 1.35, fallShrink * 1.35);

      const step = Math.sin(p.stride) * 6;

      // Articulated armored boots
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(-6, 10 + step * 0.4, 6, 4.5, 0, 0, Math.PI * 2);
      ctx.ellipse(6, 10 - step * 0.4, 6, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Armored Cyber-Runner Torso Vest
      const vestGrad = ctx.createLinearGradient(-12, -12, 12, 10);
      vestGrad.addColorStop(0, '#FFFFFF');
      vestGrad.addColorStop(0.35, p.color);
      vestGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = vestGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-11, -11, 22, 19, 7);
      ctx.fill();
      ctx.stroke();

      // Aero Visor Helmet facing movement direction
      const lookX = Math.cos(p.facing) * 3.5;
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, -18, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.roundRect(-5 + lookX, -21, 10, 6, 3);
      ctx.fill();
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(-3 + lookX, -19.5, 6, 3);

      ctx.restore();

      if (p.fallTimer <= 0) {
        ctx.save();
        ctx.font = '800 12px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#090D16';
        ctx.beginPath();
        ctx.roundRect(p.x - 16, p.y - 54 - leapLift, 32, 16, 5);
        ctx.fill();
        ctx.fillStyle = p.color;
        ctx.fillText(p.isAi ? 'AI' : `P${p.id}`, p.x, p.y - 42 - leapLift);
        ctx.restore();
      }
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...players.map((p) => p.score));
      const winners = players.filter((p) => p.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Rules the Hexes!` : 'Broken Tiles Tie!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (p: HopperPlayer) => p.score === topScore;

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
          headline = `2v2 Sky Arena Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const totalBroken = players.reduce((s, p) => s + p.tilesBroken, 0);
      const topGems = Math.max(...players.map((p) => p.gems));
      const fewestFalls = Math.min(...players.map((p) => p.falls));

      const matchResult: MatchResult = {
        headline,
        subline: '45-Second Shattering Hex Crystal Survival complete.',
        highlights: [
          `Hexes Cracked: ${totalBroken}`,
          `Top Sky Gems: ${topGems}`,
          `Fewest Falls: ${fewestFalls}`,
        ],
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
          setCountdownText('HOP!');
          soundEngine.playCountdownTick(true);
          window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const frenzy = remaining <= 10;
        const keys = keysHeldRef.current;

        // Spawn Sky Gems on intact tiles
        gemSpawnTimer -= dt;
        if (gemSpawnTimer <= 0 && gems.filter((g) => g.active).length < 4) {
          const intact = tiles.filter((t) => t.state === 'intact');
          if (intact.length > 0) {
            const pick = intact[Math.floor(Math.random() * intact.length)];
            gems.push({
              id: nextGemId++,
              tileId: pick.id,
              x: pick.cx,
              y: pick.cy,
              golden: frenzy || Math.random() < 0.35,
              active: true,
            });
          }
          gemSpawnTimer = frenzy ? 1.15 : 1.7;
        }

        // Update hex tiles
        for (const t of tiles) {
          if (t.state === 'cracked') {
            t.crackTimer -= dt * (frenzy ? 1.35 : 1);
            if (t.crackTimer <= 0.38) t.state = 'critical';
          } else if (t.state === 'critical') {
            t.crackTimer -= dt * (frenzy ? 1.35 : 1);
            if (t.crackTimer <= 0) {
              t.state = 'falling';
              t.fallOffset = 0;
              spawnShards(t.cx, t.cy, '#FB7185', 10);
              soundEngine.playTileFall();
            }
          } else if (t.state === 'falling') {
            t.fallOffset += 380 * dt;
            if (t.fallOffset > 180) {
              t.state = 'gone';
              t.respawnTimer = frenzy ? 3.2 : 4.2;
            }
          } else if (t.state === 'gone') {
            t.respawnTimer -= dt;
            if (t.respawnTimer <= 0) {
              t.state = 'intact';
              t.fallOffset = 0;
              spawnShards(t.cx, t.cy, '#22D3EE', 6);
            }
          }
        }

        // Update players
        for (const p of players) {
          p.leapTimer = Math.max(0, p.leapTimer - dt);
          p.leapCooldown = Math.max(0, p.leapCooldown - dt);
          p.invulnTimer = Math.max(0, p.invulnTimer - dt);

          if (p.fallTimer > 0) {
            p.fallTimer -= dt;
            if (p.fallTimer <= 0) {
              const safe = tiles.filter((t) => t.state === 'intact');
              const fallback = safe[Math.floor(Math.random() * safe.length)] ?? tiles[19];
              p.x = fallback.cx;
              p.y = fallback.cy;
              p.vx = 0;
              p.vy = 0;
              p.invulnTimer = 1.2;
              spawnShards(p.x, p.y, p.color, 12);
            }
            continue;
          }

          let steerX = 0;
          let steerY = 0;

          if (p.isAi) {
            // Smart AI: seeks safest intact hexes & nearby Sky Gems
            const curTile = findTileUnder(p.x, p.y);
            const intactTiles = tiles.filter((t) => t.state === 'intact');
            let targetX = ARENA_W / 2;
            let targetY = ARENA_H / 2;

            const activeGem = gems.find((g) => {
              if (!g.active) return false;
              const gt = tiles.find((t) => t.id === g.tileId);
              return gt && (gt.state === 'intact' || gt.state === 'cracked');
            });

            if (activeGem) {
              targetX = activeGem.x;
              targetY = activeGem.y;
            } else if (intactTiles.length > 0) {
              // Pick nearest intact neighbor tile
              const best = intactTiles
                .filter((t) => !curTile || t.id !== curTile.id)
                .sort(
                  (a, b) =>
                    Math.hypot(a.cx - p.x, a.cy - p.y) - Math.hypot(b.cx - p.x, b.cy - p.y)
                )[0];
              if (best) {
                targetX = best.cx;
                targetY = best.cy;
              }
            }

            const a = Math.atan2(targetY - p.y, targetX - p.x);
            steerX = Math.cos(a);
            steerY = Math.sin(a);

            if (
              curTile &&
              curTile.state === 'critical' &&
              p.leapCooldown <= 0
            ) {
              p.facing = a;
              triggerLeap(p);
            }
          } else {
            let kx = 0;
            let ky = 0;
            if (p.id === 1) {
              if (keys.has('a')) kx -= 1;
              if (keys.has('d')) kx += 1;
              if (keys.has('w')) ky -= 1;
              if (keys.has('s')) ky += 1;
            } else if (p.id === 2) {
              if (keys.has('arrowleft')) kx -= 1;
              if (keys.has('arrowright')) kx += 1;
              if (keys.has('arrowup')) ky -= 1;
              if (keys.has('arrowdown')) ky += 1;
            } else if (p.id === 3) {
              if (keys.has('j')) kx -= 1;
              if (keys.has('l')) kx += 1;
              if (keys.has('i')) ky -= 1;
              if (keys.has('k')) ky += 1;
            } else if (p.id === 4) {
              if (keys.has('f')) kx -= 1;
              if (keys.has('h')) kx += 1;
              if (keys.has('t')) ky -= 1;
              if (keys.has('g')) ky += 1;
            }
            const padSteer = padSteerRef.current[p.id] ?? { x: 0, y: 0 };
            steerX = Math.abs(kx) > 0 ? kx : padSteer.x;
            steerY = Math.abs(ky) > 0 ? ky : padSteer.y;

            if (padLeapQueueRef.current[p.id]) {
              padLeapQueueRef.current[p.id] = false;
              triggerLeap(p);
            }
          }

          const mag = Math.hypot(steerX, steerY);
          if (mag > 0.12 && p.leapTimer <= 0) {
            const nx = steerX / Math.max(1, mag);
            const ny = steerY / Math.max(1, mag);
            p.vx += nx * 1350 * dt;
            p.vy += ny * 1350 * dt;
            p.facing = Math.atan2(ny, nx);
            p.stride += dt * 16;
          }

          p.x += p.vx * dt;
          p.y += p.vy * dt;
          const damp = p.leapTimer > 0 ? 0.96 : 0.85;
          p.vx *= damp;
          p.vy *= damp;

          p.scarfTrail.push({ x: p.x, y: p.y });
          if (p.scarfTrail.length > 8) p.scarfTrail.shift();

          // Check tile under foot when not mid-leap
          const tile = findTileUnder(p.x, p.y);
          if (p.leapTimer <= 0) {
            if (!tile) {
              p.fallTimer = 1.1;
              p.falls += 1;
              p.score = Math.max(0, p.score - 12);
              spawnShards(p.x, p.y, p.color, 18);
              callouts.push({
                x: p.x,
                y: p.y - 24,
                text: 'VOID FALL -12!',
                color: '#FB7185',
                life: 0.85,
              });
              soundEngine.playTileFall();
              continue;
            } else if (tile.state === 'intact') {
              tile.state = 'cracked';
              tile.crackTimer = 1.05;
              p.tilesBroken += 1;
              soundEngine.playTileCrack();
            }
          }

          // Survival points tick
          p.survivorAccum += dt * (frenzy ? 2 : 1);
          if (p.survivorAccum >= 0.45) {
            p.survivorAccum -= 0.45;
            p.score += 3;
          }

          // Sky Gem collection
          for (const g of gems) {
            if (!g.active) continue;
            const gt = tiles.find((t) => t.id === g.tileId);
            if (gt && (gt.state === 'falling' || gt.state === 'gone')) {
              g.active = false;
              continue;
            }
            if (Math.hypot(p.x - g.x, p.y - g.y) < 30) {
              g.active = false;
              p.gems += 1;
              const pts = (g.golden ? 20 : 12) * (frenzy ? 2 : 1);
              p.score += pts;
              spawnShards(g.x, g.y, '#FDE047', 16);
              callouts.push({
                x: g.x,
                y: g.y - 28,
                text: `+${pts} GEM!`,
                color: '#FDE047',
                life: 0.8,
              });
              soundEngine.playOrbEat(g.golden ? 'gold' : 'pearl');
            }
          }
        }

        // Player-to-player bump collisions (stronger during Dash-Leap!)
        for (let i = 0; i < players.length; i++) {
          const a = players[i];
          if (a.fallTimer > 0) continue;
          for (let j = i + 1; j < players.length; j++) {
            const b = players[j];
            if (b.fallTimer > 0 || isTeammate(a, b)) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            if (d < 38 && d > 0.01) {
              const nx = dx / d;
              const ny = dy / d;
              const overlap = 38 - d;
              a.x -= nx * overlap * 0.5;
              a.y -= ny * overlap * 0.5;
              b.x += nx * overlap * 0.5;
              b.y += ny * overlap * 0.5;
              const aBoost = a.leapTimer > 0 ? 360 : 170;
              const bBoost = b.leapTimer > 0 ? 360 : 170;
              b.vx += nx * aBoost;
              b.vy += ny * aBoost;
              a.vx -= nx * bBoost;
              a.vy -= ny * bBoost;
              soundEngine.playBallClack(0.6);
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
          syncHud();
          finishMatch();
        }
      }

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += 150 * dt;
        sw.life -= dt;
        if (sw.life <= 0) shockwaves.splice(i, 1);
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 260 * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 28 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }

      const frenzy = remaining <= 10 && countdownTimer <= 0;
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: frenzy ? '#1A0B26' : '#071728',
        bottom: '#020812',
      });
      drawAbyssBackground(stage, frenzy);

      for (const t of tiles) drawHexTile(t, frenzy);
      for (const g of gems) drawSkyGem(g);

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const p of players) drawHopper(p);

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2);
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.moveTo(0, -pt.size);
        ctx.lineTo(pt.size * 0.8, 0);
        ctx.lineTo(0, pt.size);
        ctx.lineTo(-pt.size * 0.8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 17px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#040F1C';
        ctx.lineWidth = 4;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      if (frenzy && !finished) {
        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE047';
        ctx.fillText('💎 COLLAPSE FRENZY · 2X CRYSTAL POINTS! 💎', ARENA_W / 2, 42);
        ctx.restore();
      }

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
      if (!e.repeat) {
        if (k === ' ') padLeapQueueRef.current[1] = true;
        if (k === 'enter') padLeapQueueRef.current[2] = true;
        if (k === 'u') padLeapQueueRef.current[3] = true;
        if (k === 'r') padLeapQueueRef.current[4] = true;
      }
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
    padOriginRef.current[slotId] = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    padLeapQueueRef.current[slotId] = true;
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
        aria-label={`${slot.label} move and dash leap`}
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
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-1">
          <Hand className="h-3 w-3" aria-hidden="true" />
          Hop!
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Broken Tiles"
        subtitle="Drag pad / steer keys to move · Tap corner / Space to Dash-Leap over cracking hexes!"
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
                  : 'border-cyan-500/45 bg-[#141824] text-cyan-200'
              }`}
            >
              <Timer className="h-3 w-3 text-cyan-300" />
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
                {p.gems >= 2 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(34,211,238,0.85)]">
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
          gameTitle="Broken Tiles"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Broken Tiles"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
