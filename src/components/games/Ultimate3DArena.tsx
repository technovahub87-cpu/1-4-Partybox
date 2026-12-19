import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

type RunnerSnapshot = { x: number; y: number; score: number; alive: boolean; facing: number };
type Snapshot = { players: RunnerSnapshot[]; object: { x: number; y: number }; ball: { x: number; y: number }; tick: number; hunter: number; progress: number[] };
type Props = { gameId: string; palette: { bg: string; glow: string; accent: string; floor: string }; getSnapshot: () => Snapshot };

const THEMES: Record<string, { floor: string; trim: string; sky: string; accent: string; title: string }> = {
  'crystal-heist': { floor:'#10243f',trim:'#35e8ff',sky:'#061426',accent:'#9c6cff',title:'CRYSTAL VAULT' },
  'orbital-knockout': { floor:'#21153e',trim:'#e879f9',sky:'#100821',accent:'#ff72ba',title:'ORBITAL RING' },
  'neon-goal-rush': { floor:'#103b45',trim:'#40e6ff',sky:'#061b29',accent:'#b7f34b',title:'NEON STADIUM' },
  'lava-bridge-blitz': { floor:'#4b2020',trim:'#ff9b45',sky:'#210b14',accent:'#ffe36c',title:'MAGMA CAUSEWAY' },
  'cannon-clash': { floor:'#392632',trim:'#ffd05a',sky:'#160f1e',accent:'#ff668d',title:'FORTRESS ARENA' },
  'shadow-tag': { floor:'#18253d',trim:'#a78bfa',sky:'#070d1a',accent:'#49c9ff',title:'NIGHTFALL CITADEL' },
  'rocket-relay': { floor:'#123a4b',trim:'#4bdcff',sky:'#061725',accent:'#f879ba',title:'STAR CIRCUIT' },
  'portal-panic': { floor:'#30184b',trim:'#f18cff',sky:'#11071f',accent:'#42eaff',title:'RIFT SANCTUM' },
  'treasure-train': { floor:'#4a321d',trim:'#f8ce4b',sky:'#1d1007',accent:'#ff9145',title:'GILDED EXPRESS' },
  'skyhook-capture': { floor:'#18394d',trim:'#7deaff',sky:'#071827',accent:'#ffa9d7',title:'SKY TEMPLE' },
};

function makeAvatar(color: string) {
  const group = new THREE.Group();
  const main = new THREE.MeshStandardMaterial({ color, metalness:0.42, roughness:0.3 });
  const dark = new THREE.MeshStandardMaterial({ color:'#142238', metalness:0.65, roughness:0.28 });
  const gold = new THREE.MeshStandardMaterial({ color:'#f8d98a', metalness:0.8, roughness:0.2 });
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.28,0); bodyShape.quadraticCurveTo(-0.38,0.48,-0.2,0.86);
  bodyShape.quadraticCurveTo(0,1.08,0.2,0.86); bodyShape.quadraticCurveTo(0.38,0.48,0.28,0); bodyShape.lineTo(-0.28,0);
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape,{depth:0.25,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:0.08,bevelThickness:0.08});
  bodyGeo.translate(0,0,-0.12);
  const body = new THREE.Mesh(bodyGeo,main); body.position.y=0.38; body.castShadow=true; group.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.23,20,16),main); head.position.set(0,1.22,0); head.scale.set(0.9,1.04,0.82); head.castShadow=true; group.add(head);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.145,18,12),dark); visor.scale.set(1.25,0.48,0.7); visor.position.set(0,1.25,0.18); group.add(visor);
  const crest = new THREE.Mesh(new THREE.ConeGeometry(0.13,0.3,5),gold); crest.position.set(0,1.52,-0.02); crest.rotation.z=0.12; group.add(crest);
  for (const side of [-1,1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075,0.35,4,8),dark);
    arm.position.set(side*0.36,0.76,0); arm.rotation.z=side*-0.25; arm.castShadow=true; group.add(arm);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.09,0.28,4,8),dark);
    leg.position.set(side*0.15,0.16,0); leg.castShadow=true; group.add(leg);
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.13,12,10),gold);
    shoulder.position.set(side*0.35,0.9,0); group.add(shoulder);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.48,0.035,8,32),new THREE.MeshBasicMaterial({color,transparent:true,opacity:0.9}));
  ring.rotation.x=Math.PI/2; ring.position.y=0.04; group.add(ring);
  return group;
}

function makeCrystal(color: string) {
  const shape = new THREE.Shape();
  shape.moveTo(0,-0.7); shape.lineTo(0.35,-0.15); shape.lineTo(0.22,0.55); shape.lineTo(0,0.85); shape.lineTo(-0.22,0.55); shape.lineTo(-0.35,-0.15); shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape,{depth:0.22,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:0.06,bevelThickness:0.06});
  const mesh = new THREE.Mesh(geo,new THREE.MeshPhysicalMaterial({color,metalness:0.28,roughness:0.12,transmission:0.12,emissive:color,emissiveIntensity:0.25}));
  mesh.castShadow=true; return mesh;
}

export const Ultimate3DArena: React.FC<Props> = ({gameId,palette,getSnapshot}) => {
  const hostRef=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{
    const host=hostRef.current; if(!host)return;
    const theme=THEMES[gameId] ?? THEMES['crystal-heist'];
    const scene=new THREE.Scene(); scene.background=new THREE.Color(theme.sky); scene.fog=new THREE.Fog(theme.sky,18,42);
    const camera=new THREE.PerspectiveCamera(39,1,0.1,100); camera.position.set(0,17,22); camera.lookAt(0,0,0);
    const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65)); renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.2;
    renderer.domElement.style.display='block'; renderer.domElement.style.width='100%'; renderer.domElement.style.height='100%'; host.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0x9dcfff,0x111322,2.0));
    const key=new THREE.DirectionalLight(0xffe6c0,3.2); key.position.set(-7,14,8); key.castShadow=true; key.shadow.mapSize.set(1024,1024); scene.add(key);
    const rim=new THREE.PointLight(new THREE.Color(theme.trim),34,28); rim.position.set(0,6,-8); scene.add(rim);
    const fill=new THREE.PointLight(new THREE.Color(theme.accent),18,24); fill.position.set(8,4,7); scene.add(fill);
    const floorMat=new THREE.MeshStandardMaterial({color:theme.floor,metalness:0.52,roughness:0.38});
    const floor=new THREE.Mesh(new THREE.CylinderGeometry(13.6,14.2,0.7,96,1,false),floorMat); floor.position.y=-0.52; floor.receiveShadow=true; scene.add(floor);
    const top=new THREE.Mesh(new THREE.CircleGeometry(13.45,96),new THREE.MeshStandardMaterial({color:theme.floor,metalness:0.38,roughness:0.48})); top.rotation.x=-Math.PI/2; top.position.y=-0.15; top.receiveShadow=true; scene.add(top);
    const rimRing=new THREE.Mesh(new THREE.TorusGeometry(13.45,0.18,12,120),new THREE.MeshStandardMaterial({color:theme.trim,metalness:0.82,roughness:0.2,emissive:theme.trim,emissiveIntensity:0.32})); rimRing.rotation.x=Math.PI/2; rimRing.position.y=-0.12; scene.add(rimRing);
    const grid=new THREE.GridHelper(25,28,theme.trim,theme.trim); grid.position.y=-0.13; (grid.material as THREE.Material).transparent=true; (grid.material as THREE.Material).opacity=0.2; scene.add(grid);
    const wallMat=new THREE.MeshStandardMaterial({color:'#18273e',metalness:0.68,roughness:0.3});
    for(let i=0;i<20;i++){
      const a=i/20*Math.PI*2, x=Math.cos(a)*12.7,z=Math.sin(a)*12.7;
      const pillar=new THREE.Mesh(new THREE.CylinderGeometry(0.24,0.42,2.1,6),wallMat); pillar.position.set(x,0.9,z); pillar.castShadow=true; scene.add(pillar);
      const cap=new THREE.Mesh(new THREE.TorusGeometry(0.36,0.07,8,16),new THREE.MeshStandardMaterial({color:theme.trim,emissive:theme.trim,emissiveIntensity:0.3,metalness:0.7})); cap.position.set(x,2,z); scene.add(cap);
    }
    const setPieces: THREE.Object3D[]=[];
    const addCrystal=(x:number,z:number,scale:number,color=theme.trim)=>{const c=makeCrystal(color);c.position.set(x,0.7,z);c.scale.setScalar(scale);scene.add(c);setPieces.push(c);};
    if(gameId==='crystal-heist'){for(let i=0;i<13;i++){const a=i*.48;addCrystal(Math.cos(a)*7,Math.sin(a)*7,0.8+(i%3)*.18,i%2?theme.trim:theme.accent);}}
    if(gameId==='orbital-knockout'||gameId==='skyhook-capture'){
      for(let i=0;i<8;i++){const a=i*Math.PI/4;const p=new THREE.Mesh(new THREE.BoxGeometry(2.6,0.45,2.6),new THREE.MeshStandardMaterial({color:theme.floor,metalness:0.7,roughness:0.24,emissive:theme.trim,emissiveIntensity:0.08}));p.position.set(Math.cos(a)*7,0.2,Math.sin(a)*7);p.rotation.y=a; p.castShadow=true;scene.add(p);}
    }
    if(gameId==='lava-bridge-blitz'||gameId==='rocket-relay'){
      for(let i=0;i<11;i++){const tile=new THREE.Mesh(new THREE.BoxGeometry(1.7,0.32,2.5),new THREE.MeshStandardMaterial({color:i%3===0?'#8e3025':theme.floor,metalness:0.3,roughness:0.4,emissive:i%3===0?'#ff4a12':theme.trim,emissiveIntensity:i%3===0?0.65:0.12}));tile.position.set((i-5)*1.9,0.2,0);tile.castShadow=true;scene.add(tile);setPieces.push(tile);}
    }
    if(gameId==='neon-goal-rush'){
      for(const side of [-1,1]){const goal=new THREE.Mesh(new THREE.TorusGeometry(1.45,0.14,12,48),new THREE.MeshStandardMaterial({color:theme.trim,emissive:theme.trim,emissiveIntensity:0.8,metalness:0.3}));goal.position.set(side*10,1.1,0);goal.rotation.y=Math.PI/2;scene.add(goal);}
      const line=new THREE.Mesh(new THREE.BoxGeometry(0.06,0.02,18),new THREE.MeshBasicMaterial({color:'#e7f7ff'}));line.position.y=0.02;scene.add(line);
    }
    if(gameId==='portal-panic'||gameId==='shadow-tag'){
      for(let i=0;i<3;i++){const portal=new THREE.Mesh(new THREE.TorusGeometry(1.25,0.13,16,64),new THREE.MeshStandardMaterial({color:i%2?theme.trim:theme.accent,emissive:i%2?theme.trim:theme.accent,emissiveIntensity:1.3,metalness:0.25,roughness:0.18}));portal.position.set((i-1)*7,1.65,-3+(i%2)*6);portal.rotation.y=(i-1)*0.4;scene.add(portal);setPieces.push(portal);}
    }
    if(gameId==='cannon-clash'||gameId==='treasure-train'){
      for(let i=0;i<4;i++){const tower=new THREE.Mesh(new THREE.CylinderGeometry(0.72,0.95,2.2,8),wallMat);tower.position.set((i%2?1:-1)*9,0.7,(i<2?-1:1)*7);tower.castShadow=true;scene.add(tower);const crown=new THREE.Mesh(new THREE.ConeGeometry(0.92,1,8),new THREE.MeshStandardMaterial({color:theme.trim,metalness:0.8,roughness:0.22}));crown.position.set(tower.position.x,2.3,tower.position.z);scene.add(crown);}
    }
    if(gameId==='treasure-train'){
      const train=new THREE.Group();for(let i=0;i<4;i++){const car=new THREE.Mesh(new THREE.BoxGeometry(2.8,1.1,1.8),new THREE.MeshStandardMaterial({color:i===0?'#a95c24':'#70401e',metalness:0.68,roughness:0.26}));car.position.x=(i-1.5)*3;car.position.y=.7;train.add(car);const load=new THREE.Mesh(new THREE.DodecahedronGeometry(.62,1),new THREE.MeshStandardMaterial({color:'#ffd65e',metalness:.72,roughness:.18,emissive:'#b77a18',emissiveIntensity:.2}));load.position.set(car.position.x,1.55,0);train.add(load);}train.position.z=-5;scene.add(train);
    }
    const avatars:THREE.Group[]=[];
    const colors=['#38d9ff','#ff668d','#b5f36a','#c69aff'];
    for(let i=0;i<4;i++){const av=makeAvatar(colors[i]);scene.add(av);avatars.push(av);}
    const objective=makeCrystal(theme.accent);objective.scale.setScalar(1.15);objective.position.y=1.25;scene.add(objective);
    const ball=new THREE.Mesh(new THREE.IcosahedronGeometry(.58,2),new THREE.MeshPhysicalMaterial({color:'#f7fbff',metalness:.25,roughness:.16,emissive:theme.trim,emissiveIntensity:.45}));ball.position.y=.72;scene.add(ball);
    const particles:THREE.Mesh[]=[];
    const particleGeo=new THREE.IcosahedronGeometry(.09,0);
    for(let i=0;i<42;i++){const p=new THREE.Mesh(particleGeo,new THREE.MeshBasicMaterial({color:i%2?theme.trim:theme.accent,transparent:true,opacity:.55}));p.userData={phase:i*.73,r:5+(i%7)*.8};scene.add(p);particles.push(p);}
    let raf=0,disposed=false;
    const resize=()=>{const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);};
    const observer=new ResizeObserver(resize);observer.observe(host);resize();
    const clock=new THREE.Clock();
    const render=()=>{if(disposed)return;raf=requestAnimationFrame(render);const t=clock.getElapsedTime();const s=getSnapshot();
      s.players.forEach((p,i)=>{const av=avatars[i];if(!av)return;av.visible=p.alive;av.position.set((p.x-480)/43,0.02,(p.y-300)/34);av.rotation.y=p.facing<0?Math.PI:0;av.position.y=0.02+Math.sin(t*7+i)*0.045;av.rotation.z=Math.sin(t*8+i)*0.035;});
      objective.position.set((s.object.x-480)/43,1.2+Math.sin(t*2.5)*.22,(s.object.y-300)/34);objective.rotation.y=t*.85;objective.rotation.z=Math.sin(t)*.15;
      ball.position.set((s.ball.x-480)/43,.7,(s.ball.y-300)/34);ball.rotation.set(t*.8,t*1.2,t*.3);
      particles.forEach((p,i)=>{const phase=p.userData.phase+t*(.22+i%3*.04),r=p.userData.r;p.position.set(Math.cos(phase)*r,.25+Math.sin(phase*1.8+i)*.75,Math.sin(phase)*r);});
      setPieces.forEach((o,i)=>{o.rotation.y=t*.14+i*.12;});
      camera.position.x=Math.sin(t*.11)*.65;camera.lookAt(0,.1,0);renderer.render(scene,camera);
    };
    render();
    return ()=>{disposed=true;cancelAnimationFrame(raf);observer.disconnect();scene.traverse(o=>{const m=o as THREE.Mesh;if(m.geometry)m.geometry.dispose();if(m.material){if(Array.isArray(m.material))m.material.forEach(x=>x.dispose());else m.material.dispose();}});renderer.dispose();renderer.domElement.remove();};
  },[gameId,palette,getSnapshot]);
  return <div ref={hostRef} role="img" aria-label={`${gameId} live 3D arena`} className="relative h-[min(62dvh,560px)] min-h-[280px] w-full overflow-hidden bg-[#07111f]"><div className="pointer-events-none absolute left-3 top-3 z-10 rounded-lg border border-white/15 bg-slate-950/65 px-3 py-1.5 text-[10px] font-black tracking-[.22em] text-cyan-100">{THEMES[gameId]?.title ?? '3D ARENA'}</div><div className="pointer-events-none absolute bottom-3 right-3 z-10 rounded-lg border border-white/15 bg-slate-950/60 px-2 py-1 text-[9px] font-bold tracking-widest text-white/60">LIVE 3D · REAL-TIME</div></div>;
};
