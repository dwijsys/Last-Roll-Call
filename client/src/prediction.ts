import { move, type Motion } from '../../shared/movement';
import type { Input, Player, World } from '../../shared/types';
type Frame={input:Input;dt:number};
export class MovementPrediction {
 state:Motion|null=null;private pending:Frame[]=[];
 reset(){this.state=null;this.pending=[];}
 reconcile(p:Player,w:World,doors:string[]){
  if(p.status!=='active'){this.pending=[];this.state={...p,vx:0,vy:0};return;}
  if(this.state&&Math.hypot(p.x-this.state.x,p.y-this.state.y)>180)this.pending=[];
  this.pending=this.pending.filter(frame=>frame.input.seq>(p.inputSeq??-1));
  this.state={...p,vx:p.vx??0,vy:p.vy??0};
  for(const frame of this.pending)move(w,this.state,frame.input,frame.dt,doors);
 }
 step(w:World,input:Input,dt:number,doors:string[]){
  if(!this.state)return;const frame={input:{...input},dt:Math.min(.05,dt)};
  this.pending.push(frame);while(this.pending.reduce((n,f)=>n+f.dt,0)>.3)this.pending.shift();
  move(w,this.state,frame.input,frame.dt,doors);
 }
}
