const WALK_CYCLE_DISTANCE=76;
const RUN_CYCLE_DISTANCE=90;
const MOVEMENT_THRESHOLD=8;

export function locomotionFrame(distance:number,speed:number,sprinting:boolean){
 if(speed<MOVEMENT_THRESHOLD)return 0;
 const cycle=sprinting?RUN_CYCLE_DISTANCE:WALK_CYCLE_DISTANCE;
 return 1+Math.floor((distance%cycle)/cycle*8);
}
