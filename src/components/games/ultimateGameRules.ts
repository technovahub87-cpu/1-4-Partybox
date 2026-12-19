export const ULTIMATE_GAME_IDS = [
  'crystal-heist','orbital-knockout','neon-goal-rush','lava-bridge-blitz','cannon-clash',
  'shadow-tag','rocket-relay','portal-panic','treasure-train','skyhook-capture',
] as const;
export type UltimateGameId = typeof ULTIMATE_GAME_IDS[number];
export type ArenaPoint = { x:number; y:number };
export type ArenaActor = ArenaPoint & { score:number; alive:boolean; boost:number; facing:number; carrying?:boolean };
export type ArenaInput = { x:number; y:number; action:boolean };
export type ArenaWorld = { width:number; height:number; tick:number; timer:number; object:ArenaPoint; ball:ArenaPoint; ballV?:ArenaPoint; hunter:number; progress:number[] };

export interface UltimateGameSpec {
  title:string; objective:string; action:string; win:string; ai:'collector'|'duelist'|'striker'|'runner'|'hunter'|'courier'|'rider'|'raider'|'interceptor'|'capturer';
  speed:number; acceleration:number; drag:number; collisionRadius:number; actionCooldown:number;
}
export const ULTIMATE_GAME_SPECS: Record<UltimateGameId,UltimateGameSpec> = {
 'crystal-heist':{title:'Crystal Heist',objective:'Collect crystals and bank them at your vault.',action:'Vault dash: burst toward the vault while carrying a crystal.',win:'Most banked crystals when the vault timer ends.',ai:'collector',speed:190,acceleration:720,drag:5.8,collisionRadius:26,actionCooldown:1.1},
 'orbital-knockout':{title:'Orbital Knockout',objective:'Shove rivals off the shrinking orbital platform.',action:'Impact pulse: knock a nearby rival outward.',win:'Last player alive; survival breaks ties.',ai:'duelist',speed:215,acceleration:820,drag:4.1,collisionRadius:28,actionCooldown:1.25},
 'neon-goal-rush':{title:'Neon Goal Rush',objective:'Work as a team to drive the energy ball into the opposing goal.',action:'Charged kick: impart directional force to the ball.',win:'Most team goals at full time.',ai:'striker',speed:205,acceleration:760,drag:4.8,collisionRadius:25,actionCooldown:.7},
 'lava-bridge-blitz':{title:'Lava Bridge Blitz',objective:'Cross the bridge by timing safe tiles and avoiding collapsing ones.',action:'Precision leap: jump the next tile section.',win:'First to finish; otherwise farthest bridge progress.',ai:'runner',speed:220,acceleration:900,drag:4.4,collisionRadius:24,actionCooldown:1},
 'cannon-clash':{title:'Cannon Clash',objective:'Aim at opponents and land cannon hits to score.',action:'Fire cannon: launch a projectile toward the aimed direction.',win:'Most direct hits when time expires.',ai:'duelist',speed:175,acceleration:680,drag:5.2,collisionRadius:29,actionCooldown:1.4},
 'shadow-tag':{title:'Shadow Tag',objective:'Hunters tag runners; runners survive and score until roles rotate.',action:'Tag burst: short lunge toward a nearby runner.',win:'Highest survival and tag score.',ai:'hunter',speed:225,acceleration:940,drag:4.2,collisionRadius:24,actionCooldown:.9},
 'rocket-relay':{title:'Rocket Relay',objective:'Sprint through checkpoints and boost your two-player team.',action:'Rocket boost: accelerate along the next checkpoint lane.',win:'First team to complete the relay.',ai:'courier',speed:215,acceleration:880,drag:4.6,collisionRadius:24,actionCooldown:1.5},
 'portal-panic':{title:'Portal Panic',objective:'Use paired rifts to collect moving energy shards.',action:'Rift blink: teleport to the linked portal.',win:'Most shards collected before the rift closes.',ai:'rider',speed:205,acceleration:800,drag:4.8,collisionRadius:24,actionCooldown:1.2},
 'treasure-train':{title:'Treasure Train',objective:'Intercept the moving train and grab its exposed treasure.',action:'Boarding dash: lunge toward the nearest train car.',win:'Most treasure collected before the train leaves.',ai:'raider',speed:200,acceleration:780,drag:4.9,collisionRadius:25,actionCooldown:1},
 'skyhook-capture':{title:'Skyhook Capture',objective:'Grapple between sky platforms and hold the flag zone.',action:'Skyhook: pull toward the flag or next platform.',win:'Longest flag control; captures break ties.',ai:'capturer',speed:210,acceleration:850,drag:4.5,collisionRadius:25,actionCooldown:1.1},
};

const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const normalize=(x:number,y:number)=>{const m=Math.hypot(x,y)||1;return {x:x/m,y:y/m};};
export function chooseUltimateAIInput(gameId:UltimateGameId, self:ArenaActor, players:ArenaActor[], world:ArenaWorld, random:()=>number):ArenaInput {
 const spec=ULTIMATE_GAME_SPECS[gameId];
 const rival=players.filter(p=>p!==self&&p.alive).sort((a,b)=>Math.hypot(a.x-self.x,a.y-self.y)-Math.hypot(b.x-self.x,b.y-self.y))[0];
 let target:ArenaPoint={x:self.x,y:self.y};
 switch(spec.ai){
  case 'collector': target=self.carrying ? ([{x:140,y:150},{x:820,y:450},{x:820,y:150},{x:140,y:450}][players.indexOf(self)] ?? {x:140,y:150}) : world.object; break;
  case 'raider': target=world.object; break;
  case 'striker': target={x:world.ball.x,y:world.ball.y}; break;
  case 'runner': target={x:world.width-65,y:65}; break;
  case 'courier': { const route=[{x:world.width-90,y:100},{x:world.width-90,y:world.height-100},{x:90,y:world.height-100},{x:90,y:100}]; target=route[Math.min(3,Math.floor((world.progress[players.indexOf(self)]??0)/25))]; break; }
  case 'capturer': target={x:world.width/2,y:world.height/2}; break;
  case 'hunter': target=(players.indexOf(self)===world.hunter)?(rival??world.object):(rival??world.object); break;
  case 'duelist': target=rival??world.object; break;
  case 'rider': target=world.object; break;
 }
 // Runners evade the current hunter; hunter AI pursues the closest living runner.
 if(gameId==='shadow-tag' && players.indexOf(self)!==world.hunter && rival){
   const dx=self.x-rival.x,dy=self.y-rival.y,d=Math.hypot(dx,dy)||1;
   target={x:clamp(self.x+dx/d*190,55,world.width-55),y:clamp(self.y+dy/d*150,65,world.height-65)};
 }
 const dx=target.x-self.x,dy=target.y-self.y,distance=Math.hypot(dx,dy);
 const desired=normalize(dx,dy);
 const precision=gameId==='lava-bridge-blitz'?0.72:gameId==='cannon-clash'?0.9:1;
 const wobble=(random()-.5)*.12;
 const action=distance< (gameId==='cannon-clash'?330:gameId==='shadow-tag'?100:85) && random()<.035;
 return {x:clamp(desired.x*precision+wobble,-1,1),y:clamp(desired.y*precision-wobble,-1,1),action};
}
export function resolveUltimateMovement(gameId:UltimateGameId, actor:ArenaActor, input:ArenaInput, dt:number, world:ArenaWorld):void {
 const spec=ULTIMATE_GAME_SPECS[gameId];
 const len=Math.hypot(input.x,input.y)||1;
 const ix=len>1?input.x/len:input.x, iy=len>1?input.y/len:input.y;
 const boost=actor.boost>0?1.55:1;
 const accel=spec.acceleration*boost;
 // Acceleration + exponential drag gives consistent, frame-rate-independent arcade movement.
 const currentX=(actor as ArenaActor & {vx?:number}).vx??0;
 const currentY=(actor as ArenaActor & {vy?:number}).vy??0;
 const velocity=(actor as ArenaActor & {vx?:number;vy?:number});
 velocity.vx=(currentX+ix*accel*dt)*Math.exp(-spec.drag*dt);
 velocity.vy=(currentY+iy*accel*dt)*Math.exp(-spec.drag*dt);
 const maxSpeed=spec.speed*boost, speed=Math.hypot(velocity.vx,velocity.vy);
 if(speed>maxSpeed){velocity.vx=velocity.vx!/speed*maxSpeed;velocity.vy=velocity.vy!/speed*maxSpeed;}
 actor.x=clamp(actor.x+velocity.vx!*dt,45,world.width-45);
 actor.y=clamp(actor.y+velocity.vy!*dt,65,world.height-55);
 if(Math.abs(velocity.vx!)>2) actor.facing=velocity.vx!>0?1:-1;
 actor.boost=Math.max(0,actor.boost-dt);
}
export function resolveActorCollision(a:ArenaActor,b:ArenaActor,radius:number):boolean {
 if(!a.alive||!b.alive)return false;
 const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),min=radius*2;
 if(d>=min||d===0)return false;
 const nx=dx/d,ny=dy/d,overlap=(min-d)/2;
 a.x-=nx*overlap;a.y-=ny*overlap;b.x+=nx*overlap;b.y+=ny*overlap;
 const av=a as ArenaActor & {vx?:number;vy?:number},bv=b as ArenaActor & {vx?:number;vy?:number};
 const impulse=gameCollisionImpulse(a,b);
 av.vx=(av.vx??0)-nx*impulse;av.vy=(av.vy??0)-ny*impulse;
 bv.vx=(bv.vx??0)+nx*impulse;bv.vy=(bv.vy??0)+ny*impulse;
 return true;
}
function gameCollisionImpulse(a:ArenaActor,b:ArenaActor){return 48+Math.min(45,Math.abs((a as any).vx??0)*.12+Math.abs((b as any).vx??0)*.12);}
export function validateUltimateGameCatalog(ids:readonly string[]):string[] {
 const errors:string[]=[];
 for(const id of ULTIMATE_GAME_IDS){if(!ids.includes(id))errors.push('Missing game: '+id);if(!ULTIMATE_GAME_SPECS[id])errors.push('Missing mechanics: '+id);}
 return errors;
}

export interface UltimateActionResult { hit:boolean; event:'collect'|'knockback'|'kick'|'leap'|'cannon'|'tag'|'boost'|'rift'|'loot'|'hook'|'miss'; }
export function applyUltimateAction(gameId:UltimateGameId, actor:ArenaActor, players:ArenaActor[], world:ArenaWorld, actorIndex:number, random:()=>number):UltimateActionResult {
 const nearest=players.map((p,i)=>({p,i,d:Math.hypot(p.x-actor.x,p.y-actor.y)})).filter(x=>x.i!==actorIndex&&x.p.alive).sort((a,b)=>a.d-b.d)[0];
 const relocate=()=>{world.object.x=70+random()*(world.width-140);world.object.y=85+random()*(world.height-170);};
 switch(gameId){
  case 'crystal-heist':{
   const vault=[{x:140,y:150},{x:820,y:450},{x:820,y:150},{x:140,y:450}][actorIndex] ?? {x:140,y:150};
   if(actor.carrying && Math.hypot(actor.x-vault.x,actor.y-vault.y)<105){actor.carrying=false;actor.score+=5;return {hit:true,event:'collect'};}
   if(!actor.carrying && Math.hypot(actor.x-world.object.x,actor.y-world.object.y)<105){actor.carrying=true;relocate();return {hit:true,event:'collect'};}
   actor.boost=.8;return {hit:false,event:'miss'};
  }
  case 'orbital-knockout':
   if(nearest&&nearest.d<175){const dx=nearest.p.x-actor.x,dy=nearest.p.y-actor.y,d=Math.hypot(dx,dy)||1;nearest.p.x=clamp(nearest.p.x+dx/d*125,45,world.width-45);nearest.p.y=clamp(nearest.p.y+dy/d*105,65,world.height-55);nearest.p.boost=1.1;actor.score+=2;return {hit:true,event:'knockback'};}
   actor.boost=.55;return {hit:false,event:'miss'};
  case 'neon-goal-rush':{
   const dx=world.ball.x-actor.x,dy=world.ball.y-actor.y,d=Math.hypot(dx,dy)||1;
   if(d<190){const velocity=world.ballV??{x:0,y:0};velocity.x+=dx/d*250;velocity.y+=dy/d*180;world.ballV=velocity;return {hit:true,event:'kick'};}
   return {hit:false,event:'miss'};
  }
  case 'lava-bridge-blitz':{
   const lane=Math.floor(actor.x/95),row=Math.floor(actor.y/85),phase=Math.floor(world.tick*1.5);
   const safe=((lane*7+row*11+phase*3)%5)!==0;
   actor.y=clamp(actor.y-105,65,world.height-55);
   if(safe){actor.score+=2;world.progress[actorIndex]=Math.min(100,world.progress[actorIndex]+16);return {hit:true,event:'leap'};}
   actor.y=clamp(actor.y+170,65,world.height-55);world.progress[actorIndex]=Math.max(0,world.progress[actorIndex]-4);return {hit:false,event:'miss'};
  }
  case 'cannon-clash':
   if(nearest&&nearest.d<360){const dx=nearest.p.x-actor.x,dy=nearest.p.y-actor.y,d=Math.hypot(dx,dy)||1;nearest.p.x=clamp(nearest.p.x+dx/d*75,45,world.width-45);nearest.p.y=clamp(nearest.p.y+dy/d*75,65,world.height-55);nearest.p.boost=.7;actor.score+=3;return {hit:true,event:'cannon'};}
   return {hit:false,event:'miss'};
  case 'shadow-tag':
   if(actorIndex===world.hunter&&nearest&&nearest.d<145){nearest.p.alive=false;actor.score+=4;return {hit:true,event:'tag'};}
   actor.boost=.8;return {hit:false,event:'miss'};
  case 'rocket-relay':
   actor.boost=1.8;world.progress[actorIndex]=Math.min(100,world.progress[actorIndex]+18);return {hit:true,event:'boost'};
  case 'portal-panic':
   actor.x=actor.x<world.width/2?world.width-90:90;actor.y=clamp(world.height-actor.y,65,world.height-55);actor.score+=1;return {hit:true,event:'rift'};
  case 'treasure-train':
   if(Math.hypot(actor.x-world.object.x,actor.y-world.object.y)<170){actor.score+=3;relocate();actor.boost=.65;return {hit:true,event:'loot'};}
   actor.boost=.7;return {hit:false,event:'miss'};
  case 'skyhook-capture':{
   const dx=world.width/2-actor.x,dy=world.height/2-actor.y,d=Math.hypot(dx,dy)||1;
   actor.x=clamp(actor.x+dx/d*125,45,world.width-45);actor.y=clamp(actor.y+dy/d*100,65,world.height-55);
   actor.score+=1;return {hit:true,event:'hook'};
  }
 }
}
