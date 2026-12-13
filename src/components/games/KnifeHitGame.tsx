import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Swords } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { ActiveGameProps, MatchResult } from './types';

interface KnifePlayer {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  stationAngle: number;
  x: number;
  y: number;
  score: number;
  cooldown: number;
  stunTimer: number;
  recoil: number;
  aiTimer: number;
}

interface ThrownKnife {
  ownerId: 1 | 2 | 3 | 4;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
}

interface StuckKnife {
  ownerId: 1 | 2 | 3 | 4;
  color: string;
  localAngle: number;
}

interface DeflectedKnife {
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  life: number;
}

interface SlicedAppleHalf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  side: 1 | -1;
  life: number;
}

interface RimTarget {
  kind: 'apple' | 'gem';
  localAngle: number;
  bob: number;
}

interface WoodParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  isSplinter?: boolean;
  rot?: number;
}

interface FloatingLabel {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

const LOGICAL_SIZE = 720;
const CENTER = LOGICAL_SIZE / 2;
const LOG_RADIUS = 148;
const STATION_DIST = 282;
const MATCH_DURATION = 28;

function normalizeAngleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

export const KnifeHitGame: React.FC<ActiveGameProps> = ({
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

  const throwReqRef = useRef<Record<number, boolean>>({});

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
    throwReqRef.current = {};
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
      2: Math.PI * 0.25,
      3: -Math.PI * 0.75,
      4: -Math.PI * 0.25,
    };

    const players: KnifePlayer[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      const ang = cornerAngles[slot.id];
      players.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        stationAngle: ang,
        x: CENTER + Math.cos(ang) * STATION_DIST,
        y: CENTER + Math.sin(ang) * STATION_DIST,
        score: 0,
        cooldown: 0,
        stunTimer: 0,
        recoil: 0,
        aiTimer: 0.45 + Math.random() * 0.45,
      });
    }

    setScores(players.map((p) => ({ id: p.id, score: 0, isAi: p.isAi, color: p.color })));

    const flyingKnives: ThrownKnife[] = [];
    const stuckKnives: StuckKnife[] = [];
    const deflectedKnives: DeflectedKnife[] = [];
    const appleHalves: SlicedAppleHalf[] = [];
    const targets: RimTarget[] = [
      { kind: 'apple', localAngle: 0.4, bob: 0 },
      { kind: 'gem', localAngle: 2.5, bob: 1.5 },
      { kind: 'apple', localAngle: -1.6, bob: 3.1 },
    ];
    const particles: WoodParticle[] = [];
    const floatLabels: FloatingLabel[] = [];

    let targetCooldown = 0;
    let frenzyStarted = false;
    let logAngle = 0;
    let logKick = 0;
    let ringFlash = 0;
    let elapsed = 0;
    let remaining = MATCH_DURATION;
    let countdown = 2.4;
    let lastCountInt = 3;
    let lastSecondTick = MATCH_DURATION;
    let shake = 0;
    let finished = false;
    let rafId = 0;
    let clearCountdownTimeoutId: number | null = null;
    let lastTime = performance.now();

    soundEngine.playCountdownTick(false);

    const spawnTarget = (preferGem = false): boolean => {
      if (targets.length >= 4) return false;
      for (let attempt = 0; attempt < 16; attempt++) {
        const candidate = Math.random() * Math.PI * 2;
        const blocked =
          stuckKnives.some((k) => Math.abs(normalizeAngleDiff(k.localAngle, candidate)) < 0.34) ||
          targets.some((t) => Math.abs(normalizeAngleDiff(t.localAngle, candidate)) < 0.52);
        if (!blocked) {
          targets.push({
            kind: preferGem || Math.random() < 0.45 ? 'gem' : 'apple',
            localAngle: candidate,
            bob: Math.random() * Math.PI * 2,
          });
          return true;
        }
      }
      let bestAngle = 0;
      let bestGap = -1;
      const samples = 24;
      for (let i = 0; i < samples; i++) {
        const cand = (i * Math.PI * 2) / samples;
        let minSep = Math.PI;
        for (const k of stuckKnives) {
          minSep = Math.min(minSep, Math.abs(normalizeAngleDiff(k.localAngle, cand)));
        }
        for (const t of targets) {
          minSep = Math.min(minSep, Math.abs(normalizeAngleDiff(t.localAngle, cand)));
        }
        if (minSep > bestGap) {
          bestGap = minSep;
          bestAngle = cand;
        }
      }
      if (bestGap >= 0.24) {
        targets.push({
          kind: preferGem || Math.random() < 0.45 ? 'gem' : 'apple',
          localAngle: bestAngle,
          bob: Math.random() * Math.PI * 2,
        });
        return true;
      }
      return false;
    };

    const spawnThrow = (p: KnifePlayer) => {
      if (p.cooldown > 0 || p.stunTimer > 0 || flyingKnives.length >= 10) return;
      p.cooldown = 0.22;
      p.recoil = 1;
      const aimToCenter = p.stationAngle + Math.PI;
      const speed = 1120;
      flyingKnives.push({
        ownerId: p.id,
        color: p.color,
        x: p.x + Math.cos(aimToCenter) * 32,
        y: p.y + Math.sin(aimToCenter) * 32,
        vx: Math.cos(aimToCenter) * speed,
        vy: Math.sin(aimToCenter) * speed,
        angle: aimToCenter,
      });
      soundEngine.playDash();
    };

    const drawSteelKnife = (
      x: number,
      y: number,
      angle: number,
      gripColor: string,
      scale = 1,
      showTrail = false
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(scale, scale);

      if (showTrail) {
        const tg = ctx.createLinearGradient(-56, 0, 12, 0);
        tg.addColorStop(0, 'rgba(255,255,255,0)');
        tg.addColorStop(1, 'rgba(255,255,255,0.48)');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.moveTo(14, -5);
        ctx.lineTo(-56, 0);
        ctx.lineTo(14, 5);
        ctx.closePath();
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.moveTo(33, 3);
      ctx.lineTo(2, -4);
      ctx.lineTo(2, 10);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(33, 0);
      ctx.lineTo(2, -6.5);
      ctx.lineTo(2, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#94A3B8';
      ctx.beginPath();
      ctx.moveTo(33, 0);
      ctx.lineTo(2, 6.5);
      ctx.lineTo(2, 0);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(33, 0);
      ctx.lineTo(2, -6.5);
      ctx.lineTo(2, 6.5);
      ctx.closePath();
      ctx.stroke();

      // Sculpted Flanged Crossguard
      ctx.fillStyle = '#FBBF24';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-2, -10.5);
      ctx.quadraticCurveTo(3.5, -10.5, 4, -5);
      ctx.lineTo(4, 5);
      ctx.quadraticCurveTo(3.5, 10.5, -2, 10.5);
      ctx.quadraticCurveTo(-3, 0, -2, -10.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Ergonomic Contoured Wrapped Handle
      const gripGrad = ctx.createLinearGradient(-24, -5, -24, 5);
      gripGrad.addColorStop(0, '#FFFFFF');
      gripGrad.addColorStop(0.28, gripColor);
      gripGrad.addColorStop(1, '#0F172A');
      ctx.fillStyle = gripGrad;
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-2, -4.5);
      ctx.quadraticCurveTo(-13, -5.8, -23.5, -4);
      ctx.quadraticCurveTo(-26, 0, -23.5, 4);
      ctx.quadraticCurveTo(-13, 5.8, -2, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#E2E8F0';
      ctx.beginPath();
      ctx.arc(-27, 0, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const drawRimTarget = (t: RimTarget) => {
      const worldAng = logAngle + t.localAngle;
      const dist = LOG_RADIUS + 22 + Math.sin(t.bob) * 2;
      const tx = CENTER + Math.cos(worldAng) * dist;
      const ty = CENTER + Math.sin(worldAng) * dist;

      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(worldAng + Math.PI / 2);
      ctx.scale(1.26, 1.26);

      if (t.kind === 'apple') {
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.arc(2, 4, 13, 0, Math.PI * 2);
        ctx.fill();

        const appleGrad = ctx.createRadialGradient(-4, -4, 2, 0, 0, 14);
        appleGrad.addColorStop(0, '#FCA5A5');
        appleGrad.addColorStop(0.35, '#EF4444');
        appleGrad.addColorStop(1, '#7F1D1D');
        ctx.fillStyle = appleGrad;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 12.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#78350F';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(2, -16);
        ctx.stroke();

        ctx.fillStyle = '#22C55E';
        ctx.beginPath();
        ctx.ellipse(6, -14, 6, 3, -0.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(16, 185, 129, 0.35)';
        ctx.beginPath();
        ctx.arc(0, 0, 17, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          const rad = i % 2 === 0 ? 13 : 10;
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        const gemGrad = ctx.createRadialGradient(-3, -3, 1, 0, 0, 14);
        gemGrad.addColorStop(0, '#FFFFFF');
        gemGrad.addColorStop(0.4, '#34D399');
        gemGrad.addColorStop(1, '#047857');
        ctx.fillStyle = gemGrad;
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 1.8;
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawWoodLog = () => {
      const r = LOG_RADIUS + logKick * 5.5;
      ctx.save();
      ctx.translate(CENTER, CENTER);

      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.beginPath();
      ctx.arc(6, 12, r + 10, 0, Math.PI * 2);
      ctx.fill();

      if (ringFlash > 0.05) {
        ctx.strokeStyle = `rgba(253, 224, 71, ${ringFlash})`;
        ctx.lineWidth = 6 * ringFlash;
        ctx.beginPath();
        ctx.arc(0, 0, r + 18 + (1 - ringFlash) * 24, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.rotate(logAngle);

      ctx.beginPath();
      const notches = 18;
      for (let i = 0; i < notches * 2; i++) {
        const a = (i * Math.PI) / notches;
        const rad = i % 2 === 0 ? r + 6 : r - 1;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fillStyle = '#451A03';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 3.5;
      ctx.fill();
      ctx.stroke();

      const woodGrad = ctx.createRadialGradient(-18, -18, 8, 0, 0, r - 6);
      woodGrad.addColorStop(0, '#FEF08A');
      woodGrad.addColorStop(0.42, '#D97706');
      woodGrad.addColorStop(0.84, '#92400E');
      woodGrad.addColorStop(1, '#78350F');
      ctx.fillStyle = woodGrad;
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, r - 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(120, 53, 15, 0.44)';
      ctx.lineWidth = 2.2;
      [0.24, 0.42, 0.62, 0.79].forEach((ratio) => {
        ctx.beginPath();
        ctx.arc(0, 0, r * ratio, 0, Math.PI * 2);
        ctx.stroke();
      });

      ctx.strokeStyle = 'rgba(69, 26, 3, 0.56)';
      ctx.lineWidth = 2.6;
      [0.4, 2.2, 4.1].forEach((ca) => {
        ctx.beginPath();
        ctx.moveTo(Math.cos(ca) * 18, Math.sin(ca) * 18);
        ctx.lineTo(Math.cos(ca + 0.08) * (r - 14), Math.sin(ca + 0.08) * (r - 14));
        ctx.stroke();
      });

      ctx.fillStyle = '#F59E0B';
      ctx.strokeStyle = '#090D16';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - lastTime) / 1000);
      lastTime = now;

      if (isPausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      ringFlash = Math.max(0, ringFlash - dt * 3.4);

      if (countdown > 0) {
        countdown -= dt;
        const ceil = Math.ceil(countdown);
        if (ceil !== lastCountInt && ceil > 0) {
          lastCountInt = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdown <= 0) {
          setCountdownText('THROW!');
          soundEngine.playCountdownTick(true);
          clearCountdownTimeoutId = window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        elapsed += dt;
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
          if (floatLabels.length >= 10) floatLabels.shift();
          floatLabels.push({
            x: CENTER,
            y: CENTER - LOG_RADIUS - 42,
            text: 'FINAL 10s · 2X SLICE FRENZY!',
            color: '#FDE047',
            life: 1.5,
          });
        }

        const spinSpeed = (1.65 + Math.sin(elapsed * 0.95) * 1.15) * (isFinalTen ? 1.18 : 1);
        logAngle += spinSpeed * dt;
        logKick = Math.max(0, logKick - dt * 5.5);

        targetCooldown = Math.max(0, targetCooldown - dt);
        if (targets.length < 3 && targetCooldown <= 0) {
          spawnTarget(isFinalTen);
          targetCooldown = 0.14;
        }
        for (const t of targets) t.bob += dt * 4.5;

        let scoreChanged = false;

        for (const p of players) {
          p.cooldown = Math.max(0, p.cooldown - dt);
          p.stunTimer = Math.max(0, p.stunTimer - dt);
          p.recoil = Math.max(0, p.recoil - dt * 6);

          if (p.isAi) {
            p.aiTimer -= dt;
            if (p.aiTimer <= 0 && p.stunTimer <= 0) {
              const incomingLocal = p.stationAngle - logAngle;
              const safeGap = !stuckKnives.some(
                (k) => Math.abs(normalizeAngleDiff(k.localAngle, incomingLocal)) < 0.25
              );
              if (safeGap) {
                spawnThrow(p);
                p.aiTimer = 0.5 + Math.random() * 0.45;
              } else {
                p.aiTimer = 0.14;
              }
            }
          } else if (throwReqRef.current[p.id]) {
            throwReqRef.current[p.id] = false;
            spawnThrow(p);
          }
        }

        for (let fi = flyingKnives.length - 1; fi >= 0; fi--) {
          const fk = flyingKnives[fi];
          fk.x += fk.vx * dt;
          fk.y += fk.vy * dt;
          const dist = Math.hypot(fk.x - CENTER, fk.y - CENTER);

          if (dist <= LOG_RADIUS + 26) {
            const impactWorldAngle = Math.atan2(fk.y - CENTER, fk.x - CENTER);
            const impactLocalAngle = impactWorldAngle - logAngle;

            const hitOther = stuckKnives.some(
              (sk) => Math.abs(normalizeAngleDiff(sk.localAngle, impactLocalAngle)) < 0.2
            );

            const owner = players.find((p) => p.id === fk.ownerId)!;

            if (hitOther) {
              soundEngine.playKnifeClang();
              shake = 9;
              owner.stunTimer = 0.78;
              owner.score = Math.max(0, owner.score - 1);
              scoreChanged = true;

              const outAngle = impactWorldAngle + (Math.random() - 0.5) * 0.9;
              if (deflectedKnives.length >= 8) deflectedKnives.shift();
              deflectedKnives.push({
                color: fk.color,
                x: CENTER + Math.cos(impactWorldAngle) * (LOG_RADIUS + 28),
                y: CENTER + Math.sin(impactWorldAngle) * (LOG_RADIUS + 28),
                vx: Math.cos(outAngle) * 340,
                vy: Math.sin(outAngle) * 340 + 120,
                angle: fk.angle,
                spin: (Math.random() < 0.5 ? 1 : -1) * 14,
                life: 0.62,
              });

              for (let s = 0; s < 8 && particles.length < 72; s++) {
                const sa = Math.random() * Math.PI * 2;
                const ss = 120 + Math.random() * 220;
                particles.push({
                  x: CENTER + Math.cos(impactWorldAngle) * (LOG_RADIUS + 26),
                  y: CENTER + Math.sin(impactWorldAngle) * (LOG_RADIUS + 26),
                  vx: Math.cos(sa) * ss,
                  vy: Math.sin(sa) * ss,
                  color: s % 2 === 0 ? '#FEF08A' : '#FFFFFF',
                  size: 2.8 + Math.random() * 3,
                  life: 0.34,
                });
              }

              if (floatLabels.length >= 10) floatLabels.shift();
              floatLabels.push({
                x: CENTER + Math.cos(impactWorldAngle) * (LOG_RADIUS + 48),
                y: CENTER + Math.sin(impactWorldAngle) * (LOG_RADIUS + 48),
                text: 'CLANG! -1',
                color: '#FB7185',
                life: 0.85,
              });
            } else {
              soundEngine.playKnifeThud();
              logKick = 1;
              ringFlash = 1;
              shake = Math.max(shake, 4);
              stuckKnives.push({
                ownerId: fk.ownerId,
                color: fk.color,
                localAngle: impactLocalAngle,
              });
              if (stuckKnives.length > 14) stuckKnives.shift();

              let earned = 1;
              for (let ti = targets.length - 1; ti >= 0; ti--) {
                const t = targets[ti];
                if (Math.abs(normalizeAngleDiff(t.localAngle, impactLocalAngle)) < 0.26) {
                  earned += isFinalTen ? 5 : 3;
                  soundEngine.playOrbEat('gold');
                  const tx = CENTER + Math.cos(impactWorldAngle) * (LOG_RADIUS + 20);
                  const ty = CENTER + Math.sin(impactWorldAngle) * (LOG_RADIUS + 20);
                  if (t.kind === 'apple') {
                    for (const side of [-1, 1] as const) {
                      if (appleHalves.length >= 10) appleHalves.shift();
                      appleHalves.push({
                        x: tx,
                        y: ty,
                        vx: Math.cos(impactWorldAngle + side * 0.85) * 180,
                        vy: Math.sin(impactWorldAngle + side * 0.85) * 180 - 60,
                        angle: impactWorldAngle,
                        spin: side * 9,
                        side,
                        life: 0.55,
                      });
                    }
                  }
                  for (let p = 0; p < 8 && particles.length < 72; p++) {
                    const pa = Math.random() * Math.PI * 2;
                    const ps = 90 + Math.random() * 170;
                    particles.push({
                      x: tx,
                      y: ty,
                      vx: Math.cos(pa) * ps,
                      vy: Math.sin(pa) * ps,
                      color: t.kind === 'gem' ? '#34D399' : '#EF4444',
                      size: 3.5 + Math.random() * 3.5,
                      life: 0.42,
                    });
                  }
                  targets.splice(ti, 1);
                }
              }

              owner.score += earned;
              scoreChanged = true;

              const hitX = CENTER + Math.cos(impactWorldAngle) * LOG_RADIUS;
              const hitY = CENTER + Math.sin(impactWorldAngle) * LOG_RADIUS;
              for (let s = 0; s < 6 && particles.length < 72; s++) {
                const sa = impactWorldAngle + (Math.random() - 0.5) * 1.4;
                const ss = 90 + Math.random() * 140;
                particles.push({
                  x: hitX,
                  y: hitY,
                  vx: Math.cos(sa) * ss,
                  vy: Math.sin(sa) * ss,
                  color: s % 2 === 0 ? '#FDE68A' : '#B45309',
                  size: 3.4 + Math.random() * 2.5,
                  life: 0.34,
                  isSplinter: true,
                  rot: Math.random() * Math.PI,
                });
              }

              if (floatLabels.length >= 10) floatLabels.shift();
              floatLabels.push({
                x: hitX,
                y: hitY - 12,
                text: earned > 1 ? `+${earned} SLICE!` : '+1',
                color: earned > 1 ? '#34D399' : '#FDE68A',
                life: 0.7,
              });
            }

            flyingKnives.splice(fi, 1);
          }
        }

        if (scoreChanged) {
          setScores(players.map((p) => ({ id: p.id, score: p.score, isAi: p.isAi, color: p.color })));
        }

        if (remaining <= 0) {
          finished = true;
          const maxScore = Math.max(...players.map((p) => p.score));
          const winners = players.filter((p) => p.score === maxScore);
          const entries = players.map((p) => ({
            slotId: p.id,
            name: p.name,
            isAi: p.isAi,
            colorHex: p.color,
            scoreLabel: `${p.score} pts`,
            numericScore: p.score,
            isWinner: p.score === maxScore,
          }));
          const matchResult: MatchResult = {
            headline: winners.length > 1 ? 'Sharp Tie!' : `${winners[0].name} Wins!`,
            subline: `Highest blade score: ${maxScore} points.`,
            winningHumanIds: winners.filter((w) => !w.isAi).map((w) => w.id),
            entries,
          };
          soundEngine.playVictory();
          setResult(matchResult);
          onMatchComplete(matchResult);
        }
      }

      for (let i = deflectedKnives.length - 1; i >= 0; i--) {
        const dk = deflectedKnives[i];
        dk.x += dk.vx * dt;
        dk.y += dk.vy * dt;
        dk.vy += 450 * dt;
        dk.angle += dk.spin * dt;
        dk.life -= dt;
        if (dk.life <= 0) deflectedKnives.splice(i, 1);
      }

      for (let i = appleHalves.length - 1; i >= 0; i--) {
        const ah = appleHalves[i];
        ah.x += ah.vx * dt;
        ah.y += ah.vy * dt;
        ah.vy += 420 * dt;
        ah.angle += ah.spin * dt;
        ah.life -= dt;
        if (ah.life <= 0) appleHalves.splice(i, 1);
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 260 * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
      }

      for (let i = floatLabels.length - 1; i >= 0; i--) {
        const fl = floatLabels[i];
        fl.y -= 36 * dt;
        fl.life -= dt;
        if (fl.life <= 0) floatLabels.splice(i, 1);
      }

      shake *= Math.pow(0.02, dt);

      const stage = beginFullStage(ctx, canvas, LOGICAL_SIZE, LOGICAL_SIZE, '#080412');
      ctx.save();
      if (shake > 0.2) {
        ctx.translate((Math.random() - 0.5) * shake * 2, (Math.random() - 0.5) * shake * 2);
      }

      const bgRadius = Math.max(stage.visibleW, stage.visibleH) * 0.7;
      const bgGrad = ctx.createRadialGradient(CENTER, CENTER, 48, CENTER, CENTER, bgRadius);
      bgGrad.addColorStop(0, '#451A03');
      bgGrad.addColorStop(0.55, '#1C0D06');
      bgGrad.addColorStop(1, '#080412');
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleTop);
      ctx.lineTo(stage.visibleRight, stage.visibleBottom);
      ctx.lineTo(stage.visibleLeft, stage.visibleBottom);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(251, 191, 36, 0.16)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 10]);
      ctx.beginPath();
      ctx.arc(CENTER, CENTER, LOG_RADIUS + 54, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const sk of stuckKnives) {
        const worldAng = logAngle + sk.localAngle;
        const kx = CENTER + Math.cos(worldAng) * (LOG_RADIUS + 26);
        const ky = CENTER + Math.sin(worldAng) * (LOG_RADIUS + 26);
        drawSteelKnife(kx, ky, worldAng + Math.PI, sk.color, 1.52);
      }

      for (const t of targets) drawRimTarget(t);

      drawWoodLog();

      for (const fk of flyingKnives) {
        drawSteelKnife(fk.x, fk.y, fk.angle, fk.color, 1.58, true);
      }
      for (const dk of deflectedKnives) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, dk.life * 1.6);
        drawSteelKnife(dk.x, dk.y, dk.angle, dk.color, 1.48);
        ctx.restore();
      }
      for (const ah of appleHalves) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, ah.life * 1.8);
        ctx.translate(ah.x, ah.y);
        ctx.rotate(ah.angle);
        ctx.fillStyle = '#EF4444';
        ctx.strokeStyle = '#090D16';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 12, ah.side > 0 ? 0 : Math.PI, ah.side > 0 ? Math.PI : Math.PI * 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.arc(0, 0, 8, ah.side > 0 ? 0 : Math.PI, ah.side > 0 ? Math.PI : Math.PI * 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      for (const p of players) {
        const aimAngle = p.stationAngle + Math.PI;
        const recoilPush = p.recoil * 10;
        const rx = p.x - Math.cos(aimAngle) * recoilPush;
        const ry = p.y - Math.sin(aimAngle) * recoilPush;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.arc(2, 4, 29, 0, Math.PI * 2);
        ctx.fill();

        const padGrad = ctx.createRadialGradient(-6, -6, 2, 0, 0, 29);
        padGrad.addColorStop(0, '#FFFFFF');
        padGrad.addColorStop(0.3, p.color);
        padGrad.addColorStop(1, '#0F172A');
        ctx.fillStyle = padGrad;
        ctx.strokeStyle = p.stunTimer > 0 ? '#FB7185' : '#FFFFFF';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 27, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        if (p.stunTimer <= 0) {
          drawSteelKnife(
            rx + Math.cos(aimAngle) * 20,
            ry + Math.sin(aimAngle) * 20,
            aimAngle,
            p.color,
            1.56
          );
        }

        ctx.save();
        ctx.font = '800 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = p.stunTimer > 0 ? '#FB7185' : '#FFFFFF';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3.5;
        const txt = p.stunTimer > 0 ? 'STUN!' : `${p.isAi ? 'AI' : `P${p.id}`}: ${p.score}`;
        const ly = p.y + (p.stationAngle > 0 ? 44 : -36);
        ctx.strokeText(txt, p.x, ly);
        ctx.fillText(txt, p.x, ly);
        ctx.restore();
      }

      for (const pt of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, pt.life * 2.4);
        ctx.fillStyle = pt.color;
        if (pt.isSplinter) {
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot ?? 0);
          ctx.beginPath();
          ctx.moveTo(-pt.size * 1.4, -1.6);
          ctx.lineTo(pt.size * 1.5, 0);
          ctx.lineTo(-pt.size * 1.1, 2.2);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      for (const fl of floatLabels) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, fl.life * 1.4);
        ctx.font = '800 17px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = fl.color;
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 3;
        ctx.strokeText(fl.text, fl.x, fl.y);
        ctx.fillText(fl.text, fl.x, fl.y);
        ctx.restore();
      }

      ctx.restore();
      endFullStage(ctx);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      if (clearCountdownTimeoutId !== null) window.clearTimeout(clearCountdownTimeoutId);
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
        throwReqRef.current[1] = true;
      } else if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'enter'].includes(k) && playerCount >= 2) {
        throwReqRef.current[2] = true;
      } else if (['i', 'j', 'k', 'l', 'u'].includes(k) && playerCount >= 3) {
        throwReqRef.current[3] = true;
      } else if (['t', 'f', 'g', 'h', 'r'].includes(k) && playerCount === 4) {
        throwReqRef.current[4] = true;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playerCount, togglePause]);

  const renderThrowCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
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
          throwReqRef.current[slotId] = true;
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
        <div className="flex items-center gap-1 text-sm sm:text-base font-extrabold">
          <Swords className="h-4 w-4" aria-hidden="true" />
          <span>{slot.label}</span>
        </div>
        <div className="mt-0.5 font-mono text-[11px] sm:text-xs tabular-nums opacity-95">
          {scoreObj?.score ?? 0} pts
        </div>
        <div className="text-[10px] sm:text-[11px] font-bold opacity-85">THROW</div>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Knife Hit"
        subtitle="Hit clean timber (+1) & slice Apples/Gems (+3) · Zero-lag precision!"
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <span
            className={`rounded-full bg-[#141824] px-3 py-0.5 font-mono text-sm sm:text-base font-extrabold tabular-nums shadow-xs ${
              timeLeft <= 5 ? 'text-rose-400 animate-pulse' : 'text-amber-300'
            }`}
          >
            {timeLeft}s
          </span>
        }
      />

      <div className="relative flex flex-1 w-full h-full overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" />

        {countdownText && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
            <div className="font-display text-6xl sm:text-7xl font-extrabold text-amber-300 drop-shadow-[0_6px_28px_rgba(250,204,21,0.75)]">
              {countdownText}
            </div>
          </div>
        )}

        {playerCount === 1 ? (
          renderThrowCorner(1, 'absolute bottom-2.5 left-1/2 -translate-x-1/2')
        ) : playerCount === 2 ? (
          <>
            {renderThrowCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderThrowCorner(2, 'absolute top-2.5 right-2.5')}
          </>
        ) : (
          <>
            {renderThrowCorner(1, 'absolute bottom-2.5 left-2.5')}
            {renderThrowCorner(2, 'absolute bottom-2.5 right-2.5')}
            {renderThrowCorner(3, 'absolute top-2.5 left-2.5')}
            {renderThrowCorner(4, 'absolute top-2.5 right-2.5')}
          </>
        )}
      </div>

      {isPaused && !result && (
        <GamePauseOverlay
          gameTitle="Knife Hit"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Knife Hit"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
