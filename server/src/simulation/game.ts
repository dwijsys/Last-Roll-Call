import { CHAPTERS, EVIDENCE, PUZZLES, puzzleById } from '../../../shared/campaign.js';
import { canStand, generateWorld, lineOfSight, pathfind, random } from '../../../shared/world.js';
import { EMPTY_INPUT, TILE, type Action, type Checkpoint, type Input, type Item, type Player, type Snapshot, type Vec, type World } from '../../../shared/types.js';
export const distance=(a:Vec,b:Vec)=>Math.hypot(a.x-b.x,a.y-b.y);
export class Game {
 world:World; state:Snapshot; inputs=new Map<string,Input>(); lastInput=new Map<string,number>(); dirty=true; time=0; private rng:()=>number; private path:Vec[]=[]; private aiClock=0; private lostAt=0; private destination:Vec; private nextEvent=70; private noise:Vec|null=null; private actionAt=new Map<string,number>(); private animationUntil=new Map<string,number>(); private velocity=new Map<string,Vec>(); hints=new Map<string,number>();
 constructor(seed:number,host:string,code:string,checkpoint?:Checkpoint,practice=false){
  this.world=generateWorld(seed);this.rng=random(seed);this.destination={x:18.5*TILE,y:15.5*TILE};
  this.state={tick:0,phase:'lobby',players:[],host,chapter:checkpoint?.chapter??0,solved:[...(checkpoint?.solved??[])],evidence:[...(checkpoint?.evidence??[])],doors:[],collected:[],drops:[],enemy:{...this.destination,state:'patrol',target:null,angle:0},event:null,switches:{},message:CHAPTERS[checkpoint?.chapter??0].opening,decision:checkpoint?.decision??null,elapsed:0,checkpointCode:code,practice};
 }
 addPlayer(id:string,name:string){if(this.state.players.length>=4)throw new Error('A room cannot exceed the maximum of four players.');const slot=this.state.players.length;const p:Player={id,name,slot,x:this.world.spawn.x+(slot%2)*48,y:this.world.spawn.y+Math.floor(slot/2)*48,connected:true,ready:false,status:'active',angle:-Math.PI/2,facing:-Math.PI/2,battery:100,stamina:100,inventory:['battery','decoy'],moving:false,sprinting:false,light:true,animation:'idle',safeUntil:this.time+12};this.state.players.push(p);this.velocity.set(id,{x:0,y:0});return p;}
 start(){if(!this.state.practice&&(this.state.players.length<2||this.state.players.length>4||!this.state.players.every(p=>p.connected&&p.ready)))return false;if(this.state.phase!=='lobby')return false;this.state.phase='playing';this.dirty=true;return true;}
 setInput(id:string,input:Input){if(!input||![input.x,input.y,input.angle,input.seq].every(Number.isFinite))return;this.inputs.set(id,{x:Math.max(-1,Math.min(1,input.x)),y:Math.max(-1,Math.min(1,input.y)),angle:input.angle%(Math.PI*2),sprint:input.sprint===true,light:input.light===true,seq:input.seq});this.lastInput.set(id,this.time);}
 checkpoint():Checkpoint{return {version:1,seed:this.world.seed,chapter:this.state.chapter,solved:[...this.state.solved],evidence:[...this.state.evidence],decision:this.state.decision,complete:this.state.phase==='won',savedAt:new Date().toISOString()};}
 retry(){if(this.state.phase!=='defeat')return false;this.state.phase='playing';this.state.doors=[];for(const p of this.state.players){p.status='active';p.x=this.world.spawn.x+p.slot*24;p.y=this.world.spawn.y;this.velocity.set(p.id,{x:0,y:0});p.battery=100;p.stamina=100;p.safeUntil=this.time+15;p.animation='rescued';}this.state.enemy={x:18.5*TILE,y:15.5*TILE,state:'patrol',target:null,angle:0};this.path=[];this.state.message='Checkpoint restored. All evidence and deductions are preserved.';return true;}
 action(id:string,a:Action):{ok:boolean;error?:string;puzzle?:string;hint?:string}{
  const p=this.state.players.find(p=>p.id===id);const fail=(error:string)=>({ok:false,error});
  if(!p||!p.connected||this.state.phase!=='playing')return fail('The session is not active.');
  if(this.time-(this.actionAt.get(id)??-10)<.2)return fail('Wait a moment.');this.actionAt.set(id,this.time);
  if(p.status==='captured')return fail('Your signal is disconnected. A teammate must release containment in reception.');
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
   if(PUZZLES.filter(q=>q.chapter===this.state.chapter).every(q=>this.state.solved.includes(q.id))){if(this.state.chapter===4){this.state.phase='won';this.state.enemy.state='return';this.state.message=this.ending();}else{this.state.chapter++;this.state.message=CHAPTERS[this.state.chapter].opening;for(const student of this.state.players){student.battery=Math.max(65,student.battery);student.safeUntil=this.time+12;}}}return {ok:true};
  }
  if(o.kind==='hide')return this.hideDirect(p,o);
  if(o.kind==='item'){if(this.state.collected.includes(o.id))return fail('Already collected.');if(p.inventory.length>=3)return fail('Your bag holds three items. Use or drop one first.');p.inventory.push(o.ref as Item);this.state.collected.push(o.id);p.animation='pickup';return {ok:true};}
  if(o.kind==='door'){if(this.state.doors.includes(o.id))this.state.doors=this.state.doors.filter(d=>d!==o.id);else {if(this.state.players.some(s=>distance(s,o)<28))return fail('Someone is standing in the doorway.');this.state.doors.push(o.id);}this.noise=o;return {ok:true};}
  if(o.kind==='switch'){const until=this.time+12;this.state.switches[o.id]={player:id,until};let message=o.label+' active for twelve seconds.';if(this.state.players.filter(student=>student.connected).length===2&&(o.id==='switch-lab'||o.id==='switch-library')){const other=this.state.switches[o.id==='switch-lab'?'switch-library':'switch-lab'];if(other&&other.until>=this.time&&other.player!==id){other.until=this.time+30;this.state.switches[o.id].until=this.time+30;message='Both isolation lamps are active. Either operator has thirty seconds to acknowledge at the console.';}}this.state.message=message;return {ok:true};}
  if(o.kind==='rescue'){const captured=this.state.players.filter(s=>s.status==='captured');if(!captured.length)return fail('Containment is empty.');for(const s of captured){s.status='active';s.x=o.x-40;s.y=o.y+35+s.slot*12;this.velocity.set(s.id,{x:0,y:0});s.safeUntil=this.time+12;s.battery=Math.max(s.battery,40);s.animation='rescued';this.animationUntil.set(s.id,this.time+1);}this.state.message='Containment released. Everyone comes home.';return {ok:true};}
  if(o.kind==='alarm'){if(this.state.event?.kind==='alarm')return fail('The alarm is already sounding.');this.state.event={kind:'alarm',until:this.time+12,text:'Emergency alarm • the Evaluator is investigating'};this.noise=o;return {ok:true};}
  return fail('Nothing happens.');
 }
 private hideDirect(p:Player,o:Vec){if(p.status==='hidden'){p.status='active';return {ok:true};}if(this.state.enemy.state==='chase'&&this.state.enemy.target===p.id&&distance(p,this.state.enemy)<220)return {ok:false,error:'Break line of sight before hiding.'};p.status='hidden';p.light=false;p.animation='hide';return {ok:true};}
 ending(){if(this.state.decision==='erase')return 'THE QUIET EXIT — Four names leave the register. The experiment is erased, and so is the evidence. You escaped together. The institution will call it a power failure.';if(['letter','audit','photo'].every(e=>this.state.evidence.includes(e)))return 'THE WITNESSES — Four students step into the rain. The archive survives: the predictions, the harm, and the names of the people behind the data. This time, everyone is heard.';return 'FOUR PRESENT — The artificial identity is revoked. The audit survives. As dawn reaches the gate, the system counts four students leaving. Present together. Free together.';}
 tick(dt:number){
  this.time+=dt;this.state.tick++;if(this.state.phase!=='playing')return;this.state.elapsed+=dt;
  for(const p of this.state.players){const input=this.time-(this.lastInput.get(p.id)??-10)<.3?(this.inputs.get(p.id)??EMPTY_INPUT):{...EMPTY_INPUT,x:0,y:0,angle:p.angle,light:p.light};p.moving=false;p.sprinting=false;
   if(!p.connected||p.status==='captured'){this.velocity.set(p.id,{x:0,y:0});continue;}
   p.angle=input.angle;if(p.status==='hidden'){this.velocity.set(p.id,{x:0,y:0});p.battery=Math.min(100,p.battery+dt*.9);continue;}
   p.light=input.light&&p.battery>0;p.battery=Math.max(0,Math.min(100,p.battery+dt*(p.light?-.22:.75)));
   const length=Math.hypot(input.x,input.y),running=input.sprint&&p.stamina>2&&length>.05,speed=running?182:112,targetSpeed=speed*Math.min(1,length),targetX=length>.05?input.x/length*targetSpeed:0,targetY=length>.05?input.y/length*targetSpeed:0,velocity=this.velocity.get(p.id)??{x:0,y:0};
   let dvx=targetX-velocity.x,dvy=targetY-velocity.y,distance=Math.hypot(dvx,dvy),maxChange=(length>.05?1000:1400)*dt;if(distance>maxChange){dvx*=maxChange/distance;dvy*=maxChange/distance;}velocity.x+=dvx;velocity.y+=dvy;
   const dx=velocity.x*dt,dy=velocity.y*dt,steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/4)),stepX=dx/steps,stepY=dy/steps,startX=p.x,startY=p.y;
   for(let step=0;step<steps;step++){if(stepX!==0){if(canStand(this.world,p.x+stepX,p.y,this.state.doors))p.x+=stepX;else velocity.x=0;}if(stepY!==0){if(canStand(this.world,p.x,p.y+stepY,this.state.doors))p.y+=stepY;else velocity.y=0;}}
   const movedX=p.x-startX,movedY=p.y-startY;p.moving=Math.hypot(movedX,movedY)>Math.max(.2,dt*4);if(p.moving)p.facing=Math.atan2(movedY,movedX);p.sprinting=p.moving&&running;this.velocity.set(p.id,velocity);
   p.stamina=Math.max(0,Math.min(100,p.stamina+dt*(p.sprinting?-19:12)));
   if(this.time>(this.animationUntil.get(p.id)??0))p.animation=p.moving?(p.sprinting?'run':'walk'):'idle';
  }
  if(!this.state.practice)this.updateEnemy(dt);
  if(this.state.event&&this.time>this.state.event.until)this.state.event=null;
  if(!this.state.practice&&this.time>this.nextEvent){const kind=['blackout','announcement','flicker','telephone'][Math.floor(this.rng()*4)];const messages:Record<string,string>={blackout:'Backup failure • stay close and conserve your flashlights',announcement:'“Evacuation complete. Remaining students: five.”',flicker:'Voltage fluctuation • the lights are failing',telephone:'A telephone rings in an empty office'};this.state.event={kind,until:this.time+10,text:messages[kind]};this.nextEvent=this.time+60+this.rng()*65;}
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
  const next=this.path[0];if(next){const d=distance(e,next),speed=e.state==='chase'?142+this.state.chapter*4:73;const step=Math.min(d,speed*dt);if(d>1){e.angle=Math.atan2(next.y-e.y,next.x-e.x);e.x+=Math.cos(e.angle)*step;e.y+=Math.sin(e.angle)*step;}if(d<8)this.path.shift();}
  for(const p of this.state.players)if(p.connected&&p.status==='active'&&p.safeUntil<this.time&&distance(e,p)<24&&lineOfSight(this.world,e,p,this.state.doors)){this.capture(p);break;}
 }
 capture(p:Player){p.status='captured';p.animation='captured';p.x=27.5*TILE;p.y=(47+p.slot*.6)*TILE;this.velocity.set(p.id,{x:0,y:0});p.moving=false;this.state.enemy.state='capture';this.state.enemy.target=p.id;this.state.message=`${p.name} has been disconnected. Release containment in hostel reception.`;}
}
