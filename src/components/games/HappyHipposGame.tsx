import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PLAYER_SLOTS } from '../../data/games';
import { multiplayerService } from '../../services/multiplayer';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

interface HippoPlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  baseX: number;
  baseY: number;
  angleToCenter: number;
  lunge: number;
  lungeVel: number;
  jawOpen: number;
  score: number;
  cooldown: number;
  aiTimer: number;
}

interface LagoonOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tier: 'pearl' | 'gold' | 'bomb';
  points: number;
  radius: number;
  bobPhase: number;
}

interface PopParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  size: number;
}

interface FloatingScore {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const LOGICAL_SIZE = 720;
const CENTER = LOGICAL_SIZE / 2;
const POND_RADIUS = 264;
const MATCH_DURATION = 25;

export const HappyHipposGame: React.FC<ActiveGameProps> = ({
  playerCount,
  soundEnabled,
  onToggleSound,
  onExitLobby,
  onSurpriseNextGame,
  onMatchComplete,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [matchSeed, setMatchSeed] = useState(0);
  const [timeLeft, setTimeLeft] = useState(MATCH_DURATION);
  const [countdownText, setCountdownText] = useState('3');
  const [scores, setScores] = useState<Array<{ id: 1 | 2 | 3 | 4; score: number; isAi: boolean; color: string }>>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const chompReqRef = useRef<Record<number, boolean>>({});

  // The host's result is authoritative in online matches. Apply it locally so
  // the Guest sees the same winner/loser overlay and can wait for Host rematch.
  useEffect(() => {
    return multiplayerService.subscribeEvents((event) => {
      if (event.type !== 'match:complete') return;
      resultRef.current = event.result;
      setResult(event.result);
      setTimeLeft(0);
      setIsPaused(false);
      isPausedRef.current = false;
    });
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
    setTimeLeft(MATCH_DURATION);
    setCountdownText('3');
    chompReqRef.current = {};
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const totalParticipants = playerCount === 1 ? 4 : playerCount;
    const cornerAngles: Record<1 | 2 | 3 | 4, number> = {
      1: Math.PI * 0.75,
      2: playerCount === 2 ? -Math.PI * 0.25 : Math.PI * 0.25,
      3: -Math.PI * 0.75,
      4: -Math.PI * 0.25,
    };

    const stageBounds = {
      left: 0,
      top: 0,
      right: LOGICAL_SIZE,
      bottom: LOGICAL_SIZE,
      w: LOGICAL_SIZE,
      h: LOGICAL_SIZE,
      pondRx: 300,
      pondRy: 300,
    };

    const getCornerCoords = (slotId: 1 | 2 | 3 | 4) => {
      const ang = cornerAngles[slotId];
      return {
        x: CENTER + Math.cos(ang) * (stageBounds.pondRx * 0.94),
        y: CENTER + Math.sin(ang) * (stageBounds.pondRy * 0.94),
      };
    };

    const hippos: HippoPlayer[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const ang = cornerAngles[slot.id];
      const dist = POND_RADIUS + 24;
      hippos.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        baseX: CENTER + Math.cos(ang) * dist,
        baseY: CENTER + Math.sin(ang) * dist,
        angleToCenter: ang + Math.PI,
        lunge: 0,
        lungeVel: 0,
        jawOpen: 0,
        score: 0,
        cooldown: 0,
        aiTimer: 0.4 + Math.random() * 0.5,
      });
    }

    setScores(hippos.map((h) => ({ id: h.id, score: 0, isAi: h.isAi, color: h.color })));

    const orbs: LagoonOrb[] = [];
    const pops: PopParticle[] = [];
    const floatTexts: FloatingScore[] = [];

    const spawnOrb = () => {
      const bombCount = orbs.filter((o) => o.tier === 'bomb').length;
      const roll = Math.random();
      const tier: 'pearl' | 'gold' | 'bomb' =
        bombCount < 3 && roll > 0.84
          ? 'bomb'
          : roll > 0.56
            ? 'gold'
            : 'pearl';
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random());
      orbs.push({
        x: CENTER + Math.cos(ang) * rad * stageBounds.pondRx * 0.46,
        y: CENTER + Math.sin(ang) * rad * stageBounds.pondRy * 0.46,
        vx: (Math.random() - 0.5) * 95,
        vy: (Math.random() - 0.5) * 95,
        tier,
        points: tier === 'bomb' ? -3 : tier === 'gold' ? 3 : 1,
        radius: tier === 'bomb' ? 18 : tier === 'gold' ? 17 : 13,
        bobPhase: Math.random() * Math.PI * 2,
      });
    };

    for (let i = 0; i < 16; i++) spawnOrb();

    let remaining = MATCH_DURATION;
    let countdown = 2.4;
    let lastCountInt = 3;
    let lastSecondTick = MATCH_DURATION;
    let ripplePhase = 0;
    let frenzyStarted = false;
    let shake = 0;
    let finished = false;
    let rafId = 0;
    let countdownTimeoutId: number | null = null;
    let lastTime = performance.now();

    soundEngine.playCountdownTick(false);

    const triggerLunge = (h: HippoPlayer) => {
      if (h.cooldown > 0) return;
      h.cooldown = 0.28;
      h.lungeVel = 6.8;
      h.jawOpen = 1;
      soundEngine.playChomp();
    };

    const drawHippo = (h: HippoPlayer) => {
      const lungeSpan = Math.max(155, Math.hypot(CENTER - h.baseX, CENTER - h.baseY) * 0.72);
      const extendDist = h.lunge * lungeSpan;
      const hx = h.baseX + Math.cos(h.angleToCenter) * extendDist;
      const hy = h.baseY + Math.sin(h.angleToCenter) * extendDist;

      // Chunky Shaded Hippo Shoulders / Torso anchored on the Lagoon Edge
      ctx.save();
      ctx.translate(h.baseX, h.baseY);
      ctx.rotate(h.angleToCenter);
      const torsoGrad = ctx.createRadialGradient(-16, -10, 8, -14, 0, 72);
      torsoGrad.addColorStop(0, '#FFFFFF');
      torsoGrad.addColorStop(0.28, h.color);
      torsoGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = torsoGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.ellipse(-16, 0, 56, 62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Tapered Stretchy Muscular Neck Bridge
      const neckLen = Math.hypot(hx - h.baseX, hy - h.baseY);
      if (neckLen > 4) {
        ctx.save();
        ctx.translate(h.baseX, h.baseY);
        ctx.rotate(h.angleToCenter);
        const neckGrad = ctx.createLinearGradient(0, -36, 0, 36);
        neckGrad.addColorStop(0, '#FFFFFF');
        neckGrad.addColorStop(0.24, h.color);
        neckGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = neckGrad;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(-6, -34);
        ctx.quadraticCurveTo(neckLen * 0.5, -24, neckLen + 8, -26);
        ctx.quadraticCurveTo(neckLen + 16, 0, neckLen + 8, 26);
        ctx.quadraticCurveTo(neckLen * 0.5, 24, -6, 34);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Huge Expressive Thick-Outlined Hippo Head
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(h.angleToCenter);
      ctx.scale(2.15, 2.15);

      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.ellipse(2, 6, 38, 32, 0, 0, Math.PI * 2);
      ctx.fill();

      const earWobble = Math.sin(ripplePhase * 4 + h.id) * 2.5;
      ctx.fillStyle = h.color;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(-18, -23 + earWobble, 9.5, 0, Math.PI * 2);
      ctx.arc(-18, 23 - earWobble, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Wide Open Chomping Lower Jaw + Gleaming Teeth
      const jawSlide = 12 + h.jawOpen * 22;
      const jawTip = 32 + jawSlide * 0.45;
      ctx.fillStyle = '#FB7185';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(4, -20);
      ctx.quadraticCurveTo(jawTip * 0.68, -23, jawTip, -13);
      ctx.quadraticCurveTo(jawTip + 6, 0, jawTip, 13);
      ctx.quadraticCurveTo(jawTip * 0.68, 23, 4, 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner dark mouth cavity
      const cavTip = 26 + jawSlide * 0.35;
      ctx.fillStyle = '#4C0519';
      ctx.beginPath();
      ctx.moveTo(8, -14);
      ctx.quadraticCurveTo(cavTip * 0.65, -16, cavTip, -9);
      ctx.quadraticCurveTo(cavTip + 4, 0, cavTip, 9);
      ctx.quadraticCurveTo(cavTip * 0.65, 16, 8, 14);
      ctx.closePath();
      ctx.fill();

      // Big White Rounded Buck Teeth
      const tx = 22 + jawSlide * 0.35;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 1.6;
      for (const ty of [-16, 8]) {
        ctx.beginPath();
        ctx.moveTo(tx, ty + 1);
        ctx.quadraticCurveTo(tx + 7, ty - 0.5, tx + 7, ty + 4);
        ctx.quadraticCurveTo(tx + 7, ty + 8.5, tx, ty + 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Sculpted Wide Snout & Rounded Brow Dome
      const headGrad = ctx.createRadialGradient(-8, -10, 4, 0, 0, 38);
      headGrad.addColorStop(0, '#FFFFFF');
      headGrad.addColorStop(0.28, h.color);
      headGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = headGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(-26, -18);
      ctx.quadraticCurveTo(-14, -29, 2, -26);
      ctx.quadraticCurveTo(22, -27, 26, -12);
      ctx.quadraticCurveTo(29, 0, 26, 12);
      ctx.quadraticCurveTo(22, 27, 2, 26);
      ctx.quadraticCurveTo(-14, 29, -26, 18);
      ctx.quadraticCurveTo(-32, 0, -26, -18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner specular brow glow
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.ellipse(-6, -14, 14, 6, -0.25, 0, Math.PI * 2);
      ctx.fill();

      // Nostrils
      ctx.fillStyle = '#090D16';
      ctx.beginPath();
      ctx.ellipse(16, -10, 3.6, 2.8, 0.2, 0, Math.PI * 2);
      ctx.ellipse(16, 10, 3.6, 2.8, -0.2, 0, Math.PI * 2);
      ctx.fill();

      // Expressive Big Eyes
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(-3, -14, 7.2, 0, Math.PI * 2);
      ctx.arc(-3, 14, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#090D16';
      ctx.beginPath();
      ctx.arc(0, -14, 3.5, 0, Math.PI * 2);
      ctx.arc(0, 14, 3.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(-1.2, -15.5, 1.3, 0, Math.PI * 2);
      ctx.arc(-1.2, 12.5, 1.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      ctx.save();
      ctx.font = '900 16px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#090514';
      ctx.lineWidth = 4;
      const lblY = h.baseY + (h.baseY > CENTER ? 68 : -58);
      ctx.strokeText(`${h.isAi ? 'AI' : `P${h.id}`}: ${h.score}`, h.baseX, lblY);
      ctx.fillText(`${h.isAi ? 'AI' : `P${h.id}`}: ${h.score}`, h.baseX, lblY);
      ctx.restore();
    };

    const drawLagoonItem = (o: LagoonOrb) => {
      const bobScale = (1 + Math.sin(o.bobPhase) * 0.08) * 1.34;
      const r = o.radius * bobScale;
      ctx.save();
      ctx.translate(o.x, o.y);

      if (o.tier === 'bomb') {
        // Red Hazard Bomb with Iron Body & Sizzling Fuse
        ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
        ctx.fill();

        const bombGrad = ctx.createRadialGradient(-r * 0.35, -r * 0.35, 2, 0, 0, r);
        bombGrad.addColorStop(0, '#7F1D1D');
        bombGrad.addColorStop(0.5, '#DC2626');
        bombGrad.addColorStop(1, '#18181B');
        ctx.fillStyle = bombGrad;
        ctx.strokeStyle = '#FCA5A5';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Hazard X emblem
        ctx.strokeStyle = '#FEF08A';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-4.5, -4.5);
        ctx.lineTo(4.5, 4.5);
        ctx.moveTo(4.5, -4.5);
        ctx.lineTo(-4.5, 4.5);
        ctx.stroke();

        // Fuse cap & sizzling spark
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(4, -r + 2);
        ctx.quadraticCurveTo(9, -r - 6, 12, -r - 3);
        ctx.stroke();

        const sparkSize = 3 + Math.sin(o.bobPhase * 5) * 1.8;
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(12, -r - 3, sparkSize, 0, Math.PI * 2);
        ctx.fill();
      } else if (o.tier === 'gold') {
        // Golden Star Orb (+3 pts)
        ctx.fillStyle = 'rgba(250, 204, 21, 0.36)';
        ctx.beginPath();
        ctx.arc(0, 0, r + 8, 0, Math.PI * 2);
        ctx.fill();

        ctx.rotate(o.bobPhase * 0.35);
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const ang = (i * Math.PI) / 5;
          const rad = i % 2 === 0 ? r + 2 : r * 0.52;
          if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        ctx.closePath();

        const starGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, r + 2);
        starGrad.addColorStop(0, '#FFFFFF');
        starGrad.addColorStop(0.42, '#FACC15');
        starGrad.addColorStop(1, '#B45309');
        ctx.fillStyle = starGrad;
        ctx.strokeStyle = '#FEF9C3';
        ctx.lineWidth = 1.6;
        ctx.fill();
        ctx.stroke();
      } else {
        // Luminous Pearl Orb (+1 pt)
        ctx.fillStyle = 'rgba(224, 242, 254, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
        ctx.fill();

        const orbGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r);
        orbGrad.addColorStop(0, '#FFFFFF');
        orbGrad.addColorStop(0.5, '#BAE6FD');
        orbGrad.addColorStop(1, '#0284C7');
        ctx.fillStyle = orbGrad;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      ripplePhase += dt;

      if (countdown > 0) {
        countdown -= dt;
        const ceil = Math.ceil(countdown);
        if (ceil !== lastCountInt && ceil > 0) {
          lastCountInt = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdown <= 0) {
          setCountdownText('CHOMP!');
          soundEngine.playCountdownTick(true);
          countdownTimeoutId = window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        remaining = Math.max(0, remaining - dt);
        const isFinalTen = remaining <= 10;
        const ceilSec = Math.ceil(remaining);
        if (ceilSec !== lastSecondTick) {
          lastSecondTick = ceilSec;
          setTimeLeft(ceilSec);
          if (ceilSec <= 5 && ceilSec > 0) soundEngine.playCountdownTick(false);
        }

        if (isFinalTen && !frenzyStarted) {
          frenzyStarted = true;
          soundEngine.playFrenzyAlert();
          if (floatTexts.length >= 14) floatTexts.shift();
          floatTexts.push({
            x: CENTER,
            y: CENTER,
            text: 'FINAL 10s · GOLD RUSH!',
            color: '#FACC15',
            life: 1.5,
          });
        }

        const targetOrbCount = isFinalTen ? 20 : 17;
        for (let oIdx = orbs.length; oIdx < targetOrbCount; oIdx++) spawnOrb();

        const driftRx = stageBounds.pondRx * 0.56;
        const driftRy = stageBounds.pondRy * 0.56;
        for (const o of orbs) {
          o.bobPhase += dt * 4;
          o.x += o.vx * dt;
          o.y += o.vy * dt;
          const nx = (o.x - CENTER) / driftRx;
          const ny = (o.y - CENTER) / driftRy;
          const ellDist = Math.hypot(nx, ny);
          if (ellDist > 1) {
            const ux = nx / ellDist;
            const uy = ny / ellDist;
            o.x = CENTER + ux * driftRx * 0.99;
            o.y = CENTER + uy * driftRy * 0.99;
            const dot = o.vx * ux + o.vy * uy;
            if (dot > 0) {
              o.vx -= 2 * dot * ux;
              o.vy -= 2 * dot * uy;
            }
          }
        }

        let scoreChanged = false;
        for (const h of hippos) {
          const anchor = getCornerCoords(h.id);
          h.baseX = anchor.x;
          h.baseY = anchor.y;
          h.angleToCenter = Math.atan2(CENTER - h.baseY, CENTER - h.baseX);
          h.cooldown = Math.max(0, h.cooldown - dt);

          if (h.isAi) {
            h.aiTimer -= dt;
            if (h.aiTimer <= 0) {
              h.aiTimer = 0.34 + Math.random() * 0.42;
              const maxAimRange = Math.hypot(CENTER - h.baseX, CENTER - h.baseY) * 0.85;
              const safeTarget = orbs.some((o) => {
                if (o.tier === 'bomb') return false;
                const dx = o.x - h.baseX;
                const dy = o.y - h.baseY;
                const proj = dx * Math.cos(h.angleToCenter) + dy * Math.sin(h.angleToCenter);
                const perp = Math.abs(-dx * Math.sin(h.angleToCenter) + dy * Math.cos(h.angleToCenter));
                return proj > 55 && proj < maxAimRange && perp < 64;
              });
              if (safeTarget || Math.random() < 0.28) {
                triggerLunge(h);
              }
            }
          } else if (chompReqRef.current[h.id]) {
            chompReqRef.current[h.id] = false;
            triggerLunge(h);
          }

          if (h.lungeVel > 0 || h.lunge > 0) {
            h.lunge += h.lungeVel * dt;
            if (h.lunge >= 1) {
              h.lunge = 1;
              h.lungeVel = -5.2;
            } else if (h.lunge <= 0) {
              h.lunge = 0;
              h.lungeVel = 0;
            }
            h.jawOpen = Math.max(0, h.lunge);

            const lungeSpan = Math.max(155, Math.hypot(CENTER - h.baseX, CENTER - h.baseY) * 0.72);
            const extendDist = h.lunge * lungeSpan;
            const mouthX = h.baseX + Math.cos(h.angleToCenter) * (extendDist + 42);
            const mouthY = h.baseY + Math.sin(h.angleToCenter) * (extendDist + 42);

            for (let oi = orbs.length - 1; oi >= 0; oi--) {
              const o = orbs[oi];
              if (Math.hypot(o.x - mouthX, o.y - mouthY) < o.radius + 46) {
                h.score = Math.max(0, h.score + o.points);
                scoreChanged = true;

                if (o.tier === 'bomb') {
                  shake = 14;
                  soundEngine.playBombHit();
                  if (floatTexts.length >= 14) floatTexts.shift();
                  floatTexts.push({
                    x: o.x,
                    y: o.y,
                    text: '-3 BOOM!',
                    color: '#FB7185',
                    life: 0.85,
                  });
                  for (let pi = 0; pi < 18; pi++) {
                    if (pops.length >= 90) pops.shift();
                    const pa = Math.random() * Math.PI * 2;
                    const ps = 90 + Math.random() * 190;
                    pops.push({
                      x: o.x,
                      y: o.y,
                      vx: Math.cos(pa) * ps,
                      vy: Math.sin(pa) * ps,
                      color: pi % 2 === 0 ? '#EF4444' : '#F97316',
                      life: 0.45,
                      size: 4.5 + Math.random() * 4.5,
                    });
                  }
                } else {
                  shake = Math.max(shake, o.tier === 'gold' ? 6 : 3.5);
                  soundEngine.playOrbEat(o.tier === 'gold' ? 'gold' : 'pearl');
                  if (floatTexts.length >= 14) floatTexts.shift();
                  floatTexts.push({
                    x: o.x,
                    y: o.y,
                    text: `+${o.points}`,
                    color: o.tier === 'gold' ? '#FACC15' : '#FFFFFF',
                    life: 0.7,
                  });
                  for (let pi = 0; pi < 10; pi++) {
                    if (pops.length >= 90) pops.shift();
                    const pa = Math.random() * Math.PI * 2;
                    const ps = 80 + Math.random() * 140;
                    pops.push({
                      x: o.x,
                      y: o.y,
                      vx: Math.cos(pa) * ps,
                      vy: Math.sin(pa) * ps,
                      color: o.tier === 'gold' ? '#FACC15' : '#38BDF8',
                      life: 0.35,
                      size: 3.5 + Math.random() * 3.5,
                    });
                  }
                }
                orbs.splice(oi, 1);
              }
            }
          }
        }

        if (scoreChanged) {
          setScores(hippos.map((h) => ({ id: h.id, score: h.score, isAi: h.isAi, color: h.color })));
        }

        if (remaining <= 0) {
          finished = true;
          const maxScore = Math.max(...hippos.map((h) => h.score));
          const winners = hippos.filter((h) => h.score === maxScore);
          const entries = hippos.map((h) => ({
            slotId: h.id,
            name: h.name,
            isAi: h.isAi,
            colorHex: h.color,
            scoreLabel: `${h.score} pts`,
            numericScore: h.score,
            isWinner: h.score === maxScore,
          }));
          const matchResult: MatchResult = {
            headline: winners.length > 1 ? 'Chomp Tie!' : `${winners[0].name} Wins!`,
            subline: `Finished with ${maxScore} points in the lagoon.`,
            winningHumanIds: winners.filter((w) => !w.isAi).map((w) => w.id),
            entries,
          };
          soundEngine.playVictory();
          setResult(matchResult);
          onMatchComplete(matchResult);
        }
      }

      for (let i = pops.length - 1; i >= 0; i--) {
        const pt = pops[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) pops.splice(i, 1);
      }
      for (let i = floatTexts.length - 1; i >= 0; i--) {
        const ft = floatTexts[i];
        ft.y -= 38 * dt;
        ft.life -= dt;
        if (ft.life <= 0) floatTexts.splice(i, 1);
      }

      shake *= Math.pow(0.02, dt);

      const stage = beginFullStage(ctx, canvas, LOGICAL_SIZE, LOGICAL_SIZE, {
        top: '#0D9488',
        mid: '#134E4A',
        bottom: '#061F20',
      });
      stageBounds.left = stage.visibleLeft;
      stageBounds.top = stage.visibleTop;
      stageBounds.right = stage.visibleRight;
      stageBounds.bottom = stage.visibleBottom;
      stageBounds.w = stage.visibleW;
      stageBounds.h = stage.visibleH;
      stageBounds.pondRx = Math.max(296, stage.visibleW * 0.44);
      stageBounds.pondRy = Math.max(296, stage.visibleH * 0.37);

      // Sync hippo anchor coordinates cleanly with live stage bounds
      for (const h of hippos) {
        const anchor = getCornerCoords(h.id);
        h.baseX = anchor.x;
        h.baseY = anchor.y;
        h.angleToCenter = Math.atan2(CENTER - h.baseY, CENTER - h.baseX);
      }

      ctx.save();
      if (shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      const outerGrad = ctx.createRadialGradient(
        CENTER,
        CENTER,
        100,
        CENTER,
        CENTER,
        Math.max(stage.visibleW, stage.visibleH) * 0.72
      );
      outerGrad.addColorStop(0, '#14B8A6');
      outerGrad.addColorStop(0.55, '#0F524C');
      outerGrad.addColorStop(1, '#051B1C');
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleBottom);
      ctx.lineTo(stage.visibleLeft, stage.visibleBottom);
      ctx.closePath();
      ctx.fill();

      // Lush Tropical Bank Lily Pads along Perimeter
      const lilyAngles = [0, 0.9, 1.85, 2.75, 3.65, 4.55, 5.45];
      for (let li = 0; li < lilyAngles.length; li++) {
        const la = lilyAngles[li] + Math.sin(ripplePhase * 0.5 + li) * 0.04;
        const lx = CENTER + Math.cos(la) * (stageBounds.pondRx + 36);
        const ly = CENTER + Math.sin(la) * (stageBounds.pondRy + 34);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(la);
        ctx.fillStyle = '#15803D';
        ctx.strokeStyle = '#4ADE80';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0.35, Math.PI * 2 - 0.35);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Sandy / Turquoise Lagoon Rim & Water Basin filling full viewport height/width
      ctx.fillStyle = 'rgba(13, 148, 136, 0.45)';
      ctx.beginPath();
      ctx.ellipse(CENTER, CENTER, stageBounds.pondRx + 18, stageBounds.pondRy + 18, 0, 0, Math.PI * 2);
      ctx.fill();

      const pondGrad = ctx.createRadialGradient(
        CENTER,
        CENTER - 30,
        28,
        CENTER,
        CENTER,
        Math.max(stageBounds.pondRx, stageBounds.pondRy)
      );
      pondGrad.addColorStop(0, '#38BDF8');
      pondGrad.addColorStop(0.55, '#0284C7');
      pondGrad.addColorStop(1, '#0C4A6E');
      ctx.fillStyle = pondGrad;
      ctx.strokeStyle = '#99F6E4';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.ellipse(CENTER, CENTER, stageBounds.pondRx, stageBounds.pondRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Animated Water Ripple Rings scaled cleanly to the Lagoon
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 2.5;
      [0, 1, 2].forEach((ringIdx) => {
        const t = ((ripplePhase * 0.24 + ringIdx * 0.33) % 1);
        ctx.beginPath();
        ctx.ellipse(
          CENTER,
          CENTER,
          stageBounds.pondRx * (0.12 + t * 0.82),
          stageBounds.pondRy * (0.12 + t * 0.82),
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      });

      for (const o of orbs) drawLagoonItem(o);
      for (const h of hippos) drawHippo(h);

      for (const pt of pops) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2.5);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (const ft of floatTexts) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, ft.life * 1.4);
        ctx.font = '800 18px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = ft.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }

      ctx.restore();
      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (countdownTimeoutId !== null) window.clearTimeout(countdownTimeoutId);
    };
  }, [matchSeed, playerCount, onMatchComplete]);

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
        chompReqRef.current[1] = true;
      } else if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'enter'].includes(k) && playerCount >= 2) {
        chompReqRef.current[2] = true;
      } else if (['i', 'j', 'k', 'l', 'u'].includes(k) && playerCount >= 3) {
        chompReqRef.current[3] = true;
      } else if (['t', 'f', 'g', 'h', 'r'].includes(k) && playerCount === 4) {
        chompReqRef.current[4] = true;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playerCount, togglePause]);

  const renderChompCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    if (playerCount === 1 && slotId > 1) return null;
    if (playerCount > 1 && slotId > playerCount) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const scoreObj = scores.find((s) => s.id === slotId);

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          soundEngine.unlockNow();
          chompReqRef.current[slotId] = true;
          setPressedPads((p) => ({ ...p, [slotId]: true }));
        }}
        onPointerUp={() => setPressedPads((p) => ({ ...p, [slotId]: false }))}
        onPointerCancel={() => setPressedPads((p) => ({ ...p, [slotId]: false }))}
        onPointerLeave={() => setPressedPads((p) => ({ ...p, [slotId]: false }))}
        style={{
          ...(pressed
            ? {
                borderColor: '#FACC15',
                boxShadow: `0 0 34px ${slot.hex}, inset 0 2px 6px rgba(255,255,255,0.65)`,
              }
            : {}),
          color: slotId === 4 ? '#422006' : slotId === 3 ? '#052E16' : '#FFFFFF',
          touchAction: 'none',
        }}
        className={`${posClass} corner-pad-round p${slotId} z-20 flex h-[108px] w-[108px] sm:h-[118px] sm:w-[118px] flex-col items-center justify-center font-display font-extrabold transition-transform select-none cursor-pointer active:scale-95`}
      >
        <div className="text-sm sm:text-base font-extrabold">{slot.label}</div>
        <div className="mt-0.5 font-mono text-xs sm:text-sm tabular-nums opacity-95">
          {scoreObj?.score ?? 0} pts
        </div>
        <div className="text-[11px] sm:text-xs font-bold opacity-90">CHOMP!</div>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Happy Hippos"
        subtitle="Chomp Golden Stars (+3) · Dodge Red Bombs (-3)"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex items-center gap-3">
            <span
              className={`rounded-full bg-[#141824] px-3 py-0.5 font-mono text-sm sm:text-base font-extrabold tabular-nums shadow-xs ${
                timeLeft <= 5 ? 'text-rose-400 animate-pulse' : 'text-teal-300'
              }`}
            >
              {timeLeft}s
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
              chompReqRef.current[1] = true;
            }
          }}
          className="block h-full w-full"
        />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-6xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.75)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderChompCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderChompCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderChompCorner(2, 'absolute top-2.5 right-2.5')}
          </>
        ) : (
          <>
            {renderChompCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderChompCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderChompCorner(3, 'absolute top-2.5 left-2.5')}
            {renderChompCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Happy Hippos"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Happy Hippos"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
