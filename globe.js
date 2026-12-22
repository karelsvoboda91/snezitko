'use strict';
const $=id=>document.getElementById(id), stage=$('stage'),orb=$('orb'),first=$('first'),castle=$('castle'),ctx=castle.getContext('2d');
let snow=$('snow');
const touch=matchMedia('(pointer:coarse)').matches,reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const small=touch||innerWidth<740, saving=navigator.connection?.saveData, clamp=(x,a,b)=>Math.max(a,Math.min(x,b)),wrap=x=>(x%360+360)%360;
let angle=0,zoom=1,fall=false,dir=1,snowTime=0;
const pointers=new Map();
let speed=0,lastMove=0,coast=null;
const coastMs=330;
function stopSpin(){
 speed=0;
 if(coast){coast=null;finishTurn();dirty=true}
}
function resize(){
 const c=$('night'),d=Math.min(devicePixelRatio,2),g=c.getContext('2d');
 c.width=innerWidth*d;c.height=innerHeight*d;g.scale(d,d);
 let seed=61728;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let i=0;i<innerWidth*innerHeight/2250;i++){
   const x=rand()*innerWidth,y=rand()*innerHeight,r=.32+.89*rand()**4;
   g.fillStyle=rand()<.22?'#ffdeaa':'#d0e4ff';g.globalAlpha=.25+.7*rand();
   g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
   if(r>1.08){g.globalAlpha*=.45;g.fillRect(x-4,y-.35,8,.7);g.fillRect(x-.35,y-4,.7,8)}
 }
 const size=clamp(Math.round(orb.offsetWidth*d),350,small?880:1360);
 snow.width=snow.height=size;
 transform();
}
function transform(){
 orb.style.transform='scale('+zoom+')';
}
function magnify(z){
 stopSpin();
 zoom=clamp(z,1,1.6);dirty=true;transform();

}
addEventListener('resize',resize);resize();
// Every step is a separate Unreal render. Only display complete, decoded frames.
const cache=new Map(),pending=new Set(),failed=new Set();
let shown=0,stamp='',dirty=true;
const stepOf=a=>Math.round(wrap(a))%360;
const distance=(a,b)=>Math.abs(wrap(a-b+180)-180);
function path(folder,step){
 const n=wrap(step);
 return folder+'/'+String(n).padStart(3,'0')+'.webp?v=jas23svetla27';
}
function fetchFrame(folder,i){
 const n=wrap(i),key=path(folder,n);
 if(cache.has(key)||pending.has(key)||failed.has(key)||pending.size>=4)return;
 pending.add(key);
 const im=new Image();im.decoding='async';
 im.onerror=()=>{failed.add(key);pending.delete(key);dirty=true};
 im.onload=async()=>{
    try{await im.decode()}catch{}
    pending.delete(key);dirty=true;
    if(!im.naturalWidth){failed.add(key);return}
    cache.set(key,{im,n,folder});
    // A decoded 1920px frame takes about 14 MiB. Keep the current view and its neighbours.
    if(cache.size>(small?2:3)){
       const target=stepOf(angle);
       let far=-1,drop;
       for(const [k,item] of cache){
          const dist=distance(target,item.n);
          if(dist>far&&k!==key){drop=k;far=dist}
       }
       cache.delete(drop);
    }
 };
 im.src=key;
}
// Keep the full turn compressed. Decode only a moving window, nearest first.
const weak=small&&(saving||navigator.deviceMemory<=4||navigator.hardwareConcurrency<=4||
                    (!navigator.deviceMemory&&!navigator.hardwareConcurrency));
const spinSize=weak?600:840,limit=weak?5:9;
const packs=new Map(),previews=new Map(),decoding=new Set();
const local=location.protocol==='file:';
let starter=new Image();
starter.onload=()=>{dirty=true};
starter.src='spin/0.webp?v=jas23svetla27';
async function preloadOrbit(){
 if(local)return; // file: blocks fetch; use neighbouring local images directly.
 for(const k of [0,3,1,4,2,5,6,9,7,10,8,11]){
   try{
     const response=await fetch('spin/'+spinSize+'-'+k+'.bin?v=jas23svetla27',{priority:'low'});
     if(!response.ok)throw Error(response.status);
     const bytes=await response.arrayBuffer(),view=new DataView(bytes);
     let offset=0;
     for(let j=0;j<30;j++){
       if(view.getUint32(offset)!==0x52494646)throw Error('RIFF');
       const length=view.getUint32(offset+4,true)+8;
       if(offset+length>bytes.byteLength)throw Error('WebP');
       packs.set(12*j+2*(k%6)+Math.floor(k/6),new Uint8Array(bytes,offset,length));
       offset+=length;
     }
     dirty=true;
   }catch(error){console.warn('Preview bundle',k,error)}
 }
}
preloadOrbit();
async function decodePreview(n){
 decoding.add(n);
 let im,url;
 try{
   if(local){
     im=new Image();im.src=path('mobile',n);await im.decode();
   }else{
     const blob=new Blob([packs.get(n)],{type:'image/webp'});
     if(window.createImageBitmap)im=await createImageBitmap(blob);
     else{
       im=new Image();url=URL.createObjectURL(blob);im.src=url;await im.decode();
     }
   }
   previews.set(n,im);
   if(previews.size>limit){
     const target=stepOf(angle);
     let far=-1,drop;
     for(const id of previews.keys()){
       const d=distance(id,target);
       if(id!==n&&d>far){far=d;drop=id}
     }
     previews.get(drop).close?.();previews.delete(drop);
   }
 }catch{
   packs.delete(n);
   if(local)badLocal.add(n);
 }finally{
   if(url)URL.revokeObjectURL(url);
   decoding.delete(n);dirty=true;
 }
}
const badLocal=new Set();
function prepareSpin(i){
 if(!local&&!packs.size)return;
 let found=0;
 // Walk outwards from the target, favouring the current direction.
 for(let j=0;j<360&&found<limit&&decoding.size<2;j++){
   const n=wrap(i+dir*(j%2?(j+1)/2:-j/2));
   if(local?badLocal.has(n):!packs.has(n))continue;
   found++;
   if(!previews.has(n)&&!decoding.has(n))decodePreview(n);
 }
}
// If a slow connection still lacks the final degree, sharpen the visible
// preview rather than advancing to an unseen angle when the download ends.
function finishTurn(){
 const target=stepOf(angle);
 angle=(!local&&!packs.has(target)&&stamp&&distance(target,shown)<=6)?shown:target;
}
let settle=0,waiting=false,lastTarget=-1;
function display(){
 if(!dirty)return;
 dirty=false;
 const i=stepOf(angle);
 let folder=(small||saving)&&zoom<=1.18?'mobile':'frames';
 if(failed.has(path(folder,i)))folder=folder==='mobile'?'frames':'mobile';
 const key=path(folder,i);
 const moving=pointers.size>0||!!coast;
 if(i!==lastTarget||moving){
   clearTimeout(settle);
   waiting=lastTarget!==-1;
   lastTarget=i;
   if(waiting)settle=setTimeout(()=>{waiting=false;dirty=true},110);
 }
 if(!moving&&!waiting)fetchFrame(folder,i);
 if(moving||waiting||!cache.has(key))prepareSpin(i);
 if(key===stamp)return;
 const full=cache.get(key);
 if(full&&(!moving||!previews.size)){
   stamp=key;shown=i;
   const w=full.im.naturalWidth;
   if(castle.width!==w)castle.width=castle.height=w;
   ctx.drawImage(full.im,0,0);
 }else{
   let best,delta=distance(i,shown);
   for(const [n,im] of previews){
     const d=distance(i,n);
     if(d<delta||(n===shown&&stamp==='starter')){best={n,im};delta=d}
   }
   if(!best){
     if(!starter?.naturalWidth)return;
     const j=Math.round(i/12)%30;
     if(distance(i,j*12)>=delta)return;
     shown=j*12;stamp='starter';
     if(castle.width!==300)castle.width=castle.height=300;
     ctx.drawImage(starter,j%6*300,Math.floor(j/6)*300,300,300,0,0,300,300);
   }else{
     shown=best.n;stamp='spin/'+shown;
     if(castle.width!==spinSize)castle.width=castle.height=spinSize;
     ctx.drawImage(best.im,0,0,spinSize,spinSize);
     if(packs.size===360||local)starter=null;
   }
 }
 if(!first.hidden){first.hidden=true;performance.mark('globe-frame')}
}
const hint=$('hint'),flakesButton=$('flakes');
let clearing=null,shake,stirAge=0;
flakesButton.onclick=()=>{
 flakesButton.classList.add('used');
 fall=!fall;
 flakesButton.setAttribute('aria-pressed',String(fall));
 flakesButton.title=fall?'Zastavit sněžení':'Zatřást a spustit sněžení';
 clearing=fall?null:0;
 if(!fall)return;
 stirAge=0;
 tossSnow();
 snow.hidden=false;
 shake?.cancel();
 if(!reduced){
   const poses=[[0,0,0],[-1.9,-1,-2.7],[2.5,.7,3.3],[-2.2,-1.3,-3],[1.8,.7,2.4],[-1.25,-.6,-1.65],[.74,.35,1],[-.4,-.14,-.5],[.16,0,.2],[0,0,0]];
   shake=stage.animate(poses.map(([x,y,r])=>({transform:'translate('+x+'vmin,'+y+'vmin) rotate('+r+'deg)',easing:'ease-in-out'})),680);
 }
};
stage.oncontextmenu=e=>e.preventDefault();
const metric=()=>{
 const [a,b=a]=pointers.values();
 return [(a.x+b.x)/2,Math.hypot(a.x-b.x,a.y-b.y)];
};
stage.onpointerdown=e=>{
 stopSpin();lastMove=e.timeStamp;
 stage.setPointerCapture(e.pointerId);
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});dirty=true;
};
stage.onpointermove=e=>{
 if(!pointers.has(e.pointerId))return;
 const [x,d]=metric();
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 const [u,r]=metric();
 if(pointers.size>1){
   if(d>2&&r>2)magnify(zoom*r/d);
 }else{
   const da=-(u-x)*210/(orb.offsetWidth*zoom);
   const ms=Math.max(4,e.timeStamp-lastMove);
   lastMove=e.timeStamp;
   if(ms>100||da*speed<0)speed=0;
   speed+=(da/ms-speed)*(1-Math.exp(-ms/40));
   angle=wrap(angle+da);
   if(da){dir=Math.sign(da);hint.classList.add('hide')}
   dirty=true;
 }
};
stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>{
 if(!pointers.delete(e.pointerId))return;
 const drift=clamp(speed*(coastMs/3)*(1-clamp((e.timeStamp-lastMove)/90,0,1)),-10,10);
 if(!pointers.size){
   if(e.type==='pointerup'&&!reduced&&Math.abs(drift)>=.5){
     coast={start:performance.now(),from:angle,drift};
   }else finishTurn();
 }
 speed=0;lastMove=e.timeStamp;
 dirty=true;
};
stage.addEventListener('wheel',e=>{e.preventDefault();magnify(zoom*Math.exp(-clamp(e.deltaY,-150,150)*.002))},{passive:false});
stage.ondblclick=()=>magnify(zoom>1?1:1.6);
addEventListener('keydown',e=>{
 if(e.target.tagName==='BUTTON'&&[' ','Enter'].includes(e.key))return;
 switch(e.key){
  case 'ArrowRight':case 'ArrowLeft':hint.classList.add('hide');stopSpin();dir=e.key==='ArrowRight'?1:-1;angle=wrap(angle+dir);dirty=true;break;
  case '+':case '=':magnify(zoom*1.25);break;
  case '-':magnify(zoom/1.25);break;
  default:return;
 }e.preventDefault()
});

// The UE camera starts at (9100,11600) looking towards (700,-100).
// Use the decoded frame's angle even if rendering lags behind the pointer.
function bankAxes(){
 const a=Math.atan2(-84,117)-shown*Math.PI/180;
 return [Math.cos(a),Math.sin(a)];
}
// Signed clearance along the segment from a flake to the camera. All
// distances are in globe radii. Above the tallest roof the ray is clear.
function snowClearance(x,y,z,rx,ry){
 let gap=1;
 const step=.035/(3.3421-y);
 let u=(rx*x-ry*y+1)*bankSize/2,v=(ry*x+rx*y+1)*bankSize/2;
 const du=((1-ry*3.3421)*bankSize/2-u)*step;
 const dv=((1+rx*3.3421)*bankSize/2-v)*step;
 const dz=(.7905-z)*step;
 for(;y<=1&&z<.56;y+=.035,z+=dz,u+=du,v+=dv){
   if(u<0||v<0||u>=bankSize||v>=bankSize)break;
   gap=Math.min(gap,z+.5-bankHeight[(v|0)*bankSize+(u|0)]*.005);
   if(gap<=.008)return 0;
 }
 return clamp((gap-.008)/.035,0,1);
}
// Position and velocity stay in model coordinates as the camera moves.
// Each flake stores x,y,z, vx,vy,vz, size, phase and opacity.
const stride=9,particles=new Float32Array(stride*10000),data=new Float32Array(6*10000);
function floorAt(x,y){
 const u=clamp(Math.floor((x+1)*bankSize/2),0,bankSize-1);
 const v=clamp(Math.floor((y+1)*bankSize/2),0,bankSize-1);
 return bankHeight[v*bankSize+u]*.005-.49;
}
function spawn(i,launch){
 const f=particles,r=Math.sqrt(Math.random())*.956,a=Math.random()*2*Math.PI;
 const x=r*Math.cos(a),y=r*Math.sin(a),top=Math.sqrt(.98-r*r);
 const bottom=Math.max(-top,floorAt(x,y)),span=top-bottom;
 f[i]=x;f[i+1]=y;
 f[i+2]=launch?bottom+span*(.02+.32*Math.random()):top-.002;
 f[i+3]=0;f[i+4]=0;f[i+5]=0;
 f[i+6]=Math.random();f[i+7]=Math.random()*6.283185;f[i+8]=0;
}
function tossSnow(){
 const f=particles;
 for(let i=0;i<count*stride;i+=stride){
   if(f[i+8]<=0)spawn(i,true);
   const kick=reduced ? .12 : 1;
   f[i+3]=kick*(Math.random()-.5)*.8;
   f[i+4]=kick*(Math.random()-.5)*.8;
   f[i+5]=(.18+2.55*Math.random()**1.25)*(reduced ? .5 : 1);
 }
}
function simulateSnow(dt){
 const f=particles,[rx,ry]=bankAxes();
 const swirl=reduced?0:Math.exp(-stirAge*.88);
 const settle=fall?0:1-Math.exp(-clearing*1.35);
 const drag=1-Math.exp(-2.25*dt),turn=1-Math.exp(-4*dt);
 let j=0,alive=0;
 for(let i=0;i<count*stride;i+=stride){
   if(f[i+8]<0)continue;
   let x=f[i],y=f[i+1],z=f[i+2];
   const size=f[i+6],phase=f[i+7],wave=snowTime*(.9+.65*size)+phase;
   const flutter=Math.sin(wave),sway=Math.cos(.73*wave);
   // A rotating current breaks into smaller eddies as the water slows.
   const spin=swirl*(1.9+.5*flutter+.65*z);
   const vx=.017*flutter-spin*y+swirl*.42*Math.sin(5*z+2*y+wave);
   const vy=.016*sway+spin*x+swirl*.42*Math.cos(4*x-3*z+wave);
   const vz=swirl*.52*Math.sin(5*y+3*x+wave)-(.032+.034*size)*(1+settle*2.9);
   f[i+3]+=(vx-f[i+3])*turn;f[i+4]+=(vy-f[i+4])*turn;
   f[i+5]+=(vz-f[i+5])*drag;
   x+=f[i+3]*dt;y+=f[i+4]*dt;z+=f[i+5]*dt;
   // Dampen the outward component at the glass, preserving tangential flow.
   const r2=x*x+y*y+z*z;
   if(r2>.98){
     const k=Math.sqrt(.98/r2);x*=k;y*=k;z*=k;
     const impact=1.2*Math.max(0,x*f[i+3]+y*f[i+4]+z*f[i+5])/.98;
     f[i+3]-=impact*x;f[i+4]-=impact*y;f[i+5]-=impact*z;
   }
   const gap=z-floorAt(x,y);
   if(gap<=0){
     if(fall)spawn(i,false);else f[i+8]=-1;
     continue;
   }
   alive++;
   f[i]=x;f[i+1]=y;f[i+2]=z;
   f[i+8]=Math.min(1,f[i+8]+dt*3.4);
   const u=rx*x+ry*y,v=-ry*x+rx*y;
   const fade=snowClearance(u,v,z,rx,ry)*Math.min(1,gap/.032);
   if(!fade)continue;
   data[j++]=u;data[j++]=v;data[j++]=z;data[j++]=size;
   data[j++]=f[i+8];data[j++]=fade;
 }
 if(!fall&&!alive){clearing=null;snow.hidden=true}
 return j;
}
function makeSnow(){
 if(!window.WebGLRenderingContext)return fallbackSnow();
 const gl=snow.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:true,powerPreference:'low-power'});
 if(!gl)return fallbackSnow();
 const program=gl.createProgram();
 function compile(type,src){
    const sh=gl.createShader(type);gl.shaderSource(sh,src);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(program,sh);
 }
 compile(gl.VERTEX_SHADER,`
 precision highp float;
 attribute vec4 seed;
 uniform float size;
 attribute vec2 opacity;
 varying float power,soft;
 void main(){
    float x=seed.x,y=seed.y,z=seed.z,t=opacity.x;
    float depth=.965926*y+.258819*(z+.105);
    float viewZ=.965926*(z+.105)-.258819*y;
    float scale=.37646/(1.-depth/3.46);
    vec2 uv=vec2(.5)+vec2(x,-viewZ)*scale;
    float edge=length(uv-vec2(.5,.456));
    float mask=1.-smoothstep(.382,.394,edge);
    mask*=opacity.y*t;
    float nearSide=smoothstep(.04,.44,depth);
    float roof=.316+.15*smoothstep(.08,.30,abs(uv.x-.5));
    mask*=mix(1.-smoothstep(roof-.06,roof,uv.y),1.,nearSide);
    soft=smoothstep(.24,1.,abs(depth));
    power=mask*(.46+.47*seed.w)*(1.-.53*soft);
    gl_PointSize=1.10*clamp(size*(.00185+.00225*seed.w)*(1.+1.03*soft),1.25,10.);
    gl_Position=vec4(uv.x*2.-1.,1.-uv.y*2.,0.,1.);
 }`);
 compile(gl.FRAGMENT_SHADER,`
 precision mediump float;
 varying float power,soft;
 void main(){
    vec2 q=gl_PointCoord*2.-1.;
    float d=dot(q,q);
    float alpha=power*mix(pow(max(0.,1.-d),1.6),exp(-3.9*d)*max(0.,1.-d*d),soft);
    gl_FragColor=vec4(.95,.976,1.,alpha);
 }`);
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,data.byteLength,gl.DYNAMIC_DRAW);
 for(const [name,n,offset] of [['seed',4,0],['opacity',2,16]]){
   const loc=gl.getAttribLocation(program,name);
   gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,n,gl.FLOAT,false,24,offset);
 }
 const size=gl.getUniformLocation(program,'size');
 gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
 return j=>{
   gl.viewport(0,0,snow.width,snow.height);gl.clear(gl.COLOR_BUFFER_BIT);
   gl.uniform1f(size,snow.width);
   gl.bufferSubData(gl.ARRAY_BUFFER,0,data.subarray(0,j));
   gl.drawArrays(gl.POINTS,0,j/6);
 }
}
function fallbackSnow(){
 const g=snow.getContext('2d');
 return j=>{
   const s=snow.width;g.clearRect(0,0,s,s);g.save();g.scale(s,s);g.beginPath();g.arc(.5,.456,.39,0,Math.PI*2);g.clip();
   g.fillStyle='#f8fcff99';
   for(let i=0;i<j;i+=6){
      const x=data[i],y=data[i+1],z=data[i+2],w=1.10*(.0015+data[i+3]*.002);
      const scale=.37646/(1-(.965926*y+.258819*(z+.105))/3.46);
      const u=.5+x*scale,v=.5-(.965926*(z+.105)-.258819*y)*scale;
      if(v>.34 && y<.22)continue;
      g.globalAlpha=data[i+4]*data[i+5];
      g.fillRect(u,v,w,w);
   }
   g.restore();
 }
}
let paintSnow,count=small?5400:10000,last=0,slow=0;
function useCanvasSnow(){
 // A canvas that already had a GL context cannot be switched to 2D.
 const layer=snow.cloneNode(false);
 snow.replaceWith(layer);snow=layer;
 paintSnow=fallbackSnow();
}
snow.addEventListener('webglcontextlost',useCanvasSnow,{once:true});
try{paintSnow=makeSnow()}catch(error){console.warn(error);useCanvasSnow()}
function loop(now){
 const dt=Math.min(.075,(now-last)/1000);last=now;
 if(coast){
   const t=clamp((now-coast.start)/coastMs,0,1);
   angle=wrap(coast.from+coast.drift*(1-(1-t)**3));
   dirty=true;
   if(t===1)stopSpin();
 }
 display();
 if(fall||clearing!==null){
   if(!fall)clearing+=dt;
   stirAge+=dt;snowTime+=dt;
   paintSnow(simulateSnow(dt));
   slow=clamp(slow+(dt>.037?2:-1),0,100);
   if(fall&&slow>55&&count>2600){count=Math.floor(count*.78);slow=0}
 }
 requestAnimationFrame(loop)
}

requestAnimationFrame(loop);



