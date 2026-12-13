import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Gem, Hand, ShieldAlert, Sparkles, Timer } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface GlovePlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  darkColor: string;
  baseX: number;
  baseY: number;
  angleToCenter: number;
  reach: number; // 0 = retracted, 1 = pedestal snatch
  recoilVel: number;
  lungingOut: boolean;
  stunTimer: number;
  cooldown: number;
  streak: number;
  score: number;
  snatches: number;
  domeHits: number;
  aiReactTimer: number;
}

type DomeState = 'OPEN' | 'WARNING' | 'CLOSED';
type RelicTier = 'sapphire' | 'emerald' | 'diamond' | 'trap';

interface CenterRelic {
  tier: RelicTier;
  points: number;
  rot: number;
  bob: number;
  claimed: boolean;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatCallout {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
}

const ARENA_W = 720;
const ARENA_H = 720;
const CX = ARENA_W / 2;
const CY = ARENA_H / 2;
const DOME_RADIUS = 136;
const MATCH_DURATION = 35;

export const LightFingersGame: React.FC<ActiveGameProps> = ({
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
  const [countdownText, setCountdownText] = useState('3');
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [domeBadge, setDomeBadge] = useState<DomeState>('CLOSED');
  const [hudPlayers, setHudPlayers] = useState<GlovePlayer[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const lungeReqRef = useRef<Record<number, boolean>>({});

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
    lungeReqRef.current = {};
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const darkColors: Record<number, string> = {
      1: '#991B1B',
      2: '#1E40AF',
      3: '#166534',
      4: '#A16207',
    };

    const total = playerCount === 1 ? 4 : playerCount;
    const cornerAngles: Record<1 | 2 | 3 | 4, number> = {
      1: Math.PI * 0.75,
      2: playerCount === 2 ? -Math.PI * 0.25 : Math.PI * 0.25,
      3: -Math.PI * 0.75,
      4: -Math.PI * 0.25,
    };

    const stageBounds = {
      left: 0,
      top: 0,
      right: ARENA_W,
      bottom: ARENA_H,
      w: ARENA_W,
      h: ARENA_H,
    };

    const getCornerAnchor = (slotId: 1 | 2 | 3 | 4) => {
      const padX = 24;
      const padY = 24;
      if (slotId === 1) return { x: stageBounds.left + padX, y: stageBounds.bottom - padY };
      if (slotId === 2)
        return playerCount === 2
          ? { x: stageBounds.right - padX, y: stageBounds.top + padY }
          : { x: stageBounds.right - padX, y: stageBounds.bottom - padY };
      if (slotId === 3) return { x: stageBounds.left + padX, y: stageBounds.top + padY };
      return { x: stageBounds.right - padX, y: stageBounds.top + padY };
    };

    const handDist = 278;
    const players: GlovePlayer[] = PLAYER_SLOTS.slice(0, total).map((slot) => {
      const isAi = playerCount === 1 && slot.id > 1;
      const ang = cornerAngles[slot.id];
      const bx = CX + Math.cos(ang) * handDist;
      const by = CY + Math.sin(ang) * handDist;
      return {
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        darkColor: darkColors[slot.id],
        baseX: bx,
        baseY: by,
        angleToCenter: ang + Math.PI,
        reach: 0,
        recoilVel: 0,
        lungingOut: false,
        stunTimer: 0,
        cooldown: 0,
        streak: 0,
        score: 0,
        snatches: 0,
        domeHits: 0,
        aiReactTimer: 0.28 + Math.random() * 0.28,
      };
    });

    let domeState: DomeState = 'CLOSED';
    let domeTimer = 1.1;
    let domeLift = 0; // 0 = fully closed down, 1 = wide open
    let domeFlash = 0;
    let frenzyTriggered = false;

    const rollRelic = (): CenterRelic => {
      const r = Math.random();
      const tier: RelicTier =
        r < 0.14 ? 'trap' : r < 0.42 ? 'diamond' : r < 0.74 ? 'emerald' : 'sapphire';
      const points = tier === 'trap' ? -2 : tier === 'diamond' ? 3 : tier === 'emerald' ? 2 : 1;
      return { tier, points, rot: 0, bob: 0, claimed: false };
    };

    let relic: CenterRelic = rollRelic();
    const particles: SparkParticle[] = [];
    const callouts: FloatCallout[] = [];

    const addBurst = (x: number, y: number, color: string, count = 16) => {
      for (let i = 0; i < count && particles.length < 90; i++) {
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.3;
        const s = 80 + Math.random() * 210;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s,
          r: 2.5 + Math.random() * 4,
          color,
          life: 0.42 + Math.random() * 0.28,
          maxLife: 0.7,
        });
      }
    };

    const addCallout = (x: number, y: number, text: string, color: string) => {
      if (callouts.length >= 12) callouts.shift();
      callouts.push({ x, y, vy: -34, text, color, life: 1.0 });
    };

    const syncHud = () => {
      setHudPlayers(players.map((p) => ({ ...p })));
      setDomeBadge(domeState);
    };
    syncHud();
    soundEngine.playCountdownTick(false);

    let countdownRemaining = 2.2;
    let lastCountdown = 3;
    let timeRemaining = MATCH_DURATION;
    let lastSecondTick = MATCH_DURATION;
    let hudSyncTimer = 0;
    let shake = 0;
    let finished = false;
    let rafId = 0;
    let clearCountdownTimeoutId: number | null = null;
    let prevTime = performance.now();

    const triggerSnatch = (p: GlovePlayer) => {
      if (p.cooldown > 0 || p.stunTimer > 0 || p.lungingOut) return;
      p.lungingOut = true;
      p.recoilVel = 7.4;
      p.cooldown = 0.28;
      soundEngine.playDash();
    };

    const drawDiamondRelic = (nowSec: number) => {
      if (relic.claimed) return;
      ctx.save();
      ctx.translate(CX, CY + Math.sin(relic.bob) * 5);

      const glowColors =
        relic.tier === 'trap'
          ? ['rgba(244,63,94,0.72)', '#FDA4AF', '#E11D48', '#4C0519']
          : relic.tier === 'diamond'
            ? ['rgba(56,189,248,0.75)', '#FFFFFF', '#38BDF8', '#1D4ED8']
            : relic.tier === 'emerald'
              ? ['rgba(52,211,153,0.68)', '#ECFDF5', '#10B981', '#047857']
              : ['rgba(192,132,252,0.68)', '#FAF5FF', '#A855F7', '#581C87'];

      const aura = ctx.createRadialGradient(0, 0, 10, 0, 0, 92);
      aura.addColorStop(0, glowColors[0]);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, 92, 0, Math.PI * 2);
      ctx.fill();

      // Rotating light rays
      if (relic.tier !== 'trap') {
        ctx.save();
        ctx.rotate(relic.rot * 0.45);
        for (let r = 0; r < 6; r++) {
          ctx.rotate(Math.PI / 3);
          const rayGrad = ctx.createLinearGradient(0, 0, 106, 0);
          rayGrad.addColorStop(0, 'rgba(255,255,255,0.48)');
          rayGrad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = rayGrad;
          ctx.beginPath();
          ctx.moveTo(0, -4);
          ctx.lineTo(106, -15);
          ctx.lineTo(106, 15);
          ctx.lineTo(0, 4);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      if (relic.tier === 'trap') {
        // Sizzling Crimson Trap Bomb
        const bombGrad = ctx.createRadialGradient(-10, -10, 5, 0, 0, 42);
        bombGrad.addColorStop(0, '#FDA4AF');
        bombGrad.addColorStop(0.45, '#DC2626');
        bombGrad.addColorStop(1, '#18181B');
        ctx.fillStyle = bombGrad;
        ctx.strokeStyle = '#FECDD3';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, 40, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-14, -14);
        ctx.lineTo(14, 14);
        ctx.moveTo(14, -14);
        ctx.lineTo(-14, 14);
        ctx.stroke();
      } else {
        // Brilliant Cut Crown Gem
        const scale = relic.tier === 'diamond' ? 1.52 : 1.32;
        ctx.save();
        ctx.scale(scale, scale);
        ctx.rotate(Math.sin(nowSec * 2.2) * 0.14);

        const bodyGrad = ctx.createLinearGradient(-32, -32, 32, 32);
        bodyGrad.addColorStop(0, glowColors[1]);
        bodyGrad.addColorStop(0.45, glowColors[2]);
        bodyGrad.addColorStop(1, glowColors[3]);
        ctx.fillStyle = bodyGrad;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.8;

        ctx.beginPath();
        ctx.moveTo(-22, -26);
        ctx.lineTo(22, -26);
        ctx.lineTo(36, -6);
        ctx.lineTo(0, 36);
        ctx.lineTo(-36, -6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Facet lines
        ctx.strokeStyle = 'rgba(255,255,255,0.82)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-36, -6);
        ctx.lineTo(36, -6);
        ctx.moveTo(-22, -26);
        ctx.lineTo(-12, -6);
        ctx.lineTo(0, 36);
        ctx.moveTo(22, -26);
        ctx.lineTo(12, -6);
        ctx.lineTo(0, 36);
        ctx.moveTo(-12, -6);
        ctx.lineTo(0, -26);
        ctx.lineTo(12, -6);
        ctx.stroke();

        ctx.restore();
      }

      // Floating Value Tag
      ctx.font = '900 18px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = relic.tier === 'trap' ? '#FDA4AF' : '#FEF08A';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.5;
      const lbl =
        relic.tier === 'trap'
          ? 'TRAP -2!'
          : `${relic.tier === 'diamond' ? '+3 DIAMOND' : relic.tier === 'emerald' ? '+2 EMERALD' : '+1 GEM'}`;
      ctx.strokeText(lbl, 0, -68);
      ctx.fillText(lbl, 0, -68);

      ctx.restore();
    };

    const drawGlassDome = (nowSec: number) => {
      // Closed = solid domed shield over pedestal; Open = raised luminous glass hood
      const shieldRadius = DOME_RADIUS * (1 - domeLift * 0.28);
      const liftY = -domeLift * 46;
      const domeAlpha = domeState === 'CLOSED' ? 0.92 : domeState === 'WARNING' ? 0.72 : 0.24;

      ctx.save();
      ctx.translate(CX, CY + liftY);

      // Motorized Brass & Steel Collar Ring
      const ringRadius = DOME_RADIUS + 6;
      ctx.strokeStyle =
        domeState === 'CLOSED'
          ? '#38BDF8'
          : domeState === 'WARNING'
            ? Math.floor(nowSec * 14) % 2 === 0
              ? '#FACC15'
              : '#FB7185'
            : '#4ADE80';
      ctx.lineWidth = domeState === 'CLOSED' ? 6 : 3.5;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = domeState === 'CLOSED' ? 18 : 10;
      ctx.beginPath();
      ctx.arc(0, 0, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Armored Bolts around Collar
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + nowSec * 0.25;
        ctx.fillStyle = '#CBD5E1';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * ringRadius, Math.sin(a) * ringRadius, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Hemispherical Glass Dome Shell
      ctx.globalAlpha = domeAlpha;
      const glassGrad = ctx.createRadialGradient(-28, -34, 8, 0, 0, shieldRadius);
      glassGrad.addColorStop(0, 'rgba(255,255,255,0.68)');
      glassGrad.addColorStop(0.35, 'rgba(125,211,252,0.34)');
      glassGrad.addColorStop(0.85, 'rgba(14,165,233,0.45)');
      glassGrad.addColorStop(1, 'rgba(2,132,199,0.78)');
      ctx.fillStyle = glassGrad;
      ctx.beginPath();
      ctx.arc(0, 0, shieldRadius, 0, Math.PI * 2);
      ctx.fill();

      // Glossy Specular Curved Highlight Arc
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, shieldRadius - 18, -2.55, -1.55);
      ctx.stroke();

      if (domeFlash > 0) {
        ctx.globalAlpha = domeFlash;
        ctx.strokeStyle = '#BAE6FD';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(0, 0, shieldRadius + 4, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      // Status Pill below Pedestal
      ctx.save();
      ctx.font = '900 17px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle =
        domeState === 'OPEN'
          ? '#4ADE80'
          : domeState === 'WARNING'
            ? '#FDE047'
            : '#7DD3FC';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4.5;
      const msg =
        domeState === 'OPEN'
          ? 'DOME OPEN · SNATCH NOW!'
          : domeState === 'WARNING'
            ? 'LOCKING DOWN!'
            : 'SHIELD LOCKED · WAIT!';
      ctx.strokeText(msg, CX, CY + DOME_RADIUS + 42);
      ctx.fillText(msg, CX, CY + DOME_RADIUS + 42);
      ctx.restore();
    };

    const drawGlovedHand = (p: GlovePlayer) => {
      const origin = getCornerAnchor(p.id);
      const dxCorner = origin.x - CX;
      const dyCorner = origin.y - CY;
      const cornerDist = Math.max(200, Math.hypot(dxCorner, dyCorner));
      const angFromCenter = Math.atan2(dyCorner, dxCorner);
      p.angleToCenter = angFromCenter + Math.PI;

      // Poise the big hand well inside the arena clear of corner HUD buttons
      const poiseDist = Math.min(cornerDist * 0.66, DOME_RADIUS + 148);
      const poisedX = CX + Math.cos(angFromCenter) * poiseDist;
      const poisedY = CY + Math.sin(angFromCenter) * poiseDist;
      const targetX = CX + Math.cos(angFromCenter) * 30;
      const targetY = CY + Math.sin(angFromCenter) * 30;

      const recoilShake = p.stunTimer > 0 ? Math.sin(performance.now() * 0.055 + p.id) * 10 : 0;
      const perpX = -Math.sin(p.angleToCenter);
      const perpY = Math.cos(p.angleToCenter);

      const hx = poisedX + (targetX - poisedX) * p.reach + perpX * recoilShake;
      const hy = poisedY + (targetY - poisedY) * p.reach + perpY * recoilShake;
      p.baseX = poisedX;
      p.baseY = poisedY;

      // Sculpted Tapered Forearm Sleeve extending smoothly from corner
      const armStartX = origin.x - Math.cos(p.angleToCenter) * 40;
      const armStartY = origin.y - Math.sin(p.angleToCenter) * 40;
      const totalArmLen = Math.hypot(hx - armStartX, hy - armStartY);

      ctx.save();
      ctx.translate(armStartX, armStartY);
      ctx.rotate(p.angleToCenter);

      // Organic curved sleeve shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.quadraticCurveTo(totalArmLen * 0.55, -24, totalArmLen, -13);
      ctx.quadraticCurveTo(totalArmLen + 10, 4, totalArmLen, 21);
      ctx.quadraticCurveTo(totalArmLen * 0.55, 32, 0, 36);
      ctx.closePath();
      ctx.fill();

      // Thick-outlined tapered sleeve with elbow crease taper
      const sleeveGrad = ctx.createLinearGradient(0, -28, 0, 28);
      sleeveGrad.addColorStop(0, '#FFFFFF');
      sleeveGrad.addColorStop(0.2, p.color);
      sleeveGrad.addColorStop(0.75, p.darkColor);
      sleeveGrad.addColorStop(1, '#090D16');
      ctx.fillStyle = sleeveGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(0, -32);
      ctx.quadraticCurveTo(totalArmLen * 0.55, -26, totalArmLen - 4, -17);
      ctx.quadraticCurveTo(totalArmLen + 10, 0, totalArmLen - 4, 17);
      ctx.quadraticCurveTo(totalArmLen * 0.55, 26, 0, 32);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Tapered glossy sleeve highlight curve
      ctx.strokeStyle = 'rgba(255,255,255,0.34)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(18, -16);
      ctx.quadraticCurveTo(totalArmLen * 0.55, -12, Math.max(24, totalArmLen - 16), -8);
      ctx.stroke();
      ctx.restore();

      // Huge Bold Thick-Outlined Thief Glove (+X points toward center diamond)
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(p.angleToCenter);
      ctx.scale(2.05, 2.05);

      if (p.stunTimer > 0 && Math.floor(performance.now() * 0.024) % 2 === 0) {
        ctx.globalAlpha = 0.72;
      }

      // Drop Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.48)';
      ctx.beginPath();
      ctx.ellipse(4, 6, 26, 20, 0, 0, Math.PI * 2);
      ctx.fill();

      // Flared Sculpted Wristband Cuff
      const cuffGrad = ctx.createLinearGradient(-24, -18, -8, 18);
      cuffGrad.addColorStop(0, '#FFFFFF');
      cuffGrad.addColorStop(0.32, p.color);
      cuffGrad.addColorStop(1, p.darkColor);
      ctx.fillStyle = cuffGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-24, -17);
      ctx.quadraticCurveTo(-15, -19, -8, -14);
      ctx.quadraticCurveTo(-5, 0, -8, 14);
      ctx.quadraticCurveTo(-15, 19, -24, 17);
      ctx.quadraticCurveTo(-27, 0, -24, -17);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bold Shaded White Glove Palm + Expressive Fingers
      const gloveGrad = ctx.createRadialGradient(2, -5, 3, 6, 0, 28);
      gloveGrad.addColorStop(0, '#FFFFFF');
      gloveGrad.addColorStop(0.55, '#F1F5F9');
      gloveGrad.addColorStop(1, '#94A3B8');
      ctx.fillStyle = gloveGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.5;

      // Sculpted Palm
      ctx.beginPath();
      ctx.moveTo(-10, -13);
      ctx.quadraticCurveTo(2, -17, 13, -13);
      ctx.quadraticCurveTo(17, 0, 13, 13);
      ctx.quadraticCurveTo(2, 17, -10, 13);
      ctx.quadraticCurveTo(-13, 0, -10, -13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 4 Curved Grabbing Fingers + Opposable Thumb
      const fingerSpread = p.lungingOut ? 1.18 : 0.96;
      [-10.5, -3.5, 3.5, 10.5].forEach((fy, idx) => {
        const len = idx === 1 || idx === 2 ? 19.5 : 15.5;
        const y0 = fy * fingerSpread;
        ctx.beginPath();
        ctx.moveTo(9, y0 - 3.1);
        ctx.quadraticCurveTo(9 + len * 0.65, y0 - 3.6, 9 + len, y0 - 1.2);
        ctx.quadraticCurveTo(9 + len + 2.5, y0, 9 + len, y0 + 1.2);
        ctx.quadraticCurveTo(9 + len * 0.65, y0 + 3.6, 9, y0 + 3.1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      });

      // Chunky Opposable Thumb
      ctx.save();
      ctx.translate(4, 15);
      ctx.rotate(0.55);
      ctx.beginPath();
      ctx.moveTo(-1, -3.5);
      ctx.quadraticCurveTo(8, -4.4, 15, -2.2);
      ctx.quadraticCurveTo(17.5, 0, 15, 2.2);
      ctx.quadraticCurveTo(8, 4.4, -1, 3.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Player Color Diamond Knuckle Crest Badge
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(1, -10);
      ctx.lineTo(6.5, 0);
      ctx.lineTo(1, 10);
      ctx.lineTo(-4.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();

      // Crisp Player Tag next to Glove
      ctx.save();
      ctx.font = '900 15px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = p.stunTimer > 0 ? '#FB7185' : '#FFFFFF';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      const lbl = p.stunTimer > 0 ? 'RECOIL!' : `${p.isAi ? 'AI' : `P${p.id}`}: ${p.score}`;
      const ly = poisedY + (poisedY > CY ? 62 : -52);
      ctx.strokeText(lbl, poisedX, ly);
      ctx.fillText(lbl, poisedX, ly);
      ctx.restore();
    };

    const renderScene = (nowSec: number) => {
      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#090518');
      stageBounds.left = stage.visibleLeft;
      stageBounds.top = stage.visibleTop;
      stageBounds.right = stage.visibleRight;
      stageBounds.bottom = stage.visibleBottom;
      stageBounds.w = stage.visibleW;
      stageBounds.h = stage.visibleH;

      ctx.save();
      if (shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      // Full-Bleed Velvet Vault Floor
      const bgRadius = Math.max(stage.visibleW, stage.visibleH) * 0.72;
      const bg = ctx.createRadialGradient(CX, CY, 48, CX, CY, bgRadius);
      bg.addColorStop(0, '#4C1D95');
      bg.addColorStop(0.5, '#22104B');
      bg.addColorStop(1, '#090518');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleBottom);
      ctx.lineTo(stage.visibleLeft, stage.visibleBottom);
      ctx.closePath();
      ctx.fill();

      // Museum Diamond Parquet Floor Grid across entire viewport
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.08)';
      ctx.lineWidth = 2;
      const tileStep = 84;
      for (let gx = Math.floor(stage.visibleLeft / tileStep) * tileStep; gx <= stage.visibleRight; gx += tileStep) {
        ctx.beginPath();
        ctx.moveTo(gx, stage.visibleTop);
        ctx.lineTo(gx, stage.visibleBottom);
        ctx.stroke();
      }
      for (let gy = Math.floor(stage.visibleTop / tileStep) * tileStep; gy <= stage.visibleBottom; gy += tileStep) {
        ctx.beginPath();
        ctx.moveTo(stage.visibleLeft, gy);
        ctx.lineTo(stage.visibleRight, gy);
        ctx.stroke();
      }

      // 4-Corner Sweeping Security Spotlight Cones converging on Pedestal
      players.forEach((p) => {
        const anchor = getCornerAnchor(p.id);
        const coneGrad = ctx.createLinearGradient(anchor.x, anchor.y, CX, CY);
        coneGrad.addColorStop(0, `${p.color}38`);
        coneGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = coneGrad;
        const ang = Math.atan2(CY - anchor.y, CX - anchor.x);
        const px = -Math.sin(ang);
        const py = Math.cos(ang);
        ctx.beginPath();
        ctx.moveTo(anchor.x + px * 26, anchor.y + py * 26);
        ctx.lineTo(CX + px * 110, CY + py * 110);
        ctx.lineTo(CX - px * 110, CY - py * 110);
        ctx.lineTo(anchor.x - px * 26, anchor.y - py * 26);
        ctx.closePath();
        ctx.fill();
      });

      // Gold Vault Perimeter Frame inset around visible screen
      ctx.strokeStyle = domeState === 'OPEN' ? 'rgba(74, 222, 128, 0.35)' : 'rgba(250, 204, 21, 0.28)';
      ctx.lineWidth = 5;
      const fx = stage.visibleLeft + 10;
      const fy = stage.visibleTop + 10;
      const fw = stage.visibleW - 20;
      const fh = stage.visibleH - 20;
      const fr = 24;
      ctx.beginPath();
      ctx.moveTo(fx + fr, fy);
      ctx.lineTo(fx + fw - fr, fy);
      ctx.quadraticCurveTo(fx + fw, fy, fx + fw, fy + fr);
      ctx.lineTo(fx + fw, fy + fh - fr);
      ctx.quadraticCurveTo(fx + fw, fy + fh, fx + fw - fr, fy + fh);
      ctx.lineTo(fx + fr, fy + fh);
      ctx.quadraticCurveTo(fx, fy + fh, fx, fy + fh - fr);
      ctx.lineTo(fx, fy + fr);
      ctx.quadraticCurveTo(fx, fy, fx + fr, fy);
      ctx.closePath();
      ctx.stroke();

      // Overhead Spotlight Halo onto Center Pedestal
      const spotGrad = ctx.createRadialGradient(CX, CY, 24, CX, CY, 310);
      spotGrad.addColorStop(
        0,
        domeState === 'OPEN'
          ? 'rgba(167, 243, 208, 0.42)'
          : domeState === 'WARNING'
            ? 'rgba(253, 224, 71, 0.32)'
            : 'rgba(125, 211, 252, 0.28)'
      );
      spotGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = spotGrad;
      ctx.beginPath();
      ctx.arc(CX, CY, 310, 0, Math.PI * 2);
      ctx.fill();

      // Ornate Royal Velvet Pedestal Plinth
      const plinthGrad = ctx.createRadialGradient(CX - 22, CY - 22, 16, CX, CY, DOME_RADIUS + 34);
      plinthGrad.addColorStop(0, '#5B21B6');
      plinthGrad.addColorStop(0.6, '#1E1B4B');
      plinthGrad.addColorStop(1, '#090D16');
      ctx.fillStyle = plinthGrad;
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.arc(CX, CY, DOME_RADIUS + 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Velvet Cushion Pad
      const velvet = ctx.createRadialGradient(CX, CY, 12, CX, CY, DOME_RADIUS - 12);
      velvet.addColorStop(0, '#7C3AED');
      velvet.addColorStop(1, '#2E1065');
      ctx.fillStyle = velvet;
      ctx.beginPath();
      ctx.arc(CX, CY, DOME_RADIUS - 12, 0, Math.PI * 2);
      ctx.fill();

      // Draw Center Diamond / Relic
      drawDiamondRelic(nowSec);

      // Draw Huge Gloved Hands & Long Arms reaching toward center
      players.forEach((p) => drawGlovedHand(p));

      // Draw Motorized Glass Dome Shield over Pedestal
      drawGlassDome(nowSec);

      particles.forEach((pt) => {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      callouts.forEach((b) => {
        ctx.save();
        ctx.globalAlpha = Math.min(1, b.life * 1.4);
        ctx.font = '900 20px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = 'rgba(2,6,23,0.9)';
        ctx.lineWidth = 4.5;
        ctx.strokeText(b.text, b.x, b.y);
        ctx.fillStyle = b.color;
        ctx.fillText(b.text, b.x, b.y);
        ctx.restore();
      });

      ctx.restore();
      endFullStage(ctx);
    };

    const finalizeMatch = () => {
      if (finished) return;
      finished = true;

      if (selectedMode === '2v2') {
        const teamA = players
          .filter((p) => p.id === 1 || p.id === 3)
          .reduce((acc, p) => acc + p.score, 0);
        const teamB = players
          .filter((p) => p.id === 2 || p.id === 4)
          .reduce((acc, p) => acc + p.score, 0);
        const teamAWins = teamA > teamB;
        const tie = teamA === teamB;
        const winningHumanIds = tie
          ? players.filter((p) => !p.isAi).map((p) => p.id)
          : players
              .filter((p) => !p.isAi && (teamAWins ? p.id === 1 || p.id === 3 : p.id === 2 || p.id === 4))
              .map((p) => p.id);

        const matchRes: MatchResult = {
          headline: tie ? 'Diamond Dome Tie!' : teamAWins ? 'Team P1 & P3 Snatched the Crown!' : 'Team P2 & P4 Snatched the Crown!',
          subline: `Team A: ${teamA} pts · Team B: ${teamB} pts`,
          highlights: players.map((p) => `${p.name}: ${p.snatches} gems · ${p.domeHits} shield hits`),
          winningHumanIds,
          entries: players.map((p) => ({
            slotId: p.id,
            name: p.name,
            isAi: p.isAi,
            colorHex: p.color,
            scoreLabel: `${p.score} pts`,
            numericScore: p.score,
            isWinner: tie ? true : teamAWins ? p.id === 1 || p.id === 3 : p.id === 2 || p.id === 4,
          })),
        };
        soundEngine.playVictory();
        setResult(matchRes);
        onMatchComplete(matchRes);
        return;
      }

      const sorted = [...players].sort((a, b) => b.score - a.score);
      const topScore = sorted[0]?.score ?? 0;
      const winners = sorted.filter((p) => p.score === topScore);
      const tie = winners.length > 1;
      const winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);

      const matchRes: MatchResult = {
        headline: tie ? 'Vault Heist Tie!' : `${winners[0].name} Owns the Diamond!`,
        subline: tie
          ? `${winners.map((w) => w.name).join(' & ')} tied at ${topScore} pts!`
          : `Snatched ${winners[0].snatches} jewels cleanly for ${topScore} pts!`,
        highlights: sorted.map((p) => `${p.name}: ${p.score} pts (${p.snatches} snatches)`),
        winningHumanIds,
        entries: sorted.map((p) => ({
          slotId: p.id,
          name: p.name,
          isAi: p.isAi,
          colorHex: p.color,
          scoreLabel: `${p.score} pts`,
          numericScore: p.score,
          isWinner: p.score === topScore,
        })),
      };
      soundEngine.playVictory();
      setResult(matchRes);
      onMatchComplete(matchRes);
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - prevTime) / 1000);
      prevTime = now;
      const nowSec = now / 1000;

      if (!isPausedRef.current && !finished) {
        if (countdownRemaining > 0) {
          countdownRemaining -= dt;
          const ceil = Math.ceil(countdownRemaining);
          if (ceil !== lastCountdown && ceil > 0) {
            lastCountdown = ceil;
            setCountdownText(String(ceil));
            soundEngine.playCountdownTick(false);
          }
          if (countdownRemaining <= 0) {
            setCountdownText('SNATCH!');
            soundEngine.playCountdownTick(true);
            clearCountdownTimeoutId = window.setTimeout(() => setCountdownText(''), 550);
          }
        } else {
          timeRemaining = Math.max(0, timeRemaining - dt);
          const isFinalTen = timeRemaining <= 10;
          const ceilSec = Math.ceil(timeRemaining);
          if (ceilSec !== lastSecondTick) {
            lastSecondTick = ceilSec;
            setTimeLeft(ceilSec);
            if (ceilSec <= 5 && ceilSec > 0) soundEngine.playCountdownTick(false);
          }

          if (isFinalTen && !frenzyTriggered) {
            frenzyTriggered = true;
            soundEngine.playFrenzyAlert();
            addCallout(CX, CY - 135, 'FINAL 10s · 2X DIAMOND RUSH!', '#FDE047');
          }

          // Glass Dome Cycle: CLOSED -> OPEN -> WARNING -> CLOSED
          domeTimer -= dt;
          if (domeTimer <= 0) {
            if (domeState === 'CLOSED') {
              domeState = 'OPEN';
              domeTimer = isFinalTen ? 1.45 + Math.random() * 0.7 : 1.7 + Math.random() * 1.1;
              if (relic.claimed) relic = rollRelic();
              soundEngine.playDomeSnap(false);
            } else if (domeState === 'OPEN') {
              domeState = 'WARNING';
              domeTimer = 0.55;
              soundEngine.playHazardWarn();
            } else {
              domeState = 'CLOSED';
              domeTimer = isFinalTen ? 0.75 + Math.random() * 0.65 : 1.0 + Math.random() * 1.0;
              relic = rollRelic();
              soundEngine.playDomeSnap(true);
            }
          }

          const targetLift = domeState === 'OPEN' ? 1 : domeState === 'WARNING' ? 0.45 : 0;
          domeLift += (targetLift - domeLift) * Math.min(1, dt * 16);
          domeFlash = Math.max(0, domeFlash - dt * 3);
          relic.rot += dt * 1.9;
          relic.bob += dt * 4.5;

          for (const p of players) {
            p.cooldown = Math.max(0, p.cooldown - dt);
            p.stunTimer = Math.max(0, p.stunTimer - dt);

            if (p.isAi) {
              if (domeState === 'OPEN' && !relic.claimed && relic.tier !== 'trap' && p.stunTimer <= 0) {
                p.aiReactTimer -= dt;
                if (p.aiReactTimer <= 0) {
                  triggerSnatch(p);
                  p.aiReactTimer = 0.22 + Math.random() * 0.28;
                }
              } else if (domeState === 'CLOSED' && p.stunTimer <= 0 && Math.random() < dt * 0.12) {
                // Occasional AI bait slip
                triggerSnatch(p);
              }
            } else if (lungeReqRef.current[p.id]) {
              lungeReqRef.current[p.id] = false;
              triggerSnatch(p);
            }

            if (p.lungingOut || p.reach > 0) {
              p.reach += p.recoilVel * dt;
              if (p.reach >= 1) {
                p.reach = 1;
                p.recoilVel = -6.8;

                // Evaluate impact at center dome/pedestal!
                if (domeState === 'CLOSED') {
                  p.score = Math.max(0, p.score - 1);
                  p.streak = 0;
                  p.stunTimer = 1.05;
                  p.domeHits += 1;
                  domeFlash = 1;
                  shake = 10;
                  soundEngine.playDomeSnap(true);
                  addBurst(CX, CY, '#38BDF8', 16);
                  addCallout(CX, CY - 75, `${p.isAi ? 'AI' : `P${p.id}`} BONK! -1`, '#7DD3FC');
                } else if (!relic.claimed) {
                  relic.claimed = true;
                  if (relic.tier === 'trap') {
                    p.score = Math.max(0, p.score - 2);
                    p.streak = 0;
                    p.stunTimer = 1.1;
                    shake = 12;
                    soundEngine.playBombHit();
                    addBurst(CX, CY, '#FB7185', 22);
                    addCallout(CX, CY - 75, `${p.isAi ? 'AI' : `P${p.id}`} TRAP! -2`, '#FB7185');
                  } else {
                    p.streak += 1;
                    p.snatches += 1;
                    const streakBonus = p.streak >= 2 ? 1 : 0;
                    const pts = (relic.points + streakBonus) * (isFinalTen ? 2 : 1);
                    p.score += pts;
                    shake = 5;
                    soundEngine.playOrbEat(relic.tier === 'diamond' ? 'mega' : 'gold');
                    addBurst(CX, CY, '#FDE047', 20);
                    addCallout(
                      CX,
                      CY - 75,
                      `${p.isAi ? 'AI' : `P${p.id}`} +${pts}${p.streak >= 2 ? ' STREAK!' : '!'}`,
                      '#FDE047'
                    );
                  }
                  // Short pause then cycle shield closed for next gem
                  domeState = 'CLOSED';
                  domeTimer = isFinalTen ? 0.65 : 0.85;
                }
              } else if (p.reach <= 0) {
                p.reach = 0;
                p.recoilVel = 0;
                p.lungingOut = false;
              }
            }
          }

          hudSyncTimer += dt;
          if (hudSyncTimer >= 0.1) {
            hudSyncTimer = 0;
            setTimeLeft(Math.ceil(timeRemaining));
            syncHud();
          }

          if (timeRemaining <= 0) {
            setTimeLeft(0);
            syncHud();
            finalizeMatch();
          }
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.life -= dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }
      for (let i = callouts.length - 1; i >= 0; i--) {
        const b = callouts[i];
        b.life -= dt;
        b.y += b.vy * dt;
        if (b.life <= 0) callouts.splice(i, 1);
      }
      shake *= Math.pow(0.02, dt);

      renderScene(nowSec);
      if (!finished) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (clearCountdownTimeoutId !== null) window.clearTimeout(clearCountdownTimeoutId);
    };
  }, [matchSeed, onMatchComplete, playerCount, selectedMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'escape' || k === 'p') {
        togglePause();
        return;
      }
      if (k === ' ' || k.startsWith('arrow')) e.preventDefault();
      if (isPausedRef.current) return;

      if (['w', 'a', 's', 'd', ' '].includes(k)) {
        lungeReqRef.current[1] = true;
      } else if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'enter'].includes(k) && playerCount >= 2) {
        lungeReqRef.current[2] = true;
      } else if (['i', 'j', 'k', 'l', 'u'].includes(k) && playerCount >= 3) {
        lungeReqRef.current[3] = true;
      } else if (['t', 'f', 'g', 'h', 'r'].includes(k) && playerCount === 4) {
        lungeReqRef.current[4] = true;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playerCount, togglePause]);

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudPlayers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          soundEngine.unlockNow();
          lungeReqRef.current[slotId] = true;
          setPressedPads((prev) => ({ ...prev, [slotId]: true }));
        }}
        onPointerUp={() => setPressedPads((prev) => ({ ...prev, [slotId]: false }))}
        onPointerCancel={() => setPressedPads((prev) => ({ ...prev, [slotId]: false }))}
        aria-label={`${slot.label} snatch diamond`}
        style={{
          ...(pressed
            ? {
                borderColor: '#FDE047',
                boxShadow: `0 0 36px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          opacity: hud.stunTimer > 0 ? 0.55 : 1,
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="flex items-center gap-1 text-sm sm:text-base">
          <Gem className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <div className="font-mono text-xs tabular-nums font-extrabold opacity-95">
          {hud.score} pts
        </div>
        <span className="inline-flex items-center gap-0.5 text-[10px] sm:text-[11px] font-bold opacity-90">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {hud.stunTimer > 0 ? 'Stun!' : 'Grab!'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Light Fingers"
        subtitle="Snatch the spotlighted Diamond when the Glass Dome opens · Recoil if locked!"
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
                  : 'border-violet-400/50 bg-[#141824] text-violet-200'
              }`}
            >
              <Timer className="h-3 w-3 text-violet-300" />
              {timeLeft}s
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-display text-[11px] font-extrabold ${
                domeBadge === 'OPEN'
                  ? 'border-emerald-400 bg-emerald-950 text-emerald-300'
                  : domeBadge === 'WARNING'
                    ? 'border-amber-400 bg-amber-950 text-amber-300'
                    : 'border-sky-400/60 bg-slate-900 text-sky-300'
              }`}
            >
              {domeBadge === 'CLOSED' ? (
                <ShieldAlert className="h-3 w-3" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              {domeBadge}
            </span>
          </div>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={() => {
            if (playerCount === 1) {
              soundEngine.unlockNow();
              lungeReqRef.current[1] = true;
            }
          }}
          className="block h-full w-full"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-violet-200 drop-shadow-[0_6px_28px_rgba(139,92,246,0.85)]">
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
          gameTitle="Light Fingers"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Light Fingers"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
