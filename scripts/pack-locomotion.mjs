// Pack authored full-body animation poses; no limb slicing or synthetic motion.
import { chromium } from 'playwright';
import { readFile, writeFile } from 'node:fs/promises';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 const page=await browser.newPage();
 for(let student=0;student<4;student++){
  const source=await readFile(`client/public/assets/student-${student}-gait-source.png`);
  const result=await page.evaluate(async url=>{
   const image=new Image();image.src=url;await image.decode();
   const source=document.createElement('canvas');source.width=image.width;source.height=image.height;const input=source.getContext('2d');input.drawImage(image,0,0);
   const pixels=input.getImageData(0,0,image.width,image.height).data;
   const out=document.createElement('canvas');out.width=64*17;out.height=96*8;const ctx=out.getContext('2d');ctx.imageSmoothingEnabled=false;
   // The authored atlas has 18 poses per row: idle, 8 walk, a transition pose,
   // then 8 run. Trim the transition column without changing the painted poses.
   const rowEdges=[0,144,275,405,540,671,801,932,image.height];
   for(let row=0;row<8;row++){
    const centers=[];let start=-1;
    for(let x=0;x<=image.width;x++){let count=0;for(let y=rowEdges[row]+20;y<rowEdges[row]+43;y++)if(x<image.width&&pixels[(y*image.width+x)*4+3]>180)count++;if(count>4&&start<0)start=x;else if(count<=4&&start>=0){if(x-start>8)centers.push((start+x)/2);start=-1;}}
    if(centers.length!==18)throw new Error(`Expected 18 authored poses in row ${row}; found ${centers.length}`);
    const bounds=[0,...centers.slice(1).map((x,i)=>(x+centers[i])/2),image.width];
    for(let column=0;column<17;column++){
    const col=column<9?column:column+1,left=Math.round(bounds[col]),right=Math.round(bounds[col+1]),top=rowEdges[row],bottom=rowEdges[row+1];
    // Find torso center, not the bounding box (swinging arms change its width).
    let weighted=0,count=0;
    for(let y=top+35;y<Math.min(bottom,top+65);y++)for(let x=left;x<right;x++)if(pixels[(y*image.width+x)*4+3]>180){weighted+=x;count++;}
    const center=count?weighted/count:centers[col];
    const scale=.62,dx=column*64+32+(left-center)*scale,dy=row*96+90-(bottom-top-3)*scale;
    ctx.save();ctx.beginPath();ctx.rect(column*64,row*96,64,96);ctx.clip();ctx.drawImage(image,left,top,right-left,bottom-top,dx,dy,(right-left)*scale,(bottom-top)*scale);ctx.restore();
   }}
   return out.toDataURL('image/png').split(',')[1];
  },'data:image/png;base64,'+source.toString('base64'));
  await writeFile(`client/public/assets/student-${student}-gait.png`,Buffer.from(result,'base64'));
 }
}finally{await browser.close();}
