import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Sparkles, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { syncCanvasBitmap } from '../../utils/canvasStage';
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
  combo: number;
  bestCombo: number;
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
  maxLife: number;
  size: number;
  rot: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 45;
const HEX_R = 50;
const SURGE_THRESHOLD = 12;

function buildHexGrid(): HexTile[] {
  const tiles: HexTile[] = [];
  const dx = HEX_R * Math.sqrt(3) + 6;
  const dy = HEX_R * 1.5 + 5;
  const rows = [7, 8, 9, 8, 7];
  const startY = ARENA_H / 2 - ((rows.length - 1) * dy) / 2 + 6;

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
        combo: 1,
        bestCombo: 1,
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
    let gemSpawnTimer = 0.7;
    const particles: ShardParticle[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];

    const stars = Array.from({ length: 42 }, (_, i) => ({
      x: ((i * 173) % (ARENA_W - 40)) + 20,
      y: ((i * 97) % (ARENA_H - 40)) + 20,
      r: 1.2 + (i % 3) * 0.85,
      phase: i * 0.6,
    }));

    let countdownTimer = 2.0;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let surgeAnnounced = false;
    let screenShake = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudPlayers(players.map((p) => ({ ...p, scarfTrail: [] })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const isTeammate = (a: HopperPlayer, b: HopperPlayer) => {
      if (selectedMode !== '2v2') return false;
      const teamA = (id: number) => id === 1 || id === 3;
      return teamA(a.id) === teamA(b.id);
    };

    const nextMultiplier = (current: number) => {
      if (current < 2) return 2;
      if (current < 3) return 3;
      return 5;
    };

    const spawnShards = (x: number, y: number, color: string, count = 12) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 110) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 230;
        const life = 0.4 + Math.random() * 0.35;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life,
          maxLife: life,
          size: 3.5 + Math.random() * 5,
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
      p.leapCooldown = 0.54;
      p.vx = Math.cos(p.facing) * 445;
      p.vy = Math.sin(p.facing) * 445;

      // Launch crack shockwave on current tile!
      const underfoot = findTileUnder(p.x, p.y);
      if (underfoot && underfoot.state === 'intact') {
        underfoot.state = 'cracked';
        underfoot.crackTimer = 0.9;
        p.tilesBroken += 1;
      }

      if (shockwaves.length >= 18) shockwaves.shift();
      shockwaves.push({ x: p.x, y: p.y, r: 10, color: p.color, life: 0.36 });
      spawnShards(p.x, p.y + 8, '#38BDF8', 10);
      soundEngine.playJump();
    };

    const drawAbyssBackground = (
      vl: number,
      vt: number,
      vr: number,
      vb: number,
      frenzy: boolean
    ) => {
      const vw = vr - vl;
      const vh = vb - vt;

      const bg = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        70,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(vw, vh) * 0.74
      );
      bg.addColorStop(0, frenzy ? '#3B0764' : '#0D2A47');
      bg.addColorStop(0.58, frenzy ? '#1F0933' : '#07172A');
      bg.addColorStop(1, '#020712');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(vl, vt);
      ctx.lineTo(vr, vt);
      ctx.lineTo(vr, vb);
      ctx.lineTo(vl, vb);
      ctx.closePath();
      ctx.fill();

      // Curved Aurora Ribbons descending into the chasm (no straight bars)
      for (const beam of [180, 520, 860]) {
        const sway = Math.sin(elapsed * 1.4 + beam) * 38;
        const g = ctx.createLinearGradient(beam, vt, beam + 100, vb);
        g.addColorStop(0, frenzy ? 'rgba(244, 63, 94, 0.16)' : 'rgba(34, 211, 238, 0.14)');
        g.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(beam - 55, vt);
        ctx.quadraticCurveTo(beam + sway, (vt + vb) * 0.45, beam + 10, vb);
        ctx.lineTo(beam + 165, vb);
        ctx.quadraticCurveTo(beam + 105 + sway, (vt + vb) * 0.45, beam + 55, vt);
        ctx.closePath();
        ctx.fill();
      }

      // Shimmering chasm motes
      for (const s of stars) {
        const alpha = 0.22 + Math.sin(elapsed * 2.2 + s.phase) * 0.16;
        ctx.fillStyle = `rgba(186, 230, 253, ${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawHexTile = (t: HexTile, frenzy: boolean) => {
      if (t.state === 'gone') {
        ctx.save();
        ctx.globalAlpha = t.respawnTimer < 1.2 ? 0.4 : 0.12;
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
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
          ? Math.sin(elapsed * 58 + t.id) * 3.8
          : t.state === 'cracked'
            ? Math.sin(elapsed * 32 + t.id) * 1.5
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

      // 3D Extruded Crystal Cliff Skirt with bold dark outline
      const depth = 15;
      const skirtColor =
        t.state === 'critical'
          ? '#881337'
          : t.state === 'cracked'
            ? '#92400E'
            : frenzy
              ? '#4C1D95'
              : '#0E7490';
      ctx.fillStyle = skirtColor;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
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
      ctx.stroke();

      // Top Crystal Facet Gradient
      const topGrad = ctx.createLinearGradient(-t.r, -t.r, t.r, t.r);
      if (t.state === 'critical') {
        topGrad.addColorStop(0, '#FDA4AF');
        topGrad.addColorStop(0.55, '#F43F5E');
        topGrad.addColorStop(1, '#9F1239');
      } else if (t.state === 'cracked') {
        topGrad.addColorStop(0, '#FEF08A');
        topGrad.addColorStop(0.55, '#F59E0B');
        topGrad.addColorStop(1, '#B45309');
      } else {
        topGrad.addColorStop(0, frenzy ? '#C4B5FD' : '#67E8F9');
        topGrad.addColorStop(0.52, frenzy ? '#7C3AED' : '#0284C7');
        topGrad.addColorStop(1, frenzy ? '#3B0764' : '#075985');
      }

      ctx.fillStyle = topGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner crystal bevel highlight
      ctx.strokeStyle =
        t.state === 'critical' ? 'rgba(254, 205, 211, 0.55)' : 'rgba(255,255,255,0.34)';
      ctx.lineWidth = 1.6;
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

      // Glowing Magma / Chasm Cracks when cracked / critical
      if (t.state === 'cracked' || t.state === 'critical') {
        ctx.strokeStyle = t.state === 'critical' ? '#FEF08A' : '#090514';
        ctx.lineWidth = t.state === 'critical' ? 3.5 : 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-21, -14);
        ctx.lineTo(-4, 2);
        ctx.lineTo(-14, 19);
        ctx.moveTo(-4, 2);
        ctx.lineTo(19, -9);
        ctx.moveTo(6, -3);
        ctx.lineTo(17, 17);
        ctx.stroke();
      }

      ctx.restore();
    };

    const drawSkyGem = (g: SkyGem) => {
      if (!g.active) return;
      const bob = Math.sin(elapsed * 5 + g.id) * 4.5;
      ctx.save();
      ctx.translate(g.x, g.y - 13 + bob);
      ctx.scale(1.48, 1.48);

      // Soft hex shadow on tile
      ctx.fillStyle = 'rgba(4,16,30,0.44)';
      ctx.beginPath();
      ctx.ellipse(0, 17 - bob, 12, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Halo glow
      const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
      halo.addColorStop(0, g.golden ? 'rgba(250, 204, 21, 0.5)' : 'rgba(56, 189, 248, 0.42)');
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();

      // Faceted diamond crystal with bold dark outline
      const gemGrad = ctx.createLinearGradient(-12, -16, 12, 16);
      gemGrad.addColorStop(0, '#FEF08A');
      gemGrad.addColorStop(0.5, g.golden ? '#F59E0B' : '#38BDF8');
      gemGrad.addColorStop(1, g.golden ? '#B45309' : '#0369A1');
      ctx.fillStyle = gemGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -17);
      ctx.lineTo(13.5, 0);
      ctx.lineTo(0, 17);
      ctx.lineTo(-13.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner specular facet
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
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

      // Flowing tapered scarf ribbon trail
      if (p.scarfTrail.length >= 2) {
        ctx.save();
        const trailGrad = ctx.createLinearGradient(
          p.scarfTrail[0].x,
          p.scarfTrail[0].y,
          p.x,
          p.y
        );
        trailGrad.addColorStop(0, 'rgba(255,255,255,0)');
        trailGrad.addColorStop(1, p.combo >= 3 ? '#FDE047' : p.color);
        ctx.fillStyle = trailGrad;
        ctx.beginPath();
        ctx.moveTo(p.scarfTrail[0].x, p.scarfTrail[0].y - 6);
        for (let i = 1; i < p.scarfTrail.length; i++) {
          const w = (i / p.scarfTrail.length) * 7;
          ctx.lineTo(p.scarfTrail[i].x, p.scarfTrail[i].y - 6 - w);
        }
        ctx.lineTo(p.x, p.y - 12);
        ctx.lineTo(p.x, p.y);
        for (let i = p.scarfTrail.length - 1; i >= 0; i--) {
          const w = (i / p.scarfTrail.length) * 5;
          ctx.lineTo(p.scarfTrail[i].x, p.scarfTrail[i].y - 6 + w);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      const fallShrink = p.fallTimer > 0 ? Math.max(0.15, p.fallTimer / 1.05) : 1;
      const leapLift = p.leapTimer > 0 ? Math.sin((p.leapTimer / 0.28) * Math.PI) * 30 : 0;

      ctx.save();
      ctx.translate(p.x, p.y);

      if (p.fallTimer <= 0) {
        const sScale = Math.max(0.5, 1 - leapLift / 60);
        ctx.fillStyle = 'rgba(4, 16, 30, 0.5)';
        ctx.beginPath();
        ctx.ellipse(0, 19, 21 * sScale, 9 * sScale, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.translate(0, -leapLift + (p.fallTimer > 0 ? (1.05 - p.fallTimer) * 75 : 0));
      ctx.scale(fallShrink * 1.96, fallShrink * 1.96);

      const step = Math.sin(p.stride) * 5.5;

      // Sculpted Boots (tapered curved ovals with bold outline)
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(-6.5, 11 + step * 0.4, 6.2, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(6.5, 11 - step * 0.4, 6.2, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Contoured Armored Tunic & Shoulder Pauldrons (zero roundRect box!)
      const vestGrad = ctx.createLinearGradient(-12, -13, 12, 10);
      vestGrad.addColorStop(0, '#FFFFFF');
      vestGrad.addColorStop(0.32, p.color);
      vestGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = vestGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-11, 7);
      ctx.quadraticCurveTo(-14, -4, -9, -12);
      ctx.quadraticCurveTo(0, -15, 9, -12);
      ctx.quadraticCurveTo(14, -4, 11, 7);
      ctx.quadraticCurveTo(0, 10, -11, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Sculpted Sky-Jumper Winged Aero Helmet + Curved Shield Visor
      const lookX = Math.cos(p.facing) * 3.5;
      const lookY = Math.sin(p.facing) * 1.8;
      // Side aero wing fins
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-9, -18);
      ctx.lineTo(-16, -24);
      ctx.lineTo(-12, -13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(9, -18);
      ctx.lineTo(16, -24);
      ctx.lineTo(12, -13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const helmGrad = ctx.createRadialGradient(-3, -21, 2, 0, -18, 12);
      helmGrad.addColorStop(0, '#FFFFFF');
      helmGrad.addColorStop(0.55, '#E2E8F0');
      helmGrad.addColorStop(1, '#64748B');
      ctx.fillStyle = helmGrad;
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-10.5, -16);
      ctx.quadraticCurveTo(-11.5, -28, 0, -29);
      ctx.quadraticCurveTo(11.5, -28, 10.5, -16);
      ctx.quadraticCurveTo(8, -8, 0, -7.5);
      ctx.quadraticCurveTo(-8, -8, -10.5, -16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#090514';
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(lookX - 7, -20 + lookY);
      ctx.quadraticCurveTo(lookX, -22.5 + lookY, lookX + 7, -20 + lookY);
      ctx.quadraticCurveTo(lookX + 5.5, -14 + lookY, lookX, -14.2 + lookY);
      ctx.quadraticCurveTo(lookX - 5.5, -14 + lookY, lookX - 7, -20 + lookY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.ellipse(lookX, -17.5 + lookY, 3.8, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Crisp outlined player tag
      if (p.fallTimer <= 0) {
        ctx.save();
        ctx.font = '900 14px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        const label = p.isAi ? 'AI' : `P${p.id}`;
        ctx.strokeText(label, p.x, p.y - 58 - leapLift);
        ctx.fillStyle = p.color;
        ctx.fillText(label, p.x, p.y - 58 - leapLift);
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
      const peakCombo = Math.max(...players.map((p) => p.bestCombo));

      const matchResult: MatchResult = {
        headline,
        subline: '45-Second Shattering Hex Island Survival complete.',
        highlights: [
          `Peak Streak: x${peakCombo}`,
          `Hexes Cracked: ${totalBroken}`,
          `Top Sky Gems: ${topGems}`,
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
      if (screenShake > 0) screenShake = Math.max(0, screenShake - dt * 2.5);

      if (countdownTimer > 0) {
        countdownTimer -= dt;
        const ceil = Math.ceil(countdownTimer * 1.45);
        if (ceil !== lastCountdown && ceil >= 1 && ceil <= 3) {
          lastCountdown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('HOP!');
          soundEngine.playCountdownTick(true);
          if (countdownClearTimer !== null) window.clearTimeout(countdownClearTimer);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const frenzy = remaining <= SURGE_THRESHOLD;
        if (frenzy && !surgeAnnounced) {
          surgeAnnounced = true;
          soundEngine.playFrenzyAlert();
          screenShake = 0.5;
          if (callouts.length >= 16) callouts.shift();
          callouts.push({
            x: ARENA_W / 2,
            y: ARENA_H / 2 - 20,
            text: 'COLLAPSE SURGE · 2X POINTS!',
            color: '#FDE047',
            life: 1.2,
          });
        }

        const keys = keysHeldRef.current;

        gemSpawnTimer -= dt;
        if (gemSpawnTimer <= 0 && gems.filter((g) => g.active).length < (frenzy ? 5 : 4)) {
          const intact = tiles.filter((t) => t.state === 'intact');
          if (intact.length > 0) {
            const pick = intact[Math.floor(Math.random() * intact.length)];
            gems.push({
              id: nextGemId++,
              tileId: pick.id,
              x: pick.cx,
              y: pick.cy,
              golden: frenzy || Math.random() < 0.38,
              active: true,
            });
          }
          gemSpawnTimer = frenzy ? 0.95 : 1.55;
        }

        for (const t of tiles) {
          if (t.state === 'cracked') {
            t.crackTimer -= dt * (frenzy ? 1.38 : 1);
            if (t.crackTimer <= 0.4) t.state = 'critical';
          } else if (t.state === 'critical') {
            t.crackTimer -= dt * (frenzy ? 1.38 : 1);
            if (t.crackTimer <= 0) {
              t.state = 'falling';
              t.fallOffset = 0;
              spawnShards(t.cx, t.cy, '#FB7185', 11);
              soundEngine.playTileFall();
            }
          } else if (t.state === 'falling') {
            t.fallOffset += 380 * dt;
            if (t.fallOffset > 180) {
              t.state = 'gone';
              t.respawnTimer = frenzy ? 3.0 : 4.0;
            }
          } else if (t.state === 'gone') {
            t.respawnTimer -= dt;
            if (t.respawnTimer <= 0) {
              t.state = 'intact';
              t.fallOffset = 0;
              spawnShards(t.cx, t.cy, '#22D3EE', 7);
            }
          }
        }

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
              spawnShards(p.x, p.y, p.color, 14);
            }
            continue;
          }

          let steerX = 0;
          let steerY = 0;

          if (p.isAi) {
            const curTile = findTileUnder(p.x, p.y);
            const intactTiles = tiles.filter((t) => t.state === 'intact');
            let targetX = ARENA_W / 2;
            let targetY = ARENA_H / 2;

            const activeGem = gems
              .filter((g) => {
                if (!g.active) return false;
                const gt = tiles.find((t) => t.id === g.tileId);
                return gt && (gt.state === 'intact' || gt.state === 'cracked');
              })
              .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];

            if (activeGem) {
              targetX = activeGem.x;
              targetY = activeGem.y;
            } else if (intactTiles.length > 0) {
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
              (!curTile || curTile.state === 'critical') &&
              p.leapCooldown <= 0
            ) {
              p.facing = a;
              triggerLeap(p);
            }
          } else {
            let kx = 0;
            let ky = 0;
            if (p.id === 1) {
              if (keys.has('a') || (playerCount === 1 && keys.has('arrowleft'))) kx -= 1;
              if (keys.has('d') || (playerCount === 1 && keys.has('arrowright'))) kx += 1;
              if (keys.has('w') || (playerCount === 1 && keys.has('arrowup'))) ky -= 1;
              if (keys.has('s') || (playerCount === 1 && keys.has('arrowdown'))) ky += 1;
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
            p.vx += nx * 1380 * dt;
            p.vy += ny * 1380 * dt;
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

          const tile = findTileUnder(p.x, p.y);
          if (p.leapTimer <= 0) {
            if (!tile) {
              p.fallTimer = 1.05;
              p.combo = 1;
              p.falls += 1;
              p.score = Math.max(0, p.score - 12);
              screenShake = 0.35;
              spawnShards(p.x, p.y, p.color, 18);
              if (callouts.length >= 16) callouts.shift();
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
              tile.crackTimer = 1.02;
              p.tilesBroken += 1;
              soundEngine.playTileCrack();
            }
          }

          p.survivorAccum += dt * (frenzy ? 2 : 1);
          if (p.survivorAccum >= 0.45) {
            p.survivorAccum -= 0.45;
            p.score += 3;
          }

          for (const g of gems) {
            if (!g.active) continue;
            const gt = tiles.find((t) => t.id === g.tileId);
            if (gt && (gt.state === 'falling' || gt.state === 'gone')) {
              g.active = false;
              continue;
            }
            if (Math.hypot(p.x - g.x, p.y - g.y) < 36) {
              g.active = false;
              p.gems += 1;
              p.combo = nextMultiplier(p.combo);
              p.bestCombo = Math.max(p.bestCombo, p.combo);
              const base = g.golden ? 16 : 10;
              const pts = base * p.combo * (frenzy ? 2 : 1);
              p.score += pts;
              if (shockwaves.length >= 18) shockwaves.shift();
              shockwaves.push({ x: g.x, y: g.y, r: 12, color: '#FDE047', life: 0.34 });
              spawnShards(g.x, g.y, '#FDE047', 16);
              if (callouts.length >= 16) callouts.shift();
              callouts.push({
                x: g.x,
                y: g.y - 28,
                text: `+${pts}${p.combo >= 2 ? ` x${p.combo}!` : ' GEM!'}`,
                color: '#FDE047',
                life: 0.85,
              });
              soundEngine.playOrbEat(g.golden ? 'gold' : 'pearl');
            }
          }
        }

        // Player-to-player Dash-Slam collisions
        for (let i = 0; i < players.length; i++) {
          const a = players[i];
          if (a.fallTimer > 0) continue;
          for (let j = i + 1; j < players.length; j++) {
            const b = players[j];
            if (b.fallTimer > 0 || isTeammate(a, b)) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            if (d < 40 && d > 0.01) {
              const nx = dx / d;
              const ny = dy / d;
              const overlap = 40 - d;
              a.x -= nx * overlap * 0.5;
              a.y -= ny * overlap * 0.5;
              b.x += nx * overlap * 0.5;
              b.y += ny * overlap * 0.5;
              const aBoost = a.leapTimer > 0 ? 410 : 190;
              const bBoost = b.leapTimer > 0 ? 410 : 190;
              b.vx += nx * aBoost;
              b.vy += ny * aBoost;
              a.vx -= nx * bBoost;
              a.vy -= ny * bBoost;
              const mx = (a.x + b.x) * 0.5;
              const my = (a.y + b.y) * 0.5;
              spawnShards(mx, my, '#FDE047', 10);
              if (a.leapTimer > 0 || b.leapTimer > 0) {
                shockwaves.push({ x: mx, y: my, r: 10, color: '#FDE047', life: 0.3 });
                soundEngine.playClash(1.1);
              } else {
                soundEngine.playBallClack(0.65);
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
          syncHud();
          finishMatch();
        }
      }

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += 165 * dt;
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

      // Corner-safe full-viewport canvas transform
      const { cssW, cssH, dpr } = syncCanvasBitmap(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      let padSide = 10;
      let padTop = 8;
      let padBot = cssW >= 640 ? 110 : 100;
      if (playerCount >= 2) {
        const wingW = Math.max(1, cssW - 232);
        const wingH = Math.max(1, cssH - 16);
        const sWing = Math.min(wingW / ARENA_W, wingH / ARENA_H);
        const bandTop = cssW >= 640 ? 108 : 98;
        const bandW = Math.max(1, cssW - 20);
        const bandH = Math.max(1, cssH - bandTop * 2);
        const sBand = Math.min(bandW / ARENA_W, bandH / ARENA_H);
        if (wingW >= 340 && sWing >= sBand) {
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
      const scaleView = Math.min(availW / ARENA_W, availH / ARENA_H);
      const offsetX = padSide + (availW - ARENA_W * scaleView) * 0.5;
      const offsetY = padTop + (availH - ARENA_H * scaleView) * 0.5;

      const vl = -offsetX / scaleView - 20;
      const vt = -offsetY / scaleView - 20;
      const vr = (cssW - offsetX) / scaleView + 20;
      const vb = (cssH - offsetY) / scaleView + 20;

      const frenzy = remaining <= SURGE_THRESHOLD && countdownTimer <= 0;

      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scaleView, scaleView);
      if (screenShake > 0) {
        const mag = screenShake * 10;
        ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
      }

      drawAbyssBackground(vl, vt, vr, vb, frenzy);

      for (const t of tiles) drawHexTile(t, frenzy);
      for (const g of gems) drawSkyGem(g);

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

      for (const p of players) drawHopper(p);

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.fillStyle = pt.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -pt.size);
        ctx.lineTo(pt.size * 0.8, 0);
        ctx.lineTo(0, pt.size);
        ctx.lineTo(-pt.size * 0.8, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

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

      if (frenzy && !finished) {
        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 4;
        const msg = '💎 COLLAPSE SURGE · 2X CRYSTAL POINTS! 💎';
        ctx.strokeText(msg, ARENA_W / 2, 34);
        ctx.fillStyle = '#FDE047';
        ctx.fillText(msg, ARENA_W / 2, 34);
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
        title="Broken Tiles"
        subtitle="Drag pad / steer keys to move · Tap corner / Space to Dash-Leap & chain gems x2–x5!"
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(34,211,238,0.85)]">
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
