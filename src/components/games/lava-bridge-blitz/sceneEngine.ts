import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GameModeId, PLAYER_SLOTS, PlayerSlot } from '../../../data/games';
import { createLavaBridgeTextures } from './textures';
import {
  BRIDGE_ROWS,
  COL_SPACING,
  createExplorerRig,
  createTempleBridgeArena,
  ExplorerRig,
  ROW_SPACING,
} from './models';

export interface BridgePlayerHud {
  slotId: 1 | 2 | 3 | 4;
  label: string;
  color: string;
  score: number;
  progressPct: number;
  gems: number;
  alive: boolean;
  finished: boolean;
  isAi: boolean;
  vaultCooldown: number;
  team: 'A' | 'B';
}

export interface LavaBridgeHudSnapshot {
  phase: 'countdown' | 'playing' | 'ended';
  countdownValue: number;
  timeRemaining: number;
  players: BridgePlayerHud[];
  event: { id: number; text: string; color: string } | null;
}

export interface LavaBridgeAudio {
  onVault?: () => void;
  onTileCrack?: () => void;
  onFall?: () => void;
  onGem?: () => void;
  onFinish?: () => void;
  onCountdown?: (go: boolean) => void;
  onVictory?: () => void;
}

export interface LavaBridgeController {
  setPaused: (paused: boolean) => void;
  restart: () => void;
  setPadInput: (slotId: number, active: boolean, dx: number, dy: number) => void;
  triggerVault: (slotId: number) => void;
  setKeyInput: (slotId: number, left: boolean, right: boolean, up: boolean, down: boolean, vault: boolean) => void;
  dispose: () => void;
}

interface Runner {
  slot: PlayerSlot;
  team: 'A' | 'B';
  isAi: boolean;
  rig: ExplorerRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  safeZ: number;
  score: number;
  gems: number;
  falling: boolean;
  finished: boolean;
  vaultCooldown: number;
  stride: number;
  padActive: boolean;
  padDx: number;
  padDy: number;
  keyLeft: boolean;
  keyRight: boolean;
  keyUp: boolean;
  keyDown: boolean;
  keyVault: boolean;
  wasVault: boolean;
  aiTargetX: number;
  aiThink: number;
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

export function createLavaBridgeEngine(options: {
  container: HTMLElement;
  mode: GameModeId;
  onHudUpdate: (snap: LavaBridgeHudSnapshot) => void;
  onMatchEnd: (winnerSlotId: 1 | 2 | 3 | 4, winnerTeam: 'A' | 'B' | null, scores: Record<number, number>) => void;
  audio: LavaBridgeAudio;
}): LavaBridgeController {
  const { container, mode, onHudUpdate, onMatchEnd, audio } = options;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const isSoftwareGl = detectSoftwareWebGL(renderer);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  if (!isSoftwareGl) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const w = Math.max(1, container.clientWidth || window.innerWidth);
  const h = Math.max(1, container.clientHeight || window.innerHeight);
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#2d1216');
  scene.fog = new THREE.FogExp2('#4e1b14', 0.013);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();

  const camera = new THREE.PerspectiveCamera(50, w / h, 0.5, 190);
  const updateCamSize = (cw: number, ch: number) => {
    camera.aspect = cw / Math.max(1, ch);
    camera.fov = camera.aspect < 0.9 ? 62 : camera.aspect < 1.25 ? 54 : 50;
    camera.updateProjectionMatrix();
  };
  updateCamSize(w, h);

  const hemi = new THREE.HemisphereLight('#ffd49e', '#6d1b0f', 1.0);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#ffe4b8', 2.2);
  key.position.set(14, 24, 14);
  if (!isSoftwareGl) {
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    const d = 22;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
  }
  scene.add(key);

  const textures = createLavaBridgeTextures(renderer.capabilities.getMaxAnisotropy());
  const arena = createTempleBridgeArena(textures);
  scene.add(arena.root);

  const slotConfigs = getSlots(mode);
  const runners: Runner[] = slotConfigs.map((cfg, idx) => {
    const startX = (idx - (slotConfigs.length - 1) * 0.5) * 1.95;
    const startZ = 3.2;
    const rig = createExplorerRig(cfg.slot.hex, textures);
    rig.root.position.set(startX, 0, startZ);
    scene.add(rig.root);
    return {
      slot: cfg.slot,
      team: cfg.team,
      isAi: cfg.isAi,
      rig,
      x: startX,
      y: 0,
      z: startZ,
      vx: 0,
      vy: 0,
      vz: 0,
      safeZ: 3.2,
      score: 0,
      gems: 0,
      falling: false,
      finished: false,
      vaultCooldown: 0,
      stride: idx * 1.1,
      padActive: false,
      padDx: 0,
      padDy: 0,
      keyLeft: false,
      keyRight: false,
      keyUp: false,
      keyDown: false,
      keyVault: false,
      wasVault: false,
      aiTargetX: startX,
      aiThink: 0.2,
    };
  });

  let phase: 'countdown' | 'playing' | 'ended' = 'countdown';
  let paused = false;
  let disposed = false;
  let countdownTimer = 2.8;
  let lastCountdown = 4;
  let timeRemaining = 60;
  let elapsed = 0;
  let hudTimer = 0;
  let camZ = 18.2;
  let shake = 0;
  let eventSeq = 1;
  let lastEvent: { id: number; text: string; color: string } | null = null;
  let eventTimer = 0;
  const finishDist = Math.abs(arena.finishZ - 3.2);

  const pushEvent = (text: string, color: string) => {
    eventSeq += 1;
    lastEvent = { id: eventSeq, text, color };
    eventTimer = 1.6;
  };

  const executeVault = (r: Runner) => {
    if (phase !== 'playing' || r.falling || r.finished || r.vaultCooldown > 0) return;
    r.vy = 9.2;
    r.vz = -11.5;
    r.vaultCooldown = 1.35;
    audio.onVault?.();
  };

  const emitHud = (force = false) => {
    if (!force && hudTimer > 0) return;
    hudTimer = 0.08;
    onHudUpdate({
      phase,
      countdownValue: Math.max(0, Math.ceil(countdownTimer)),
      timeRemaining: Math.max(0, timeRemaining),
      players: runners.map((r) => ({
        slotId: r.slot.id,
        label: r.slot.label,
        color: r.slot.hex,
        score: Math.round(r.score),
        progressPct: Math.min(100, Math.max(0, Math.round(((3.2 - r.z) / finishDist) * 100))),
        gems: r.gems,
        alive: !r.falling,
        finished: r.finished,
        isAi: r.isAi,
        vaultCooldown: Math.max(0, r.vaultCooldown),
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
    let best = runners[0];
    let teamA = 0;
    let teamB = 0;
    for (const r of runners) {
      scores[r.slot.id] = Math.round(r.score);
      if (r.team === 'A') teamA += r.score;
      else teamB += r.score;
      if (r.score > best.score) best = r;
    }
    const winnerTeam = mode === '2v2' ? (teamA >= teamB ? 'A' : 'B') : null;
    const winnerSlotId =
      mode === '2v2'
        ? (runners.find((r) => r.team === winnerTeam)?.slot.id ?? best.slot.id)
        : best.slot.id;
    emitHud(true);
    onMatchEnd(winnerSlotId, winnerTeam, scores);
  };

  const resetMatch = () => {
    for (const t of arena.tiles) {
      t.crumbled = false;
      t.shaking = 0;
      t.mesh.position.y = -0.425;
      t.mesh.rotation.set(0, 0, 0);
      t.mat.color.setHex(0xffffff);
      t.runeMat.opacity = 0.2;
    }
    for (const g of arena.gems) {
      g.collected = false;
      g.mesh.visible = true;
    }
    runners.forEach((r, idx) => {
      const startX = (idx - (runners.length - 1) * 0.5) * 1.95;
      r.x = startX;
      r.y = 0;
      r.z = 3.2;
      r.vx = 0;
      r.vy = 0;
      r.vz = 0;
      r.safeZ = 3.2;
      r.score = 0;
      r.gems = 0;
      r.falling = false;
      r.finished = false;
      r.vaultCooldown = 0;
      r.rig.root.position.set(startX, 0, 3.2);
    });
    phase = 'countdown';
    countdownTimer = 2.8;
    lastCountdown = 4;
    timeRemaining = 60;
    camZ = 18.2;
    lastEvent = null;
    eventTimer = 0;
    emitHud(true);
  };

  const step = (rawDt: number) => {
    const dt = Math.min(rawDt, 0.05);
    elapsed += dt;
    hudTimer -= dt;
    if (eventTimer > 0) eventTimer -= dt;

    textures.lavaAlbedo.offset.y = (elapsed * 0.04) % 1;
    textures.lavaEmissive.offset.copy(textures.lavaAlbedo.offset);

    for (const g of arena.gems) {
      if (!g.collected) {
        g.mesh.rotation.y += dt * 2.5;
        g.mesh.position.y = 1.1 + Math.sin(elapsed * 4 + g.x) * 0.18;
      }
    }

    if (paused) return;

    // Periodic safe-rune telegraph wave so memory/timing reads cleanly
    const pulseRow = Math.floor(elapsed * 2.4) % (BRIDGE_ROWS + 3);
    for (const t of arena.tiles) {
      if (!t.crumbled) {
        if (phase === 'countdown') {
          t.runeMat.opacity = t.safe ? 0.58 + Math.sin(elapsed * 7) * 0.2 : 0.12;
        } else {
          t.runeMat.opacity = Math.abs(t.row - pulseRow) <= 1 && t.safe ? 0.65 : 0.14;
        }
      }
      if (t.shaking > 0 && !t.crumbled) {
        t.shaking -= dt;
        t.mesh.position.x = t.x + Math.sin(elapsed * 48) * 0.1;
        t.mat.color.setHex(0xfb923c);
        if (t.shaking <= 0) {
          t.crumbled = true;
          t.runeMat.opacity = 0;
          audio.onTileCrack?.();
        }
      } else if (t.crumbled) {
        t.mesh.position.y = Math.max(-6, t.mesh.position.y - dt * 9.5);
        t.mesh.rotation.x += dt * 2.2;
      }
    }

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
        pushEvent('FOLLOW THE JADE RUNES!', '#34d399');
      }
      emitHud();
    } else if (phase === 'playing') {
      timeRemaining -= dt;
      if (timeRemaining <= 0) finishMatch();

      let leadZ = 3.2;
      for (const r of runners) {
        if (r.vaultCooldown > 0) r.vaultCooldown -= dt;

        if (r.falling) {
          r.vy -= 24 * dt;
          r.y += r.vy * dt;
          r.rig.root.position.set(r.x, r.y, r.z);
          if (r.y <= -4.4) {
            r.falling = false;
            r.y = 0;
            r.vy = 0;
            r.vx = 0;
            r.vz = 0;
            r.z = Math.min(3.2, r.safeZ + ROW_SPACING * 0.7);
            r.x = 0;
          }
          continue;
        }

        if (!r.finished) {
          let ix = 0;
          let iz = 0;
          if (r.isAi) {
            r.aiThink -= dt;
            if (r.aiThink <= 0) {
              r.aiThink = 0.22;
              const nextRow = Math.max(0, Math.min(BRIDGE_ROWS - 1, Math.floor((0 - r.z) / ROW_SPACING) + 1));
              const safeTiles = arena.tiles.filter((t) => t.row === nextRow && t.safe && !t.crumbled);
              if (safeTiles.length > 0) {
                const chosen = safeTiles.reduce((a, b) =>
                  Math.abs(a.x - r.x) < Math.abs(b.x - r.x) ? a : b
                );
                r.aiTargetX = chosen.x + (Math.random() - 0.5) * 0.5;
              }
            }
            ix = Math.max(-1, Math.min(1, (r.aiTargetX - r.x) * 0.9));
            iz = -0.82;
            if (r.vaultCooldown <= 0 && Math.random() < dt * 0.28) executeVault(r);
          } else {
            if (r.keyLeft) ix -= 1;
            if (r.keyRight) ix += 1;
            if (r.keyUp) iz -= 1;
            if (r.keyDown) iz += 1;
            if (r.padActive) {
              ix += r.padDx;
              iz += r.padDy;
            }
            if (r.keyVault && !r.wasVault) executeVault(r);
            r.wasVault = r.keyVault;
          }

          const speed = 7.6;
          r.vx = THREE.MathUtils.lerp(r.vx, ix * speed, dt * 10);
          r.vz = THREE.MathUtils.lerp(r.vz, iz * speed, dt * 8);
          r.x = Math.max(-COL_SPACING * 1.48, Math.min(COL_SPACING * 1.48, r.x + r.vx * dt));
          r.z = Math.min(4.8, r.z + r.vz * dt);

          if (r.y > 0 || r.vy > 0) {
            r.vy -= 22 * dt;
            r.y = Math.max(0, r.y + r.vy * dt);
            if (r.y === 0) r.vy = 0;
          }

          // Check ground tile when feet touch bridge plane
          if (r.y <= 0.12 && r.z < 0.2 && r.z > arena.finishZ + 2.0) {
            const tile = arena.tiles.find(
              (t) => Math.abs(r.x - t.x) < 1.65 && Math.abs(r.z - t.z) < 1.9
            );
            if (!tile || tile.crumbled) {
              r.falling = true;
              r.vy = -1.5;
              shake = Math.min(0.6, shake + 0.24);
              audio.onFall?.();
            } else if (!tile.safe) {
              if (tile.shaking <= 0) {
                tile.shaking = 0.28;
                audio.onTileCrack?.();
              }
            } else {
              r.safeZ = Math.min(r.safeZ, tile.z);
            }
          }

          // Collect emerald gems
          for (const g of arena.gems) {
            if (!g.collected && Math.hypot(r.x - g.x, r.z - g.z) < 1.35) {
              g.collected = true;
              g.mesh.visible = false;
              r.gems += 1;
              r.score += 35;
              audio.onGem?.();
            }
          }

          // Progress score & finish check
          const distScore = Math.max(0, (3.2 - r.z) * 4) + r.gems * 35;
          r.score = Math.max(r.score, distScore);
          if (r.z <= arena.finishZ + 1.2) {
            r.finished = true;
            r.score += 180;
            pushEvent(`${r.slot.label} REACHED THE IDOL!`, r.slot.hex);
            audio.onFinish?.();
            finishMatch();
          }
        }

        if (r.z < leadZ) leadZ = r.z;

        const spd = Math.hypot(r.vx, r.vz);
        if (spd > 0.4) r.stride += dt * spd * 1.4;
        r.rig.root.position.set(r.x, r.y, r.z);
        r.rig.body.rotation.y = Math.PI + Math.max(-0.5, Math.min(0.5, -r.vx * 0.08));
        r.rig.leftLeg.rotation.x = Math.sin(r.stride) * 0.6 * Math.min(1, spd / 5);
        r.rig.rightLeg.rotation.x = -Math.sin(r.stride) * 0.6 * Math.min(1, spd / 5);
      }

      camZ = THREE.MathUtils.lerp(camZ, Math.max(arena.finishZ + 12, leadZ + 14.5), dt * 3.8);
      emitHud();
    }

    shake = Math.max(0, shake - dt * 2.5);
    const camY = camera.aspect < 0.9 ? 17.5 : 15.6;
    camera.position.set((Math.random() - 0.5) * shake, camY + (Math.random() - 0.5) * shake * 0.5, camZ);
    camera.lookAt(0, -0.35, camZ - 16.5);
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
    updateCamSize(nw, nh);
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
    setPadInput: (id, active, dx, dy) => {
      const r = runners.find((x) => x.slot.id === id);
      if (r && !r.isAi) { r.padActive = active; r.padDx = dx; r.padDy = dy; }
    },
    triggerVault: (id) => {
      const r = runners.find((x) => x.slot.id === id);
      if (r && !r.isAi) executeVault(r);
    },
    setKeyInput: (id, l, ri, u, d, v) => {
      const r = runners.find((x) => x.slot.id === id);
      if (r && !r.isAi) { r.keyLeft = l; r.keyRight = ri; r.keyUp = u; r.keyDown = d; r.keyVault = v; }
    },
    dispose: () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      for (const r of runners) r.rig.dispose();
      arena.dispose();
      textures.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    },
  };
}
