// Selena filament body. CSS-pixel radii; the caller positions the origin.
// The default path, eight bands, lighting and seeded motes match Star 02.
(() => {
'use strict';
const {sin, cos, PI, min, max, abs, exp, floor} = Math, tau = PI * 2;
const clamp = v => min(1, max(0, v));
const palettes = {
 pearl: ['#65ebde','#c0f8ff','#537fff','#e5f0ff','#77aaff','#ffe0b4','#b3c5ff'],
 lunar: ['#cae5ff','#f7f5ff','#619cff','#f2f1ff','#aeb7ff','#b4f8fc','#c0d5ff'],
 amethyst: ['#df8ed7','#dfcfff','#9c75fb','#fff2ff','#ba91ff','#ffc5d2','#df92ff'],
 mono: Array(7).fill('#ededed')
};
let seed = 26118;
const rnd = () => (seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296;
const dust = Array.from({length:4050}, () => [rnd(),rnd(),rnd(),rnd(),rnd(),rnd()]);

// Rotation, depth, warp, width, phase, spectrum pair, luminosity.
const bands = [
 [-.48,.65,.19,.135,.15,2,1,.69],
 [.49,.63,.24,.173,1.45,4,3,.7],
 [-.13,.8,.12,.12,3.7,0,4,.60],
 [-.78,.38,.205,.144,4.1,6,4,.82],
 [.09,.48,.235,.168,5.52,5,3,.93],
 [-.40,.57,.21,.19,2.10,3,0,.96],
 [.16,.40,.265,.115,.24,1,2,.8],
 [-.17,.24,.24,.21,1.31,5,3,.79]
];
function spot(g,x,y,r,tone,alpha) {
 const grad = g.createRadialGradient(x,y,0,x,y,r);
 grad.addColorStop(0,tone); grad.addColorStop(.08,tone+'aa');
 grad.addColorStop(.21,tone+'4c'); grad.addColorStop(.49,tone+'14');
 grad.addColorStop(1,tone+'00');
 g.fillStyle = grad; g.globalAlpha = alpha; g.fillRect(x-r,y-r,2*r,2*r);
}
function flare(g,x,y,r,tone,strength) {
 spot(g,x,y,r*15,tone,.6*strength);
 spot(g,x,y,r*3,tone,.91*strength);
 g.fillStyle = '#fbffff'; g.globalAlpha = .97*strength;
 g.beginPath(); g.arc(x,y,r,0,tau); g.fill();
}

// Every pose returns the same local frame: a 3D centreline and the vector
// to one selvedge. Morph those before projecting, so dragging also works
// while a pose opens or closes. The closed loops own all their particles.
function pose(variant, i, t, aspect, energy) {
 const side = i%2 ? 1 : -1, layer = i/7, offset = bands[i][4];
 const k = floor(i/2), wave = t*1.7;
 switch (variant) {
  case 'listen': {
   // Four paired ripples grow from a common origin. One half of each
   // pair crests outward while its opposite folds back into the surface.
   const q = (k*.25+t*.24)%1, amp = sin(q*PI);
   const radius = .14+.82*q, drift = .035*side*amp;
   return { roll: -.1, gain: amp*.89, frame(a,x,y) {
    const w = cos(3*a+side*wave+i*.22), shift = sin(2*a+side*t*2.1);
    const r = radius + (.018*w + drift)*amp;
    const width = .012 + .058*amp;
    return [r*x, .71*r*y + shift*.038*amp, r*y*.51,
     width*x*cos(a+wave), width*(y*.5 + .65*w), width*shift];
   }};
  }
  case 'voice': {
   const ph = t*3.55 + offset*.54;
   const volume = .71 + .18*sin(wave+offset) + .09*energy;
   return { roll: -.032 + .043*sin(t*.72+offset), gain: .55, frame(a,x,y) {
    const taper = 1-x*x, env = exp(-3.1*x*x);
    const z = 8.4*x - ph, crest = .52*sin(z) + .14*sin(2*z+t+offset);
    const trail = (layer-.5)*.48 + .18*cos(4*x+t+offset);
    const height = volume * env * crest + taper*trail + .055*y;
    return [.96*x, height + .046*y*sin(2*z), y*.34,
     .012*cos(z), (.015+.077*taper)*cos(z+offset), .09*y];
   }};
  }
  case 'read': {
   // A pair of facing leaves share a spine. Successive leaves lift,
   // roll along the free edge and settle with a slight delay.
   const lift = .5+.5*cos(t*1.58 - k*.76);
   const fan = .26 + .42*lift;
   return { roll: 0, gain: .75, frame(a,x,y) {
    const u = .5+.5*x, bow = sin(PI*u), end = .91-.077*k;
    const rise = .31 - fan*bow - u*(.26+.12*k);
    const curl = .042*sin(6*u-wave+k*.55);
    const edge = .105 + .07*u + .045*lift;
    return [side*(.018+u*end),rise+y*edge+curl, .34*y + bow*.14,
     side*(.018-.058*u)*y, .023+.036*bow + .025*cos(a+lift), .075*bow];
   }};
  }
  case 'orbit': {
   // Five meridians describe an oblate planet. Three much thinner bands
   // cut a single equatorial plane, foreshortened like rings seen edge-on.
   const angle = -.45+.065*sin(t*.49), span = i-5;
   if (i >= 5) {
    const r = .796 + .085*span;
    return {roll: angle, gain:.61, frame(a,x,y) {
     const ripple = .008*sin(4*a+wave);
     return [r*x,.174*r*y+ripple,.79*r*y,
      .024*x,.028*y+.012*cos(2*a+wave),.033*y];
    }};
   }
   const meridian = i*PI/5 + t*.18;
   return { roll: angle, gain:.84, frame(a,x,y) {
    const r = .6+.018*cos(3*a+wave+offset);
    const u = x*r, v = y*r*.926;
    const c = cos(meridian), s = sin(meridian);
    const dx = .046*sin(2*a+offset+wave), dy = .088*cos(a+offset+t*.65);
    return [aspect*(u*c + .118*v),v,-u*s,
     aspect*(dx*c + dy*s),.066*x*sin(2*a+offset+t),dy*c-dx*s];
   }};
  }
  case 'helix': {
   const angle = -.54, spread = (k-1.5)*.052;
   return { roll:angle, gain:.44, frame(a,x,y) {
    const phase = 5.95*x - 1.6*t + spread*2.4;
    const co = cos(phase), si = sin(phase);
    const r = .293+.037*y+spread;
    const u = .902*x, v = side*si*r;
    return [u,v,side*co*r,.028*co,.041*si-.015*y,.05*co];
   }};
  }
  case 'bloom': {
   const angle = tau*i/8 - PI/2 + .14*sin(t*.53);
   const open = .5 + .5*sin(t*1.18 + i*.58);
   return { roll:angle, gain:.77, frame(a,x,y) {
    const u = .5+.5*x;
    const petal = .12 + u*(.64+.15*open);
    const camber = .22*sin(u*PI + .34*t) * u;
    const fold = .058*sin(a*2+t*1.4+offset);
    return [petal,y*(.105+.16*u)+camber,.095*side + .155*open*u,
     .079*u*cos(a+offset),fold + .039*y, .095*sin(a+wave)];
   }};
  }
 }
}

// One strip per filament, one instanced call for all eight folds. The same
// projected centre and transverse vectors drive the software renderer.
const samples=188, rows=new Float32Array(8*(samples+1)*4);
const light=new Float32Array(8*4), hue=new Float32Array(8*3), tint=new Float32Array(8*3);
function createLayer(gl,build,loc){
 const vertex=`#version 300 es
 precision highp float;
 uniform highp sampler2D paths;
 uniform vec2 scale;
 uniform vec4 layers[8]; // brightness, colour stop, offset, phase
 uniform vec3 hue[8],tint[8];
 uniform float pixel,clock;
 uniform bool particles;
 out vec4 color;
 out float distanceToLine;
 flat out float halfWidth;
 vec4 section(int j,int i){return texelFetch(paths,ivec2(j,i),0);}
 vec2 at(int j,int i,float q){
   vec4 p=section(j,i);return p.xy+p.zw*q;
 }
 float hash(float v){return fract(sin(v)*13057.37);}
 void main(){
   int i=gl_InstanceID/57,n=gl_InstanceID%57;
   if(particles)i=gl_InstanceID;
   float off=layers[i].z;
   vec2 pos;
   float alpha;
   vec3 rgb=hue[i];
   distanceToLine=0.;halfWidth=1.;
   if(particles){
     float id=float(gl_VertexID+345*i);
     float r=hash(id+1.),m=hash(id+23.),z=hash(id+33.);
     float a=fract(r+clock*.008)*188.;
     int j=int(a);
     vec4 p=mix(section(j,i),section(j+1,i),fract(a));
     pos=p.xy+p.zw*(m*2.-1.)*(1.16+z*z*.6);
     alpha=(.25+.6*hash(id+104.))*(.63+.34*sin(72.*z+clock))*layers[i].w;
     float size=(.36+pow(hash(id+65.),2.)*1.13)*pixel;
     gl_PointSize=max(1.,size);
     alpha*=min(1.,size*size);
   }else{
     int j=gl_VertexID/2;
     int line=n<47?n:n<53?(n-46)*7:(n%2)*46;
     float q=float(line)/23.-1.;
     bool edge=line==0||line==46;
     float side=gl_VertexID%2==0?-1.:1.;
     pos=at(j,i,q);
     vec2 tangent=at(j==188?1:j+1,i,q)-at(j==0?187:j-1,i,q);
     vec2 normal=vec2(-tangent.y,tangent.x)/max(.001,length(tangent));
     float width=n<47?(edge?1.04:.83):n<53?10.:n<55?4.:18.;
     halfWidth=width*pixel*.5;
     distanceToLine=side*(halfWidth+.5);
     pos+=normal*distanceToLine/pixel;
     float u=clamp(.5+(pos.x*scale.x-.19*pos.y*scale.y)*.68,0.,1.);
     float transition=layers[i].y;
     float k=min((u-.15)/(transition-.15),(.87-u)/(.87-transition));
     rgb=mix(rgb,tint[i],clamp(k,0.,1.));
     float f=float(line);
     alpha=n<47?(edge?.53:.16+.083*cos(f*.51+off)+.042*sin(f*25.)+.095*q*q*q*q)
       :n<53?.047:n<55?.104:.027;
     alpha*=layers[i].x*min(1.,min(.53+u*3.13,.6+(1.-u)*3.08));
   }
   color=vec4(rgb*alpha,alpha);
   gl_Position=vec4(pos*scale,0.,1.);
 }`;
 const fragment=`#version 300 es
 precision highp float;
 in vec4 color;
 in float distanceToLine;
 flat in float halfWidth;
 out vec4 result;
 void main(){result=color*clamp(halfWidth+.5-abs(distanceToLine),0.,min(1.,halfWidth*2.));}`;
 const program=build(vertex,fragment);
 const texture=gl.createTexture();
 gl.activeTexture(gl.TEXTURE0);
 gl.bindTexture(gl.TEXTURE_2D,texture);
 gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,samples+1,8);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
 return (width,height,t)=>{
  const param=k=>loc(program,k);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.viewport(0,0,gl.canvas.width,gl.canvas.height);
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(program);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,samples+1,8,gl.RGBA,gl.FLOAT,rows);
  gl.uniform1i(param('paths'),0);
  gl.uniform2f(param('scale'),2/width,-2/height);
  gl.uniform1f(param('pixel'),gl.canvas.width/width);
  gl.uniform1f(param('clock'),t);
  gl.uniform4fv(param('layers[0]'),light);
  gl.uniform3fv(param('hue[0]'),hue);
  gl.uniform3fv(param('tint[0]'),tint);
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
  gl.uniform1i(param('particles'),0);
  gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,2*(samples+1),8*57);
  gl.uniform1i(param('particles'),1);
  gl.drawArraysInstanced(gl.POINTS,0,1280,8);
  gl.disable(gl.BLEND);
 };
}
function colorTo(buffer,i,color){
 const value=parseInt(color.slice(1),16);
 buffer[3*i]=(value>>16)/255;
 buffer[3*i+1]=((value>>8)&255)/255;
 buffer[3*i+2]=(value&255)/255;
}

function paint(g, {t=0,az=0,tilt=0,f=0,energy=0,theme='pearl',R,T,
                   variant='',mix=0,small=false} = {}) {
 if (!(R>0 && T>0)) return;
 const colors = palettes[theme] || palettes.pearl;
 const preview = !!small, compact = R < 235;
 const render=!preview&&Silk.selena();
 const N = render ? samples : compact ? 124 : 188;
 if(render)light.fill(0);
 const M = preview ? 30 : compact ? 23 : 46;
 const points = new Float64Array((N+1)*4);
 const density = preview ? 215 : compact ? 550 : 1280;
 const size = preview ? min(.57,max(.32,R/165)) : 1;
 const glow = preview ? .76 : 1;
 const ca=cos(az),sa=sin(az),cb=cos(tilt),sb=sin(tilt);
 const tt=t*.23, phase=sin(t*.7);
 const breath=.015*sin(t*.88)+.026*energy;
 const m=clamp(mix), aspect=min(1,T/R);
 g.save();
 try {
  g.globalCompositeOperation='lighter';
  for(let i=0;i<bands.length;i++) {
   const [rotation,ratio,bend,width,off,idx,idx2,weight]=bands[i];
   const tone=colors[idx],second=colors[idx2];
   const target=m && pose(variant,i,t,aspect,energy);
   const amount=target ? m : 0;
   if(amount) g.lineJoin='round';
   const alpha=target ? 1+amount*(target.gain-1) : 1;
   if(alpha < .008) continue;
   // At satellite scale the nearly edge-on bands would close the centre.
   // Fan out the same eight folds around a hollow, gently rolling aperture.
   const base=preview ? rotation*.66+.085*sin(tt+off) :
    (rotation+.16*sin(tt+off))*(1-f)+f*(-.35+.11*phase);
   const theta=target ? base+amount*(target.roll-base) : base;
   const cs=cos(theta),sn=sin(theta);
   function project(n,x,y,z) {
    const hor=x*cs-y*sn,vert=x*sn+y*cs,depth=z*ca+hor*sa;
    points[n]=(hor*ca-z*sa)*R*1.025;
    points[n+1]=(vert*cb-depth*sb)*T*.992;
   }
   for(let j=0;j<=N;j++) {
    const a=tau*j/N,x=cos(a),y=sin(a),n=j*4;
    const dest=target && target.frame(a,x,y);
    if(amount===1) {
     project(n,dest[0],dest[1],dest[2]);
     project(n+2,dest[3],dest[4],dest[5]);
     continue;
    }
    const spin=a*2+off+tt*(i%2?-1:1);
    const r=.926+.042*sin(spin+tt*.15)+breath+.032*energy*cos(a*6+t*3+i);
    const u=(r*x+.027*sin(3*a+tt+off))*(1-f)+f*.916*x;
    const curl=bend*sin(spin+.38*sin(a+tt))+.042*cos(3*a-tt*.65+i);
    const v=preview ? (.352+ratio*.54)*y+curl*.89 :
     (ratio*y+curl)*(1-f)+f*(.46*y+(i-3.5)*.103);
    const z=(.58*y+.135*cos(spin+tt))*(1-f)+f*.72*y;
    const twist=2*a+off+tt*.91, widthNow=width*(.82+.18*sin(3*a+tt-off))*(preview?1.32:1);
    const dx=widthNow*(x*cos(twist)+.31*sin(a+off))*(1-f)+f*.026*x;
    const dy=widthNow*(.86*y*cos(twist)+.75*sin(a+off+tt)+.27*sin(spin+off))*(1-f)+f*.033;
    const dz=widthNow*(.92*sin(a+off));
    if (!target) {
     project(n,u,v,z); project(n+2,dx,dy,dz);
    } else {
     const a0=1-amount;
     project(n,u*a0+dest[0]*amount,v*a0+dest[1]*amount,z*a0+dest[2]*amount);
     project(n+2,dx*a0+dest[3]*amount,dy*a0+dest[4]*amount,dz*a0+dest[5]*amount);
    }
   }
   if(render){
    rows.set(points,i*(N+1)*4);
    light.set([weight*alpha,.48+.12*sin(off+tt),off,alpha],4*i);
    colorTo(hue,i,tone);colorTo(tint,i,second);
   }else{
   const grad=g.createLinearGradient(-R,-T*.19,R,T*.19);
   grad.addColorStop(0,tone+'88');grad.addColorStop(.15,tone);
   grad.addColorStop(.48+.12*sin(off+tt),second);
   grad.addColorStop(.87,tone);grad.addColorStop(1,tone+'99');
   g.strokeStyle=grad;
   const strength=weight*alpha*glow;
   for(let n=0;n<=M;n++) {
    const q=n/M*2-1,edge=n===0||n===M;
    g.beginPath();
    for(let j=0;j<=4*N;j+=4)
      g.lineTo(points[j]+points[j+2]*q,points[j+1]+points[j+3]*q);
    g.closePath();
    g.lineWidth=(edge?1.04:.83)*size;
    g.globalAlpha=(edge?.53:.16+.083*cos(n*.51+off)+.042*sin(n*25)+.095*q*q*q*q)*strength;
    g.stroke();
    if(edge) {
     g.lineWidth=4*size;g.globalAlpha=.104*strength;g.stroke();
     g.lineWidth=preview?7:18;g.globalAlpha=(preview?.048:.027)*strength;g.stroke()
    } else if(n%7===0) {
     g.lineWidth=preview?3:10;g.globalAlpha=.047*strength;g.stroke();
    }
   }
   g.fillStyle=tone;
   for(let j=0;j<density;j++) {
    const [r,m,z,u,p]=dust[(j+i*345)%dust.length];
    const a=(r+t*.008)%1*N,k=(a|0)*4,q=(m*2-1)*(1.16+z*z*.6);
    const x=points[k]+(points[k+4]-points[k])*(a-(k>>2))+points[k+2]*q;
    const y=points[k+1]+(points[k+5]-points[k+1])*(a-(k>>2))+points[k+3]*q;
    g.globalAlpha=(.25+.6*u)*(.63+.34*sin(72*z+t))*alpha;
    const s=(.36+p*p*1.13)*size;
    g.fillRect(x,y,s,s);
   }
   }
   const p=floor(((.45+.151*i+t*.018)%1)*N)*4;
   flare(g,points[p]+points[p+2],points[p+1]+points[p+3],(i%2===0?2.03:1.05)*size,tone,.95*alpha);
  }
  if(render)render(parseFloat(Silk.canvas.style.width),parseFloat(Silk.canvas.style.height),t);
  if(variant==='alert' && m>0) {
   // The host controls the notification's envelope with mix. Two refracted
   // arcs run across the rim, then fall away, leaving the body untouched.
   for(let n=0;n<2;n++) {
    const phase=(t*.58+n*.5)%1, strength=sin(PI*phase)*m;
    const r=.79+phase*.277, angle=t*.76 + n*PI;
    const color=colors[n ? 0 : 5];
    const grad=g.createLinearGradient(-R*cos(angle),-T*sin(angle),R*cos(angle),T*sin(angle));
    grad.addColorStop(0,color);grad.addColorStop(.55,color+'18');grad.addColorStop(1,colors[1]);
    g.beginPath(); g.ellipse(0,0,R*r,T*r*.945,-.12,0,tau);
    g.strokeStyle=grad;g.globalAlpha=strength*.95;g.lineWidth=2*size;g.stroke();
    g.globalAlpha=strength*.145;g.lineWidth=10*size;g.stroke();
    const x=R*r*cos(angle),y=T*r*.945*sin(angle);
    flare(g,x*cos(.12)+y*sin(.12),y*cos(.12)-x*sin(.12),2.71*size,colors[1],strength);
   }
  }
 } finally {
  g.restore();
 }
}
window.Selena = {paint,createLayer};
})();
