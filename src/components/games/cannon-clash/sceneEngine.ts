import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GameModeId, PLAYER_SLOTS, PlayerSlot } from '../../../data/games';
import { createCannonTextures, CannonTextureSet } from './textures';
import {
  CannonRig,
  createCannonRig,
  createFortressBastion,
  createIslandArena,
  createSharedMaterials,
  createSupplyCrate,
  FortressBastion,
  IslandArena,
  POWERUP_META,
  PowerUpKind,
  SharedCannonMaterials,
  SupplyCrateActor,
} from './models';

export interface HudPlayerSnapshot {
  slotId: number;
  name: string;
  color: string;
  score: number;
  hp: number;
  maxHp: number;
  kos: number;
  streak: number;
  respawnTimer: number;
  isAi: boolean;
  team: 'A' | 'B';
  charge: number;
  powerUp: PowerUpKind | null;
  powerUpTimer: number;
}

export interface CannonHudEvent {
  id: number;
  text: string;
  color: string;
  slotId?: number;
}

export interface CannonHudSnapshot {
  phase: 'countdown' | 'playing' | 'ended';
  countdownValue: number;
  timeRemaining: number;
  overdrive: boolean;
  players: HudPlayerSnapshot[];
  teamAScore: number;
  teamBScore: number;
  event: CannonHudEvent | null;
}

export interface CannonAudioCallbacks {
  onFire?: (isMega: boolean) => void;
  onHit?: (isDirect: boolean, isKo: boolean) => void;
  onSplash?: () => void;
  onPowerUp?: () => void;
  onBastionBreak?: () => void;
  onCountdown?: (go: boolean) => void;
  onOverdrive?: () => void;
  onVictory?: () => void;
}

export interface CannonEngineOptions {
  container: HTMLElement;
  mode: GameModeId;
  onHudUpdate: (snapshot: CannonHudSnapshot) => void;
  onMatchEnd: (winnerSlotId: 1 | 2 | 3 | 4, winnerTeam: 'A' | 'B' | null, scores: Record<number, number>) => void;
  audio: CannonAudioCallbacks;
}

export interface CannonClashController {
  setPaused: (paused: boolean) => void;
  restart: () => void;
  setPadInput: (slotId: number, active: boolean, deltaX: number, deltaY: number) => void;
  setKeyInput: (slotId: number, left: boolean, right: boolean, up: boolean, down: boolean, fire: boolean) => void;
  dispose: () => void;
}

const MATCH_DURATION = 65;
const OVERDRIVE_TIME = 12;
const GRAVITY = 22;
const BASE_SHOT_SPEED_MIN = 11.5;
const BASE_SHOT_SPEED_MAX = 25.5;
const BASE_PITCH = 0.54; // ~31 deg default ballistic lob
const ARENA_RADIUS = 13.0;
const CANNON_HIT_RADIUS = 1.68;

interface PlayerState {
  slot: PlayerSlot;
  team: 'A' | 'B';
  isAi: boolean;
  rig: CannonRig;
  position: THREE.Vector3;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  score: number;
  kos: number;
  streak: number;
  reloadTimer: number;
  respawnTimer: number;
  shieldTimer: number;
  recoil: number;
  charging: boolean;
  charge: number;
  chargeDir: number;
  chargeHeldTime: number;
  powerUp: PowerUpKind | null;
  powerUpTimer: number;
  // Inputs
  padActive: boolean;
  padDeltaX: number;
  padDeltaY: number;
  keyLeft: boolean;
  keyRight: boolean;
  keyUp: boolean;
  keyDown: boolean;
  keyFire: boolean;
  wasFireDown: boolean;
  // AI state
  aiThinkTimer: number;
  aiTargetYaw: number;
  aiTargetPower: number;
  aiCooldown: number;
  aiShouldFire: boolean;
  // Aim arc visual
  arcBeads: THREE.Mesh[];
  landingRing: THREE.Mesh;
  arcMat: THREE.MeshBasicMaterial;
}

interface Projectile {
  mesh: THREE.Mesh;
  trailSprite: THREE.Sprite;
  ownerSlot: number;
  ownerTeam: 'A' | 'B';
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  damage: number;
  isMega: boolean;
  age: number;
}

interface Particle {
  mesh: THREE.Mesh | THREE.Sprite;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravityScale: number;
  growRate: number;
  isSprite: boolean;
}

function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const name = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(name);
    }
    const fallback = String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(fallback);
  } catch {
    return false;
  }
}

function getActiveSlots(mode: GameModeId): Array<{ slot: PlayerSlot; team: 'A' | 'B'; isAi: boolean }> {
  const byId = (id: number) => PLAYER_SLOTS.find((s) => s.id === id)!;
  switch (mode) {
    case '1p':
      return [
        { slot: byId(1), team: 'A', isAi: false },
        { slot: byId(2), team: 'B', isAi: true },
        { slot: byId(3), team: 'A', isAi: true },
        { slot: byId(4), team: 'B', isAi: true },
      ];
    case '2p':
      return [
        { slot: byId(1), team: 'A', isAi: false },
        { slot: byId(2), team: 'B', isAi: false },
      ];
    case '3p':
      return [
        { slot: byId(1), team: 'A', isAi: false },
        { slot: byId(2), team: 'B', isAi: false },
        { slot: byId(3), team: 'A', isAi: false },
      ];
    case '2v2':
      return [
        { slot: byId(1), team: 'A', isAi: false },
        { slot: byId(3), team: 'A', isAi: false },
        { slot: byId(2), team: 'B', isAi: false },
        { slot: byId(4), team: 'B', isAi: false },
      ];
    case '4p':
    default:
      return [
        { slot: byId(1), team: 'A', isAi: false },
        { slot: byId(2), team: 'B', isAi: false },
        { slot: byId(3), team: 'A', isAi: false },
        { slot: byId(4), team: 'B', isAi: false },
      ];
  }
}

function getSlotSpawn(slotId: number, mode: GameModeId): THREE.Vector3 {
  if (mode === '2p') {
    return slotId === 1
      ? new THREE.Vector3(-8.8, 0, 5.2)
      : new THREE.Vector3(8.8, 0, -5.2);
  }
  switch (slotId) {
    case 1:
      return new THREE.Vector3(-8.4, 0, 7.6); // SW bottom-left
    case 2:
      return new THREE.Vector3(8.4, 0, 7.6); // SE bottom-right
    case 3:
      return new THREE.Vector3(-8.4, 0, -7.6); // NW top-left
    case 4:
    default:
      return new THREE.Vector3(8.4, 0, -7.6); // NE top-right
  }
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createCannonClashEngine(options: CannonEngineOptions): CannonClashController {
  const { container, mode, onHudUpdate, onMatchEnd, audio } = options;

  // Pre-allocated temp math objects (zero per-frame GC)
  const tmpVecA = new THREE.Vector3();
  const tmpVecB = new THREE.Vector3();
  const tmpVecC = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  // Renderer bootstrap with software WebGL safeguard
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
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
  renderer.toneMappingExposure = 1.08;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const width = Math.max(1, container.clientWidth || window.innerWidth);
  const height = Math.max(1, container.clientHeight || window.innerHeight);
  renderer.setSize(width, height, false);
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.display = 'block';
  container.appendChild(renderer.domElement);

  // Scene & sunlit coastal horizon sky atmosphere
  const scene = new THREE.Scene();
  const skyDay = new THREE.Color('#3b6aa0');
  const skyOverdrive = new THREE.Color('#4a192c');
  const fogDay = new THREE.Color('#d9a374');
  const fogOverdrive = new THREE.Color('#b8442a');
  scene.background = skyDay.clone();
  const fog = new THREE.FogExp2(fogDay.getHex(), 0.0085);
  scene.fog = fog;

  // Procedural coastal horizon gradient sky dome (bright, crisp backdrop during countdown & play)
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 16;
  skyCanvas.height = 256;
  const sCtx = skyCanvas.getContext('2d')!;
  const sGrad = sCtx.createLinearGradient(0, 0, 0, 256);
  sGrad.addColorStop(0.0, '#1e4273');
  sGrad.addColorStop(0.42, '#4780b8');
  sGrad.addColorStop(0.62, '#e6b17e');
  sGrad.addColorStop(0.74, '#f2c58a');
  sGrad.addColorStop(1.0, '#184b6b');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 16, 256);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyDomeGeo = new THREE.SphereGeometry(140, 24, 16);
  const skyDomeMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  scene.add(skyDome);

  // Environment IBL via RoomEnvironment (metallic iron & brass gleam crisply)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();

  // Camera framing elevated coastal siege arena
  const camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 220);
  const baseCamPos = new THREE.Vector3(0, 22.5, 25.5);
  const camTarget = new THREE.Vector3(0, 0.6, 0.8);
  camera.position.copy(baseCamPos);
  camera.lookAt(camTarget);

  const updateCameraFraming = (w: number, h: number) => {
    const aspect = w / Math.max(1, h);
    camera.aspect = aspect;
    // Pull back slightly on portrait phones so all 4 corners remain completely readable
    if (aspect < 0.85) {
      baseCamPos.set(0, 31.5, 31.5);
      camera.fov = 52;
    } else if (aspect < 1.2) {
      baseCamPos.set(0, 25.5, 27.5);
      camera.fov = 47;
    } else {
      baseCamPos.set(0, 22.0, 24.5);
      camera.fov = 43;
    }
    camera.updateProjectionMatrix();
  };
  updateCameraFraming(width, height);

  // 3-point sunlit coastal lighting rig
  const hemiLight = new THREE.HemisphereLight('#ffdcb8', '#254a66', 0.92);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#ffe4bd', 2.4);
  sunLight.position.set(18, 28, 16);
  if (!isSoftwareGl) {
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 6;
    sunLight.shadow.camera.far = 72;
    const d = 18.5;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
  }
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight('#6eb8ff', 0.95);
  rimLight.position.set(-20, 14, -18);
  scene.add(rimLight);

  // Distant sunset sun disc sitting above horizon
  const sunDiscMat = new THREE.MeshBasicMaterial({
    color: 0xffd28a,
    fog: false,
  });
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(9, 28), sunDiscMat);
  sunDisc.position.set(42, 18, -96);
  sunDisc.lookAt(0, 0, 0);
  scene.add(sunDisc);

  // Textures & shared PBR materials
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures: CannonTextureSet = createCannonTextures(maxAniso);
  const materials: SharedCannonMaterials = createSharedMaterials(textures, isSoftwareGl);

  // Coastal citadel island arena
  const arena: IslandArena = createIslandArena(materials, isSoftwareGl, textures.spark);
  scene.add(arena.root);

  // Destructible fortress cover bastions around the courtyard
  const bastions: FortressBastion[] = [];
  const bastionLayout = [
    { x: 0, z: 4.5, ry: 0 },
    { x: 0, z: -4.5, ry: 0 },
    { x: -4.7, z: 0, ry: Math.PI / 2 },
    { x: 4.7, z: 0, ry: Math.PI / 2 },
  ];
  for (const cfg of bastionLayout) {
    const b = createFortressBastion(materials, new THREE.Vector3(cfg.x, 0, cfg.z), cfg.ry, 2);
    scene.add(b.root);
    bastions.push(b);
  }

  // Players & cannons
  const activeConfigs = getActiveSlots(mode);
  const players: PlayerState[] = [];
  const sharedBeadGeo = new THREE.SphereGeometry(0.16, 8, 8);
  const sharedRingGeo = new THREE.RingGeometry(0.62, 0.92, 24).rotateX(-Math.PI / 2);

  for (const cfg of activeConfigs) {
    const spawn = getSlotSpawn(cfg.slot.id, mode);
    const rig = createCannonRig(cfg.slot.hex, materials);
    rig.root.position.copy(spawn);
    scene.add(rig.root);

    const initialYaw = Math.atan2(-spawn.x, -spawn.z);
    rig.turretGroup.rotation.y = initialYaw;
    rig.barrelPivot.rotation.x = -BASE_PITCH;

    const arcMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(cfg.slot.hex),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const arcBeads: THREE.Mesh[] = [];
    for (let i = 0; i < 12; i++) {
      const bead = new THREE.Mesh(sharedBeadGeo, arcMat);
      bead.visible = false;
      scene.add(bead);
      arcBeads.push(bead);
    }

    const landingRing = new THREE.Mesh(sharedRingGeo, arcMat);
    landingRing.position.y = 0.06;
    landingRing.visible = false;
    scene.add(landingRing);

    players.push({
      slot: cfg.slot,
      team: cfg.team,
      isAi: cfg.isAi,
      rig,
      position: spawn.clone(),
      yaw: initialYaw,
      pitch: BASE_PITCH,
      hp: 100,
      maxHp: 100,
      score: 0,
      kos: 0,
      streak: 0,
      reloadTimer: 0,
      respawnTimer: 0,
      shieldTimer: 0,
      recoil: 0,
      charging: false,
      charge: 0.56,
      chargeDir: 1,
      chargeHeldTime: 0,
      powerUp: null,
      powerUpTimer: 0,
      padActive: false,
      padDeltaX: 0,
      padDeltaY: 0,
      keyLeft: false,
      keyRight: false,
      keyUp: false,
      keyDown: false,
      keyFire: false,
      wasFireDown: false,
      aiThinkTimer: 0.3 + Math.random() * 0.4,
      aiTargetYaw: initialYaw,
      aiTargetPower: 0.65,
      aiCooldown: 0.8 + Math.random() * 0.8,
      aiShouldFire: false,
      arcBeads,
      landingRing,
      arcMat,
    });
  }

  // Reusable geometries for projectiles & particles
  const projGeo = new THREE.SphereGeometry(0.32, 12, 12);
  const megaProjGeo = new THREE.SphereGeometry(0.56, 14, 14);
  const debrisGeo = new THREE.DodecahedronGeometry(0.24, 0);
  const ironBallMat = new THREE.MeshStandardMaterial({
    color: 0x262a33,
    roughness: 0.25,
    metalness: 0.92,
  });
  const megaBallMat = new THREE.MeshStandardMaterial({
    color: 0x3b1810,
    emissive: 0xff5a1f,
    emissiveIntensity: 0.85,
    roughness: 0.3,
    metalness: 0.65,
  });
  const stoneDebrisMat = new THREE.MeshStandardMaterial({
    color: 0x8f8272,
    roughness: 0.92,
  });
  const sparkDebrisMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  const waterDropMat = new THREE.MeshBasicMaterial({ color: 0xb9ecff });

  const projectiles: Projectile[] = [];
  const particles: Particle[] = [];
  const crates: SupplyCrateActor[] = [];

  // Runtime state
  let phase: 'countdown' | 'playing' | 'ended' = 'countdown';
  let paused = false;
  let disposed = false;
  let countdownTimer = 2.8;
  let lastCountdownNum = 4;
  let timeRemaining = MATCH_DURATION;
  let overdrive = false;
  let crateSpawnTimer = 4.2;
  let elapsedTime = 0;
  let hudThrottleTimer = 0;
  let cameraShake = 0;
  let hitStopTimer = 0;
  let eventSeq = 1;
  let lastEvent: CannonHudEvent | null = null;
  let lastEventTimer = 0;

  const pushEvent = (text: string, color: string, slotId?: number) => {
    eventSeq += 1;
    lastEvent = { id: eventSeq, text, color, slotId };
    lastEventTimer = 1.6;
  };

  const spawnParticleBurst = (
    origin: THREE.Vector3,
    count: number,
    kind: 'explosion' | 'smoke' | 'stone' | 'splash' | 'muzzle'
  ) => {
    const cap = isSoftwareGl ? 65 : 140;
    if (particles.length > cap) return;

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd =
        kind === 'smoke'
          ? 0.8 + Math.random() * 1.8
          : kind === 'muzzle'
            ? 2.0 + Math.random() * 3.5
            : 2.5 + Math.random() * 6.5;

      if (kind === 'smoke' || kind === 'muzzle') {
        const sMat = new THREE.SpriteMaterial({
          map: kind === 'muzzle' ? textures.spark : textures.smoke,
          color: kind === 'muzzle' ? 0xffd175 : 0xe5dfd5,
          transparent: true,
          opacity: kind === 'muzzle' ? 0.92 : 0.7,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(sMat);
        sprite.position.copy(origin);
        const startSize = kind === 'muzzle' ? 1.0 + Math.random() * 0.7 : 0.85 + Math.random() * 0.55;
        sprite.scale.set(startSize, startSize, 1);
        scene.add(sprite);

        particles.push({
          mesh: sprite,
          vel: new THREE.Vector3(
            Math.cos(ang) * spd * 0.55,
            (kind === 'smoke' ? 2.4 : 0.8) + Math.random() * 1.8,
            Math.sin(ang) * spd * 0.55
          ),
          rotVel: new THREE.Vector3(0, 0, 0),
          life: kind === 'muzzle' ? 0.24 : 0.65 + Math.random() * 0.35,
          maxLife: kind === 'muzzle' ? 0.24 : 0.9,
          gravityScale: kind === 'smoke' ? -0.06 : 0,
          growRate: kind === 'smoke' ? 1.85 : 2.5,
          isSprite: true,
        });
      } else {
        const mat =
          kind === 'stone'
            ? stoneDebrisMat
            : kind === 'splash'
              ? waterDropMat
              : sparkDebrisMat;
        const mesh = new THREE.Mesh(debrisGeo, mat);
        mesh.position.copy(origin);
        const sc = kind === 'stone' ? 0.9 + Math.random() * 1.1 : 0.55 + Math.random() * 0.7;
        mesh.scale.setScalar(sc);
        scene.add(mesh);

        particles.push({
          mesh,
          vel: new THREE.Vector3(
            Math.cos(ang) * spd,
            (kind === 'splash' ? 4.8 : 3.5) + Math.random() * 5.2,
            Math.sin(ang) * spd
          ),
          rotVel: new THREE.Vector3(
            (Math.random() - 0.5) * 9,
            (Math.random() - 0.5) * 9,
            (Math.random() - 0.5) * 9
          ),
          life: 0.45 + Math.random() * 0.4,
          maxLife: 0.85,
          gravityScale: 0.95,
          growRate: -0.35,
          isSprite: false,
        });
      }
    }
  };

  const spawnCrate = () => {
    if (crates.length >= 2) return;
    const kinds: PowerUpKind[] = ['triple', 'giant', 'rapid', 'repair'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const candidateSpots = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-2.6, 0, 2.2),
      new THREE.Vector3(2.6, 0, -2.2),
      new THREE.Vector3(2.6, 0, 2.2),
      new THREE.Vector3(-2.6, 0, -2.2),
    ];
    let chosen = candidateSpots[0];
    for (let i = 0; i < candidateSpots.length; i++) {
      const idx = (Math.floor(Math.random() * candidateSpots.length) + i) % candidateSpots.length;
      const spot = candidateSpots[idx];
      const occupied = crates.some((c) => c.position.distanceTo(spot) < 2.2);
      if (!occupied) {
        chosen = spot;
        break;
      }
    }
    const crate = createSupplyCrate(kind, chosen, materials);
    scene.add(crate.root);
    crates.push(crate);
  };

  const fireProjectile = (p: PlayerState, yawOffset: number, speedMult: number, forceMega: boolean) => {
    const yaw = p.yaw + yawOffset;
    const pitch = p.pitch;
    const chargeVal = THREE.MathUtils.clamp(p.charge, 0.25, 1);
    const speed =
      (BASE_SHOT_SPEED_MIN + (BASE_SHOT_SPEED_MAX - BASE_SHOT_SPEED_MIN) * chargeVal) *
      speedMult;

    p.rig.muzzleTip.getWorldPosition(tmpVecA);
    // Offset slightly for triple spread
    if (yawOffset !== 0) {
      tmpVecA.x += Math.cos(yaw) * Math.sin(yawOffset) * 0.4;
      tmpVecA.z += -Math.sin(yaw) * Math.sin(yawOffset) * 0.4;
    }

    const vx = Math.sin(yaw) * Math.cos(pitch) * speed;
    const vy = Math.sin(pitch) * speed;
    const vz = Math.cos(yaw) * Math.cos(pitch) * speed;

    const isMega = forceMega || p.powerUp === 'giant';
    const mesh = new THREE.Mesh(isMega ? megaProjGeo : projGeo, isMega ? megaBallMat : ironBallMat);
    mesh.position.copy(tmpVecA);
    if (!isSoftwareGl) mesh.castShadow = true;
    scene.add(mesh);

    const trailMat = new THREE.SpriteMaterial({
      map: textures.spark,
      color: isMega ? 0xff7722 : new THREE.Color(p.slot.hex),
      transparent: true,
      opacity: isMega ? 0.92 : 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const trailSprite = new THREE.Sprite(trailMat);
    trailSprite.scale.setScalar(isMega ? 1.9 : 1.05);
    trailSprite.position.copy(tmpVecA);
    scene.add(trailSprite);

    const baseDmg = isMega ? 42 : yawOffset !== 0 || p.powerUp === 'triple' ? 19 : 28;
    const damage = overdrive ? Math.round(baseDmg * 1.45) : baseDmg;

    projectiles.push({
      mesh,
      trailSprite,
      ownerSlot: p.slot.id,
      ownerTeam: p.team,
      pos: tmpVecA.clone(),
      vel: new THREE.Vector3(vx, vy, vz),
      radius: isMega ? 0.6 : 0.36,
      damage,
      isMega,
      age: 0,
    });
  };

  const triggerFire = (p: PlayerState) => {
    if (p.respawnTimer > 0 || p.reloadTimer > 0) return;

    const isMega = p.powerUp === 'giant';
    if (p.powerUp === 'triple') {
      fireProjectile(p, -0.14, 0.98, false);
      fireProjectile(p, 0, 1.0, false);
      fireProjectile(p, 0.14, 0.98, false);
    } else {
      fireProjectile(p, 0, 1.0, isMega);
    }

    p.rig.muzzleTip.getWorldPosition(tmpVecA);
    spawnParticleBurst(tmpVecA, isMega ? 8 : 5, 'muzzle');
    spawnParticleBurst(tmpVecA, isMega ? 7 : 4, 'smoke');

    p.recoil = isMega ? 0.72 : 0.48;
    p.reloadTimer = p.powerUp === 'rapid' ? 0.38 : 0.78;
    cameraShake = Math.min(0.65, cameraShake + (isMega ? 0.24 : 0.1));
    audio.onFire?.(isMega);
  };

  const applyDamageToPlayer = (target: PlayerState, attacker: PlayerState | undefined, dmg: number) => {
    if (target.respawnTimer > 0 || target.shieldTimer > 0) return;
    target.hp = Math.max(0, target.hp - dmg);

    if (attacker && attacker.slot.id !== target.slot.id) {
      const hitPts = overdrive ? 55 : 35;
      attacker.score += hitPts;
    }

    if (target.hp <= 0) {
      target.respawnTimer = 2.6;
      target.streak = 0;
      target.powerUp = null;
      target.powerUpTimer = 0;
      target.rig.turretGroup.visible = false;
      target.rig.shieldDome.visible = false;

      tmpVecB.set(target.position.x, 1.1, target.position.z);
      spawnParticleBurst(tmpVecB, 14, 'explosion');
      spawnParticleBurst(tmpVecB, 9, 'smoke');
      spawnParticleBurst(tmpVecB, 8, 'stone');
      cameraShake = Math.min(0.95, cameraShake + 0.42);
      hitStopTimer = 0.05;

      if (attacker && attacker.slot.id !== target.slot.id) {
        attacker.kos += 1;
        attacker.streak += 1;
        const koPts = (overdrive ? 150 : 110) + (attacker.streak >= 2 ? 35 : 0);
        attacker.score += koPts;
        pushEvent(
          attacker.streak >= 2
            ? `${attacker.slot.label} ${attacker.streak}× KO!`
            : `${attacker.slot.label} KO! +${koPts}`,
          attacker.slot.hex,
          attacker.slot.id
        );
      } else {
        pushEvent(`${target.slot.label} DOWN!`, target.slot.hex, target.slot.id);
      }
      audio.onHit?.(true, true);
    } else {
      tmpVecB.set(target.position.x, 1.1, target.position.z);
      spawnParticleBurst(tmpVecB, 6, 'explosion');
      spawnParticleBurst(tmpVecB, 3, 'smoke');
      cameraShake = Math.min(0.75, cameraShake + 0.16);
      audio.onHit?.(true, false);
    }
  };

  const applyCrateEffect = (crate: SupplyCrateActor, owner: PlayerState) => {
    const meta = POWERUP_META[crate.kind];
    owner.score += 25;
    if (crate.kind === 'repair') {
      owner.hp = Math.min(owner.maxHp, owner.hp + 45);
      owner.shieldTimer = Math.max(owner.shieldTimer, 2.2);
      pushEvent(`${owner.slot.label} +REPAIR!`, '#22c55e', owner.slot.id);
    } else {
      owner.powerUp = crate.kind;
      owner.powerUpTimer = 10.5;
      pushEvent(`${owner.slot.label} ${meta.label}!`, `#${meta.color.toString(16).padStart(6, '0')}`, owner.slot.id);
    }
    spawnParticleBurst(crate.position.clone().setY(1.0), 10, 'explosion');
    audio.onPowerUp?.();
  };

  const updateAimArc = (p: PlayerState) => {
    const showArc = !p.isAi && p.respawnTimer <= 0 && phase === 'playing';
    if (!showArc) {
      for (const b of p.arcBeads) b.visible = false;
      p.landingRing.visible = false;
      return;
    }

    const chargeVal = THREE.MathUtils.clamp(p.charge, 0.25, 1);
    const speed = BASE_SHOT_SPEED_MIN + (BASE_SHOT_SPEED_MAX - BASE_SHOT_SPEED_MIN) * chargeVal;
    p.rig.muzzleTip.getWorldPosition(tmpVecA);
    const vx = Math.sin(p.yaw) * Math.cos(p.pitch) * speed;
    const vy = Math.sin(p.pitch) * speed;
    const vz = Math.cos(p.yaw) * Math.cos(p.pitch) * speed;

    // Solve time when projectile hits y = 0.2
    const disc = Math.max(0, vy * vy + 2 * GRAVITY * Math.max(0.1, tmpVecA.y - 0.1));
    const totalT = (vy + Math.sqrt(disc)) / GRAVITY;

    p.arcMat.opacity = p.charging ? 0.92 : 0.44;
    for (let i = 0; i < p.arcBeads.length; i++) {
      const f = (i + 1) / (p.arcBeads.length + 1);
      const t = totalT * f;
      const bead = p.arcBeads[i];
      bead.position.set(
        tmpVecA.x + vx * t,
        Math.max(0.12, tmpVecA.y + vy * t - 0.5 * GRAVITY * t * t),
        tmpVecA.z + vz * t
      );
      const sc = p.charging ? 0.92 + Math.sin(elapsedTime * 10 - i * 0.6) * 0.14 : 0.65;
      bead.scale.setScalar(sc);
      bead.visible = true;
    }

    p.landingRing.position.set(tmpVecA.x + vx * totalT, 0.08, tmpVecA.z + vz * totalT);
    const ringPulse = p.charging ? 1.15 + Math.sin(elapsedTime * 12) * 0.18 : 0.88;
    p.landingRing.scale.setScalar(ringPulse);
    p.landingRing.visible = true;
  };

  const updateAi = (p: PlayerState, dt: number) => {
    if (p.respawnTimer > 0) return;
    p.aiThinkTimer -= dt;
    p.aiCooldown -= dt;

    if (p.aiThinkTimer <= 0) {
      p.aiThinkTimer = 0.42 + Math.random() * 0.45;
      // Pick closest living opponent (or crate if nearby & healthy)
      let targetPos: THREE.Vector3 | null = null;
      let bestDist = Infinity;

      for (const other of players) {
        if (other.slot.id === p.slot.id || other.respawnTimer > 0) continue;
        if (mode === '2v2' && other.team === p.team) continue;
        const d = p.position.distanceTo(other.position);
        if (d < bestDist) {
          bestDist = d;
          targetPos = other.position;
        }
      }

      if (crates.length > 0 && Math.random() > 0.62) {
        targetPos = crates[0].position;
        bestDist = p.position.distanceTo(targetPos);
      }

      if (targetPos) {
        const dx = targetPos.x - p.position.x;
        const dz = targetPos.z - p.position.z;
        const idealYaw = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.18;
        p.aiTargetYaw = idealYaw;

        // Rough ballistic power estimate for distance
        const reqSpeed = Math.sqrt(
          Math.max(8, (bestDist * GRAVITY) / Math.max(0.45, Math.sin(2 * p.pitch)))
        );
        const normPower = (reqSpeed - BASE_SHOT_SPEED_MIN) / (BASE_SHOT_SPEED_MAX - BASE_SHOT_SPEED_MIN);
        p.aiTargetPower = THREE.MathUtils.clamp(normPower + (Math.random() - 0.5) * 0.14, 0.28, 0.98);
      }
    }

    const diff = normalizeAngle(p.aiTargetYaw - p.yaw);
    const turnRate = overdrive ? 2.45 : 1.9;
    p.yaw += Math.sign(diff) * Math.min(Math.abs(diff), turnRate * dt);
    p.charge = THREE.MathUtils.lerp(p.charge, p.aiTargetPower, Math.min(1, dt * 4.5));

    if (p.aiCooldown <= 0 && p.reloadTimer <= 0 && Math.abs(diff) < 0.22) {
      triggerFire(p);
      p.aiCooldown = (overdrive ? 0.85 : 1.35) + Math.random() * 0.95;
    }
  };

  const emitHudSnapshot = (force = false) => {
    if (!force && hudThrottleTimer > 0) return;
    hudThrottleTimer = 0.08;

    let teamAScore = 0;
    let teamBScore = 0;
    const hudPlayers: HudPlayerSnapshot[] = players.map((p) => {
      if (p.team === 'A') teamAScore += p.score;
      else teamBScore += p.score;
      return {
        slotId: p.slot.id,
        name: p.slot.label,
        color: p.slot.hex,
        score: p.score,
        hp: p.hp,
        maxHp: p.maxHp,
        kos: p.kos,
        streak: p.streak,
        respawnTimer: p.respawnTimer,
        isAi: p.isAi,
        team: p.team,
        charge: p.charge,
        powerUp: p.powerUp,
        powerUpTimer: p.powerUpTimer,
      };
    });

    onHudUpdate({
      phase,
      countdownValue: Math.max(0, Math.ceil(countdownTimer)),
      timeRemaining: Math.max(0, timeRemaining),
      overdrive,
      players: hudPlayers,
      teamAScore,
      teamBScore,
      event: lastEventTimer > 0 ? lastEvent : null,
    });
  };

  const finishMatch = () => {
    if (phase === 'ended') return;
    phase = 'ended';
    audio.onVictory?.();

    const scores: Record<number, number> = {};
    let teamAScore = 0;
    let teamBScore = 0;
    let bestPlayer = players[0];

    for (const p of players) {
      scores[p.slot.id] = p.score;
      if (p.team === 'A') teamAScore += p.score;
      else teamBScore += p.score;
      if (p.score > bestPlayer.score) bestPlayer = p;
      for (const b of p.arcBeads) b.visible = false;
      p.landingRing.visible = false;
    }

    const winnerTeam = mode === '2v2' ? (teamAScore >= teamBScore ? 'A' : 'B') : null;
    const winnerSlotId =
      mode === '2v2'
        ? (players.find((p) => p.team === winnerTeam)?.slot.id ?? bestPlayer.slot.id)
        : bestPlayer.slot.id;

    emitHudSnapshot(true);
    onMatchEnd(winnerSlotId, winnerTeam, scores);
  };

  const clearDynamicEntities = () => {
    for (const pr of projectiles) {
      scene.remove(pr.mesh);
      scene.remove(pr.trailSprite);
      (pr.trailSprite.material as THREE.SpriteMaterial).dispose();
    }
    projectiles.length = 0;

    for (const pt of particles) {
      scene.remove(pt.mesh);
      if (pt.isSprite) {
        (pt.mesh.material as THREE.SpriteMaterial).dispose();
      }
    }
    particles.length = 0;

    for (const c of crates) {
      scene.remove(c.root);
      c.dispose();
    }
    crates.length = 0;
  };

  const resetMatch = () => {
    clearDynamicEntities();
    for (const b of bastions) b.reset();

    for (const p of players) {
      const spawn = getSlotSpawn(p.slot.id, mode);
      p.position.copy(spawn);
      p.yaw = Math.atan2(-spawn.x, -spawn.z);
      p.pitch = BASE_PITCH;
      p.hp = 100;
      p.score = 0;
      p.kos = 0;
      p.streak = 0;
      p.reloadTimer = 0;
      p.respawnTimer = 0;
      p.shieldTimer = 0;
      p.recoil = 0;
      p.charging = false;
      p.charge = 0.56;
      p.chargeDir = 1;
      p.chargeHeldTime = 0;
      p.powerUp = null;
      p.powerUpTimer = 0;
      p.rig.root.position.copy(spawn);
      p.rig.turretGroup.visible = true;
      p.rig.turretGroup.rotation.y = p.yaw;
      p.rig.barrelPivot.rotation.x = -p.pitch;
      p.rig.shieldDome.visible = false;
      p.rig.chargeMat.opacity = 0;
      p.aiCooldown = 0.8 + Math.random() * 0.7;
    }

    phase = 'countdown';
    countdownTimer = 2.8;
    lastCountdownNum = 4;
    timeRemaining = MATCH_DURATION;
    overdrive = false;
    crateSpawnTimer = 3.5;
    cameraShake = 0;
    hitStopTimer = 0;
    lastEvent = null;
    lastEventTimer = 0;
    scene.background = skyDay.clone();
    skyDomeMat.color.setHex(0xffffff);
    fog.color.copy(fogDay);
    sunLight.intensity = 2.4;
    emitHudSnapshot(true);
  };

  const stepSimulation = (rawDt: number) => {
    const dt = Math.min(rawDt, 0.05);
    elapsedTime += dt;
    hudThrottleTimer -= dt;
    if (lastEventTimer > 0) lastEventTimer -= dt;

    // Animated ocean shimmer
    textures.waterBump.offset.x = (elapsedTime * 0.03) % 1;
    textures.waterBump.offset.y = (elapsedTime * 0.018) % 1;

    // Flickering corner fortress braziers
    for (let i = 0; i < arena.brazierFlames.length; i++) {
      const f = arena.brazierFlames[i];
      f.lookAt(camera.position);
      const s = 0.92 + Math.sin(elapsedTime * 11 + i * 1.9) * 0.14;
      f.scale.set(s, 0.9 + Math.cos(elapsedTime * 14 + i) * 0.16, 1);
    }

    // Overdrive sky & lighting mood blend
    if (overdrive) {
      tmpColor.copy(skyDay).lerp(skyOverdrive, 0.85);
      (scene.background as THREE.Color).lerp(tmpColor, dt * 2.2);
      skyDomeMat.color.lerp(new THREE.Color('#f08d6c'), dt * 1.8);
      fog.color.lerp(fogOverdrive, dt * 2.2);
      sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, 3.0, dt * 2.5);
    }

    if (paused) return;

    if (hitStopTimer > 0) {
      hitStopTimer -= dt;
      return;
    }

    // Animate flags even during countdown
    for (const p of players) {
      const attr = p.rig.flagMesh.geometry.attributes.position as THREE.BufferAttribute;
      const base = p.rig.flagBasePositions;
      for (let i = 0; i < attr.count; i++) {
        const bx = base[i * 3];
        const bz = base[i * 3 + 2];
        const wave = Math.sin(elapsedTime * 7.5 + bx * 5.2 + p.slot.id) * 0.09 * bx;
        attr.setZ(i, bz + wave);
      }
      attr.needsUpdate = true;
    }

    if (phase === 'countdown') {
      countdownTimer -= dt;
      const cNum = Math.ceil(countdownTimer);
      if (cNum !== lastCountdownNum && cNum > 0) {
        lastCountdownNum = cNum;
        audio.onCountdown?.(false);
      }
      if (countdownTimer <= 0) {
        phase = 'playing';
        audio.onCountdown?.(true);
        pushEvent('FIRE AT WILL!', '#facc15');
        spawnCrate();
      }
      emitHudSnapshot();
    } else if (phase === 'playing') {
      timeRemaining -= dt;
      if (!overdrive && timeRemaining <= OVERDRIVE_TIME) {
        overdrive = true;
        audio.onOverdrive?.();
        pushEvent('OVERDRIVE! 1.5× DMG', '#f97316');
      }
      if (timeRemaining <= 0) {
        finishMatch();
      }

      crateSpawnTimer -= dt;
      if (crateSpawnTimer <= 0) {
        crateSpawnTimer = overdrive ? 5.2 : 7.8;
        spawnCrate();
      }

      // Update players
      for (const p of players) {
        if (p.reloadTimer > 0) p.reloadTimer -= dt;
        if (p.shieldTimer > 0) {
          p.shieldTimer -= dt;
          p.rig.shieldDome.visible = true;
          p.rig.shieldDome.rotation.y += dt * 1.4;
        } else {
          p.rig.shieldDome.visible = false;
        }

        if (p.powerUpTimer > 0) {
          p.powerUpTimer -= dt;
          if (p.powerUpTimer <= 0) {
            p.powerUp = null;
          }
        }

        if (p.respawnTimer > 0) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            p.hp = p.maxHp;
            p.shieldTimer = 2.0;
            p.rig.turretGroup.visible = true;
            p.rig.shieldDome.visible = true;
            spawnParticleBurst(p.position.clone().setY(0.8), 8, 'smoke');
          }
          updateAimArc(p);
          continue;
        }

        if (p.isAi) {
          updateAi(p, dt);
        } else {
          // Keyboard turret steering
          let yawVel = 0;
          if (p.keyLeft) yawVel += 2.35;
          if (p.keyRight) yawVel -= 2.35;
          // Touch corner-pad drag steering
          if (p.padActive) {
            yawVel -= p.padDeltaX * 2.85;
            p.pitch = THREE.MathUtils.clamp(BASE_PITCH - p.padDeltaY * 0.28, 0.34, 0.86);
          }
          if (p.keyUp) p.charge = Math.min(1, p.charge + dt * 0.85);
          if (p.keyDown) p.charge = Math.max(0.26, p.charge - dt * 0.85);

          p.yaw = normalizeAngle(p.yaw + yawVel * dt);

          const fireDown = p.keyFire || p.padActive;
          if (fireDown) {
            if (!p.wasFireDown) {
              p.charging = true;
              p.chargeHeldTime = 0;
            }
            p.chargeHeldTime += dt;
            // Smooth charge oscillation when holding past 0.14s
            if (p.chargeHeldTime > 0.14) {
              p.charge += p.chargeDir * dt * 0.92;
              if (p.charge >= 1.0) {
                p.charge = 1.0;
                p.chargeDir = -1;
              } else if (p.charge <= 0.28) {
                p.charge = 0.28;
                p.chargeDir = 1;
              }
            }
          } else if (p.wasFireDown) {
            // Quick tap shoots cleanly at current charge; hold shoots at chosen arc!
            triggerFire(p);
            p.charging = false;
            p.chargeHeldTime = 0;
          }
          p.wasFireDown = fireDown;
        }

        // Apply transforms & barrel recoil
        p.recoil = THREE.MathUtils.lerp(p.recoil, 0, Math.min(1, dt * 11));
        p.rig.turretGroup.rotation.y = p.yaw;
        p.rig.barrelPivot.rotation.x = -p.pitch + p.recoil * 0.16;
        p.rig.barrelGroup.position.z = -p.recoil * 0.55;

        // Charge glow ring feedback
        if (p.charging) {
          p.rig.chargeMat.opacity = 0.35 + p.charge * 0.6;
          const ringScale = 0.92 + p.charge * 0.24;
          p.rig.chargeRing.scale.setScalar(ringScale);
          p.rig.chargeMat.color.setHex(p.charge > 0.8 ? 0xf97316 : 0xfef08a);
        } else {
          p.rig.chargeMat.opacity = THREE.MathUtils.lerp(p.rig.chargeMat.opacity, 0, dt * 10);
        }

        updateAimArc(p);
      }

      // Animate supply crates
      for (const c of crates) {
        c.age += dt;
        c.gem.rotation.y += dt * 2.4;
        c.gem.position.y = 1.65 + Math.sin(c.age * 3.8) * 0.16;
        const pulse = 0.95 + Math.sin(c.age * 4.2) * 0.14;
        c.beaconRing.scale.setScalar(pulse);
      }

      // Step projectiles
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const pr = projectiles[i];
        pr.age += dt;
        pr.vel.y -= GRAVITY * dt;
        pr.pos.addScaledVector(pr.vel, dt);
        pr.mesh.position.copy(pr.pos);
        pr.trailSprite.position.copy(pr.pos);
        pr.trailSprite.material.opacity = Math.max(0.18, 0.72 - pr.age * 0.25);

        let remove = false;
        const attacker = players.find((pl) => pl.slot.id === pr.ownerSlot);

        // Hit supply crates
        for (let ci = crates.length - 1; ci >= 0; ci--) {
          const crate = crates[ci];
          const dx = pr.pos.x - crate.position.x;
          const dz = pr.pos.z - crate.position.z;
          if (dx * dx + dz * dz < 1.35 * 1.35 && pr.pos.y < 2.2) {
            if (attacker) applyCrateEffect(crate, attacker);
            scene.remove(crate.root);
            crate.dispose();
            crates.splice(ci, 1);
            remove = true;
            break;
          }
        }

        // Hit destructible fortress bastions
        if (!remove && pr.pos.y < 2.1) {
          for (const b of bastions) {
            if (b.destroyed) continue;
            const dx = pr.pos.x - b.position.x;
            const dz = pr.pos.z - b.position.z;
            if (dx * dx + dz * dz < (b.radius + pr.radius) ** 2) {
              b.hp -= pr.isMega ? 2 : 1;
              b.setDamageVisual(b.hp / b.maxHp);
              spawnParticleBurst(pr.pos, 9, 'stone');
              spawnParticleBurst(pr.pos, 5, 'smoke');
              if (b.destroyed && attacker) {
                attacker.score += 20;
                audio.onBastionBreak?.();
              } else {
                audio.onHit?.(false, false);
              }
              cameraShake = Math.min(0.6, cameraShake + 0.14);
              remove = true;
              break;
            }
          }
        }

        // Hit enemy cannons (direct hit or mega splash)
        if (!remove && pr.pos.y < 2.45) {
          const hitRad = pr.isMega ? CANNON_HIT_RADIUS + 1.05 : CANNON_HIT_RADIUS;
          for (const target of players) {
            if (target.respawnTimer > 0) continue;
            if (target.slot.id === pr.ownerSlot && pr.age < 0.3) continue;
            if (mode === '2v2' && target.team === pr.ownerTeam) continue;
            if (target.slot.id === pr.ownerSlot) continue;

            const dx = pr.pos.x - target.position.x;
            const dz = pr.pos.z - target.position.z;
            if (dx * dx + dz * dz <= (hitRad + pr.radius) ** 2) {
              applyDamageToPlayer(target, attacker, pr.damage);
              remove = true;
              break;
            }
          }
        }

        // Ground or ocean impact
        if (!remove) {
          const distFromCenter = Math.hypot(pr.pos.x, pr.pos.z);
          if (distFromCenter <= ARENA_RADIUS && pr.pos.y <= 0.25) {
            spawnParticleBurst(tmpVecC.set(pr.pos.x, 0.25, pr.pos.z), pr.isMega ? 10 : 5, 'smoke');
            spawnParticleBurst(tmpVecC.set(pr.pos.x, 0.25, pr.pos.z), pr.isMega ? 8 : 4, 'stone');
            // Splash damage radius on mega boulders or close ground hits
            const splashR = pr.isMega ? 3.5 : 2.15;
            for (const target of players) {
              if (target.respawnTimer > 0 || target.slot.id === pr.ownerSlot) continue;
              if (mode === '2v2' && target.team === pr.ownerTeam) continue;
              const d = Math.hypot(pr.pos.x - target.position.x, pr.pos.z - target.position.z);
              if (d <= splashR) {
                const factor = pr.isMega ? 0.78 : 0.45;
                applyDamageToPlayer(target, attacker, Math.round(pr.damage * factor));
              }
            }
            if (pr.isMega) {
              cameraShake = Math.min(0.75, cameraShake + 0.22);
            }
            remove = true;
          } else if (pr.pos.y <= -2.75) {
            spawnParticleBurst(tmpVecC.set(pr.pos.x, -2.55, pr.pos.z), 8, 'splash');
            audio.onSplash?.();
            remove = true;
          }
        }

        if (remove || pr.age > 5.0) {
          scene.remove(pr.mesh);
          scene.remove(pr.trailSprite);
          (pr.trailSprite.material as THREE.SpriteMaterial).dispose();
          projectiles.splice(i, 1);
        }
      }

      emitHudSnapshot();
    }

    // Update particles always (so end-match explosions fade smoothly)
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        scene.remove(pt.mesh);
        if (pt.isSprite) {
          (pt.mesh.material as THREE.SpriteMaterial).dispose();
        }
        particles.splice(i, 1);
        continue;
      }
      pt.vel.y -= GRAVITY * pt.gravityScale * dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      if (pt.isSprite) {
        const sc = Math.max(0.1, pt.mesh.scale.x + pt.growRate * dt);
        pt.mesh.scale.set(sc, sc, 1);
        (pt.mesh.material as THREE.SpriteMaterial).opacity = Math.max(0, pt.life / pt.maxLife) * 0.8;
      } else {
        pt.mesh.rotation.x += pt.rotVel.x * dt;
        pt.mesh.rotation.y += pt.rotVel.y * dt;
        pt.mesh.rotation.z += pt.rotVel.z * dt;
      }
    }

    // Smooth camera shake damping
    cameraShake = Math.max(0, cameraShake - dt * 2.4);
    const sx = (Math.random() - 0.5) * cameraShake;
    const sy = (Math.random() - 0.5) * cameraShake * 0.65;
    camera.position.set(baseCamPos.x + sx, baseCamPos.y + sy, baseCamPos.z + sx * 0.4);
    camera.lookAt(camTarget);
  };

  // Dual render pacing: afterDraw on software WebGL, requestAnimationFrame on GPU
  let rafId = 0;
  let timerId = 0;
  let lastTs = performance.now();

  const renderFrame = (ts: number) => {
    if (disposed) return;
    const dt = (ts - lastTs) / 1000;
    lastTs = ts;
    stepSimulation(dt);
    renderer.render(scene, camera);

    if (isSoftwareGl) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        if (fence) {
          gl.deleteSync(fence);
        }
      }
      timerId = window.setTimeout(() => {
        rafId = requestAnimationFrame(renderFrame);
      }, 80);
    } else {
      rafId = requestAnimationFrame(renderFrame);
    }
  };

  const handleResize = () => {
    if (disposed) return;
    const nw = Math.max(1, container.clientWidth || window.innerWidth);
    const nh = Math.max(1, container.clientHeight || window.innerHeight);
    updateCameraFraming(nw, nh);
    renderer.setSize(nw, nh, false);
  };
  window.addEventListener('resize', handleResize);

  emitHudSnapshot(true);
  // Render frame 1 synchronously so the live coastal fortress appears immediately behind 3-2-1
  stepSimulation(0);
  renderer.render(scene, camera);
  rafId = requestAnimationFrame(renderFrame);

  return {
    setPaused: (value: boolean) => {
      paused = value;
      if (!paused) lastTs = performance.now();
    },
    restart: () => {
      paused = false;
      resetMatch();
    },
    setPadInput: (slotId: number, active: boolean, deltaX: number, deltaY: number) => {
      const p = players.find((pl) => pl.slot.id === slotId);
      if (!p || p.isAi) return;
      p.padActive = active;
      p.padDeltaX = deltaX;
      p.padDeltaY = deltaY;
    },
    setKeyInput: (
      slotId: number,
      left: boolean,
      right: boolean,
      up: boolean,
      down: boolean,
      fire: boolean
    ) => {
      const p = players.find((pl) => pl.slot.id === slotId);
      if (!p || p.isAi) return;
      p.keyLeft = left;
      p.keyRight = right;
      p.keyUp = up;
      p.keyDown = down;
      p.keyFire = fire;
    },
    dispose: () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      clearDynamicEntities();

      for (const b of bastions) b.dispose();
      for (const p of players) {
        p.rig.dispose();
        p.arcMat.dispose();
      }
      sharedBeadGeo.dispose();
      sharedRingGeo.dispose();
      projGeo.dispose();
      megaProjGeo.dispose();
      debrisGeo.dispose();
      ironBallMat.dispose();
      megaBallMat.dispose();
      stoneDebrisMat.dispose();
      sparkDebrisMat.dispose();
      waterDropMat.dispose();
      sunDisc.geometry.dispose();
      sunDiscMat.dispose();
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
