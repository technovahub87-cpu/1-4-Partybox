import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GameModeId, PLAYER_SLOTS, PlayerSlot } from '../../../data/games';
import { createReactorTextures } from './textures';
import { createEngineerRig, createReactorArena, EngineerRig } from './models';

export interface ReactorPlayerHud {
  slotId: 1 | 2 | 3 | 4;
  label: string;
  color: string;
  score: number;
  defuses: number;
  stunned: boolean;
  isAi: boolean;
  team: 'A' | 'B';
}

export interface ReactorHudSnapshot {
  phase: 'countdown' | 'playing' | 'ended';
  countdownValue: number;
  timeRemaining: number;
  stability: number;
  activeConsoleLabel: string;
  activeConsoleColor: string;
  players: ReactorPlayerHud[];
  event: { id: number; text: string; color: string } | null;
}

export interface ReactorController {
  setPaused: (paused: boolean) => void;
  restart: () => void;
  setPadInput: (slotId: number, active: boolean, dx: number, dy: number) => void;
  triggerAction: (slotId: number) => void;
  setKeyInput: (slotId: number, left: boolean, right: boolean, up: boolean, down: boolean, act: boolean) => void;
  dispose: () => void;
}

interface Engineer {
  slot: PlayerSlot;
  team: 'A' | 'B';
  isAi: boolean;
  rig: EngineerRig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  score: number;
  defuses: number;
  stunTimer: number;
  actionCooldown: number;
  zapAnim: number;
  padActive: boolean;
  padDx: number;
  padDy: number;
  keyLeft: boolean;
  keyRight: boolean;
  keyUp: boolean;
  keyDown: boolean;
  keyAct: boolean;
  wasAct: boolean;
  aiThink: number;
  aiDx: number;
  aiDz: number;
}

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(name);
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

export function createReactorEngine(options: {
  container: HTMLElement;
  mode: GameModeId;
  onHudUpdate: (snap: ReactorHudSnapshot) => void;
  onMatchEnd: (winnerSlotId: 1 | 2 | 3 | 4, winnerTeam: 'A' | 'B' | null, scores: Record<number, number>) => void;
  audio: {
    onLock?: () => void;
    onZap?: () => void;
    onVentWarn?: () => void;
    onVentBurst?: () => void;
    onCountdown?: (go: boolean) => void;
    onVictory?: () => void;
  };
}): ReactorController {
  const { container, mode, onHudUpdate, onMatchEnd, audio } = options;

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const isSoftwareGl = detectSoftwareWebGL(renderer);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  if (!isSoftwareGl) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const cw = Math.max(1, container.clientWidth || window.innerWidth);
  const ch = Math.max(1, container.clientHeight || window.innerHeight);
  renderer.setSize(cw, ch, false);
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09131f');
  scene.fog = new THREE.Fog('#0c1b2c', 26, 62);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(44, cw / ch, 0.5, 120);
  camera.position.set(0, 22.0, 21.5);
  camera.lookAt(0, 0.8, -0.4);

  scene.add(new THREE.HemisphereLight('#bae6fd', '#0f172a', 1.05));
  const key = new THREE.DirectionalLight('#e0f2fe', 2.15);
  key.position.set(14, 26, 14);
  key.castShadow = !isSoftwareGl;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -18;
  key.shadow.camera.right = 18;
  key.shadow.camera.top = 18;
  key.shadow.camera.bottom = -18;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#38bdf8', 1.45);
  rim.position.set(-16, 12, -16);
  scene.add(rim);

  const textures = createReactorTextures(renderer.capabilities.getMaxAnisotropy());
  const arena = createReactorArena(textures);
  scene.add(arena.group);

  const sparks: Array<{ m: THREE.Sprite; vx: number; vy: number; vz: number; life: number }> = [];
  const spawnBurst = (x: number, y: number, z: number, colorHex: string, count = 12) => {
    for (let i = 0; i < count; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: textures.spark, color: colorHex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      sp.position.set(x, y, z);
      sp.scale.setScalar(0.55);
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.5;
      scene.add(sp);
      sparks.push({ m: sp, vx: Math.cos(a) * spd, vy: 2.0 + Math.random() * 4.5, vz: Math.sin(a) * spd, life: 0.45 });
    }
  };

  const engineers: Engineer[] = getSlots(mode).map((cfg, idx) => {
    const rig = createEngineerRig(cfg.slot.hex, textures);
    scene.add(rig.group);
    const a = idx * (Math.PI / 2) + 0.4;
    return {
      ...cfg,
      rig,
      x: Math.cos(a) * 5.2,
      z: Math.sin(a) * 5.2,
      vx: 0,
      vz: 0,
      facing: -a,
      score: 0,
      defuses: 0,
      stunTimer: 0,
      actionCooldown: 0,
      zapAnim: 0,
      padActive: false,
      padDx: 0,
      padDy: 0,
      keyLeft: false,
      keyRight: false,
      keyUp: false,
      keyDown: false,
      keyAct: false,
      wasAct: false,
      aiThink: 0,
      aiDx: 0,
      aiDz: 0,
    };
  });

  // Steam vent state
  const ventStates = arena.vents.map(() => ({ state: 'idle' as 'idle' | 'warn' | 'blast', timer: 0 }));
  let ventScheduleTimer = 3.2;

  let activeConsoleIdx = 0;
  let stability = 35;
  let phase: 'countdown' | 'playing' | 'ended' = 'countdown';
  let countdownTimer = 3.0;
  let lastCountInt = 4;
  let timeRemaining = 60;
  let paused = false;
  let disposed = false;
  let elapsed = 0;
  let hudAccum = 0;
  let eventId = 0;
  let activeEvent: { id: number; text: string; color: string; ttl: number } | null = null;
  let endReported = false;
  let rafId = 0;
  let timerId = 0;
  let lastTime = performance.now();

  const postEvent = (text: string, color: string) => {
    activeEvent = { id: ++eventId, text, color, ttl: 1.85 };
  };

  const pickNextConsole = () => {
    let next = activeConsoleIdx;
    while (next === activeConsoleIdx) next = Math.floor(Math.random() * arena.consoles.length);
    activeConsoleIdx = next;
  };

  const resetMatch = () => {
    phase = 'countdown';
    countdownTimer = 3.0;
    lastCountInt = 4;
    timeRemaining = 60;
    stability = 35;
    activeConsoleIdx = Math.floor(Math.random() * arena.consoles.length);
    endReported = false;
    activeEvent = null;
    ventScheduleTimer = 3.0;
    for (const vs of ventStates) {
      vs.state = 'idle';
      vs.timer = 0;
    }
    engineers.forEach((e, idx) => {
      const a = idx * (Math.PI / 2) + 0.4;
      e.x = Math.cos(a) * 5.2;
      e.z = Math.sin(a) * 5.2;
      e.vx = 0;
      e.vz = 0;
      e.score = 0;
      e.defuses = 0;
      e.stunTimer = 0;
      e.actionCooldown = 0;
      e.zapAnim = 0;
      e.padActive = false;
      e.padDx = 0;
      e.padDy = 0;
    });
    pushHud();
  };

  const pushHud = () => {
    const c = arena.consoles[activeConsoleIdx];
    onHudUpdate({
      phase,
      countdownValue: Math.max(0, Math.ceil(countdownTimer)),
      timeRemaining: Math.max(0, timeRemaining),
      stability: Math.round(stability),
      activeConsoleLabel: c.label,
      activeConsoleColor: c.colorHex,
      players: engineers.map((e) => ({
        slotId: e.slot.id,
        label: e.slot.label,
        color: e.slot.hex,
        score: e.score,
        defuses: e.defuses,
        stunned: e.stunTimer > 0,
        isAi: e.isAi,
        team: e.team,
      })),
      event: activeEvent ? { id: activeEvent.id, text: activeEvent.text, color: activeEvent.color } : null,
    });
  };

  const finishMatch = (reason: string) => {
    if (endReported) return;
    endReported = true;
    phase = 'ended';
    audio.onVictory?.();
    postEvent(reason, '#38bdf8');
    const scores: Record<number, number> = {};
    let winSlot = engineers[0].slot.id;
    let best = -1;
    let teamA = 0;
    let teamB = 0;
    for (const e of engineers) {
      scores[e.slot.id] = e.score;
      if (e.score > best) {
        best = e.score;
        winSlot = e.slot.id;
      }
      if (e.team === 'A') teamA += e.score;
      else teamB += e.score;
    }
    pushHud();
    onMatchEnd(winSlot, mode === '2v2' ? (teamA >= teamB ? 'A' : 'B') : null, scores);
  };

  const triggerEngineerAction = (e: Engineer) => {
    if (phase !== 'playing' || e.stunTimer > 0 || e.actionCooldown > 0) return;
    e.actionCooldown = 0.55;
    e.zapAnim = 0.35;

    const active = arena.consoles[activeConsoleIdx];
    const distToConsole = Math.hypot(e.x - active.x, e.z - active.z);
    if (distToConsole <= 2.95) {
      e.score += 65;
      e.defuses += 1;
      stability = Math.min(100, stability + 16);
      audio.onLock?.();
      spawnBurst(active.x, 1.8, active.z, '#fde047', 16);
      postEvent(`${e.slot.label} LOCKED ${active.label}! +65`, active.colorHex);
      if (stability >= 100) {
        finishMatch('REACTOR STABILIZED!');
      } else {
        pickNextConsole();
      }
      return;
    }

    // Sabotage EMP pulse against nearby rivals!
    audio.onZap?.();
    let hitAny = false;
    for (const other of engineers) {
      if (other === e || other.team === e.team) continue;
      const d = Math.hypot(other.x - e.x, other.z - e.z);
      if (d <= 2.75) {
        hitAny = true;
        other.stunTimer = 0.95;
        const nx = (other.x - e.x) / (d || 1);
        const nz = (other.z - e.z) / (d || 1);
        other.vx = nx * 11.5;
        other.vz = nz * 11.5;
        e.score += 15;
        spawnBurst(other.x, 1.3, other.z, '#38bdf8', 10);
      }
    }
    if (hitAny) postEvent(`${e.slot.label} SABOTAGE ZAP! +15`, e.slot.hex);
  };

  const stepPhysics = (dt: number) => {
    elapsed += dt;
    if (activeEvent) {
      activeEvent.ttl -= dt;
      if (activeEvent.ttl <= 0) activeEvent = null;
    }

    // Animate reactor core & color shift by stability
    const stableRatio = Math.max(0, Math.min(1, stability / 100));
    const coreColor = new THREE.Color().setHSL(stableRatio < 0.35 ? 0.02 + stableRatio * 0.25 : 0.54, 0.92, 0.58);
    const coreMat = arena.plasmaCore.material as THREE.MeshStandardMaterial;
    coreMat.color.copy(coreColor);
    coreMat.emissive.copy(coreColor);
    coreMat.emissiveIntensity = 1.15 + Math.sin(elapsed * 8) * 0.3;
    arena.coreLight.color.copy(coreColor);
    arena.coilLower.rotation.z += dt * (1.5 + (1 - stableRatio) * 4);
    arena.coilUpper.rotation.z -= dt * (2.0 + (1 - stableRatio) * 4);
    arena.coilLower.position.y = 2.0 + Math.sin(elapsed * 3) * 0.22;
    arena.coilUpper.position.y = 4.5 + Math.cos(elapsed * 3) * 0.22;

    // Highlight active sequence lock console & cable
    arena.consoles.forEach((c, idx) => {
      const isActive = idx === activeConsoleIdx;
      const ringMat = c.targetRing.material as THREE.MeshStandardMaterial;
      const cableMat = c.cable.material as THREE.MeshStandardMaterial;
      ringMat.emissiveIntensity = isActive ? 1.2 + Math.sin(elapsed * 12) * 0.6 : 0.08;
      c.targetRing.scale.setScalar(isActive ? 1.0 + Math.sin(elapsed * 8) * 0.12 : 0.85);
      c.beacon.rotation.y += dt * (isActive ? 4.5 : 1.0);
      c.beacon.scale.setScalar(isActive ? 1.28 : 0.9);
      cableMat.emissiveIntensity = isActive ? 1.1 + Math.sin(elapsed * 10) * 0.45 : 0.15;
    });

    if (phase === 'countdown') {
      countdownTimer -= dt;
      const ci = Math.ceil(countdownTimer);
      if (ci < lastCountInt && ci >= 0) {
        lastCountInt = ci;
        audio.onCountdown?.(ci === 0);
      }
      if (countdownTimer <= 0) {
        phase = 'playing';
        postEvent(`LOCK ${arena.consoles[activeConsoleIdx].label}!`, arena.consoles[activeConsoleIdx].colorHex);
        pushHud();
      }
      return;
    }
    if (phase !== 'playing') return;

    timeRemaining -= dt;
    stability = Math.max(0, stability - dt * 1.4);
    if (timeRemaining <= 0) {
      timeRemaining = 0;
      finishMatch(stability >= 60 ? 'CORE CONTAINED!' : 'TIME UP!');
      return;
    }

    // Steam vent overload scheduler
    ventScheduleTimer -= dt;
    if (ventScheduleTimer <= 0) {
      ventScheduleTimer = 3.8 + Math.random() * 1.6;
      const picks = [Math.floor(Math.random() * 4)];
      if (Math.random() < 0.55) picks.push((picks[0] + 2) % 4);
      for (const idx of picks) {
        if (ventStates[idx].state === 'idle') {
          ventStates[idx].state = 'warn';
          ventStates[idx].timer = 1.15;
        }
      }
      audio.onVentWarn?.();
    }

    for (let i = 0; i < ventStates.length; i++) {
      const vs = ventStates[i];
      const vNode = arena.vents[i];
      const rMat = vNode.ring.material as THREE.MeshStandardMaterial;
      const pMat = vNode.plume.material as THREE.MeshBasicMaterial;
      if (vs.state === 'idle') {
        rMat.emissiveIntensity = 0;
        pMat.opacity = 0;
      } else if (vs.state === 'warn') {
        vs.timer -= dt;
        rMat.emissiveIntensity = 0.8 + Math.sin(elapsed * 22) * 0.6;
        pMat.opacity = 0.12;
        if (vs.timer <= 0) {
          vs.state = 'blast';
          vs.timer = 1.1;
          audio.onVentBurst?.();
        }
      } else {
        vs.timer -= dt;
        rMat.emissiveIntensity = 2.0;
        pMat.opacity = 0.55 + Math.sin(elapsed * 30) * 0.15;
        vNode.plume.scale.set(1 + Math.sin(elapsed * 25) * 0.12, 1, 1 + Math.cos(elapsed * 25) * 0.12);
        if (vs.timer <= 0) {
          vs.state = 'idle';
          vs.timer = 0;
        }
      }
    }

    // Step engineers
    const targetConsole = arena.consoles[activeConsoleIdx];
    for (const e of engineers) {
      if (e.stunTimer > 0) e.stunTimer -= dt;
      if (e.actionCooldown > 0) e.actionCooldown -= dt;
      if (e.zapAnim > 0) e.zapAnim -= dt;

      let ix = 0;
      let iz = 0;
      let actPressed = false;

      if (e.isAi) {
        e.aiThink -= dt;
        if (e.aiThink <= 0) {
          e.aiThink = 0.12;
          let tx = targetConsole.x;
          let tz = targetConsole.z;
          // Steer slightly around center reactor core
          const dx = tx - e.x;
          const dz = tz - e.z;
          const d = Math.hypot(dx, dz) || 1;
          let mx = dx / d;
          let mz = dz / d;
          // Avoid blasting vents
          for (let i = 0; i < ventStates.length; i++) {
            if (ventStates[i].state === 'idle') continue;
            const vn = arena.vents[i];
            const vd = Math.hypot(e.x - vn.x, e.z - vn.z);
            if (vd < 2.8) {
              mx += (e.x - vn.x) / (vd || 1) * 1.4;
              mz += (e.z - vn.z) / (vd || 1) * 1.4;
            }
          }
          const len = Math.hypot(mx, mz) || 1;
          e.aiDx = d < 1.2 ? 0 : mx / len;
          e.aiDz = d < 1.2 ? 0 : mz / len;
          if (d < 2.6) actPressed = true;
          else if (engineers.some((o) => o !== e && o.team !== e.team && Math.hypot(o.x - e.x, o.z - e.z) < 2.2) && Math.random() < 0.3) {
            actPressed = true;
          }
        }
        ix = e.aiDx;
        iz = e.aiDz;
      } else {
        ix = (e.keyRight ? 1 : 0) - (e.keyLeft ? 1 : 0);
        iz = (e.keyDown ? 1 : 0) - (e.keyUp ? 1 : 0);
        if (e.padActive && Math.hypot(e.padDx, e.padDy) > 0.12) {
          ix = e.padDx;
          iz = e.padDy;
        }
        actPressed = e.keyAct && !e.wasAct;
        e.wasAct = e.keyAct;
      }

      if (actPressed) triggerEngineerAction(e);

      const moveScale = e.stunTimer > 0 ? 0.2 : 1.0;
      e.vx += ix * 44 * moveScale * dt;
      e.vz += iz * 44 * moveScale * dt;
      e.vx *= Math.pow(0.008, dt);
      e.vz *= Math.pow(0.008, dt);
      e.x += e.vx * dt;
      e.z += e.vz * dt;

      // Collide with central reactor core
      const cd = Math.hypot(e.x, e.z);
      if (cd < 3.45) {
        const nx = e.x / (cd || 1);
        const nz = e.z / (cd || 1);
        e.x = nx * 3.45;
        e.z = nz * 3.45;
      }
      // Keep within wide rectangular industrial control deck
      e.x = Math.max(-11.1, Math.min(11.1, e.x));
      e.z = Math.max(-7.3, Math.min(7.3, e.z));

      // Vent blast knockback
      for (let i = 0; i < ventStates.length; i++) {
        if (ventStates[i].state !== 'blast') continue;
        const vn = arena.vents[i];
        const vd = Math.hypot(e.x - vn.x, e.z - vn.z);
        if (vd < 1.65 && e.stunTimer <= 0) {
          e.stunTimer = 0.6;
          e.vx = ((e.x - vn.x) / (vd || 1)) * 12;
          e.vz = ((e.z - vn.z) / (vd || 1)) * 12;
          e.score = Math.max(0, e.score - 10);
          spawnBurst(e.x, 1.4, e.z, '#fb923c', 8);
        }
      }

      if (Math.hypot(e.vx, e.vz) > 0.4) {
        e.facing = Math.atan2(e.vx, e.vz);
      }

      // Update rig pose
      e.rig.group.position.set(e.x, 0, e.z);
      e.rig.body.rotation.y = e.facing;
      e.rig.body.rotation.z = e.stunTimer > 0 ? Math.sin(elapsed * 28) * 0.25 : 0;
      e.rig.stunHalo.visible = e.stunTimer > 0;
      const runCycle = Math.hypot(e.vx, e.vz) > 0.6 ? Math.sin(elapsed * 16 + e.slot.id) * 0.72 : 0;
      e.rig.leftLeg.rotation.x = runCycle;
      e.rig.rightLeg.rotation.x = -runCycle;
      e.rig.leftArm.rotation.x = -runCycle;
      e.rig.rightArm.rotation.x = runCycle;

      const zapMat = e.rig.zapRing.material as THREE.MeshBasicMaterial;
      if (e.zapAnim > 0) {
        zapMat.opacity = (e.zapAnim / 0.35) * 0.85;
        e.rig.zapRing.scale.setScalar(1.0 + (1 - e.zapAnim / 0.35) * 0.85);
      } else {
        zapMat.opacity = 0;
      }
    }

    // Sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        scene.remove(s.m);
        s.m.material.dispose();
        sparks.splice(i, 1);
      } else {
        s.m.position.x += s.vx * dt;
        s.m.position.y += s.vy * dt;
        s.m.position.z += s.vz * dt;
        s.vy -= 9 * dt;
        s.m.material.opacity = s.life / 0.45;
      }
    }

    hudAccum += dt;
    if (hudAccum >= 0.08) {
      hudAccum = 0;
      pushHud();
    }
  };

  const renderFrame = () => {
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    if (!paused) stepPhysics(dt);
    renderer.render(scene, camera);
  };

  const scheduleNext = () => {
    if (disposed) return;
    if (isSoftwareGl) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        if (sync) {
          timerId = window.setTimeout(() => {
            if (!disposed) {
              gl.deleteSync(sync);
              renderFrame();
              scheduleNext();
            }
          }, 80);
          return;
        }
      }
      timerId = window.setTimeout(() => {
        if (!disposed) {
          renderFrame();
          scheduleNext();
        }
      }, 80);
    } else {
      rafId = requestAnimationFrame(() => {
        if (!disposed) {
          renderFrame();
          scheduleNext();
        }
      });
    }
  };

  const onResize = () => {
    const nw = Math.max(1, container.clientWidth || window.innerWidth);
    const nh = Math.max(1, container.clientHeight || window.innerHeight);
    const aspect = nw / nh;
    camera.aspect = aspect;
    if (aspect < 0.85) {
      camera.position.set(0, 31, 29);
      camera.fov = 54;
    } else if (aspect < 1.2) {
      camera.position.set(0, 25, 24.5);
      camera.fov = 48;
    } else {
      camera.position.set(0, 22, 21.5);
      camera.fov = 44;
    }
    camera.lookAt(0, 0.8, -0.4);
    camera.updateProjectionMatrix();
    renderer.setSize(nw, nh, false);
  };
  onResize();
  window.addEventListener('resize', onResize);

  resetMatch();
  scheduleNext();

  return {
    setPaused: (p) => {
      paused = p;
      lastTime = performance.now();
    },
    restart: () => resetMatch(),
    setPadInput: (slotId, active, dx, dy) => {
      const e = engineers.find((x) => x.slot.id === slotId);
      if (!e) return;
      e.padActive = active;
      e.padDx = dx;
      e.padDy = dy;
    },
    triggerAction: (slotId) => {
      const e = engineers.find((x) => x.slot.id === slotId);
      if (e) triggerEngineerAction(e);
    },
    setKeyInput: (slotId, left, right, up, down, act) => {
      const e = engineers.find((x) => x.slot.id === slotId);
      if (!e) return;
      e.keyLeft = left;
      e.keyRight = right;
      e.keyUp = up;
      e.keyDown = down;
      e.keyAct = act;
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      window.removeEventListener('resize', onResize);
      for (const s of sparks) {
        scene.remove(s.m);
        s.m.material.dispose();
      }
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const m = (obj as THREE.Mesh).material;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
      });
      textures.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
