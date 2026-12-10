import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Hand, Shield } from 'lucide-react';
import { PLAYER_SLOTS } from '../../data/games';
import { soundEngine } from '../../utils/sound';
import { beginFullStage, endFullStage } from '../../utils/canvasStage';
import { GamePauseOverlay } from './GamePauseOverlay';
import { GameResultOverlay } from './GameResultOverlay';
import { GameTopBar } from './GameTopBar';
import { useGameModeContext } from './modeContext';
import { ActiveGameProps, MatchResult } from './types';

interface StrikerState {
  id: 1 | 2 | 3 | 4;
  name: string;
  isAi: boolean;
  color: string;
  glow: string;
  metallicGradient: string;
  metallicRim: string;
  goals: number;
  kicks: Array<'goal' | 'saved' | 'post'>;
}

const ARENA_W = 1040;
const ARENA_H = 600;

const GOAL_L = 260;
const GOAL_R = 780;
const GOAL_T = 130;
const GOAL_B = 314;
const GOAL_W = GOAL_R - GOAL_L;
const GOAL_H = GOAL_B - GOAL_T;
const PENALTY_X = ARENA_W / 2;
const PENALTY_Y = 510;

export const SoccerPenaltyGame: React.FC<ActiveGameProps> = ({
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
  const [statusPrompt, setStatusPrompt] = useState<string>('Get ready for kickoff...');
  const [hudStrikers, setHudStrikers] = useState<StrikerState[]>([]);
  const [activeKickerId, setActiveKickerId] = useState<1 | 2 | 3 | 4>(1);
  const [activeKeeperId, setActiveKeeperId] = useState<1 | 2 | 3 | 4>(2);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [pressedPads, setPressedPads] = useState<Record<number, boolean>>({});

  const isPausedRef = useRef(false);
  const resultRef = useRef<MatchResult | null>(null);
  resultRef.current = result;

  const keysHeldRef = useRef<Set<string>>(new Set());
  const padHoldRef = useRef<Record<number, boolean>>({});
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
    setMatchSeed((s) => s + 1);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const totalParticipants = playerCount === 1 ? 2 : playerCount;
    const kicksPerPlayer = totalParticipants <= 2 ? 5 : 3;

    const strikers: StrikerState[] = [];
    for (let i = 0; i < totalParticipants; i++) {
      const slot = PLAYER_SLOTS[i];
      const isAi = playerCount === 1 && slot.id > 1;
      strikers.push({
        id: slot.id,
        name: isAi ? `AI ${slot.colorName}` : `${slot.label} ${slot.colorName}`,
        isAi,
        color: slot.hex,
        glow: slot.glowRgba,
        metallicGradient: slot.metallicGradient,
        metallicRim: slot.metallicRim,
        goals: 0,
        kicks: [],
      });
    }

    const turnQueue: number[] = [];
    for (let r = 0; r < kicksPerPlayer; r++) {
      for (let p = 0; p < totalParticipants; p++) {
        turnQueue.push(p);
      }
    }

    let turnIndex = 0;
    let phase: 'AIMING' | 'FLIGHT' | 'RICOCHET' | 'OUTCOME' = 'AIMING';
    let phaseTimer = 0;
    let aimPhase = 0;
    let aimTargetX = ARENA_W / 2;
    let aimTargetY = GOAL_T + GOAL_H * 0.45;
    let power = 0;
    let isCharging = false;

    // Ball state
    let ballX = PENALTY_X;
    let ballY = PENALTY_Y;
    let ballStartX = PENALTY_X;
    let ballStartY = PENALTY_Y;
    let ballTargetX = PENALTY_X;
    let ballTargetY = GOAL_T + 70;
    let ballVx = 0;
    let ballVy = 0;
    let ballCurve = 0;
    let ballProgress = 0;
    let ballSpin = 0;
    let ballTrail: Array<{ x: number; y: number; r: number }> = [];

    // Articulated Goalkeeper state
    let keeperX = ARENA_W / 2;
    let keeperY = GOAL_B - 18;
    let keeperAirY = 0;
    let keeperTargetAirY = 18;
    let keeperDiveDir: -1 | 0 | 1 = 0;
    let keeperTargetX = ARENA_W / 2;
    let keeperTilt = 0;
    let keeperReach = 0;
    let keeperHighShot = false;
    let keeperDiveDustSpawned = false;
    let keeperGloveTrail: Array<{ x: number; y: number; alpha: number }> = [];
    let manualDiveHint: -1 | 0 | 1 = 0;

    // Net ripple, floodlights, & FX
    let netRippleX = ARENA_W / 2;
    let netRippleY = GOAL_T + 70;
    let netRippleMag = 0;
    let goalFlash = 0;
    let postShake = 0;
    let outcomeBanner = '';
    let outcomeColor = '#22C55E';
    const particles: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      color: string;
      life: number;
      size: number;
    }> = [];

    let countdownTimer = 2.4;
    let lastCountdown = 3;
    let elapsed = 0;
    let finished = false;
    let rafId = 0;
    let lastTime = performance.now();

    const syncHud = () => {
      setHudStrikers(strikers.map((s) => ({ ...s, kicks: [...s.kicks] })));
      const kIdx = turnQueue[turnIndex] ?? 0;
      const dIdx = (kIdx + 1) % totalParticipants;
      const kicker = strikers[kIdx];
      const keeper = strikers[dIdx];
      setActiveKickerId(kicker.id);
      setActiveKeeperId(keeper.id);
      setStatusPrompt(
        kicker.isAi
          ? `AI KICKING · ${keeper.isAi ? '' : `${keeper.name}: Tap/Drag Corner to Dive Keeper!`}`
          : `${kicker.name} KICKING · Hold & Release to Shoot!`
      );
    };

    const resetTurn = () => {
      phase = 'AIMING';
      phaseTimer = 0;
      power = 0;
      isCharging = false;
      ballX = PENALTY_X;
      ballY = PENALTY_Y;
      ballVx = 0;
      ballVy = 0;
      ballProgress = 0;
      ballTrail = [];
      keeperX = ARENA_W / 2;
      keeperY = GOAL_B - 18;
      keeperAirY = 0;
      keeperTargetAirY = 18;
      keeperDiveDir = 0;
      keeperTargetX = ARENA_W / 2;
      keeperTilt = 0;
      keeperReach = 0;
      keeperHighShot = false;
      keeperDiveDustSpawned = false;
      keeperGloveTrail = [];
      manualDiveHint = 0;
      goalFlash = 0;
      postShake = 0;
      outcomeBanner = '';
      syncHud();
    };

    resetTurn();
    soundEngine.playCountdownTick(false);

    const spawnBurst = (x: number, y: number, color: string, count = 24) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 90 + Math.random() * 310;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * s,
          vy: Math.sin(a) * s - 70,
          color,
          life: 0.55 + Math.random() * 0.4,
          size: 3 + Math.random() * 4.5,
        });
      }
    };

    const getPlayerControl = (id: 1 | 2 | 3 | 4) => {
      const k = keysHeldRef.current;
      let steer = padSteerRef.current[id] ?? 0;
      let hold = Boolean(padHoldRef.current[id]);
      if (id === 1) {
        if (k.has('a')) steer = -1;
        if (k.has('d')) steer = 1;
        if (k.has(' ')) hold = true;
      } else if (id === 2) {
        if (k.has('arrowleft')) steer = -1;
        if (k.has('arrowright')) steer = 1;
        if (k.has('enter')) hold = true;
      } else if (id === 3) {
        if (k.has('j')) steer = -1;
        if (k.has('l')) steer = 1;
        if (k.has('u')) hold = true;
      } else if (id === 4) {
        if (k.has('f')) steer = -1;
        if (k.has('h')) steer = 1;
        if (k.has('r')) hold = true;
      }
      return { steer, hold };
    };

    const launchShot = (kicker: StrikerState, keeperCtrl: StrikerState) => {
      phase = 'FLIGHT';
      phaseTimer = 0;
      isCharging = false;
      ballStartX = PENALTY_X;
      ballStartY = PENALTY_Y;

      // Sweet spot (0.48 - 0.85) is crisp; max overdrive risks grazing posts or crossbar!
      const inSweetSpot = power >= 0.48 && power <= 0.85;
      const spread = inSweetSpot ? 10 : power > 0.85 ? 42 : 20;
      ballTargetX = Math.max(
        GOAL_L - 12,
        Math.min(GOAL_R + 12, aimTargetX + (Math.random() - 0.5) * spread)
      );
      const heightFactor = Math.min(1.06, 0.22 + power * 0.82);
      ballTargetY = GOAL_B - 24 - heightFactor * (GOAL_H - 22);
      ballCurve = ((aimTargetX - ARENA_W / 2) / (GOAL_W * 0.5)) * 56;
      ballProgress = 0;

      // Keeper dive decision
      if (!keeperCtrl.isAi && manualDiveHint !== 0) {
        keeperDiveDir = manualDiveHint;
      } else if (!keeperCtrl.isAi) {
        const ctrl = getPlayerControl(keeperCtrl.id);
        if (ctrl.steer < -0.25) keeperDiveDir = -1;
        else if (ctrl.steer > 0.25) keeperDiveDir = 1;
        else keeperDiveDir = Math.random() < 0.5 ? -1 : 1;
      } else {
        const r = Math.random();
        if (r < 0.42) {
          keeperDiveDir =
            ballTargetX < ARENA_W / 2 - 44 ? -1 : ballTargetX > ARENA_W / 2 + 44 ? 1 : 0;
        } else {
          const choices: Array<-1 | 0 | 1> = [-1, 0, 1];
          keeperDiveDir = choices[Math.floor(Math.random() * choices.length)];
        }
      }

      keeperTargetX =
        keeperDiveDir === -1
          ? Math.max(GOAL_L + 72, Math.min(ARENA_W / 2 - 58, ballTargetX < ARENA_W / 2 ? ballTargetX + 26 : GOAL_L + 96))
          : keeperDiveDir === 1
            ? Math.min(GOAL_R - 72, Math.max(ARENA_W / 2 + 58, ballTargetX > ARENA_W / 2 ? ballTargetX - 26 : GOAL_R - 96))
            : ARENA_W / 2;

      keeperHighShot = ballTargetY < GOAL_T + GOAL_H * 0.56;
      const desiredLift = Math.max(8, Math.min(54, (GOAL_B - 28 - ballTargetY) * 0.44));
      keeperTargetAirY = keeperDiveDir !== 0 ? desiredLift : keeperHighShot ? 40 : 6;
      keeperDiveDustSpawned = false;
      keeperGloveTrail = [];

      soundEngine.playSoccerKick();
      void kicker;
    };

    const drawStadium = (stage: ReturnType<typeof beginFullStage>) => {
      // Night Championship Sky
      const sky = ctx.createLinearGradient(0, stage.visibleTop, 0, 230);
      sky.addColorStop(0, '#040B1A');
      sky.addColorStop(0.65, '#0D2342');
      sky.addColorStop(1, '#163A5F');
      ctx.fillStyle = sky;
      ctx.fillRect(stage.visibleLeft, stage.visibleTop, stage.visibleW, 250 - stage.visibleTop);

      // Dynamic Floodlight Beams (pulse brightly on goals)
      const beamAlpha = 0.22 + goalFlash * 0.35;
      ctx.save();
      const beamL = ctx.createLinearGradient(110, stage.visibleTop, 460, 360);
      beamL.addColorStop(0, `rgba(224, 242, 254, ${beamAlpha})`);
      beamL.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.fillStyle = beamL;
      ctx.beginPath();
      ctx.moveTo(70, stage.visibleTop);
      ctx.lineTo(150, stage.visibleTop);
      ctx.lineTo(600, 380);
      ctx.lineTo(260, 380);
      ctx.closePath();
      ctx.fill();

      const beamR = ctx.createLinearGradient(ARENA_W - 110, stage.visibleTop, ARENA_W - 460, 360);
      beamR.addColorStop(0, `rgba(224, 242, 254, ${beamAlpha})`);
      beamR.addColorStop(1, 'rgba(224, 242, 254, 0)');
      ctx.fillStyle = beamR;
      ctx.beginPath();
      ctx.moveTo(ARENA_W - 70, stage.visibleTop);
      ctx.lineTo(ARENA_W - 150, stage.visibleTop);
      ctx.lineTo(ARENA_W - 260, 380);
      ctx.lineTo(ARENA_W - 600, 380);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Stadium Stands & Animated Crowd (jumps higher during goalFlash)
      ctx.fillStyle = '#091529';
      ctx.fillRect(stage.visibleLeft, 134, stage.visibleW, 126);
      const waveSpeed = goalFlash > 0 ? 18 : 5;
      const waveAmp = goalFlash > 0 ? 7 : 2.5;
      const crowdCount = Math.ceil(stage.visibleW / 14);
      for (let i = 0; i < crowdCount; i++) {
        const cx = stage.visibleLeft + i * 14 + 7;
        const cy = 152 + (i % 4) * 20 + Math.sin(elapsed * waveSpeed + i) * waveAmp;
        ctx.fillStyle =
          i % 7 === 0 ? '#FF3B5C' : i % 5 === 0 ? '#38BDF8' : i % 6 === 0 ? '#FACC15' : '#334155';
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Perimeter LED Ad Boards
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(stage.visibleLeft, 248, stage.visibleW, 24);
      ctx.strokeStyle = goalFlash > 0 ? '#FACC15' : '#22C55E';
      ctx.lineWidth = 2;
      ctx.strokeRect(stage.visibleLeft, 248, stage.visibleW, 24);

      // Mowed Grass Pitch
      const turf = ctx.createLinearGradient(0, 272, 0, stage.visibleBottom);
      turf.addColorStop(0, '#14532D');
      turf.addColorStop(0.5, '#15803D');
      turf.addColorStop(1, '#0F4D26');
      ctx.fillStyle = turf;
      ctx.fillRect(stage.visibleLeft, 272, stage.visibleW, stage.visibleBottom - 272);

      // Perspective Alternating Grass Stripes
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      const stripeW = ARENA_W / 8;
      const startStripe = Math.floor(stage.visibleLeft / stripeW);
      const endStripe = Math.ceil(stage.visibleRight / stripeW);
      for (let s = startStripe; s <= endStripe; s++) {
        if (((s % 2) + 2) % 2 !== 0) continue;
        const x1 = s * stripeW;
        ctx.beginPath();
        ctx.moveTo(x1, 272);
        ctx.lineTo(x1 + stripeW, 272);
        ctx.lineTo(x1 + stripeW * 1.08 - 36, stage.visibleBottom);
        ctx.lineTo(x1 * 1.08 - 36, stage.visibleBottom);
        ctx.closePath();
        ctx.fill();
      }

      // Crisp Chalk Penalty Box & Spot
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(stage.visibleLeft, GOAL_B + 2);
      ctx.lineTo(stage.visibleRight, GOAL_B + 2);
      ctx.moveTo(140, GOAL_B + 2);
      ctx.lineTo(44, stage.visibleBottom);
      ctx.moveTo(ARENA_W - 140, GOAL_B + 2);
      ctx.lineTo(ARENA_W - 44, stage.visibleBottom);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(PENALTY_X, PENALTY_Y + 6, 13, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    };

    const drawGoalAndNet = () => {
      const shakeX = postShake > 0 ? Math.sin(elapsed * 75) * postShake * 5 : 0;
      const shakeY = postShake > 0 ? Math.cos(elapsed * 65) * postShake * 3 : 0;
      ctx.save();
      ctx.translate(shakeX, shakeY);

      const backInset = 36;
      const backL = GOAL_L + backInset;
      const backR = GOAL_R - backInset;
      const backT = GOAL_T + 20;
      const backB = GOAL_B - 14;

      // Shaded Goal Interior Backdrop
      ctx.fillStyle = 'rgba(4, 11, 24, 0.56)';
      ctx.fillRect(GOAL_L, GOAL_T, GOAL_W, GOAL_H);

      // Perspective Nylon Net Mesh with Billowing Ripple
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.36)';
      ctx.lineWidth = 1.4;
      const cols = 20;
      for (let i = 0; i <= cols; i++) {
        const t = i / cols;
        const fx = GOAL_L + t * GOAL_W;
        const bx = backL + t * (backR - backL);
        const dist = Math.hypot(bx - netRippleX, backT + 50 - netRippleY);
        const ripple = netRippleMag * Math.max(0, 1 - dist / 160) * Math.sin(elapsed * 26);
        ctx.beginPath();
        ctx.moveTo(fx, GOAL_T);
        ctx.quadraticCurveTo((fx + bx) * 0.5 + ripple, backT + 24, bx + ripple, backB);
        ctx.stroke();
      }
      const rows = 9;
      for (let j = 0; j <= rows; j++) {
        const t = j / rows;
        const y = backT + t * (backB - backT);
        const ripple = netRippleMag * Math.sin(elapsed * 22 + j) * 0.5;
        ctx.beginPath();
        ctx.moveTo(backL, y);
        ctx.quadraticCurveTo(ARENA_W / 2, y + ripple, backR, y);
        ctx.stroke();
      }
      ctx.restore();

      // Side Support Stanchions
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(GOAL_L, GOAL_T);
      ctx.lineTo(backL, backT);
      ctx.lineTo(backL, backB);
      ctx.moveTo(GOAL_R, GOAL_T);
      ctx.lineTo(backR, backT);
      ctx.lineTo(backR, backB);
      ctx.stroke();

      // Metallic Cylindrical Goalposts & Crossbar
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.moveTo(GOAL_L + 3, GOAL_B + 2);
      ctx.lineTo(GOAL_L + 3, GOAL_T + 3);
      ctx.lineTo(GOAL_R + 3, GOAL_T + 3);
      ctx.lineTo(GOAL_R + 3, GOAL_B + 2);
      ctx.stroke();

      const postGrad = ctx.createLinearGradient(GOAL_L, GOAL_T, GOAL_R, GOAL_B);
      postGrad.addColorStop(0, '#FFFFFF');
      postGrad.addColorStop(0.5, '#E2E8F0');
      postGrad.addColorStop(1, '#FFFFFF');
      ctx.strokeStyle = postGrad;
      ctx.lineWidth = 10.5;
      ctx.beginPath();
      ctx.moveTo(GOAL_L, GOAL_B);
      ctx.lineTo(GOAL_L, GOAL_T);
      ctx.lineTo(GOAL_R, GOAL_T);
      ctx.lineTo(GOAL_R, GOAL_B);
      ctx.stroke();

      ctx.restore();
    };

    const drawKeeperLimb = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      wStart: number,
      wEnd: number,
      fill: string,
      stroke = '#090F1E'
    ) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      ctx.beginPath();
      ctx.moveTo(x1 + nx * wStart, y1 + ny * wStart);
      ctx.lineTo(x2 + nx * wEnd, y2 + ny * wEnd);
      ctx.lineTo(x2 - nx * wEnd, y2 - ny * wEnd);
      ctx.lineTo(x1 - nx * wStart, y1 - ny * wStart);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    };

    const drawKeeperGlove = (
      gx: number,
      gy: number,
      angle: number,
      keeperColor: string,
      flipThumb = 1
    ) => {
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(angle);

      // Wrist strap
      ctx.fillStyle = keeperColor;
      ctx.strokeStyle = '#090F1E';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-6, 4, 12, 7, 3);
      ctx.fill();
      ctx.stroke();

      // Padded latex palm
      const palmGrad = ctx.createLinearGradient(-8, -11, 8, 6);
      palmGrad.addColorStop(0, '#FFFFFF');
      palmGrad.addColorStop(0.65, '#E2E8F0');
      palmGrad.addColorStop(1, '#94A3B8');
      ctx.fillStyle = palmGrad;
      ctx.beginPath();
      ctx.roundRect(-8.5, -11, 17, 16, 6);
      ctx.fill();
      ctx.stroke();

      // Thumb contour
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.ellipse(flipThumb * 8.5, -2, 3.8, 5.5, flipThumb * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Accent grip ribs
      ctx.strokeStyle = keeperColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-4, -6);
      ctx.lineTo(4, -6);
      ctx.moveTo(-4, -2);
      ctx.lineTo(4, -2);
      ctx.stroke();

      ctx.restore();
    };

    const drawGoalkeeper = (keeperColor: string) => {
      // Soft motion trail behind diving gloves
      for (const tr of keeperGloveTrail) {
        ctx.save();
        ctx.globalAlpha = tr.alpha * 0.38;
        ctx.fillStyle = keeperColor;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Ground turf shadow stays anchored on the pitch beneath airborne keeper
      ctx.save();
      const shadowScale = Math.max(0.62, 1 - keeperAirY / 110);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.38 * shadowScale})`;
      const shadowStretch = (28 + Math.abs(keeperTilt) * 26) * shadowScale;
      ctx.beginPath();
      ctx.ellipse(keeperX, keeperY + 24, shadowStretch, 8.5 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const isAiming = phase === 'AIMING';
      const shufflePhase = elapsed * 5.2;
      const bounceY = isAiming ? Math.abs(Math.sin(shufflePhase * 1.4)) * 3.5 : 0;
      const readyLean = isAiming ? Math.cos(shufflePhase) * 0.06 : 0;

      ctx.save();
      ctx.translate(keeperX, keeperY - keeperAirY + bounceY);
      ctx.scale(1.18, 1.18);
      ctx.rotate(keeperTilt + readyLean);

      const isSideDive = keeperDiveDir !== 0 && keeperReach > 0.12;
      const dir = keeperDiveDir === 0 ? 1 : keeperDiveDir;

      // 1) ARTICULATED LEGS (thighs/shorts, knees, socks, sculpted cleats)
      if (isSideDive) {
        // Diving athletic stride: trailing push-off leg extended, lead leg tucked knee-up!
        const r = keeperReach;
        const hipLeadX = dir * 6;
        const hipTrailX = -dir * 7;

        // Trailing push-off leg
        const trailKneeX = -dir * (10 + r * 14);
        const trailKneeY = 14 + r * 4;
        const trailFootX = -dir * (18 + r * 24);
        const trailFootY = 26 + r * 4;
        drawKeeperLimb(hipTrailX, 0, trailKneeX, trailKneeY, 7.5, 5.5, '#0F172A');
        drawKeeperLimb(trailKneeX, trailKneeY, trailFootX, trailFootY, 5.2, 3.8, keeperColor);
        // Cleat
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#090F1E';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(trailFootX - dir * 3, trailFootY + 2, 7.5, 4.2, -dir * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Lead tucked knee leg
        const leadKneeX = dir * (11 + r * 7);
        const leadKneeY = 10 - r * 5;
        const leadFootX = dir * (4 - r * 4);
        const leadFootY = 22 - r * 2;
        drawKeeperLimb(hipLeadX, 0, leadKneeX, leadKneeY, 7.8, 5.8, '#0F172A');
        drawKeeperLimb(leadKneeX, leadKneeY, leadFootX, leadFootY, 5.4, 3.9, keeperColor);
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.ellipse(leadFootX + dir * 3, leadFootY + 2, 7.5, 4.2, dir * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (!isAiming && keeperDiveDir === 0 && !keeperHighShot) {
        // Low center smother crouch: knees dropped athletically inward
        drawKeeperLimb(-7, 2, -14, 13, 7.5, 5.5, '#0F172A');
        drawKeeperLimb(-14, 13, -10, 23, 5.2, 3.8, keeperColor);
        drawKeeperLimb(7, 2, 14, 13, 7.5, 5.5, '#0F172A');
        drawKeeperLimb(14, 13, 10, 23, 5.2, 3.8, keeperColor);
        for (const fx of [-11, 11]) {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#090F1E';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(fx, 24, 7, 4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else if (!isAiming && keeperDiveDir === 0 && keeperHighShot) {
        // Acrobatic center leap: one knee driven high, one leg pushing down
        drawKeeperLimb(-7, 2, -10, 15, 7.5, 5.5, '#0F172A');
        drawKeeperLimb(-10, 15, -12, 27, 5.2, 3.8, keeperColor);
        drawKeeperLimb(7, 0, 15, 7, 7.8, 5.6, '#0F172A');
        drawKeeperLimb(15, 7, 8, 19, 5.2, 3.8, keeperColor);
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#090F1E';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(-12, 28, 7, 4, 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(8, 20, 7, 4, -0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Ready Crouch Stance: balanced shoulder-width bent knees, poised on balls of feet
        const stepL = Math.max(0, Math.sin(shufflePhase * 1.4)) * 2.5;
        const stepR = Math.max(0, -Math.sin(shufflePhase * 1.4)) * 2.5;
        drawKeeperLimb(-7, 1, -13, 12 - stepL * 0.4, 7.5, 5.5, '#0F172A');
        drawKeeperLimb(-13, 12 - stepL * 0.4, -11, 23 - stepL, 5.2, 3.8, keeperColor);
        drawKeeperLimb(7, 1, 13, 12 - stepR * 0.4, 7.5, 5.5, '#0F172A');
        drawKeeperLimb(13, 12 - stepR * 0.4, 11, 23 - stepR, 5.2, 3.8, keeperColor);

        for (const foot of [
          { x: -12, y: 24 - stepL, a: -0.1 },
          { x: 12, y: 24 - stepR, a: 0.1 },
        ]) {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#090F1E';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(foot.x, foot.y, 7.2, 4, foot.a, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // 2) ATHLETIC SHORTS WAISTBAND
      ctx.fillStyle = '#0F172A';
      ctx.strokeStyle = '#090F1E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -4, 28, 10, 4);
      ctx.fill();
      ctx.stroke();

      // 3) TAPERED PRO KEEPER JERSEY TORSO
      const jGrad = ctx.createLinearGradient(-16, -34, 16, 2);
      jGrad.addColorStop(0, '#FEF08A');
      jGrad.addColorStop(0.45, '#FACC15');
      jGrad.addColorStop(1, '#EA580C');
      ctx.fillStyle = jGrad;
      ctx.strokeStyle = '#090F1E';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-17, -30);
      ctx.quadraticCurveTo(0, -35, 17, -30);
      ctx.lineTo(13, -2);
      ctx.lineTo(-13, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Jersey defender chevron & crest
      ctx.fillStyle = keeperColor;
      ctx.beginPath();
      ctx.moveTo(-15, -20);
      ctx.lineTo(0, -14);
      ctx.lineTo(15, -20);
      ctx.lineTo(14, -12);
      ctx.lineTo(0, -6);
      ctx.lineTo(-14, -12);
      ctx.closePath();
      ctx.fill();

      // Jersey collar
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(0, -31, 6, 0, Math.PI);
      ctx.fill();

      // 4) HEAD, HAIR & FOCUSED EYES
      ctx.fillStyle = '#FDBA74';
      ctx.strokeStyle = '#090F1E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -42, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Sculpted hair & brow
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(0, -45, 11.2, Math.PI * 0.96, Math.PI * 2.04);
      ctx.quadraticCurveTo(0, -48, -11, -44);
      ctx.fill();

      ctx.fillStyle = '#090F1E';
      ctx.beginPath();
      ctx.arc(-4, -41, 1.5, 0, Math.PI * 2);
      ctx.arc(4, -41, 1.5, 0, Math.PI * 2);
      ctx.fill();

      // 5) ARTICULATED ARMS & PADDED GLOVES
      const sleeveGrad = '#FACC15';
      if (isSideDive) {
        const r = keeperReach;
        // Lead arm stretches cleanly along the dive vector; trailing arm tucks/follows naturally
        const leadElbowX = dir * (22 + r * 10);
        const leadElbowY = -36 - r * 14;
        const leadHandX = dir * (26 + r * 26);
        const leadHandY = -44 - r * 24;

        const trailElbowX = -dir * (16 - r * 4);
        const trailElbowY = -18 - r * 6;
        const trailHandX = dir * (4 + r * 14);
        const trailHandY = -26 - r * 22;

        drawKeeperLimb(dir * 14, -28, leadElbowX, leadElbowY, 5.5, 4.5, sleeveGrad);
        drawKeeperLimb(leadElbowX, leadElbowY, leadHandX, leadHandY, 4.5, 3.6, '#F59E0B');

        drawKeeperLimb(-dir * 14, -27, trailElbowX, trailElbowY, 5.5, 4.5, sleeveGrad);
        drawKeeperLimb(trailElbowX, trailElbowY, trailHandX, trailHandY, 4.5, 3.6, '#F59E0B');

        drawKeeperGlove(trailHandX, trailHandY, dir * 0.4, keeperColor, -dir);
        drawKeeperGlove(leadHandX, leadHandY, dir * 0.55, keeperColor, dir);
      } else if (!isAiming && keeperDiveDir === 0 && keeperHighShot) {
        // High center fingertip parry: both arms shooting upward with elbows bent slightly
        const r = keeperReach;
        drawKeeperLimb(-15, -28, -21, -40 - r * 8, 5.5, 4.4, sleeveGrad);
        drawKeeperLimb(-21, -40 - r * 8, -11, -54 - r * 18, 4.4, 3.5, '#F59E0B');
        drawKeeperLimb(15, -28, 21, -40 - r * 8, 5.5, 4.4, sleeveGrad);
        drawKeeperLimb(21, -40 - r * 8, 11, -54 - r * 18, 4.4, 3.5, '#F59E0B');
        drawKeeperGlove(-11, -54 - r * 18, -0.18, keeperColor, 1);
        drawKeeperGlove(11, -54 - r * 18, 0.18, keeperColor, -1);
      } else if (!isAiming && keeperDiveDir === 0 && !keeperHighShot) {
        // Low center smother block: gloves sweeping together down in front of thighs
        drawKeeperLimb(-15, -26, -20, -13, 5.5, 4.4, sleeveGrad);
        drawKeeperLimb(-20, -13, -9, 2, 4.4, 3.5, '#F59E0B');
        drawKeeperLimb(15, -26, 20, -13, 5.5, 4.4, sleeveGrad);
        drawKeeperLimb(20, -13, 9, 2, 4.4, 3.5, '#F59E0B');
        drawKeeperGlove(-9, 2, Math.PI + 0.2, keeperColor, -1);
        drawKeeperGlove(9, 2, Math.PI - 0.2, keeperColor, 1);
      } else {
        // Ready Crouch Stance: elbows out slightly, gloves poised forward in front of torso!
        const glovePulse = Math.sin(shufflePhase * 1.4) * 2.5;
        drawKeeperLimb(-15, -27, -23, -15, 5.4, 4.4, sleeveGrad);
        drawKeeperLimb(-23, -15, -16, -8 + glovePulse, 4.4, 3.6, '#F59E0B');
        drawKeeperLimb(15, -27, 23, -15, 5.4, 4.4, sleeveGrad);
        drawKeeperLimb(23, -15, 16, -8 - glovePulse, 4.4, 3.6, '#F59E0B');

        drawKeeperGlove(-16, -8 + glovePulse, 0.28, keeperColor, 1);
        drawKeeperGlove(16, -8 - glovePulse, -0.28, keeperColor, -1);
      }

      ctx.restore();
    };

    const drawSoccerBall = (x: number, y: number, r: number, spin: number, shadowY: number) => {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(x + 2, shadowY + 4, r * 0.95, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 1; i < ballTrail.length; i++) {
        const pt = ballTrail[i];
        ctx.save();
        ctx.globalAlpha = (i / ballTrail.length) * 0.42;
        ctx.fillStyle = '#38BDF8';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const bGrad = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, 2, x, y, r);
      bGrad.addColorStop(0, '#FFFFFF');
      bGrad.addColorStop(0.7, '#E2E8F0');
      bGrad.addColorStop(1, '#64748B');
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#0F172A';
      ctx.stroke();

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(spin);
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        const px = Math.cos(a) * r * 0.38;
        const py = Math.sin(a) * r * 0.38;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5 + 0.3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78, r * 0.22, 0, Math.PI * 2);
        ctx.fill();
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

      elapsed += dt;
      netRippleMag *= Math.pow(0.05, dt);
      goalFlash = Math.max(0, goalFlash - dt * 1.4);
      postShake = Math.max(0, postShake - dt * 2.4);

      const kickerIdx = turnQueue[turnIndex] ?? 0;
      const keeperIdx = (kickerIdx + 1) % totalParticipants;
      const kicker = strikers[kickerIdx];
      const keeperCtrl = strikers[keeperIdx];

      if (countdownTimer > 0) {
        countdownTimer -= dt;
        const ceil = Math.ceil(countdownTimer);
        if (ceil !== lastCountdown && ceil > 0) {
          lastCountdown = ceil;
          setCountdownText(String(ceil));
          soundEngine.playCountdownTick(false);
        }
        if (countdownTimer <= 0) {
          setCountdownText('KICKOFF!');
          soundEngine.playCountdownTick(true);
          window.setTimeout(() => setCountdownText(''), 550);
        }
      } else if (!finished) {
        phaseTimer += dt;

        if (phase === 'AIMING') {
          aimPhase += dt * 2.55;
          aimTargetX = ARENA_W / 2 + Math.sin(aimPhase) * (GOAL_W * 0.48);
          aimTargetY = GOAL_T + GOAL_H * 0.46 - Math.cos(aimPhase * 2) * 44;

          keeperX = ARENA_W / 2 + Math.sin(elapsed * 4.2) * 26;
          if (!keeperCtrl.isAi) {
            const defCtrl = getPlayerControl(keeperCtrl.id);
            if (defCtrl.steer < -0.25) manualDiveHint = -1;
            else if (defCtrl.steer > 0.25) manualDiveHint = 1;
          }

          if (kicker.isAi) {
            if (phaseTimer > 0.72) {
              isCharging = true;
              power = Math.min(0.86, power + dt * 1.45);
              if (power >= 0.74) {
                launchShot(kicker, keeperCtrl);
              }
            }
          } else {
            const ctrl = getPlayerControl(kicker.id);
            if (ctrl.hold) {
              isCharging = true;
              power = Math.min(1, power + dt * 1.48);
            } else if (isCharging) {
              launchShot(kicker, keeperCtrl);
            } else if (phaseTimer > 5.5) {
              power = 0.62;
              launchShot(kicker, keeperCtrl);
            }
          }
        } else if (phase === 'FLIGHT') {
          ballProgress = Math.min(1, ballProgress + dt * 2.15);
          const t = ballProgress;
          const arcLift = Math.sin(t * Math.PI) * 38;
          const curveOffset = Math.sin(t * Math.PI) * ballCurve;
          ballX = ballStartX + (ballTargetX - ballStartX) * t + curveOffset;
          ballY = ballStartY + (ballTargetY - ballStartY) * t - arcLift;
          ballSpin += dt * 20;
          const curR = 23 - t * 9;
          ballTrail.push({ x: ballX, y: ballY, r: curR });
          if (ballTrail.length > 12) ballTrail.shift();

          // Articulated Keeper Full Athletic Dive / Parry
          if (!keeperDiveDustSpawned) {
            keeperDiveDustSpawned = true;
            spawnBurst(keeperX, keeperY + 18, '#86EFAC', 10);
          }
          keeperX += (keeperTargetX - keeperX) * Math.min(1, dt * 9.6);
          const diveEase = Math.min(1, t * 1.4);
          if (keeperDiveDir !== 0) {
            keeperTilt = keeperDiveDir * 1.36 * diveEase;
          } else if (keeperHighShot) {
            keeperTilt = (ballTargetX >= ARENA_W / 2 ? 0.22 : -0.22) * diveEase;
          } else {
            keeperTilt = 0;
          }
          keeperAirY = Math.sin(Math.min(1, diveEase * 0.95) * Math.PI) * keeperTargetAirY;
          keeperReach = Math.min(1, t * 1.9);

          if (keeperDiveDir !== 0) {
            keeperGloveTrail.push({
              x: keeperX + Math.sin(keeperTilt) * 56,
              y: keeperY - keeperAirY - Math.cos(keeperTilt) * 56,
              alpha: 1,
            });
            if (keeperGloveTrail.length > 8) keeperGloveTrail.shift();
          }

          if (ballProgress >= 1) {
            // 1) Check Post & Crossbar Ricochets!
            const hitLeftPost =
              Math.abs(ballTargetX - GOAL_L) < 16 &&
              ballTargetY >= GOAL_T - 12 &&
              ballTargetY <= GOAL_B + 8;
            const hitRightPost =
              Math.abs(ballTargetX - GOAL_R) < 16 &&
              ballTargetY >= GOAL_T - 12 &&
              ballTargetY <= GOAL_B + 8;
            const hitCrossbar =
              Math.abs(ballTargetY - GOAL_T) < 15 &&
              ballTargetX >= GOAL_L - 12 &&
              ballTargetX <= GOAL_R + 12;
            const wideMiss =
              ballTargetX < GOAL_L - 12 || ballTargetX > GOAL_R + 12 || ballTargetY < GOAL_T - 12;

            if (hitLeftPost || hitRightPost || hitCrossbar) {
              phase = 'RICOCHET';
              phaseTimer = 0;
              postShake = 1;
              kicker.kicks.push('post');
              outcomeBanner = hitCrossbar ? 'CROSSBAR CLANG!' : 'OFF THE POST!';
              outcomeColor = '#FACC15';
              ballVx = hitLeftPost ? 220 : hitRightPost ? -220 : (Math.random() - 0.5) * 160;
              ballVy = hitCrossbar ? -240 : 180;
              spawnBurst(ballX, ballY, '#FDE047', 26);
              soundEngine.playKnifeClang();
              syncHud();
            } else if (wideMiss) {
              phase = 'OUTCOME';
              phaseTimer = 0;
              kicker.kicks.push('post');
              outcomeBanner = 'WIDE MISS!';
              outcomeColor = '#F87171';
              soundEngine.playKeeperSave();
              syncHud();
            } else {
              // 2) Check Goalkeeper Save vs Goal (matched to glove reach & dive height)!
              const gloveZoneX = keeperX + keeperDiveDir * 44;
              const gloveZoneY = keeperY - keeperAirY - (keeperDiveDir === 0 && keeperHighShot ? 58 : 34);
              const caughtByKeeper =
                Math.abs(ballTargetX - gloveZoneX) < 66 &&
                Math.abs(ballTargetY - gloveZoneY) < 76 &&
                ballTargetY > GOAL_T + 10;

              phase = 'OUTCOME';
              phaseTimer = 0;

              if (caughtByKeeper) {
                kicker.kicks.push('saved');
                outcomeBanner = 'SAVED BY KEEPER!';
                outcomeColor = '#38BDF8';
                spawnBurst(ballX, ballY, '#38BDF8', 24);
                soundEngine.playKeeperSave();
              } else {
                kicker.goals += 1;
                kicker.kicks.push('goal');
                netRippleX = ballTargetX;
                netRippleY = ballTargetY;
                netRippleMag = 28;
                goalFlash = 1;
                outcomeBanner = `${kicker.isAi ? 'AI' : `P${kicker.id}`} GOAL!`;
                outcomeColor = kicker.color;
                spawnBurst(ballX, ballY, kicker.color, 38);
                soundEngine.playGoalHorn();
              }
              syncHud();
            }
          }
        } else if (phase === 'RICOCHET') {
          ballX += ballVx * dt;
          ballY += ballVy * dt;
          ballVy += 680 * dt;
          ballSpin += dt * 26;
          if (ballY > GOAL_B + 32) {
            ballY = GOAL_B + 32;
            ballVy = -Math.abs(ballVy) * 0.45;
          }
          if (phaseTimer > 1.2) {
            phase = 'OUTCOME';
            phaseTimer = 1.05;
          }
        } else if (phase === 'OUTCOME') {
          // Keeper slides smoothly back toward turf after the dive
          keeperAirY = Math.max(0, keeperAirY - dt * 65);
          for (const tr of keeperGloveTrail) tr.alpha = Math.max(0, tr.alpha - dt * 3);
          if (phaseTimer > 1.25) {
            turnIndex += 1;
            if (turnIndex >= turnQueue.length) {
              finished = true;
              const topGoals = Math.max(...strikers.map((s) => s.goals));
              const winners = strikers.filter((s) => s.goals === topGoals);
              let headline =
                winners.length === 1
                  ? `${winners[0].name} Wins Shootout!`
                  : 'Penalty Shootout Draw!';
              let winningHumanIds = winners.filter((w) => !w.isAi).map((w) => w.id);
              let isTeamWinner = (s: StrikerState) => s.goals === topGoals;

              if (selectedMode === '2v2') {
                const teamAGoals = strikers
                  .filter((s) => s.id === 1 || s.id === 3)
                  .reduce((sum, s) => sum + s.goals, 0);
                const teamBGoals = strikers
                  .filter((s) => s.id === 2 || s.id === 4)
                  .reduce((sum, s) => sum + s.goals, 0);
                if (teamAGoals > teamBGoals) {
                  headline = `Team A (P1+P3) Wins ${teamAGoals}-${teamBGoals}!`;
                  winningHumanIds = [1, 3];
                  isTeamWinner = (s) => s.id === 1 || s.id === 3;
                } else if (teamBGoals > teamAGoals) {
                  headline = `Team B (P2+P4) Wins ${teamBGoals}-${teamAGoals}!`;
                  winningHumanIds = [2, 4];
                  isTeamWinner = (s) => s.id === 2 || s.id === 4;
                } else {
                  headline = `2v2 Shootout Draw (${teamAGoals}-${teamBGoals})!`;
                  winningHumanIds = [1, 2, 3, 4];
                  isTeamWinner = () => true;
                }
              }

              const matchResult: MatchResult = {
                headline,
                subline: 'Championship Stadium Penalty Showdown complete.',
                winningHumanIds,
                entries: strikers.map((s) => ({
                  slotId: s.id,
                  name: s.name,
                  isAi: s.isAi,
                  colorHex: s.color,
                  scoreLabel: `${s.goals}/${kicksPerPlayer} GOALS`,
                  numericScore: s.goals,
                  isWinner: isTeamWinner(s),
                })),
              };
              soundEngine.playVictory();
              setResult(matchResult);
              onMatchComplete(matchResult);
            } else {
              resetTurn();
            }
          }
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 280 * dt;
        p.life -= dt;
        if (p.life <= 0) particles.splice(i, 1);
      }

      const stage = beginFullStage(ctx, canvas, ARENA_W, ARENA_H, '#0F4D26');
      drawStadium(stage);
      drawGoalAndNet();

      // Aiming Reticle & Curve Preview during AIMING
      if (countdownTimer <= 0 && phase === 'AIMING' && !kicker.isAi) {
        const inSweetSpot = power >= 0.48 && power <= 0.85;
        ctx.save();
        ctx.strokeStyle = isCharging ? (inSweetSpot ? '#4ADE80' : '#FACC15') : kicker.color;
        ctx.lineWidth = 3.5;
        ctx.setLineDash([8, 7]);
        ctx.beginPath();
        ctx.moveTo(PENALTY_X, PENALTY_Y);
        ctx.quadraticCurveTo(
          (PENALTY_X + aimTargetX) * 0.5 + (aimTargetX - ARENA_W / 2) * 0.22,
          (PENALTY_Y + aimTargetY) * 0.5 - 24,
          aimTargetX,
          aimTargetY
        );
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = isCharging ? (inSweetSpot ? '#4ADE80' : '#FACC15') : kicker.color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(aimTargetX, aimTargetY, 17 + (1 - power) * 7, 0, Math.PI * 2);
        ctx.stroke();

        if (isCharging) {
          ctx.fillStyle = 'rgba(9,5,20,0.85)';
          ctx.fillRect(PENALTY_X + 38, PENALTY_Y - 66, 18, 82);
          // Sweet Spot Marker Band
          ctx.fillStyle = 'rgba(74, 222, 128, 0.26)';
          ctx.fillRect(PENALTY_X + 38, PENALTY_Y - 54, 18, 28);

          const pGrad = ctx.createLinearGradient(0, PENALTY_Y + 14, 0, PENALTY_Y - 64);
          pGrad.addColorStop(0, '#22C55E');
          pGrad.addColorStop(0.68, '#FACC15');
          pGrad.addColorStop(1, '#EF4444');
          ctx.fillStyle = pGrad;
          ctx.fillRect(PENALTY_X + 40, PENALTY_Y + 14 - power * 76, 14, power * 76);

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(PENALTY_X + 38, PENALTY_Y - 66, 18, 82);
        }
        ctx.restore();
      }

      if (countdownTimer <= 0 && phase === 'AIMING' && !keeperCtrl.isAi && manualDiveHint !== 0) {
        ctx.save();
        ctx.font = '800 13px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = keeperCtrl.color;
        ctx.fillText(
          `KEEPER SET: ${manualDiveHint < 0 ? '← LEFT' : 'RIGHT →'}`,
          ARENA_W / 2,
          GOAL_T - 14
        );
        ctx.restore();
      }

      drawGoalkeeper(keeperCtrl.color);

      const curRadius = phase === 'FLIGHT' ? 27 - ballProgress * 10 : phase === 'OUTCOME' ? 17 : 27;
      const shadowY =
        phase === 'FLIGHT'
          ? PENALTY_Y + (GOAL_B - 10 - PENALTY_Y) * ballProgress
          : phase === 'RICOCHET'
            ? GOAL_B + 28
            : phase === 'OUTCOME'
              ? GOAL_B - 10
              : PENALTY_Y + 10;
      drawSoccerBall(ballX, ballY, curRadius, ballSpin, shadowY);

      for (const p of particles) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life * 1.4);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (outcomeBanner) {
        ctx.save();
        ctx.font = '900 46px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = '#090514';
        ctx.lineWidth = 8;
        ctx.strokeText(outcomeBanner, ARENA_W / 2, 96);
        ctx.fillStyle = outcomeColor;
        ctx.fillText(outcomeBanner, ARENA_W / 2, 96);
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
    padHoldRef.current[slotId] = true;
    padOriginXRef.current[slotId] = { x: e.clientX, pointerId: e.pointerId };
    padSteerRef.current[slotId] = 0;
    setPressedPads((prev) => ({ ...prev, [slotId]: true }));
  };

  const moveRoundPad = (slotId: 1 | 2 | 3 | 4, e: React.PointerEvent<HTMLButtonElement>) => {
    const origin = padOriginXRef.current[slotId];
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    padSteerRef.current[slotId] = Math.abs(dx) > 10 ? Math.max(-1, Math.min(1, dx / 40)) : 0;
  };

  const endRoundPad = (slotId: 1 | 2 | 3 | 4) => {
    padHoldRef.current[slotId] = false;
    padSteerRef.current[slotId] = 0;
    padOriginXRef.current[slotId] = null;
    setPressedPads((prev) => ({ ...prev, [slotId]: false }));
  };

  const renderRoundCorner = (slotId: 1 | 2 | 3 | 4, posClass: string) => {
    const hud = hudStrikers.find((h) => h.id === slotId);
    if (!hud || hud.isAi) return null;
    const slot = PLAYER_SLOTS.find((s) => s.id === slotId)!;
    const pressed = Boolean(pressedPads[slotId]);
    const isKicker = activeKickerId === slotId;
    const isKeeper = activeKeeperId === slotId;

    return (
      <button
        key={slotId}
        type="button"
        onPointerDown={(e) => startRoundPad(slotId, e)}
        onPointerMove={(e) => moveRoundPad(slotId, e)}
        onPointerUp={() => endRoundPad(slotId)}
        onPointerCancel={() => endRoundPad(slotId)}
        aria-label={`${slot.label} kick or dive keeper`}
        style={{
          ...(pressed || isKicker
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
          {isKeeper ? (
            <Shield className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Flame className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{slot.label}</span>
        </div>
        <span className="mt-0.5 text-[11px] sm:text-xs font-bold opacity-95 inline-flex items-center gap-0.5">
          <Hand className="h-3 w-3" aria-hidden="true" />
          {isKicker ? (pressed ? 'Shoot!' : 'Kick') : isKeeper ? 'Dive' : 'Wait'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative z-10 flex h-[100dvh] w-full flex-col overflow-hidden bg-transparent">
      <GameTopBar
        title="Soccer Penalty"
        subtitle={statusPrompt}
        soundEnabled={soundEnabled}
        isPaused={isPaused}
        onToggleSound={onToggleSound}
        onTogglePause={togglePause}
        onRestart={handleRestart}
        onExit={onExitLobby}
        centerHud={
          <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            {hudStrikers.map((h) => (
              <div
                key={h.id}
                className={`flex items-center gap-1.5 rounded-full border bg-[#141824] px-2 py-0.5 font-mono text-xs font-extrabold tabular-nums text-white shadow-xs ${
                  activeKickerId === h.id ? 'ring-2 ring-amber-400' : ''
                }`}
                style={{ borderColor: h.color }}
              >
                <span
                  className={`player-badge-round p${h.id} flex h-5 w-5 items-center justify-center text-[10px] font-extrabold`}
                  style={{
                    color: h.id === 4 ? '#422006' : h.id === 3 ? '#052E16' : '#FFFFFF',
                  }}
                >
                  {h.isAi ? 'AI' : `P${h.id}`}
                </span>
                <span>{h.goals}</span>
                <span className="flex items-center gap-0.5">
                  {h.kicks.map((k, idx) => (
                    <span
                      key={idx}
                      className={`h-2 w-2 rounded-full ${
                        k === 'goal'
                          ? 'bg-emerald-400'
                          : k === 'post'
                            ? 'bg-amber-400'
                            : 'bg-rose-400'
                      }`}
                    />
                  ))}
                </span>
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
            <div className="font-display text-5xl sm:text-7xl font-extrabold text-emerald-300 drop-shadow-[0_6px_28px_rgba(34,197,94,0.8)]">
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
          gameTitle="Soccer Penalty"
          onResume={resumeMatch}
          onRestart={handleRestart}
          onBackToLobby={onExitLobby}
        />
      )}

      {result && (
        <GameResultOverlay
          gameTitle="Soccer Penalty"
          result={result}
          onPlayAgain={handleRestart}
          onSurpriseNext={onSurpriseNextGame}
          onBackToLobby={onExitLobby}
        />
      )}
    </div>
  );
};
