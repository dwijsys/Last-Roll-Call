import { canStand } from './world.js';
import type { Input, Vec, World } from './types.js';

export interface Motion extends Vec { vx:number;vy:number;stamina:number;facing:number;moving:boolean;sprinting:boolean }
/** Shared collision and acceleration rules. Units are pixels and seconds. */
export function move(w:World,p:Motion,input:Input,dt:number,doors:string[]=[]){
 const length=Math.hypot(input.x,input.y),running=input.sprint&&p.stamina>2&&length>.05;
 const speed=(running?182:112)*Math.min(1,length),tx=length>.05?input.x/length*speed:0,ty=length>.05?input.y/length*speed:0;
 let dx=tx-p.vx,dy=ty-p.vy;const difference=Math.hypot(dx,dy),limit=(length>.05?1000:1400)*dt;
 if(difference>limit){dx*=limit/difference;dy*=limit/difference;}p.vx+=dx;p.vy+=dy;
 const steps=Math.max(1,Math.ceil(Math.max(Math.abs(p.vx*dt),Math.abs(p.vy*dt))/4)),sx=p.vx*dt/steps,sy=p.vy*dt/steps,start={x:p.x,y:p.y};
 for(let i=0;i<steps;i++){if(sx!==0){if(canStand(w,p.x+sx,p.y,doors))p.x+=sx;else p.vx=0;}if(sy!==0){if(canStand(w,p.x,p.y+sy,doors))p.y+=sy;else p.vy=0;}}
 const mx=p.x-start.x,my=p.y-start.y;p.moving=Math.hypot(mx,my)>Math.max(.05,dt*4);if(p.moving)p.facing=Math.atan2(my,mx);p.sprinting=p.moving&&running;
 p.stamina=Math.max(0,Math.min(100,p.stamina+dt*(p.sprinting?-19:12)));
}
export function smoothAngle(current:number,target:number,dt:number){const delta=Math.atan2(Math.sin(target-current),Math.cos(target-current));return current+delta*(1-Math.exp(-22*dt));}
