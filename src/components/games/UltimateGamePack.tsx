import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GameTopBar } from './GameTopBar';
import { Ultimate3DArena } from './Ultimate3DArena';
import { GameResultOverlay } from './GameResultOverlay';
import { ActiveGameProps, MatchResult } from './types';
import { PLAYER_SLOTS } from '../../data/games';
import { multiplayerService, useOnlineRoomState } from '../../services/multiplayer';
import { soundEngine } from '../../utils/sound';

type Point = { x: number; y: number };
type Runner = { x: number; y: number; score: number; alive: boolean; boost: number; facing: number };
type ArenaState = { players: Runner[]; object: Point; timer: number; tick: number; ball: Point; ballV: Point; finished: boolean; hunter: number; progress: number[] };
const W = 960;
const H = 600;
const PALETTE: Record<string, { bg: string; glow: string; accent: string; floor: string }> = {
  'crystal-heist': { bg: '#07172B', glow: '#31E6FF', accent: '#7C5CFF', floor: '#102D49' },
  'orbital-knockout': { bg: '#100B2B', glow: '#C084FC', accent: '#F472B6', floor: '#25164A' },
  'neon-goal-rush': { bg: '#061B2C', glow: '#22D3EE', accent: '#A3E635', floor: '#0C3A46' },
  'lava-bridge-blitz': { bg: '#260C16', glow: '#FB923C', accent: '#FDE047', floor: '#4A1C22' },
  'cannon-clash': { bg: '#1C1420', glow: '#FBBF24', accent: '#FB7185', floor: '#35202B' },
  'shadow-tag': { bg: '#080F1D', glow: '#A78BFA', accent: '#38BDF8', floor: '#17233A' },
  'rocket-relay': { bg: '#091B2A', glow: '#38BDF8', accent: '#F472B6', floor: '#103B50' },
  'portal-panic': { bg: '#160B2C', glow: '#E879F9', accent: '#22D3EE', floor: '#2B1550' },
  'treasure-train': { bg: '#201306', glow: '#FACC15', accent: '#FB923C', floor: '#493016' },
  'skyhook-capture': { bg: '#081A2C', glow: '#67E8F9', accent: '#F9A8D4', floor: '#15364D' },
};
const TITLES: Record<string, string> = {
  'crystal-heist': 'Crystal Heist', 'orbital-knockout': 'Orbital Knockout',
  'neon-goal-rush': 'Neon Goal Rush', 'lava-bridge-blitz': 'Lava Bridge Blitz',
  'cannon-clash': 'Cannon Clash', 'shadow-tag': 'Shadow Tag',
  'rocket-relay': 'Rocket Relay', 'portal-panic': 'Portal Panic',
  'treasure-train': 'Treasure Train', 'skyhook-capture': 'Skyhook Capture',
};
const OBJECTIVES: Record<string, string> = {
  'crystal-heist': 'Steal glowing crystals and return them to your vault.',
  'orbital-knockout': 'Dash into rivals and stay on the shrinking orbital platform.',
  'neon-goal-rush': 'Drive the energy ball through the rival goal. Team colors score together.',
  'lava-bridge-blitz': 'Leap across the bridge. Wrong tiles drop you back.',
  'cannon-clash': 'Move, line up a shot and blast rivals for points.',
  'shadow-tag': 'The hunter changes every round. Tag runners before time runs out.',
  'rocket-relay': 'Boost your relay runner and carry your team to the finish.',
  'portal-panic': 'Use portals, grab energy shards and avoid the arena hazards.',
  'treasure-train': 'Race beside the treasure train and collect its gold.',
  'skyhook-capture': 'Hook across floating platforms and seize the sky flag.',
};
const ACTION_KEYS: Record<number, string> = { 1: ' ', 2: 'Enter', 3: 'u', 4: 'r' };
const KEY_DIRS: Record<string, { slot: number; dx: number; dy: number }> = {
  w: { slot: 1, dx: 0, dy: -1 }, a: { slot: 1, dx: -1, dy: 0 }, s: { slot: 1, dx: 0, dy: 1 }, d: { slot: 1, dx: 1, dy: 0 },
  ArrowUp: { slot: 2, dx: 0, dy: -1 }, ArrowLeft: { slot: 2, dx: -1, dy: 0 }, ArrowDown: { slot: 2, dx: 0, dy: 1 }, ArrowRight: { slot: 2, dx: 1, dy: 0 },
  i: { slot: 3, dx: 0, dy: -1 }, j: { slot: 3, dx: -1, dy: 0 }, k: { slot: 3, dx: 0, dy: 1 }, l: { slot: 3, dx: 1, dy: 0 },
  t: { slot: 4, dx: 0, dy: -1 }, f: { slot: 4, dx: -1, dy: 0 }, g: { slot: 4, dx: 0, dy: 1 }, h: { slot: 4, dx: 1, dy: 0 },
};
function makeState(count: number): ArenaState {
  const starts: Point[] = [{ x: 140, y: 150 }, { x: 820, y: 450 }, { x: 820, y: 150 }, { x: 140, y: 450 }];
  return {
    players: Array.from({ length: count }, (_, i) => ({ ...starts[i], score: 0, alive: true, boost: 0, facing: i % 2 ? -1 : 1 })),
    object: { x: W / 2 + 100, y: H / 2 }, timer: 75, tick: 0,
    ball: { x: W / 2, y: H / 2 }, ballV: { x: 0, y: 0 }, finished: false,
    hunter: 0, progress: Array.from({ length: count }, () => 0),
  };
}
function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
}
export const UltimateGamePack: React.FC<ActiveGameProps> = (props) => {
  const { gameId, playerCount, soundEnabled, onToggleSound, onExitLobby, onSurpriseNextGame, onMatchComplete } = props;
  const id = String(gameId);
  const palette = PALETTE[id];
  const room = useOnlineRoomState();
  const soloVsAi = playerCount === 1 && !room.active;
  const simulationPlayerCount = soloVsAi ? 2 : playerCount;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<ArenaState>(makeState(simulationPlayerCount));
  const rngRef = useRef(id.split('').reduce((seed, char) => Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261));
  const random = useCallback(() => {
    let value = rngRef.current || 1;
    value ^= value << 13; value ^= value >>> 17; value ^= value << 5;
    rngRef.current = value >>> 0;
    return rngRef.current / 4294967296;
  }, []);
  const getArenaSnapshot = useCallback(() => stateRef.current, []);
  const inputsRef = useRef<Record<number, { x: number; y: number; action: boolean }>>({});
  const [result, setResult] = useState<MatchResult | null>(null);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState({ time: 75, message: '3 · 2 · 1 · GO!' });
  const [seed, setSeed] = useState(0);
  const activeSlots = room.active ? [room.localSlotId] : PLAYER_SLOTS.slice(0, playerCount).map((p) => p.id);

  const finish = useCallback(() => {
    const s = stateRef.current;
    if (s.finished) return;
    s.finished = true;
    const ranking = s.players.map((p, i) => {
      if (id === 'rocket-relay') {
        return s.players.reduce((sum, teammate, teamIndex) =>
          teamIndex % 2 === i % 2 ? sum + s.progress[teamIndex] : sum, 0);
      }
      if (id === 'neon-goal-rush') {
        return s.players.reduce((sum, teammate, teamIndex) =>
          teamIndex % 2 === i % 2 ? sum + teammate.score : sum, 0);
      }
      if (id === 'orbital-knockout') return p.alive ? 100 + p.score : p.score;
      if (id === 'lava-bridge-blitz') return s.progress[i] * 5 + p.score;
      return p.score + (id === 'shadow-tag' && p.alive ? 2 : 0);
    });
    const top = Math.max(...ranking);
    const winningIndexes = s.players.map((_, i) => i).filter((i) => ranking[i] === top);
    const entries = s.players.map((p, i) => ({
      slotId: (i + 1) as 1 | 2 | 3 | 4,
      name: `Player ${i + 1}`,
      isAi: soloVsAi && i === 1,
      colorHex: PLAYER_SLOTS[i].hex,
      scoreLabel:
        id === 'rocket-relay' ? `${Math.round(s.progress[i])}% relay` :
        id === 'lava-bridge-blitz' ? `${Math.round(s.progress[i])}% bridge` :
        `${p.score} pts`,
      numericScore: Math.round(ranking[i]),
      isWinner: winningIndexes.some((winnerIndex) =>
        id === 'rocket-relay' || id === 'neon-goal-rush'
          ? winnerIndex % 2 === i % 2
          : winnerIndex === i
      ),
    }));
    const winningHumanIds = entries.filter((e) => e.isWinner && !e.isAi).map((e) => e.slotId);
    const aiWon = entries.some((e) => e.isWinner && e.isAi);
    const match: MatchResult = {
      headline: aiWon ? 'AI Rival Wins!' : winningHumanIds.length > 1 ? 'A Perfect Draw!' : `Player ${winningHumanIds[0] ?? 1} Wins!`,
      subline: `${TITLES[id]} · Final score locked`,
      highlights: [`75-second arena`, 'Combo bonus', 'Host-synced result'],
      winningHumanIds,
      entries,
    };
    setResult(match);
    soundEngine.playVictory();
    onMatchComplete(match);
  }, [id, onMatchComplete, soloVsAi]);

  const triggerAction = useCallback((slot: number) => {
    const s = stateRef.current;
    if (s.finished || paused) return;
    const p = s.players[slot - 1];
    if (!p) return;
    const target = s.players.find((other, i) => i !== slot - 1 && other.alive && Math.hypot(other.x - p.x, other.y - p.y) < 155);
    if (id === 'crystal-heist') {
      if (Math.hypot(p.x - s.object.x, p.y - s.object.y) < 115) { p.score += 3; s.object = { x: 70 + random() * 820, y: 90 + random() * 420 }; soundEngine.playPowerUp(); }
      else p.boost = 0.9;
    } else if (id === 'orbital-knockout') {
      if (target) { target.x += Math.sign(target.x - p.x) * 115; target.y += Math.sign(target.y - p.y) * 90; target.boost = 1.2; p.score += 2; soundEngine.playClash(1.3); }
    } else if (id === 'neon-goal-rush') {
      s.ballV.x += p.x < W / 2 ? 230 : -230; s.ballV.y += (H / 2 - p.y) * 0.8; soundEngine.playSoccerKick();
    } else if (id === 'lava-bridge-blitz') {
      const safe = Math.sin((Math.floor(p.x / 95) + Math.floor(p.y / 85) + Math.floor(s.tick / 2)) * 12.9898) > -0.18;
      p.y = Math.max(72, p.y - 95);
      if (safe) { p.score += 2; s.progress[slot - 1] = Math.min(100, s.progress[slot - 1] + 18); soundEngine.playPowerUp(); }
      else { p.y = Math.min(H - 90, p.y + 180); soundEngine.playTileCrack(); }
    } else if (id === 'cannon-clash') {
      if (target) { target.boost = 1.4; target.x += (target.x - p.x) * 0.28; target.y += (target.y - p.y) * 0.28; p.score += 2; }
      soundEngine.playCannonFire();
    } else if (id === 'shadow-tag') {
      if (slot - 1 === s.hunter && target) { target.alive = false; p.score += 4; soundEngine.playEliminate(); }
      else p.boost = 1;
    } else if (id === 'rocket-relay') {
      p.boost = 1.8; s.progress[slot - 1] = Math.min(100, s.progress[slot - 1] + 12); soundEngine.playEngineBoost();
    } else if (id === 'portal-panic') {
      p.x = p.x < W / 2 ? W - p.x : W - p.x; p.y = H - p.y; p.score += 1; soundEngine.playPowerUp();
    } else if (id === 'treasure-train') {
      p.score += 2; s.object = { x: 100 + random() * 760, y: 110 + random() * 380 }; p.boost = 0.8; soundEngine.playBankPoints();
    } else if (id === 'skyhook-capture') {
      p.x = W / 2 + (random() - 0.5) * 180; p.y = H / 2 + (random() - 0.5) * 120; p.score += 3; soundEngine.playDash();
    }
  }, [id, paused, random]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const dir = KEY_DIRS[key];
      if (dir) inputsRef.current[dir.slot] = { ...(inputsRef.current[dir.slot] ?? { x: 0, y: 0, action: false }), x: dir.dx, y: dir.dy };
      const actionSlot = Object.entries(ACTION_KEYS).find(([, k]) => k.toLowerCase() === key.toLowerCase())?.[0];
      if (actionSlot && !event.repeat) triggerAction(Number(actionSlot));
    };
    const up = (event: KeyboardEvent) => {
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const dir = KEY_DIRS[key];
      if (dir) inputsRef.current[dir.slot] = { ...(inputsRef.current[dir.slot] ?? { x: 0, y: 0, action: false }), x: 0, y: 0 };
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [triggerAction]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let raf = 0;
    let last = performance.now();
    let hudAt = 0;
    const draw = (now: number) => {
      const dt = Math.min(0.04, (now - last) / 1000); last = now;
      const s = stateRef.current;
      if (!paused && !result && !s.finished) {
        s.tick += dt;
        s.timer = Math.max(0, s.timer - dt);
        s.players.forEach((p, i) => {
          let input = inputsRef.current[i + 1] ?? { x: 0, y: 0, action: false };
          if (soloVsAi && i === 1) {
            const target = id === 'neon-goal-rush' ? s.ball
              : id === 'crystal-heist' || id === 'treasure-train' || id === 'portal-panic' ? s.object
              : id === 'skyhook-capture' ? { x: W / 2, y: H / 2 }
              : id === 'lava-bridge-blitz' || id === 'rocket-relay' ? { x: W - 70, y: 70 }
              : { x: s.players[0].x, y: s.players[0].y };
            const dx = target.x - p.x;
            const dy = target.y - p.y;
            const distance = Math.hypot(dx, dy) || 1;
            const aggression = id === 'cannon-clash' || id === 'orbital-knockout' || id === 'shadow-tag' ? 1 : 0.82;
            input = { x: Math.abs(dx) > 18 ? Math.sign(dx) * aggression : 0, y: Math.abs(dy) > 18 ? Math.sign(dy) * aggression : 0, action: false };
            if (distance < 115 && random() < 0.018) triggerAction(2);
          }
          const speed = 205 * (p.boost > 0 ? 1.75 : 1);
          const inputLength = Math.hypot(input.x, input.y);
          const moveX = inputLength > 1 ? input.x / inputLength : input.x;
          const moveY = inputLength > 1 ? input.y / inputLength : input.y;
          p.x = Math.max(45, Math.min(W - 45, p.x + moveX * speed * dt));
          p.y = Math.max(65, Math.min(H - 55, p.y + moveY * speed * dt));
          p.boost = Math.max(0, p.boost - dt);
          if (id === 'crystal-heist' && Math.hypot(p.x - s.object.x, p.y - s.object.y) < 42) {
            p.score += 1; s.object = { x: 60 + random() * 840, y: 80 + random() * 430 };
          }
          if (id === 'treasure-train' && Math.hypot(p.x - s.object.x, p.y - s.object.y) < 48) {
            p.score += 1; s.object = { x: 60 + random() * 840, y: 80 + random() * 430 };
          }
          if (id === 'neon-goal-rush' && Math.hypot(p.x - s.ball.x, p.y - s.ball.y) < 54) {
            s.ballV.x += input.x * 45; s.ballV.y += input.y * 45;
          }
          if (id === 'orbital-knockout') {
            const dx = p.x - W / 2, dy = p.y - H / 2;
            const limit = 360 - Math.min(100, s.tick * 1.1);
            if (Math.hypot(dx, dy) > limit) { p.alive = false; p.score = Math.max(0, p.score - 2); }
          }
          if (id === 'skyhook-capture' && Math.hypot(p.x - W / 2, p.y - H / 2) < 55) p.score += dt * 1.4;
          if (id === 'rocket-relay') s.progress[i] = Math.min(100, s.progress[i] + dt * (p.boost > 0 ? 30 : 9));
        });
        if (id === 'neon-goal-rush') {
          s.ball.x += s.ballV.x * dt; s.ball.y += s.ballV.y * dt;
          s.ballV.x *= 0.985; s.ballV.y *= 0.985;
          if (s.ball.x < 28 || s.ball.x > W - 28) {
            const teamA = s.ball.x < W / 2;
            s.players.forEach((p, i) => { if ((i % 2 === 0) !== teamA) p.score += 2; });
            s.ball = { x: W / 2, y: H / 2 }; s.ballV = { x: 0, y: 0 }; soundEngine.playGoalHorn();
          }
          if (s.ball.y < 45 || s.ball.y > H - 45) s.ballV.y *= -0.7;
        }
        if (id === 'shadow-tag') {
          if (s.tick > 0 && Math.floor(s.tick / 12) !== Math.floor((s.tick - dt) / 12)) s.hunter = (s.hunter + 1) % s.players.length;
          s.players.forEach((p, i) => { if (p.alive && i !== s.hunter) p.score += dt * 0.35; });
        }
        if (id === 'portal-panic') {
          s.object.x = W / 2 + Math.cos(s.tick * 1.3) * 280; s.object.y = H / 2 + Math.sin(s.tick * 1.7) * 180;
          s.players.forEach((p) => { if (Math.hypot(p.x - s.object.x, p.y - s.object.y) < 45) { p.score += 1; s.object.x = random() * W; } });
        }
        if (id === 'lava-bridge-blitz') s.players.forEach((p, i) => { if (p.y < 78) { s.progress[i] = 100; p.score += 10; p.y = H - 80; } });
        if (id === 'rocket-relay' && s.progress.some((v) => v >= 100)) s.timer = Math.min(s.timer, 0.2);
        if (id === 'shadow-tag' && s.players.filter((p) => p.alive).length <= 1) s.timer = Math.min(s.timer, 0.2);
        if (s.timer <= 0 || (id === 'rocket-relay' && s.progress.some((v) => v >= 100))) finish();
      }

      const g = ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, palette.bg); g.addColorStop(1, palette.floor);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.strokeStyle = palette.glow + '24'; ctx.lineWidth = 1;
      for (let x = 0; x < W; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      ctx.restore();
      ctx.strokeStyle = palette.glow; ctx.lineWidth = 5; ctx.shadowColor = palette.glow; ctx.shadowBlur = 24;
      rounded(ctx, 20, 20, W - 40, H - 40, 28); ctx.stroke(); ctx.shadowBlur = 0;
      if (id === 'orbital-knockout') {
        ctx.strokeStyle = palette.accent; ctx.lineWidth = 12; ctx.beginPath(); ctx.ellipse(W/2,H/2,360-Math.min(100,s.tick*1.1),220-Math.min(60,s.tick*.65),0,0,Math.PI*2); ctx.stroke();
      } else if (id === 'neon-goal-rush') {
        ctx.strokeStyle = '#E0F2FE'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(W/2,30); ctx.lineTo(W/2,H-30); ctx.stroke();
        ctx.strokeRect(25,H/2-100,45,200); ctx.strokeRect(W-70,H/2-100,45,200);
        ctx.fillStyle = '#F8FAFC'; ctx.beginPath(); ctx.arc(s.ball.x,s.ball.y,23,0,Math.PI*2); ctx.fill();
      } else if (id === 'lava-bridge-blitz') {
        for (let row=0;row<5;row++) for(let col=0;col<8;col++){ctx.fillStyle=((row+col+Math.floor(s.tick*1.5))%3===0)?'#7F1D1D':'#B45309'; rounded(ctx,90+col*100,70+row*92,82,72,12);ctx.fill();ctx.strokeStyle='#FDE68A55';ctx.stroke();}
      } else if (id === 'rocket-relay') {
        ctx.strokeStyle = palette.accent; ctx.lineWidth = 24; ctx.beginPath(); ctx.moveTo(90,100);ctx.lineTo(W-90,100);ctx.lineTo(W-90,H-100);ctx.lineTo(90,H-100);ctx.stroke();
        ctx.fillStyle='#FDE68A';ctx.font='bold 22px sans-serif';ctx.fillText('RELAY TRACK',W/2-75,H/2);
      } else if (id === 'treasure-train') {
        ctx.fillStyle='#9A3412'; rounded(ctx,60, H/2-50,W-120,100,24);ctx.fill();ctx.strokeStyle='#FACC15';ctx.lineWidth=4;ctx.stroke();
        for(let x=100;x<W-100;x+=150){ctx.fillStyle='#FDE68A';rounded(ctx,x,H/2-34,95,68,12);ctx.fill();ctx.fillStyle='#713F12';ctx.font='bold 18px sans-serif';ctx.fillText('GOLD',x+22,H/2+6);}
      } else if (id === 'skyhook-capture') {
        [[W/2, H/2],[150,110],[810,110],[150,490],[810,490]].forEach(([x,y])=>{ctx.fillStyle=palette.accent;ctx.beginPath();ctx.arc(x,y,26,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#FFFFFF';ctx.lineWidth=3;ctx.stroke();});
        ctx.fillStyle='#FDE047';ctx.font='bold 20px sans-serif';ctx.fillText('SKY FLAG',W/2-48,H/2-42);
      } else if (id === 'crystal-heist' || id === 'portal-panic' || id === 'cannon-clash') {
        ctx.fillStyle=palette.accent;ctx.shadowColor=palette.accent;ctx.shadowBlur=24;
        if(id==='portal-panic'){ctx.beginPath();ctx.ellipse(s.object.x,s.object.y,44,64,s.tick,0,Math.PI*2);ctx.strokeStyle=palette.glow;ctx.lineWidth=10;ctx.stroke();}
        else if(id==='cannon-clash'){ctx.beginPath();ctx.arc(s.object.x,s.object.y,24,0,Math.PI*2);ctx.fill();}
        else {ctx.beginPath();ctx.moveTo(s.object.x,s.object.y-28);ctx.lineTo(s.object.x+25,s.object.y);ctx.lineTo(s.object.x,s.object.y+28);ctx.lineTo(s.object.x-25,s.object.y);ctx.closePath();ctx.fill();}
        ctx.shadowBlur=0;
      } else if (id === 'shadow-tag') {
        ctx.fillStyle=palette.glow;ctx.font='bold 22px sans-serif';ctx.fillText('HUNTER ROTATION',W/2-100,55);
      }
      s.players.forEach((p,i)=>{
        if(!p.alive)return;
        const color=PLAYER_SLOTS[i].hex;
        ctx.save();ctx.shadowColor=color;ctx.shadowBlur=28;
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(p.x,p.y,27,0,Math.PI*2);ctx.fill();
        ctx.shadowBlur=0;ctx.strokeStyle='#FFFFFF';ctx.lineWidth=4;ctx.stroke();
        ctx.fillStyle='#07111F';ctx.font='bold 19px sans-serif';ctx.textAlign='center';ctx.fillText('P'+(i+1),p.x,p.y+7);
        ctx.restore();
        if(id==='shadow-tag' && i===s.hunter){ctx.strokeStyle='#FDE047';ctx.lineWidth=5;ctx.beginPath();ctx.arc(p.x,p.y,39,0,Math.PI*2);ctx.stroke();}
      });
      ctx.fillStyle='#FFFFFF';ctx.font='bold 18px sans-serif';ctx.textAlign='left';
      ctx.fillText(TITLES[id],36,52);ctx.textAlign='right';ctx.fillText(Math.ceil(s.timer)+'s',W-36,52);
      s.players.forEach((p,i)=>{ctx.fillStyle=PLAYER_SLOTS[i].hex;ctx.textAlign='left';ctx.font='bold 17px sans-serif';ctx.fillText('P'+(i+1)+'  '+Math.floor(p.score),38+i*150,H-30);});
      if(now-hudAt>500){hudAt=now;setHud({time:Math.ceil(s.timer),message:id==='shadow-tag'?'Hunter: P'+(s.hunter+1):OBJECTIVES[id]});}
      if(!result) raf=requestAnimationFrame(draw);
    };
    raf=requestAnimationFrame(draw);
    return ()=>cancelAnimationFrame(raf);
  }, [id, palette, playerCount, simulationPlayerCount, soloVsAi, paused, result, seed, finish, random]);

  const reset = () => {
    stateRef.current = makeState(simulationPlayerCount);
    rngRef.current = id.split('').reduce((value, char) => Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0, 2166136261) ^ (seed + 1);
    inputsRef.current = {};
    setResult(null); setPaused(false); setSeed((v)=>v+1);
  };
  const fireKey = (key: string, phase: 'down'|'up') => {
    const event = new KeyboardEvent(phase === 'down' ? 'keydown' : 'keyup', { key, bubbles: true });
    window.dispatchEvent(event);
  };
  const move = (slot: number, dx: number, dy: number, phase: 'down'|'up') => {
    const keys = slot===1?['w','a','s','d']:slot===2?['ArrowUp','ArrowLeft','ArrowDown','ArrowRight']:slot===3?['i','j','k','l']:['t','f','g','h'];
    const index = dx===0?(dy<0?0:2):(dx<0?1:3);
    fireKey(keys[index],phase);
  };
  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col bg-[#070B16] text-white">
      <GameTopBar title={TITLES[id]} subtitle={OBJECTIVES[id]} soundEnabled={soundEnabled} isPaused={paused}
        onToggleSound={onToggleSound} onTogglePause={()=>setPaused(v=>!v)} onRestart={reset} onExit={onExitLobby}
        centerHud={<span className="rounded-lg border border-white/15 bg-black/30 px-3 py-1 text-xs font-bold text-cyan-100">{hud.time}s · {hud.message}</span>} />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-3 px-2 py-3">
        <div className="overflow-hidden rounded-2xl border border-white/15 shadow-[0_20px_70px_rgba(0,0,0,.55)]">
          <canvas ref={canvasRef} width={W} height={H} className="hidden" aria-hidden="true" /><Ultimate3DArena gameId={id} palette={palette} getSnapshot={getArenaSnapshot} />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {activeSlots.map((slotId)=>{
            const slot=PLAYER_SLOTS[slotId-1];
            return <div key={slotId} className="rounded-xl border border-white/15 bg-white/5 p-2">
              <div className="mb-1 text-center text-xs font-extrabold" style={{color:slot.hex}}>P{slotId} CONTROLS</div>
              <div className="grid grid-cols-3 gap-1">
                <span/>
                <button aria-label={`P${slotId} up`} onPointerDown={()=>move(slotId,0,-1,'down')} onPointerUp={()=>move(slotId,0,-1,'up')} onPointerLeave={()=>move(slotId,0,-1,'up')} className="min-h-9 rounded-lg bg-white/10 font-bold">↑</button><span/>
                <button aria-label={`P${slotId} left`} onPointerDown={()=>move(slotId,-1,0,'down')} onPointerUp={()=>move(slotId,-1,0,'up')} onPointerLeave={()=>move(slotId,-1,0,'up')} className="min-h-9 rounded-lg bg-white/10 font-bold">←</button>
                <button aria-label={`P${slotId} action`} onPointerDown={()=>fireKey(ACTION_KEYS[slotId],'down')} onPointerUp={()=>fireKey(ACTION_KEYS[slotId],'up')} className="min-h-9 rounded-lg font-extrabold text-slate-950" style={{background:slot.hex}}>ACT</button>
                <button aria-label={`P${slotId} right`} onPointerDown={()=>move(slotId,1,0,'down')} onPointerUp={()=>move(slotId,1,0,'up')} onPointerLeave={()=>move(slotId,1,0,'up')} className="min-h-9 rounded-lg bg-white/10 font-bold">→</button>
                <span/>
                <button aria-label={`P${slotId} down`} onPointerDown={()=>move(slotId,0,1,'down')} onPointerUp={()=>move(slotId,0,1,'up')} onPointerLeave={()=>move(slotId,0,1,'up')} className="min-h-9 rounded-lg bg-white/10 font-bold">↓</button><span/>
              </div>
            </div>;
          })}
        </div>
      </main>
      {paused && <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70 p-5"><div className="rounded-2xl border border-white/20 bg-[#10182B] p-7 text-center"><h2 className="text-2xl font-black">PAUSED</h2><button onClick={()=>setPaused(false)} className="mt-4 rounded-xl bg-cyan-400 px-8 py-3 font-black text-slate-950">RESUME</button></div></div>}
      {result && <GameResultOverlay gameTitle={TITLES[id]} result={result} onPlayAgain={reset} onSurpriseNext={onSurpriseNextGame} onBackToLobby={onExitLobby}/>}
    </div>
  );
};
