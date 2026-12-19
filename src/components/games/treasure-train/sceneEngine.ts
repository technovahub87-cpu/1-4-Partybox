import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GameModeId, PLAYER_SLOTS, PlayerSlot } from '../../../data/games';
import { createTrainTextures } from './textures';
import { createGantryHazard, createHopperRig, createTrainWorld, HopperRig, TRAIN_CARS } from './models';

export interface TrainPlayerHud {
  slotId: 1 | 2 | 3 | 4;
  label: string;
  color: string;
  score: number;
  crates: number;
  isDucking: boolean;
  isAi: boolean;
  team: 'A' | 'B';
}

export interface TrainHudSnapshot {
  phase: 'countdown' | 'playing' | 'ended';
  countdownValue: number;
  timeRemaining: number;
  braking: boolean;
  players: TrainPlayerHud[];
  event: { id: number; text: string; color: string } | null;
}

export interface TrainController {
  setPaused: (paused: boolean) => void;
  restart: () => void;
  setPadInput: (slotId: number, active: boolean, dx: number, dy: number) => void;
  triggerJump: (slotId: number) => void;
  setKeyInput: (slotId: number, left: boolean, right: boolean, up: boolean, down: boolean, jump: boolean) => void;
  dispose: () => void;
}

interface LootCrate {
  x: number;
  z: number;
  ruby: boolean;
  mesh: THREE.Mesh;
}

interface Gantry {
  x: number;
  mesh: THREE.Group;
  hitIds: Set<number>;
}

interface Hopper {
  slot: PlayerSlot;
  team: 'A' | 'B';
  isAi: boolean;
  rig: HopperRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  facing: number;
  grounded: boolean;
  coyote: number;
  ducking: boolean;
  stunTimer: number;
  shieldTimer: number;
  score: number;
  crates: number;
  padActive: boolean;
  padDx: number;
  padDy: number;
  keyLeft: boolean;
  keyRight: boolean;
  keyUp: boolean;
  keyDown: boolean;
  keyJump: boolean;
  wasJump: boolean;
  aiThink: number;
  aiDx: number;
  aiDuck: boolean;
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

export function createTrainEngine(options: {
  container: HTMLElement;
  mode: GameModeId;
  onHudUpdate: (snap: TrainHudSnapshot) => void;
  onMatchEnd: (winnerSlotId: 1 | 2 | 3 | 4, winnerTeam: 'A' | 'B' | null, scores: Record<number, number>) => void;
  audio: {
    onJump?: () => void;
    onLoot?: (ruby: boolean) => void;
    onHazard?: () => void;
    onHit?: () => void;
    onFall?: () => void;
    onCountdown?: (go: boolean) => void;
    onVictory?: () => void;
  };
}): TrainController {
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
  scene.background = new THREE.Color('#e9985e');
  scene.fog = new THREE.Fog('#e6a874', 28, 76);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;

  const camera = new THREE.PerspectiveCamera(42, cw / ch, 0.5, 140);
  camera.position.set(1.2, 7.6, 23.5);
  camera.lookAt(0.5, 2.2, 0);

  scene.add(new THREE.HemisphereLight('#fde68a', '#7c2d12', 1.15));
  const sun = new THREE.DirectionalLight('#fff2cc', 2.3);
  sun.position.set(22, 18, 16);
  sun.castShadow = !isSoftwareGl;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -20;
  sun.shadow.camera.right = 22;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -10;
  scene.add(sun);

  const textures = createTrainTextures(renderer.capabilities.getMaxAnisotropy());
  const world = createTrainWorld(textures);
  scene.add(world.group);

  // Particle pools (steam & sparks)
  const steamPuffs: Array<{ m: THREE.Sprite; vx: number; vy: number; life: number }> = [];
  const sparks: Array<{ m: THREE.Sprite; vx: number; vy: number; life: number }> = [];

  const spawnBurst = (x: number, y: number, z: number, colorHex: string, count = 8) => {
    for (let i = 0; i < count; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: textures.spark, color: colorHex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
      );
      sp.position.set(x, y, z);
      sp.scale.setScalar(0.55);
      const a = Math.random() * Math.PI * 2;
      scene.add(sp);
      sparks.push({ m: sp, vx: Math.cos(a) * (2.5 + Math.random() * 4.5), vy: 2 + Math.random() * 4.5, life: 0.42 });
    }
  };

  const hoppers: Hopper[] = getSlots(mode).map((cfg, idx) => {
    const rig = createHopperRig(cfg.slot.hex, textures);
    scene.add(rig.group);
    scene.add(rig.shadow);
    const car = TRAIN_CARS[idx % TRAIN_CARS.length];
    return {
      ...cfg,
      rig,
      x: car.x,
      y: car.deckY,
      z: (idx - 1.5) * 0.52,
      vx: 0,
      vy: 0,
      facing: 1,
      grounded: true,
      coyote: 0,
      ducking: false,
      stunTimer: 0,
      shieldTimer: 0,
      score: 0,
      crates: 0,
      padActive: false,
      padDx: 0,
      padDy: 0,
      keyLeft: false,
      keyRight: false,
      keyUp: false,
      keyDown: false,
      keyJump: false,
      wasJump: false,
      aiThink: 0,
      aiDx: 0,
      aiDuck: false,
    };
  });

  const crates: LootCrate[] = [];
  const gantries: Gantry[] = [];
  let crateTimer = 0.6;
  let gantryTimer = 2.8;
  let brakeTimer = 8.5;
  let brakeActiveTimer = 0;
  let brakeDir = 1;
  let steamTimer = 0;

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
    activeEvent = { id: ++eventId, text, color, ttl: 1.8 };
  };

  const spawnCrate = () => {
    if (crates.length >= 6) return;
    const car = TRAIN_CARS[Math.floor(Math.random() * TRAIN_CARS.length)];
    const ruby = Math.random() < 0.28;
    const mesh = new THREE.Mesh(
      ruby ? new THREE.OctahedronGeometry(0.46, 0) : new THREE.BoxGeometry(0.76, 0.7, 0.76),
      ruby
        ? new THREE.MeshStandardMaterial({ color: '#f43f5e', emissive: '#e11d48', emissiveIntensity: 0.75, roughness: 0.15, metalness: 0.45 })
        : new THREE.MeshStandardMaterial({ map: textures.goldCrate, metalness: 0.65, roughness: 0.3 })
    );
    const x = car.x + (Math.random() - 0.5) * 2.4;
    const z = (Math.random() - 0.5) * 1.4;
    mesh.position.set(x, car.deckY + 0.55, z);
    mesh.castShadow = true;
    scene.add(mesh);
    crates.push({ x, z, ruby, mesh });
  };

  const clearDynamic = () => {
    for (const c of crates) {
      scene.remove(c.mesh);
      c.mesh.geometry.dispose();
      (c.mesh.material as THREE.Material).dispose();
    }
    crates.length = 0;
    for (const g of gantries) {
      scene.remove(g.mesh);
    }
    gantries.length = 0;
  };

  const resetHopper = (h: Hopper, withShield: boolean) => {
    const idx = hoppers.indexOf(h);
    const car = TRAIN_CARS[Math.min(TRAIN_CARS.length - 1, idx + (hoppers.length <= 2 ? 1 : 0))];
    h.x = car.x;
    h.y = car.deckY;
    h.vx = 0;
    h.vy = 0;
    h.grounded = true;
    h.ducking = false;
    h.stunTimer = 0;
    h.shieldTimer = withShield ? 1.5 : 0;
  };

  const resetMatch = () => {
    clearDynamic();
    phase = 'countdown';
    countdownTimer = 3.0;
    lastCountInt = 4;
    timeRemaining = 60;
    endReported = false;
    activeEvent = null;
    crateTimer = 0.2;
    gantryTimer = 2.8;
    brakeTimer = 9.0;
    brakeActiveTimer = 0;
    for (const h of hoppers) {
      h.score = 0;
      h.crates = 0;
      h.padActive = false;
      h.padDx = 0;
      h.padDy = 0;
      resetHopper(h, false);
    }
    spawnCrate();
    spawnCrate();
    spawnCrate();
    pushHud();
  };

  const pushHud = () => {
    onHudUpdate({
      phase,
      countdownValue: Math.max(0, Math.ceil(countdownTimer)),
      timeRemaining: Math.max(0, timeRemaining),
      braking: brakeActiveTimer > 0,
      players: hoppers.map((h) => ({
        slotId: h.slot.id,
        label: h.slot.label,
        color: h.slot.hex,
        score: h.score,
        crates: h.crates,
        isDucking: h.ducking,
        isAi: h.isAi,
        team: h.team,
      })),
      event: activeEvent ? { id: activeEvent.id, text: activeEvent.text, color: activeEvent.color } : null,
    });
  };

  const getCarUnder = (x: number, y: number, prevY: number) => {
    for (const c of TRAIN_CARS) {
      if (Math.abs(x - c.x) <= c.halfW + 0.22 && prevY >= c.deckY - 0.35 && y <= c.deckY + 0.08) {
        return c;
      }
    }
    return null;
  };

  const finishMatch = () => {
    if (endReported) return;
    endReported = true;
    phase = 'ended';
    audio.onVictory?.();
    const scores: Record<number, number> = {};
    let winSlot = hoppers[0].slot.id;
    let best = -1;
    let teamA = 0;
    let teamB = 0;
    for (const h of hoppers) {
      scores[h.slot.id] = h.score;
      if (h.score > best) {
        best = h.score;
        winSlot = h.slot.id;
      }
      if (h.team === 'A') teamA += h.score;
      else teamB += h.score;
    }
    pushHud();
    onMatchEnd(winSlot, mode === '2v2' ? (teamA >= teamB ? 'A' : 'B') : null, scores);
  };

  const doJump = (h: Hopper) => {
    if (h.coyote > 0 && h.stunTimer <= 0) {
      h.vy = 11.4;
      h.grounded = false;
      h.coyote = 0;
      h.ducking = false;
      audio.onJump?.();
    }
  };

  const stepPhysics = (dt: number) => {
    elapsed += dt;
    if (activeEvent) {
      activeEvent.ttl -= dt;
      if (activeEvent.ttl <= 0) activeEvent = null;
    }

    const trainSpeed = brakeActiveTimer > 0 ? 7.5 : 17.5;
    for (const w of world.wheels) w.rotation.z -= dt * (trainSpeed * 0.48);
    world.railTies.position.x -= dt * trainSpeed;
    if (world.railTies.position.x < -5.6) world.railTies.position.x += 5.6;
    for (const m of world.mesas) {
      m.position.x -= dt * (trainSpeed * 0.25);
      if (m.position.x < -46) m.position.x = 46;
    }
    // Slight realistic railcar bounce
    for (let i = 0; i < world.carGroups.length; i++) {
      world.carGroups[i].position.y = Math.sin(elapsed * 18 + i * 1.4) * 0.035;
    }

    // Locomotive steam chug
    steamTimer -= dt;
    if (steamTimer <= 0) {
      steamTimer = 0.14;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures.steam, transparent: true, opacity: 0.72, depthWrite: false }));
      sp.position.copy(world.smokestackPos);
      sp.scale.setScalar(1.2);
      scene.add(sp);
      steamPuffs.push({ m: sp, vx: -11.5 - Math.random() * 2, vy: 2.2 + Math.random() * 1.2, life: 1.5 });
    }
    for (let i = steamPuffs.length - 1; i >= 0; i--) {
      const p = steamPuffs[i];
      p.life -= dt;
      if (p.life <= 0) {
        scene.remove(p.m);
        p.m.material.dispose();
        steamPuffs.splice(i, 1);
      } else {
        p.m.position.x += p.vx * dt;
        p.m.position.y += p.vy * dt;
        p.m.scale.addScalar(dt * 1.8);
        p.m.material.opacity = (p.life / 1.5) * 0.65;
      }
    }

    if (phase === 'countdown') {
      countdownTimer -= dt;
      const ci = Math.ceil(countdownTimer);
      if (ci < lastCountInt && ci >= 0) {
        lastCountInt = ci;
        audio.onCountdown?.(ci === 0);
      }
      if (countdownTimer <= 0) {
        phase = 'playing';
        postEvent('ALL ABOARD! GRAB LOOT!', '#fde047');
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

    // Spawn crates
    crateTimer -= dt;
    if (crateTimer <= 0) {
      crateTimer = 2.0;
      spawnCrate();
    }

    // Spawn overhead signal gantries
    gantryTimer -= dt;
    if (gantryTimer <= 0) {
      gantryTimer = 4.6 + Math.random() * 2.2;
      const mesh = createGantryHazard(textures);
      mesh.position.set(22, 0, 0);
      scene.add(mesh);
      gantries.push({ x: 22, mesh, hitIds: new Set() });
      audio.onHazard?.();
      postEvent('LOW BRIDGE — DUCK!', '#fb923c');
    }

    // Brake jolt events
    if (brakeActiveTimer > 0) {
      brakeActiveTimer -= dt;
    } else {
      brakeTimer -= dt;
      if (brakeTimer <= 0) {
        brakeTimer = 9.5 + Math.random() * 3.5;
        brakeActiveTimer = 1.4;
        brakeDir = Math.random() < 0.5 ? 1 : -1;
        audio.onHazard?.();
        postEvent('BRAKE JOLT! BRACE!', '#f43f5e');
      }
    }

    // Move gantries right-to-left
    for (let i = gantries.length - 1; i >= 0; i--) {
      const g = gantries[i];
      g.x -= trainSpeed * 0.85 * dt;
      g.mesh.position.x = g.x;
      if (g.x < -22) {
        scene.remove(g.mesh);
        gantries.splice(i, 1);
      }
    }

    // Animate crates
    for (const c of crates) {
      c.mesh.rotation.y += dt * 2.4;
      c.mesh.position.y = 1.55 + (c.ruby ? 0.85 : 0.45) + Math.sin(elapsed * 4 + c.x) * 0.12;
    }

    // Step hoppers
    for (const h of hoppers) {
      if (h.stunTimer > 0) h.stunTimer -= dt;
      if (h.shieldTimer > 0) h.shieldTimer -= dt;
      if (h.grounded) h.coyote = 0.14;
      else if (h.coyote > 0) h.coyote -= dt;

      let moveX = 0;
      let duck = false;
      let jumpPressed = false;

      if (h.isAi) {
        h.aiThink -= dt;
        const imminentGantry = gantries.find((g) => g.x - h.x > -0.8 && g.x - h.x < 4.2);
        if (h.aiThink <= 0) {
          h.aiThink = 0.12;
          h.aiDuck = Boolean(imminentGantry);
          // Target nearest loot crate
          let bestCrate: LootCrate | null = null;
          let bestD = Infinity;
          for (const c of crates) {
            const d = Math.abs(c.x - h.x) * (c.ruby ? 0.65 : 1);
            if (d < bestD) {
              bestD = d;
              bestCrate = c;
            }
          }
          if (bestCrate && !h.aiDuck) {
            h.aiDx = Math.abs(bestCrate.x - h.x) < 0.4 ? 0 : Math.sign(bestCrate.x - h.x);
          } else {
            h.aiDx = 0;
          }
          // Jump across gaps!
          if (h.grounded && h.aiDx !== 0) {
            const onCar = TRAIN_CARS.find((c) => Math.abs(h.x - c.x) <= c.halfW + 0.1);
            if (onCar && ((h.aiDx > 0 && h.x > onCar.x + onCar.halfW - 0.5) || (h.aiDx < 0 && h.x < onCar.x - onCar.halfW + 0.5))) {
              jumpPressed = true;
            }
          }
        }
        moveX = h.aiDx;
        duck = h.aiDuck;
      } else {
        moveX = (h.keyRight ? 1 : 0) - (h.keyLeft ? 1 : 0);
        duck = h.keyDown || (h.padActive && h.padDy > 0.42);
        if (h.padActive && Math.abs(h.padDx) > 0.16) moveX = h.padDx;
        const jNow = h.keyJump || h.keyUp;
        jumpPressed = jNow && !h.wasJump;
        h.wasJump = jNow;
      }

      h.ducking = duck && h.grounded;
      if (jumpPressed) doJump(h);
      if (Math.abs(moveX) > 0.1) h.facing = moveX > 0 ? 1 : -1;

      const accel = h.ducking ? 12 : h.grounded ? 38 : 22;
      h.vx += moveX * accel * dt;
      if (brakeActiveTimer > 0) {
        h.vx += brakeDir * (h.ducking ? 3.5 : 13.5) * dt;
      }
      h.vx *= h.grounded ? Math.pow(0.015, dt) : Math.pow(0.55, dt);
      h.vx = Math.max(-10.5, Math.min(10.5, h.vx));

      const prevY = h.y;
      h.vy -= 27.5 * dt;
      h.x += h.vx * dt;
      h.y += h.vy * dt;

      const car = h.vy <= 0 ? getCarUnder(h.x, h.y, prevY) : null;
      if (car) {
        h.y = car.deckY;
        h.vy = 0;
        h.grounded = true;
      } else {
        h.grounded = false;
      }

      h.x = Math.max(-15.0, Math.min(12.2, h.x));

      // Fell between cargo cars!
      if (h.y < -4.0) {
        audio.onFall?.();
        h.score = Math.max(0, h.score - 10);
        resetHopper(h, true);
      }

      // Check overhead gantry collision
      const playerHeadY = h.y + (h.ducking ? 1.15 : 2.15);
      for (const g of gantries) {
        if (g.hitIds.has(h.slot.id) || h.shieldTimer > 0) continue;
        if (Math.abs(g.x - h.x) < 0.72 && playerHeadY > 2.48) {
          g.hitIds.add(h.slot.id);
          h.stunTimer = 0.55;
          h.vx = -6.5;
          h.vy = 4.2;
          h.score = Math.max(0, h.score - 15);
          audio.onHit?.();
          spawnBurst(h.x, h.y + 1.8, h.z, '#fb923c', 10);
          postEvent(`${h.slot.label} BONKED! -15`, '#f87171');
        }
      }

      // Collect loot crates
      for (let i = crates.length - 1; i >= 0; i--) {
        const c = crates[i];
        if (Math.abs(h.x - c.x) < 1.15 && Math.abs(h.y - 1.55) < 1.35) {
          const pts = c.ruby ? 75 : 40;
          h.score += pts;
          h.crates += 1;
          audio.onLoot?.(c.ruby);
          spawnBurst(c.x, 2.2, c.z, c.ruby ? '#f43f5e' : '#fde047', 12);
          if (c.ruby) postEvent(`${h.slot.label} RUBY +75!`, '#fb7185');
          scene.remove(c.mesh);
          c.mesh.geometry.dispose();
          (c.mesh.material as THREE.Material).dispose();
          crates.splice(i, 1);
        }
      }

      // Update rig pose
      h.rig.group.position.set(h.x, h.y, h.z);
      h.rig.body.rotation.y = h.facing > 0 ? Math.PI / 2 : -Math.PI / 2;
      h.rig.body.scale.y = h.ducking ? 0.58 : 1;
      h.rig.body.rotation.z = h.stunTimer > 0 ? Math.sin(elapsed * 30) * 0.3 : 0;
      h.rig.shield.visible = h.shieldTimer > 0;
      const runCycle = h.grounded && Math.abs(h.vx) > 0.7 ? Math.sin(elapsed * 18 + h.slot.id) * 0.75 : 0.12;
      h.rig.leftLeg.rotation.x = runCycle;
      h.rig.rightLeg.rotation.x = -runCycle;
      h.rig.leftArm.rotation.x = -runCycle;
      h.rig.rightArm.rotation.x = runCycle;

      // Ground contact shadow on cargo deck
      const onDeck = TRAIN_CARS.some((c) => Math.abs(h.x - c.x) <= c.halfW + 0.15);
      h.rig.shadow.visible = onDeck && h.y >= 1.4;
      if (h.rig.shadow.visible) {
        h.rig.shadow.position.set(h.x, 1.59, h.z);
        const s = Math.max(0.4, 1 - Math.max(0, h.y - 1.55) * 0.12);
        h.rig.shadow.scale.setScalar(s);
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
        s.vy -= 12 * dt;
        s.m.material.opacity = s.life / 0.42;
      }
    }

    // Subtle brake shake on camera
    const shake = brakeActiveTimer > 0 ? (Math.random() - 0.5) * 0.22 : 0;
    camera.position.x = 1.2 + shake;
    camera.position.y = 7.6 + shake * 0.6;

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
    camera.position.z = nw / nh < 1.1 ? 31 : nw / nh < 1.4 ? 26 : 23.5;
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
      const h = hoppers.find((x) => x.slot.id === slotId);
      if (!h) return;
      h.padActive = active;
      h.padDx = dx;
      h.padDy = dy;
    },
    triggerJump: (slotId) => {
      const h = hoppers.find((x) => x.slot.id === slotId);
      if (h) doJump(h);
    },
    setKeyInput: (slotId, left, right, up, down, jump) => {
      const h = hoppers.find((x) => x.slot.id === slotId);
      if (!h) return;
      h.keyLeft = left;
      h.keyRight = right;
      h.keyUp = up;
      h.keyDown = down;
      h.keyJump = jump;
    },
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      window.removeEventListener('resize', onResize);
      clearDynamic();
      for (const s of steamPuffs) {
        scene.remove(s.m);
        s.m.material.dispose();
      }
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
