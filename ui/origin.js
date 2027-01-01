// The same two light families as the mature bodies, still condensing out
// of dust. Only the soft density map is baked; the folds, stars and light move.
window.Origin=(()=>{
 'use strict';
 const {sin,cos,PI,min,max,abs,exp,floor,sqrt}=Math, TAU=2*PI;
 const spectra={
  pearl:[[60,225,219],[255,173,104],[106,157,239]],
  lunar:[[86,222,245],[185,182,255],[108,153,255]],
  amethyst:[[163,123,253],[255,139,176],[177,148,255]],
  mono:[[205,205,205],[205,205,205],[185,185,185]]
 };
 let seed=7823;
 const random=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
 const dust=Array.from({length:1600},()=>[random()*TAU,random(),random(),random(),random()]);
 const mix=(a,b,f)=>'rgb('+a.map((v,i)=>Math.round(v+(b[i]-v)*f)).join(',')+')';
 let veil,light;
 function mist(){
  const side=448;
  veil=document.createElement('canvas');
  veil.width=veil.height=side;
  const c=veil.getContext('2d'),pixels=c.createImageData(side,side);
  const grid=Float32Array.from({length:65536},random);
  function noise(x,y){
   const i=floor(x),j=floor(y),k=(i+256*j)&65535;
   let a=x-i,b=y-j;
   a*=a*(3-2*a);b*=b*(3-2*b);
   return (1-b)*((1-a)*grid[k]+a*grid[(k+1)&65535])+
    b*((1-a)*grid[(k+256)&65535]+a*grid[(k+257)&65535])-.5
  }
  for(let y=0;y<side;y++)for(let x=0;x<side;x++){
   const u=2*x/side-1,v=2*y/side-1,r=sqrt(u*u+v*v);
   if(r>.99||r<.16)continue;
   // Turbulent filaments stretched by differential rotation.
   const a=3.3*r+noise(3*u,3*v)*.68;
   let s=(u*cos(a)-v*sin(a))*5,h=(u*sin(a)+v*cos(a))*5,n=0,amp=1;
   for(let f=0;f<6;f++){
    n+=noise(s,h)*amp;
    s=s*2.11+3;h=h*2.03-1;amp*=.58
   }
   const d=r-.58+.13*n+.064*sin(3*a+v*6);
   const band=exp(-35*d*d)+.89*exp(-670*(d+.037*n)**2);
   const wisps=max(0,.38+n*.96)*(1+.35*noise(550*u,550*v));
   const k=(x+side*y)*4;
   pixels.data[k+3]=min(255,203*band*wisps)*min(1,(1-r)*9,(r-.16)*9)
  }
  c.putImageData(pixels,0,0);
  light=veil.cloneNode().getContext('2d')
 }
 function halo(g,x,y,r,tone,intensity){
  const glow=g.createRadialGradient(x,y,0,x,y,r);
  glow.addColorStop(0,'white');glow.addColorStop(.08,tone);
  glow.addColorStop(1,'transparent');
  g.globalAlpha=intensity;g.fillStyle=glow;g.fillRect(x-r,y-r,2*r,2*r)
 }
 function paint(g,t,zone,theme){
  const r=min(zone.width*(zone.width<540?.255:.185),zone.height*.244);
  if(r<1)return;
  if(!veil)mist();
  const [a,b,blue]=spectra[theme]||spectra.pearl;
  const tide=.5-.5*cos(t*.73),cold=mix(blue,a,.35+.55*(1-tide));
  const ice=[188,213,247];
  const warm=tide<.5?mix(a,ice,tide*2):mix(ice,b,tide*2-1);
  const silver=mix(blue,[232,245,255],.71);
  g.save();g.globalCompositeOperation='lighter';
  g.rotate(-.23+.083*sin(t*.46));
  const w=veil.width;
  light.globalCompositeOperation='copy';
  light.drawImage(veil,0,0);
  const tint=light.createLinearGradient(0,w*.18,w,w*.82);
  tint.addColorStop(0,cold);tint.addColorStop(.36,silver);
  tint.addColorStop(.68,warm);tint.addColorStop(1,warm);
  light.globalCompositeOperation='source-in';
  light.fillStyle=tint;light.fillRect(0,0,w,w);
  for(let i=0;i<2;i++){
   g.save();
   g.rotate(i?-.11+.1*cos(t*.57):.16);
   g.scale(1,.626+.071*sin(t*.62+i));
   g.rotate(i?PI+.14*t:.21*t);
   const size=r*(i?1.16:1.35);
   g.globalAlpha=i?.43:.78;
   g.drawImage(light.canvas,-size,-size,size*2,size*2);
   g.restore()
  }
  // Thin folds emerge from the gas, with no hard boundary or solid globe.
  const edge=g.createLinearGradient(-r,0,r,0);
  edge.addColorStop(0,cold);edge.addColorStop(.42,silver);
  edge.addColorStop(.72,warm);edge.addColorStop(1,cold);
  g.strokeStyle=edge;
  for(let i=0;i<3;i++){
   g.save();g.rotate((i-1)*.24+.085*sin(i+t*.49));
   const phase=2.1*i+t*.55,base=.79-.082*i+.025*sin(t*.7+i);
   const coords=[];
   for(let j=0;j<=104;j++){
    const u=TAU*j/104,x=cos(u),y=sin(u),q=2*u+phase;
    const d=base+.11*sin(q)+.04*cos(3*u-t*.32);
    coords.push([r*x*d,r*(y*d*.63+.12*cos(q+.52)+.038*sin(3*u+t*.63+i)),
     r*.116*x*sin(q),r*.13*(.74*sin(q+u)+.38*y)])
   }
   for(let n=0;n<=27;n++){
    const k=n/13.5-1;
    g.beginPath();
    for(const [x,y,dx,dy] of coords)g.lineTo(x+k*dx,y+k*dy);
    g.closePath();
    g.lineWidth=.7;
    g.globalAlpha=(.034+.055*k*k)*(1-i*.17);
    g.stroke();
    if(n%9===0){g.globalAlpha=.04;g.lineWidth=4;g.stroke()}
   }
   g.restore()
  }
  const unit=min(1.3,max(.58,r/158));
  for(const [pos,j,k,l,m] of dust){
   const u=pos+t*(.15+.13*j),x=cos(u),y=sin(u);
   const q=.689+.112*sin(u*3+t*.45)+.55*(j-.5)*l;
   const dx=x*r*q,dy=r*(y*q*.62+.088*sin(2*u+t*.5)+(m-.5)*.44*k);
   const tone=m>.6?warm:m<.25?cold:silver;
   const s=(.38+1.21*k*k)*unit;
   g.fillStyle=tone;g.globalAlpha=(.27+.68*k)*(.64+.35*sin(17*j+t*1.38));
   g.fillRect(dx,dy,s,s);
   if(k>.994){
    halo(g,dx,dy,13*unit,tone,.39);halo(g,dx,dy,3*unit,silver,.9)
   }
  }
  g.restore()
 }
 return {paint}
})();
