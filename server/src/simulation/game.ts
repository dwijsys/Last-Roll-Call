import { move } from '../../../shared/movement.js';
import { InvestigationDirector } from './investigations.js';
import { CHAPTERS, EVIDENCE, PUZZLES, puzzleById } from '../../../shared/campaign.js';
import { canStand, generateWorld, lineOfSight, pathfind, random } from '../../../shared/world.js';
import { EMPTY_INPUT, TILE, type Action, type Checkpoint, type Input, type Item, type Player, type Snapshot, type Vec, type World } from '../../../shared/types.js';
export const distance=(a:Vec,b:Vec)=>Math.hypot(a.x-b.x,a.y-b.y);
export class Game {
 world:World; state:Snapshot; director:InvestigationDirector; inputs=new Map<string,Input>(); lastInput=new Map<string,number>(); dirty=true; time=0; private rng:()=>number; private path:Vec[]=[]; private aiClock=0; private lostAt=0; private destination:Vec; private nextEvent=70; private noise:Vec|null=null; private actionAt=new Map<string,number>(); private animationUntil=new Map<string,number>(); private velocity=new Map<string,Vec>(); hints=new Map<string,number>();
 constructor(seed:number,host:string,code:string,checkpoint?:Checkpoint){
  this.world=generateWorld(seed);this.rng=random(seed);this.destination={x:18.5*TILE,y:15.5*TILE};
  this.state={tick:0,phase:'lobby',players:[],host,chapter:checkpoint?.chapter??0,solved:[...(checkpoint?.solved??[])],evidence:[...(checkpoint?.evidence??[])],doors:[],collected:[],drops:[],enemy:{...this.destination,state:'patrol',target:null,angle:0},event:null,switches:{},message:CHAPTERS[checkpoint?.chapter??0].opening,decision:checkpoint?.decision??null,elapsed:0,checkpointCode:code,time:0,investigation:null,revelations:[],presentation:null,waitingForTeam:false,rescue:null};
  this.director=new InvestigationDirector(this,v=>{this.noise={x:v.x,y:v.y};},checkpoint?.investigation);
 }
 addPlayer(id:string,name:string){if(this.state.players.length>=4)throw new Error('A room cannot exceed the maximum of four players.');const slot=this.state.players.length;const p:Player={id,name,slot,x:this.world.spawn.x+(slot%2)*48,y:this.world.spawn.y+Math.floor(slot/2)*48,connected:true,ready:false,status:'active',angle:-Math.PI/2,facing:-Math.PI/2,battery:100,stamina:100,inventory:['battery','decoy'],moving:false,sprinting:false,light:true,animation:'idle',safeUntil:this.time+12};this.state.players.push(p);this.velocity.set(id,{x:0,y:0});return p;}
 start(){if(this.state.players.length<2||this.state.players.length>4||!this.state.players.every(p=>p.connected&&p.ready))return false;if(this.state.phase!=='lobby')return false;this.state.phase='playing';this.director.start();this.dirty=true;return true;}
 private inputFrames=new Map<string,Input[]>();
 private inputCredit=new Map<string,number>();
 clearInput(id:string){this.inputs.delete(id);this.lastInput.delete(id);this.inputFrames.delete(id);this.inputCredit.delete(id);this.velocity.set(id,{x:0,y:0});const p=this.state.players.find(p=>p.id===id);if(p){p.inputSeq=-1;p.vx=0;p.vy=0;p.moving=false;p.sprinting=false;}}
 setInput(id:string,input:Input){
  if(!input||![input.x,input.y,input.angle,input.seq].every(Number.isFinite)||!Number.isSafeInteger(input.seq))return;
  if(input.seq<=(this.inputs.get(id)?.seq??-1))return;
  const clean:Input={x:Math.max(-1,Math.min(1,input.x)),y:Math.max(-1,Math.min(1,input.y)),angle:input.angle%(Math.PI*2),sprint:input.sprint===true,light:input.light===true,seq:input.seq,fixed:input.fixed===true};
  this.inputs.set(id,clean);this.lastInput.set(id,this.time);
  if(clean.fixed){const queue=this.inputFrames.get(id)??[];queue.push(clean);if(queue.length>12)queue.shift();this.inputFrames.set(id,queue);}
 }
 checkpoint():Checkpoint{return {version:1,seed:this.world.seed,chapter:this.state.chapter,solved:[...this.state.solved],evidence:[...this.state.evidence],decision:this.state.decision,complete:this.state.phase==='won',savedAt:new Date().toISOString(),investigation:this.director.save()};}
 retry(){if(this.state.phase!=='defeat')return false;this.state.phase='playing';this.state.doors=[];for(const p of this.state.players){p.status='active';p.x=this.world.spawn.x+p.slot*24;p.y=this.world.spawn.y;this.velocity.set(p.id,{x:0,y:0});p.battery=100;p.stamina=100;p.safeUntil=this.time+15;p.animation='rescued';}this.state.enemy={x:18.5*TILE,y:15.5*TILE,state:'patrol',target:null,angle:0};this.path=[];this.state.message='Checkpoint restored. All evidence and deductions are preserved.';return true;}
 action(id:string,a:Action):{ok:boolean;error?:string;puzzle?:string;hint?:string;investigation?:string;recovered?:boolean}{
  const p=this.state.players.find(p=>p.id===id);const fail=(error:string)=>({ok:false,error});
  if(!p||!p.connected||this.state.phase!=='playing')return fail('The session is not active.');
  if(this.time-(this.actionAt.get(id)??-10)<.2)return fail('Wait a moment.');this.actionAt.set(id,this.time);
  const directed=this.director.action(p,a);if(directed)return directed;
  if(this.state.presentation||this.state.waitingForTeam)return fail('Wait for the shared briefing or a second connected student.');
  if(p.status==='captured')return fail('You are captured. A teammate must reach your last known location and hold a rescue nearby.');
  if(a.kind==='interact'&&a.target?.startsWith('revive:')){
   if(p.status!=='active')return fail('Only an active teammate can restore a signal.');
   const target=this.state.players.find(player=>player.id===a.target!.slice('revive:'.length));
   if(!target||target.id===p.id||!target.connected||target.status!=='captured')return fail('That teammate cannot be revived.');
   if(distance(p,target)>70||!lineOfSight(this.world,p,target,this.state.doors))return fail('Move closer to your captured teammate.');
   return this.beginRescue(p,target);
  }
  if(a.kind==='hide'){
   if(p.status==='hidden'){p.status='active';p.animation='idle';return {ok:true};}
   const h=this.world.objects.find(o=>o.kind==='hide'&&distance(o,p)<62);if(!h)return fail('Find a cabinet to hide in.');
   if(this.state.enemy.state==='chase'&&this.state.enemy.target===p.id&&distance(p,this.state.enemy)<220)return fail('It saw you enter. Break line of sight first.');p.status='hidden';p.light=false;p.animation='hide';return {ok:true};
  }
  if(a.kind==='use'||a.kind==='drop'){
   const index=a.choice===undefined?0:Number(a.choice);if(!Number.isInteger(index)||index<0||index>=p.inventory.length)return fail('Select an item in your bag.');const [item]=p.inventory.splice(index,1);if(!item)return fail('Your inventory is empty.');p.animation='use';this.animationUntil.set(id,this.time+.7);
   if(a.kind==='drop')this.state.drops.push({id:'drop-'+this.state.tick+'-'+id,item,x:p.x,y:p.y+20});
   else if(item==='battery')p.battery=100;else if(item==='medkit'){p.stamina=100;p.safeUntil=this.time+10;}else{this.noise={x:p.x+Math.cos(p.angle)*180,y:p.y+Math.sin(p.angle)*180};if(!canStand(this.world,this.noise.x,this.noise.y))this.noise={x:p.x,y:p.y};this.state.message=`${p.name} threw a noise lure.`;}return {ok:true};
  }
  const drop=this.state.drops.find(d=>d.id===a.target);if(drop){if(distance(p,drop)>64)return fail('Move closer.');if(p.inventory.length>=3)return fail('Your bag is full.');p.inventory.push(drop.item);this.state.drops=this.state.drops.filter(d=>d.id!==drop.id);return {ok:true};}
  const o=this.world.objects.find(o=>o.id===a.target);if(!o||distance(p,o)>76||!lineOfSight(this.world,p,o,this.state.doors.filter(id=>id!==o.id)))return fail('Move closer to interact.');
  if(o.chapter>this.state.chapter)return fail('This mechanism is waiting for an earlier investigation.');
  p.animation='interact';this.animationUntil.set(id,this.time+.6);
  if(o.id.startsWith('gather-')||o.id==='campus-map')return {ok:true};
  const investigated=this.director.inspect(p,o,a);if(investigated)return investigated;
  if(a.kind==='mission-solve')return fail('This is not an investigation container.');
  if(o.kind==='evidence'||o.kind==='map'){
   const ref=o.ref??'map';if(!this.state.evidence.includes(ref)){this.state.evidence.push(ref);this.dirty=true;this.state.message=`Evidence shared: ${o.label}`;}return {ok:true};
  }
  if(o.kind==='puzzle'){
   const puzzle=puzzleById(o.ref!)!;
   if(this.state.solved.includes(puzzle.id))return fail('This deduction is already complete.');
   if(puzzle.chapter!==this.state.chapter)return fail('Complete the current chapter first.');
   if(a.kind==='hint'){const level=this.hints.get(puzzle.id)??0;this.hints.set(puzzle.id,level+1);return {ok:true,hint:puzzle.hints[Math.min(level,puzzle.hints.length-1)]};}
   if(a.kind!=='solve'&&a.kind!=='decision')return {ok:true,puzzle:puzzle.id};
   if(puzzle.clues.some(c=>!this.state.evidence.includes(c)))return fail('The team has not discovered all supporting evidence. Check your journal and the campus map.');
   if(puzzle.requires?.some(c=>!this.state.solved.includes(c)))return fail('Resolve the connected mechanisms first: '+puzzle.requires.filter(c=>!this.state.solved.includes(c)).map(c=>puzzleById(c)?.title).join(', '));
   if(puzzle.id==='isolate'){
    const l=this.state.switches['switch-lab'],r=this.state.switches['switch-library'];
    const roster=this.state.players.filter(student=>student.connected);
    if(!l||!r||l.until<this.time||r.until<this.time||l.player===r.player||roster.length>=3&&(l.player===id||r.player===id))return fail(roster.length>=3?'Two different teammates must hold the remote switches while a third acknowledges here.':'Two different teammates must hold the remote switches before one operator acknowledges here.');
   }
   if(puzzle.id==='final'){
    if(a.kind==='decision'){
     if(!['preserve','erase'].includes(a.choice??''))return fail('Choose an audit disposition.');this.state.decision=a.choice!;this.dirty=true;return {ok:true};
    }
    if(!this.state.decision)return fail('Choose whether to preserve or erase the audit before the final attendance.');
    const requiredPlayers=this.state.players.filter(student=>student.connected).length,plates=this.world.objects.filter(o=>o.id.startsWith('plate-')).slice(-requiredPlayers),occupied=new Set<string>();
    for(const plate of plates){const student=this.state.players.find(s=>s.connected&&s.status==='active'&&!occupied.has(s.id)&&distance(s,plate)<65);if(!student)return fail(`${requiredPlayers} living, connected students must occupy ${requiredPlayers} different attendance plates.`);occupied.add(student.id);}
   }
   if(!Array.isArray(a.answer)||a.answer.length!==puzzle.answer.length||a.answer.some((s,i)=>s!==puzzle.answer[i])){this.noise={x:p.x,y:p.y};this.state.message='The terminal rejects the reconstruction. Its alarm carries down the corridor.';return fail('That reconstruction contradicts the evidence. Review the records and try again.');}
   this.state.solved.push(puzzle.id);this.state.message=puzzle.success;this.dirty=true;
   if(puzzle.id==='evaluation'){this.noise={x:p.x,y:p.y};this.state.event={kind:'alarm',until:this.time+25,text:'Final review alarm • the Evaluator is approaching Block C'};}
   // Chapter advancement is gated by both investigation rounds and a living, regrouped team.
   return {ok:true};
  }
  if(o.kind==='hide')return this.hideDirect(p,o);
  if(o.kind==='item'){if(this.state.collected.includes(o.id))return fail('Already collected.');if(p.inventory.length>=3)return fail('Your bag holds three items. Use or drop one first.');p.inventory.push(o.ref as Item);this.state.collected.push(o.id);p.animation='pickup';return {ok:true};}
  if(o.kind==='door'){if(this.state.doors.includes(o.id))this.state.doors=this.state.doors.filter(d=>d!==o.id);else {if(this.state.players.some(s=>distance(s,o)<28))return fail('Someone is standing in the doorway.');this.state.doors.push(o.id);}this.noise=o;return {ok:true};}
  if(o.kind==='switch'){const until=this.time+12;this.state.switches[o.id]={player:id,until};let message=o.label+' active for twelve seconds.';if(this.state.players.filter(student=>student.connected).length===2&&(o.id==='switch-lab'||o.id==='switch-library')){const other=this.state.switches[o.id==='switch-lab'?'switch-library':'switch-lab'];if(other&&other.until>=this.time&&other.player!==id){other.until=this.time+30;this.state.switches[o.id].until=this.time+30;message='Both isolation lamps are active. Either operator has thirty seconds to acknowledge at the console.';}}this.state.message=message;return {ok:true};}
  if(o.kind==='rescue'){const target=this.state.players.filter(student=>student.connected&&student.status==='captured'&&distance(p,student)<=70&&lineOfSight(this.world,p,student,this.state.doors)).sort((a,b)=>distance(p,a)-distance(p,b))[0];if(!target)return fail('Locate a captured teammate before restoring their signal.');return this.beginRescue(p,target);}
  if(o.kind==='alarm'){if(this.state.event?.kind==='alarm')return fail('The alarm is already sounding.');this.state.event={kind:'alarm',until:this.time+12,text:'Emergency alarm • the Evaluator is investigating'};this.noise=o;return {ok:true};}
  return fail('Nothing happens.');
 }
 private beginRescue(rescuer:Player,target:Player){
  if(this.state.rescue)return {ok:false,error:'A teammate is already being rescued.'};
  this.state.rescue={rescuerId:rescuer.id,targetId:target.id,progress:0};
  rescuer.animation='interact';this.animationUntil.set(rescuer.id,this.time+4);
  this.state.message=`${rescuer.name} is restoring ${target.name}'s signal.`;
  return {ok:true};
 }
 private revivePosition(target:Player){
  const offsets:Vec[]=[{x:0,y:-24},{x:24,y:0},{x:0,y:24},{x:-24,y:0},{x:0,y:0}];
  return offsets.map(offset=>({x:target.x+offset.x,y:target.y+offset.y})).find(position=>
   canStand(this.world,position.x,position.y,this.state.doors)&&this.state.players.every(player=>
    player.id===target.id||!player.connected||player.status==='captured'||distance(player,position)>20
   )
  )??null;
 }
 private updateRescue(dt:number){
  const rescue=this.state.rescue;if(!rescue)return;
  const rescuer=this.state.players.find(player=>player.id===rescue.rescuerId),target=this.state.players.find(player=>player.id===rescue.targetId);
  const interrupt=(message:string)=>{this.state.rescue=null;if(rescuer)this.animationUntil.set(rescuer.id,this.time);this.state.message=message;};
  if(!rescuer?.connected||rescuer.status!=='active'||!target?.connected||target.status!=='captured'){this.state.rescue=null;return;}
  const inRange=distance(rescuer,target)<=70&&lineOfSight(this.world,rescuer,target,this.state.doors);
  if(!inRange){interrupt(`${rescuer.name}'s rescue was interrupted.`);return;}
  const evaluatorNearby=[rescuer,target].some(player=>distance(this.state.enemy,player)<=82&&lineOfSight(this.world,this.state.enemy,player,this.state.doors));
  if(evaluatorNearby){interrupt(`The Evaluator interrupted ${rescuer.name}'s rescue.`);return;}
  rescue.progress=Math.min(1,rescue.progress+dt/2.5);
  if(rescue.progress<1)return;
  const position=this.revivePosition(target);
  if(!position){interrupt(`Clear space around ${target.name} before attempting the rescue again.`);return;}
  target.status='active';target.x=position.x;target.y=position.y;target.vx=0;target.vy=0;target.moving=false;target.sprinting=false;
  this.velocity.set(target.id,{x:0,y:0});target.safeUntil=this.time+10;target.battery=Math.max(target.battery,40);target.animation='rescued';this.animationUntil.set(target.id,this.time+1);
  this.state.rescue=null;this.animationUntil.set(rescuer.id,this.time);
  this.state.message=`${target.name} has been rescued!`;
  if(this.state.enemy.target===target.id){this.state.enemy.target=null;this.state.enemy.state='search';this.lostAt=this.time;}
 }
 private hideDirect(p:Player,o:Vec){if(p.status==='hidden'){p.status='active';return {ok:true};}if(this.state.enemy.state==='chase'&&this.state.enemy.target===p.id&&distance(p,this.state.enemy)<220)return {ok:false,error:'Break line of sight before hiding.'};p.status='hidden';p.light=false;p.animation='hide';return {ok:true};}
 ending(){if(this.state.decision==='erase')return 'THE QUIET EXIT — Four names leave the register. The experiment is erased, and so is the evidence. You escaped together. The institution will call it a power failure.';if(['letter','audit','photo'].every(e=>this.state.evidence.includes(e)))return 'THE WITNESSES — Four students step into the rain. The archive survives: the predictions, the harm, and the names of the people behind the data. This time, everyone is heard.';return 'FOUR PRESENT — The artificial identity is revoked. The audit survives. As dawn reaches the gate, the system counts four students leaving. Present together. Free together.';}
 tick(dt:number){
  this.time+=dt;this.state.time=this.time;this.state.tick++;if(this.state.phase!=='playing')return;this.state.elapsed+=dt;
  if(this.director.update(dt)){for(const p of this.state.players){this.inputFrames.delete(p.id);this.inputCredit.delete(p.id);p.inputSeq=this.inputs.get(p.id)?.seq??p.inputSeq;this.velocity.set(p.id,{x:0,y:0});p.moving=false;p.sprinting=false;p.vx=0;p.vy=0;}return;}
  for(const p of this.state.players){const input=this.time-(this.lastInput.get(p.id)??-10)<.3?(this.inputs.get(p.id)??EMPTY_INPUT):{...EMPTY_INPUT,x:0,y:0,angle:p.angle,light:p.light};p.moving=false;p.sprinting=false;
   if(!p.connected||p.status==='captured'){this.inputFrames.delete(p.id);this.inputCredit.delete(p.id);this.velocity.set(p.id,{x:0,y:0});p.vx=0;p.vy=0;p.inputSeq=this.inputs.get(p.id)?.seq??p.inputSeq;continue;}
   p.angle=input.angle;if(p.status==='hidden'){this.inputFrames.delete(p.id);this.inputCredit.delete(p.id);p.inputSeq=this.inputs.get(p.id)?.seq??p.inputSeq;this.velocity.set(p.id,{x:0,y:0});p.vx=0;p.vy=0;p.battery=Math.min(100,p.battery+dt*.9);continue;}
   p.light=input.light&&p.battery>0;p.battery=Math.max(0,Math.min(100,p.battery+dt*(p.light?-.22:.75)));
   const v=this.velocity.get(p.id)??{x:0,y:0},motion={...p,vx:v.x,vy:v.y};
   if(this.inputs.get(p.id)?.fixed){
    const queue=this.inputFrames.get(p.id)??[];let credit=Math.min(.1,(this.inputCredit.get(p.id)??0)+dt),travel=0;
    while(queue.length&&credit+1e-9>=1/60){const command=queue.shift()!,x=motion.x,y=motion.y;move(this.world,motion,command,1/60,this.state.doors);travel+=Math.hypot(motion.x-x,motion.y-y);motion.inputSeq=command.seq;motion.angle=command.angle;credit-=1/60;}
    this.inputCredit.set(p.id,credit);motion.moving=travel>.01;
    if(this.time-(this.lastInput.get(p.id)??0)>.3){motion.vx=0;motion.vy=0;motion.sprinting=false;}
   }else{move(this.world,motion,input,dt,this.state.doors);motion.inputSeq=input.seq;}
   Object.assign(p,motion);this.velocity.set(p.id,{x:motion.vx,y:motion.vy});
   if(this.time>(this.animationUntil.get(p.id)??0))p.animation=p.moving?(p.sprinting?'run':'walk'):'idle';
  }
  this.updateEnemy(dt);this.updateRescue(dt);
  if(this.state.event&&this.time>this.state.event.until)this.state.event=null;
  if(this.time>this.nextEvent&&!this.state.event){const kind=['blackout','announcement','flicker','telephone'][Math.floor(this.rng()*4)];const messages:Record<string,string>={blackout:'Backup failure • stay close and conserve your flashlights',announcement:'“Evacuation complete. Remaining students: five.”',flicker:'Voltage fluctuation • the lights are failing',telephone:'A telephone rings in an empty office'};this.state.event={kind,until:this.time+10,text:messages[kind]};this.nextEvent=this.time+60+this.rng()*65;}
  if(this.state.players.some(p=>p.connected)&&this.state.players.every(p=>!p.connected||p.status==='captured')){this.state.phase='defeat';this.state.message='All active signals lost. Your evidence remains at the checkpoint.';}
 }
 private updateEnemy(dt:number){
  const e=this.state.enemy;this.aiClock-=dt;
  if(this.aiClock<=0){this.aiClock=.45;const candidates=this.state.players.filter(p=>p.connected&&p.status==='active'&&p.safeUntil<this.time);
   const seen=candidates.filter(p=>distance(e,p)<(p.light?300:p.moving?205:130)&&lineOfSight(this.world,e,p,this.state.doors)).sort((a,b)=>distance(a,e)-distance(b,e))[0];
   if(seen){e.state='chase';e.target=seen.id;this.destination={x:seen.x,y:seen.y};this.lostAt=this.time;}
   else if(e.state==='chase'&&this.time-this.lostAt>2.5){e.state='search';e.target=null;this.lostAt=this.time;}
   else if(e.state==='capture'){e.state='return';e.target=null;this.destination={x:57.5*TILE,y:48.5*TILE};}
   else if(e.state==='search'&&this.time-this.lostAt>6){e.state='return';}
   if(!seen&&e.state!=='chase'){
    const heard=candidates.find(p=>p.sprinting&&distance(e,p)<340);if(this.noise||heard){e.state='investigate';this.destination={...(this.noise??heard!)};this.lostAt=this.time;this.noise=null;}
    else if(e.state==='investigate'&&(distance(e,this.destination)<30||this.time-this.lostAt>12)){e.state='search';this.lostAt=this.time;}
    else if(e.state==='return'||(e.state==='patrol'&&distance(e,this.destination)<40)){const z=this.world.zones[Math.floor(this.rng()*this.world.zones.length)];this.destination={x:(z.x+15.5)*TILE,y:(z.y+12.5)*TILE};e.state='patrol';}
   }
   this.path=pathfind(this.world,e,this.destination,this.state.doors);
  }
  // Finish each path segment before turning. A cached route is still subject to
  // live door collisions, including doors closed since the last AI search.
  if(!this.path.length&&Math.floor(e.x/TILE)===Math.floor(this.destination.x/TILE)&&Math.floor(e.y/TILE)===Math.floor(this.destination.y/TILE)&&distance(e,this.destination)>1)this.path.push({...this.destination});
  let remaining=(e.state==='chase'?142+this.state.chapter*4:73)*dt;
  while(this.path.length&&remaining>0){const next=this.path[0],d=distance(e,next);if(d<.01){this.path.shift();continue;}const step=Math.min(d,remaining),angle=Math.atan2(next.y-e.y,next.x-e.x),x=e.x+Math.cos(angle)*step,y=e.y+Math.sin(angle)*step;
   if(!canStand(this.world,x,y,this.state.doors)){this.path=[];this.aiClock=0;break;}
   e.angle=angle;e.x=x;e.y=y;remaining-=step;if(step===d)this.path.shift();
  }
  for(const p of this.state.players)if(p.connected&&p.status==='active'&&p.safeUntil<this.time&&distance(e,p)<24&&lineOfSight(this.world,e,p,this.state.doors)){this.capture(p);break;}
 }
 capture(p:Player){if(this.state.rescue&&(this.state.rescue.rescuerId===p.id||this.state.rescue.targetId===p.id))this.state.rescue=null;p.status='captured';p.animation='captured';this.velocity.set(p.id,{x:0,y:0});p.vx=0;p.vy=0;p.moving=false;p.sprinting=false;this.state.enemy.state='investigate';this.state.enemy.target=null;this.destination={x:p.x,y:p.y};this.path=[];this.lostAt=this.time;this.state.message=`${p.name} has been captured! Find and rescue your teammate.`;}
}
