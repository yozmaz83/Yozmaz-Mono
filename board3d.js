import * as THREE from 'three';

const COLORS = ['#bc4237','#427c91','#d6aa49','#588568','#806395','#d47a45','#438985','#72614b'];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const ease=t=>t*t*(3-2*t);

function tileTexture(tile,index){
  const c=document.createElement('canvas');c.width=256;c.height=352;const g=c.getContext('2d');
  g.fillStyle='#f1e2bd';g.fillRect(0,0,256,352);
  g.fillStyle=tile.color;g.fillRect(0,0,256,66);
  g.fillStyle='#241b16';g.fillRect(0,64,256,6);
  g.strokeStyle='#241b16';g.lineWidth=7;g.strokeRect(5,5,246,342);
  g.strokeStyle='#aa8853';g.lineWidth=2;g.strokeRect(14,14,228,324);
  const symbols={go:'★',property:'✦',chance:'?',chest:'♧',tax:'¢',rail:'✺',utility:'⚡',jail:'▥',goJail:'↘',parking:'P'};
  g.fillStyle=tile.kind==='property'?'#261d17':'#fff0ce';g.textAlign='center';g.textBaseline='middle';
  g.font=`900 ${tile.kind==='property'?22:54}px Georgia`;g.fillText(tile.name.toUpperCase(),128,tile.kind==='property'?34:128,220);
  if(tile.kind!=='property'){
    g.fillStyle='#261d17';g.font='900 108px Georgia';g.fillText(symbols[tile.kind]||'✦',128,205);
    g.fillStyle='#6a5134';g.font='700 24px Georgia';g.fillText(tile.kind==='chance'?'CHANCE':tile.kind==='chest'?'COMMUNITY':tile.kind==='rail'?'RAILWAY':tile.kind==='utility'?'COMPANY':tile.kind==='tax'?'SHOW LEVY':tile.kind==='goJail'?'JAIL':'',128,292,222);
  }else{
    g.fillStyle='#30231c';g.font='700 28px Georgia';g.fillText('$'+tile.price,128,285);
    g.fillStyle='#745a37';g.font='italic 20px Georgia';g.fillText(tile.set?.replace(/[A-Z]/g,m=>' '+m).toUpperCase()||'',128,318,220);
  }
  g.globalAlpha=.18;let seed=index+17;for(let i=0;i<100;i++){seed=(seed*16807)%2147483647;const x=seed%256;seed=(seed*16807)%2147483647;const y=seed%352;g.fillStyle=i%2?'#fff':'#705536';g.fillRect(x,y,1+(i%3),1)}g.globalAlpha=1;
  return new THREE.CanvasTexture(c);
}

function outlined(parent,geometry,color,scale=1){
  const outline=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:0x211815,side:THREE.BackSide}));outline.scale.setScalar(scale*1.12);outline.castShadow=true;parent.add(outline);
  const face=new THREE.Mesh(geometry,new THREE.MeshToonMaterial({color,gradientMap:ramp}));face.scale.setScalar(scale);face.castShadow=true;face.receiveShadow=true;parent.add(face);return face;
}
const ramp=(()=>{const d=new Uint8Array([87,87,87,255,154,154,154,255,220,220,220,255,255,255,255,255]);const t=new THREE.DataTexture(d,4,1);t.magFilter=THREE.NearestFilter;t.minFilter=THREE.NearestFilter;t.needsUpdate=true;return t})();

export function createBoard(canvas,{board,onTile,quality='auto',reducedMotion=false}={}){
  const host=canvas.parentElement,mobile=matchMedia('(pointer:coarse)').matches||innerWidth<720,low=quality==='low'||(quality==='auto'&&mobile);
  let reduce=reducedMotion,diceKey='';
  const renderer=new THREE.WebGLRenderer({canvas,antialias:!low,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,low?1.25:1.7));renderer.shadowMap.enabled=!low;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;
  const scene=new THREE.Scene();scene.background=new THREE.Color('#75826a');scene.fog=new THREE.Fog('#75826a',24,42);
  const camera=new THREE.OrthographicCamera(-7,7,7,-7,.1,60);camera.up.set(0,0,-1);camera.position.set(0,20,8);camera.lookAt(0,0,0);camera.zoom=1;camera.updateProjectionMatrix();
  scene.add(new THREE.HemisphereLight(0xfff3d6,0x334238,2.0));
  const key=new THREE.DirectionalLight(0xffedcf,3.2);key.position.set(-5,12,8);key.castShadow=!low;key.shadow.mapSize.set(low?512:1024,low?512:1024);key.shadow.camera.left=-9;key.shadow.camera.right=9;key.shadow.camera.top=9;key.shadow.camera.bottom=-9;scene.add(key);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(44,44),new THREE.MeshToonMaterial({color:0x627553,gradientMap:ramp}));floor.rotation.x=-Math.PI/2;floor.position.y=-.48;floor.receiveShadow=true;scene.add(floor);
  // painted carpet marks on the stage
  const carpet=new THREE.Mesh(new THREE.CircleGeometry(10,64),new THREE.MeshToonMaterial({color:0x71805a,gradientMap:ramp}));carpet.rotation.x=-Math.PI/2;carpet.position.y=-.46;scene.add(carpet);
  const slab=new THREE.Mesh(new THREE.BoxGeometry(12.3,.42,12.3,1,1,1),new THREE.MeshToonMaterial({color:0x7d4c31,gradientMap:ramp}));slab.position.y=-.22;slab.castShadow=slab.receiveShadow=true;scene.add(slab);
  const rim=new THREE.Mesh(new THREE.BoxGeometry(12.05,.17,12.05),new THREE.MeshToonMaterial({color:0xd1a64c,gradientMap:ramp}));rim.position.y=.03;rim.castShadow=true;scene.add(rim);
  const boardBase=new THREE.Mesh(new THREE.BoxGeometry(11.85,.22,11.85),new THREE.MeshToonMaterial({color:0x39291e,gradientMap:ramp}));boardBase.position.y=.13;boardBase.castShadow=true;scene.add(boardBase);
  const trackBase=new THREE.Mesh(new THREE.BoxGeometry(11.55,.13,11.55),new THREE.MeshToonMaterial({color:0xf0dfb7,gradientMap:ramp}));trackBase.position.y=.29;scene.add(trackBase);
  const centerMat=new THREE.MeshToonMaterial({color:0x315a4c,gradientMap:ramp});const center=new THREE.Mesh(new THREE.BoxGeometry(8.2,.12,8.2),centerMat);center.position.y=.39;scene.add(center);
  const centerTexCanvas=document.createElement('canvas');centerTexCanvas.width=1024;centerTexCanvas.height=1024;{
    const g=centerTexCanvas.getContext('2d'),cx=512,cy=512;g.fillStyle='#2d594c';g.fillRect(0,0,1024,1024);
    g.save();g.translate(cx,cy);for(let i=0;i<24;i++){g.fillStyle=i%2?'#386653':'#315d4f';g.beginPath();g.moveTo(0,0);g.arc(0,0,720,i*Math.PI/12,(i+1)*Math.PI/12);g.closePath();g.fill()}g.restore();
    g.strokeStyle='#e1bd69';g.lineWidth=14;g.strokeRect(26,26,972,972);g.strokeStyle='#211815';g.lineWidth=5;g.strokeRect(44,44,936,936);
    g.save();g.translate(cx,cy);g.rotate(-Math.PI/4);g.fillStyle='#b63e32';g.fillRect(-720,-108,1440,216);g.strokeStyle='#211815';g.lineWidth=12;g.strokeRect(-720,-108,1440,216);g.fillStyle='#fff0cc';g.textAlign='center';g.textBaseline='middle';g.font='900 106px Georgia';g.fillText('YOZMAZ',0,-6);g.font='700 42px Georgia';g.fillText('MONOPOLY SHOW',0,57);g.restore();
  }
  const centerTex=new THREE.CanvasTexture(centerTexCanvas);centerTex.colorSpace=THREE.SRGBColorSpace;
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(8.0,8.0),new THREE.MeshBasicMaterial({map:centerTex}));sign.rotation.x=-Math.PI/2;sign.position.y=.46;scene.add(sign);
  const positions=[];
  for(let i=0;i<40;i++){
    let x,z;if(i<10){x=5-i;z=5}else if(i<20){x=-5;z=5-(i-10)}else if(i<30){x=-5+(i-20);z=-5}else{x=5;z=-5+(i-30)}
    positions.push(new THREE.Vector3(x,.47,z));
  }
  const tileMeshes=[],tileGroups=[];
  board.forEach((tile,i)=>{
    const g=new THREE.Group(),isCorner=i%10===0,w=isCorner?1.4:.93,d=isCorner?1.4:.93;
    g.position.set(positions[i].x,.47,positions[i].z);g.rotation.y=i<10?0:i<20?Math.PI/2:i<30?Math.PI:-Math.PI/2;scene.add(g);
    const body=new THREE.Mesh(new THREE.BoxGeometry(w,.12,d),new THREE.MeshToonMaterial({color:0xead9b4,gradientMap:ramp}));body.position.y=0;body.castShadow=body.receiveShadow=true;g.add(body);
    const under=new THREE.Mesh(new THREE.PlaneGeometry(w-.07,d-.07),new THREE.MeshBasicMaterial({color:0x241b16}));under.rotation.x=-Math.PI/2;under.position.y=.064;g.add(under);
    const top=new THREE.Mesh(new THREE.PlaneGeometry(w-.1,d-.1),new THREE.MeshBasicMaterial({map:tileTexture(tile,i)}));top.rotation.x=-Math.PI/2;top.position.y=.068;top.userData.tileIndex=i;g.add(top);tileMeshes.push(top);
    if(tile.kind==='property'){
      const strip=new THREE.Mesh(new THREE.BoxGeometry(w-.09,.035,.2),new THREE.MeshToonMaterial({color:tile.color,gradientMap:ramp}));strip.position.set(0,.083,-d/2+.13);g.add(strip);
    }
    tileGroups.push({g,tile,houseGroup:null,owner:null});
  });
  // Tiny marquee bulbs around the table rim
  for(let i=0;i<16;i++){const a=i/16*Math.PI*2;const bulb=new THREE.Mesh(new THREE.SphereGeometry(.055,8,6),new THREE.MeshBasicMaterial({color:i%2?0xe6c261:0xfff0c4}));bulb.position.set(Math.cos(a)*6,.2,Math.sin(a)*6);scene.add(bulb)}
  const deco=new THREE.Group();scene.add(deco);
  const prop=(geo,mat,x,y,z,s=1)=>{const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.scale.setScalar(s);m.castShadow=true;deco.add(m);return m};
  // theatrical trees, lamps and painted set pieces
  for(let i=0;i<14;i++){
    const side=i%4,offset=7.2+Math.floor(i/4)*1.25;let x=side===1?-offset:side===3?offset:-6.6+Math.floor(i/4)*4.4;let z=side===0?offset:side===2?-offset:-6.6+Math.floor(i/4)*4.4;
    if(Math.abs(x)<6.2&&Math.abs(z)<6.2)continue;
    prop(new THREE.CylinderGeometry(.11,.19,.65,7),new THREE.MeshToonMaterial({color:0x715039,gradientMap:ramp}),x,-.04,z);
    const crown=prop(new THREE.SphereGeometry(.48,8,7),new THREE.MeshToonMaterial({color:i%2?0x477c50:0x678a55,gradientMap:ramp}),x,.48,z,1);crown.scale.set(1.2,1,1.1);
  }
  const diceMeshes=[];
  function makeDie(x,z){const g=new THREE.Group();scene.add(g);g.position.set(x,.92,z);const cube=new THREE.Mesh(new THREE.BoxGeometry(.55,.55,.55,1,1,1),new THREE.MeshToonMaterial({color:0xf6e9c9,gradientMap:ramp}));cube.castShadow=true;g.add(cube);const edge=new THREE.LineSegments(new THREE.EdgesGeometry(cube.geometry),new THREE.LineBasicMaterial({color:0x211815}));g.add(edge);g.userData.pips=[];return g}
  function showPips(d,value){d.userData.pips.forEach(p=>d.remove(p));d.userData.pips=[];const layouts={1:[[0,0]],2:[[-1,-1],[1,1]],3:[[-1,-1],[0,0],[1,1]],4:[[-1,-1],[1,-1],[-1,1],[1,1]],5:[[-1,-1],[1,-1],[0,0],[-1,1],[1,1]],6:[[-1,-1],[1,-1],[-1,0],[1,0],[-1,1],[1,1]]};for(const [x,z] of layouts[value]||layouts[1]){const p=new THREE.Mesh(new THREE.SphereGeometry(.048,8,6),new THREE.MeshBasicMaterial({color:0xb73b32}));p.position.set(x*.135,.282,z*.135);d.add(p);d.userData.pips.push(p)}}
  diceMeshes.push(makeDie(-.43,0),makeDie(.43,0));
  const tokens=new Map(),ray=new THREE.Raycaster(),pointer=new THREE.Vector2();let hovered=-1,selected=-1,disposed=false,frame=0,last=performance.now(),state=null;
  function makeToken(player,index){
    const g=new THREE.Group();scene.add(g);const black=new THREE.MeshBasicMaterial({color:0x211815}),base=new THREE.Mesh(new THREE.CylinderGeometry(.27,.3,.1,20),new THREE.MeshToonMaterial({color:0x6b4229,gradientMap:ramp}));base.position.y=.12;g.add(base);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(.25,.023,8,24),new THREE.MeshBasicMaterial({color:player.color}));ring.rotation.x=Math.PI/2;ring.position.y=.19;g.add(ring);
    const body=new THREE.Mesh(new THREE.SphereGeometry(.15,12,10),new THREE.MeshToonMaterial({color:0x211815,gradientMap:ramp}));body.scale.set(.85,1.3,.8);body.position.y=.36;g.add(body);
    const head=new THREE.Group();head.position.y=.64;g.add(head);
    const skin=new THREE.MeshToonMaterial({color:player.color,gradientMap:ramp});const h=new THREE.Mesh(new THREE.SphereGeometry(.23,16,12),skin);h.scale.set(1,.96,.78);head.add(h);
    const ink=new THREE.MeshBasicMaterial({color:0x211815}),eyeW=new THREE.MeshBasicMaterial({color:0xfff2ce});
    for(const s of [-1,1]){const eye=new THREE.Mesh(new THREE.SphereGeometry(.047,8,8),eyeW);eye.position.set(s*.08,.025,.17);head.add(eye);const pupil=new THREE.Mesh(new THREE.SphereGeometry(.021,7,7),ink);pupil.position.set(s*.08,.025,.207);head.add(pupil)}
    const nose=new THREE.Mesh(new THREE.SphereGeometry(.035,8,7),new THREE.MeshBasicMaterial({color:0xb63e32}));nose.position.set(0,-.045,.2);head.add(nose);
    // Individual silhouette accents make tokens distinguishable without external models.
    const accessory=index%4;
    if(accessory===0){const ears=new THREE.ConeGeometry(.09,.2,5);[-1,1].forEach(s=>{const e=new THREE.Mesh(ears,new THREE.MeshToonMaterial({color:player.color,gradientMap:ramp}));e.position.set(s*.15,.2,0);e.rotation.z=s*-.25;head.add(e)})}
    else if(accessory===1){const brim=new THREE.Mesh(new THREE.CylinderGeometry(.27,.27,.045,16),new THREE.MeshToonMaterial({color:0x29211d,gradientMap:ramp}));brim.position.y=.19;head.add(brim);const hat=new THREE.Mesh(new THREE.CylinderGeometry(.16,.18,.22,12),new THREE.MeshToonMaterial({color:0xb64237,gradientMap:ramp}));hat.position.y=.31;head.add(hat)}
    else if(accessory===2){const halo=new THREE.Mesh(new THREE.TorusGeometry(.22,.035,7,18),new THREE.MeshToonMaterial({color:0xd8ae52,gradientMap:ramp}));halo.position.y=.2;head.add(halo)}
    else{const top=new THREE.Mesh(new THREE.SphereGeometry(.1,8,7),new THREE.MeshToonMaterial({color:0x75a997,gradientMap:ramp}));top.position.set(0,.22,0);head.add(top)}
    const shadow=new THREE.Mesh(new THREE.CircleGeometry(.33,16),new THREE.MeshBasicMaterial({color:0x1c1712,transparent:true,opacity:.2,depthWrite:false}));shadow.rotation.x=-Math.PI/2;shadow.position.y=.03;g.add(shadow);
    const token={group:g,head,index,from:new THREE.Vector3(),to:new THREE.Vector3(),start:0,duration:0,rest:g.position.clone()};tokens.set(player.id,token);return token;
  }
  function slotPosition(pos,slot){const base=positions[pos]||positions[0],offsets=[[-.22,-.18],[.22,-.18],[-.22,.18],[.22,.18],[0,-.25],[0,.25],[-.27,0],[.27,0]];const o=offsets[slot%8];return new THREE.Vector3(base.x+o[0],.47,base.z+o[1])}
  function setState(next){state=next;if(!next)return;next.players.forEach((p,i)=>{const t=tokens.get(p.id)||makeToken(p,i);const dest=slotPosition(p.position,i);if(t.to.distanceToSquared(dest)>.001){t.from.copy(t.group.position);t.to.copy(dest);t.start=performance.now();t.duration=reduce?1:540}t.group.visible=!p.out;t.index=i});
    tileGroups.forEach((rec,i)=>{const owner=next.owner[i],built=next.buildings[i]||0,key=`${owner||''}:${built}`;if(key===rec.key)return;rec.key=key;if(rec.houseGroup){rec.g.remove(rec.houseGroup);rec.houseGroup=null}if(owner){const p=next.players.find(x=>x.id===owner);if(!p)return;const h=new THREE.Group();rec.g.add(h);const count=built===5?1:built;for(let n=0;n<count;n++){const x=rec.tile.kind==='property'?-.27+(n%2)*.18:0,z=.2+(n%3)*.12,y=.08;const house=new THREE.Group();house.position.set(x,y,z);h.add(house);const box=new THREE.Mesh(new THREE.BoxGeometry(.13,.11,.12),new THREE.MeshToonMaterial({color:0xf3e1b7,gradientMap:ramp}));box.position.y=.06;house.add(box);const roof=new THREE.Mesh(new THREE.ConeGeometry(.095,.12,4),new THREE.MeshToonMaterial({color:built===5?0xb63e32:p.color,gradientMap:ramp}));roof.position.y=.16;roof.rotation.y=Math.PI/4;house.add(roof)}rec.houseGroup=h}});
    const key=(next.dice||[]).join(':');if(key&&key!==diceKey){diceKey=key;diceMeshes.forEach((d,i)=>{const v=next.dice?.[i]||1;showPips(d,v);d.userData.spinStart=performance.now();d.userData.spinFrom=reduce?0:Math.PI*5.3+i*.8;d.rotation.set(d.userData.spinFrom,d.userData.spinFrom*.7,d.userData.spinFrom*.45)})}
  }
  const resize=()=>{const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);const aspect=w/h;if(aspect>1){camera.left=-7*aspect/1.35;camera.right=7*aspect/1.35;camera.top=7;camera.bottom=-7}else{camera.left=-7;camera.right=7;camera.top=7/aspect*0.82;camera.bottom=-7/aspect*0.82}camera.zoom=aspect<.72?.78:1;camera.updateProjectionMatrix()};const ro=new ResizeObserver(resize);ro.observe(host);resize();
  function pointerDown(e){pointer.x=(e.clientX/canvas.clientWidth)*2-1;pointer.y=-(e.clientY/canvas.clientHeight)*2+1;ray.setFromCamera(pointer,camera);const hit=ray.intersectObjects(tileMeshes,false)[0];if(hit){selected=hit.object.userData.tileIndex;onTile?.(selected)}}
  canvas.addEventListener('pointerup',pointerDown);canvas.addEventListener('wheel',e=>{e.preventDefault();camera.zoom=clamp(camera.zoom+(e.deltaY<0?.06:-.06),.72,1.35);camera.updateProjectionMatrix()},{passive:false});
  function tick(now){if(disposed)return;frame=requestAnimationFrame(tick);const dt=Math.min(.05,(now-last)/1000);last=now;
    tokens.forEach(t=>{if(t.duration){const u=clamp((now-t.start)/t.duration,0,1),e=ease(u);t.group.position.lerpVectors(t.from,t.to,e);const squash=u<1&&!reduce?1+Math.sin(Math.PI*u)*.12:1;t.group.scale.set(1/squash,squash,1/squash);if(u>=1)t.duration=0}else if(!reduce){t.head.rotation.z=Math.sin(now/900+t.index)*.04}});
    diceMeshes.forEach(d=>{const u=clamp((now-(d.userData.spinStart||0))/(reduce?1:650),0,1),e=ease(u),from=d.userData.spinFrom||0;d.rotation.set(from*(1-e),from*.7*(1-e),from*.45*(1-e));if(state?.phase==='roll'&&!reduce)d.position.y=.92+Math.sin(now/120)*.04*(1-u)});
    renderer.render(scene,camera)
  }frame=requestAnimationFrame(tick);
  return{setState,setMotion(value){reduce=!!value},reset(){camera.zoom=1;resize()},dispose(){disposed=true;cancelAnimationFrame(frame);ro.disconnect();canvas.removeEventListener('pointerup',pointerDown);renderer.dispose()}};
}
