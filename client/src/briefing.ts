import { CLIPS } from '../../shared/media';
import type { Snapshot } from '../../shared/types';

export class Narration {
 private audio=new Audio();private current='';private muted=localStorage.getItem('lrc-narration-muted')==='true';
 blocked=false;
 constructor(){this.audio.preload='auto';this.audio.muted=this.muted;this.audio.id='campus-narration';this.audio.hidden=true;document.body.append(this.audio);}
 isMuted(){return this.muted;}
 toggle(){this.muted=!this.muted;this.audio.muted=this.muted;localStorage.setItem('lrc-narration-muted',String(this.muted));}
 play(id:string,offset=0){
  if(this.current!==id){this.current=id;this.audio.src=`/assets/narration/${id}.wav`;this.audio.load();}
  const seek=()=>{if(Number.isFinite(this.audio.duration)&&Math.abs(this.audio.currentTime-offset)>.65)this.audio.currentTime=Math.min(offset,Math.max(0,this.audio.duration-.05));};
  if(this.audio.readyState>=1)seek();else this.audio.onloadedmetadata=seek;
  if(this.audio.paused&&!this.audio.ended)void this.audio.play().then(()=>{this.blocked=false;}).catch(()=>{this.blocked=true;});
 }
 unlock(){if(this.current)void this.audio.play().then(()=>{this.blocked=false;}).catch(()=>{this.blocked=true;});}
 stop(){this.audio.pause();this.current='';}
}
const safe=(text:string)=>text.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function illustration(art:string){
 if(art==='students')return '<div class="brief-students">'+[0,1,2,3].map(i=>`<i class="brief-student student-${i}"></i>`).join('')+'</div>';
 if(art==='evaluator')return '<div class="brief-evaluator"></div><div class="brief-scan"></div>';
 const frame=art==='terminal'?1:art==='panel'?5:art==='equipment'?4:2;
 return `<div class="brief-prop" style="--frame:${frame}"></div><div class="brief-document"><i></i><i></i><i></i><b>${art==='register'?'05':'?'}</b></div>`;
}
const controls=[
 ['Move and turn','WASD / arrow keys moves. Your character turns toward travel; aim your light with the mouse.','Use the left pad to move and the right pad to aim your flashlight.','move','W A S D'],
 ['Keep a light','Press F to toggle the flashlight. Darkness restores charge; batteries refill it.','Tap FLASHLIGHT to toggle it. Darkness restores charge; batteries refill it.','light','F'],
 ['Inspect carefully','Press E near a sleeve, terminal or mechanism. Read its observation before making a deduction.','Tap INTERACT near a sleeve, terminal or mechanism. Read the observation before making a deduction.','inspect','E'],
 ['Run when it matters','Hold Shift while moving to sprint. Sprinting drains stamina and makes noise.','Hold SPRINT while moving. Sprinting drains stamina and makes noise.','run','SHIFT'],
 ['Break sight, then hide','Press H near a cabinet. Escape the Evaluator’s sight first. Press again to leave.','Tap HIDE beside a cabinet after breaking the Evaluator’s sight. Tap again to leave.','hide','H'],
 ['Use your equipment','Q uses your first supply. Open BAG to choose or drop an item. A noise lure can draw danger away.','Tap ITEM to use your first supply. Open BAG to choose or drop equipment.','equipment','Q / BAG'],
 ['Keep the evidence','Tab opens the shared journal. Your personal riddle and optional hints are in LEADS. M opens the map.','JOURNAL holds shared evidence. LEADS holds your personal riddle and optional hints. MAP shows the campus.','records','TAB / M'],
 ['Stay connected','Open Team Chat to share observations. Recover your clues, regroup, and rescue captured teammates at their last known location.','Open Team Chat to share observations. Recover your clues, regroup, and rescue captured teammates at their last known location.','students','CHAT / TEAM']
];
export function showOnboarding(touch:boolean,done:()=>void){
 if(document.querySelector('#onboarding'))return;const root=document.createElement('div');root.id='onboarding';document.body.append(root);let index=0;
 const close=()=>{localStorage.setItem('lrc-onboarding-v2','complete');root.remove();done();};
 const render=()=>{const [title,desktop,mobile,art,key]=controls[index];root.innerHTML=`<div class="brief-backdrop"><section class="brief-card onboarding-card" role="dialog" aria-modal="true" aria-label="Controls introduction"><div class="eyebrow">CONTROLS · ${touch?'TOUCH':'KEYBOARD & MOUSE'} · ${index+1} / ${controls.length}</div><div class="control-demo demo-${art}">${illustration(art)}<div class="control-keys ${art==='move'?'movement-keys':''}">${touch?(art==='move'?'<i class="demo-pad"><i></i></i><span>MOVE / AIM</span>':`<span class="touch-key">${['MOVE / AIM','LIGHT','INTERACT','SPRINT','HIDE','ITEM / BAG','JOURNAL / MAP','CHAT'][index]}</span>`):key.split(' ').map(k=>`<kbd>${k}</kbd>`).join('')}</div></div><h2>${title}</h2><p>${touch?mobile:desktop}</p><div class="orientation-progress" aria-label="Step ${index+1} of ${controls.length}">${controls.map((_,i)=>`<i class="${i===index?'current':i<index?'complete':''}"></i>`).join('')}</div><div class="brief-actions"><button id="onboarding-prev" ${index===0?'disabled':''}>BACK</button><button id="onboarding-next" class="primary">${index===controls.length-1?'READY':'NEXT'}</button><button id="onboarding-skip">SKIP</button></div></section></div>`;root.querySelector<HTMLButtonElement>('#onboarding-prev')!.onclick=()=>{index--;render();};root.querySelector<HTMLButtonElement>('#onboarding-next')!.onclick=()=>{if(index===controls.length-1)close();else{index++;render();}};root.querySelector<HTMLButtonElement>('#onboarding-skip')!.onclick=close;root.querySelector<HTMLButtonElement>('#onboarding-next')!.focus();};render();
}
export class SharedBriefing {
 private root:HTMLElement|null=null;private key='';
 constructor(private narration:Narration,private skip:()=>void){}
 update(state:Snapshot|null){
  const p=state?.presentation;
  if(!p){if(this.root){this.root.remove();this.root=null;this.key='';this.narration.stop();}return;}
  const id=p.clips[p.index],clip=CLIPS[id],key=p.id+':'+p.index;
  if(!this.root){this.root=document.createElement('div');this.root.id='shared-briefing';document.body.append(this.root);}
  if(key!==this.key){this.key=key;this.root.innerHTML=`<div class="brief-backdrop"><section class="brief-card" data-presentation="${id.startsWith('chapter')?'chapter':id.startsWith('reveal')?'revelation':'story'}" role="dialog" aria-modal="true" aria-label="Shared story briefing"><div class="eyebrow">${id.startsWith('brief')?'FIELD OBJECTS':'CAMPUS TRANSMISSION'} · ${p.index+1} / ${p.clips.length}</div><div class="story-illustration">${illustration(clip.art)}</div><h2>${safe(clip.title)}</h2><p>${safe(clip.text)}</p><div class="brief-timeline"><i></i></div><div class="brief-actions"><button id="story-audio">ENABLE AUDIO</button><button id="story-mute"></button><button id="story-skip">VOTE TO SKIP</button></div><small id="story-status" role="status"></small></section></div>`;
   this.root.querySelector<HTMLButtonElement>('#story-audio')!.onclick=()=>this.narration.unlock();this.root.querySelector<HTMLButtonElement>('#story-mute')!.onclick=()=>this.narration.toggle();this.root.querySelector<HTMLButtonElement>('#story-skip')!.onclick=this.skip;
  }
  this.narration.play(id,Math.max(0,state!.time-p.startedAt));
  this.root.querySelector<HTMLButtonElement>('#story-mute')!.textContent=this.narration.isMuted()?'UNMUTE NARRATION':'MUTE NARRATION';
  this.root.querySelector<HTMLElement>('#story-audio')!.hidden=!this.narration.blocked;
  this.root.querySelector<HTMLElement>('#story-status')!.textContent=state!.waitingForTeam?'Waiting for at least two connected students.':`${p.votes.filter(id=>state!.players.some(s=>s.id===id&&s.connected)).length} skip votes · all connected students must agree`;
  this.root.querySelector<HTMLElement>('.brief-timeline i')!.style.width=`${Math.min(100,(state!.time-p.startedAt)/(p.endsAt-p.startedAt)*100)}%`;
 }
}
