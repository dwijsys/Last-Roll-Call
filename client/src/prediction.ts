import { move, type Motion } from '../../shared/movement';
import type { Input, Player, World } from '../../shared/types';
type Frame={input:Input;dt:number};
export class MovementPrediction {
 state:Motion|null=null;private previous:Motion|null=null;private pending:Frame[]=[];private pendingSeconds=0;
 reset(){this.state=null;this.previous=null;this.pending=[];this.pendingSeconds=0;}
 position(alpha:number){if(!this.state)return null;const previous=this.previous??this.state;return {x:previous.x+(this.state.x-previous.x)*alpha,y:previous.y+(this.state.y-previous.y)*alpha};}
 reconcile(p:Player,w:World,doors:string[]){
  if(p.status!=='active'){this.pending=[];this.pendingSeconds=0;this.state={...p,vx:0,vy:0};this.previous={...this.state};return;}
  if(this.state&&Math.hypot(p.x-this.state.x,p.y-this.state.y)>180)this.pending=[];
  this.pending=this.pending.filter(frame=>frame.input.seq>(p.inputSeq??-1));
  this.pendingSeconds=this.pending.reduce((sum,frame)=>sum+frame.dt,0);
  this.state={...p,vx:p.vx??0,vy:p.vy??0};
  this.previous={...this.state};for(const frame of this.pending){this.previous={...this.state};move(w,this.state,frame.input,frame.dt,doors);}
 }
 step(w:World,input:Input,dt:number,doors:string[]){
  if(!this.state)return;const frame={input:{...input},dt:Math.min(.05,dt)};
  this.pending.push(frame);this.pendingSeconds+=frame.dt;while(this.pendingSeconds>1)this.pendingSeconds-=this.pending.shift()!.dt;
  this.previous={...this.state};move(w,this.state,frame.input,frame.dt,doors);
 }
}
