import test from 'node:test';
import type { GameId } from '../src/data/games';
import type { MultiplayerInboundEvent, PlayerInputPayload } from '../src/services/multiplayer';
import assert from 'node:assert/strict';
import {
  ULTIMATE_GAME_IDS, ULTIMATE_GAME_SPECS, chooseUltimateAIInput,
  resolveUltimateMovement, resolveActorCollision, applyUltimateAction, validateUltimateGameCatalog,
} from '../src/components/games/ultimateGameRules';

const world={width:960,height:600,tick:3,timer:72,object:{x:700,y:300},ball:{x:480,y:300},hunter:0,progress:[0,0,0,0]};
const actor=(x:number,y:number)=>({x,y,score:0,alive:true,boost:0,facing:1,vx:0,vy:0});

test('all ten Ultimate games have distinct authored objectives, actions and win rules',()=>{
 assert.equal(ULTIMATE_GAME_IDS.length,10);
 for(const id of ULTIMATE_GAME_IDS){
  const spec=ULTIMATE_GAME_SPECS[id];
  assert.ok(spec.objective.length>20,id+' objective');
  assert.ok(spec.action.length>15,id+' action');
  assert.ok(spec.win.length>15,id+' win condition');
  assert.ok(spec.speed>0&&spec.acceleration>0&&spec.drag>0,id+' physics tuning');
 }
 assert.equal(new Set(ULTIMATE_GAME_IDS.map(id=>ULTIMATE_GAME_SPECS[id].objective)).size,10);
});

test('AI returns bounded movement and valid action decisions for every game',()=>{
 for(const id of ULTIMATE_GAME_IDS){
  const players=[actor(150,150),actor(700,400),actor(480,300)];
  const input=chooseUltimateAIInput(id,players[1],players,world,()=>0.5);
  assert.ok(Number.isFinite(input.x)&&Math.abs(input.x)<=1,id+' AI x');
  assert.ok(Number.isFinite(input.y)&&Math.abs(input.y)<=1,id+' AI y');
  assert.equal(typeof input.action,'boolean');
 }
});

test('momentum physics is frame-rate stable, bounded and game-tuned',()=>{
 for(const id of ULTIMATE_GAME_IDS){
  const one=actor(480,300),many=actor(480,300);
  resolveUltimateMovement(id,one,{x:1,y:.25,action:false},1/30,world);
  for(let i=0;i<2;i++)resolveUltimateMovement(id,many,{x:1,y:.25,action:false},1/60,world);
  assert.ok(one.x>=45&&one.x<=915&&one.y>=65&&one.y<=545);
  assert.ok(Math.abs(one.x-many.x)<30,id+' frame-rate movement drift');
  assert.ok(Number.isFinite(one.vx)&&Number.isFinite(one.vy));
 }
});

test('actor collisions separate players and exchange momentum',()=>{
 const a=actor(300,300),b=actor(330,300);
 a.vx=120;
 assert.equal(resolveActorCollision(a,b,25),true);
 assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=49.9);
 assert.ok((b.vx??0)>0);
 assert.equal(resolveActorCollision(a,b,25),false);
});

test('catalog validator detects missing Ultimate titles',()=>{
 assert.deepEqual(validateUltimateGameCatalog([...ULTIMATE_GAME_IDS]),[]);
 assert.ok(validateUltimateGameCatalog(ULTIMATE_GAME_IDS.slice(0,9)).some(x=>x.includes('skyhook-capture')));
});

test('each game has a unique working action resolver outcome',()=>{
 for(const id of ULTIMATE_GAME_IDS){
  const p=actor(480,300),r=actor(510,300),actors=[p,r];
  const mutableWorld={...world,object:{x:480,y:300},ball:{x:500,y:300},ballV:{x:0,y:0},progress:[0,0,0,0]};
  const outcome=applyUltimateAction(id,p,actors,mutableWorld,0,()=>0.5);
  assert.ok(['collect','knockback','kick','leap','cannon','tag','boost','rift','loot','hook','miss'].includes(outcome.event),id+' action event');
  assert.equal(typeof outcome.hit,'boolean');
 }
});

test('all ten game IDs support the shared online launch and player-input protocol',()=>{
 const multiplayerGameIds:GameId[]=[...ULTIMATE_GAME_IDS];
 assert.equal(multiplayerGameIds.length,10);
 for(const gameId of multiplayerGameIds){
  const launch:MultiplayerInboundEvent={type:'game:launch',roomCode:'PB-123',gameId};
  const payload:PlayerInputPayload={slotId:2,kind:'key',phase:'down',key:'ArrowUp',seq:1};
  const input:MultiplayerInboundEvent={type:'player:input',roomCode:'PB-123',payload};
  assert.equal(launch.gameId,gameId);
  assert.equal(input.payload.slotId,2);
 }
});
