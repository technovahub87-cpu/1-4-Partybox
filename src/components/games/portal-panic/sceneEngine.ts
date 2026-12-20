import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GameModeId, PLAYER_SLOTS, PlayerSlot } from '../../../data/games';
import { createPortalPanicTextures } from './textures';
import { CourierRig, createCourierRig, createRiftArena } from './models';

export interface PortalPlayerHud {
  slotId: 1 | 2 | 3 | 4;
  label: string;
  color: string;
  score: number;
  deliveries: number;
  carrying: 'none' | 'normal' | 'gold';
  blinkCooldown: number;
  isAi: boolean;
  team: 'A' | 'B';
}

export interface PortalPanicHudSnapshot {
  phase: 'countdown' | 'playing' | 'ended';
  countdownValue: number;
  timeRemaining: number;
  players: PortalPlayerHud[];
  event: { id: number; text: string; color: string } | null;
}

export interface PortalPanicAudio {
  onPickup?: (gold: boolean) => void;
  onDeliver?: (bonus: boolean) => void;
  onPortal?: () => void;
  onBlink?: () => void;
  onZap?: () => void;
  onCountdown?: (go: boolean) => void;
  onVictory?: () => void;
}

export interface PortalPanicController {
  setPaused: (paused: boolean) => void;
  restart: () => void;
  setPadInput: (slotId: number, active: boolean, dx: number, dy: number) => void;
  triggerBlink: (slotId: number) => void;
  setKeyInput: (slotId: number, left: boolean, right: boolean, up: boolean, down: boolean, blink: boolean) => void;
  dispose: () => void;
}

interface ShardItem {
  x: number;
  z: number;
  gold: boolean;
  mesh: THREE.Mesh;
}

interface Courier {
  slot: PlayerSlot;
  team: 'A' | 'B';
  isAi: boolean;
  rig: CourierRig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  score: number;
  deliveries: number;
  carrying: 'none' | 'normal' | 'gold';
  warpBonus: boolean;
  portalCooldown: number;
  blinkCooldown: number;
  stunTimer: number;
  padActive: boolean;
  padDx: number;
  padDy: number;
  keyLeft: boolean;
  keyRight: boolean;
  keyUp: boolean;
  keyDown: boolean;
  keyBlink: boolean;
  wasBlink: boolean;
  aiThink: number;
  aiDx: number;
  aiDz: number;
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

export function createPortalPanicEngine(options: {
  container: HTMLElement;
  mode: GameModeId;
  onHudUpdate: (snap: PortalPanicHudSnapshot) => void;
  onMatchEnd: (winnerSlotId: 1 | 2 | 3 | 4, winnerTeam: 'A' | 'B' | null, scores: Record<number, number>) => void;
  audio: PortalPanicAudio;
}): PortalPanicController {
  const { container, mode, onHudUpdate, onMatchEnd, audio } = options;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const isSoftwareGl = detectSoftwareWebGL(renderer);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  if (!isSoftwareGl) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const w = Math.max(1, container.clientWidth || window.innerWidth);
  const h = Math.max(1, container.clientHeight || window.innerHeight);
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#141038');
  scene.fog = new THREE.FogExp2('#2e2063', 0.0115);

  // Rich procedural twilight sky gradient dome (indigo zenith -> violet-magenta horizon -> cyan depth)
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 16;
  skyCanvas.height = 256;
  const sCtx = skyCanvas.getContext('2d')!;
  const sGrad = sCtx.createLinearGradient(0, 0, 0, 256);
  sGrad.addColorStop(0.0, '#0b0a26');
  sGrad.addColorStop(0.32, '#241857');
  sGrad.addColorStop(0.56, '#58297a');
  sGrad.addColorStop(0.72, '#3c4c8f');
  sGrad.addColorStop(1.0, '#143c5c');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 16, 256);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyDomeGeo = new THREE.SphereGeometry(120, 24, 16);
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

  const camera = new THREE.PerspectiveCamera(45, w / h, 0.5, 190);
  const baseCamPos = new THREE.Vector3(0, 23.5, 25.0);
  const updateCam = (cw: number, ch: number) => {
    const aspect = cw / Math.max(1, ch);
    camera.aspect = aspect;
    if (aspect < 0.85) { baseCamPos.set(0, 32, 29.5); camera.fov = 54; }
    else if (aspect < 1.2) { baseCamPos.set(0, 26.5, 27); camera.fov = 48; }
    else { baseCamPos.set(0, 23.5, 25.0); camera.fov = 45; }
    camera.updateProjectionMatrix();
  };
  updateCam(w, h);

  scene.add(new THREE.HemisphereLight('#c4b5fd', '#1e1b4b', 1.12));
  const key = new THREE.DirectionalLight('#f8fafc', 2.2);
  key.position.set(14, 26, 16);
  if (!isSoftwareGl) {
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
  }
  scene.add(key);
  const rim = new THREE.DirectionalLight('#e879f9', 1.65);
  rim.position.set(-16, 14, -18);
  scene.add(rim);
  const cyanRim = new THREE.DirectionalLight('#38bdf8', 1.25);
  cyanRim.position.set(18, 12, -16);
  scene.add(cyanRim);

  const textures = createPortalPanicTextures(renderer.capabilities.getMaxAnisotropy());
  const arena = createRiftArena(textures);
  scene.add(arena.root);

  const shardGeo = new THREE.OctahedronGeometry(0.55, 0);
  const normalShardMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x06b6d4, emissiveIntensity: 0.9, roughness: 0.12 });
  const goldShardMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 1.0, roughness: 0.12 });
  const shards: ShardItem[] = [];

  const spawnShard = () => {
    if (shards.length >= 4) return;
    const ang = Math.random() * Math.PI * 2;
    const dist = 6.2 + Math.random() * 4.4;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const gold = Math.random() > 0.7;
    const mesh = new THREE.Mesh(shardGeo, gold ? goldShardMat : normalShardMat);
    mesh.position.set(x, 1.0, z);
    scene.add(mesh);
    shards.push({ x, z, gold, mesh });
  };

  const slotConfigs = getSlots(mode);
  const couriers: Courier[] = slotConfigs.map((cfg, idx) => {
    const a = (idx / slotConfigs.length) * Math.PI * 2 + Math.PI * 0.25;
    const sx = Math.cos(a) * 4.2;
    const sz = Math.sin(a) * 4.2;
    const rig = createCourierRig(cfg.slot.hex, textures);
    rig.root.position.set(sx, 0, sz);
    scene.add(rig.root);
    return {
      slot: cfg.slot,
      team: cfg.team,
      isAi: cfg.isAi,
      rig,
      x: sx,
      z: sz,
      vx: 0,
      vz: 0,
      facing: 0,
      score: 0,
      deliveries: 0,
      carrying: 'none',
      warpBonus: false,
      portalCooldown: 0,
      blinkCooldown: 0,
      stunTimer: 0,
      padActive: false,
      padDx: 0,
      padDy: 0,
      keyLeft: false,
      keyRight: false,
      keyUp: false,
      keyDown: false,
      keyBlink: false,
      wasBlink: false,
      aiThink: 0.2,
      aiDx: 0,
      aiDz: 0,
    };
  });

  let phase: 'countdown' | 'playing' | 'ended' = 'countdown';
  let paused = false;
  let disposed = false;
  let countdownTimer = 2.6;
  let lastCountdown = 4;
  let timeRemaining = 60;
  let elapsed = 0;
  let hudTimer = 0;
  let shake = 0;
  let eventSeq = 1;
  let lastEvent: { id: number; text: string; color: string } | null = null;
  let eventTimer = 0;

  const pushEvent = (text: string, color: string) => {
    eventSeq += 1;
    lastEvent = { id: eventSeq, text, color };
    eventTimer = 1.45;
  };

  const executeBlink = (c: Courier) => {
    if (phase !== 'playing' || c.stunTimer > 0 || c.blinkCooldown > 0) return;
    const d = 3.2;
    c.x += Math.sin(c.facing) * d;
    c.z += Math.cos(c.facing) * d;
    const dist = Math.hypot(c.x, c.z);
    if (dist > 11.4) { c.x = (c.x / dist) * 11.4; c.z = (c.z / dist) * 11.4; }
    c.blinkCooldown = 2.4;
    audio.onBlink?.();
  };

  const emitHud = (force = false) => {
    if (!force && hudTimer > 0) return;
    hudTimer = 0.08;
    onHudUpdate({
      phase,
      countdownValue: Math.max(0, Math.ceil(countdownTimer)),
      timeRemaining: Math.max(0, timeRemaining),
      players: couriers.map((c) => ({
        slotId: c.slot.id,
        label: c.slot.label,
        color: c.slot.hex,
        score: c.score,
        deliveries: c.deliveries,
        carrying: c.carrying,
        blinkCooldown: Math.max(0, c.blinkCooldown),
        isAi: c.isAi,
        team: c.team,
      })),
      event: eventTimer > 0 ? lastEvent : null,
    });
  };

  const finishMatch = () => {
    if (phase === 'ended') return;
    phase = 'ended';
    audio.onVictory?.();
    const scores: Record<number, number> = {};
    let best = couriers[0];
    let teamA = 0;
    let teamB = 0;
    for (const c of couriers) {
      scores[c.slot.id] = c.score;
      if (c.team === 'A') teamA += c.score;
      else teamB += c.score;
      if (c.score > best.score) best = c;
    }
    const winnerTeam = mode === '2v2' ? (teamA >= teamB ? 'A' : 'B') : null;
    const winnerSlotId = mode === '2v2' ? (couriers.find((c) => c.team === winnerTeam)?.slot.id ?? best.slot.id) : best.slot.id;
    emitHud(true);
    onMatchEnd(winnerSlotId, winnerTeam, scores);
  };

  const resetMatch = () => {
    for (const s of shards) scene.remove(s.mesh);
    shards.length = 0;
    for (let i = 0; i < 3; i++) spawnShard();
    couriers.forEach((c, idx) => {
      const a = (idx / couriers.length) * Math.PI * 2 + Math.PI * 0.25;
      c.x = Math.cos(a) * 4.2;
      c.z = Math.sin(a) * 4.2;
      c.vx = 0;
      c.vz = 0;
      c.score = 0;
      c.deliveries = 0;
      c.carrying = 'none';
      c.warpBonus = false;
      c.portalCooldown = 0;
      c.blinkCooldown = 0;
      c.stunTimer = 0;
      c.rig.cargoShard.visible = false;
      c.rig.root.position.set(c.x, 0, c.z);
    });
    phase = 'countdown';
    countdownTimer = 2.6;
    lastCountdown = 4;
    timeRemaining = 60;
    lastEvent = null;
    eventTimer = 0;
    emitHud(true);
  };

  for (let i = 0; i < 3; i++) spawnShard();

  const step = (rawDt: number) => {
    const dt = Math.min(rawDt, 0.05);
    elapsed += dt;
    hudTimer -= dt;
    if (eventTimer > 0) eventTimer -= dt;

    arena.reactorGyroA.rotation.x += dt * 1.1;
    arena.reactorGyroA.rotation.y += dt * 0.7;
    arena.reactorGyroB.rotation.z -= dt * 1.4;
    arena.reactorCore.rotation.y += dt * 1.8;
    for (const p of arena.portals) p.vortex.rotation.z += dt * 2.1;
    for (const s of shards) {
      s.mesh.rotation.y += dt * 2.6;
      s.mesh.position.y = 1.0 + Math.sin(elapsed * 4 + s.x) * 0.18;
    }

    for (const d of arena.drones) {
      d.angle += d.speed * dt;
      d.x = Math.cos(d.angle) * d.orbitR;
      d.z = Math.sin(d.angle) * d.orbitR;
      d.mesh.position.set(d.x, 0, d.z);
      d.mesh.rotation.y += dt * 4;
    }

    if (paused) return;

    if (phase === 'countdown') {
      countdownTimer -= dt;
      const cn = Math.ceil(countdownTimer);
      if (cn !== lastCountdown && cn > 0) { lastCountdown = cn; audio.onCountdown?.(false); }
      if (countdownTimer <= 0) {
        phase = 'playing';
        audio.onCountdown?.(true);
        pushEvent('GRAB & WARP SHARDS!', '#38bdf8');
      }
      emitHud();
    } else if (phase === 'playing') {
      timeRemaining -= dt;
      if (timeRemaining <= 0) finishMatch();
      if (shards.length < 3) spawnShard();

      for (const c of couriers) {
        if (c.portalCooldown > 0) c.portalCooldown -= dt;
        if (c.blinkCooldown > 0) c.blinkCooldown -= dt;
        if (c.stunTimer > 0) {
          c.stunTimer -= dt;
          c.rig.body.rotation.y += dt * 12;
          continue;
        }

        let ix = 0;
        let iz = 0;
        if (c.isAi) {
          c.aiThink -= dt;
          if (c.aiThink <= 0) {
            c.aiThink = 0.25;
            if (c.carrying !== 'none') {
              const l = Math.max(0.01, Math.hypot(c.x, c.z));
              c.aiDx = -c.x / l;
              c.aiDz = -c.z / l;
            } else if (shards.length > 0) {
              const t = shards.reduce((a, b) => Math.hypot(a.x - c.x, a.z - c.z) < Math.hypot(b.x - c.x, b.z - c.z) ? a : b);
              const l = Math.max(0.01, Math.hypot(t.x - c.x, t.z - c.z));
              c.aiDx = (t.x - c.x) / l;
              c.aiDz = (t.z - c.z) / l;
            }
          }
          ix = c.aiDx;
          iz = c.aiDz;
        } else {
          if (c.keyLeft) ix -= 1;
          if (c.keyRight) ix += 1;
          if (c.keyUp) iz -= 1;
          if (c.keyDown) iz += 1;
          if (c.padActive) { ix += c.padDx; iz += c.padDy; }
          if (c.keyBlink && !c.wasBlink) executeBlink(c);
          c.wasBlink = c.keyBlink;
        }

        const mag = Math.hypot(ix, iz);
        if (mag > 1) { ix /= mag; iz /= mag; }
        const spd = c.carrying !== 'none' ? 7.6 : 8.8;
        c.vx = THREE.MathUtils.lerp(c.vx, ix * spd, dt * 10);
        c.vz = THREE.MathUtils.lerp(c.vz, iz * spd, dt * 10);
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        const rDist = Math.hypot(c.x, c.z);
        if (rDist > 11.4) { c.x = (c.x / rDist) * 11.4; c.z = (c.z / rDist) * 11.4; }
        if (Math.hypot(c.vx, c.vz) > 0.35) c.facing = Math.atan2(c.vx, c.vz);

        // Portal warp check!
        if (c.portalCooldown <= 0) {
          for (const p of arena.portals) {
            if (Math.hypot(c.x - p.x, c.z - p.z) < 1.35) {
              const dest = arena.portals[p.linkedId];
              c.x = dest.x * 0.88;
              c.z = dest.z * 0.88;
              c.portalCooldown = 1.4;
              if (c.carrying !== 'none') c.warpBonus = true;
              audio.onPortal?.();
              break;
            }
          }
        }

        // Shard pickup
        if (c.carrying === 'none') {
          for (let si = shards.length - 1; si >= 0; si--) {
            const s = shards[si];
            if (Math.hypot(c.x - s.x, c.z - s.z) < 1.3) {
              c.carrying = s.gold ? 'gold' : 'normal';
              c.rig.cargoShard.visible = true;
              (c.rig.cargoShard.material as THREE.MeshStandardMaterial).color.setHex(s.gold ? 0xfacc15 : 0x38bdf8);
              (c.rig.cargoShard.material as THREE.MeshStandardMaterial).emissive.setHex(s.gold ? 0xf59e0b : 0x06b6d4);
              scene.remove(s.mesh);
              shards.splice(si, 1);
              audio.onPickup?.(s.gold);
              break;
            }
          }
        } else if (Math.hypot(c.x, c.z) < 2.65) {
          // Deliver into Central Rift Reactor Core!
          const pts = (c.carrying === 'gold' ? 100 : 50) + (c.warpBonus ? 30 : 0);
          c.score += pts;
          c.deliveries += 1;
          pushEvent(`${c.slot.label} +${pts}${c.warpBonus ? ' WARP!' : '!'}`, c.slot.hex);
          audio.onDeliver?.(c.warpBonus);
          c.carrying = 'none';
          c.warpBonus = false;
          c.rig.cargoShard.visible = false;
        }

        // Sentinel drone zap hazard
        for (const d of arena.drones) {
          if (Math.hypot(c.x - d.x, c.z - d.z) < 1.45) {
            c.stunTimer = 0.9;
            if (c.carrying !== 'none') {
              c.carrying = 'none';
              c.warpBonus = false;
              c.rig.cargoShard.visible = false;
              spawnShard();
            }
            shake = Math.min(0.6, shake + 0.25);
            audio.onZap?.();
            break;
          }
        }

        c.rig.root.position.set(c.x, 0, c.z);
        c.rig.body.rotation.y = c.facing;
        c.rig.cargoShard.rotation.y += dt * 3;
      }
      emitHud();
    }

    shake = Math.max(0, shake - dt * 2.5);
    camera.position.set(baseCamPos.x + (Math.random() - 0.5) * shake, baseCamPos.y, baseCamPos.z + (Math.random() - 0.5) * shake * 0.5);
    camera.lookAt(0, 0.5, 0);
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
    setPadInput: (id, active, dx, dy) => {
      const c = couriers.find((x) => x.slot.id === id);
      if (c && !c.isAi) { c.padActive = active; c.padDx = dx; c.padDy = dy; }
    },
    triggerBlink: (id) => {
      const c = couriers.find((x) => x.slot.id === id);
      if (c && !c.isAi) executeBlink(c);
    },
    setKeyInput: (id, l, ri, u, d, bl) => {
      const c = couriers.find((x) => x.slot.id === id);
      if (c && !c.isAi) { c.keyLeft = l; c.keyRight = ri; c.keyUp = u; c.keyDown = d; c.keyBlink = bl; }
    },
    dispose: () => {
      disposed = true;
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      for (const s of shards) scene.remove(s.mesh);
      shardGeo.dispose();
      normalShardMat.dispose();
      goldShardMat.dispose();
      for (const c of couriers) c.rig.dispose();
      arena.dispose();
      skyDomeGeo.dispose();
      skyDomeMat.dispose();
      skyTex.dispose();
      textures.dispose();
      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    },
  };
}
