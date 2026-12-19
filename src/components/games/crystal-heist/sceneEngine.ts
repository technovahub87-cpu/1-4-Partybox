import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GameModeId, PLAYER_SLOTS, PlayerSlot } from '../../../data/games';
import { createCrystalHeistTextures } from './textures';
import { createThiefRig, createVaultArena, ThiefRig, VAULT_PILLARS } from './models';

export interface HeistPlayerHud {
  slotId: 1 | 2 | 3 | 4;
  label: string;
  color: string;
  score: number;
  banked: number;
  carrying: boolean;
  isAi: boolean;
  dashCooldown: number;
  team: 'A' | 'B';
}

export interface CrystalHeistHudSnapshot {
  phase: 'countdown' | 'playing' | 'ended';
  countdownValue: number;
  timeRemaining: number;
  players: HeistPlayerHud[];
  event: { id: number; text: string; color: string } | null;
}

export interface CrystalHeistController {
  setPaused: (paused: boolean) => void;
  restart: () => void;
  setPadInput: (slotId: number, active: boolean, dx: number, dy: number) => void;
  triggerDash: (slotId: number) => void;
  setKeyInput: (slotId: number, left: boolean, right: boolean, up: boolean, down: boolean, dash: boolean) => void;
  dispose: () => void;
}

interface LootNode {
  x: number;
  z: number;
  gold: boolean;
  mesh: THREE.Mesh;
}

interface Thief {
  slot: PlayerSlot;
  team: 'A' | 'B';
  isAi: boolean;
  rig: ThiefRig;
  baseX: number;
  baseZ: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  score: number;
  banked: number;
  carryingGold: boolean;
  carrying: boolean;
  dashTimer: number;
  dashCooldown: number;
  stunTimer: number;
  padActive: boolean;
  padDx: number;
  padDy: number;
  keyLeft: boolean;
  keyRight: boolean;
  keyUp: boolean;
  keyDown: boolean;
  keyDash: boolean;
  wasDash: boolean;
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
  } catch { return false; }
}

function getSlots(mode: GameModeId) {
  const byId = (id: number) => PLAYER_SLOTS.find((s) => s.id === id)!;
  switch (mode) {
    case '1p': return [{ slot: byId(1), team: 'A' as const, isAi: false }, { slot: byId(2), team: 'B' as const, isAi: true }, { slot: byId(3), team: 'A' as const, isAi: true }, { slot: byId(4), team: 'B' as const, isAi: true }];
    case '2p': return [{ slot: byId(1), team: 'A' as const, isAi: false }, { slot: byId(2), team: 'B' as const, isAi: false }];
    case '3p': return [{ slot: byId(1), team: 'A' as const, isAi: false }, { slot: byId(2), team: 'B' as const, isAi: false }, { slot: byId(3), team: 'A' as const, isAi: false }];
    case '2v2': return [{ slot: byId(1), team: 'A' as const, isAi: false }, { slot: byId(3), team: 'A' as const, isAi: false }, { slot: byId(2), team: 'B' as const, isAi: false }, { slot: byId(4), team: 'B' as const, isAi: false }];
    default: return [{ slot: byId(1), team: 'A' as const, isAi: false }, { slot: byId(2), team: 'B' as const, isAi: false }, { slot: byId(3), team: 'A' as const, isAi: false }, { slot: byId(4), team: 'B' as const, isAi: false }];
  }
}

function getBase(id: number): [number, number] {
  return id === 1 ? [-8.8, 6.8] : id === 2 ? [8.8, 6.8] : id === 3 ? [-8.8, -6.8] : [8.8, -6.8];
}

export function createCrystalHeistEngine(options: {
  container: HTMLElement;
  mode: GameModeId;
  onHudUpdate: (snap: CrystalHeistHudSnapshot) => void;
  onMatchEnd: (winnerSlotId: 1 | 2 | 3 | 4, winnerTeam: 'A' | 'B' | null, scores: Record<number, number>) => void;
  audio: { onPickup?: (gold: boolean) => void; onBank?: () => void; onSteal?: () => void; onDash?: () => void; onAlarm?: () => void; onCountdown?: (go: boolean) => void; onVictory?: () => void; };
}): CrystalHeistController {
  const { container, mode, onHudUpdate, onMatchEnd, audio } = options;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  const isSoftwareGl = detectSoftwareWebGL(renderer);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  if (!isSoftwareGl) renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const w = Math.max(1, container.clientWidth || window.innerWidth);
  const h = Math.max(1, container.clientHeight || window.innerHeight);
  renderer.setSize(w, h, false);
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#09181b');
  scene.fog = new THREE.FogExp2('#102c30', 0.015);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = new RoomEnvironment();
  const envT = pmrem.fromScene(env, 0.04);
  scene.environment = envT.texture;
  env.dispose();

  const camera = new THREE.PerspectiveCamera(44, w / h, 0.5, 180);
  const camPos = new THREE.Vector3(0, 23.5, 24.5);
  const updCam = (cw: number, ch: number) => {
    camera.aspect = cw / Math.max(1, ch);
    camera.fov = camera.aspect < 0.85 ? 54 : camera.aspect < 1.2 ? 48 : 44;
    camPos.set(0, camera.aspect < 0.85 ? 32 : 23.5, camera.aspect < 0.85 ? 29 : 24.5);
    camera.updateProjectionMatrix();
  };
  updCam(w, h);

  scene.add(new THREE.HemisphereLight('#99f6e4', '#0d2624', 1.1));
  const key = new THREE.DirectionalLight('#fef3c7', 2.35);
  key.position.set(14, 26, 16);
  if (!isSoftwareGl) { key.castShadow = true; key.shadow.mapSize.set(1024, 1024); }
  scene.add(key);
  const rim = new THREE.DirectionalLight('#2dd4bf', 1.25);
  rim.position.set(-16, 12, -16);
  scene.add(rim);

  const textures = createCrystalHeistTextures(renderer.capabilities.getMaxAnisotropy());
  const slotConfigs = getSlots(mode);
  const arena = createVaultArena(textures, slotConfigs.map((c) => { const [x, z] = getBase(c.slot.id); return { slotId: c.slot.id, x, z, color: c.slot.hex }; }));
  scene.add(arena.root);

  const lootGeo = new THREE.OctahedronGeometry(0.55, 0);
  const emMat = new THREE.MeshStandardMaterial({ color: 0x34d399, emissive: 0x10b981, emissiveIntensity: 0.9, roughness: 0.12 });
  const gdMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 1.0, roughness: 0.12 });
  const loot: LootNode[] = [];

  const spawnLoot = (x?: number, z?: number, gold?: boolean) => {
    if (loot.length >= 5) return;
    const lx = x ?? (Math.random() - 0.5) * 8.5;
    const lz = z ?? (Math.random() - 0.5) * 6.5;
    const isG = gold ?? Math.random() > 0.65;
    const mesh = new THREE.Mesh(lootGeo, isG ? gdMat : emMat);
    mesh.position.set(lx, 1.0, lz);
    scene.add(mesh);
    loot.push({ x: lx, z: lz, gold: isG, mesh });
  };

  const thieves: Thief[] = slotConfigs.map((cfg) => {
    const [bx, bz] = getBase(cfg.slot.id);
    const rig = createThiefRig(cfg.slot.hex, textures);
    rig.root.position.set(bx, 0, bz);
    scene.add(rig.root);
    return {
      slot: cfg.slot, team: cfg.team, isAi: cfg.isAi, rig, baseX: bx, baseZ: bz, x: bx, z: bz, vx: 0, vz: 0, facing: 0,
      score: 0, banked: 0, carrying: false, carryingGold: false, dashTimer: 0, dashCooldown: 0, stunTimer: 0,
      padActive: false, padDx: 0, padDy: 0, keyLeft: false, keyRight: false, keyUp: false, keyDown: false, keyDash: false, wasDash: false,
      aiThink: 0.2, aiDx: 0, aiDz: 0,
    };
  });

  let phase: 'countdown' | 'playing' | 'ended' = 'countdown';
  let paused = false;
  let disposed = false;
  let countdown = 2.6;
  let lastC = 4;
  let timeRemaining = 60;
  let elapsed = 0;
  let hudTimer = 0;
  let evSeq = 1;
  let ev: { id: number; text: string; color: string } | null = null;
  let evTimer = 0;
  const push = (text: string, color: string) => { evSeq += 1; ev = { id: evSeq, text, color }; evTimer = 1.5; };

  const dropLootFrom = (t: Thief) => {
    if (!t.carrying) return;
    spawnLoot(t.x, t.z, t.carryingGold);
    t.carrying = false;
    t.carryingGold = false;
    t.rig.lootCrystal.visible = false;
  };

  const dash = (t: Thief) => {
    if (phase !== 'playing' || t.dashCooldown > 0 || t.stunTimer > 0) return;
    t.dashTimer = 0.22;
    t.dashCooldown = 1.9;
    audio.onDash?.();
  };

  for (let i = 0; i < 4; i++) spawnLoot();

  const emitHud = (force = false) => {
    if (!force && hudTimer > 0) return;
    hudTimer = 0.08;
    onHudUpdate({
      phase, countdownValue: Math.max(0, Math.ceil(countdown)), timeRemaining: Math.max(0, timeRemaining),
      players: thieves.map((t) => ({ slotId: t.slot.id, label: t.slot.label, color: t.slot.hex, score: t.score, banked: t.banked, carrying: t.carrying, isAi: t.isAi, dashCooldown: Math.max(0, t.dashCooldown), team: t.team })),
      event: evTimer > 0 ? ev : null,
    });
  };

  const finish = () => {
    if (phase === 'ended') return;
    phase = 'ended';
    audio.onVictory?.();
    const scores: Record<number, number> = {};
    let best = thieves[0];
    let tA = 0; let tB = 0;
    for (const t of thieves) { scores[t.slot.id] = t.score; if (t.team === 'A') tA += t.score; else tB += t.score; if (t.score > best.score) best = t; }
    const wt = mode === '2v2' ? (tA >= tB ? 'A' : 'B') : null;
    const wid = mode === '2v2' ? (thieves.find((x) => x.team === wt)?.slot.id ?? best.slot.id) : best.slot.id;
    emitHud(true);
    onMatchEnd(wid, wt, scores);
  };

  const reset = () => {
    for (const l of loot) scene.remove(l.mesh);
    loot.length = 0;
    for (let i = 0; i < 4; i++) spawnLoot();
    for (const t of thieves) {
      t.x = t.baseX; t.z = t.baseZ; t.vx = 0; t.vz = 0; t.score = 0; t.banked = 0;
      t.carrying = false; t.carryingGold = false; t.dashTimer = 0; t.dashCooldown = 0; t.stunTimer = 0;
      t.rig.lootCrystal.visible = false; t.rig.root.position.set(t.x, 0, t.z);
    }
    phase = 'countdown'; countdown = 2.6; lastC = 4; timeRemaining = 60; ev = null; evTimer = 0;
    emitHud(true);
  };

  const step = (rawDt: number) => {
    const dt = Math.min(rawDt, 0.05);
    elapsed += dt; hudTimer -= dt; if (evTimer > 0) evTimer -= dt;
    for (const l of loot) { l.mesh.rotation.y += dt * 2.4; l.mesh.position.y = 1.0 + Math.sin(elapsed * 4 + l.x) * 0.16; }
    for (const d of arena.drones) { d.angle += d.speed * dt; d.x = Math.cos(d.angle) * d.orbitR; d.z = Math.sin(d.angle) * (d.orbitR * 0.72); d.group.position.set(d.x, 0, d.z); }
    if (paused) return;
    if (phase === 'countdown') {
      countdown -= dt;
      const cn = Math.ceil(countdown);
      if (cn !== lastC && cn > 0) { lastC = cn; audio.onCountdown?.(false); }
      if (countdown <= 0) { phase = 'playing'; audio.onCountdown?.(true); push('RAID THE VAULT!', '#34d399'); }
      emitHud();
    } else if (phase === 'playing') {
      timeRemaining -= dt;
      if (timeRemaining <= 0) finish();
      if (loot.length < 3) spawnLoot();

      for (const t of thieves) {
        if (t.dashCooldown > 0) t.dashCooldown -= dt;
        if (t.stunTimer > 0) { t.stunTimer -= dt; continue; }
        let ix = 0; let iz = 0;
        if (t.isAi) {
          t.aiThink -= dt;
          if (t.aiThink <= 0) {
            t.aiThink = 0.25;
            if (t.carrying) {
              const l = Math.max(0.01, Math.hypot(t.baseX - t.x, t.baseZ - t.z));
              t.aiDx = (t.baseX - t.x) / l; t.aiDz = (t.baseZ - t.z) / l;
            } else if (loot.length > 0) {
              const g = loot.reduce((a, b) => Math.hypot(a.x - t.x, a.z - t.z) < Math.hypot(b.x - t.x, b.z - t.z) ? a : b);
              const l = Math.max(0.01, Math.hypot(g.x - t.x, g.z - t.z));
              t.aiDx = (g.x - t.x) / l; t.aiDz = (g.z - t.z) / l;
            }
          }
          ix = t.aiDx; iz = t.aiDz;
        } else {
          if (t.keyLeft) ix -= 1; if (t.keyRight) ix += 1; if (t.keyUp) iz -= 1; if (t.keyDown) iz += 1;
          if (t.padActive) { ix += t.padDx; iz += t.padDy; }
          if (t.keyDash && !t.wasDash) dash(t);
          t.wasDash = t.keyDash;
        }
        const m = Math.hypot(ix, iz); if (m > 1) { ix /= m; iz /= m; }
        const spd = t.dashTimer > 0 ? 15.5 : t.carrying ? 7.6 : 8.6;
        if (t.dashTimer > 0) t.dashTimer -= dt;
        t.vx = THREE.MathUtils.lerp(t.vx, ix * spd, dt * 11);
        t.vz = THREE.MathUtils.lerp(t.vz, iz * spd, dt * 11);
        t.x = Math.max(-11.4, Math.min(11.4, t.x + t.vx * dt));
        t.z = Math.max(-9.4, Math.min(9.4, t.z + t.vz * dt));
        for (const p of VAULT_PILLARS) {
          const dx = t.x - p.x;
          const dz = t.z - p.z;
          const dist = Math.hypot(dx, dz);
          const minD = p.r + 0.65;
          if (dist < minD) {
            const nx = dx / (dist || 0.01);
            const nz = dz / (dist || 0.01);
            t.x = p.x + nx * minD;
            t.z = p.z + nz * minD;
          }
        }
        if (Math.hypot(t.vx, t.vz) > 0.35) t.facing = Math.atan2(t.vx, t.vz);

        if (!t.carrying) {
          for (let i = loot.length - 1; i >= 0; i--) {
            if (Math.hypot(t.x - loot[i].x, t.z - loot[i].z) < 1.35) {
              t.carrying = true; t.carryingGold = loot[i].gold; t.score += 10;
              t.rig.lootCrystal.visible = true;
              (t.rig.lootCrystal.material as THREE.MeshStandardMaterial).color.setHex(loot[i].gold ? 0xfacc15 : 0x34d399);
              (t.rig.lootCrystal.material as THREE.MeshStandardMaterial).emissive.setHex(loot[i].gold ? 0xf59e0b : 0x10b981);
              scene.remove(loot[i].mesh); loot.splice(i, 1);
              audio.onPickup?.(t.carryingGold); break;
            }
          }
        } else if (Math.hypot(t.x - t.baseX, t.z - t.baseZ) < 2.1) {
          const pts = t.carryingGold ? 125 : 75;
          t.score += pts; t.banked += 1; t.carrying = false; t.carryingGold = false; t.rig.lootCrystal.visible = false;
          push(`${t.slot.label} BANKED +${pts}!`, t.slot.hex); audio.onBank?.();
        }

        for (const d of arena.drones) {
          if (Math.hypot(t.x - d.x, t.z - d.z) < 1.75 && t.dashTimer <= 0) {
            t.stunTimer = 0.85; dropLootFrom(t); audio.onAlarm?.(); break;
          }
        }
        t.rig.root.position.set(t.x, 0, t.z); t.rig.body.rotation.y = t.facing; t.rig.lootCrystal.rotation.y += dt * 3;
      }

      // Drop-on-hit loot steals
      for (let i = 0; i < thieves.length; i++) {
        for (let j = i + 1; j < thieves.length; j++) {
          const a = thieves[i]; const b = thieves[j];
          if (mode === '2v2' && a.team === b.team) continue;
          if (Math.hypot(a.x - b.x, a.z - b.z) < 1.4) {
            if (a.dashTimer > 0 && b.carrying) { dropLootFrom(b); b.stunTimer = 0.65; a.score += 25; push(`${a.slot.label} STEAL!`, a.slot.hex); audio.onSteal?.(); }
            else if (b.dashTimer > 0 && a.carrying) { dropLootFrom(a); a.stunTimer = 0.65; b.score += 25; push(`${b.slot.label} STEAL!`, b.slot.hex); audio.onSteal?.(); }
          }
        }
      }
      emitHud();
    }
    camera.position.copy(camPos); camera.lookAt(0, 0.4, 0);
  };

  let raf = 0; let tid = 0; let last = performance.now();
  const loop = (ts: number) => {
    if (disposed) return;
    step((ts - last) / 1000); last = ts; renderer.render(scene, camera);
    if (isSoftwareGl) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (f) gl.deleteSync(f); }
      tid = window.setTimeout(() => { raf = requestAnimationFrame(loop); }, 80);
    } else raf = requestAnimationFrame(loop);
  };
  const onR = () => { if (disposed) return; const nw = Math.max(1, container.clientWidth || window.innerWidth); const nh = Math.max(1, container.clientHeight || window.innerHeight); updCam(nw, nh); renderer.setSize(nw, nh, false); };
  window.addEventListener('resize', onR); emitHud(true); raf = requestAnimationFrame(loop);

  return {
    setPaused: (v) => { paused = v; if (!paused) last = performance.now(); },
    restart: () => { paused = false; reset(); },
    setPadInput: (id, a, dx, dy) => { const t = thieves.find((x) => x.slot.id === id); if (t && !t.isAi) { t.padActive = a; t.padDx = dx; t.padDy = dy; } },
    triggerDash: (id) => { const t = thieves.find((x) => x.slot.id === id); if (t && !t.isAi) dash(t); },
    setKeyInput: (id, l, r, u, d, ds) => { const t = thieves.find((x) => x.slot.id === id); if (t && !t.isAi) { t.keyLeft = l; t.keyRight = r; t.keyUp = u; t.keyDown = d; t.keyDash = ds; } },
    dispose: () => {
      disposed = true; window.removeEventListener('resize', onR); cancelAnimationFrame(raf); clearTimeout(tid);
      for (const l of loot) scene.remove(l.mesh); lootGeo.dispose(); emMat.dispose(); gdMat.dispose();
      for (const t of thieves) t.rig.dispose(); arena.dispose(); textures.dispose(); envT.dispose(); pmrem.dispose(); renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    },
  };
}
