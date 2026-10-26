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
  if(distance>0&&distance<20)this.phase=(this.phase+distance/(this.running?RUN_CYCLE_DISTANCE:WALK_CYCLE_DISTANCE))%1;
  this.stepped=speed>=MOVEMENT_THRESHOLD&&(this.phase<previous||(previous<.5&&this.phase>=.5));
  return this.row*17+(speed<MOVEMENT_THRESHOLD?0:(this.running?9:1)+Math.floor(this.phase*8));
 }
}
