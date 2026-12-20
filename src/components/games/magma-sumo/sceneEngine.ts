import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GameModeId, PLAYER_SLOTS, PlayerSlot } from '../../../data/games';
import { createMagmaSumoTextures } from './textures';
import {
  createFoundryArena,
  createMagmaSumoMaterials,
  createSumoRig,
  SumoRig,
} from './models';

export interface MagmaSumoPlayerHud {
  slotId: 1 | 2 | 3 | 4;
  label: string;
  color: string;
  wins: number;
  score: number;
  kos: number;
  alive: boolean;
  isAi: boolean;
  charge: number;
  team: 'A' | 'B';
}

export interface MagmaSumoHudSnapshot {
  phase: 'countdown' | 'playing' | 'round_end' | 'ended';
  round: number;
  roundsToWin: number;
  countdownValue: number;
  roundElapsed: number;
  arenaRadius: number;
  players: MagmaSumoPlayerHud[];
  teamAWins: number;
  teamBWins: number;
  event: { id: number; text: string; color: string } | null;
}

export interface MagmaSumoAudio {
  onChargeSlam?: () => void;
  onFeint?: () => void;
  onClash?: (heavy: boolean) => void;
  onRingOut?: () => void;
  onSlabDrop?: () => void;
  onRoundWin?: () => void;
  onCountdown?: (go: boolean) => void;
  onVictory?: () => void;
}

export interface MagmaSumoEngineOptions {
  container: HTMLElement;
  mode: GameModeId;
  onHudUpdate: (snapshot: MagmaSumoHudSnapshot) => void;
  onMatchEnd: (winnerSlotId: 1 | 2 | 3 | 4, winnerTeam: 'A' | 'B' | null, scores: Record<number, number>) => void;
  audio: MagmaSumoAudio;
}

export interface MagmaSumoController {
  setPaused: (paused: boolean) => void;
  restart: () => void;
  setPadInput: (slotId: number, active: boolean, dx: number, dy: number) => void;
  triggerFeint: (slotId: number) => void;
  setKeyInput: (slotId: number, left: boolean, right: boolean, up: boolean, down: boolean, charge: boolean) => void;
  dispose: () => void;
}

const ROUNDS_TO_WIN = 3;
const BRAWLER_RADIUS = 1.05;

interface Brawler {
  slot: PlayerSlot;
  team: 'A' | 'B';
  isAi: boolean;
  rig: SumoRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number;
  alive: boolean;
  falling: boolean;
  wins: number;
  kos: number;
  score: number;
  lastHitBy: number | null;
  lastHitTimer: number;
  charge: number;
  charging: boolean;
  dashTimer: number;
  feintCooldown: number;
  stride: number;
  // Input
  padActive: boolean;
  padDx: number;
  padDy: number;
  keyLeft: boolean;
  keyRight: boolean;
  keyUp: boolean;
  keyDown: boolean;
  keyCharge: boolean;
  wasCharge: boolean;
  // AI
  aiThink: number;
  aiActionTimer: number;
  aiTargetX: number;
  aiTargetZ: number;
}

interface ImpactRing {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface Ember {
  sprite: THREE.Sprite;
  vy: number;
  drift: number;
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

function getSpawn(idx: number, total: number): [number, number] {
  const ang = (idx / total) * Math.PI * 2 + Math.PI * 0.25;
  const r = 5.4;
  return [Math.cos(ang) * r, Math.sin(ang) * r];
}

export function createMagmaSumoEngine(options: MagmaSumoEngineOptions): MagmaSumoController {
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
  scene.background = new THREE.Color('#280b0e');
  scene.fog = new THREE.FogExp2('#4c150e', 0.015);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();

  // Distinct foundry battle camera with generous edge/ring-out clearance
  const camera = new THREE.PerspectiveCamera(45, w / h, 0.5, 190);
  const baseCamPos = new THREE.Vector3(0, 20.5, 25.5);
  const camTarget = new THREE.Vector3(0, 0.2, 0.3);
  const updateCamera = (cw: number, ch: number) => {
    const aspect = cw / Math.max(1, ch);
    camera.aspect = aspect;
    if (aspect < 0.85) {
      baseCamPos.set(0, 30.0, 31.0);
      camera.fov = 52;
    } else if (aspect < 1.2) {
      baseCamPos.set(0, 24.0, 28.0);
      camera.fov = 48;
    } else {
      baseCamPos.set(0, 20.5, 25.5);
      camera.fov = 45;
    }
    camera.updateProjectionMatrix();
  };
  updateCamera(w, h);

  // Fiery volcanic foundry 3-point lighting with crisp rim separation
  const hemi = new THREE.HemisphereLight('#ffc78f', '#7c1a0a', 1.12);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#ffdfba', 2.35);
  keyLight.position.set(14, 26, 15);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 68;
    const d = 15.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#ff8038', 1.65);
  rimLight.position.set(-18, 12, -16);
  scene.add(rimLight);

  const textures = createMagmaSumoTextures(renderer.capabilities.getMaxAnisotropy());
  const materials = createMagmaSumoMaterials(textures);
  const arena = createFoundryArena(materials);
  scene.add(arena.root);

  const slotConfigs = getSlots(mode);
  const brawlers: Brawler[] = slotConfigs.map((cfg, idx) => {
    const [sx, sz] = getSpawn(idx, slotConfigs.length);
    const rig = createSumoRig(cfg.slot.hex, materials);
    rig.root.position.set(sx, 0, sz);
    scene.add(rig.root);
    return {
      slot: cfg.slot,
      team: cfg.team,
      isAi: cfg.isAi,
      rig,
      x: sx,
      y: 0,
      z: sz,
      vx: 0,
      vy: 0,
      vz: 0,
      facing: Math.atan2(-sx, -sz),
      alive: true,
      falling: false,
      wins: 0,
      kos: 0,
      score: 0,
      lastHitBy: null,
      lastHitTimer: 0,
      charge: 0,
      charging: false,
      dashTimer: 0,
      feintCooldown: 0,
      stride: idx * 1.3,
      padActive: false,
      padDx: 0,
      padDy: 0,
      keyLeft: false,
      keyRight: false,
      keyUp: false,
      keyDown: false,
      keyCharge: false,
      wasCharge: false,
      aiThink: 0.25 + idx * 0.1,
      aiActionTimer: 0.9 + Math.random() * 0.8,
      aiTargetX: 0,
      aiTargetZ: 0,
    };
  });

  const impactRings: ImpactRing[] = [];
  const embers: Ember[] = [];
  const sharedRingGeo = new THREE.RingGeometry(0.6, 1.0, 28).rotateX(-Math.PI / 2);

  let phase: 'countdown' | 'playing' | 'round_end' | 'ended' = 'countdown';
  let paused = false;
  let disposed = false;
  let round = 1;
  let countdownTimer = 2.6;
  let lastCountdownNum = 4;
  let roundElapsed = 0;
  let roundEndTimer = 0;
  let arenaRadius = 11.4;
  let wave1Warned = false;
  let wave1Dropped = false;
  let wave2Warned = false;
  let wave2Dropped = false;
  let elapsed = 0;
  let hudTimer = 0;
  let shake = 0;
  let hitStop = 0;
  let emberTimer = 0;
  let eventSeq = 1;
  let lastEvent: { id: number; text: string; color: string } | null = null;
  let eventTimer = 0;

  const pushEvent = (text: string, color: string) => {
    eventSeq += 1;
    lastEvent = { id: eventSeq, text, color };
    eventTimer = 1.65;
  };

  const spawnImpactRing = (x: number, z: number, colorHex: number, maxScale = 3.8) => {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const mesh = new THREE.Mesh(sharedRingGeo, mat);
    mesh.position.set(x, 0.08, z);
    mesh.scale.setScalar(0.5);
    scene.add(mesh);
    impactRings.push({ mesh, life: 0.34, maxLife: 0.34 });
    mesh.userData.maxScale = maxScale;
  };

  const spawnLavaBurst = (x: number, z: number, count: number) => {
    const cap = isSoftwareGl ? 24 : 50;
    for (let i = 0; i < count && embers.length < cap; i++) {
      const mat = new THREE.SpriteMaterial({
        map: textures.spark,
        color: i % 2 === 0 ? 0xffdd66 : 0xff5a1a,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x + (Math.random() - 0.5) * 1.4, -1.6 + Math.random() * 0.8, z + (Math.random() - 0.5) * 1.4);
      sp.scale.setScalar(1.2 + Math.random() * 1.2);
      scene.add(sp);
      embers.push({
        sprite: sp,
        vy: 5.5 + Math.random() * 5.0,
        drift: (Math.random() - 0.5) * 2.4,
        life: 0.75 + Math.random() * 0.45,
        maxLife: 1.2,
      });
    }
  };

  const releaseChargeSlam = (b: Brawler, power: number) => {
    if (!b.alive || b.falling) return;
    const boost = 14.5 + power * 14.5;
    b.vx = Math.sin(b.facing) * boost;
    b.vz = Math.cos(b.facing) * boost;
    b.dashTimer = 0.28 + power * 0.14;
    b.charge = 0;
    b.charging = false;
    spawnImpactRing(b.x, b.z, 0xfde047, 2.6 + power * 1.4);
    audio.onChargeSlam?.();
  };

  const executeFeint = (b: Brawler) => {
    if (!b.alive || b.falling || b.feintCooldown > 0) return;
    // Quick snappy sidestep hop!
    const sideAng = b.facing + Math.PI * 0.5 * (Math.random() > 0.5 ? 1 : -1);
    b.vx += Math.sin(sideAng) * 11.5;
    b.vz += Math.cos(sideAng) * 11.5;
    b.vy = 4.6;
    b.feintCooldown = 1.05;
    b.charge = 0;
    b.charging = false;
    spawnImpactRing(b.x, b.z, 0x38bdf8, 2.1);
    audio.onFeint?.();
  };

  const resetRound = () => {
    roundElapsed = 0;
    arenaRadius = 11.4;
    wave1Warned = false;
    wave1Dropped = false;
    wave2Warned = false;
    wave2Dropped = false;
    arena.dangerRing.scale.setScalar(arenaRadius);
    for (const slab of arena.slabs) {
      slab.dropped = false;
      slab.warning = false;
      slab.mesh.position.y = slab.baseY;
      slab.mesh.rotation.x = 0;
      slab.mesh.rotation.z = 0;
      (slab.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.9;
    }

    brawlers.forEach((b, idx) => {
      const [sx, sz] = getSpawn(idx, brawlers.length);
      b.x = sx;
      b.y = 0;
      b.z = sz;
      b.vx = 0;
      b.vy = 0;
      b.vz = 0;
      b.facing = Math.atan2(-sx, -sz);
      b.alive = true;
      b.falling = false;
      b.lastHitBy = null;
      b.lastHitTimer = 0;
      b.charge = 0;
      b.charging = false;
      b.dashTimer = 0;
      b.feintCooldown = 0;
      b.rig.root.visible = true;
      b.rig.root.position.set(sx, 0, sz);
      b.rig.bodyGroup.rotation.set(0, b.facing, 0);
      b.rig.bodyGroup.scale.set(1, 1, 1);
      b.rig.chargeMat.opacity = 0;
    });

    phase = 'countdown';
    countdownTimer = 2.4;
    lastCountdownNum = 4;
  };

  const emitHud = (force = false) => {
    if (!force && hudTimer > 0) return;
    hudTimer = 0.08;
    let teamAWins = 0;
    let teamBWins = 0;
    const list: MagmaSumoPlayerHud[] = brawlers.map((b) => {
      if (b.team === 'A') teamAWins = Math.max(teamAWins, b.wins);
      else teamBWins = Math.max(teamBWins, b.wins);
      return {
        slotId: b.slot.id,
        label: b.slot.label,
        color: b.slot.hex,
        wins: b.wins,
        score: b.score,
        kos: b.kos,
        alive: b.alive && !b.falling,
        isAi: b.isAi,
        charge: b.charge,
        team: b.team,
      };
    });
    onHudUpdate({
      phase,
      round,
      roundsToWin: ROUNDS_TO_WIN,
      countdownValue: Math.max(0, Math.ceil(countdownTimer)),
      roundElapsed,
      arenaRadius,
      players: list,
      teamAWins,
      teamBWins,
      event: eventTimer > 0 ? lastEvent : null,
    });
  };

  const finishMatch = () => {
    if (phase === 'ended') return;
    phase = 'ended';
    audio.onVictory?.();
    const scores: Record<number, number> = {};
    let best = brawlers[0];
    let teamAScore = 0;
    let teamBScore = 0;
    for (const b of brawlers) {
      scores[b.slot.id] = b.score;
      if (b.team === 'A') teamAScore += b.score;
      else teamBScore += b.score;
      if (b.wins > best.wins || (b.wins === best.wins && b.score > best.score)) best = b;
    }
    const winnerTeam = mode === '2v2' ? (teamAScore >= teamBScore ? 'A' : 'B') : null;
    const winnerSlotId =
      mode === '2v2'
        ? (brawlers.find((b) => b.team === winnerTeam)?.slot.id ?? best.slot.id)
        : best.slot.id;
    emitHud(true);
    onMatchEnd(winnerSlotId, winnerTeam, scores);
  };

  const stepAi = (b: Brawler, dt: number) => {
    b.aiThink -= dt;
    b.aiActionTimer -= dt;
    const distFromCenter = Math.hypot(b.x, b.z);

    // Stay safely inside shrinking basalt ring!
    if (distFromCenter > arenaRadius - 2.1) {
      const ang = Math.atan2(-b.x, -b.z);
      b.aiTargetX = Math.sin(ang);
      b.aiTargetZ = Math.cos(ang);
      b.charging = false;
      return;
    }

    if (b.aiThink <= 0) {
      b.aiThink = 0.25 + Math.random() * 0.25;
      let target: Brawler | null = null;
      let bestDist = Infinity;
      for (const other of brawlers) {
        if (!other.alive || other.falling || other.slot.id === b.slot.id) continue;
        if (mode === '2v2' && other.team === b.team) continue;
        const d = Math.hypot(other.x - b.x, other.z - b.z);
        if (d < bestDist) {
          bestDist = d;
          target = other;
        }
      }
      if (target) {
        const dx = target.x - b.x;
        const dz = target.z - b.z;
        const l = Math.max(0.01, Math.hypot(dx, dz));
        b.aiTargetX = dx / l;
        b.aiTargetZ = dz / l;

        if (bestDist < 5.6 && b.aiActionTimer <= 0) {
          b.aiActionTimer = 1.2 + Math.random() * 1.1;
          if (Math.random() > 0.24) {
            b.facing = Math.atan2(dx, dz);
            releaseChargeSlam(b, 0.6 + Math.random() * 0.35);
          } else {
            executeFeint(b);
          }
        }
      }
    }
  };

  const step = (rawDt: number) => {
    const dt = Math.min(rawDt, 0.05);
    elapsed += dt;
    hudTimer -= dt;
    if (eventTimer > 0) eventTimer -= dt;

    // Animated swirling molten lava moat
    textures.lavaAlbedo.offset.x = (elapsed * 0.025) % 1;
    textures.lavaAlbedo.offset.y = (elapsed * 0.016) % 1;
    textures.lavaEmissive.offset.copy(textures.lavaAlbedo.offset);

    // Rising ambient volcanic embers
    emberTimer -= dt;
    if (emberTimer <= 0 && embers.length < (isSoftwareGl ? 12 : 28)) {
      emberTimer = 0.28;
      const ang = Math.random() * Math.PI * 2;
      const r = 11.5 + Math.random() * 10;
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: textures.spark,
          color: Math.random() > 0.5 ? 0xffae34 : 0xff5a1f,
          transparent: true,
          opacity: 0.78,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      sp.position.set(Math.cos(ang) * r, -1.8, Math.sin(ang) * r);
      sp.scale.setScalar(0.55 + Math.random() * 0.65);
      scene.add(sp);
      embers.push({ sprite: sp, vy: 2.2 + Math.random() * 2.5, drift: (Math.random() - 0.5) * 1.4, life: 3.2, maxLife: 3.2 });
    }
    for (let i = embers.length - 1; i >= 0; i--) {
      const em = embers[i];
      em.life -= dt;
      em.sprite.position.y += em.vy * dt;
      em.sprite.position.x += em.drift * dt;
      (em.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, (em.life / em.maxLife) * 0.85);
      if (em.life <= 0) {
        scene.remove(em.sprite);
        (em.sprite.material as THREE.SpriteMaterial).dispose();
        embers.splice(i, 1);
      }
    }

    // Impact shockwave rings
    for (let i = impactRings.length - 1; i >= 0; i--) {
      const ir = impactRings[i];
      ir.life -= dt;
      const p = 1 - ir.life / ir.maxLife;
      const maxS = (ir.mesh.userData.maxScale as number) || 3.4;
      ir.mesh.scale.setScalar(0.6 + p * maxS);
      (ir.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - p) * 0.92);
      if (ir.life <= 0) {
        scene.remove(ir.mesh);
        (ir.mesh.material as THREE.MeshBasicMaterial).dispose();
        impactRings.splice(i, 1);
      }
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
        pushEvent(`ROUND ${round} · SLAM!`, '#fbbf24');
      }
      emitHud();
    } else if (phase === 'playing') {
      roundElapsed += dt;

      // Shrinking basalt arena waves
      if (!wave1Warned && roundElapsed >= 9.0) {
        wave1Warned = true;
        pushEvent('OUTER RING CRUMBLING!', '#f97316');
        for (const s of arena.slabs) if (s.wave === 1) s.warning = true;
      }
      if (!wave1Dropped && roundElapsed >= 11.8) {
        wave1Dropped = true;
        arenaRadius = 9.05;
        audio.onSlabDrop?.();
        shake = Math.min(0.8, shake + 0.35);
        for (const s of arena.slabs) if (s.wave === 1) { s.warning = false; s.dropped = true; }
      }
      if (!wave2Warned && roundElapsed >= 19.0) {
        wave2Warned = true;
        pushEvent('FINAL RING COLLAPSE!', '#ef4444');
        for (const s of arena.slabs) if (s.wave === 2) s.warning = true;
      }
      if (!wave2Dropped && roundElapsed >= 21.8) {
        wave2Dropped = true;
        arenaRadius = 6.55;
        audio.onSlabDrop?.();
        shake = Math.min(0.9, shake + 0.42);
        for (const s of arena.slabs) if (s.wave === 2) { s.warning = false; s.dropped = true; }
      }

      arena.dangerRing.scale.setScalar(arenaRadius + Math.sin(elapsed * 8) * 0.05);

      for (const s of arena.slabs) {
        if (s.warning) {
          s.mesh.position.y = s.baseY + Math.sin(elapsed * 32 + s.angle) * 0.09;
          (s.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.6 + Math.sin(elapsed * 20) * 0.5;
        } else if (s.dropped) {
          s.mesh.position.y = Math.max(-5.5, s.mesh.position.y - dt * 5.2);
          s.mesh.rotation.x += dt * 0.9;
        }
      }

      // Step brawlers
      for (const b of brawlers) {
        if (!b.alive) continue;
        if (b.lastHitTimer > 0) {
          b.lastHitTimer -= dt;
          if (b.lastHitTimer <= 0) b.lastHitBy = null;
        }
        if (b.feintCooldown > 0) b.feintCooldown -= dt;
        if (b.dashTimer > 0) b.dashTimer -= dt;

        if (b.falling) {
          // Drift cleanly outward from the basalt rim so eliminated players never linger on the edge
          const radLen = Math.max(0.01, Math.hypot(b.x, b.z));
          b.x += (b.vx * 0.45 + (b.x / radLen) * 5.2) * dt;
          b.z += (b.vz * 0.45 + (b.z / radLen) * 5.2) * dt;
          b.vy -= 28 * dt;
          b.y += b.vy * dt;
          b.rig.root.position.set(b.x, b.y, b.z);
          b.rig.bodyGroup.rotation.x += dt * 5.2;
          const shrink = Math.max(0.01, 1 - Math.max(0, -b.y - 0.6) * 0.32);
          b.rig.bodyGroup.scale.setScalar(shrink);
          if (b.y <= -3.0) {
            b.alive = false;
            b.rig.root.visible = false;
            b.rig.bodyGroup.scale.set(1, 1, 1);
            spawnLavaBurst(b.x, b.z, 12);
            audio.onRingOut?.();
            if (b.lastHitBy !== null && b.lastHitBy !== b.slot.id) {
              const koer = brawlers.find((x) => x.slot.id === b.lastHitBy);
              if (koer) {
                koer.kos += 1;
                koer.score += 45;
                pushEvent(`${koer.slot.label} RING-OUT!`, koer.slot.hex);
              }
            } else {
              pushEvent(`${b.slot.label} MELTED!`, '#f97316');
            }
          }
          continue;
        }

        let ix = 0;
        let iz = 0;
        if (b.isAi) {
          stepAi(b, dt);
          ix = b.aiTargetX;
          iz = b.aiTargetZ;
        } else {
          if (b.keyLeft) ix -= 1;
          if (b.keyRight) ix += 1;
          if (b.keyUp) iz -= 1;
          if (b.keyDown) iz += 1;
          if (b.padActive) {
            ix += b.padDx;
            iz += b.padDy;
          }

          if (b.keyCharge) {
            b.charging = true;
            b.charge = Math.min(1, b.charge + dt * 1.15);
          } else if (b.wasCharge && b.charging) {
            if (b.charge < 0.24) executeFeint(b);
            else releaseChargeSlam(b, b.charge);
          }
          b.wasCharge = b.keyCharge;
        }

        const mag = Math.hypot(ix, iz);
        if (mag > 1) {
          ix /= mag;
          iz /= mag;
        }

        const moveAccel = b.charging ? 11 : 28;
        if (b.dashTimer <= 0) {
          b.vx += ix * moveAccel * dt;
          b.vz += iz * moveAccel * dt;
          const drag = Math.pow(0.08, dt);
          b.vx *= drag;
          b.vz *= drag;
        } else {
          b.vx *= Math.pow(0.32, dt);
          b.vz *= Math.pow(0.32, dt);
        }

        b.x += b.vx * dt;
        b.z += b.vz * dt;
        // Hop physics for feint
        if (b.y > 0 || b.vy > 0) {
          b.vy -= 22 * dt;
          b.y = Math.max(0, b.y + b.vy * dt);
          if (b.y === 0) b.vy = 0;
        }

        const spd = Math.hypot(b.vx, b.vz);
        if (spd > 0.45) {
          b.facing = Math.atan2(b.vx, b.vz);
          b.stride += dt * spd * 1.55;
        }

        // Check if stepped over crumbled molten edge
        if (Math.hypot(b.x, b.z) > arenaRadius + 0.38 && b.y <= 0.1) {
          b.falling = true;
          b.vy = -2.2;
          shake = Math.min(0.8, shake + 0.3);
        }

        // Sumo visual pose + anticipation lean
        b.rig.root.position.set(b.x, b.y, b.z);
        b.rig.bodyGroup.rotation.y = b.facing;
        b.rig.bodyGroup.rotation.x = b.charging ? 0.28 : b.dashTimer > 0 ? 0.34 : 0;
        b.rig.bodyGroup.scale.set(
          b.charging ? 1.12 : 1,
          b.charging ? 0.88 : 1,
          b.charging ? 1.08 : 1
        );
        b.rig.leftLeg.rotation.x = Math.sin(b.stride) * 0.55 * Math.min(1, spd / 5);
        b.rig.rightLeg.rotation.x = -Math.sin(b.stride) * 0.55 * Math.min(1, spd / 5);
        b.rig.sashTail.rotation.x = Math.min(0.9, spd * 0.1);
        b.rig.chargeArrow.rotation.y = b.facing;
        b.rig.chargeMat.opacity = b.charging ? 0.4 + b.charge * 0.58 : 0;
        b.rig.chargeMat.color.setHex(b.charge > 0.72 ? 0xf97316 : 0xfde047);
      }

      // Heavy Sumo Momentum Collisions & Knockback
      for (let i = 0; i < brawlers.length; i++) {
        const a = brawlers[i];
        if (!a.alive || a.falling) continue;
        for (let j = i + 1; j < brawlers.length; j++) {
          const b = brawlers[j];
          if (!b.alive || b.falling) continue;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const dist = Math.hypot(dx, dz);
          const minDist = BRAWLER_RADIUS * 2;
          if (dist < minDist && dist > 0.001) {
            const nx = dx / dist;
            const nz = dz / dist;
            const overlap = minDist - dist;
            a.x -= nx * overlap * 0.5;
            a.z -= nz * overlap * 0.5;
            b.x += nx * overlap * 0.5;
            b.z += nz * overlap * 0.5;

            const rvx = b.vx - a.vx;
            const rvz = b.vz - a.vz;
            const relDot = rvx * nx + rvz * nz;
            if (relDot < 0) {
              const aBoost = a.dashTimer > 0 ? 1.55 : 1.0;
              const bBoost = b.dashTimer > 0 ? 1.55 : 1.0;
              const imp = Math.max(8.5, -relDot * 1.18);
              a.vx -= nx * imp * bBoost;
              a.vz -= nz * imp * bBoost;
              b.vx += nx * imp * aBoost;
              b.vz += nz * imp * aBoost;

              a.lastHitBy = b.slot.id;
              a.lastHitTimer = 3.2;
              b.lastHitBy = a.slot.id;
              b.lastHitTimer = 3.2;

              const heavy = imp > 13.5 || aBoost > 1 || bBoost > 1;
              spawnImpactRing((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, heavy ? 0xff7a18 : 0xfef08a, heavy ? 4.2 : 2.6);
              shake = Math.min(0.85, shake + (heavy ? 0.34 : 0.14));
              if (heavy) hitStop = 0.045;
              audio.onClash?.(heavy);
            }
          }
        }
      }

      // Check round survivor victory
      const survivors = brawlers.filter((b) => b.alive && !b.falling);
      const survivingTeams = new Set(survivors.map((b) => b.team));
      const roundOver = mode === '2v2' ? survivingTeams.size <= 1 : survivors.length <= 1;

      if (roundOver) {
        phase = 'round_end';
        roundEndTimer = 2.0;
        audio.onRoundWin?.();
        if (survivors.length > 0) {
          if (mode === '2v2') {
            const wt = survivors[0].team;
            for (const b of brawlers) {
              if (b.team === wt) {
                b.wins += 1;
                b.score += 100;
              }
            }
            pushEvent(`TEAM ${wt} WINS ROUND ${round}!`, wt === 'A' ? '#FF3B5C' : '#2D8CFF');
          } else {
            const w = survivors[0];
            w.wins += 1;
            w.score += 100;
            pushEvent(`${w.slot.label} WINS ROUND ${round}!`, w.slot.hex);
          }
        } else {
          pushEvent(`DOUBLE RING-OUT!`, '#f97316');
        }
      }

      emitHud();
    } else if (phase === 'round_end') {
      roundEndTimer -= dt;
      if (roundEndTimer <= 0) {
        const someoneWon = brawlers.some((b) => b.wins >= ROUNDS_TO_WIN);
        if (someoneWon || round >= 5) {
          finishMatch();
        } else {
          round += 1;
          resetRound();
        }
      }
      emitHud();
    }

    // Dynamic slightly tilted camera tracking living fighters centroid
    let cx = 0;
    let cz = 0;
    let aliveCount = 0;
    for (const b of brawlers) {
      if (b.alive && !b.falling) {
        cx += b.x;
        cz += b.z;
        aliveCount += 1;
      }
    }
    if (aliveCount > 0) {
      cx = (cx / aliveCount) * 0.22;
      cz = (cz / aliveCount) * 0.18;
    }
    camTarget.x = THREE.MathUtils.lerp(camTarget.x, cx, dt * 4);
    camTarget.z = THREE.MathUtils.lerp(camTarget.z, cz, dt * 4);

    shake = Math.max(0, shake - dt * 2.5);
    camera.position.set(
      baseCamPos.x + cx * 0.4 + (Math.random() - 0.5) * shake,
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
  rafId = requestAnimationFrame(render);

  return {
    setPaused: (v) => {
      paused = v;
      if (!paused) lastTs = performance.now();
    },
    restart: () => {
      paused = false;
      round = 1;
      for (const b of brawlers) {
        b.wins = 0;
        b.kos = 0;
        b.score = 0;
      }
      resetRound();
    },
    setPadInput: (slotId, active, dx, dy) => {
      const b = brawlers.find((x) => x.slot.id === slotId);
      if (!b || b.isAi) return;
      b.padActive = active;
      b.padDx = dx;
      b.padDy = dy;
    },
    triggerFeint: (slotId) => {
      const b = brawlers.find((x) => x.slot.id === slotId);
      if (!b || b.isAi) return;
      executeFeint(b);
    },
    setKeyInput: (slotId, left, right, up, down, charge) => {
      const b = brawlers.find((x) => x.slot.id === slotId);
      if (!b || b.isAi) return;
      b.keyLeft = left;
      b.keyRight = right;
      b.keyUp = up;
      b.keyDown = down;
      b.keyCharge = charge;
    },
    dispose: () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      for (const ir of impactRings) {
        scene.remove(ir.mesh);
        (ir.mesh.material as THREE.MeshBasicMaterial).dispose();
      }
      for (const em of embers) {
        scene.remove(em.sprite);
        (em.sprite.material as THREE.SpriteMaterial).dispose();
      }
      for (const b of brawlers) b.rig.dispose();
      sharedRingGeo.dispose();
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
