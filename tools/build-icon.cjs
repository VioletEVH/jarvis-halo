// Run from a checkout with playwright-core and Chrome installed.
const fs = require('node:fs'), path = require('node:path');
const {chromium} = require('playwright-core');

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    const page=await browser.newPage();
    const mark=fs.readFileSync(path.join(__dirname,'../ui/mark.svg'),'utf8');
    const sizes=[16,20,24,32,40,48,64,96,128,256];
    const icons=await page.evaluate(async ({mark,sizes})=>{
      const image=new Image();
      image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(mark);
      await image.decode();
      const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
      return sizes.map(n=>{
        canvas.width=canvas.height=n;
        ctx.drawImage(image,0,0,n,n);
        return canvas.toDataURL('image/png').split(',')[1];
      });
    },{mark,sizes});
    const frames=icons.map(s=>Buffer.from(s,'base64'));
    const header=Buffer.alloc(6+16*frames.length);
    header.writeUInt16LE(1,2);
    header.writeUInt16LE(frames.length,4);
    let offset=header.length;
    frames.forEach((data,i)=>{
      const row=6+i*16;
      header[row]=header[row+1]=sizes[i]%256;
      header.writeUInt16LE(1,row+4);
      header.writeUInt16LE(32,row+6);
      header.writeUInt32LE(data.length,row+8);
      header.writeUInt32LE(offset,row+12);
      offset+=data.length;
    });
    fs.writeFileSync(path.join(__dirname,'../windows/halo.ico'),Buffer.concat([header,...frames]));
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
