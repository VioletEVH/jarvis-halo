// A family of closed ribbons. Project a ruled surface, then draw only its fibres.
(() => {
 const cv=document.querySelector('#core'), g=cv.getContext('2d',{alpha:false});
 const pi=Math.PI, tau=2*pi, {cos,sin}=Math, reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let w,h,s,d, t=0, az=0, tilt=0, grab=null, theme='pearl', paused=false, form=0, state='idle',f=0,energy=0, wave=0;
 let raf=0, last=0, seed=87461;
 const random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
 const dots=Array.from({length:1450},()=>[random(),random(),random(),random(),random()]);
 const inks={pearl:['#54f2db','#cafff5','#346aff','#e0ebff','#95b8ff','#4482ff'],amethyst:['#d5acff','#fff1ff','#8853ff','#ffccea','#f35cbb','#afa0ff'],lunar:['#edfaff','#d7eeff','#7892ef','#e5eafe','#7bbef4','#75edff'],mono:Array(6).fill('#eeeeee')};
 function wake(){ if(!raf&&!document.hidden&&w&&h)raf=requestAnimationFrame(frame) }
 function resize(){
  w=cv.clientWidth;h=cv.clientHeight;d=Math.min(2, devicePixelRatio||1);
  cv.width=w*d;cv.height=h*d;s=Math.min(w*.414,h*.464);
  wake();
 }
 function xy(a,r,ex,ey,rot){
  const x=r*ex*cos(a),y=r*ey*sin(a);
  return [x*cos(rot)-y*sin(rot),x*sin(rot)+y*cos(rot)]
 }
 function bloom(x,y,r,color,bright=1){
  const grad=g.createRadialGradient(x,y,0,x,y,r);
  grad.addColorStop(0,color+'bb');grad.addColorStop(.1,color+'60');grad.addColorStop(.38,color+'1c');grad.addColorStop(1,color+'00');
  g.globalAlpha=bright;g.fillStyle=grad;g.fillRect(x-r,y-r,2*r,2*r);
 }
 function pearl(x,y,k,color){
  bloom(x,y,k*11,color,.78);g.globalAlpha=.94;g.fillStyle='#f6ffff';g.beginPath();g.arc(x,y,k,0,tau);g.fill()
 }
 function chart(colors){
  const ink=theme==='mono'?'#ddd':'#cde3ee';
  g.strokeStyle=ink;g.fillStyle=ink;
  // Calibrated arc and fiducials stay fixed as the surface turns.
  const r=s*.985;
  g.lineWidth=.65;
  g.globalAlpha=.19;g.beginPath();
  for(let n=0;n<180;n++){
   const a=n*tau/180,l=n%15===0?7:n%5===0?3.5:1.5;
   g.moveTo(r*cos(a),r*sin(a));g.lineTo((r+l)*cos(a),(r+l)*sin(a))
  }
  g.stroke();
  for(let i=0;i<3;i++){
   const rot=[-.38,.33,1.24][i]+.08*sin(t*.16+i),ex=s*[1.22,1.14,1.015][i],ey=s*[.55,.70,.94][i];
   g.strokeStyle=ink;g.globalAlpha=[.185,.135,.075][i];g.beginPath();g.ellipse(0,0,ex,ey,rot,0,tau);g.stroke();
   const a=[3.8,.43,3.4][i]+t*(.035+i*.012);
   const [x,y]=xy(a,1,ex,ey,rot);
   pearl(x,y,[2.05,1.75,1.5][i],colors[i*2]);
  }
  for (let [a,r,v,u,z] of dots){
   let ang=tau*a+t*(u-.4)*.025,rad=(.13+r*1.15)*s,x=rad*cos(ang)*1.18,y=rad*sin(ang)*.9;
   let k=(.3+v*v*1.2);
   g.fillStyle=colors[(z*6)|0];g.globalAlpha=(.32+.28*cos(12*r+t*.68+v))*(r>.82?.6:1);
   g.fillRect(x,y,k,k)
  }
 }
 function ribbons(colors){
  // Each band has its own axis, twist, tilt, width and phase.
  const a=az+.18*sin(t*.22),b=tilt+.10*cos(t*.19);
  const ca=cos(a),sa=sin(a),cb=cos(b),sb=sin(b), count=s<175?24:37, segments=s<175?110:168;
  const tt=t*.34, breath=.022*sin(t*1.13)+.024*energy;
  const bands=[
   [-.42,.53, .19,.17,.2,0], [.29,.62,.26,.14,2.5,2],
   [-.78,.45,.28,.145,4.1,4],[.76,.48,.30,.14,1.4,3],
   [-.03,.74,.14,.095,3.1,1],[.09,.38,.23,.115,5.4,5]
  ];
  const phase=Math.sin(t*.84);
  for(let i of [5,2,1,4,3,0]){
   const [rot,ratio,amp,width,off,idx]=bands[i], tone=colors[idx];
   const angle=(rot+.19*sin(tt*.81+off))*(1-f)+f*(-.34+.13*phase), sn=sin(angle),cs=cos(angle);
   const pts=[];
   for(let j=0;j<=segments;j++){
    const theta=tau*j/segments, x=cos(theta),y=sin(theta);
    const spin=theta*2+off+tt*(i%2?-1:1);
    const r=.914+.046*sin(spin+.8)+breath + energy*.045*cos(theta*7+t*3+i);
    const bend=amp*sin(spin+.42*sin(theta+tt))+.055*cos(theta*3-tt*.61+i);
    const centX=(r*x+.045*sin(theta*3+tt+off))*(1-f)+f*.94*x;
    const centY=(ratio*y+bend)*(1-f)+f*(.39*y+(idx-2.5)*.117);
    const centZ=(.58*y+.16*cos(spin+tt))*(1-f)+f*.72*y;
    let wind=theta*1.5+off+tt*.42;
    let dx=width*x*cos(wind*2), dy=width*(sin(spin+off)*.36+y*cos(spin+.4)+.76*sin(theta+off+tt)), dz=width*sin(theta+off);
    dy=dy*(1-f)+f*.037;dx=dx*(1-f)+f*.025*x;
    function transform(X,Y,Z){
     const u=(X*cs-Y*sn),v=(X*sn+Y*cs),zz=Z*ca+u*sa;
     return [(u*ca-Z*sa)*s*1.07,(v*cb-zz*sb)*s*.94,zz*cb+v*sb]
    }
    pts.push([...transform(centX,centY,centZ),...transform(dx,dy,dz)])
   }
   const gradient=g.createLinearGradient(-s*.92,-s*.25,s*.92,s*.25);
   gradient.addColorStop(0,tone+'4c');gradient.addColorStop(.26,tone);gradient.addColorStop(.52+.11*sin(tt+i),colors[(idx+1)%6]);gradient.addColorStop(.8,tone);gradient.addColorStop(1,tone+'5e');
   g.strokeStyle=gradient;
   for(let n=0;n<=count;n++){
    let q=n/count*2-1,edge=n===0||n===count;
    g.beginPath();
    for(let j=0;j<=segments;j++){
     const [x,y,z,X,Y]=pts[j]; g.lineTo(x+X*q,y+Y*q)
    }
    g.lineWidth=edge?1.08:.74;
    g.globalAlpha=(edge?.57:.156+.089*cos(n*.41+off)+.041*sin(n*25))*(i===5?.58:i===2?.83:1);
    g.stroke();
    if(edge){g.lineWidth=4.5;g.globalAlpha=.062;g.stroke();g.lineWidth=14;g.globalAlpha=.029;g.stroke()}
   }
   // Spun glass dust: persistent surface coordinates, not frame noise.
   g.fillStyle=tone;
   for(let j=0;j<1000;j++){
    const [r,m,z,u,p]=dots[(j+97*i)%dots.length];
    const v=((r+t*.009)%1)*segments,k=v|0,q=(m*2-1)*(1.1+z*z*.67),pt=pts[k],next=pts[k+1];
    const x=pt[0]+(next[0]-pt[0])*(v-k)+pt[3]*q, y=pt[1]+(next[1]-pt[1])*(v-k)+pt[4]*q;
    g.globalAlpha=(.14+.56*u)*(.64+.35*sin(72*z+t));
    const size=.39+p*p*1.11;
    g.fillRect(x,y,size,size)
   }
   const k=(segments*(.54+.135*i+t*.014)%segments)|0,pt=pts[k];
   pearl(pt[0]+pt[3],pt[1]+pt[4],i%2===0?2.45:1.24,tone);
  }
 }
 function frame(ms){
  raf=0;
  const delta=Math.min(.1,(ms-last)/1000);if(last&&delta<(grab||state!=='idle'?.031:.048)){wake();return}
  last=ms;const still=paused||reduce.matches||theme==='mono';
  const busy=state==='thinking',live=state==='speaking'||state==='listening';
  const rate=still?1:1-Math.exp(-delta*3.1);
  f+=((busy?1:live?0:form)-f)*rate;energy+=((live?1:0)-energy)*rate;
  if(!still&&!grab)t+=delta*(busy?2.2:live?1.55:.56);
  g.setTransform(d,0,0,d,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';
  g.fillStyle='#141414';g.fillRect(0,0,w,h);
  g.translate(w/2,h/2+3);g.globalCompositeOperation='lighter';
  const colors=inks[theme];
  chart(colors);ribbons(colors);
  if(!still)wake();
 }
 cv.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0)return;
  cv.setPointerCapture(e.pointerId);grab={x:e.clientX,y:e.clientY,a:az,b:tilt,moved:false}
 });
 cv.addEventListener('pointermove',e=>{
  if(!grab||!e.isPrimary)return;
  const x=e.clientX-grab.x,y=e.clientY-grab.y;
  if(Math.abs(x)+Math.abs(y)>4)grab.moved=true;
  if(grab.moved){az=grab.a+x*.008;tilt=grab.b+y*.008;wake()}
 });
 cv.addEventListener('pointerup',e=>{if(grab&&!grab.moved)document.querySelector('#form').click();grab=null;wake()});
 cv.addEventListener('lostpointercapture',()=>{grab=null});
 cv.addEventListener('keydown',e=>{
  if(['Enter',' '].includes(e.key)){e.preventDefault();document.querySelector('#form').click()}
  if(e.key.startsWith('Arrow')){
   e.preventDefault();az+=(e.key==='ArrowRight')*.16-(e.key==='ArrowLeft')*.16;tilt+=(e.key==='ArrowDown')*.16-(e.key==='ArrowUp')*.16;wake();
  }
  if(e.key==='Home'){az=tilt=0;wake()}
 });
 window.Orb={set(config){
  theme=config.palette;paused=config.paused;form=Number(config.form)||0;state=config.state;wake()
 }};
 new ResizeObserver(resize).observe(cv);
 reduce.addEventListener('change',wake);document.addEventListener('visibilitychange',wake);resize()
})();
