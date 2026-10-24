import { CHAPTERS, PUZZLES } from '../../../shared/campaign.js';
import { INVESTIGATIONS, investigationById, hintsFor } from '../../../shared/investigations.js';
import { validateInvestigations } from '../../../shared/investigation-map.js';
import { CLIPS, INTRO_CLIPS } from '../../../shared/media.js';
import { pathfind, random } from '../../../shared/world.js';
import type { Action, InvestigationSave, Player, Vec, WorldObject } from '../../../shared/types.js';
import type { Game } from './game.js';

const distance=(a:Vec,b:Vec)=>Math.hypot(a.x-b.x,a.y-b.y);
export const RECONNECT_GRACE=90;
export class InvestigationDirector {
 private offline=new Map<number,number>();
 private introSeen=false;
 private rng:()=>number;
 constructor(private game:Game,private noise:(v:Vec)=>void,saved?:InvestigationSave){
  this.rng=random(game.world.seed+303);this.introSeen=saved?.introSeen??false;
  if(saved){game.state.investigation=structuredClone(saved.round);game.state.revelations=[...saved.revelations];}
 }
 save():InvestigationSave {return {round:structuredClone(this.game.state.investigation),revelations:[...this.game.state.revelations],introSeen:this.introSeen};}
 start(){
  const g=this.game,errors=validateInvestigations(g.world);if(errors.length)throw new Error(errors.join('; '));
  if(g.state.investigation){const r=g.state.investigation;r.tasks.forEach(t=>t.ownerSlot=g.state.players[t.ownerSlot%g.state.players.length].slot);r.encounterAt=g.time+80;delete r.warningUntil;delete r.lockdownDoor;delete r.lockdownUntil;if(r.stage==='revelation')r.stage='regroup';}
  if(!this.introSeen)this.present('intro',INTRO_CLIPS);else this.present('chapter-resume',[`chapter-${g.state.chapter}`]);
 }
 disconnect(player:Player,permanent:boolean){this.offline.set(player.slot,permanent?this.game.time-RECONNECT_GRACE:this.game.time);this.game.dirty=true;}
 reconnect(player:Player){this.offline.delete(player.slot);this.game.inputs.delete(player.id);player.inputSeq=-1;player.safeUntil=this.game.time+8;}
 private present(id:string,clips:string[]){const g=this.game;g.state.presentation={id,clips,index:0,startedAt:g.time,endsAt:g.time+CLIPS[clips[0]].seconds,votes:[]};g.inputs.clear();g.state.players.forEach(p=>{p.moving=false;p.sprinting=false;p.vx=0;p.vy=0;});g.dirty=true;}
 private finishPresentation(){
  const g=this.game,id=g.state.presentation!.id;g.state.presentation=null;
  if(id==='intro'){this.introSeen=true;if(!g.state.investigation)this.assign(0);}
  else if(id.startsWith('reveal-')){const r=g.state.investigation!;if(r.round===0)this.assign(1);else{r.stage='deductions';g.state.message='Evidence combined. Resolve the chapter terminals, then regroup before leaving.';}}
  else if(!g.state.investigation)this.assign(0);
  for(const p of g.state.players)p.safeUntil=g.time+10;
  g.dirty=true;
 }
 private assign(round:number){
  const g=this.game,roster=g.state.players.filter(p=>p.connected),definitions=INVESTIGATIONS.filter(m=>m.chapter===g.state.chapter&&m.round===round);
  // Seeded Fisher-Yates keeps assignments distinct without randomizing semantics.
  for(let i=definitions.length-1;i>0;i--){const j=Math.floor(this.rng()*(i+1));[definitions[i],definitions[j]]=[definitions[j],definitions[i]];}
  const gathering=g.state.chapter===4?'gather-block':['gather-courtyard','gather-lab','gather-library','gather-hostel'][Math.floor(this.rng()*4)];
  g.state.investigation={chapter:g.state.chapter,round,stage:'investigating',gathering,encounterAt:g.time+75+this.rng()*35,encounterCount:0,tasks:definitions.map((m,i)=>({id:m.id,ownerSlot:roster[i%roster.length].slot,completed:m.evidence.every(e=>g.state.evidence.includes(e)),inspected:false,hints:0}))};
  g.state.message=`Investigation ${round+1}: interpret your personal clue. Recover the evidence and return to the marked assembly point.`;g.dirty=true;
 }
 action(player:Player,a:Action){
  const g=this.game,r=g.state.investigation;
  if(a.kind==='skip-story'){
   const p=g.state.presentation;if(!p)return{ok:false,error:'No shared presentation is playing.'};
   if(!p.votes.includes(player.id))p.votes.push(player.id);
   return{ok:true};
  }
  if(a.kind==='mission-hint'){
   const t=r?.tasks.find(t=>t.id===a.target&&t.ownerSlot===player.slot&&!t.completed),m=t&&investigationById(t.id);
   if(!t||!m)return{ok:false,error:'Select your unfinished investigation.'};
   t.hints=Math.min(4,t.hints+1);g.dirty=true;return{ok:true,hint:hintsFor(m,g.world)[t.hints-1]};
  }
  return null;
 }
 inspect(player:Player,o:WorldObject,a:Action):{ok:boolean;error?:string;investigation?:string;recovered?:boolean}|null {
  const g=this.game,r=g.state.investigation,definition=INVESTIGATIONS.find(m=>m.anchor===o.id);
  if(!definition)return null;
  if(g.state.evidence.includes(definition.evidence[0]))return{ok:true};
  const task=r?.tasks.find(t=>t.id===definition.id);
  if(!task)return{ok:false,error:'The sealed sleeve needs a lead from a later investigation round.'};
  if(a.kind==='mission-solve'){
   if(!task.inspected)return{ok:false,error:'Inspect the container and its surviving observation first.'};
   if(a.answer?.length!==1||a.answer[0]!==definition.answer){this.noise(player);return{ok:false,error:'That interpretation contradicts the observation. Inspect the surviving detail again.'};}
   task.completed=true;for(const id of definition.evidence)if(!g.state.evidence.includes(id))g.state.evidence.push(id);
   g.state.message='Evidence recovered and shared. Continue your next clue, or return to the assembly point and help your team.';
   this.discovery(player);g.dirty=true;return{ok:true,recovered:true};
  }
  if(a.kind!=='interact')return{ok:false,error:'Inspect this container first.'};
  task.inspected=true;g.dirty=true;return{ok:true,investigation:definition.id};
 }
 private discovery(player:Player){
  const g=this.game;if(g.state.event&&g.state.event.until>g.time)return;
  const kind=['flicker','announcement','blackout','recording'][Math.floor(this.rng()*4)];
  const texts:Record<string,string>={flicker:'The recovered record wakes a failing circuit. Footsteps answer from the corridor.',announcement:'“Record discrepancy detected. Verification continues.”',blackout:'The inspection trips a local supply. Your flashlight still works.',recording:'A damaged recording repeats: “Check the source. Do not trust the count.”'};
  g.state.event={kind,until:g.time+8,text:texts[kind]};
  // A physical noise changes the existing AI destination; never move the enemy.
  this.noise({x:player.x,y:player.y});player.safeUntil=Math.max(player.safeUntil,g.time+5);
 }
 private requiredRoster(){const g=this.game;return g.state.players.filter(p=>p.connected||g.time-(this.offline.get(p.slot)??g.time)<RECONNECT_GRACE);}
 private regrouped(){const g=this.game,r=g.state.investigation!,point=g.world.objects.find(o=>o.id===r.gathering)!;return this.requiredRoster().every(p=>p.connected&&p.status!=='captured'&&distance(p,point)<145);}
 private recoverAssignments(){
  const g=this.game,r=g.state.investigation,active=g.state.players.filter(p=>p.connected);if(!r||active.length<2)return;
  for(const p of g.state.players)if(!p.connected&&!this.offline.has(p.slot))this.offline.set(p.slot,g.time);
  for(const task of r.tasks){const owner=g.state.players.find(p=>p.slot===task.ownerSlot);if(task.completed||owner?.connected||owner&&g.time-(this.offline.get(owner.slot)??g.time)<RECONNECT_GRACE)continue;
   const next=[...active].sort((a,b)=>r.tasks.filter(t=>t.ownerSlot===a.slot&&!t.completed).length-r.tasks.filter(t=>t.ownerSlot===b.slot&&!t.completed).length)[0];task.ownerSlot=next.slot;g.state.message='An absent student’s unfinished lead has been reassigned. Its evidence still needs to be recovered.';g.dirty=true;
  }
 }
 update(dt=.05):boolean {
  const g=this.game,s=g.state;this.recoverAssignments();s.waitingForTeam=s.players.filter(p=>p.connected).length<2;
  if(s.waitingForTeam){if(s.presentation){s.presentation.startedAt+=dt;s.presentation.endsAt+=dt;}return true;}
  if(s.presentation){const p=s.presentation,roster=s.players.filter(p=>p.connected);if(roster.every(s=>p.votes.includes(s.id))){this.finishPresentation();}else if(g.time>=p.endsAt){if(++p.index>=p.clips.length)this.finishPresentation();else{p.startedAt=g.time;p.endsAt=g.time+CLIPS[p.clips[p.index]].seconds;}}return true;}
  const r=s.investigation;if(!r)return false;
  if(r.lockdownUntil&&g.time>=r.lockdownUntil){s.doors=s.doors.filter(id=>id!==r.lockdownDoor);delete r.lockdownUntil;delete r.lockdownDoor;}
  if(r.tasks.every(t=>t.completed&&investigationById(t.id)!.evidence.every(e=>s.evidence.includes(e)))){
   if(r.stage==='investigating'){r.stage='regroup';s.message='All required evidence recovered. Rescue any captured students and regroup at the assembly point.';g.dirty=true;}
   if(r.stage==='regroup'&&this.regrouped()){
    const id=`reveal-${r.chapter}-${r.round}`;if(!s.revelations.includes(id))s.revelations.push(id);r.stage='revelation';this.present(id,[id]);return true;
   }
  }
  if(r.stage==='deductions'&&PUZZLES.filter(p=>p.chapter===s.chapter).every(p=>s.solved.includes(p.id))&&this.regrouped()){
   if(s.chapter===4){s.phase='won';s.enemy.state='return';s.message=g.ending();}
   else{s.chapter++;s.investigation=null;s.message=CHAPTERS[s.chapter].opening;this.present('chapter-'+s.chapter,[`chapter-${s.chapter}`]);}
   g.dirty=true;return true;
  }
  this.waitingEncounter();return false;
 }
 private waitingEncounter(){
  const g=this.game,s=g.state,r=s.investigation!;if(r.stage!=='investigating')return;
  const point=g.world.objects.find(o=>o.id===r.gathering)!,waiting=s.players.filter(p=>p.connected&&p.status!=='captured'&&distance(p,point)<220&&r.tasks.some(t=>t.ownerSlot===p.slot)&&r.tasks.filter(t=>t.ownerSlot===p.slot).every(t=>t.completed));
  if(r.warningUntil){if(g.time<r.warningUntil)return;delete r.warningUntil;
   if(!waiting.length)return;
   this.noise(point);r.encounterCount++;const kind=waiting.length===1?'flicker':waiting.length===2?'alarm':'lockdown';
   if(kind==='lockdown'){
    const door=g.world.objects.filter(o=>o.kind==='door'&&!s.doors.includes(o.id)).sort((a,b)=>distance(a,point)-distance(b,point))[0];
    const cover=g.world.objects.find(o=>o.id==='hide-'+r.gathering.slice(7));
    if(door&&cover&&s.players.every(p=>distance(p,door)>40)&&pathfind(g.world,point,cover,[...s.doors,door.id]).length&&pathfind(g.world,point,g.world.spawn,[...s.doors,door.id]).length){s.doors.push(door.id);r.lockdownDoor=door.id;r.lockdownUntil=g.time+12;}
   }
   s.event={kind,until:g.time+12,text:kind==='lockdown'?'A service door locks for twelve seconds. Reopen it or use another route; the Evaluator heard the relay.':kind==='alarm'?'An assembly alarm carries into the corridor. Hide, distract or move away together.':'The lights flicker. Footsteps are drawn toward the assembly point.'};return;
  }
  if(g.time<r.encounterAt||!waiting.length||s.event||s.enemy.state==='chase'||distance(s.enemy,point)<300||waiting.some(p=>p.safeUntil>g.time))return;
  r.encounterAt=g.time+80+this.rng()*50;r.warningUntil=g.time+6;s.event={kind:'warning',until:g.time+6,text:'The assembly relay starts clicking. A warning lamp pulses. Find cover or move away.'};
 }
}
