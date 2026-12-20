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
 return folder+'/'+String(n).padStart(3,'0')+'.webp?v=1920b';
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
starter.src='spin/0.webp';
async function preloadOrbit(){
 if(local)return; // file: blocks fetch; use neighbouring local images directly.
 for(const k of [0,3,1,4,2,5,6,9,7,10,8,11]){
   try{
     const response=await fetch('spin/'+spinSize+'-'+k+'.bin',{priority:'low'});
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
let clearing=null,front=-.14,shake;
flakesButton.onclick=()=>{
 fall=!fall;
 flakesButton.setAttribute('aria-pressed',String(fall));
 flakesButton.title=fall?'Zastavit sněžení':'Zatřást a spustit sněžení';
 clearing=fall?null:performance.now();
 if(!fall)return;
 front=-.14;
 snow.hidden=false;
 shake?.cancel();
 if(!reduced){
   const poses=[[0,0,0],[-1.3,-.6,-1.7],[1.5,.3,1.9],[-1.15,-.4,-1.4],[.9,.2,1.1],[-.55,0,-.7],[.3,-.1,.35],[-.1,0,-.14],[0,0,0]];
   shake=stage.animate(poses.map(([x,y,r])=>({transform:'translate('+x+'vmin,'+y+'vmin) rotate('+r+'deg)',easing:'ease-in-out'})),540);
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
  case 'ArrowRight':case 'ArrowLeft':stopSpin();dir=e.key==='ArrowRight'?1:-1;angle=wrap(angle+dir);dirty=true;break;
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
 uniform float size,clearFront;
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
    mask*=opacity.y*smoothstep(clearFront,clearFront+.18,uv.y);
    mask*=smoothstep(0.,.04,t)*(1.-smoothstep(.94,1.,t));
    float nearSide=smoothstep(.04,.44,depth);
    float roof=.316+.15*smoothstep(.08,.30,abs(uv.x-.5));
    mask*=mix(1.-smoothstep(roof-.06,roof,uv.y),1.,nearSide);
    soft=smoothstep(.24,1.,abs(depth));
    power=mask*(.46+.47*seed.w)*(1.-.53*soft);
    gl_PointSize=clamp(size*(.00185+.00225*seed.w)*(1.+1.03*soft),1.25,10.);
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
 const data=new Float32Array(6*10000),flakes=new Float32Array(6*10000);
 for(let i=0;i<flakes.length;i+=6){
   const a=Math.random()*2*Math.PI,r=Math.sqrt(Math.random())*.975,h=Math.sqrt(1-r*r);
   flakes.set([Math.cos(a)*r,Math.sin(a)*r,h,h+Math.min(.44,h),Math.random(),Math.random()],i);
 }
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,data.byteLength,gl.DYNAMIC_DRAW);
 for(const [name,n,offset] of [['seed',4,0],['opacity',2,16]]){
   const loc=gl.getAttribLocation(program,name);
   gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,n,gl.FLOAT,false,24,offset);
 }
 const size=gl.getUniformLocation(program,'size'),edge=gl.getUniformLocation(program,'clearFront');
 gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
 return count=>{
   const [rx,ry]=bankAxes(),angle=shown*Math.PI/180,cs=Math.cos(angle),sn=Math.sin(angle);
   let j=0;
   for(let i=0;i<count*6;i+=6){
     const phase=flakes[i+4],sizeSeed=flakes[i+5],span=flakes[i+3];
     const t=(phase+snowTime*(.016+.012*sizeSeed)/span)%1,z=flakes[i+2]-t*span;
     const w=Math.sin(snowTime*.67+phase*90)*.012;
     const x=cs*flakes[i]-sn*flakes[i+1]+w,y=sn*flakes[i]+cs*flakes[i+1]+w*.57;
     const fade=snowClearance(x,y,z,rx,ry);
     if(!fade)continue;
     data[j++]=x;data[j++]=y;data[j++]=z;data[j++]=sizeSeed;data[j++]=t;data[j++]=fade;
   }
   gl.viewport(0,0,snow.width,snow.height);gl.clear(gl.COLOR_BUFFER_BIT);
   gl.uniform1f(size,snow.width);gl.uniform1f(edge,front);
   gl.bufferSubData(gl.ARRAY_BUFFER,0,data.subarray(0,j));
   gl.drawArrays(gl.POINTS,0,j/6);
 }
}
function fallbackSnow(){
 const g=snow.getContext('2d'),points=Array.from({length:1550},()=>[Math.random(),Math.random(),Math.random()]);
 return ()=>{
   const s=snow.width;g.clearRect(0,0,s,s);g.save();g.scale(s,s);g.beginPath();g.arc(.5,.456,.39,0,Math.PI*2);g.clip();
   g.fillStyle='#f8fcff99';
   const [rx,ry]=bankAxes(),angle=shown*Math.PI/180;
   for(const [a,b,c] of points){
      const theta=a*2*Math.PI+angle,r=Math.sqrt(b)*.975,top=Math.sqrt(1-r*r);
      const x=Math.cos(theta)*r,y=Math.sin(theta)*r,span=top+Math.min(.44,top);
      const z=top-((c+snowTime*(.016+.012*a)/span)%1)*span;
      const scale=.37646/(1-(.965926*y+.258819*(z+.105))/3.46);
      const u=.5+x*scale,v=.5-(.965926*(z+.105)-.258819*y)*scale;
      if(v>.34 && y<.22)continue;
      g.globalAlpha=clamp((v-front)/.18,0,1);
      if(snowClearance(x,y,z,rx,ry)>0)g.fillRect(u,v,.001+c*.0018,.001+c*.0018);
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
 if(clearing!==null){
   const progress=clamp((now-clearing)/1700,0,1);
   front=-.14+progress;
   if(progress===1){clearing=null;snow.hidden=true}
 }
 if(fall||clearing!==null){
   snowTime+=dt;paintSnow(count);
   slow=clamp(slow+(dt>.037?2:-1),0,100);
   if(slow>55&&count>2600){count=Math.floor(count*.78);slow=0}
 }
 requestAnimationFrame(loop)
}

requestAnimationFrame(loop);



