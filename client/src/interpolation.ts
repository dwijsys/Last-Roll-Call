import type { Player } from '../../shared/types';

type Sample={time:number;player:Player};
/** Render a short distance behind the server, never extrapolate through a wall. */
export class RemoteMotion {
 private samples:Sample[]=[];
 private offset:number|null=null;
 private jitter=0;
 private previousArrival=0;
 private previousTime=0;
 private cursor=-Infinity;
 push(player:Player,time:number,arrival:number){
  const last=this.samples.at(-1);
  if(last&&time<=last.time)return;
  if(last&&Math.hypot(player.x-last.player.x,player.y-last.player.y)>180){this.samples=[];this.cursor=-Infinity;}
  const offset=arrival-time;
  this.offset=this.offset===null?offset:Math.min(offset,this.offset+2);
  if(this.previousArrival)this.jitter+=(Math.abs((arrival-this.previousArrival)-(time-this.previousTime))-this.jitter)*.15;
  this.previousArrival=arrival;this.previousTime=time;
  this.samples.push({time,player:{...player}});if(this.samples.length>20)this.samples.shift();
 }
 sample(now:number):Player|null{
  if(!this.samples.length)return null;
  const target=now-(this.offset??0)-Math.min(200,110+this.jitter*2);
  this.cursor=Math.max(this.cursor,target);
  while(this.samples.length>2&&this.samples[1].time<=this.cursor)this.samples.shift();
  const a=this.samples[0],b=this.samples[1];
  if(!b||this.cursor<=a.time)return {...a.player};
  const t=Math.max(0,Math.min(1,(this.cursor-a.time)/(b.time-a.time)));
  // Facing and actions belong to the same point in the buffered timeline.
  return {...(t<.5?a.player:b.player),x:a.player.x+(b.player.x-a.player.x)*t,y:a.player.y+(b.player.y-a.player.y)*t};
 }
}
