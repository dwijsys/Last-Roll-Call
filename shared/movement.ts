import { canStand } from './world.js';
import type { Input, Vec, World } from './types.js';

export interface Motion extends Vec { vx:number;vy:number;stamina:number;facing:number;moving:boolean;sprinting:boolean }
/** Shared collision and acceleration rules. Units are pixels and seconds. */
export function move(w:World,p:Motion,input:Input,dt:number,doors:string[]=[]){
 if(!Number.isFinite(dt)||dt<=0)return;
 const duration=Math.min(dt,.25),parts=Math.ceil(duration/(1/120));
 const startX=p.x,startY=p.y;
 for(let part=0;part<parts;part++)integrate(w,p,input,duration/parts,doors);
 const dx=p.x-startX,dy=p.y-startY;p.moving=Math.hypot(dx,dy)>duration*2;
 if(p.moving)p.facing=Math.atan2(dy,dx);else p.sprinting=false;
}
function integrate(w:World,p:Motion,input:Input,dt:number,doors:string[]){
 const length=Math.hypot(input.x,input.y),running=input.sprint&&p.stamina>2&&length>.05;
 const speed=(running?182:112)*Math.min(1,length),tx=length>.05?input.x/length*speed:0,ty=length>.05?input.y/length*speed:0;
 const oldVx=p.vx,oldVy=p.vy;
 let dx=tx-p.vx,dy=ty-p.vy;const difference=Math.hypot(dx,dy),limit=(length>.05?1000:2200)*dt;
 if(difference>limit){dx*=limit/difference;dy*=limit/difference;}p.vx+=dx;p.vy+=dy;
 const sx=(oldVx+p.vx)*.5*dt,sy=(oldVy+p.vy)*.5*dt,start={x:p.x,y:p.y};
 // Resolve each axis independently; approach contact to subpixel precision so
 // corners do not leave speed-dependent gaps or stop tangential wall movement.
 const advance=(axis:'x'|'y',amount:number)=>{if(!amount)return;const clear=(fraction:number)=>canStand(w,p.x+(axis==='x'?amount*fraction:0),p.y+(axis==='y'?amount*fraction:0),doors);if(clear(1)){p[axis]+=amount;return;}let low=0,high=1;for(let i=0;i<8;i++){const middle=(low+high)/2;if(clear(middle))low=middle;else high=middle;}p[axis]+=amount*low;if(axis==='x')p.vx=0;else p.vy=0;};
 advance('x',sx);advance('y',sy);
 const mx=p.x-start.x,my=p.y-start.y;p.moving=Math.hypot(mx,my)>Math.max(.05,dt*4);if(p.moving)p.facing=Math.atan2(my,mx);p.sprinting=p.moving&&running;
 p.stamina=Math.max(0,Math.min(100,p.stamina+dt*(p.sprinting?-19:12)));
}
export function smoothAngle(current:number,target:number,dt:number){const delta=Math.atan2(Math.sin(target-current),Math.cos(target-current));return current+delta*(1-Math.exp(-22*dt));}
