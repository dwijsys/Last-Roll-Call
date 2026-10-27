import type {Player} from '../../shared/types';
export const WALK_CYCLE_DISTANCE=56;
export const RUN_CYCLE_DISTANCE=76;
const MOVEMENT_THRESHOLD=8;

export function locomotionFrame(distance:number,speed:number,sprinting:boolean){
 if(speed<MOVEMENT_THRESHOLD)return 0;
 const cycle=sprinting?RUN_CYCLE_DISTANCE:WALK_CYCLE_DISTANCE;
 return 1+Math.floor((distance%cycle)/cycle*8);
}

/** Atlas rows: S, SW, W, NW, N, NE, E, SE. */
export function facingRow(angle:number,previous?:number){
 const sector=((angle-Math.PI/2+Math.PI*2)%(Math.PI*2))/(Math.PI/4);
 if(previous!==undefined){const difference=Math.abs(((sector-previous+12)%8)-4);if(difference<.64)return previous;}
 return Math.round(sector)%8;
}

export class Gait {
 phase=0;row=0;stepped=false;private running=false;
 update(distance:number,speed:number,sprinting:boolean,angle:number){
  this.row=facingRow(angle,this.row);
  if(speed>135)this.running=sprinting;else if(speed<125)this.running=false;
  const previous=this.phase;this.stepped=false;
  if(speed>=MOVEMENT_THRESHOLD&&distance>0&&distance<20)this.phase=(this.phase+distance/(this.running?RUN_CYCLE_DISTANCE:WALK_CYCLE_DISTANCE))%1;
  this.stepped=speed>=MOVEMENT_THRESHOLD&&(this.phase<previous||(previous<.5&&this.phase>=.5));
  return this.row*17+(speed<MOVEMENT_THRESHOLD?0:(this.running?9:1)+Math.floor(this.phase*8));
 }
}

/** Moving students keep their articulated gait; a stationary action must not skate across the floor. */
export function actionFrame(player:Player,row:number,speed:number){
 let action=-1;
 if(speed<MOVEMENT_THRESHOLD){if(player.animation==='interact')action=9;if(player.animation==='pickup')action=10;if(player.animation==='use')action=11;if(player.animation==='rescued')action=14;}
 if(player.status==='hidden')action=12;if(player.status==='captured')action=13;if(!player.connected)action=15;
 return action<0?null:[0,0,3,1,1,1,2,0][row]*16+action;
}
