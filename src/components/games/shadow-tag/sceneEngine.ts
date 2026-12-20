import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GameModeId, PLAYER_SLOTS, PlayerSlot } from '../../../data/games';
import { createShadowTagTextures } from './textures';
import {
  createRooftopArena,
  createShadowTagMaterials,
  createShinobiRig,
  ShinobiRig,
} from './models';

export interface ShadowTagPlayerHud {
  slotId: 1 | 2 | 3 | 4;
  label: string;
  color: string;
  score: number;
  isHunter: boolean;
  isHidden: boolean;
  isRevealed: boolean;
  isAi: boolean;
  tags: number;
  abilityCooldown: number;
  abilityMaxCooldown: number;
  graceTimer: number;
  team: 'A' | 'B';
}

export interface ShadowTagHudSnapshot {
  phase: 'countdown' | 'playing' | 'ended';
  countdownValue: number;
  timeRemaining: number;
  frenzy: boolean;
  players: ShadowTagPlayerHud[];
  teamAScore: number;
  teamBScore: number;
  event: { id: number; text: string; color: string } | null;
}

export interface ShadowTagAudio {
  onDash?: () => void;
  onSmoke?: () => void;
  onPulse?: () => void;
  onTag?: (inSpotlight: boolean) => void;
  onSpotlightCatch?: () => void;
  onCountdown?: (go: boolean) => void;
  onFrenzy?: () => void;
  onVictory?: () => void;
}

export interface ShadowTagEngineOptions {
  container: HTMLElement;
  mode: GameModeId;
  onHudUpdate: (snapshot: ShadowTagHudSnapshot) => void;
  onMatchEnd: (winnerSlotId: 1 | 2 | 3 | 4, winnerTeam: 'A' | 'B' | null, scores: Record<number, number>) => void;
  audio: ShadowTagAudio;
}

export interface ShadowTagController {
  setPaused: (paused: boolean) => void;
  restart: () => void;
  setPadInput: (slotId: number, active: boolean, dx: number, dy: number) => void;
  triggerAction: (slotId: number) => void;
  setKeyInput: (slotId: number, left: boolean, right: boolean, up: boolean, down: boolean, action: boolean) => void;
  dispose: () => void;
}

const MATCH_DURATION = 60;
const FRENZY_TIME = 12;
const ARENA_HALF_W = 12.1;
const ARENA_HALF_D = 9.1;

interface PlayerEntity {
  slot: PlayerSlot;
  team: 'A' | 'B';
  isAi: boolean;
  rig: ShinobiRig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  score: number;
  tags: number;
  isHunter: boolean;
  isHidden: boolean;
  revealedTimer: number;
  graceTimer: number;
  dashTimer: number;
  dashDirX: number;
  dashDirZ: number;
  abilityCooldown: number;
  abilityMaxCooldown: number;
  runCycle: number;
  scoreTick: number;
  // Input
  padActive: boolean;
  padDx: number;
  padDy: number;
  keyLeft: boolean;
  keyRight: boolean;
  keyUp: boolean;
  keyDown: boolean;
  keyAction: boolean;
  wasAction: boolean;
  // AI
  aiTimer: number;
  aiDirX: number;
  aiDirZ: number;
}

interface SmokeCloud {
  x: number;
  z: number;
  radius: number;
  life: number;
  maxLife: number;
  sprites: THREE.Sprite[];
}

interface PulseWave {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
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

function getSpawn(slotId: number): [number, number] {
  switch (slotId) {
    case 1:
      return [-8.6, 6.2];
    case 2:
      return [8.6, 6.2];
    case 3:
      return [-8.6, -6.2];
    default:
      return [8.6, -6.2];
  }
}

export function createShadowTagEngine(options: ShadowTagEngineOptions): ShadowTagController {
  const { container, mode, onHudUpdate, onMatchEnd, audio } = options;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const isSoftwareGl = detectSoftwareWebGL(renderer);
  if (isSoftwareGl) {
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = false;
  } else {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const w = Math.max(1, container.clientWidth || window.innerWidth);
  const h = Math.max(1, container.clientHeight || window.innerHeight);
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#192c58');
  scene.fog = new THREE.FogExp2('#243a6e', 0.0085);

  // Moonlit gradient sky dome so rooftops silhouette vividly behind the 3-2-1 countdown
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 16;
  skyCanvas.height = 256;
  const sCtx = skyCanvas.getContext('2d')!;
  const sGrad = sCtx.createLinearGradient(0, 0, 0, 256);
  sGrad.addColorStop(0.0, '#101d42');
  sGrad.addColorStop(0.38, '#1e376d');
  sGrad.addColorStop(0.62, '#365899');
  sGrad.addColorStop(0.76, '#4d6ea8');
  sGrad.addColorStop(1.0, '#16254a');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 16, 256);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyDomeGeo = new THREE.SphereGeometry(130, 24, 16);
  const skyDomeMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  scene.add(skyDome);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();

  const camera = new THREE.PerspectiveCamera(44, w / h, 0.5, 180);
  const baseCamPos = new THREE.Vector3(0, 21.5, 22.0);
  const camTarget = new THREE.Vector3(0, 0.4, 0.4);
  const updateCamera = (cw: number, ch: number) => {
    const aspect = cw / Math.max(1, ch);
    camera.aspect = aspect;
    if (aspect < 0.85) {
      baseCamPos.set(0, 29.5, 26.5);
      camera.fov = 52;
    } else if (aspect < 1.2) {
      baseCamPos.set(0, 24.5, 23.5);
      camera.fov = 47;
    } else {
      baseCamPos.set(0, 21.0, 21.5);
      camera.fov = 44;
    }
    camera.updateProjectionMatrix();
  };
  updateCamera(w, h);

  // Moonlit 3-point lighting rig (crisp cool key + luminous warm rim for clear rooftop readability)
  const hemi = new THREE.HemisphereLight('#a4c8ff', '#2c3361', 1.28);
  scene.add(hemi);

  const moonLight = new THREE.DirectionalLight('#e4eeff', 2.5);
  moonLight.position.set(-16, 26, -18);
  if (!isSoftwareGl) {
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(1024, 1024);
    moonLight.shadow.camera.near = 5;
    moonLight.shadow.camera.far = 68;
    const d = 16.5;
    moonLight.shadow.camera.left = -d;
    moonLight.shadow.camera.right = d;
    moonLight.shadow.camera.top = d;
    moonLight.shadow.camera.bottom = -d;
    moonLight.shadow.bias = -0.0005;
  }
  scene.add(moonLight);

  const warmRim = new THREE.DirectionalLight('#ffc978', 0.98);
  warmRim.position.set(16, 12, 18);
  scene.add(warmRim);

  // Giant glowing full moon above the distant clocktower skyline
  const moonDiscMat = new THREE.MeshBasicMaterial({ color: 0xeaf2ff, fog: false });
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(7.2, 32), moonDiscMat);
  moonDisc.position.set(-24, 24, -76);
  moonDisc.lookAt(0, 0, 0);
  scene.add(moonDisc);

  const textures = createShadowTagTextures(renderer.capabilities.getMaxAnisotropy());
  const materials = createShadowTagMaterials(textures);
  const arena = createRooftopArena(textures, materials, isSoftwareGl);
  scene.add(arena.root);

  const players: PlayerEntity[] = [];
  const slotConfigs = getSlots(mode);
  const initialHunterIdx = mode === '1p' ? 1 : Math.floor(Math.random() * slotConfigs.length);

  slotConfigs.forEach((cfg, idx) => {
    const [sx, sz] = getSpawn(cfg.slot.id);
    const rig = createShinobiRig(cfg.slot.hex, materials, textures.spark);
    rig.root.position.set(sx, 0, sz);
    scene.add(rig.root);

    const isHunter = idx === initialHunterIdx;
    rig.hunterCrown.visible = isHunter;
    rig.hunterRing.visible = isHunter;

    players.push({
      slot: cfg.slot,
      team: cfg.team,
      isAi: cfg.isAi,
      rig,
      x: sx,
      z: sz,
      vx: 0,
      vz: 0,
      facing: Math.atan2(-sx, -sz),
      score: 0,
      tags: 0,
      isHunter,
      isHidden: false,
      revealedTimer: 0,
      graceTimer: 0,
      dashTimer: 0,
      dashDirX: 0,
      dashDirZ: 1,
      abilityCooldown: 0,
      abilityMaxCooldown: isHunter ? 4.2 : 3.8,
      runCycle: idx * 1.4,
      scoreTick: 0,
      padActive: false,
      padDx: 0,
      padDy: 0,
      keyLeft: false,
      keyRight: false,
      keyUp: false,
      keyDown: false,
      keyAction: false,
      wasAction: false,
      aiTimer: 0.25 + idx * 0.1,
      aiDirX: 0,
      aiDirZ: 0,
    });
  });

  const smokeClouds: SmokeCloud[] = [];
  const pulseWaves: PulseWave[] = [];
  const chimneyWisps: Array<{ sprite: THREE.Sprite; vy: number; life: number; maxLife: number }> = [];
  const sharedWaveGeo = new THREE.RingGeometry(0.75, 1.0, 32).rotateX(-Math.PI / 2);

  let phase: 'countdown' | 'playing' | 'ended' = 'countdown';
  let paused = false;
  let disposed = false;
  let countdownTimer = 2.8;
  let lastCountdownNum = 4;
  let timeRemaining = MATCH_DURATION;
  let frenzy = false;
  let elapsed = 0;
  let hudTimer = 0;
  let shake = 0;
  let hitStop = 0;
  let wispTimer = 0;
  let eventSeq = 1;
  let lastEvent: { id: number; text: string; color: string } | null = null;
  let eventTimer = 0;

  const pushEvent = (text: string, color: string) => {
    eventSeq += 1;
    lastEvent = { id: eventSeq, text, color };
    eventTimer = 1.6;
  };

  const spawnSmokeBomb = (x: number, z: number) => {
    const sprites: THREE.Sprite[] = [];
    const count = isSoftwareGl ? 5 : 8;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const dist = Math.random() * 1.3;
      const mat = new THREE.SpriteMaterial({
        map: textures.smoke,
        color: 0xa5b4fc,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x + Math.cos(ang) * dist, 1.1 + Math.random() * 0.65, z + Math.sin(ang) * dist);
      sp.scale.setScalar(2.4 + Math.random() * 1.0);
      scene.add(sp);
      sprites.push(sp);
    }
    smokeClouds.push({ x, z, radius: 2.85, life: 4.0, maxLife: 4.0, sprites });
  };

  const spawnDetectionPulse = (x: number, z: number, colorHex: number) => {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const mesh = new THREE.Mesh(sharedWaveGeo, mat);
    mesh.position.set(x, 0.08, z);
    mesh.scale.setScalar(1.0);
    scene.add(mesh);
    pulseWaves.push({ mesh, x, z, radius: 1.0, maxRadius: 11.5, life: 0.85, maxLife: 0.85 });

    // Reveal all runners within range
    for (const p of players) {
      if (p.isHunter) continue;
      if (Math.hypot(p.x - x, p.z - z) <= 11.8) {
        p.revealedTimer = 3.2;
      }
    }
  };

  const executeAbility = (p: PlayerEntity) => {
    if (phase !== 'playing' || p.abilityCooldown > 0) return;
    const len = Math.hypot(p.vx, p.vz);
    const dx = len > 0.4 ? p.vx / len : Math.sin(p.facing);
    const dz = len > 0.4 ? p.vz / len : Math.cos(p.facing);
    p.dashDirX = dx;
    p.dashDirZ = dz;
    p.dashTimer = 0.24;

    if (p.isHunter) {
      p.abilityMaxCooldown = frenzy ? 3.2 : 4.2;
      p.abilityCooldown = p.abilityMaxCooldown;
      spawnDetectionPulse(p.x, p.z, 0xfbbf24);
      pushEvent(`${p.slot.label} SONAR PULSE!`, '#fbbf24');
      audio.onPulse?.();
    } else {
      p.abilityMaxCooldown = frenzy ? 3.0 : 3.8;
      p.abilityCooldown = p.abilityMaxCooldown;
      spawnSmokeBomb(p.x, p.z);
      audio.onSmoke?.();
      audio.onDash?.();
    }
  };

  const emitHud = (force = false) => {
    if (!force && hudTimer > 0) return;
    hudTimer = 0.08;
    let teamAScore = 0;
    let teamBScore = 0;
    const hudPlayers: ShadowTagPlayerHud[] = players.map((p) => {
      if (p.team === 'A') teamAScore += p.score;
      else teamBScore += p.score;
      return {
        slotId: p.slot.id,
        label: p.slot.label,
        color: p.slot.hex,
        score: Math.round(p.score),
        isHunter: p.isHunter,
        isHidden: p.isHidden,
        isRevealed: p.revealedTimer > 0,
        isAi: p.isAi,
        tags: p.tags,
        abilityCooldown: Math.max(0, p.abilityCooldown),
        abilityMaxCooldown: p.abilityMaxCooldown,
        graceTimer: Math.max(0, p.graceTimer),
        team: p.team,
      };
    });
    onHudUpdate({
      phase,
      countdownValue: Math.max(0, Math.ceil(countdownTimer)),
      timeRemaining: Math.max(0, timeRemaining),
      frenzy,
      players: hudPlayers,
      teamAScore: Math.round(teamAScore),
      teamBScore: Math.round(teamBScore),
      event: eventTimer > 0 ? lastEvent : null,
    });
  };

  const finishMatch = () => {
    if (phase === 'ended') return;
    phase = 'ended';
    audio.onVictory?.();
    const scores: Record<number, number> = {};
    let teamAScore = 0;
    let teamBScore = 0;
    let best = players[0];
    for (const p of players) {
      scores[p.slot.id] = Math.round(p.score);
      if (p.team === 'A') teamAScore += p.score;
      else teamBScore += p.score;
      if (p.score > best.score) best = p;
    }
    const winnerTeam = mode === '2v2' ? (teamAScore >= teamBScore ? 'A' : 'B') : null;
    const winnerSlotId =
      mode === '2v2'
        ? (players.find((p) => p.team === winnerTeam)?.slot.id ?? best.slot.id)
        : best.slot.id;
    emitHud(true);
    onMatchEnd(winnerSlotId, winnerTeam, scores);
  };

  const clearFx = () => {
    for (const sc of smokeClouds) {
      for (const sp of sc.sprites) {
        scene.remove(sp);
        (sp.material as THREE.SpriteMaterial).dispose();
      }
    }
    smokeClouds.length = 0;
    for (const pw of pulseWaves) {
      scene.remove(pw.mesh);
      (pw.mesh.material as THREE.MeshBasicMaterial).dispose();
    }
    pulseWaves.length = 0;
  };

  const resetMatch = () => {
    clearFx();
    const newHunterIdx = mode === '1p' ? 1 : Math.floor(Math.random() * players.length);
    players.forEach((p, idx) => {
      const [sx, sz] = getSpawn(p.slot.id);
      p.x = sx;
      p.z = sz;
      p.vx = 0;
      p.vz = 0;
      p.facing = Math.atan2(-sx, -sz);
      p.score = 0;
      p.tags = 0;
      p.isHunter = idx === newHunterIdx;
      p.isHidden = false;
      p.revealedTimer = 0;
      p.graceTimer = 0;
      p.dashTimer = 0;
      p.abilityCooldown = 0;
      p.abilityMaxCooldown = p.isHunter ? 4.2 : 3.8;
      p.rig.hunterCrown.visible = p.isHunter;
      p.rig.hunterRing.visible = p.isHunter;
      p.rig.root.position.set(sx, 0, sz);
    });
    phase = 'countdown';
    countdownTimer = 2.8;
    lastCountdownNum = 4;
    timeRemaining = MATCH_DURATION;
    frenzy = false;
    shake = 0;
    hitStop = 0;
    lastEvent = null;
    eventTimer = 0;
    emitHud(true);
  };

  const resolveObstacles = (p: PlayerEntity) => {
    // Clamp rooftop parapet bounds
    p.x = Math.max(-ARENA_HALF_W, Math.min(ARENA_HALF_W, p.x));
    p.z = Math.max(-ARENA_HALF_D, Math.min(ARENA_HALF_D, p.z));
    // Push out of brick chimneys
    for (const ob of arena.obstacles) {
      const dx = p.x - ob.x;
      const dz = p.z - ob.z;
      const dist = Math.hypot(dx, dz);
      const minD = ob.radius + 0.65;
      if (dist < minD && dist > 0.001) {
        p.x = ob.x + (dx / dist) * minD;
        p.z = ob.z + (dz / dist) * minD;
      }
    }
  };

  const stepAi = (p: PlayerEntity, dt: number) => {
    p.aiTimer -= dt;
    if (p.isHunter) {
      // Chase closest visible runner, or patrol center
      let target: PlayerEntity | null = null;
      let best = Infinity;
      for (const other of players) {
        if (other.slot.id === p.slot.id || other.isHunter) continue;
        if (other.isHidden && other.revealedTimer <= 0 && Math.hypot(other.x - p.x, other.z - p.z) > 4.2) continue;
        const d = Math.hypot(other.x - p.x, other.z - p.z);
        if (d < best) {
          best = d;
          target = other;
        }
      }
      if (target) {
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const l = Math.max(0.01, Math.hypot(dx, dz));
        p.aiDirX = dx / l;
        p.aiDirZ = dz / l;
        if (best < 7.5 && p.abilityCooldown <= 0 && Math.random() < dt * 0.9) {
          executeAbility(p);
        }
      } else {
        if (p.aiTimer <= 0) {
          p.aiTimer = 0.85;
          const ang = Math.random() * Math.PI * 2;
          p.aiDirX = Math.cos(ang);
          p.aiDirZ = Math.sin(ang);
        }
        if (p.abilityCooldown <= 0 && Math.random() < dt * 1.1) executeAbility(p);
      }
    } else {
      const hunter = players.find((pl) => pl.isHunter);
      if (hunter) {
        const dx = p.x - hunter.x;
        const dz = p.z - hunter.z;
        const d = Math.hypot(dx, dz);
        if (d < 6.8) {
          const l = Math.max(0.01, d);
          p.aiDirX = dx / l;
          p.aiDirZ = dz / l;
          if (d < 3.6 && p.abilityCooldown <= 0) executeAbility(p);
        } else if (p.aiTimer <= 0) {
          p.aiTimer = 0.9 + Math.random() * 0.5;
          // Prefer drifting toward nearest shadow hide zone
          const zone = arena.shadowZones[Math.floor(Math.random() * arena.shadowZones.length)];
          const zdx = zone.x - p.x;
          const zdz = zone.z - p.z;
          const zl = Math.max(0.01, Math.hypot(zdx, zdz));
          p.aiDirX = zdx / zl;
          p.aiDirZ = zdz / zl;
        }
      }
    }
  };

  const step = (rawDt: number) => {
    const dt = Math.min(rawDt, 0.05);
    elapsed += dt;
    hudTimer -= dt;
    if (eventTimer > 0) eventTimer -= dt;

    // Chimney wisps rising gently in moonlight
    wispTimer -= dt;
    if (wispTimer <= 0 && chimneyWisps.length < (isSoftwareGl ? 10 : 20)) {
      wispTimer = 0.35;
      const top = arena.chimneyTops[Math.floor(Math.random() * arena.chimneyTops.length)];
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.smoke,
          color: 0x94a3b8,
          transparent: true,
          opacity: 0.32,
          depthWrite: false,
        })
      );
      sp.position.copy(top);
      sp.scale.setScalar(1.0);
      scene.add(sp);
      chimneyWisps.push({ sprite: sp, vy: 1.45, life: 2.6, maxLife: 2.6 });
    }
    for (let i = chimneyWisps.length - 1; i >= 0; i--) {
      const cw = chimneyWisps[i];
      cw.life -= dt;
      cw.sprite.position.y += cw.vy * dt;
      cw.sprite.position.x += Math.sin(elapsed + i) * 0.4 * dt;
      cw.sprite.scale.addScalar(dt * 0.7);
      (cw.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, (cw.life / cw.maxLife) * 0.34);
      if (cw.life <= 0) {
        scene.remove(cw.sprite);
        (cw.sprite.material as THREE.SpriteMaterial).dispose();
        chimneyWisps.splice(i, 1);
      }
    }

    // Sweeping watchtower searchlights
    const lightMult = frenzy ? 1.75 : 1.0;
    for (const sl of arena.searchlights) {
      sl.angle += sl.speed * lightMult * dt;
      sl.x = Math.cos(sl.angle) * sl.radius;
      sl.z = Math.sin(sl.angle * 1.15) * (sl.radius * 0.74);
      sl.groundSpot.position.set(sl.x, 0.05, sl.z);
      sl.pivot.lookAt(sl.x, 0, sl.z);
      sl.pivot.rotateX(-Math.PI / 2);
    }

    if (paused) return;
    if (hitStop > 0) {
      hitStop -= dt;
      return;
    }

    if (phase === 'countdown') {
      countdownTimer -= dt;
      const cn = Math.ceil(countdownTimer);
      if (cn !== lastCountdownNum && cn > 0) {
        lastCountdownNum = cn;
        audio.onCountdown?.(false);
      }
      if (countdownTimer <= 0) {
        phase = 'playing';
        audio.onCountdown?.(true);
        pushEvent('CHASE BEGINS!', '#a78bfa');
      }
      emitHud();
    } else if (phase === 'playing') {
      timeRemaining -= dt;
      if (!frenzy && timeRemaining <= FRENZY_TIME) {
        frenzy = true;
        audio.onFrenzy?.();
        pushEvent('MIDNIGHT FRENZY!', '#f59e0b');
      }
      if (timeRemaining <= 0) {
        finishMatch();
      }

      // Smoke clouds update
      for (let i = smokeClouds.length - 1; i >= 0; i--) {
        const sc = smokeClouds[i];
        sc.life -= dt;
        const alpha = Math.max(0, (sc.life / sc.maxLife) * 0.78);
        for (const sp of sc.sprites) {
          (sp.material as THREE.SpriteMaterial).opacity = alpha;
          sp.scale.addScalar(dt * 0.12);
        }
        if (sc.life <= 0) {
          for (const sp of sc.sprites) {
            scene.remove(sp);
            (sp.material as THREE.SpriteMaterial).dispose();
          }
          smokeClouds.splice(i, 1);
        }
      }

      // Pulse waves update
      for (let i = pulseWaves.length - 1; i >= 0; i--) {
        const pw = pulseWaves[i];
        pw.life -= dt;
        const prog = 1 - pw.life / pw.maxLife;
        pw.radius = 1 + prog * pw.maxRadius;
        pw.mesh.scale.setScalar(pw.radius);
        (pw.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - prog) * 0.85);
        if (pw.life <= 0) {
          scene.remove(pw.mesh);
          (pw.mesh.material as THREE.MeshBasicMaterial).dispose();
          pulseWaves.splice(i, 1);
        }
      }

      // Players movement & stealth
      for (const p of players) {
        if (p.abilityCooldown > 0) p.abilityCooldown -= dt;
        if (p.graceTimer > 0) p.graceTimer -= dt;
        if (p.revealedTimer > 0) p.revealedTimer -= dt;

        let ix = 0;
        let iz = 0;
        if (p.isAi) {
          stepAi(p, dt);
          ix = p.aiDirX;
          iz = p.aiDirZ;
        } else {
          if (p.keyLeft) ix -= 1;
          if (p.keyRight) ix += 1;
          if (p.keyUp) iz -= 1;
          if (p.keyDown) iz += 1;
          if (p.padActive) {
            ix += p.padDx;
            iz += p.padDy;
          }
          if (p.keyAction && !p.wasAction) {
            executeAbility(p);
          }
          p.wasAction = p.keyAction;
        }

        const mag = Math.hypot(ix, iz);
        if (mag > 1) {
          ix /= mag;
          iz /= mag;
        }

        const baseSpeed = p.isHunter ? (frenzy ? 9.4 : 8.4) : frenzy ? 8.1 : 7.5;
        if (p.dashTimer > 0) {
          p.dashTimer -= dt;
          p.vx = p.dashDirX * baseSpeed * 2.15;
          p.vz = p.dashDirZ * baseSpeed * 2.15;
        } else {
          p.vx = THREE.MathUtils.lerp(p.vx, ix * baseSpeed, Math.min(1, dt * 11));
          p.vz = THREE.MathUtils.lerp(p.vz, iz * baseSpeed, Math.min(1, dt * 11));
        }

        p.x += p.vx * dt;
        p.z += p.vz * dt;
        resolveObstacles(p);

        const spd = Math.hypot(p.vx, p.vz);
        if (spd > 0.35) {
          p.facing = Math.atan2(p.vx, p.vz);
          p.runCycle += dt * spd * 1.45;
        }

        // Shadow zone / smoke bomb camouflage check (Runners only)
        let inShadow = false;
        if (!p.isHunter) {
          for (const z of arena.shadowZones) {
            if (Math.hypot(p.x - z.x, p.z - z.z) <= z.radius) {
              inShadow = true;
              break;
            }
          }
          if (!inShadow) {
            for (const sc of smokeClouds) {
              if (Math.hypot(p.x - sc.x, p.z - sc.z) <= sc.radius) {
                inShadow = true;
                break;
              }
            }
          }
        }
        p.isHidden = inShadow && p.revealedTimer <= 0;

        // Searchlight catch check
        if (!p.isHunter) {
          for (const sl of arena.searchlights) {
            if (Math.hypot(p.x - sl.x, p.z - sl.z) <= sl.spotRadius) {
              if (p.revealedTimer <= 0.4) {
                audio.onSpotlightCatch?.();
              }
              p.revealedTimer = 1.6;
              p.isHidden = false;
            }
          }
        }

        // Runner survival scoring
        if (!p.isHunter && p.graceTimer <= 0) {
          p.scoreTick += dt;
          if (p.scoreTick >= 1.0) {
            p.scoreTick -= 1.0;
            p.score += (p.isHidden ? 16 : 10) * (frenzy ? 1.5 : 1);
          }
        }

        // Apply character visual animation
        p.rig.root.position.set(p.x, 0, p.z);
        p.rig.bodyGroup.rotation.y = p.facing;
        p.rig.bodyGroup.position.y = spd > 0.5 ? Math.abs(Math.sin(p.runCycle)) * 0.16 : 0;
        p.rig.leftLeg.rotation.x = Math.sin(p.runCycle) * 0.65 * Math.min(1, spd / 5);
        p.rig.rightLeg.rotation.x = -Math.sin(p.runCycle) * 0.65 * Math.min(1, spd / 5);
        p.rig.capeMesh.rotation.x = 0.28 + Math.min(0.85, spd * 0.08);
        p.rig.scarfMesh.rotation.y = Math.sin(elapsed * 9 + p.slot.id) * 0.22;

        p.rig.hunterCrown.visible = p.isHunter;
        p.rig.hunterCrown.rotation.y = elapsed * 1.8;
        p.rig.hunterRing.visible = p.isHunter;
        p.rig.hunterRing.scale.setScalar(1 + Math.sin(elapsed * 8) * 0.08);

        const targetAlpha = p.isHidden ? 0.3 : 1.0;
        p.rig.teamMat.opacity = THREE.MathUtils.lerp(p.rig.teamMat.opacity, targetAlpha, dt * 10);
        p.rig.cloakMat.opacity = THREE.MathUtils.lerp(p.rig.cloakMat.opacity, targetAlpha, dt * 10);
        (p.rig.stealthRing.material as THREE.MeshBasicMaterial).opacity = p.isHidden ? 0.22 : 0.85;
        (p.rig.alertBadge.material as THREE.SpriteMaterial).opacity =
          p.revealedTimer > 0 && !p.isHunter ? 0.85 + Math.sin(elapsed * 18) * 0.15 : 0;
      }

      // Hunter Tag Collision Check
      const hunter = players.find((p) => p.isHunter);
      if (hunter && hunter.graceTimer <= 0) {
        for (const runner of players) {
          if (runner.slot.id === hunter.slot.id || runner.graceTimer > 0) continue;
          const dist = Math.hypot(hunter.x - runner.x, hunter.z - runner.z);
          if (dist <= 1.38) {
            const spotlightBonus = runner.revealedTimer > 0 ? 40 : 0;
            const pts = Math.round((100 + spotlightBonus) * (frenzy ? 1.5 : 1));
            hunter.score += pts;
            hunter.tags += 1;

            // Role swap!
            hunter.isHunter = false;
            hunter.graceTimer = 2.0;
            hunter.abilityCooldown = 0;

            runner.isHunter = true;
            runner.graceTimer = 1.65;
            runner.revealedTimer = 0;
            runner.abilityCooldown = 0;

            spawnSmokeBomb(runner.x, runner.z);
            shake = Math.min(0.75, shake + 0.36);
            hitStop = 0.05;
            pushEvent(
              `${hunter.slot.label} TAGGED ${runner.slot.label}! +${pts}`,
              hunter.slot.hex
            );
            audio.onTag?.(spotlightBonus > 0);
            break;
          }
        }
      }

      emitHud();
    }

    shake = Math.max(0, shake - dt * 2.5);
    camera.position.set(
      baseCamPos.x + (Math.random() - 0.5) * shake,
      baseCamPos.y + (Math.random() - 0.5) * shake * 0.6,
      baseCamPos.z + (Math.random() - 0.5) * shake * 0.5
    );
    camera.lookAt(camTarget);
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
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        if (fence) gl.deleteSync(fence);
      }
      timerId = window.setTimeout(() => {
        rafId = requestAnimationFrame(render);
      }, 80);
    } else {
      rafId = requestAnimationFrame(render);
    }
  };

  const onResize = () => {
    if (disposed) return;
    const nw = Math.max(1, container.clientWidth || window.innerWidth);
    const nh = Math.max(1, container.clientHeight || window.innerHeight);
    updateCamera(nw, nh);
    renderer.setSize(nw, nh, false);
  };
  window.addEventListener('resize', onResize);

  emitHud(true);
  // Render frame 1 synchronously so the live moonlit rooftops appear immediately behind 3-2-1
  step(0);
  renderer.render(scene, camera);
  rafId = requestAnimationFrame(render);

  return {
    setPaused: (val) => {
      paused = val;
      if (!paused) lastTs = performance.now();
    },
    restart: () => {
      paused = false;
      resetMatch();
    },
    setPadInput: (slotId, active, dx, dy) => {
      const p = players.find((pl) => pl.slot.id === slotId);
      if (!p || p.isAi) return;
      p.padActive = active;
      p.padDx = dx;
      p.padDy = dy;
    },
    triggerAction: (slotId) => {
      const p = players.find((pl) => pl.slot.id === slotId);
      if (!p || p.isAi) return;
      executeAbility(p);
    },
    setKeyInput: (slotId, left, right, up, down, action) => {
      const p = players.find((pl) => pl.slot.id === slotId);
      if (!p || p.isAi) return;
      p.keyLeft = left;
      p.keyRight = right;
      p.keyUp = up;
      p.keyDown = down;
      p.keyAction = action;
    },
    dispose: () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      clearFx();
      for (const cw of chimneyWisps) {
        scene.remove(cw.sprite);
        (cw.sprite.material as THREE.SpriteMaterial).dispose();
      }
      for (const p of players) p.rig.dispose();
      sharedWaveGeo.dispose();
      moonDisc.geometry.dispose();
      moonDiscMat.dispose();
      skyDomeGeo.dispose();
      skyDomeMat.dispose();
      skyTex.dispose();
      arena.dispose();
      materials.dispose();
      textures.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
