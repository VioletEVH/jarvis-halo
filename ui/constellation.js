// All three layers share a centre. The distant field only repaints
// when the viewport or palette changes; the body moves inside the outer tracks.
(() => {
'use strict';
const cv=document.getElementById('core'),field=document.getElementById('field'),sky=document.getElementById('sky');
const g=cv.getContext('2d'),bg=field.getContext('2d',{alpha:false});
const {sin,cos,PI,abs,min,max,exp}=Math, tau=PI*2;
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let w=0,h=0,d=1,X,Y,R,T,zone,dirty=true,stamp=0,t=0,drag=null,az=0,tilt=0;
let theme='pearl',paused=false,state='idle',f=0,energy=0,raf=0;
let scene='',helper='Jarvis',pose='idle',variant='',mix=0,nodes;
const palettes={
 pearl:['#65ebde','#c0f8ff','#537fff','#e5f0ff','#77aaff','#ffe0b4','#b3c5ff'],
 lunar:['#cae5ff','#f7f5ff','#619cff','#f2f1ff','#aeb7ff','#b4f8fc','#c0d5ff'],
 amethyst:['#df8ed7','#dfcfff','#9c75fb','#fff2ff','#ba91ff','#ffc5d2','#df92ff'],
 mono:Array(7).fill('#ededed')
};
let seed=26118;
const rnd=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
const dust=Array.from({length:4050},()=>[rnd(),rnd(),rnd(),rnd(),rnd(),rnd()]);
function wake(){if(!raf&&!document.hidden&&w&&h)raf=requestAnimationFrame(draw)}
function resize(){
 w=cv.clientWidth;h=cv.clientHeight;
 if(!w||!h)return;
 d=min(1.65,devicePixelRatio||1);
 for(const c of [field,cv]){
  if(c.width!==Math.round(w*d)||c.height!==Math.round(h*d)){c.width=Math.round(w*d);c.height=Math.round(h*d)}
 }
 zone=sky.getBoundingClientRect();
 if(!zone.width||!zone.height){X=w/2;Y=h*.45;R=w*.4;T=min(R,h*.3)}
 else{
  X=zone.x+zone.width*.5;Y=zone.y+zone.height*.491;
  R=min(zone.width*(w<=980?.402:.459),zone.height*.697);
  T=min(zone.height*.474,R*.913);
 }
 Silk.canvas.hidden=!zone.width||!zone.height||(scene!=='fleet'&&helper==='Selena');
 if(scene==='fleet'&&zone.width&&zone.height){
  nodes=['.sel i','.jar i'].map(sel=>{
   const b=document.querySelector('#fleet '+sel).getBoundingClientRect();
   return {x:b.x+b.width/2,y:b.y+b.height/2,r:min(b.width*.424,b.height*.566)}
  });
  const jar=nodes[1];
  Silk.size(jar.x,jar.y,jar.r,jar.r*.84,min(d*1.28,2.2))
 }else if(!Silk.canvas.hidden){
  const radius=min(zone.width*(w<=980?.387:.337),zone.height*.497);
  if(scene==='atlas')Y-=min(44,zone.height*.08);
  Silk.size(X,Y,radius*(scene==='atlas'?.79:1),radius*(w<=980?.94:.837)*(scene==='atlas'?.79:1),d)
 }else if(scene==='atlas'&&zone.width){
  Y-=min(44,zone.height*.08)
 }
 dirty=true;wake()
}
function spot(c,x,y,r,tone,alpha,blur=false){
 const grad=c.createRadialGradient(x,y,0,x,y,r);
 grad.addColorStop(0,tone);
 if(!blur){grad.addColorStop(.08,tone+'aa');grad.addColorStop(.21,tone+'4c');grad.addColorStop(.49,tone+'14')}
 grad.addColorStop(1,tone+'00');
 c.fillStyle=grad;c.globalAlpha=alpha;c.fillRect(x-r,y-r,2*r,2*r)
}
function flare(c,x,y,r,tone,strength=1){
 spot(c,x,y,r*15,tone,.6*strength);
 spot(c,x,y,r*3,tone,.91*strength);
 c.fillStyle='#fbffff';c.globalAlpha=.97*strength;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
}
function orbit(a,rx,ry,rot){
 let x=cos(a)*rx,y=sin(a)*ry;
 return [x*cos(rot)-y*sin(rot),x*sin(rot)+y*cos(rot)]
}
const tracks=[[1.44,.77,-.23],[1.33,.89,.27],[1.93,.56,-.12],[1.04,1.03,-.52],[1.87,1.19,.19]];
function distant(colors){
 const c=bg;
 c.setTransform(d,0,0,d,0,0);c.globalCompositeOperation='source-over';c.globalAlpha=1;
 c.fillStyle='#101010';c.fillRect(0,0,w,h);
 c.translate(X,Y);c.globalCompositeOperation='lighter';
 spot(c,0,0,T*1.55,colors[2],.04,true);
 // Out-of-focus starlight is strongest by the rim. Keep the type plane dark.
 for(let i=0;i<46;i++){
  const [a,b,q,u,v]=dust[3240+i],theta=tau*a;
  const x=R*cos(theta)*(.79+b*.54),y=T*sin(theta)*(.79+b*.47);
  const radius=(1.2+q*q*6.5)*min(1.4,R/390),hue=colors[i%3?5:4];
  spot(c,x,y,radius*2.2,hue,.045+v*.036,true);
  c.fillStyle=hue;c.globalAlpha=.019+u*.041;
  c.beginPath();c.arc(x,y,radius,0,tau);c.fill()
 }
 c.lineWidth=.65;
 // Fine parallel filaments. Their endpoints show through both instruments.
 for(let i=0;i<145;i++){
  const [a,b,u,l,k,j]=dust[i+2100];
  const x=(a-.5)*w*1.12,y=(b-.8)*h,len=(.22+l*.9)*h;
  const hue=colors[i%7],grad=c.createLinearGradient(x,y,x,y+len);
  grad.addColorStop(0,hue+'00');grad.addColorStop(.4,hue+'8a');grad.addColorStop(.8,hue);grad.addColorStop(1,hue+'00');
  const attenuation=abs(x)>R*1.12?.55:1;
  c.globalAlpha=(.10+k*k*.31)*attenuation;
  c.fillStyle=grad;c.fillRect(x,y,.45+u*.55,len);
  c.fillStyle=hue;c.fillRect(x,y+len*.71,.75,3+j*14);
  if(i%4===0)flare(c,x,y+len*.71,1+u,hue,.7*attenuation);
  if(i%3===1){
   const py=y+len*.42;
   c.globalAlpha=.78*attenuation;c.fillRect(x,py,1.05,2.5);
   c.globalAlpha=.27*attenuation;c.fillRect(x,py+5,1,2+u*10)
  }
 }
 for(let i=0;i<2300;i++){
  let [a,b,u,l,k,j]=dust[i],x=(a-.5)*w*1.1,y=(b-.5)*h*1.4;
  if(i<1020){x=(a-.5)*R*2.57;y=(b-.5)*T*2.55}
  const scale=abs(x)>R*1.08?.63:1;
  let size=.45+u*u*1.4;
  c.fillStyle=colors[i%7];c.globalAlpha=(.12+.67*k*k)*scale;
  c.fillRect(x,y,size,size);
  if(l<.022)spot(c,x,y,3+j*14,colors[i%7],.02+k*.052,true);
  if(k>.992&&i%2)flare(c,x,y,.7+l*.9,colors[i%7],scale*.75)
 }
 tracks.forEach(([rx,ry,rot],i)=>{
  c.strokeStyle=i%2?colors[1]:colors[6];c.lineWidth=.64;
  c.globalAlpha=[.34,.26,.25,.2,.19][i];
  c.beginPath();c.ellipse(0,0,R*rx,T*ry,rot,0,tau);c.stroke();
  c.fillStyle=colors[1];c.globalAlpha=.34;
  for(let n=0;n<120;n++){
   let [px,py]=orbit(tau*n/120,R*rx,T*ry,rot);
   const size=n%10?1:2;
   c.fillRect(px-size/2,py-size/2,size,size)
  }
 });
 c.globalAlpha=1;dirty=false;
}
function pinpoints(colors){
 const k=min(1,R/320);
 tracks.forEach(([rx,ry,rot],i)=>{
  const a=[3.73,6,2.12,1.28,5.63][i]+t*[.028,-.031,.023,.037,-.014][i];
  const [x,y]=orbit(a,rx*R,ry*T,rot);
  const hue=colors[[3,0,5,2,1][i]];
  if(i<3&&abs(x)<zone.width*.456&&abs(y)<zone.height*.418&&R>270){
   g.lineWidth=.67;g.strokeStyle=hue;g.globalAlpha=.45;g.beginPath();g.moveTo(x,y);g.lineTo(x,y-24*k);g.stroke();
   g.font='11px Consolas,monospace';g.globalAlpha=.8;g.fillStyle='#dde7ef';g.fillText('0'+(i+1),x+6*k,y-17*k)
  }
  flare(g,x,y,(i<2?2.85:1.5)*k,hue,.9)
 });
 for(let i=0;i<235;i++){
  const [a,b,c,l,j,z]=dust[i+2600];
  const x=(a-.5)*w*1.13,y=(b-.5)*h*1.45;
  const r=.45+1.25*l;
  g.globalAlpha=.1+.72*(.5+.5*sin(t*1.8+c*43));
  g.fillStyle=colors[i%7];g.fillRect(x,y,r,r)
 }
}
function draw(ms){
 raf=0;
 const dt=stamp?min(.1,(ms-stamp)/1000):0;
 if(stamp&&dt<(drag ? .015 : helper==='Selena'&&!scene ? .045 : .031)){wake();return}
 stamp=ms;
 const still=paused||theme==='mono'||reduce.matches;
 const thinking=state==='thinking',speaking=state==='speaking'||state==='listening';
 const rate=still?1:1-exp(-dt*4.1);
 const wanted=['idle','focus'].includes(pose)?'':pose;
 if(still||mix<.045)variant=wanted;
 mix+=((wanted&&wanted===variant?1:0)-mix)*(still?1:1-exp(-dt*7.8));
 f+=((pose==='focus'?1:0)-f)*rate;
 energy+=((speaking?1:0)-energy)*rate;
 if(!still&&!drag)t+=dt*(thinking?1.96:speaking?1.42:.68);
 const colors=palettes[theme]||palettes.pearl;
 if(dirty)distant(colors);
 if(!zone.width||!zone.height)return;
 g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);g.translate(X,Y);g.globalCompositeOperation='lighter';
 pinpoints(colors);
 if(scene==='fleet'){
  window.Origin.paint(g,t,zone,theme);
  const [s,j]=nodes;
  g.save();g.translate(s.x-X,s.y-Y);
  Selena.paint(g,{t,theme,R:s.r,T:s.r*.79,small:true});
  g.restore();g.save();g.translate(j.x-X,j.y-Y);
  Silk.paint(g,t,0,0,0,0,theme);g.restore()
 }else if(helper==='Selena'){
  const k=scene==='atlas'?.77:1;
  Selena.paint(g,{t,az,tilt,f,energy,theme,R:R*k,T:T*k,variant,mix})
 }else Silk.paint(g,t,az,tilt,f,energy,theme,variant,mix);
 if(!still)wake()
}
cv.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0)return;
 cv.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,a:az,b:tilt,moved:false}
});
cv.addEventListener('pointermove',e=>{
 if(!drag||!e.isPrimary)return;
 const x=e.clientX-drag.x,y=e.clientY-drag.y;
 if(Math.abs(x)+Math.abs(y)>4)drag.moved=true;
 if(drag.moved){az=drag.a+x*.006;tilt=drag.b+y*.007;wake()}
});
cv.addEventListener('pointerup',()=>{if(drag&&!drag.moved)document.querySelector('#form').click();drag=null;wake()});
cv.addEventListener('lostpointercapture',()=>drag=null);
cv.addEventListener('keydown',e=>{
 if(scene&&e.key.startsWith('Arrow'))return;
 if(['Enter',' '].includes(e.key)){e.preventDefault();document.querySelector('#form').click()}
 if(e.key.startsWith('Arrow')){
  e.preventDefault();az+=(e.key==='ArrowRight')*.16-(e.key==='ArrowLeft')*.16;tilt+=(e.key==='ArrowDown')*.16-(e.key==='ArrowUp')*.16;wake()
 }
 if(e.key==='Home'){az=tilt=0;wake()}
});
window.Orb={set(config){
 if(theme!==config.palette)dirty=true;
 const changed=scene!==config.scene||helper!==config.helper;
 const switched=helper!==config.helper;
 const from=scene==='fleet'&&switched?nodes?.[config.helper==='Selena'?0:1]:null;
 if(switched){az=tilt=0;mix=0}
 scene=config.scene;helper=config.helper;pose=config.pose;
 if(changed)resize();
 theme=config.palette;paused=config.paused;state=config.state;
 if(changed&&!paused&&theme!=='mono'&&!reduce.matches){
  for(const layer of [cv,Silk.canvas]){
   layer.getAnimations().forEach(a=>a.cancel());
   if(layer.hidden)continue;
   const translate=layer===cv?'':'translate(-50%,-50%) ';
   const start=from?'translate('+(from.x-X)+'px,'+(from.y-Y)+'px) scale(.28)':'scale(.95)';
   layer.style.transformOrigin=layer===cv?X+'px '+Y+'px':'center';
   layer.animate([{opacity:from ? .68 : 0,transform:translate+start},{opacity:1,transform:translate+'scale(1)'}],
    {duration:from?690:350,easing:'cubic-bezier(.22,.74,.19,1)'})
  }
 }
 wake()
}};
Silk.canvas.addEventListener('redraw',wake);
const ro=new ResizeObserver(resize);ro.observe(cv);ro.observe(sky);
reduce.addEventListener('change',wake);document.addEventListener('visibilitychange',wake);resize()
})();
