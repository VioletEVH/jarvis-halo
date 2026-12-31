// Star 03 · Woven light. One moving frame per cross section is shared
// by the shaded surface, fine fibres and the particles leaving the surface.
(()=>{
'use strict';
const {sin,cos,min,max,PI}=Math,TAU=2*PI;
const canvas=document.getElementById('silk');
const N=272, C=18;
// roll, latitude, bend, phase, half-width, twist, radius, colour, light
const arcs=[
 [-.05, .97, .12, .75, .090, .65, .954,0,.64],
 [ .47,-.66, .31,2.20, .127,2.27, .960,1,.84],
 [-.49,-.61, .39,4.25, .092,2.30, .959,0,.82],
 [ .08, .41, .35,1.55, .125, .36,1.012,1,.95],
 [ .62, .26, .39,5.10, .134,2.42, .983,2,.84],
 [-.73, .58, .34, .34, .129,1.45, .988,1,.91],
 [ .16, .38, .48,1.82, .120,1.10, .985,0,1.06],
 [-.28, .68, .43,3.83, .095,2.51,1.001,2,.74]
];
const K=arcs.length;
const tones={
 pearl:[[.43,.677,1.0],[1.0,.603,.316],[.68,.82,1]],
 lunar:[[.27,.57,1],[.84,.86,1],[.36,.97,.92]],
 amethyst:[[.60,.40,1],[1,.45,.69],[.86,.75,1]],
 mono:[[.79,.79,.79],[.92,.92,.92],[.99,.99,.99]]
};
const clamp=x=>max(0,min(1,x));
const paths=new Float32Array((N+1)*K*12);
const bands=Array.from({length:K*N},(_,j)=>j);
function shape(t,az,tilt,focus,pulse){
 const ca=cos(az),sa=sin(az),ct=cos(tilt),st=sin(tilt);
 const slow=t*.205, fade=1-focus;
 const breath=.013*sin(t*.84)+pulse*.022;
 for(let i=0;i<K;i++){
  const [roll,lat,bend,off,width,twist,radius,hue,gain]=arcs[i];
  const r=(roll+.115*(sin(off+slow*.76)-sin(off)))*fade+focus*(-.39+.22*sin(t*.45));
  const c=cos(r),s=sin(r),drift=slow*(i%2?.88:-1.08);
  // Basis after roll and drag (camera looks down the Z axis).
  const ax=c*ca,ay=s*ct-c*sa*st,az1=s*st+c*sa*ct;
  const bx=-s*ca,by=c*ct+s*sa*st,bz=c*st-s*sa*ct;
  const cx=-sa,cy=-ca*st,cz=ca*ct;
  for(let j=0;j<=N;j++){
   const a=j*TAU/N, u=cos(a),v=sin(a);
   const angle=2*a+off+drift;
   const theta=fade*(lat+.106*sin(slow*.85+i*1.61)+.115*cos(angle))+focus*.39;
   const p=sin(theta),q=cos(theta);
   const rad=radius+breath+fade*(.043*sin(angle+off)+.025*cos(3*a-off+drift*.6))+.036*pulse*cos(5*a+t*3+i);
   const warp=fade*(bend*sin(angle+.25*sin(a+drift))+.043*cos(3*a+slow+off)) + focus*(i-3.5)*.103;
   const x=u*(rad*fade+focus*.915), y=v*p+warp*q, z=v*q-warp*p;
   const comp=1/(1+.39*fade*(x*x+y*y+z*z-1.045)),wx=comp*(ax*x+bx*y+cx*z),wy=comp*(ay*x+by*y+cy*z),wz=comp*(az1*x+bz*y+cz*z);
   const spin=twist+2*a+.42*sin(3*a+off)+drift*.90;
   const widthHere=width*(.87+.257*cos(a*3+off+drift*.7))*(1-.75*focus);
   const B=cos(spin),D=sin(spin),section= (i*(N+1)+j)*12;
   // Orthonormal transverse directions make edge-on sheets fold rather than vanish.
   const rx=ax*u+v*(bx*p+cx*q),ry=ay*u+v*(by*p+cy*q),rz=az1*u+v*(bz*p+cz*q);
   const nx=bx*q-cx*p,ny=by*q-cy*p,nz=bz*q-cz*p;
   paths[section]=wx;paths[section+1]=wy;paths[section+2]=wz;
   paths[section+3]=gain;
   paths[section+4]=(rx*B+nx*D)*widthHere;
   paths[section+5]=(ry*B+ny*D)*widthHere;
   paths[section+6]=(rz*B+nz*D)*widthHere;
   paths[section+7]=hue;
   paths[section+8]=(nx*B-rx*D)*widthHere;
   paths[section+9]=(ny*B-ry*D)*widthHere;
   paths[section+10]=(nz*B-rz*D)*widthHere;
   paths[section+11]=off;
  }
 }
}
const header=`#version 300 es
precision highp float;
precision highp int;
uniform float clock,focus,pulse;
uniform vec3 dye[3];
`;
const projection=`
uniform highp sampler2D frame;
uniform vec2 extent;
const int N=${N};
const int C=${C};
struct Ring {vec4 mid; vec4 axis; vec4 bend;};
Ring sampleArc(float j,int layer){
 vec2 uv=vec2(j+.5,float(layer)+.5);
 ivec2 p=ivec2(int(j)*3,layer);
 return Ring(texelFetch(frame,p,0),texelFetch(frame,p+ivec2(1,0),0),texelFetch(frame,p+ivec2(2,0),0));
}
vec3 place(Ring r,float x,float lift){
 return r.mid.xyz+x*r.axis.xyz+(.48*(1.-x*x)+lift)*r.bend.xyz;
}
vec4 project(vec3 p){
 float lens=1.-.138*p.z;
 return vec4(p.xy*extent,0.,lens);
}
`;
const vertex=header+projection+`
out vec3 position;
out vec3 pigment;
out vec4 track;
void main(){
 int row=gl_VertexID/(C+1),layer=row/(N+1);
 int j=row%(N+1);
 float q=float(gl_VertexID%(C+1))*2./float(C)-1.;
 Ring r=sampleArc(float(j),layer);
 float a=float(j)*6.28318530718/float(N);
 vec3 p=place(r,q,.0);
 position=p;
 track=vec4(q,a,r.mid.a,r.bend.a);
 pigment=dye[int(r.axis.a)];
 gl_Position=project(p);
}`;
const frag=header+`
in vec3 position;
in vec3 pigment;
in vec4 track;
out vec4 outColor;
float sq(float a){return a*a;}
float grain(vec2 pos){
 vec3 x=fract(vec3(pos.xyx)*vec3(.1031,.103,.0973));
 x+=dot(x,x.yzx+33.33);
 return fract((x.x+x.y)*x.z);
}
void main(){
 float q=track.x,a=track.y,seed=track.w;
 vec3 n=normalize(cross(dFdx(position),dFdy(position)));
 float grazing=1.-abs(n.z);
 float fore=smoothstep(-.94,1.,position.z);
 float lit=.5+.5*cos(3.*a+seed-clock*.67);
 float shade=.225+.68*fore+.23*position.y+.35*exp(-2.*sq(position.x+.61)-6.*sq(position.y-.32));
 float mirror=abs(dot(n,normalize(vec3(-.48,.44,.76))));
 float sheen=pow(mirror,15.)*.92+pow(grazing,3.)*3.45;
 float range=max(fwidth(q),.0001);
 float edge=1.-abs(q);
 float hem=exp(-edge*18.)+1.53*exp(-edge*74.);
 float band=exp(-sq((q+.15*sin(seed+2.*a+clock*.35))*1.76));
 float thread=sin(152.*q+1.6*sin(a*6.+clock+seed))*.11+
              sin(51.*q+sin(a*3.+seed))*.083+sin(28.*q+seed)*.069;
 thread*=1.-smoothstep(.015,.085,range);
 float scatter=grain(vec2(a*186.,q*32.+seed*103.));
 float filament=(.18+.19*band+1.03*hem+thread*.82+.085*(scatter-.5));
 float density=filament*(.49+.57*lit+sheen)*track.z*max(.18,shade)*smoothstep(.0,min(.09,range*1.2),edge);
 density*=1.+focus*.48+pulse*.2;
 vec3 albedo=mix(pigment,vec3(1.),min(.9,.01+.19*lit+.17*sheen+.33*hem));
 float arcLight=exp(-sq((position.y-.54)/.39)-sq((position.x+.5)/.575))*fore;
 float wave=pow(.5+.5*cos(2.*a+seed-clock*.91),9.);
 density*=1.+1.12*arcLight+.46*wave;
 albedo=mix(albedo,vec3(1.,.99,.97),.32*arcLight+.16*wave);
 float opacity=clamp((.24+.24*fore)*density,.0,.64);
 outColor=vec4(albedo*density,opacity);
}`;
const specks=header+projection+`
out vec4 glint;
uniform float pixel;
float noise(float i){return fract(sin(i*.73+1.3)*13451.42);}
void main(){
 int layer=gl_VertexID%${K};
 float id=float(gl_VertexID);
 float r=noise(id),v=noise(id+27.9),size=noise(id+2.83);
 float j=fract(r+clock*mix(.010,.023,v)*(layer%2==0?1.:-1.))*float(N);
 float q=(v*2.-1.)*(1.22+.96*noise(id+18.));
 float lift=(noise(id+11.)-.5)*1.2-.16;
 Ring x=sampleArc(floor(j),layer),y=sampleArc(floor(j)+1.,layer);
 vec3 p=mix(place(x,q,lift),place(y,q,lift),fract(j));
 float blink=.59+.39*cos(clock*(1.1+r)+id*2.56);
 float z=clamp(.61+.36*p.z,.1,1.);
 glint=vec4(mix(dye[int(x.axis.w)],vec3(1.),.3)*z*blink*(.41+size*size*1.43),0.);
 gl_Position=project(p);
 gl_PointSize=clamp(pixel*(.7+1.64*size*size+2.*pow(size,48.)),1.,6.);
 if(gl_VertexID<6){
  glint=vec4(dye[int(x.axis.w)]*(.6+1.04*z),1.);
  gl_PointSize=clamp(36.*pixel,12.,72.);
 }
}`;
const sparkle=header+`
in vec4 glint;
out vec4 outColor;
void main(){
 vec2 p=gl_PointCoord*2.-1.;
 float r2=dot(p,p);
 float light=glint.a>.5?4.*exp(-r2*168.)+.76*exp(-r2*14.)+.13*exp(-r2*4.):max(0.,1.-r2);
 outColor=vec4(glint.rgb*light,0.);
}`;
const quad=header+`
out vec2 uv;
void main(){
 uv=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
 gl_Position=vec4(2.*uv-1.,0.,1.);
}`;
const blur=header+`
in vec2 uv;
uniform sampler2D source;
out vec4 outColor;
void main(){
 vec2 d=.735/vec2(textureSize(source,0));
 vec3 c=texture(source,uv).rgb*4.;
 c+=texture(source,uv+d).rgb+texture(source,uv-d).rgb+
    texture(source,uv+vec2(-d.x,d.y)).rgb+texture(source,uv+vec2(d.x,-d.y)).rgb;
 outColor=vec4(c*.125,1.);
}`;
const resolve=header+`
in vec2 uv;
uniform sampler2D source,fine,haze,wide;
out vec4 outColor;
void main(){
 vec3 surface=texture(source,uv).rgb;
 vec3 glow=texture(fine,uv).rgb*.54+texture(haze,uv).rgb*.48+texture(wide,uv).rgb*.42;
 vec3 c=surface*.937+glow;
 c=.978*(1.-exp(-c*1.09));
 float vignette=1.-smoothstep(.86,1.,max(abs(uv.x-.5),abs(uv.y-.5))*2.);
 outColor=vec4(c,max(c.r,max(c.g,c.b)))*vignette;
}`;
function makeGPU(gl){
 const loc=(prog,name)=>gl.getUniformLocation(prog,name);
 function build(vert,frag){
  const p=gl.createProgram();
  for(const [code,type] of [[vert,gl.VERTEX_SHADER],[frag,gl.FRAGMENT_SHADER]]){
   const s=gl.createShader(type);
   gl.shaderSource(s,code);gl.compileShader(s);
   if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
   gl.attachShader(p,s);gl.deleteShader(s)
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  return p
 }
 const body=build(vertex,frag),dust=build(specks,sparkle),down=build(quad,blur),finish=build(quad,resolve);
 function texture(filter){
  const tex=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,tex);
  for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,filter);
  for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
  return tex
 }
 const layers=Array.from({length:6},()=>({tex:texture(gl.LINEAR),fb:gl.createFramebuffer()}));
 const path=texture(gl.NEAREST);
 gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA32F,3*(N+1),K);
 const index=gl.createBuffer(),ids=new Uint16Array(K*N*C*6);
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);
 const tex=(p,name,source,unit=0)=>{
  gl.activeTexture(gl.TEXTURE0+unit);
  gl.bindTexture(gl.TEXTURE_2D,source);
  gl.uniform1i(loc(p,name),unit)
 };
 function resize(w,h){
  for(const layer of layers){
   layer.w=w;layer.h=h;
   gl.bindTexture(gl.TEXTURE_2D,layer.tex);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w,h,0,gl.RGBA,gl.HALF_FLOAT,null);
   gl.bindFramebuffer(gl.FRAMEBUFFER,layer.fb);
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,layer.tex,0);
   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('No float render target');
   w=max(1,w>>1);h=max(1,h>>1)
  }
 }
 function target(i){
  const r=layers[i];
  gl.bindFramebuffer(gl.FRAMEBUFFER,r?.fb||null);
  gl.viewport(0,0,r?.w||canvas.width,r?.h||canvas.height)
 }
 function paint(t,hues,focus,pulse){
  // Sort short spans rather than whole rings: a single ribbon can pass both
  // behind and in front of its neighbour. One indexed call draws all spans.
  const sortKey=k=>paths[12*(k+((k/N)|0))+2];
  bands.sort((a,b)=>sortKey(a)-sortKey(b));
  let off=0;
  for(const k of bands){
   let a=(k+((k/N)|0))*(C+1);
   for(let j=0;j<C;j++,a++){
    const b=a+C+1;
    ids[off++]=a;ids[off++]=b;ids[off++]=a+1;
    ids[off++]=b;ids[off++]=b+1;ids[off++]=a+1
   }
  }
  target(0);
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);
  for(const p of [body,dust]){
   gl.useProgram(p);tex(p,'frame',path);
   gl.uniform1f(loc(p,'clock'),t);
   gl.uniform1f(loc(p,'pulse'),pulse);gl.uniform1f(loc(p,'focus'),focus);
   gl.uniform3fv(loc(p,'dye[0]'),hues.flat());
   gl.uniform2f(loc(p,'extent'),1/1.41,-1/1.41);
   if(p===body){
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,3*(N+1),K,gl.RGBA,gl.FLOAT,paths);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,ids,gl.DYNAMIC_DRAW);
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES,ids.length,gl.UNSIGNED_SHORT,0)
   }else{
    gl.uniform1f(loc(p,'pixel'),min(1.8,canvas.width/820));
    gl.blendFunc(gl.ONE,gl.ONE);
    gl.drawArrays(gl.POINTS,0,canvas.width<680?6600:18600)
   }
  }
  gl.disable(gl.BLEND);
  gl.useProgram(down);
  for(let i=1;i<layers.length;i++){
   target(i);tex(down,'source',layers[i-1].tex);
   gl.drawArrays(gl.TRIANGLES,0,3)
  }
  target();gl.useProgram(finish);
  ['source','fine','haze','wide'].forEach((n,i)=>tex(finish,n,layers[[0,2,4,5][i]].tex,i));
  gl.drawArrays(gl.TRIANGLES,0,3);
 }
 return {resize,paint}
}
// A software path uses the same projected ribbons if WebGL is unavailable.
function fallback(g,hues){
 g.save();
 g.globalCompositeOperation='screen';
 const ramp=hues.map(rgb=>'rgb('+rgb.map(n=>Math.round(n*255)).join(',')+')');
 for(let i=0;i<K;i++){
  const offset=i*(N+1)*12;
  g.strokeStyle=ramp[arcs[i][7]];
  for(let m=-15;m<=15;m++){
   const q=m/15,lift=.48*(1-q*q);
   g.beginPath();
   for(let j=0;j<=N;j+=2){
    const k=offset+j*12;
    const lens=1/(1-.138*(paths[k+2]+q*paths[k+6]+lift*paths[k+10]));
    g.lineTo((paths[k]+q*paths[k+4]+lift*paths[k+8])*scaleX*lens,
             (paths[k+1]+q*paths[k+5]+lift*paths[k+9])*scaleY*lens)
   }
   g.closePath();
   g.globalAlpha=(Math.abs(m)===15?.52:.187+.052*cos(m+i))*arcs[i][8];
   g.lineWidth=1.15;g.stroke();
   if(m%5===0){g.globalAlpha=.083;g.lineWidth=7;g.stroke()}
  }
 }
 g.restore()
}
let renderer,scaleX,scaleY;
const gpu=canvas.getContext('webgl2',{alpha:true,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});
function init(){
 if(gpu?.getExtension('EXT_color_buffer_float')){
  try{renderer=makeGPU(gpu)}catch(e){console.warn(e.message)}
 }
}
init();
canvas.addEventListener('webglcontextlost',event=>{
 event.preventDefault();renderer=null;
 canvas.dispatchEvent(new Event('redraw'))
});
canvas.addEventListener('webglcontextrestored',()=>{
 init();
 if(renderer)renderer.resize(canvas.width,canvas.height);
 canvas.dispatchEvent(new Event('redraw'))
});
function size(x,y,rx,ry,d){
 scaleX=rx;scaleY=ry;
 const w=rx*2.82,h=ry*2.82;
 Object.assign(canvas.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
 const ratio=min(d,1740/w);
 const W=Math.round(w*ratio),H=Math.round(h*ratio);
 if(canvas.width!==W||canvas.height!==H){
  canvas.width=W;canvas.height=H;
  try{renderer?.resize(W,H)}catch(e){renderer=null;console.warn(e.message)}
 }
}
function paint(g,t,az,tilt,focus,pulse,theme){
 const hues=tones[theme]||tones.pearl;
 shape(t,az,tilt,focus,pulse);
 if(renderer)renderer.paint(t,hues,focus,pulse);
 else fallback(g,hues)
}
window.Silk={paint,size,canvas};
})();
