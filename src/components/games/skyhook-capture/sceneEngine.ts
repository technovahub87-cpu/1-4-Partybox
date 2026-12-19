import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GameModeId, PLAYER_SLOTS, PlayerSlot } from '../../../data/games';
import { createSkyhookTextures } from './textures';
import { AnchorRig, createSkyRunnerRig, createSkyWorld, ISLAND_DEFS, SkyRunnerRig } from './models';

export interface SkyhookPlayerHud {
  slotId: 1 | 2 | 3 | 4;
  label: string;
  color: string;
  score: number;
  captures: number;
  hasFlag: boolean;
  isSwinging: boolean;
  isAi: boolean;
  team: 'A' | 'B';
}

export interface SkyhookHudSnapshot {
  phase: 'countdown' | 'playing' | 'ended';
  countdownValue: number;
  timeRemaining: number;
  players: SkyhookPlayerHud[];
  event: { id: number; text: string; color: string } | null;
}

export interface SkyhookController {
  setPaused: (paused: boolean) => void;
  restart: () => void;
  setPadInput: (slotId: number, active: boolean, dx: number, dy: number) => void;
  setActionHold: (slotId: number, held: boolean) => void;
  setKeyInput: (slotId: number, left: boolean, right: boolean, up: boolean, down: boolean, action: boolean) => void;
  dispose: () => void;
}

interface Runner {
  slot: PlayerSlot;
  team: 'A' | 'B';
  isAi: boolean;
  rig: SkyRunnerRig;
  line: THREE.Line;
  lineGeom: THREE.BufferGeometry;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  facing: number;
  grounded: boolean;
  coyote: number;
  hookAnchor: AnchorRig | null;
  ropeLen: number;
  hookCooldown: number;
  shieldTimer: number;
  score: number;
  captures: number;
  hasFlag: boolean;
  padActive: boolean;
  padDx: number;
  padDy: number;
  padHold: boolean;
  keyLeft: boolean;
  keyRight: boolean;
  keyUp: boolean;
  keyDown: boolean;
  keyAction: boolean;
  wasAction: boolean;
  aiThink: number;
  aiHold: boolean;
  aiDx: number;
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

export function createSkyhookEngine(options: {
  container: HTMLElement;
  mode: GameModeId;
  onHudUpdate: (snap: SkyhookHudSnapshot) => void;
  onMatchEnd: (winnerSlotId: 1 | 2 | 3 | 4, winnerTeam: 'A' | 'B' | null, scores: Record<number, number>) => void;
  audio: {
    onGrapple?: () => void;
    onJump?: () => void;
    onSnag?: () => void;
    onSteal?: () => void;
    onCapture?: () => void;
    onFall?: () => void;
    onCountdown?: (go: boolean) => void;
    onVictory?: () => void;
  };
}): SkyhookController {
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
  scene.background = new THREE.Color('#38a3eb');
  scene.fog = new THREE.Fog('#7acbf7', 34, 82);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(42, cw / ch, 0.5, 160);
  camera.position.set(0, 6.4, 30);
  camera.lookAt(0, 3.0, 0);

  // Golden-hour sunlit sky lighting
  scene.add(new THREE.HemisphereLight('#e0f2fe', '#3a7a4f', 1.15));
  const sun = new THREE.DirectionalLight('#fff6d6', 2.2);
  sun.position.set(16, 26, 18);
  sun.castShadow = !isSoftwareGl;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -22;
  sun.shadow.camera.right = 22;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -12;
  scene.add(sun);

  const rim = new THREE.DirectionalLight('#60a5fa', 0.7);
  rim.position.set(-18, 12, -16);
  scene.add(rim);

  const textures = createSkyhookTextures(renderer.capabilities.getMaxAnisotropy());
  const world = createSkyWorld(textures);
  scene.add(world.group);

  // Spark particle burst pool
  const sparks: Array<{ m: THREE.Sprite; vx: number; vy: number; life: number }> = [];
  const spawnBurst = (x: number, y: number, z: number, colorHex: string, count = 10) => {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({ map: textures.spark, color: colorHex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      sp.position.set(x, y, z);
      sp.scale.setScalar(0.55 + Math.random() * 0.45);
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 6;
      scene.add(sp);
      sparks.push({ m: sp, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd + 1.5, life: 0.45 });
    }
  };

  const runners: Runner[] = getSlots(mode).map((cfg, idx) => {
    const rig = createSkyRunnerRig(cfg.slot.hex, textures);
    scene.add(rig.group);
    scene.add(rig.shadow);
    const lineGeom = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(
      lineGeom,
      new THREE.LineBasicMaterial({ color: '#fde047', linewidth: 2 })
    );
    line.visible = false;
    scene.add(line);
    const zOffset = (idx - 1.5) * 0.65;
    const spawnX = cfg.team === 'A' ? -13.2 + (idx % 2) * 1.4 : 13.2 - (idx % 2) * 1.4;
    return {
      ...cfg,
      rig,
      line,
      lineGeom,
      x: spawnX,
      y: 0,
      z: zOffset,
      vx: 0,
      vy: 0,
      facing: cfg.team === 'A' ? 1 : -1,
      grounded: true,
      coyote: 0,
      hookAnchor: null,
      ropeLen: 5.5,
      hookCooldown: 0,
      shieldTimer: 0,
      score: 0,
      captures: 0,
      hasFlag: false,
      padActive: false,
      padDx: 0,
      padDy: 0,
      padHold: false,
      keyLeft: false,
      keyRight: false,
      keyUp: false,
      keyDown: false,
      keyAction: false,
      wasAction: false,
      aiThink: 0,
      aiHold: false,
      aiDx: 0,
    };
  });

  const flagState = { x: 0, y: 0.9, holder: null as Runner | null, respawnTimer: 0 };

  let phase: 'countdown' | 'playing' | 'ended' = 'countdown';
  let countdownTimer = 3.0;
  let lastCountInt = 4;
  let timeRemaining = 65;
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
    activeEvent = { id: ++eventId, text, color, ttl: 1.9 };
  };

  const resetRunnerToHome = (r: Runner, withShield: boolean) => {
    const idx = runners.indexOf(r);
    r.x = r.team === 'A' ? -13.1 + (idx % 2) * 1.4 : 13.1 - (idx % 2) * 1.4;
    r.y = 0.05;
    r.vx = 0;
    r.vy = 0;
    r.grounded = true;
    r.hookAnchor = null;
    r.hookCooldown = 0.15;
    r.facing = r.team === 'A' ? 1 : -1;
    r.shieldTimer = withShield ? 1.5 : 0;
  };

  const resetMatch = () => {
    phase = 'countdown';
    countdownTimer = 3.0;
    lastCountInt = 4;
    timeRemaining = 65;
    endReported = false;
    activeEvent = null;
    flagState.holder = null;
    flagState.x = 0;
    flagState.y = 0.9;
    flagState.respawnTimer = 0;
    for (const r of runners) {
      r.score = 0;
      r.captures = 0;
      r.hasFlag = false;
      r.padActive = false;
      r.padHold = false;
      r.padDx = 0;
      r.padDy = 0;
      resetRunnerToHome(r, false);
    }
    pushHud();
  };

  const pushHud = () => {
    onHudUpdate({
      phase,
      countdownValue: Math.max(0, Math.ceil(countdownTimer)),
      timeRemaining: Math.max(0, timeRemaining),
      players: runners.map((r) => ({
        slotId: r.slot.id,
        label: r.slot.label,
        color: r.slot.hex,
        score: r.score,
        captures: r.captures,
        hasFlag: r.hasFlag,
        isSwinging: Boolean(r.hookAnchor),
        isAi: r.isAi,
        team: r.team,
      })),
      event: activeEvent ? { id: activeEvent.id, text: activeEvent.text, color: activeEvent.color } : null,
    });
  };

  const getIslandUnder = (x: number, y: number, prevY: number) => {
    for (const isl of ISLAND_DEFS) {
      if (Math.abs(x - isl.x) <= isl.halfW + 0.35 && prevY >= isl.y - 0.5 && y <= isl.y + 0.08) {
        return isl;
      }
    }
    return null;
  };

  const findBestAnchor = (r: Runner, dirHint: number): AnchorRig | null => {
    let best: AnchorRig | null = null;
    let bestScore = Infinity;
    for (const a of world.anchors) {
      const dx = a.x - r.x;
      const dy = a.y - r.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 11.4 || dy < 1.2) continue;
      // Bias slightly toward movement direction
      const penalty = dirHint !== 0 && Math.sign(dx) !== Math.sign(dirHint) ? 3.2 : 0;
      if (dist + penalty < bestScore) {
        bestScore = dist + penalty;
        best = a;
      }
    }
    return best;
  };

  const dropFlagToCenter = () => {
    flagState.holder = null;
    flagState.x = 0;
    flagState.y = 0.9;
    flagState.respawnTimer = 0;
  };

  const finishMatch = () => {
    if (endReported) return;
    endReported = true;
    phase = 'ended';
    audio.onVictory?.();
    const scores: Record<number, number> = {};
    let winSlot = runners[0].slot.id;
    let bestScore = -1;
    let teamA = 0;
    let teamB = 0;
    for (const r of runners) {
      scores[r.slot.id] = r.score;
      if (r.score > bestScore) {
        bestScore = r.score;
        winSlot = r.slot.id;
      }
      if (r.team === 'A') teamA += r.score;
      else teamB += r.score;
    }
    const wt = mode === '2v2' ? (teamA >= teamB ? 'A' : 'B') : null;
    pushHud();
    onMatchEnd(winSlot, wt, scores);
  };

  const stepPhysics = (dt: number) => {
    elapsed += dt;
    if (activeEvent) {
      activeEvent.ttl -= dt;
      if (activeEvent.ttl <= 0) activeEvent = null;
    }

    // Animate sky buoys & drifting clouds
    for (const a of world.anchors) {
      a.rotor.rotation.y += dt * 11;
      a.ring.rotation.y = Math.sin(elapsed * 2 + a.x) * 0.25;
      const mat = a.ring.material as THREE.MeshStandardMaterial;
      mat.emissiveIntensity = 0.65;
    }
    for (const c of world.clouds) {
      c.position.x += dt * 0.55;
      if (c.position.x > 34) c.position.x = -34;
    }
    world.leftBeaconRing.rotation.z += dt * 1.4;
    world.rightBeaconRing.rotation.z -= dt * 1.4;

    if (phase === 'countdown') {
      countdownTimer -= dt;
      const ci = Math.ceil(countdownTimer);
      if (ci < lastCountInt && ci >= 0) {
        lastCountInt = ci;
        audio.onCountdown?.(ci === 0);
      }
      if (countdownTimer <= 0) {
        phase = 'playing';
        postEvent('GRAPPLE & CAPTURE!', '#fde047');
        pushHud();
      }
      return;
    }
    if (phase !== 'playing') return;

    timeRemaining -= dt;
    if (timeRemaining <= 0) {
      timeRemaining = 0;
      finishMatch();
      return;
    }

    const GRAVITY = -22.5;
    const MAX_X = 16.2;

    for (const r of runners) {
      if (r.hookCooldown > 0) r.hookCooldown -= dt;
      if (r.shieldTimer > 0) r.shieldTimer -= dt;
      if (r.grounded) r.coyote = 0.14;
      else if (r.coyote > 0) r.coyote -= dt;

      let moveX = 0;
      let actionHeld = false;

      if (r.isAi) {
        r.aiThink -= dt;
        const targetX = r.hasFlag
          ? r.team === 'A'
            ? -14.0
            : 14.0
          : flagState.holder
          ? flagState.holder.x
          : flagState.x;
        const dir = Math.sign(targetX - r.x);
        if (r.aiThink <= 0) {
          r.aiThink = 0.14;
          r.aiDx = Math.abs(targetX - r.x) < 0.7 ? 0 : dir;
          const distToTarget = Math.abs(targetX - r.x);
          const nearGap =
            (r.x > -9.2 && r.x < -3.0) ||
            (r.x > 3.0 && r.x < 9.2);
          const shouldHook = (nearGap || distToTarget > 5.5) && r.y < 6.8;
          if (r.hookAnchor) {
            // Release when flying forward past anchor toward target
            const swingForward = dir > 0 ? r.x > r.hookAnchor.x + 1.4 && r.vx > 3.8 : r.x < r.hookAnchor.x - 1.4 && r.vx < -3.8;
            r.aiHold = !swingForward && distToTarget > 2.2;
          } else {
            r.aiHold = shouldHook && (!r.grounded || Math.abs(r.x) > 8.6 || (Math.abs(r.x) < 3.4 && distToTarget > 5.0));
          }
        }
        moveX = r.aiDx;
        actionHeld = r.aiHold;
      } else {
        moveX = (r.keyRight ? 1 : 0) - (r.keyLeft ? 1 : 0);
        if (r.padActive && Math.abs(r.padDx) > 0.12) moveX = r.padDx;
        actionHeld = r.keyAction || r.padHold;
      }

      const justPressed = actionHeld && !r.wasAction;
      const justReleased = !actionHeld && r.wasAction;
      r.wasAction = actionHeld;

      if (Math.abs(moveX) > 0.15) r.facing = moveX > 0 ? 1 : -1;

      // Initiate grapple or hop
      if (justPressed) {
        const anchor = !r.hookAnchor && r.hookCooldown <= 0 ? findBestAnchor(r, moveX || r.facing) : null;
        if (anchor && (!r.grounded || Math.hypot(anchor.x - r.x, anchor.y - r.y) < 10.6)) {
          r.hookAnchor = anchor;
          r.ropeLen = Math.max(3.6, Math.min(7.8, Math.hypot(anchor.x - r.x, anchor.y - r.y) * 0.92));
          r.grounded = false;
          // Small kick boost on latch so pendulum starts energetic
          r.vx += (moveX || r.facing) * 3.4;
          r.vy += 1.6;
          audio.onGrapple?.();
          spawnBurst(anchor.x, anchor.y, 0, '#fde047', 6);
        } else if (r.coyote > 0) {
          r.vy = 11.4;
          r.grounded = false;
          r.coyote = 0;
          audio.onJump?.();
        }
      }

      // Release grapple -> crisp forward sling launch!
      if (justReleased && r.hookAnchor) {
        r.hookAnchor = null;
        r.hookCooldown = 0.14;
        r.vx *= 1.18;
        r.vy = Math.max(r.vy + 3.2, 6.2);
        audio.onJump?.();
      }

      // AI auto-hop off island edge to catch air before hooking
      if (r.isAi && r.grounded && actionHeld && !r.hookAnchor) {
        r.vy = 11.4;
        r.grounded = false;
        r.coyote = 0;
      }

      // Physics step
      const prevY = r.y;
      if (r.hookAnchor) {
        const a = r.hookAnchor;
        (a.ring.material as THREE.MeshStandardMaterial).emissiveIntensity = 1.6;
        // Swing pump force + gravity
        r.vx += moveX * 19.5 * dt;
        r.vy += GRAVITY * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;

        // Pendulum radial constraint
        const dx = r.x - a.x;
        const dy = r.y - a.y;
        const d = Math.hypot(dx, dy) || 0.001;
        if (d > r.ropeLen) {
          const nx = dx / d;
          const ny = dy / d;
          r.x = a.x + nx * r.ropeLen;
          r.y = a.y + ny * r.ropeLen;
          const radialVel = r.vx * nx + r.vy * ny;
          if (radialVel > 0) {
            r.vx -= radialVel * nx;
            r.vy -= radialVel * ny;
          }
        }
        // Subtle reel-in so swings stay brisk
        r.ropeLen = Math.max(3.6, r.ropeLen - dt * 0.45);
        r.vx *= 0.996;
        r.vy *= 0.996;
      } else {
        const accel = r.grounded ? 42 : 20;
        const maxSpd = 9.8;
        r.vx += moveX * accel * dt;
        r.vx *= r.grounded ? Math.pow(0.004, dt) : Math.pow(0.65, dt);
        if (Math.abs(r.vx) > maxSpd && r.grounded) r.vx = Math.sign(r.vx) * maxSpd;
        r.vy += GRAVITY * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;

        const isl = r.vy <= 0 ? getIslandUnder(r.x, r.y, prevY) : null;
        if (isl) {
          r.y = isl.y;
          r.vy = 0;
          r.grounded = true;
        } else {
          r.grounded = false;
        }
      }

      if (r.x < -MAX_X) {
        r.x = -MAX_X;
        r.vx = Math.abs(r.vx) * 0.4;
      }
      if (r.x > MAX_X) {
        r.x = MAX_X;
        r.vx = -Math.abs(r.vx) * 0.4;
      }

      // Fall recovery
      if (r.y < -8.2) {
        if (r.hasFlag) {
          r.hasFlag = false;
          dropFlagToCenter();
          postEvent('FLAG DROPPED!', '#f87171');
        }
        audio.onFall?.();
        resetRunnerToHome(r, true);
      }

      // Grab free Sky Flag
      if (!flagState.holder && Math.hypot(r.x - flagState.x, r.y + 1.0 - (flagState.y + 1.0)) < 1.85) {
        flagState.holder = r;
        r.hasFlag = true;
        r.score += 15;
        audio.onSnag?.();
        spawnBurst(r.x, r.y + 1.6, r.z, '#fde047', 12);
        postEvent(`${r.slot.label} SNATCHED THE FLAG!`, r.slot.hex);
      }

      // Score Capture at Home Beacon!
      if (r.hasFlag) {
        const homeX = r.team === 'A' ? -14.0 : 14.0;
        if (Math.hypot(r.x - homeX, r.y) < 2.2) {
          r.hasFlag = false;
          r.captures += 1;
          r.score += 100;
          audio.onCapture?.();
          spawnBurst(homeX, 1.4, 0, r.slot.hex, 20);
          postEvent(`${r.slot.label} CAPTURE +100!`, '#fde047');
          dropFlagToCenter();
        }
      }
    }

    // Mid-air flag steal collisions
    if (flagState.holder) {
      const carrier = flagState.holder;
      for (const r of runners) {
        if (r === carrier || r.team === carrier.team || r.shieldTimer > 0) continue;
        if (Math.hypot(r.x - carrier.x, r.y - carrier.y) < 1.45) {
          carrier.hasFlag = false;
          carrier.shieldTimer = 1.1;
          carrier.vx = Math.sign(carrier.x - r.x || 1) * 7.5;
          carrier.vy = 6.5;
          carrier.hookAnchor = null;
          r.hasFlag = true;
          r.score += 30;
          flagState.holder = r;
          audio.onSteal?.();
          spawnBurst(r.x, r.y + 1.3, r.z, r.slot.hex, 14);
          postEvent(`${r.slot.label} STOLE IT! +30`, r.slot.hex);
          break;
        }
      }
    }

    // Update flag world transform
    if (flagState.holder) {
      const h = flagState.holder;
      flagState.x = h.x;
      flagState.y = h.y;
      world.flagGroup.position.set(h.x - h.facing * 0.45, h.y + 1.45, h.z);
      world.flagGroup.rotation.z = Math.sin(elapsed * 10) * 0.12 - h.facing * 0.25;
      world.flagBeam.visible = false;
    } else {
      world.flagGroup.position.set(flagState.x, flagState.y + Math.sin(elapsed * 3.5) * 0.22 + 0.3, 0);
      world.flagGroup.rotation.z = 0;
      world.flagBeam.visible = true;
    }
    world.flagCloth.rotation.y = Math.sin(elapsed * 7) * 0.28;

    // Update runner visuals + grapple cables + contact shadows
    for (const r of runners) {
      r.rig.group.position.set(r.x, r.y, r.z);
      r.rig.body.rotation.y = r.facing > 0 ? Math.PI / 2 : -Math.PI / 2;
      r.rig.body.rotation.z = r.hookAnchor ? Math.max(-0.6, Math.min(0.6, -r.vx * 0.045)) : 0;
      r.rig.flagHalo.visible = r.hasFlag;
      r.rig.shield.visible = r.shieldTimer > 0;
      const runCycle = r.grounded && Math.abs(r.vx) > 0.6 ? Math.sin(elapsed * 16 + r.slot.id) * 0.75 : 0.25;
      r.rig.leftLeg.rotation.x = runCycle;
      r.rig.rightLeg.rotation.x = -runCycle;
      r.rig.leftArm.rotation.x = r.hookAnchor ? -2.3 : -runCycle;
      r.rig.rightArm.rotation.x = r.hookAnchor ? -2.6 : runCycle;
      r.rig.cape.rotation.x = 0.25 + Math.min(1.0, Math.hypot(r.vx, r.vy) * 0.09);

      // Update cable line
      if (r.hookAnchor) {
        r.line.visible = true;
        const arr = r.lineGeom.attributes.position as THREE.BufferAttribute;
        arr.setXYZ(0, r.x, r.y + 1.35, r.z);
        arr.setXYZ(1, r.hookAnchor.x, r.hookAnchor.y, 0);
        arr.needsUpdate = true;
      } else {
        r.line.visible = false;
      }

      // Ground contact shadow projected to nearest island beneath runner
      let shadowY: number | null = null;
      for (const isl of ISLAND_DEFS) {
        if (Math.abs(r.x - isl.x) <= isl.halfW + 0.15 && r.y >= isl.y - 0.1) {
          shadowY = isl.y + 0.05;
        }
      }
      if (shadowY !== null) {
        r.rig.shadow.visible = true;
        r.rig.shadow.position.set(r.x, shadowY, r.z);
        const h = Math.max(0, r.y - shadowY);
        const s = Math.max(0.35, 1.0 - h * 0.08);
        r.rig.shadow.scale.setScalar(s);
        (r.rig.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.15, 0.58 - h * 0.05);
      } else {
        r.rig.shadow.visible = false;
      }
    }

    // Update sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.m);
        p.m.material.dispose();
        sparks.splice(i, 1);
      } else {
        p.m.position.x += p.vx * dt;
        p.m.position.y += p.vy * dt;
        p.vy -= 10 * dt;
        p.m.material.opacity = p.life / 0.45;
      }
    }

    // Smooth camera tracking
    const targetCamX = flagState.x * 0.18;
    camera.position.x += (targetCamX - camera.position.x) * Math.min(1, dt * 4);
    camera.lookAt(targetCamX * 0.7, 3.0, 0);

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
    camera.aspect = nw / nh;
    camera.position.z = nw / nh < 1.1 ? 37 : nw / nh < 1.4 ? 32 : 29;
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
      const r = runners.find((x) => x.slot.id === slotId);
      if (!r) return;
      r.padActive = active;
      r.padDx = dx;
      r.padDy = dy;
    },
    setActionHold: (slotId, held) => {
      const r = runners.find((x) => x.slot.id === slotId);
      if (r) r.padHold = held;
    },
    setKeyInput: (slotId, left, right, up, down, action) => {
      const r = runners.find((x) => x.slot.id === slotId);
      if (!r) return;
      r.keyLeft = left;
      r.keyRight = right;
      r.keyUp = up;
      r.keyDown = down;
      r.keyAction = action;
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
