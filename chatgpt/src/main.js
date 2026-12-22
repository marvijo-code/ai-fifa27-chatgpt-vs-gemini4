import * as THREE from 'three';

const canvas = document.querySelector('#game-canvas');
const scene = new THREE.Scene();
scene.background = new THREE.Color('#07131c');
scene.fog = new THREE.FogExp2('#0b2029', 0.0038);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
const camera = new THREE.PerspectiveCamera(42, 1, .1, 500);
camera.position.set(73, 71, 94);
camera.lookAt(0, 0, 0);

const pitch = { length: 104, width: 66, halfL: 52, halfW: 33 };
const mat = (color, roughness = .8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const materials = {
  grass: mat('#287943'), stripeA: mat('#347f48'), stripeB: mat('#2d7542'), line: mat('#f2f5e9', .65),
  stand: mat('#172a32'), standDark: mat('#102027'), steel: mat('#344c54', .42, .55), net: new THREE.MeshBasicMaterial({ color: '#cfe4e2', transparent: true, opacity: .31 }),
  ball: mat('#f4f3dc', .32), skin: mat('#c47f52'), dark: mat('#10191d'),
};
scene.add(new THREE.HemisphereLight('#b8e2ff', '#183629', 1.55));
const ambient = new THREE.AmbientLight('#d5edff', .28); scene.add(ambient);
const moon = new THREE.DirectionalLight('#c5e4ff', 1.15); moon.position.set(-42, 75, 36); moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048); moon.shadow.camera.left = -80; moon.shadow.camera.right = 80; moon.shadow.camera.top = 75; moon.shadow.camera.bottom = -75; scene.add(moon);

const box = (w, h, d, material, x, y, z, parent = scene) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
const cylinder = (r1, r2, h, material, x, y, z, parent = scene, sides = 10) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, sides), material); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
const lineBetween = (a, b, material, radius = .05, parent = scene) => { const d = new THREE.Vector3().subVectors(b, a); const o = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, d.length(), 6), material); o.position.copy(a).add(b).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); parent.add(o); return o; };

function addPitch() {
  box(113, .5, 77, mat('#101c21'), 0, -.38, 0);
  const turf=document.createElement('canvas');turf.width=512;turf.height=512;const turfCtx=turf.getContext('2d');turfCtx.fillStyle='#2d7942';turfCtx.fillRect(0,0,512,512);for(let i=0;i<4200;i++){turfCtx.fillStyle=i%2?'rgba(200,235,167,.055)':'rgba(2,35,18,.06)';const x=Math.random()*512,y=Math.random()*512;turfCtx.fillRect(x,y,1+Math.random()*2,1+Math.random()*5);}const turfTexture=new THREE.CanvasTexture(turf);turfTexture.wrapS=turfTexture.wrapT=THREE.RepeatWrapping;turfTexture.repeat.set(7,5);turfTexture.colorSpace=THREE.SRGBColorSpace;materials.grass.map=turfTexture;materials.grass.needsUpdate=true;
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(pitch.length, pitch.width), materials.grass); grass.rotation.x = -Math.PI / 2; grass.position.y = -.1; grass.receiveShadow = true; scene.add(grass);
  const stripeGroup = new THREE.Group(); scene.add(stripeGroup);
  for (let i = 0; i < 13; i++) { const stripe = new THREE.Mesh(new THREE.PlaneGeometry(pitch.length / 13, pitch.width), i % 2 ? materials.stripeA : materials.stripeB); stripe.rotation.x = -Math.PI / 2; stripe.position.set(-pitch.halfL + (i + .5) * pitch.length / 13, -.086, 0); stripeGroup.add(stripe); }
  const lineMat = new THREE.MeshBasicMaterial({ color: '#f4f7ed' });
  const path = (points, closed = false) => { const pts = points.map(([x,z]) => new THREE.Vector3(x, .012, z)); if (closed) pts.push(pts[0].clone()); const geo = new THREE.BufferGeometry().setFromPoints(pts); const m = new THREE.Line(geo, lineMat); scene.add(m); };
  path([[-52,-33],[52,-33],[52,33],[-52,33]], true); path([[0,-33],[0,33]]);
  for (const s of [-1,1]) { const edge = s * 52; path([[edge,-20.16],[edge - s * 16.5,-20.16],[edge - s * 16.5,20.16],[edge,20.16]], true); path([[edge,-9.16],[edge - s * 5.5,-9.16],[edge - s * 5.5,9.16],[edge,9.16]], true); const spot = new THREE.Mesh(new THREE.CircleGeometry(.22, 16), lineMat); spot.rotation.x = -Math.PI / 2; spot.position.set(edge - s * 11, .02, 0); scene.add(spot); }
  const circle = (radius, x, z, start = 0, end = Math.PI * 2) => { const pts = []; for (let i=0;i<=64;i++){ const a=start+(end-start)*i/64; pts.push([x+Math.cos(a)*radius,z+Math.sin(a)*radius]); } path(pts); };
  circle(9.15, 0, 0); circle(.22, 0, 0);
  for (const s of [-1,1]) circle(9.15, s*41, 0, -Math.PI/2, Math.PI/2);
  for (const x of [-52,52]) for (const z of [-33,33]) circle(1.15, x, z, x<0?0:Math.PI/2, x<0?Math.PI/2:Math.PI);
  // Crisp corner arc geometry, penalty arcs, and penalty spots complete the broadcast markings.
  for (const s of [-1,1]) { const spot = new THREE.Mesh(new THREE.CircleGeometry(.2, 14), lineMat); spot.rotation.x=-Math.PI/2; spot.position.set(s*41,.018,0); scene.add(spot); }
  return true;
}

function addGoal(side) {
  const x = side * 52, back = side * 55.1, post = mat('#f4f5e9', .3, .2), group = new THREE.Group(); scene.add(group);
  const leftZ = -3.66, rightZ = 3.66, h = 2.45;
  cylinder(.11,.11,h,post,x,h/2,leftZ,group,12); cylinder(.11,.11,h,post,x,h/2,rightZ,group,12);
  box(.12,.12,7.4,post,x,h,0,group);
  // Visible net grid, with a shallow rear cage.
  const netMat = materials.net;
  for(let j=0;j<=10;j++){ const z=leftZ+(rightZ-leftZ)*j/10; lineBetween(new THREE.Vector3(x,.12,z),new THREE.Vector3(back,.12,z),netMat,.018,group); lineBetween(new THREE.Vector3(x,h,z),new THREE.Vector3(back,h*.83,z),netMat,.018,group); lineBetween(new THREE.Vector3(back,.12,z),new THREE.Vector3(back,h*.83,z),netMat,.018,group); }
  for(let j=0;j<=7;j++){ const y=.12+(h*.83-.12)*j/7; lineBetween(new THREE.Vector3(x,y,leftZ),new THREE.Vector3(x,y,rightZ),netMat,.018,group); lineBetween(new THREE.Vector3(x,y,leftZ),new THREE.Vector3(back,y,leftZ),netMat,.018,group); lineBetween(new THREE.Vector3(x,y,rightZ),new THREE.Vector3(back,y,rightZ),netMat,.018,group); }
  return group;
}

function addStadium() {
  let stands=0, floodlights=0;
  // Four tiers on each side, broken into end and sideline seating blocks.
  for (const zSide of [-1,1]) { for(let tier=0;tier<4;tier++){ const y=2.4+tier*1.8, depth=7.5, z=zSide*(40+tier*3.5); box(120+tier*4,1.25,depth, tier%2?materials.stand:materials.standDark,0,y,z); stands++; } }
  for (const xSide of [-1,1]) { for(let tier=0;tier<4;tier++){ const y=2.4+tier*1.8, x=xSide*(60+tier*3.5); box(7.5,1.25,75+tier*6,tier%2?materials.stand:materials.standDark,x,y,0); stands++; } }
  // Individual colored crowd heads are instanced to keep the crowd detailed and light.
  const crowdGeo=new THREE.SphereGeometry(.19,6,5), colors=['#e5e9d5','#e34f48','#499be5','#e7b64d','#8ed66d','#9c82d9'];
  for (const [axis,sign] of [['z',-1],['z',1],['x',-1],['x',1]]) { const count=axis==='z'?440:260; const mesh=new THREE.InstancedMesh(crowdGeo,new THREE.MeshStandardMaterial({color:'#ffffff',roughness:.9}),count); const dummy=new THREE.Object3D(); const color=new THREE.Color(); for(let i=0;i<count;i++){ const u=Math.random(), tier=1+Math.floor(Math.random()*4); if(axis==='z') dummy.position.set((u-.5)*118,3+Math.random()*5,sign*(39+tier*3.45)); else dummy.position.set(sign*(59+tier*3.45),3+Math.random()*5,(u-.5)*72); dummy.scale.setScalar(.65+Math.random()*.55); dummy.updateMatrix(); mesh.setMatrixAt(i,dummy.matrix); mesh.setColorAt(i,color.set(colors[Math.floor(Math.random()*colors.length)])); } scene.add(mesh);crowdMeshes.push(mesh); }
  // Perimeter LED boards.
  for(const z of [-34.7,34.7]) { box(105,.72,.5,mat('#102e37',.4,.4),0,.45,z); for(let i=0;i<13;i++) box(7.8,.57,.56,mat(i%3===0?'#b6ee54':i%3===1?'#3a9dc5':'#e8eef0',.4,.2),-48+i*8,.45,z); }
  for(const x of [-53.8,53.8]) box(.5,.72,62,mat('#13303a',.45,.25),x,.45,0);
  // Corner flag posts and fabric.
  const flagMat=mat('#f2f3e8',.4), flagBlue=mat('#42a4ff',.5), flagRed=mat('#ff5966',.5);
  for(const [x,z] of [[-51,-32],[51,-32],[-51,32],[51,32]]){ cylinder(.045,.045,2.4,flagMat,x,1.2,z); const f=new THREE.Mesh(new THREE.BufferGeometry(),flagBlue); f.geometry=new THREE.BufferGeometry(); const pts=[new THREE.Vector3(0,0,0),new THREE.Vector3(0,0,0),new THREE.Vector3(0,0,0)]; f.geometry.setFromPoints(pts); f.geometry=new THREE.BufferGeometry(); const geom=new THREE.BufferGeometry(); geom.setAttribute('position',new THREE.Float32BufferAttribute([x,2.28,z,x+Math.sign(x)*.88,2.05,z,x,1.82,z],3)); geom.setIndex([0,1,2]); geom.computeVertexNormals(); f.geometry=geom; f.material=(x*z>0?flagRed:flagBlue); f.material.side=THREE.DoubleSide; scene.add(f); }
  // Four tall towers with glowing banks of lamps and real spotlights.
  for(const [x,z] of [[-67,-48],[67,-48],[-67,48],[67,48]]) { cylinder(.42,.65,24,materials.steel,x,12,z); box(3.1,1.8,2.2,mat('#33464b',.4,.35),x,24.6,z); for(let a=0;a<3;a++) for(let b=0;b<2;b++){ const lamp=new THREE.Mesh(new THREE.BoxGeometry(.7,.48,.12),new THREE.MeshBasicMaterial({color:'#ecf6d1'})); lamp.position.set(x-1+a,z===48?24.6:24.6,z-1+b); // corrected below
      lamp.position.set(x-1+a,24.45,z-.65+b*.8); scene.add(lamp); }
    const light=new THREE.SpotLight('#e8f3d6',820,115,.65,.6,1.2); light.position.set(x,24,z); light.target.position.set(x*.35,0,z*.35); scene.add(light,light.target); floodlights++; }
  // Night sky stars and a subtle stadium halo.
  const starGeo=new THREE.BufferGeometry(), starPos=[]; for(let i=0;i<300;i++) starPos.push((Math.random()-.5)*260,35+Math.random()*90,(Math.random()-.5)*250); starGeo.setAttribute('position',new THREE.Float32BufferAttribute(starPos,3)); scene.add(new THREE.Points(starGeo,new THREE.PointsMaterial({color:'#bad6df',size:.24,transparent:true,opacity:.75})));
  addGoal(-1); addGoal(1);
  return { pitch:true, goals:2, stands, floodlights };
}

const clubData={madrid:{name:'MADRID ROYAL',primary:'#f5f3e9',secondary:'#c9a64b',badge:'#d7bd67'},manchester:{name:'MANCHESTER BLUE',primary:'#58b5e8',secondary:'#f5f7f8',badge:'#63c9ff'},barcelona:{name:'BARCELONA BLAU',primary:'#15366d',secondary:'#a52a4c',badge:'#b3415c'},bayern:{name:'BAYERN RED',primary:'#c91f3b',secondary:'#f5f5f2',badge:'#f24a61'}};
let selectedClubs={home:'manchester',away:'bayern'};
let formation='4-3-3', penaltyMode=false, penaltyKick=1, penaltyScore=[0,0], commentaryTimer=0, goalReplay=0, cameraGoalSide=1, goalUntil=0, replayUntil=0, goalStarted=0;
const crowdMeshes=[];
const players=[]; let nextId=1;
const skinChoices=['#c98d65','#8f5a3c','#e1ae83','#b87957','#dca077','#79513e'];
function makePlayer(team,role,index) {
  const home=team==='home', gk=role==='GK', color=home?(gk?'#f2c62e':'#167de0'):(gk?'#a960e8':'#df3e4d');
  const kit=mat(color,.67), shorts=mat(home?'#112d55':'#61222c'), sock=mat(home?'#edf2f5':'#f1e7e7'), boot=mat('#10181b',.65), skin=mat(skinChoices[(index+(home?0:2))%skinChoices.length]);
  const root=new THREE.Group(); scene.add(root);
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.38,.65,4,8),kit); torso.position.y=1.35; torso.castShadow=true; root.add(torso);
  const neck=cylinder(.12,.12,.2,skin,0,1.86,0,root,8);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.28,12,10),skin); head.position.set(0,2.13,0); head.castShadow=true; root.add(head);
  const hairColors=['#18191a','#38251d','#6a4126','#171b25','#4c3327','#24201f'];const hair=new THREE.Mesh(new THREE.SphereGeometry(.285,10,8,0,Math.PI*2,0,Math.PI*.55),mat(hairColors[(index+(home?0:2))%hairColors.length])); hair.position.set(0,2.2,-.005); root.add(hair);
  const accent=mat(home?'#c9a64b':'#f5f5f2',.62),accentMark=box(.04,.52,.2,accent,.37,1.36,0,root);
  const numberCanvas=document.createElement('canvas');numberCanvas.width=64;numberCanvas.height=64;const numberCtx=numberCanvas.getContext('2d');numberCtx.fillStyle='rgba(0,0,0,0)';numberCtx.fillRect(0,0,64,64);numberCtx.fillStyle=home?'#10212b':'#ffffff';numberCtx.font='900 40px Arial';numberCtx.textAlign='center';numberCtx.textBaseline='middle';numberCtx.fillText(String(gk?1:[9,7,10,8,11,6][index]),32,33);const numberTexture=new THREE.CanvasTexture(numberCanvas);numberTexture.colorSpace=THREE.SRGBColorSpace;const numberMark=new THREE.Mesh(new THREE.PlaneGeometry(.27,.3),new THREE.MeshBasicMaterial({map:numberTexture,transparent:true,side:THREE.DoubleSide}));numberMark.position.set(.385,1.38,0);numberMark.rotation.y=Math.PI/2;root.add(numberMark);
  const contactShadow=new THREE.Mesh(new THREE.CircleGeometry(.58,24),new THREE.MeshBasicMaterial({color:'#08120c',transparent:true,opacity:.27,depthWrite:false}));contactShadow.rotation.x=-Math.PI/2;contactShadow.position.y=.025;root.add(contactShadow);
  box(.62,.25,.35,shorts,0,.88,0,root);
  const limbs=[];
  for(const s of [-1,1]) { const armPivot=new THREE.Group(); armPivot.position.set(s*.43,1.63,0); root.add(armPivot); const arm=cylinder(.12,.105,.64,skin,0,-.27,0,armPivot,8); armPivot.add(arm); const sleeve=cylinder(.15,.13,.24,kit,0,-.07,0,armPivot,8); armPivot.add(sleeve); limbs.push({pivot:armPivot,type:'arm',side:s});
    const legPivot=new THREE.Group(); legPivot.position.set(s*.19,.83,0); root.add(legPivot); const leg=cylinder(.115,.13,.63,sock,0,-.38,0,legPivot,8); legPivot.add(leg); const shoe=box(.19,.12,.36,boot,0,-.72,.1,legPivot); limbs.push({pivot:legPivot,type:'leg',side:s,shoe}); }
  const ring=new THREE.Mesh(new THREE.RingGeometry(.62,.75,36),new THREE.MeshBasicMaterial({color:home?'#8be4ff':'#ffd370',side:THREE.DoubleSide})); ring.rotation.x=-Math.PI/2; ring.position.y=.04; root.add(ring); ring.visible=false;
  const arrow=new THREE.Mesh(new THREE.ConeGeometry(.22,.34,3),new THREE.MeshBasicMaterial({color:'#eaff79'})); arrow.rotation.z=Math.PI; arrow.position.y=3.03; root.add(arrow); arrow.visible=false;
  const player={id:nextId++,team,role,index,root,limbs,ring,arrow,kit,shorts,sock,accent,stamina:100,speed:0,action:0,cooldown:0,phase:Math.random()*6,homePos:new THREE.Vector3(),target:new THREE.Vector3(),name:(home?['M. Silva','J. Cole','A. Reed','T. James','D. Costa','L. King']:['R. Diaz','K. Moore','S. Vega','P. Stone','I. Nunez','B. Grant'])[index], number:gk?1:[9,7,10,8,11,6][index]};
  return player;
}
for(const team of ['home','away']) { for(let i=0;i<6;i++){ const role=i===0?'GK':'OUT'; const p=makePlayer(team,role,i); players.push(p); } }
const homeFormation=[[-47,0],[-30,-19],[-31,-7],[-30,7],[-30,19],[-13,0]];
const awayFormation=[[47,0],[30,-19],[31,-7],[31,7],[30,19],[13,0]];
players.forEach(p=>{ const [x,z]=(p.team==='home'?homeFormation:awayFormation)[p.index]; p.homePos.set(x,.1,z); p.root.position.copy(p.homePos); });

const ballRoot=new THREE.Group(); scene.add(ballRoot);
  const ball=new THREE.Mesh(new THREE.SphereGeometry(.48,20,16),materials.ball); ball.castShadow=true; ballRoot.add(ball);
const ballMarks=new THREE.Group(); ball.add(ballMarks); const black=mat('#152023',.8); for(let i=0;i<5;i++){ const patch=new THREE.Mesh(new THREE.CircleGeometry(.105,5),black); patch.position.set(Math.cos(i*1.256)*.39,Math.sin(i*1.256)*.39,0); patch.rotation.y=i*1.256; ballMarks.add(patch); }
const ballState={pos:new THREE.Vector3(0,.48,0),vel:new THREE.Vector3(),spin:0}; ballRoot.position.copy(ballState.pos);const ballShadow=new THREE.Mesh(new THREE.CircleGeometry(.52,24),new THREE.MeshBasicMaterial({color:'#08120c',transparent:true,opacity:.3,depthWrite:false}));ballShadow.rotation.x=-Math.PI/2;ballShadow.position.y=.018;scene.add(ballShadow);
const keys=new Set(); let active=players.find(p=>p.team==='home'&&p.index===2), possession=null, demoMode=new URLSearchParams(location.search).get('demo')==='1'; let score=[0,0],clockSec=0,pausedGoal=false,goalTimer=0,nanCount=0,fps=60,frameCount=0,fpsTime=performance.now(),shotCharge=0,charging=false,kickCooldown=0,toastTimer=0,audioOn=true, audioCtx=null, lastKick=0;
active.ring.visible=active.arrow.visible=true;

function attachPossession(p) { possession=p; p.root.updateMatrixWorld(true); const fwd=new THREE.Vector3(Math.cos(p.root.rotation.y),0,-Math.sin(p.root.rotation.y)); ballState.pos.copy(p.root.position).add(new THREE.Vector3(0,.65,0)).addScaledVector(fwd,.85); ballState.vel.set(0,0,0); }
attachPossession(players.find(p=>p.team==='home'&&p.index===2));

function audio(kind='kick') { if(!audioOn)return; try{ audioCtx ||= new AudioContext(); if(audioCtx.state==='suspended') audioCtx.resume(); const now=audioCtx.currentTime; const osc=audioCtx.createOscillator(), gain=audioCtx.createGain(); osc.connect(gain); gain.connect(audioCtx.destination); if(kind==='whistle'){osc.type='sine';osc.frequency.setValueAtTime(1750,now);osc.frequency.exponentialRampToValueAtTime(1200,now+.3);gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.12,now+.02);gain.gain.exponentialRampToValueAtTime(.0001,now+.38);osc.start(now);osc.stop(now+.4);} else if(kind==='goal'){osc.type='sawtooth';osc.frequency.setValueAtTime(95,now);osc.frequency.exponentialRampToValueAtTime(560,now+1.1);gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.07,now+.1);gain.gain.exponentialRampToValueAtTime(.0001,now+1.3);osc.start(now);osc.stop(now+1.35);} else {osc.type=kind==='clang'?'triangle':'sine';osc.frequency.setValueAtTime(kind==='clang'?680:120,now);osc.frequency.exponentialRampToValueAtTime(kind==='clang'?210:48,now+.13);gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(kind==='clang'?.1:.16,now+.009);gain.gain.exponentialRampToValueAtTime(.0001,now+.18);osc.start(now);osc.stop(now+.2);} }catch{} }

function nearestTeammate(p, preferForward=true) { const f=new THREE.Vector3(Math.cos(p.root.rotation.y),0,-Math.sin(p.root.rotation.y)); let candidates=players.filter(t=>t.team===p.team&&t!==p&&t.role!=='GK'); candidates.sort((a,b)=>{const da=a.root.position.distanceTo(p.root.position),db=b.root.position.distanceTo(p.root.position); const sa=da-(preferForward&&new THREE.Vector3().subVectors(a.root.position,p.root.position).dot(f)>0?8:0),sb=db-(preferForward&&new THREE.Vector3().subVectors(b.root.position,p.root.position).dot(f)>0?8:0);return sa-sb;}); return candidates[0]; }
function switchPlayer() { const teammates=players.filter(p=>p.team==='home'&&p.role!=='GK'); teammates.sort((a,b)=>a.root.position.distanceTo(ballState.pos)-b.root.position.distanceTo(ballState.pos)); let next=teammates.find(p=>p!==active&&p.root.position.distanceTo(ballState.pos)<active.root.position.distanceTo(ballState.pos)); if(!next) next=teammates[(teammates.indexOf(active)+1)%teammates.length]; if(active){active.ring.visible=false;active.arrow.visible=false;} active=next; active.ring.visible=active.arrow.visible=true; showToast(`${active.name} · PLAYER SELECTED`); }
function kick(target, power=13, loft=1.4, p=active, kind='pass') { if(!p)return; if(possession!==p&&ballState.pos.distanceTo(p.root.position)>3.4) { p.root.position.copy(ballState.pos).add(new THREE.Vector3(0,-.1,0)); }
  possession=null; const start=p.root.position.clone().add(new THREE.Vector3(0,.62,0)); ballState.pos.copy(start); let dir=new THREE.Vector3().subVectors(target,start); if(dir.length()<.1) dir.set(1,0,0); dir.y=0; dir.normalize(); ballState.vel.copy(dir.multiplyScalar(power)); ballState.vel.y=loft; p.action=.62; kickCooldown=.24; lastKick=performance.now(); audio('kick'); if(kind==='shot') showToast('SHOT · '+Math.round(power/20*100)+'% POWER'); }
function passFrom(p=active) { const mate=nearestTeammate(p,true); if(!mate)return; kick(mate.root.position,14.5,1.1,p,'pass');announce(`${clubFor(p.team).name} build through ${p.name}.`); }
function shootFrom(p=active,power=24) { const dir=p.team==='home'?1:-1; kick(new THREE.Vector3(dir*58,1,0),power,3.2,p,'shot');announce(`${p.name} shoots for ${clubFor(p.team).name}!`); }
function tackle(p=active) { if(!p||p.cooldown>0)return; p.action=1.1;p.cooldown=1.25; const opponent=players.filter(q=>q.team!==p.team&&q.role!=='GK').sort((a,b)=>a.root.position.distanceTo(p.root.position)-b.root.position.distanceTo(p.root.position))[0]; if(opponent&&opponent.root.position.distanceTo(p.root.position)<4){ const dir=new THREE.Vector3().subVectors(opponent.root.position,p.root.position); dir.y=0;dir.normalize(); if(possession===opponent){possession=p;showToast('CLEAN TACKLE');announce(`${p.name} wins the ball back.`);} else {ballState.vel.addScaledVector(dir,6);ballState.vel.y=Math.max(ballState.vel.y,1.5);} } else showToast('SLIDE TACKLE'); }
function setDemo(value) { demoMode=!!value; document.querySelector('#demo-toggle').setAttribute('aria-pressed',String(demoMode)); document.querySelector('#demo-state').textContent=demoMode?'ON · AI MATCH':'OFF · YOU PLAY'; document.querySelector('#match-tag').textContent=demoMode?'AI SHOWCASE · LIVE':'FRIENDLY · LIVE'; if(demoMode) { possession=null; showToast('AI VS AI · LIVE MATCH'); } else { if(active&&ballState.pos.distanceTo(active.root.position)<5)attachPossession(active); showToast('PLAYER CONTROL · LIVE'); } }
function clubFor(team){return clubData[selectedClubs[team]];}
function announce(text){const el=document.querySelector('#commentary-text');if(el)el.textContent=text;commentaryTimer=4.5;}
function applyClub(team,id){selectedClubs[team]=id;const club=clubFor(team);for(const p of players.filter(x=>x.team===team)){p.kit.color.set(p.role==='GK'?(team==='home'?'#edc84a':'#a960e8'):club.primary);p.shorts.color.set(club.secondary);p.sock.color.set(team==='home'?'#f0f3f4':club.secondary);p.accent.color.set(club.secondary);}const name=document.querySelector(`#${team}-team-name`),badge=document.querySelector(`#${team}-badge`);name.textContent=club.name;badge.style.background=club.badge;if(active?.team===team)document.querySelector('#player-role').textContent=club.name+' · ATT';announce(`${club.name} selected. Matchday broadcast is live.`);}
function setFormation(value){formation=value;const base=formation==='4-4-2'?[-47,0,-32,-17,-32,-6,-32,6,-32,17,-13,0]:formation==='Attacking'?[-44,0,-27,-20,-27,-7,-27,7,-27,20,-8,0]:[-47,0,-30,-19,-31,-7,-30,7,-30,19,-13,0];for(const team of ['home','away'])players.filter(p=>p.team===team).forEach(p=>{const i=p.index*2,x=base[i]*(team==='home'?1:-1),z=base[i+1];p.homePos.set(x,.1,z);});document.querySelector('#formation-select').value=formation;announce(`Tactical shape changed to ${formation}.`);showToast(`FORMATION · ${formation}`);}
function startPenaltyShootout(){penaltyMode=true;penaltyKick=1;penaltyScore=[0,0];document.querySelector('#penalty-overlay').classList.add('active');document.querySelector('#penalties-button').textContent='FULL MATCH';demoMode=false;document.querySelector('#demo-toggle').setAttribute('aria-pressed','false');active=players.find(p=>p.team==='home'&&p.index===2);active.root.position.set(39,0,0);players.find(p=>p.team==='away'&&p.role==='GK').root.position.set(49,0,0);ballState.pos.set(41,.48,0);ballState.vel.set(0,0,0);possession=null;camera.position.set(59,8,0);camera.lookAt(48,1.4,0);document.querySelector('#penalty-status').textContent='KICK 1 OF 5';document.querySelector('#penalty-score').textContent='HOME 0 - 0 AWAY';announce('Penalty shootout. Aim and take your kick.');}
function endPenaltyShootout(){penaltyMode=false;document.querySelector('#penalty-overlay').classList.remove('active');resetPositions();resize();announce('Back to the full match.');}

function resetPositions() { possession=null; players.forEach(p=>{p.root.position.copy(p.homePos);p.root.rotation.y=p.team==='home'?Math.PI/2:-Math.PI/2;p.stamina=100;p.speed=0;p.action=0;p.cooldown=0;}); ballState.pos.set(0,.48,0);ballState.vel.set(0,0,0); if(!demoMode){active=players.find(p=>p.team==='home'&&p.index===2);active.ring.visible=active.arrow.visible=true;} }
function goal(team, scorer=active?.name||'A. Reed') { if(pausedGoal)return; pausedGoal=true; score[team==='home'?0:1]++; document.querySelector('#home-score').textContent=score[0];document.querySelector('#away-score').textContent=score[1]; const banner=document.querySelector('#goal-banner');banner.style.setProperty('--goal-color',clubFor(team).badge);document.querySelector('#goal-scorer').textContent=`${scorer} · ${clubFor(team).name}`;banner.classList.add('show');document.querySelector('#match-root').classList.add('goal-flash');audio('goal');setTimeout(()=>{banner.classList.remove('show');document.querySelector('#match-root').classList.remove('goal-flash');},2700);showToast(`GOAL · ${clubFor(team).name}`);announce(`Goal! ${scorer} scores for ${clubFor(team).name}.`);goalTimer=2.55;goalUntil=performance.now()+2650;cameraGoalSide=team==='home'?1:-1;goalReplay=2.55;replayUntil=performance.now()+2600;goalStarted=performance.now(); }
function goalTest() { const side=possession?.team||'home';possession=null;goal(side,active?.name||'A. Reed'); }

function updatePlayer(p,dt,time) { p.cooldown=Math.max(0,p.cooldown-dt); const moving=new THREE.Vector3(); const controlled=p===active;
  if(controlled) { const forward=(keys.has('KeyW')||keys.has('ArrowUp'))?1:0; const back=(keys.has('KeyS')||keys.has('ArrowDown'))?1:0;const left=(keys.has('KeyA')||keys.has('ArrowLeft'))?1:0;const right=(keys.has('KeyD')||keys.has('ArrowRight'))?1:0; moving.set(right-left,0,back-forward); if(moving.lengthSq())moving.normalize(); const sprint=(keys.has('ShiftLeft')||keys.has('ShiftRight'))&&p.stamina>0&&moving.lengthSq()>0; const speed=sprint?12:7.5; if(sprint)p.stamina=Math.max(0,p.stamina-24*dt);else p.stamina=Math.min(100,p.stamina+10*dt); moving.multiplyScalar(speed*dt); p.root.position.add(moving); if(moving.lengthSq())p.root.rotation.y=Math.atan2(-moving.z,moving.x); }
  else if(p.role==='GK') { const defendingX=p.team==='home'?-48:48; const targetX=defendingX+(ballState.pos.x-defendingX)*.1; const targetZ=THREE.MathUtils.clamp(ballState.pos.z*.48,-5.5,5.5); moving.set(targetX-p.root.position.x,0,targetZ-p.root.position.z); const dist=moving.length(); if(dist>.05){moving.normalize().multiplyScalar(Math.min(dist,3.8*dt));p.root.position.add(moving);p.root.rotation.y=p.team==='home'?Math.PI/2:-Math.PI/2;} if(ballState.pos.distanceTo(p.root.position)<1.35&&ballState.vel.length()>1){possession=p;ballState.vel.set(0,0,0);} }
  else { let target=p.homePos.clone(); if(possession===p){target.add(new THREE.Vector3(p.team==='home'?5:-5,0,(p.index%2?1:-1)*3));} else if(possession&&possession.team===p.team){target.add(new THREE.Vector3(p.team==='home'?7:-7,(0),(p.index%2?3:-3)));} else if(!possession){target.add(new THREE.Vector3((ballState.pos.x-p.homePos.x)*.28,0,(ballState.pos.z-p.homePos.z)*.25));if(p.team==='home'&&active===p)target.copy(p.root.position);} else { const carrier=possession.root.position; if(p.team!==possession.team){const closest=players.filter(q=>q.team===p.team&&q.role!=='GK').sort((a,b)=>a.root.position.distanceTo(carrier)-b.root.position.distanceTo(carrier))[0];if(closest===p)target.lerp(carrier,.65);else target.add(new THREE.Vector3((carrier.x-p.homePos.x)*.16,0,(carrier.z-p.homePos.z)*.15));} }
    if(p===active) target.copy(p.root.position); moving.subVectors(target,p.root.position); const d=moving.length();if(d>.35){moving.normalize().multiplyScalar(Math.min(d,4.3*dt));p.root.position.add(moving);p.root.rotation.y=Math.atan2(-moving.z,moving.x);} }
  p.speed=moving.length()/Math.max(dt,.0001); p.phase+=dt*(4+p.speed*1.6); const anim= p.action>0?Math.sin(time*19)*.75:Math.sin(p.phase)*Math.min(1,p.speed/3.4); for(const limb of p.limbs){ limb.pivot.rotation.x=limb.type==='leg'?anim*limb.side: -anim*.48*limb.side; } p.action=Math.max(0,p.action-dt); p.ring.rotation.z+=dt*.7; p.arrow.position.y=3.03+Math.sin(time*3+p.phase)*.07; p.ring.visible=p===active; p.arrow.visible=p===active; p.root.position.x=THREE.MathUtils.clamp(p.root.position.x,-50.5,50.5);p.root.position.z=THREE.MathUtils.clamp(p.root.position.z,-31,31);
  if(controlled&&possession!==p&&ballState.pos.distanceTo(p.root.position)<1.45&&ballState.pos.y<1.4&&ballState.vel.length()<5)attachPossession(p);
}

function updateBall(dt,time) { if(possession){const fwd=new THREE.Vector3(Math.cos(possession.root.rotation.y),0,-Math.sin(possession.root.rotation.y)); ballState.pos.copy(possession.root.position).add(new THREE.Vector3(0,.46,0)).addScaledVector(fwd,.92);ballState.vel.set(0,0,0);ballRoot.position.copy(ballState.pos);ballShadow.position.set(ballState.pos.x,.018,ballState.pos.z);return;}
  ballState.vel.y-=9.8*dt; ballState.pos.addScaledVector(ballState.vel,dt); if(ballState.pos.y<.48){ballState.pos.y=.48;if(ballState.vel.y<-.8)ballState.vel.y*=-.48;else ballState.vel.y=0;const friction=Math.exp(-1.25*dt);ballState.vel.x*=friction;ballState.vel.z*=friction;ballState.vel.x*=Math.exp(-.035*dt);ballState.vel.z*=Math.exp(-.035*dt);} else {ballState.vel.multiplyScalar(Math.exp(-.1*dt));}
  // Posts and crossbars deflect shots, with a soft net rebound behind the goal.
  for(const s of [-1,1]) { const gx=s*52; for(const gz of [-3.66,3.66]) if(Math.abs(ballState.pos.x-gx)<.7&&Math.abs(ballState.pos.z-gz)<.7&&ballState.pos.y<2.9){ballState.vel.x*=-.72;ballState.vel.z+=(ballState.pos.z-gz)*2;audio('clang');} if(Math.abs(ballState.pos.x-gx)<.6&&Math.abs(ballState.pos.y-2.45)<.55&&Math.abs(ballState.pos.z)<4.2){ballState.vel.x*=-.74;ballState.vel.y=Math.abs(ballState.vel.y)*.65;audio('clang');} if(s*ballState.pos.x>52.3&&s*ballState.pos.x<55.2&&Math.abs(ballState.pos.z)<3.72&&ballState.pos.y<2.48){if(Math.abs(ballState.pos.x)>54.3){const team=s===1?'home':'away';goal(team);}} }
  if(Math.abs(ballState.pos.z)>33.5){ballState.pos.z=Math.sign(ballState.pos.z)*33.5;ballState.vel.z*=-.55;} if(Math.abs(ballState.pos.x)>56)ballState.vel.x*=-.45;
  const speed=ballState.vel.length(); if(speed>.1){ball.rotation.x+=ballState.vel.z*dt*1.8;ball.rotation.z-=ballState.vel.x*dt*1.8;} ballRoot.position.copy(ballState.pos);ballShadow.position.set(ballState.pos.x,.018,ballState.pos.z);ballShadow.scale.setScalar(THREE.MathUtils.clamp(1-(ballState.pos.y-.48)*.12,.55,1));
  // A nearby opponent can claim a slow loose ball.
  if(speed<3&&ballState.pos.y<1.3){const close=players.filter(p=>p.role==='OUT').sort((a,b)=>a.root.position.distanceTo(ballState.pos)-b.root.position.distanceTo(ballState.pos))[0];if(close&&close.root.position.distanceTo(ballState.pos)<1.05&&Math.random()<.03){possession=close;}}
}

function updateRadar() { const c=document.querySelector('#minimap'),ctx=c.getContext('2d'),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#327347';ctx.fillRect(0,0,w,h);ctx.strokeStyle='rgba(238,250,233,.78)';ctx.lineWidth=1.3;ctx.strokeRect(7,7,w-14,h-14);ctx.beginPath();ctx.moveTo(w/2,7);ctx.lineTo(w/2,h-7);ctx.stroke();ctx.beginPath();ctx.arc(w/2,h/2,12,0,Math.PI*2);ctx.stroke();ctx.strokeRect(7,h/2-22,24,44);ctx.strokeRect(w-31,h/2-22,24,44);const x=v=>7+(v+52)/104*(w-14),y=v=>7+(v+33)/66*(h-14);for(const p of players){ctx.fillStyle=p.team==='home'?'#48b2ff':'#ff6670';ctx.beginPath();ctx.arc(x(p.root.position.x),y(p.root.position.z),p===active?3.7:2.8,0,Math.PI*2);ctx.fill();if(p===active){ctx.strokeStyle='#eaff7c';ctx.lineWidth=1;ctx.stroke();}}ctx.fillStyle='#f5ff78';ctx.beginPath();ctx.arc(x(ballState.pos.x),y(ballState.pos.z),3.2,0,Math.PI*2);ctx.fill(); }
function updateHUD(dt) { if(!pausedGoal)clockSec+=dt; const seconds=Math.floor(clockSec);document.querySelector('#match-clock').textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'); if(active){document.querySelector('#player-name').textContent=active.name;document.querySelector('#player-number').textContent=String(active.number).padStart(2,'0');document.querySelector('#player-role').textContent=clubFor(active.team).name+' · '+(active.role==='GK'?'GK':'ATT');document.querySelector('#stamina-fill').style.width=active.stamina+'%';} document.querySelector('#power-fill').style.width=Math.round(shotCharge*100)+'%';document.querySelector('#power-value').textContent=charging?Math.round(shotCharge*100)+'%':'READY';if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)document.querySelector('#match-toast').classList.remove('show');}if(commentaryTimer>0)commentaryTimer-=dt; }
function showToast(s){const el=document.querySelector('#match-toast');el.textContent=s;el.classList.add('show');toastTimer=1.5;}

const stadiumParts={pitch:addPitch(),...addStadium()};
// Make pitch lines and player silhouettes crisp against the grass.
players.forEach(p=>p.root.position.y=0);
function resize(){ const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=h>w?48:42;if(!penaltyMode&&!goalReplay)camera.position.set(h>w?64:73,h>w?76:71,h>w?83:94);if(!penaltyMode&&!goalReplay)camera.lookAt(0,5,0);camera.updateProjectionMatrix(); }
addEventListener('resize',resize);resize();

function triggerPass(){passFrom(active);}
function triggerShot(){shootFrom(active,26);}
function triggerTackle(){tackle(active);}
function resetMatch(){score=[0,0];clockSec=0;document.querySelector('#home-score').textContent='0';document.querySelector('#away-score').textContent='0';resetPositions();showToast('KICKOFF · MATCH RESET');}
window.__FIFA_DEBUG__={getState(){return {ready:true,score:[...score],clockSec,ball:{x:ballState.pos.x,y:ballState.pos.y,z:ballState.pos.z,vx:ballState.vel.x,vy:ballState.vel.y,vz:ballState.vel.z},activePlayerId:active.id,activePlayerPos:{x:active.root.position.x,y:active.root.position.y,z:active.root.position.z},playersCount:players.length,outfieldCount:players.filter(p=>p.role!=='GK').length,gkPositions:players.filter(p=>p.role==='GK').map(p=>({x:p.root.position.x,y:p.root.position.y,z:p.root.position.z})),allPlayerPositions:players.map(p=>({id:p.id,team:p.team,role:p.role,x:p.root.position.x,y:p.root.position.y,z:p.root.position.z})),stadiumParts,demoMode,tackling:players.some(p=>p.action>.2&&p.cooldown>0),fps,nanCount};},triggerPass,triggerShot,triggerTackle,triggerGoalTest:goalTest,setDemoMode:setDemo,resetMatch,startPenaltyShootout,endPenaltyShootout,setFormation,setClubs:(home,away)=>{applyClub('home',home);applyClub('away',away);},getPenaltyState:()=>({active:penaltyMode,kick:penaltyKick,score:[...penaltyScore]} )};

addEventListener('keydown',e=>{ if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault(); if(e.repeat&&['KeyE','KeyQ','KeyF','KeyT'].includes(e.code))return;keys.add(e.code); if(e.code==='KeyQ')switchPlayer(); if(e.code==='KeyT'){const forms=['4-3-3','4-4-2','Attacking'];setFormation(forms[(forms.indexOf(formation)+1)%forms.length]);} if(e.code==='KeyE')passFrom();if(e.code==='KeyF')tackle();if(e.code==='Space'){charging=true;shotCharge=Math.max(shotCharge,.12);} });
addEventListener('keyup',e=>{keys.delete(e.code);if(e.code==='Space'&&charging){const charge=Math.max(.2,shotCharge);shootFrom(active,15+charge*19);charging=false;shotCharge=0;}});
document.querySelector('#demo-toggle').addEventListener('click',()=>setDemo(!demoMode));
document.querySelector('#mute-toggle').addEventListener('click',e=>{audioOn=!audioOn;e.currentTarget.textContent=audioOn?'♫':'♪';e.currentTarget.setAttribute('aria-label',audioOn?'Mute audio':'Unmute audio');if(audioOn)audio('whistle');});
document.querySelector('#home-club').addEventListener('change',e=>applyClub('home',e.target.value));document.querySelector('#away-club').addEventListener('change',e=>applyClub('away',e.target.value));document.querySelector('#formation-select').addEventListener('change',e=>setFormation(e.target.value));document.querySelector('#penalties-button').addEventListener('click',()=>penaltyMode?endPenaltyShootout():startPenaltyShootout());document.querySelector('#full-match-button').addEventListener('click',endPenaltyShootout);document.querySelector('#penalty-overlay').addEventListener('pointermove',e=>{if(!penaltyMode)return;const target=document.querySelector('#aim-reticle');target.style.left=`${Math.max(20,Math.min(80,e.clientX/innerWidth*100))}%`;target.style.top=`${Math.max(38,Math.min(61,e.clientY/innerHeight*100))}%`;});document.querySelector('#penalty-kick').addEventListener('click',()=>{const aim=document.querySelector('#aim-reticle').getBoundingClientRect(),targetZ=THREE.MathUtils.clamp((aim.left/innerWidth-.5)*10,-4,4),targetX=48.2;ballState.pos.set(41,.48,0);ballState.vel.set(targetX-ballState.pos.x,0,targetZ).normalize().multiplyScalar(15);ballState.vel.y=2.4;penaltyScore[0]+=Math.abs(targetZ)>1.2?1:0;document.querySelector('#penalty-score').textContent=`HOME ${penaltyScore[0]} - ${penaltyScore[1]} AWAY`;penaltyKick++;document.querySelector('#penalty-status').textContent=penaltyKick>5?'SHOOTOUT COMPLETE':`KICK ${penaltyKick} OF 5`;announce(`Penalty kick ${Math.min(penaltyKick-1,5)} taken.`);});applyClub('home',selectedClubs.home);applyClub('away',selectedClubs.away);setFormation('4-3-3');if(demoMode)setDemo(true);else {document.querySelector('#demo-toggle').setAttribute('aria-pressed','false');}

let previous=performance.now();function animate(now){ requestAnimationFrame(animate);const elapsed=Math.max(0,(now-previous)/1000);const dt=Math.min(elapsed,.04);previous=now;const simDt=goalReplay>0?dt*.34:dt;const t=now/1000; if(charging)shotCharge=Math.min(1,shotCharge+simDt*.72);if(kickCooldown>0)kickCooldown-=simDt;
  for(const p of players)updatePlayer(p,simDt,t);
  if(demoMode&&!pausedGoal){ if(possession){const p=possession;if(p.team==='home'&&p.root.position.x>26&&Math.random()<.012)shootFrom(p,23);else if(p.team==='away'&&p.root.position.x<-26&&Math.random()<.012)shootFrom(p,23);else if(Math.random()<.004)passFrom(p); } else {const closest=players.filter(p=>p.role==='OUT').sort((a,b)=>a.root.position.distanceTo(ballState.pos)-b.root.position.distanceTo(ballState.pos))[0];if(closest&&closest.root.position.distanceTo(ballState.pos)<1.7&&ballState.pos.y<1.5&&Math.random()<.12)possession=closest;} }
  updateBall(simDt,t);
  if(goalReplay>0&&!penaltyMode){goalReplay=Math.max(0,(replayUntil-now)/1000);const goalie=players.find(p=>p.team===(cameraGoalSide===1?'away':'home')&&p.role==='GK');const focus=ballState.pos.clone();const cameraTarget=new THREE.Vector3(cameraGoalSide*43,5.3,goalie?.root.position.z||0);camera.position.lerp(cameraTarget,.045);camera.lookAt(focus.x,focus.y+1,focus.z);}
  if(pausedGoal&&now>=goalUntil){pausedGoal=false;goalReplay=0;resetPositions();resize();}
  const crowdBounce=goalStarted?Math.max(0,Math.sin((now-goalStarted)*.035))*Math.exp(-(now-goalStarted)/1250)*.55:0;for(const crowd of crowdMeshes)crowd.position.y=crowdBounce;
  updateHUD(elapsed);if(frameCount++%3===0)updateRadar();
  // Guard the scene state and expose diagnostic count to browser automation.
  for(const p of players)if(!Number.isFinite(p.root.position.x+p.root.position.y+p.root.position.z)){nanCount++;p.root.position.copy(p.homePos);} if(!Number.isFinite(ballState.pos.x+ballState.pos.y+ballState.pos.z)){nanCount++;ballState.pos.set(0,.48,0);ballState.vel.set(0,0,0);}
  renderer.render(scene,camera);if(now-fpsTime>1000){fps=Math.round(frameCount*1000/(now-fpsTime));frameCount=0;fpsTime=now;}
}requestAnimationFrame(animate);
