// The quiet seed of both assistants: a pearl, a cloud of meridians and
// a few orbiting filaments. All positions are relative to the open stage.
window.Origin=(()=>{
 const {sin,cos,PI,min,max,pow}=Math, TAU=2*PI;
 function glow(g,x,y,r,color,power){
  const grad=g.createRadialGradient(x,y,0,x,y,r);
  grad.addColorStop(0,'#fff');grad.addColorStop(.07,color);
  grad.addColorStop(.26,color+'52');grad.addColorStop(1,color+'00');
  g.globalAlpha=power;g.fillStyle=grad;g.fillRect(x-r,y-r,r*2,r*2)
 }
 function paint(g,t,zone,theme){
  const r=min(zone.width*.187,zone.height*.254);
  const tint=theme==='amethyst'?'#c4a5ff':'#a7d8ff',warm=theme==='mono'?'#cccccc':'#ffdeb5';
  const size=min(1.5,r/135);
  g.save();g.globalCompositeOperation='lighter';
  const h=zone.height*.375,w=zone.width*.468;
  for(const bend of [-1,1]){
   g.beginPath();g.ellipse(0,0,w,h*.67,.45*bend,0,TAU);
   g.lineWidth=.68;g.globalAlpha=.31;g.strokeStyle=bend>0?tint:warm;g.stroke()
  }
  glow(g,0,0,1.49*r,tint,.18);
  g.save();g.rotate(-.19+.048*cos(t*.78));
  // Concentric projected latitude lines and fine stardust.
  for(let k=0;k<26;k++){
   const a=k*PI/26+t*.07;
   g.beginPath();g.ellipse(0,0,r*.66,r*.66*Math.abs(cos(a)),1.39,0,TAU);
   g.strokeStyle=tint;g.globalAlpha=.086;g.lineWidth=.65;g.stroke()
  }
  for(let k=0;k<2000;k++){
   const z=(k+.5)/1000-1,rad=Math.sqrt(1-z*z),a=k*2.39996+t*.24;
   const depth=rad*cos(a),b=size*(.85+sin(k+t*1.26)*.5);
   g.fillStyle=k%6===0?warm:tint;g.globalAlpha=(.53+.39*depth)*(.42+.52*pow(Math.abs(sin(k*7)),7));
   g.fillRect(.666*r*rad*sin(a),.666*r*z,b,b)
  }
  // The rings are nearly planar; the advanced bodies unfold them into silk.
  for(let layer=0;layer<3;layer++){
   const tilt=[.17,-.67,1.13][layer]+.12*sin(layer+t*.45);
   const a=t*.56+layer*1.8,dim=layer===0?1:.63;
   g.save();g.rotate(tilt);
   for(let k=-8;k<=8;k++){
    const radius=r*(1.03-.111*layer+.007*k),height=r*(.237+layer*.067+.051*sin(t*.8+layer)+k*.007);
    const shade=g.createLinearGradient(-radius,-height,radius,height);
    [tint,'#edf9ff',warm,'#e6ffff',tint].forEach((c,i)=>shade.addColorStop(i*.25,c));
    g.strokeStyle=shade;
    g.lineWidth=k===0?1.45:.64;
    g.globalAlpha=(k===0?.83:.15-.011*Math.abs(k))*dim;
    g.beginPath();g.ellipse(0,0,radius,height,k*.009,0,TAU);g.stroke();
    if(k===0){
     g.lineWidth=6*size;g.globalAlpha=.072;g.stroke();
     const x=radius*cos(a),y=height*sin(a);
     glow(g,x,y,24*size,layer===1?warm:tint,.88);
     glow(g,x,y,6*size,'#ffffff',1)
    }
   }
   g.restore()
  }
  g.globalAlpha=.33;g.strokeStyle=tint;g.lineWidth=.8;
  g.beginPath();g.arc(0,0,r*.666,0,TAU);g.stroke();
  const pulse=1+.11*sin(t*1.76);
  glow(g,0,0,r*.39*pulse,tint,.51);
  glow(g,0,0,r*.108*pulse,'#d6fbff',.97);
  g.restore();g.restore()
 }
 return {paint}
})();
