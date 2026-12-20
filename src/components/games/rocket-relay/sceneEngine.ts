import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GameModeId, PLAYER_SLOTS, PlayerSlot } from '../../../data/games';
import { createRocketRelayTextures } from './textures';
import {
  BATON_GATES,
  createSprinterRig,
  createStadiumArena,
  LANE_WIDTH,
  SprinterRig,
  TRACK_LENGTH,
} from './models';

export interface RelayPlayerHud {
  slotId: 1 | 2 | 3 | 4;
  label: string;
  color: string;
  distanceM: number;
  progressPct: number;
  combo: number;
  turbo: boolean;
  inGate: boolean;
  finished: boolean;
  isAi: boolean;
  score: number;
  team: 'A' | 'B';
}

export interface RocketRelayHudSnapshot {
  phase: 'countdown' | 'playing' | 'ended';
  countdownValue: number;
  timeElapsed: number;
  players: RelayPlayerHud[];
  event: { id: number; text: string; color: string } | null;
}

export interface RocketRelayAudio {
  onBoost?: () => void;
  onPerfectPass?: (combo: number) => void;
  onWobble?: () => void;
  onFinish?: () => void;
  onCountdown?: (go: boolean) => void;
  onVictory?: () => void;
}

export interface RocketRelayController {
  setPaused: (paused: boolean) => void;
  restart: () => void;
  triggerTap: (slotId: number) => void;
  dispose: () => void;
}

interface Racer {
  slot: PlayerSlot;
  team: 'A' | 'B';
  isAi: boolean;
  lane: number;
  rig: SprinterRig;
  x: number;
  vx: number;
  z: number;
  turboTimer: number;
  wobbleTimer: number;
  passedGates: Set<number>;
  combo: number;
  score: number;
  finished: boolean;
  finishOrder: number;
  stride: number;
  aiTapTimer: number;
}

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
        String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      );
    }
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
      String(gl.getParameter(gl.RENDERER) || '')
    );
  } catch {
    return false;
  }
}

function getSlots(mode: GameModeId) {
  const byId = (id: number) => PLAYER_SLOTS.find((s) => s.id === id)!;
  switch (mode) {
    case '1p':
      return [
        { slot: byId(1), team: 'A' as const, isAi: false },
        { slot: byId(2), team: 'B' as const, isAi: true },
        { slot: byId(3), team: 'A' as const, isAi: true },
        { slot: byId(4), team: 'B' as const, isAi: true },
      ];
    case '2p':
      return [
        { slot: byId(1), team: 'A' as const, isAi: false },
        { slot: byId(2), team: 'B' as const, isAi: false },
      ];
    case '3p':
      return [
        { slot: byId(1), team: 'A' as const, isAi: false },
        { slot: byId(2), team: 'B' as const, isAi: false },
        { slot: byId(3), team: 'A' as const, isAi: false },
      ];
    case '2v2':
      return [
        { slot: byId(1), team: 'A' as const, isAi: false },
        { slot: byId(3), team: 'A' as const, isAi: false },
        { slot: byId(2), team: 'B' as const, isAi: false },
        { slot: byId(4), team: 'B' as const, isAi: false },
      ];
    default:
      return [
        { slot: byId(1), team: 'A' as const, isAi: false },
        { slot: byId(2), team: 'B' as const, isAi: false },
        { slot: byId(3), team: 'A' as const, isAi: false },
        { slot: byId(4), team: 'B' as const, isAi: false },
      ];
  }
}

export function createRocketRelayEngine(options: {
  container: HTMLElement;
  mode: GameModeId;
  onHudUpdate: (snap: RocketRelayHudSnapshot) => void;
  onMatchEnd: (winnerSlotId: 1 | 2 | 3 | 4, winnerTeam: 'A' | 'B' | null, scores: Record<number, number>) => void;
  audio: RocketRelayAudio;
}): RocketRelayController {
  const { container, mode, onHudUpdate, onMatchEnd, audio } = options;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const isSoftwareGl = detectSoftwareWebGL(renderer);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  if (!isSoftwareGl) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const w = Math.max(1, container.clientWidth || window.innerWidth);
  const h = Math.max(1, container.clientHeight || window.innerHeight);
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0f1b38');
  scene.fog = new THREE.FogExp2('#1c305c', 0.011);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();

  const camera = new THREE.PerspectiveCamera(48, w / h, 0.5, 220);
  const updateCam = (cw: number, ch: number) => {
    camera.aspect = cw / Math.max(1, ch);
    camera.fov = camera.aspect < 0.9 ? 62 : camera.aspect < 1.25 ? 52 : 46;
    camera.updateProjectionMatrix();
  };
  updateCam(w, h);

  scene.add(new THREE.HemisphereLight('#b8d4ff', '#162442', 1.1));
  const sun = new THREE.DirectionalLight('#fff5db', 2.35);
  sun.position.set(16, 28, 22);
  if (!isSoftwareGl) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
  }
  scene.add(sun);

  const rimLight = new THREE.DirectionalLight('#7dd3fc', 2.2);
  rimLight.position.set(-16, 13, -20);
  scene.add(rimLight);

  const warmKick = new THREE.DirectionalLight('#fde68a', 0.85);
  warmKick.position.set(18, 9, 20);
  scene.add(warmKick);

  const textures = createRocketRelayTextures(renderer.capabilities.getMaxAnisotropy());
  const arena = createStadiumArena(textures);
  scene.add(arena.root);

  const slotConfigs = getSlots(mode);
  const racers: Racer[] = slotConfigs.map((cfg, idx) => {
    const lane = idx;
    const z = (lane - 1.5) * LANE_WIDTH;
    const rig = createSprinterRig(cfg.slot.hex, textures);
    rig.root.position.set(0, 0, z);
    scene.add(rig.root);
    return {
      slot: cfg.slot,
      team: cfg.team,
      isAi: cfg.isAi,
      lane,
      rig,
      x: 0,
      vx: 0,
      z,
      turboTimer: 0,
      wobbleTimer: 0,
      passedGates: new Set(),
      combo: 0,
      score: 0,
      finished: false,
      finishOrder: 0,
      stride: idx * 1.2,
      aiTapTimer: 0.25,
    };
  });

  let phase: 'countdown' | 'playing' | 'ended' = 'countdown';
  let paused = false;
  let disposed = false;
  let countdownTimer = 2.6;
  let lastCountdown = 4;
  let timeElapsed = 0;
  let finishCounter = 0;
  let hudTimer = 0;
  let camX = 0;
  let elapsed = 0;
  let eventSeq = 1;
  let lastEvent: { id: number; text: string; color: string } | null = null;
  let eventTimer = 0;

  const pushEvent = (text: string, color: string) => {
    eventSeq += 1;
    lastEvent = { id: eventSeq, text, color };
    eventTimer = 1.45;
  };

  const applyTap = (r: Racer) => {
    if (phase !== 'playing' || r.finished) return;
    // Check if inside one of the 3 Baton-Pass Rhythm Timing Gates!
    const gate = BATON_GATES.find((gx) => Math.abs(r.x - gx) <= 4.1 && !r.passedGates.has(gx));
    if (gate !== undefined) {
      r.passedGates.add(gate);
      r.combo += 1;
      r.turboTimer = 2.15;
      r.vx = Math.max(r.vx, 22);
      r.score += 75 + r.combo * 25;
      pushEvent(`${r.slot.label} PERFECT PASS ×${r.combo}!`, '#facc15');
      audio.onPerfectPass?.(r.combo);
      return;
    }
    // Regular sprint pump boost
    if (r.wobbleTimer <= 0) {
      r.vx = Math.min(r.turboTimer > 0 ? 27 : 18.5, r.vx + 2.8);
      r.score += 4;
      if (Math.random() > 0.65) audio.onBoost?.();
    }
  };

  const emitHud = (force = false) => {
    if (!force && hudTimer > 0) return;
    hudTimer = 0.08;
    onHudUpdate({
      phase,
      countdownValue: Math.max(0, Math.ceil(countdownTimer)),
      timeElapsed,
      players: racers.map((r) => ({
        slotId: r.slot.id,
        label: r.slot.label,
        color: r.slot.hex,
        distanceM: Math.min(TRACK_LENGTH, Math.round(r.x)),
        progressPct: Math.min(100, Math.round((r.x / TRACK_LENGTH) * 100)),
        combo: r.combo,
        turbo: r.turboTimer > 0,
        inGate: BATON_GATES.some((gx) => Math.abs(r.x - gx) <= 4.1 && !r.passedGates.has(gx)),
        finished: r.finished,
        isAi: r.isAi,
        score: Math.round(r.score),
        team: r.team,
      })),
      event: eventTimer > 0 ? lastEvent : null,
    });
  };

  const finishMatch = () => {
    if (phase === 'ended') return;
    phase = 'ended';
    audio.onVictory?.();
    const scores: Record<number, number> = {};
    let best = racers[0];
    let teamA = 0;
    let teamB = 0;
    for (const r of racers) {
      const total = Math.round(r.score + r.x * 2);
      r.score = total;
      scores[r.slot.id] = total;
      if (r.team === 'A') teamA += total;
      else teamB += total;
      if (r.score > best.score) best = r;
    }
    const winnerTeam = mode === '2v2' ? (teamA >= teamB ? 'A' : 'B') : null;
    const winnerSlotId =
      mode === '2v2'
        ? (racers.find((r) => r.team === winnerTeam)?.slot.id ?? best.slot.id)
        : best.slot.id;
    emitHud(true);
    onMatchEnd(winnerSlotId, winnerTeam, scores);
  };

  const resetMatch = () => {
    finishCounter = 0;
    timeElapsed = 0;
    camX = 0;
    lastEvent = null;
    eventTimer = 0;
    racers.forEach((r) => {
      r.x = 0;
      r.vx = 0;
      r.turboTimer = 0;
      r.wobbleTimer = 0;
      r.passedGates.clear();
      r.combo = 0;
      r.score = 0;
      r.finished = false;
      r.finishOrder = 0;
      r.rig.root.position.set(0, 0, r.z);
    });
    phase = 'countdown';
    countdownTimer = 2.6;
    lastCountdown = 4;
    emitHud(true);
  };

  const step = (rawDt: number) => {
    const dt = Math.min(rawDt, 0.05);
    elapsed += dt;
    hudTimer -= dt;
    if (eventTimer > 0) eventTimer -= dt;

    // Pulse baton rhythm gates
    for (let i = 0; i < arena.gateMats.length; i++) {
      arena.gateMats[i].opacity = 0.38 + Math.sin(elapsed * 6 + i) * 0.2;
      arena.gateMats[i].color.setHex(
        racers.some((r) => Math.abs(r.x - BATON_GATES[i]) <= 4.1) ? 0xfacc15 : 0x38bdf8
      );
    }

    if (paused) return;

    if (phase === 'countdown') {
      countdownTimer -= dt;
      const cn = Math.ceil(countdownTimer);
      if (cn !== lastCountdown && cn > 0) {
        lastCountdown = cn;
        audio.onCountdown?.(false);
      }
      if (countdownTimer <= 0) {
        phase = 'playing';
        audio.onCountdown?.(true);
        pushEvent('ROCKET SPRINT!', '#38bdf8');
      }
      emitHud();
    } else if (phase === 'playing') {
      timeElapsed += dt;
      let leadX = 0;
      for (const r of racers) {
        if (r.turboTimer > 0) r.turboTimer -= dt;
        if (r.wobbleTimer > 0) r.wobbleTimer -= dt;

        if (!r.finished) {
          if (r.isAi) {
            r.aiTapTimer -= dt;
            const inGate = BATON_GATES.some((gx) => Math.abs(r.x - gx) <= 3.6 && !r.passedGates.has(gx));
            if (inGate && Math.random() < dt * 4.5) applyTap(r);
            else if (r.aiTapTimer <= 0) {
              r.aiTapTimer = 0.26 + Math.random() * 0.16;
              applyTap(r);
            }
          }

          // Slipstream chevron pad check
          for (const pad of arena.boostPads) {
            if (pad.lane === r.lane && Math.abs(r.x - pad.x) < 2.2) {
              if (r.turboTimer < 0.7) {
                r.turboTimer = 0.95;
                audio.onBoost?.();
              }
            }
          }

          // Smooth auto-cruise floor so every lane moves dynamically
          const baseCruise = r.turboTimer > 0 ? 22.5 : 10.5;
          r.vx = THREE.MathUtils.lerp(r.vx, baseCruise, dt * 2.2);
          r.x += r.vx * dt;

          if (r.x >= TRACK_LENGTH) {
            r.x = TRACK_LENGTH;
            r.finished = true;
            finishCounter += 1;
            r.finishOrder = finishCounter;
            r.score += Math.max(40, 260 - finishCounter * 55);
            audio.onFinish?.();
            pushEvent(`${r.slot.label} #${finishCounter} FINISH!`, r.slot.hex);
            if (finishCounter === 1) {
              finishMatch();
            }
          }
        }

        if (r.x > leadX) leadX = r.x;

        r.stride += dt * r.vx * 0.85;
        r.rig.root.position.set(r.x, 0, r.z);
        r.rig.body.rotation.x = r.turboTimer > 0 ? 0.34 : 0.14;
        r.rig.leftLeg.rotation.x = Math.sin(r.stride) * 0.75;
        r.rig.rightLeg.rotation.x = -Math.sin(r.stride) * 0.75;
        const flScale = r.turboTimer > 0 ? 1.85 + Math.sin(elapsed * 24) * 0.3 : 0.75;
        r.rig.flameL.scale.setScalar(flScale);
        r.rig.flameR.scale.setScalar(flScale);
        (r.rig.flameL.material as THREE.SpriteMaterial).color.setHex(r.turboTimer > 0 ? 0xfacc15 : 0x38bdf8);
        (r.rig.flameR.material as THREE.SpriteMaterial).color.setHex(r.turboTimer > 0 ? 0xfacc15 : 0x38bdf8);
      }

      camX = THREE.MathUtils.lerp(camX, leadX - 2.5, dt * 4.2);
      emitHud();
    }

    const camBack = camera.aspect < 0.9 ? 25.0 : camera.aspect < 1.25 ? 21.5 : 18.8;
    const camY = camera.aspect < 0.9 ? 13.0 : 10.6;
    camera.position.set(camX - 8.5, camY, camBack);
    camera.lookAt(camX + 5.0, 0.85, 0);
  };

  let rafId = 0;
  let timerId = 0;
  let lastTs = performance.now();
  const render = (ts: number) => {
    if (disposed) return;
    step((ts - lastTs) / 1000);
    lastTs = ts;
    renderer.render(scene, camera);
    if (isSoftwareGl) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        if (f) gl.deleteSync(f);
      }
      timerId = window.setTimeout(() => { rafId = requestAnimationFrame(render); }, 80);
    } else {
      rafId = requestAnimationFrame(render);
    }
  };

  const onResize = () => {
    if (disposed) return;
    const nw = Math.max(1, container.clientWidth || window.innerWidth);
    const nh = Math.max(1, container.clientHeight || window.innerHeight);
    updateCam(nw, nh);
    renderer.setSize(nw, nh, false);
  };
  window.addEventListener('resize', onResize);

  emitHud(true);
  step(0);
  renderer.render(scene, camera);
  rafId = requestAnimationFrame(render);

  return {
    setPaused: (v) => { paused = v; if (!paused) lastTs = performance.now(); },
    restart: () => { paused = false; resetMatch(); },
    triggerTap: (id) => {
      const r = racers.find((x) => x.slot.id === id);
      if (r && !r.isAi) applyTap(r);
    },
    dispose: () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      for (const r of racers) r.rig.dispose();
      arena.dispose();
      textures.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    },
  };
}
