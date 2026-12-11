import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, ShieldAlert, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface WrestlerState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  radius: number;
  lungeTimer: number;
  lungeCooldown: number;
  stunTimer: number;
  outTimer: number; // > 0 when knocked over top rope
  invulnTimer: number;
  champBeltTimer: number;
  lastHitBy: 1 | 2 | 3 | 4 | null;
  lastHitTimer: number;
  score: number;
  kos: number;
  ropeSaves: number;
  slams: number;
  gaitPhase: number;
  ringScale: number;
}

interface GoldBeltPickup {
  active: boolean;
  x: number;
  y: number;
  spawnTimer: number;
}

interface RingParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

const ARENA_W = 1040;
const ARENA_H = 600;
const MATCH_DURATION = 48;

const RING_L = 175;
const RING_R = 865;
const RING_T = 82;
const RING_B = 514;

export const WrestleGame: React.FC<ActiveGameProps> = ({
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
  const [hudWrestlers, setHudWrestlers] = useState<WrestlerState[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padSteerRef = useRef<Record<number, { x: number; y: number }>>({});
  const padOriginRef = useRef<Record<number, { x: number; y: number; pointerId: number } | null>>({});
  const padLungeQueueRef = useRef<Record<number, boolean>>({});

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
    const spawnSpots: Record<number, { x: number; y: number; facing: number }> = {
      1: { x: RING_L + 145, y: RING_B - 115, facing: -0.55 },
      2: { x: RING_R - 145, y: RING_B - 115, facing: Math.PI + 0.55 },
      3: { x: RING_L + 145, y: RING_T + 115, facing: 0.55 },
      4: { x: RING_R - 145, y: RING_T + 115, facing: Math.PI - 0.55 },
    };

    const wrestlers: WrestlerState[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const sp = spawnSpots[slot.id] ?? { x: ARENA_W / 2, y: ARENA_H / 2, facing: 0 };
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        facing: sp.facing,
        radius: 28,
        lungeTimer: 0,
        lungeCooldown: 0,
        stunTimer: 0,
        outTimer: 0,
        invulnTimer: 0,
        champBeltTimer: 0,
        lastHitBy: null,
        lastHitTimer: 0,
        score: 0,
        kos: 0,
        ropeSaves: 0,
        slams: 0,
        gaitPhase: slot.id * 1.1,
        ringScale: 1,
      };
    });

    const ropeFlex = { left: 0, right: 0, top: 0, bottom: 0 };
    const belt: GoldBeltPickup = {
      active: false,
      x: ARENA_W / 2,
      y: ARENA_H / 2,
      spawnTimer: 6.5,
    };

    const particles: RingParticle[] = [];
    const shockwaves: Array<{ x: number; y: number; r: number; color: string; life: number }> = [];
    const callouts: Array<{ x: number; y: number; text: string; color: string; life: number }> = [];
    const cameraFlashes: Array<{ x: number; y: number; life: number }> = [];

    // Pre-generate crowd seats outside the ring
    const crowdMembers: Array<{ x: number; y: number; color: string; phase: number }> = [];
    const crowdPalette = ['#1E293B', '#334155', '#475569', '#312E81', '#4C1D95'];
    for (let i = 0; i < 64; i++) {
      const side = i % 2;
      const row = Math.floor(i / 2) % 3;
      const col = Math.floor(i / 6);
      const cx =
        side === 0
          ? 24 + row * 44 + ((col * 17) % 12)
          : ARENA_W - 24 - row * 44 - ((col * 17) % 12);
      const cy = 62 + col * 50 + (row % 2) * 18;
      crowdMembers.push({
        x: cx,
        y: cy,
        color: crowdPalette[i % crowdPalette.length],
        phase: i * 0.7,
      });
    }

    let countdownTimer = 2.1;
    let lastCountdown = 3;
    let remaining = MATCH_DURATION;
    let elapsed = 0;
    let hudSyncTimer = 0;
    let finished = false;
    let rafId = 0;
    let countdownClearTimer: number | null = null;
    let lastTime = performance.now();

    const syncHud = () => setHudWrestlers(wrestlers.map((w) => ({ ...w })));
    syncHud();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 14) => {
      for (let i = 0; i < count; i++) {
        if (particles.length >= 90) particles.shift();
        const a = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 230;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          color: i % 3 === 0 ? '#FFFFFF' : color,
          life: 0.35 + Math.random() * 0.3,
          size: 2.5 + Math.random() * 4,
        });
      }
    };

    const triggerLunge = (w: WrestlerState, overdrive: boolean) => {
      if (w.outTimer > 0 || w.lungeCooldown > 0) return;
      const speed = w.champBeltTimer > 0 ? 640 : 540;
      w.vx = Math.cos(w.facing) * speed;
      w.vy = Math.sin(w.facing) * speed;
      w.lungeTimer = 0.24;
      w.lungeCooldown = overdrive ? 0.42 : 0.62;
      spawnBurst(
        w.x - Math.cos(w.facing) * 18,
        w.y - Math.sin(w.facing) * 18,
        w.champBeltTimer > 0 ? '#FDE047' : '#CBD5E1',
        8
      );
      soundEngine.playWrestleSlam(false);
    };

    const isTeammate = (a: WrestlerState, b: WrestlerState) => {
      if (selectedMode !== '2v2') return false;
      const teamA = (id: number) => id === 1 || id === 3;
      return teamA(a.id) === teamA(b.id);
    };

    const drawArenaBackground = (overdrive: boolean, stage: ReturnType<typeof beginFullStage>) => {
      const bg = ctx.createRadialGradient(
        ARENA_W / 2,
        ARENA_H / 2,
        80,
        ARENA_W / 2,
        ARENA_H / 2,
        Math.max(stage.visibleW, stage.visibleH) * 0.65
      );
      bg.addColorStop(0, overdrive ? '#3B0764' : '#1E1B4B');
      bg.addColorStop(0.65, '#0F172A');
      bg.addColorStop(1, '#020617');
      ctx.fillStyle = bg;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, stage.visibleH);

      // Animated cheering crowd silhouettes along left & right arena stands
      for (const cm of crowdMembers) {
        const bounce = Math.sin(elapsed * (overdrive ? 10 : 5) + cm.phase) * 3;
        ctx.fillStyle = cm.color;
        ctx.beginPath();
        ctx.arc(cm.x, cm.y + bounce, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(cm.x - 13, cm.y + 8 + bounce, 26, 20, 7);
        ctx.fill();
      }

      // Arena camera flashes
      for (const fl of cameraFlashes) {
        ctx.save();
        ctx.globalAlpha = fl.life * 2.4;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(fl.x, fl.y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Overhead stadium floodlight beams
      for (const beamX of [280, 760]) {
        const cone = ctx.createLinearGradient(beamX, stage.visibleTop, ARENA_W / 2, ARENA_H);
        cone.addColorStop(0, overdrive ? 'rgba(250,204,21,0.16)' : 'rgba(186,230,253,0.12)');
        cone.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(beamX - 30, stage.visibleTop);
        ctx.lineTo(beamX + 30, stage.visibleTop);
        ctx.lineTo(ARENA_W / 2 + 240, RING_B);
        ctx.lineTo(ARENA_W / 2 - 240, RING_B);
        ctx.closePath();
        ctx.fill();
      }
    };

    const drawWrestlingRing = (overdrive: boolean) => {
      // Ring outer apron skirt drop shadow & depth
      ctx.fillStyle = 'rgba(0,0,0,0.58)';
      ctx.beginPath();
      ctx.roundRect(RING_L - 12, RING_T - 6, RING_R - RING_L + 24, RING_B - RING_T + 38, 16);
      ctx.fill();

      // Blue/Indigo padded ring apron edge at bottom
      const apronGrad = ctx.createLinearGradient(0, RING_B - 8, 0, RING_B + 28);
      apronGrad.addColorStop(0, overdrive ? '#B91C1C' : '#1D4ED8');
      apronGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = apronGrad;
      ctx.beginPath();
      ctx.roundRect(RING_L - 8, RING_B - 10, RING_R - RING_L + 16, 36, 10);
      ctx.fill();

      // Textured Canvas Wrestling Mat
      const matGrad = ctx.createRadialGradient(ARENA_W / 2, ARENA_H / 2, 40, ARENA_W / 2, ARENA_H / 2, 430);
      matGrad.addColorStop(0, '#F8FAFC');
      matGrad.addColorStop(0.7, '#E2E8F0');
      matGrad.addColorStop(1, '#CBD5E1');
      ctx.fillStyle = matGrad;
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(RING_L, RING_T, RING_R - RING_L, RING_B - RING_T, 12);
      ctx.fill();
      ctx.stroke();

      // Center Championship Crest Emblem
      ctx.save();
      ctx.translate(ARENA_W / 2, (RING_T + RING_B) / 2);
      ctx.strokeStyle = overdrive ? 'rgba(220,38,38,0.28)' : 'rgba(37,99,235,0.22)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = overdrive ? 'rgba(220,38,38,0.12)' : 'rgba(37,99,235,0.09)';
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '900 18px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = overdrive ? 'rgba(185,28,28,0.42)' : 'rgba(30,58,138,0.34)';
      ctx.fillText('SHOWDOWN', 0, 0);
      ctx.restore();
    };

    const drawRopesAndPosts = () => {
      // Triple elastic ring ropes with dynamic outward bow!
      const ropeColors = ['#EF4444', '#F8FAFC', '#2563EB'];
      ropeColors.forEach((rc, idx) => {
        const offset = (idx - 1) * 5;
        ctx.strokeStyle = rc;
        ctx.lineWidth = 4.5;

        // Top
        ctx.beginPath();
        ctx.moveTo(RING_L, RING_T + offset);
        ctx.quadraticCurveTo(ARENA_W / 2, RING_T + offset - ropeFlex.top, RING_R, RING_T + offset);
        ctx.stroke();

        // Bottom
        ctx.beginPath();
        ctx.moveTo(RING_L, RING_B + offset);
        ctx.quadraticCurveTo(ARENA_W / 2, RING_B + offset + ropeFlex.bottom, RING_R, RING_B + offset);
        ctx.stroke();

        // Left
        ctx.beginPath();
        ctx.moveTo(RING_L + offset, RING_T);
        ctx.quadraticCurveTo(RING_L + offset - ropeFlex.left, ARENA_H / 2, RING_L + offset, RING_B);
        ctx.stroke();

        // Right
        ctx.beginPath();
        ctx.moveTo(RING_R + offset, RING_T);
        ctx.quadraticCurveTo(RING_R + offset + ropeFlex.right, ARENA_H / 2, RING_R + offset, RING_B);
        ctx.stroke();
      });

      // 4 Padded Corner Turnbuckle Posts
      const corners = [
        { x: RING_L, y: RING_T, color: PLAYER_SLOTS[2].hex },
        { x: RING_R, y: RING_T, color: PLAYER_SLOTS[3].hex },
        { x: RING_L, y: RING_B, color: PLAYER_SLOTS[0].hex },
        { x: RING_R, y: RING_B, color: PLAYER_SLOTS[1].hex },
      ];
      for (const c of corners) {
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.arc(c.x, c.y, 14, 0, Math.PI * 2);
        ctx.fill();

        const padGrad = ctx.createRadialGradient(c.x - 3, c.y - 3, 2, c.x, c.y, 12);
        padGrad.addColorStop(0, '#FFFFFF');
        padGrad.addColorStop(0.4, c.color);
        padGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = padGrad;
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y, 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    };

    const drawGoldBelt = () => {
      if (!belt.active) return;
      const bob = Math.sin(elapsed * 5) * 4;
      ctx.save();
      ctx.translate(belt.x, belt.y + bob);

      // Radiant pulse aura
      ctx.strokeStyle = `rgba(250,204,21,${0.4 + Math.sin(elapsed * 8) * 0.25})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 26 + Math.sin(elapsed * 6) * 3, 0, Math.PI * 2);
      ctx.stroke();

      // Leather belt strap
      ctx.fillStyle = '#1E1B18';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-22, -7, 44, 14, 5);
      ctx.fill();
      ctx.stroke();

      // Golden Championship Center Plate
      const goldGrad = ctx.createLinearGradient(-11, -11, 11, 11);
      goldGrad.addColorStop(0, '#FEF08A');
      goldGrad.addColorStop(0.5, '#F59E0B');
      goldGrad.addColorStop(1, '#B45309');
      ctx.fillStyle = goldGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawWrestler = (w: WrestlerState) => {
      if (w.invulnTimer > 0 && Math.floor(elapsed * 18) % 2 === 0) return;

      ctx.save();
      ctx.translate(w.x, w.y);

      // Soft mat shadow
      const renderScale = w.ringScale * 1.32;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 18 * renderScale, 25 * renderScale, 11 * renderScale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.scale(renderScale, renderScale);

      // Golden Championship aura when carrying the Gold Belt
      if (w.champBeltTimer > 0) {
        ctx.strokeStyle = '#FDE047';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, 33 + Math.sin(elapsed * 14) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(w.facing);

      const stride = Math.sin(w.gaitPhase) * 5;
      const armReach = w.lungeTimer > 0 ? 28 : 18 + Math.abs(stride) * 0.4;

      // Wrestling boots peeking behind stance
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.ellipse(-10 + stride * 0.6, -13, 8, 5, 0, 0, Math.PI * 2);
      ctx.ellipse(-10 - stride * 0.6, 13, 8, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Articulated muscular arms + taped fists reaching forward
      ctx.strokeStyle = '#FDBA74';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4, -18);
      ctx.lineTo(armReach, -14);
      ctx.moveTo(4, 18);
      ctx.lineTo(armReach, 14);
      ctx.stroke();

      // Player-colored wrist tape & fists
      ctx.fillStyle = w.color;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(armReach + 2, -14, 6.5, 0, Math.PI * 2);
      ctx.arc(armReach + 2, 14, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Broad sculpted muscular torso / wrestling singlet
      const torsoGrad = ctx.createLinearGradient(-16, -22, 16, 22);
      torsoGrad.addColorStop(0, '#FFFFFF');
      torsoGrad.addColorStop(0.3, w.color);
      torsoGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = torsoGrad;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, 17, 23, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Championship trim sash across singlet
      ctx.strokeStyle = w.champBeltTimer > 0 ? '#FDE047' : 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-6, -18);
      ctx.lineTo(6, 18);
      ctx.stroke();

      // Expressive Luchador / Pro-Wrestler Mask Head
      const maskGrad = ctx.createRadialGradient(4, -4, 2, 4, 0, 14);
      maskGrad.addColorStop(0, '#FFFFFF');
      maskGrad.addColorStop(0.45, w.color);
      maskGrad.addColorStop(1, '#1E293B');
      ctx.fillStyle = maskGrad;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(4, 0, 13.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Expressive mask eye cutouts & intense brows
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(10, -5, 3.6, 2.7, 0.25, 0, Math.PI * 2);
      ctx.ellipse(10, 5, 3.6, 2.7, -0.25, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = w.stunTimer > 0 ? '#EF4444' : '#0F172A';
      ctx.beginPath();
      ctx.arc(11, -5, 1.6, 0, Math.PI * 2);
      ctx.arc(11, 5, 1.6, 0, Math.PI * 2);
      ctx.fill();

      // Fierce brow band
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(7, -8);
      ctx.lineTo(13, -3);
      ctx.moveTo(7, 8);
      ctx.lineTo(13, 3);
      ctx.stroke();

      ctx.restore();

      // Upright crisp tag
      ctx.save();
      ctx.font = '800 12px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#090D16';
      ctx.beginPath();
      ctx.roundRect(w.x - 18, w.y - 52, 36, 16, 6);
      ctx.fill();
      ctx.fillStyle = w.color;
      ctx.fillText(w.isAi ? 'AI' : `P${w.id}`, w.x, w.y - 40);
      ctx.restore();
    };

    const finishMatch = () => {
      finished = true;
      const topScore = Math.max(...wrestlers.map((w) => w.score));
      const winners = wrestlers.filter((w) => w.score === topScore);
      let headline =
        winners.length === 1 ? `${winners[0].name} Wins the Belt!` : 'Wrestle Ring Tie!';
      let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
      let isTeamWinner = (w: WrestlerState) => w.score === topScore;

      if (selectedMode === '2v2') {
        const teamA = wrestlers
          .filter((w) => w.id === 1 || w.id === 3)
          .reduce((s, w) => s + w.score, 0);
        const teamB = wrestlers
          .filter((w) => w.id === 2 || w.id === 4)
          .reduce((s, w) => s + w.score, 0);
        if (teamA > teamB) {
          headline = `Team A (P1+P3) Wins ${teamA}-${teamB}!`;
          winningHumanIds = [1, 3];
          isTeamWinner = (w) => w.id === 1 || w.id === 3;
        } else if (teamB > teamA) {
          headline = `Team B (P2+P4) Wins ${teamB}-${teamA}!`;
          winningHumanIds = [2, 4];
          isTeamWinner = (w) => w.id === 2 || w.id === 4;
        } else {
          headline = `2v2 Tag Team Draw (${teamA}-${teamB})!`;
          winningHumanIds = [1, 2, 3, 4];
          isTeamWinner = () => true;
        }
      }

      const totalKOs = wrestlers.reduce((s, w) => s + w.kos, 0);
      const totalSaves = wrestlers.reduce((s, w) => s + w.ropeSaves, 0);
      const topSlams = Math.max(...wrestlers.map((w) => w.slams));

      const matchResult: MatchResult = {
        headline,
        subline: '48-Second Over-The-Top-Rope Battle Royal complete.',
        highlights: [
          `Ring-Out KOs: ${totalKOs}`,
          `Rope Saves: ${totalSaves}`,
          `Top Slams: ${topSlams}`,
        ],
        winningHumanIds,
        entries: wrestlers.map((w) => ({
          slotId: w.id,
          name: w.name,
          isAi: w.isAi,
          colorHex: w.color,
          scoreLabel: `${w.score} PTS · ${w.kos} KO`,
          numericScore: w.score,
          isWinner: isTeamWinner(w),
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
          setCountdownText('FIGHT!');
          soundEngine.playCountdownTick(true);
          countdownClearTimer = window.setTimeout(() => setCountdownText(''), 520);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const overdrive = remaining <= 10;
        const keys = keysHeldRef.current;

        // Gold Championship Belt spawns periodically
        if (!belt.active) {
          belt.spawnTimer -= dt;
          if (belt.spawnTimer <= 0) {
            belt.active = true;
            belt.x = RING_L + 160 + Math.random() * (RING_R - RING_L - 320);
            belt.y = RING_T + 120 + Math.random() * (RING_B - RING_T - 240);
            belt.spawnTimer = 11;
          }
        }

        // Elastic rope spring decay
        ropeFlex.left = Math.max(0, ropeFlex.left - dt * 95);
        ropeFlex.right = Math.max(0, ropeFlex.right - dt * 95);
        ropeFlex.top = Math.max(0, ropeFlex.top - dt * 95);
        ropeFlex.bottom = Math.max(0, ropeFlex.bottom - dt * 95);

        // Update wrestlers
        for (const w of wrestlers) {
          w.lungeTimer = Math.max(0, w.lungeTimer - dt);
          w.lungeCooldown = Math.max(0, w.lungeCooldown - dt);
          w.stunTimer = Math.max(0, w.stunTimer - dt);
          w.invulnTimer = Math.max(0, w.invulnTimer - dt);
          w.champBeltTimer = Math.max(0, w.champBeltTimer - dt);
          w.lastHitTimer = Math.max(0, w.lastHitTimer - dt);
          if (w.lastHitTimer <= 0) w.lastHitBy = null;

          if (w.outTimer > 0) {
            w.outTimer -= dt;
            w.x += w.vx * dt;
            w.y += w.vy * dt;
            w.vx *= 0.92;
            w.vy *= 0.92;
            w.ringScale = Math.max(0.55, w.ringScale - dt * 1.1);
            if (w.outTimer <= 0) {
              // Climb back into the ring center-edge
              w.x = Math.max(RING_L + 95, Math.min(RING_R - 95, w.x));
              w.y = Math.max(RING_T + 85, Math.min(RING_B - 85, w.y));
              w.vx = 0;
              w.vy = 0;
              w.ringScale = 1;
              w.invulnTimer = 1.1;
              spawnBurst(w.x, w.y, w.color, 10);
            }
            continue;
          }

          let steerX = 0;
          let steerY = 0;

          if (w.isAi) {
            // Smart Luchador AI: grabs Gold Belt or hunts rival near ropes
            const target = belt.active
              ? { x: belt.x, y: belt.y, dist: Math.hypot(belt.x - w.x, belt.y - w.y), isRival: false }
              : (() => {
                  const rivals = wrestlers.filter((o) => o.id !== w.id && o.outTimer <= 0);
                  const r = rivals[0];
                  return r
                    ? { x: r.x, y: r.y, dist: Math.hypot(r.x - w.x, r.y - w.y), isRival: true }
                    : { x: ARENA_W / 2, y: ARENA_H / 2, dist: 0, isRival: false };
                })();

            const nearEdge =
              w.x < RING_L + 65 || w.x > RING_R - 65 || w.y < RING_T + 55 || w.y > RING_B - 55;
            if (nearEdge) {
              const ca = Math.atan2(ARENA_H / 2 - w.y, ARENA_W / 2 - w.x);
              steerX = Math.cos(ca);
              steerY = Math.sin(ca);
              if (w.stunTimer > 0 && w.lungeCooldown <= 0) {
                w.facing = ca;
                triggerLunge(w, overdrive);
              }
            } else {
              const ta = Math.atan2(target.y - w.y, target.x - w.x);
              steerX = Math.cos(ta);
              steerY = Math.sin(ta);
              if (target.isRival && target.dist < 160 && w.lungeCooldown <= 0) {
                w.facing = ta;
                triggerLunge(w, overdrive);
              }
            }
          } else {
            let kx = 0;
            let ky = 0;
            if (w.id === 1) {
              if (keys.has('a')) kx -= 1;
              if (keys.has('d')) kx += 1;
              if (keys.has('w')) ky -= 1;
              if (keys.has('s')) ky += 1;
            } else if (w.id === 2) {
              if (keys.has('arrowleft')) kx -= 1;
              if (keys.has('arrowright')) kx += 1;
              if (keys.has('arrowup')) ky -= 1;
              if (keys.has('arrowdown')) ky += 1;
            } else if (w.id === 3) {
              if (keys.has('j')) kx -= 1;
              if (keys.has('l')) kx += 1;
              if (keys.has('i')) ky -= 1;
              if (keys.has('k')) ky += 1;
            } else if (w.id === 4) {
              if (keys.has('f')) kx -= 1;
              if (keys.has('h')) kx += 1;
              if (keys.has('t')) ky -= 1;
              if (keys.has('g')) ky += 1;
            }
            const padSteer = padSteerRef.current[w.id] ?? { x: 0, y: 0 };
            steerX = Math.abs(kx) > 0 ? kx : padSteer.x;
            steerY = Math.abs(ky) > 0 ? ky : padSteer.y;

            if (padLungeQueueRef.current[w.id]) {
              padLungeQueueRef.current[w.id] = false;
              triggerLunge(w, overdrive);
            }
          }

          const mag = Math.hypot(steerX, steerY);
          if (mag > 0.12 && w.lungeTimer <= 0) {
            const nx = steerX / Math.max(1, mag);
            const ny = steerY / Math.max(1, mag);
            const moveAccel = w.stunTimer > 0 ? 550 : 1450;
            w.vx += nx * moveAccel * dt;
            w.vy += ny * moveAccel * dt;
            w.facing = Math.atan2(ny, nx);
            w.gaitPhase += dt * 13;
          } else if (w.lungeTimer <= 0) {
            // Subtle auto-face nearest rival when stationary for crisp tap-only lunges
            const nearest = wrestlers
              .filter((o) => o.id !== w.id && o.outTimer <= 0 && !isTeammate(w, o))
              .sort((a, b) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(b.x - w.x, b.y - w.y))[0];
            if (nearest) {
              w.facing = Math.atan2(nearest.y - w.y, nearest.x - w.x);
            }
          }

          w.x += w.vx * dt;
          w.y += w.vy * dt;
          const damp = w.lungeTimer > 0 ? 0.96 : 0.87;
          w.vx *= damp;
          w.vy *= damp;

          // Gold Championship Belt pickup
          if (belt.active && Math.hypot(w.x - belt.x, w.y - belt.y) < w.radius + 20) {
            belt.active = false;
            w.champBeltTimer = 6.5;
            w.score += 15;
            spawnBurst(belt.x, belt.y, '#FDE047', 22);
            callouts.push({
              x: w.x,
              y: w.y - 38,
              text: 'GOLD BELT POWER!',
              color: '#FDE047',
              life: 1.0,
            });
            soundEngine.playTrophy();
          }

          // Check Ring Ropes: Elastic Save vs Over-the-Top KO!
          const hitLeft = w.x - w.radius < RING_L;
          const hitRight = w.x + w.radius > RING_R;
          const hitTop = w.y - w.radius < RING_T;
          const hitBottom = w.y + w.radius > RING_B;

          if (hitLeft || hitRight || hitTop || hitBottom) {
            const impactSpeed = Math.hypot(w.vx, w.vy);
            const knockedOver = w.stunTimer > 0 && impactSpeed > 235 && w.invulnTimer <= 0;

            if (knockedOver) {
              w.outTimer = 1.25;
              if (hitLeft) ropeFlex.left = 26;
              if (hitRight) ropeFlex.right = 26;
              if (hitTop) ropeFlex.top = 26;
              if (hitBottom) ropeFlex.bottom = 26;

              const killer = wrestlers.find((k) => k.id === w.lastHitBy);
              if (killer && !isTeammate(killer, w)) {
                const koPts = overdrive ? 60 : 30;
                killer.kos += 1;
                killer.score += koPts;
                callouts.push({
                  x: w.x,
                  y: w.y - 32,
                  text: `RING-OUT KO +${koPts}!`,
                  color: killer.color,
                  life: 1.1,
                });
              }
              cameraFlashes.push(
                { x: 65, y: 95 + Math.random() * 400, life: 0.25 },
                { x: ARENA_W - 65, y: 95 + Math.random() * 400, life: 0.25 }
              );
              spawnBurst(w.x, w.y, '#FDE047', 24);
              soundEngine.playWrestleSlam(true);
            } else {
              // Elastic Rope Rebound!
              if (hitLeft) {
                w.x = RING_L + w.radius;
                w.vx = Math.abs(w.vx) * 0.85 + 175;
                ropeFlex.left = Math.max(ropeFlex.left, 18);
              }
              if (hitRight) {
                w.x = RING_R - w.radius;
                w.vx = -Math.abs(w.vx) * 0.85 - 175;
                ropeFlex.right = Math.max(ropeFlex.right, 18);
              }
              if (hitTop) {
                w.y = RING_T + w.radius;
                w.vy = Math.abs(w.vy) * 0.85 + 175;
                ropeFlex.top = Math.max(ropeFlex.top, 18);
              }
              if (hitBottom) {
                w.y = RING_B - w.radius;
                w.vy = -Math.abs(w.vy) * 0.85 - 175;
                ropeFlex.bottom = Math.max(ropeFlex.bottom, 18);
              }
              if (w.stunTimer > 0) {
                w.ropeSaves += 1;
                w.score += 5;
                callouts.push({
                  x: w.x,
                  y: w.y - 34,
                  text: 'ROPE SAVE +5!',
                  color: '#38BDF8',
                  life: 0.8,
                });
              }
              soundEngine.playRopeBounce();
            }
          }
        }

        // Body-to-Body Wrestler Collisions & Slams
        for (let i = 0; i < wrestlers.length; i++) {
          const a = wrestlers[i];
          if (a.outTimer > 0) continue;
          for (let j = i + 1; j < wrestlers.length; j++) {
            const b = wrestlers[j];
            if (b.outTimer > 0) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            const minD = a.radius + b.radius;
            if (dist < minD && dist > 0.01) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = minD - dist;
              a.x -= nx * overlap * 0.52;
              a.y -= ny * overlap * 0.52;
              b.x += nx * overlap * 0.52;
              b.y += ny * overlap * 0.52;

              if (isTeammate(a, b)) continue;

              const aPower = (a.lungeTimer > 0 ? 1.85 : 1) * (a.champBeltTimer > 0 ? 1.4 : 1);
              const bPower = (b.lungeTimer > 0 ? 1.85 : 1) * (b.champBeltTimer > 0 ? 1.4 : 1);

              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2;

              if (aPower > bPower + 0.25 && b.invulnTimer <= 0) {
                const kb = 430 * aPower;
                b.vx = nx * kb;
                b.vy = ny * kb;
                b.stunTimer = 0.68;
                b.lastHitBy = a.id;
                b.lastHitTimer = 2.0;
                a.slams += 1;
                a.score += (a.champBeltTimer > 0 ? 10 : 5) * (overdrive ? 2 : 1);
                shockwaves.push({ x: mx, y: my, r: 10, color: a.color, life: 0.35 });
                spawnBurst(mx, my, a.color, 14);
                soundEngine.playWrestleSlam(a.champBeltTimer > 0);
              } else if (bPower > aPower + 0.25 && a.invulnTimer <= 0) {
                const kb = 430 * bPower;
                a.vx = -nx * kb;
                a.vy = -ny * kb;
                a.stunTimer = 0.68;
                a.lastHitBy = b.id;
                a.lastHitTimer = 2.0;
                b.slams += 1;
                b.score += (b.champBeltTimer > 0 ? 10 : 5) * (overdrive ? 2 : 1);
                shockwaves.push({ x: mx, y: my, r: 10, color: b.color, life: 0.35 });
                spawnBurst(mx, my, b.color, 14);
                soundEngine.playWrestleSlam(b.champBeltTimer > 0);
              } else {
                // Even clash rebound
                a.vx -= nx * 210;
                a.vy -= ny * 210;
                b.vx += nx * 210;
                b.vy += ny * 210;
                shockwaves.push({ x: mx, y: my, r: 8, color: '#FFFFFF', life: 0.25 });
                soundEngine.playWrestleSlam(false);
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
        sw.r += 180 * dt;
        sw.life -= dt;
        if (sw.life <= 0) shockwaves.splice(i, 1);
      }
      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        c.y -= 28 * dt;
        c.life -= dt;
        if (c.life <= 0) callouts.splice(i, 1);
      }
      for (let i = cameraFlashes.length - 1; i >= 0; i--) {
        cameraFlashes[i].life -= dt;
        if (cameraFlashes[i].life <= 0) cameraFlashes.splice(i, 1);
      }

      const overdrive = remaining <= 10 && countdownTimer <= 0;
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, {
        top: overdrive ? '#3B0764' : '#1E1B4B',
        mid: '#0F172A',
        bottom: '#020617',
      });
      drawArenaBackground(overdrive, stage);
      drawWrestlingRing(overdrive);
      drawGoldBelt();

      for (const sw of shockwaves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, sw.life * 2.2);
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (const w of wrestlers) drawWrestler(w);

      drawRopesAndPosts();

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const c of callouts) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, c.life * 1.4);
        ctx.font = '900 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 4;
        ctx.strokeText(c.text, c.x, c.y);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }

      if (overdrive && !finished) {
        ctx.save();
        ctx.font = '900 16px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#FDE047';
        ctx.fillText('🏆 SUDDEN OVERDRIVE · 2X KO POINTS! 🏆', ARENA_W / 2, 46);
        ctx.restore();
      }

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
      if (!e.repeat) {
        if (k === ' ') padLungeQueueRef.current[1] = true;
        if (k === 'enter') padLungeQueueRef.current[2] = true;
        if (k === 'u') padLungeQueueRef.current[3] = true;
        if (k === 'r') padLungeQueueRef.current[4] = true;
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
    padLungeQueueRef.current[slotId] = true;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    padSteerRef.current[slotId] = {
      x: Math.max(-1, Math.min(1, (e.clientX - origin.x) / 28)),
      y: Math.max(-1, Math.min(1, (e.clientY - origin.y) / 28)),
    };
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padOriginRef.current[slotId] = null;
    padSteerRef.current[slotId] = { x: 0, y: 0 };
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudWrestlers.find((h) => h.id === slotId);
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
        aria-label={`${slot.label} move and lunge`}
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
          <ShieldAlert className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 font-mono text-[11px] font-extrabold tabular-nums opacity-95">
          {hud.score} pts
        </span>
        <span className="text-[10px] sm:text-[11px] font-bold opacity-90 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          Slam!
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Wrestle"
        subtitle="Drag to move · Tap corner / Space to Slam rivals over the ropes · Grab Gold Belt!"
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
                  : 'border-rose-500/45 bg-[#141824] text-rose-200'
              }`}
            >
              <Timer className="h-3 w-3 text-rose-300" />
              {timeLeft}s
            </span>
            {hudWrestlers.map((w) => (
              <div
                key={w.id}
                className="flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs"
                style={{ borderColor: w.color }}
              >
                <span
                  className={`player-badge-round p${w.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: w.id === 4 ? '#422006' : w.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {w.isAi ? 'AI' : `P${w.id}`}
                </span>
                <span>{w.score}</span>
                {w.champBeltTimer > 0 && <Flame className="h-3 w-3 text-amber-300" />}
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(244,63,94,0.85)]">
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
          gameTitle="Wrestle"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Wrestle"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
