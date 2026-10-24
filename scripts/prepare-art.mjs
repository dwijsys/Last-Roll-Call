// Packs the generated, transparent source atlases into deterministic runtime sheets.
// Browser Canvas is used only as an offline image processor. No server is required.
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
const root=new URL('../client/public/assets/',import.meta.url);
const sources={};for(const file of ['students-source.png','props-source.png','evaluator-source.png'])sources[file]='data:image/png;base64,'+(await readFile(new URL(file,root))).toString('base64');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{const page=await browser.newPage();const result=await page.evaluate(async(sources)=>{
 const images={};for(const [name,url]of Object.entries(sources)){const im=new Image();im.src=url;await im.decode();images[name]=im;}
 const canvas=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
 function crop(image,col,row,cols,rows,w,h,padding=5){const cell=canvas(Math.floor(image.width/cols),Math.floor(image.height/rows));const c=cell.getContext('2d');c.drawImage(image,col*cell.width,row*cell.height,cell.width,cell.height,0,0,cell.width,cell.height);const pixels=c.getImageData(0,0,cell.width,cell.height).data;let x1=cell.width,y1=cell.height,x2=0,y2=0;for(let y=0;y<cell.height;y++)for(let x=0;x<cell.width;x++)if(pixels[(y*cell.width+x)*4+3]>60){x1=Math.min(x1,x);x2=Math.max(x2,x);y1=Math.min(y1,y);y2=Math.max(y2,y);}const out=canvas(w,h),o=out.getContext('2d');const scale=Math.min((w-padding*2)/(x2-x1+1),(h-padding*2)/(y2-y1+1));const dw=Math.round((x2-x1+1)*scale),dh=Math.round((y2-y1+1)*scale);o.imageSmoothingEnabled=true;o.imageSmoothingQuality='high';o.drawImage(cell,x1,y1,x2-x1+1,y2-y1+1,Math.floor((w-dw)/2),h-padding-dh,dw,dh);return out;}
 const files={};
 for(let person=0;person<5;person++){const sheet=canvas(64*16,96*4),ctx=sheet.getContext('2d');ctx.imageSmoothingEnabled=false;for(let d=0;d<4;d++){
  const base=crop(images[person===4?'evaluator-source.png':'students-source.png'],d,person===4?0:person,4,person===4?1:4,64,96,6);
  for(let frame=0;frame<16;frame++){const x=frame*64,y=d*96;ctx.save();ctx.translate(x,y);const phase=frame>=1&&frame<=8?(frame-1)/8*Math.PI*2:0,step=frame>=1&&frame<=8?Math.sin(phase)*3:0;
   if(frame===12){ctx.globalAlpha=.7;ctx.drawImage(base,0,22,64,74);}else if(frame===13){ctx.translate(32,65);ctx.rotate(-Math.PI/2);ctx.drawImage(base,-32,-48,64,96);}else{
    if(frame===15)ctx.filter='grayscale(1)';
    const bob=frame>=1&&frame<=8?Math.abs(step)*.5:0,sway=frame>=1&&frame<=8?Math.sin(phase)*.025:0;ctx.save();ctx.translate(32,31.5+bob);ctx.rotate(sway);ctx.drawImage(base,0,0,64,63,-32,-31.5,64,63);ctx.restore();
    const footSwing=Math.round(Math.sin(phase)*1.5);ctx.drawImage(base,0,63,32,33,-footSwing,63+step,32,33-Math.max(0,step));ctx.drawImage(base,32,63,32,33,32+footSwing,63-step,32,33-Math.max(0,-step));
    if(frame===10||frame===11){ctx.fillStyle='#dab777';ctx.fillRect(48,52,5,7);}if(frame===14){ctx.globalCompositeOperation='source-atop';ctx.fillStyle='#a9d6b444';ctx.fillRect(0,0,64,96);}
   }ctx.restore();
  }
 }files[person===4?'evaluator-hd.png':`student-${person}-hd.png`]=sheet.toDataURL('image/png').split(',')[1];}
 const propSheet=canvas(128*16,128),p=propSheet.getContext('2d');for(let i=0;i<16;i++)p.drawImage(crop(images['props-source.png'],i%4,Math.floor(i/4),4,4,128,128,3),i*128,0);files['props-hd.png']=propSheet.toDataURL('image/png').split(',')[1];
 return files;
},sources);for(const [name,base64]of Object.entries(result))await writeFile(new URL(name,root),Buffer.from(base64,'base64'));console.log('Packed five 64-frame character sheets and sixteen furniture props.');}finally{await browser.close();}
