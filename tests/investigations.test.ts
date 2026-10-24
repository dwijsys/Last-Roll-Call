import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../server/src/simulation/game.js';
import { INVESTIGATIONS, investigationById, clueFor, hintsFor } from '../shared/investigations.js';
import { validateInvestigations } from '../shared/investigation-map.js';
import { generateWorld, canStand, pathfind } from '../shared/world.js';
import { PUZZLES } from '../shared/campaign.js';
import { validCheckpoint } from '../server/src/persistence/store.js';
import type { Action } from '../shared/types.js';
import { CLIPS } from '../shared/media.js';
import { readFileSync } from 'node:fs';

export function action(g:Game,id:string,a:Action){g.time+=.25;return g.action(id,a);}
export function finishStory(g:Game){assert.ok(g.state.presentation);for(const p of g.state.players.filter(p=>p.connected))assert.ok(action(g,p.id,{kind:'skip-story'}).ok);g.tick(.05);assert.equal(g.state.presentation,null);}
export function readyGame(count=4,seed=1905){const g=new Game(seed,'p0','a'.repeat(24));for(let i=0;i<count;i++)g.addPlayer('p'+i,'Student '+i).ready=true;assert.ok(g.start());finishStory(g);return g;}
export function recover(g:Game,id:string,playerId?:string){const m=investigationById(id)!,task=g.state.investigation!.tasks.find(t=>t.id===id)!,p=g.state.players.find(p=>p.id===playerId)??g.state.players.find(p=>p.slot===task.ownerSlot)!,o=g.world.objects.find(o=>o.id===m.anchor)!;p.x=o.x;p.y=o.y;p.status='active';assert.ok(action(g,p.id,{kind:'interact',target:o.id}).ok);const result=action(g,p.id,{kind:'mission-solve',target:o.id,answer:[m.answer]});assert.ok(result.ok,result.error);assert.ok(task.completed);}
export function regroup(g:Game){const point=g.world.objects.find(o=>o.id===g.state.investigation!.gathering)!;for(const p of g.state.players){p.x=point.x;p.y=point.y;p.status='active';p.safeUntil=g.time+100;}g.tick(.05);}
function rounds(g:Game){for(let round=0;round<2;round++){assert.equal(g.state.investigation?.round,round);for(const task of g.state.investigation!.tasks)if(!task.completed)recover(g,task.id);g.tick(.05);assert.equal(g.state.presentation,null,'evidence alone cannot progress');regroup(g);assert.ok(g.state.presentation?.id.startsWith('reveal-'));finishStory(g);}assert.equal(g.state.investigation?.stage,'deductions');}

test('all 40 verified riddle pairs match reachable stations across 30 map seeds',()=>{
 assert.equal(INVESTIGATIONS.length,40);for(let seed=1;seed<=30;seed++){const w=generateWorld(seed);assert.deepEqual(validateInvestigations(w),[],`seed ${seed}`);for(const m of INVESTIGATIONS){assert.ok(m.observation.includes(m.answer)||m.options.includes(m.answer));assert.equal(hintsFor(m,w).length,4);assert.ok(clueFor(m,seed));}for(const o of w.objects.filter(o=>o.id.startsWith('gather-'))){assert.ok(canStand(w,o.x,o.y));assert.ok(pathfind(w,w.spawn,o).length);}}
 assert.equal(new Set(Array.from({length:30},(_,seed)=>clueFor(INVESTIGATIONS[0],seed))).size,2);
});
test('introductions synchronize, reject unilateral skips, freeze danger and require two students',()=>{
 const g=new Game(19,'p0','b'.repeat(24));for(let i=0;i<3;i++)g.addPlayer('p'+i,'Student').ready=true;g.start();assert.equal(g.state.presentation?.clips.length,7);const enemy={...g.state.enemy};action(g,'p0',{kind:'skip-story'});g.tick(.05);assert.ok(g.state.presentation);assert.deepEqual(g.state.enemy,enemy);assert.equal(g.action('p1',{kind:'interact',target:'e-register'}).ok,false);
 const first=g.state.presentation!.endsAt;g.time=first;g.tick(.05);assert.equal(g.state.presentation?.index,1);for(const p of g.state.players.slice(1))p.connected=false;const end=g.state.presentation!.endsAt;g.tick(.1);assert.ok(g.state.waitingForTeam);assert.equal(g.state.presentation!.endsAt,end+.1);
});
test('2, 3 and 4 students get distinct first leads and opt-in hints without automatic spoilers',()=>{
 for(const count of [2,3,4]){const g=readyGame(count),r=g.state.investigation!;assert.equal(new Set(r.tasks.map(t=>t.id)).size,4);for(const p of g.state.players){const task=r.tasks.find(t=>t.ownerSlot===p.slot)!;assert.ok(task);assert.equal(task.hints,0);const m=investigationById(task.id)!;for(let i=1;i<=4;i++){const result=action(g,p.id,{kind:'mission-hint',target:task.id});assert.ok(result.ok);assert.equal(result.hint,hintsFor(m,g.world)[i-1]);assert.equal(task.hints,i);}assert.equal(action(g,p.id,{kind:'mission-hint',target:r.tasks.find(t=>t.ownerSlot!==p.slot)!.id}).ok,false);}
 assert.ok(r.tasks.every(t=>!t.completed));}
});
test('a real inspection and supported deduction are required; duplicate discovery is idempotent',()=>{
 const g=readyGame(2),t=g.state.investigation!.tasks[0],m=investigationById(t.id)!,p=g.state.players.find(p=>p.slot===t.ownerSlot)!,o=g.world.objects.find(o=>o.id===m.anchor)!;
 assert.equal(action(g,p.id,{kind:'mission-solve',target:o.id,answer:[m.answer]}).ok,false);p.x=o.x;p.y=o.y;
 assert.equal(action(g,p.id,{kind:'mission-solve',target:o.id,answer:[m.answer]}).ok,false);assert.ok(action(g,p.id,{kind:'interact',target:o.id}).ok);assert.equal(action(g,p.id,{kind:'mission-solve',target:o.id,answer:['erase']}).ok,false);assert.ok(!t.completed);
 const before={x:g.state.enemy.x,y:g.state.enemy.y};recover(g,t.id);assert.ok(g.state.event);assert.deepEqual({x:g.state.enemy.x,y:g.state.enemy.y},before,'discovery never teleports the Evaluator');const n=g.state.evidence.length;assert.ok(action(g,p.id,{kind:'mission-solve',target:o.id,answer:[m.answer]}).ok);assert.equal(g.state.evidence.length,n);
});
test('captured or absent students prevent regroup; rescue preserves evidence and unlocks the revelation',()=>{
 const g=readyGame(3);for(const t of g.state.investigation!.tasks)recover(g,t.id);regroup(g);finishStory(g);for(const t of g.state.investigation!.tasks)recover(g,t.id);const point=g.world.objects.find(o=>o.id===g.state.investigation!.gathering)!;for(const p of g.state.players){p.x=point.x;p.y=point.y;}const captured=g.state.players[1],lastKnown={x:captured.x,y:captured.y};g.capture(captured);g.state.enemy.x=1;g.state.enemy.y=1;g.tick(.05);assert.equal(g.state.presentation,null);assert.deepEqual({x:captured.x,y:captured.y},lastKnown);assert.equal(captured.status,'captured');
 const rescuer=g.state.players[0];rescuer.x=captured.x-40;rescuer.y=captured.y;rescuer.safeUntil=g.time+100;assert.equal(action(g,rescuer.id,{kind:'interact',target:`revive:${captured.id}`}).ok,true);assert.equal(captured.status,'captured');g.tick(.05);assert.ok(g.state.rescue!.progress>0);assert.equal(action(g,rescuer.id,{kind:'interact',target:`revive:${captured.id}`}).ok,false,'duplicate rescue attempts are rejected');for(let i=0;i<60&&captured.status==='captured';i++)g.tick(.05);assert.equal(captured.status,'active');assert.match(g.state.message,/has been rescued!/);regroup(g);assert.ok(g.state.presentation);assert.equal(g.state.evidence.length,8);
});
test('containment cannot revive a captured student remotely',()=>{
 const g=readyGame(2),target=g.state.players[1],rescuer=g.state.players[0],station=g.world.objects.find(object=>object.id==='rescue')!;
 target.x=g.world.spawn.x;target.y=g.world.spawn.y;rescuer.x=station.x;rescuer.y=station.y;g.capture(target);
 assert.equal(action(g,rescuer.id,{kind:'interact',target:'rescue'}).ok,false);
 assert.equal(target.status,'captured');assert.equal(g.state.rescue,null);
});
test('the Evaluator can interrupt a rescue and captures of the whole team trigger defeat',()=>{
 const g=readyGame(2),[rescuer,target]=g.state.players;target.x=g.world.spawn.x;target.y=g.world.spawn.y;rescuer.x=target.x-40;rescuer.y=target.y;rescuer.safeUntil=g.time+100;g.capture(target);g.state.enemy.x=target.x+50;g.state.enemy.y=target.y;assert.ok(action(g,rescuer.id,{kind:'interact',target:`revive:${target.id}`}).ok);g.tick(.05);assert.equal(target.status,'captured');assert.equal(g.state.rescue,null);assert.match(g.state.message,/Evaluator interrupted/);
 g.state.enemy.x=1;g.state.enemy.y=1;g.time+=.25;assert.ok(action(g,rescuer.id,{kind:'interact',target:`revive:${target.id}`}).ok);for(let i=0;i<60&&target.status==='captured';i++)g.tick(.05);assert.equal(target.status,'active');
 g.capture(rescuer);g.capture(target);g.tick(.05);assert.equal(g.state.phase,'defeat');assert.match(g.state.message,/All active signals lost/);
});
test('one, two and three early finishers face warned AI encounters with escape and cooldown',()=>{
 for(const count of [1,2,3]){const g=readyGame(4),r=g.state.investigation!;for(const task of r.tasks.slice(0,count))recover(g,task.id);const point=g.world.objects.find(o=>o.id===r.gathering)!;for(const task of r.tasks.slice(0,count)){const p=g.state.players.find(p=>p.slot===task.ownerSlot)!;p.x=point.x;p.y=point.y;p.safeUntil=0;p.light=false;}g.state.event=null;g.state.enemy.x=g.world.objects.find(o=>o.id==='e-circuit')!.x;g.state.enemy.y=g.world.objects.find(o=>o.id==='e-circuit')!.y;g.state.enemy.state='patrol';r.encounterAt=g.time-1;const before={...g.state.enemy};g.tick(.05);assert.equal(g.state.event?.kind,'warning');assert.equal(r.encounterCount,0);g.time=r.warningUntil!;g.tick(.05);assert.equal(r.encounterCount,1);assert.equal(g.state.event?.kind,['','flicker','alarm','lockdown'][count]);assert.ok(Math.hypot(g.state.enemy.x-before.x,g.state.enemy.y-before.y)<20);g.time+=.5;g.tick(.05);assert.equal(g.state.enemy.state,'investigate');assert.ok(r.encounterAt>g.time+60);assert.ok(pathfind(g.world,point,g.world.spawn,g.state.doors).length||r.gathering==='gather-courtyard');
 const p=g.state.players.find(p=>p.slot===r.tasks[0].ownerSlot)!,x=p.x;g.setInput(p.id,{x:1,y:0,angle:0,sprint:true,light:false,seq:1});g.tick(.05);assert.ok(p.x>x,'waiting students retain movement');if(r.lockdownUntil){g.time=r.lockdownUntil;g.tick(.05);assert.equal(r.lockdownDoor,undefined);}}
});
test('disconnect grace restores personal progress; permanent departure reassigns unfinished work only',()=>{
 const g=readyGame(4),r=g.state.investigation!,t=r.tasks[0],owner=g.state.players.find(p=>p.slot===t.ownerSlot)!;action(g,owner.id,{kind:'mission-hint',target:t.id});owner.connected=false;g.director.disconnect(owner,false);g.tick(.05);assert.equal(t.ownerSlot,owner.slot);owner.connected=true;g.director.reconnect(owner);assert.equal(t.hints,1);
 owner.connected=false;g.director.disconnect(owner,true);g.tick(.05);assert.notEqual(t.ownerSlot,owner.slot);assert.equal(t.completed,false);assert.ok(!g.state.evidence.includes(investigationById(t.id)!.evidence[0]));recover(g,t.id);assert.ok(t.completed);
 const saved=g.checkpoint();assert.ok(validCheckpoint(saved));const restored=new Game(saved.seed,'new0','c'.repeat(24),saved);restored.addPlayer('new0','Restored').ready=true;restored.addPlayer('new1','Friend').ready=true;restored.start();finishStory(restored);assert.ok(restored.state.investigation!.tasks.find(task=>task.id===t.id)?.completed);assert.ok(restored.state.investigation!.tasks.every(task=>task.ownerSlot<2));assert.ok(validCheckpoint(restored.checkpoint()));
 const legacy={...saved};delete legacy.investigation;assert.ok(validCheckpoint(legacy));const corrupt=structuredClone(saved);corrupt.investigation!.round!.tasks.find(task=>!task.completed)!.completed=true;assert.equal(validCheckpoint(corrupt),false);
});
test('waiting students can hide, reopen a lockdown door and rescue a completed teammate',()=>{
 const g=readyGame(4),r=g.state.investigation!;for(const t of r.tasks.slice(0,3))recover(g,t.id);
 const point=g.world.objects.find(o=>o.id===r.gathering)!;for(const t of r.tasks.slice(0,3)){const p=g.state.players.find(p=>p.slot===t.ownerSlot)!;p.x=point.x;p.y=point.y;p.safeUntil=0;p.light=false;}
 g.state.enemy.x=57*32;g.state.enemy.y=82*32;g.state.enemy.state='patrol';g.state.event=null;r.encounterAt=g.time-1;g.tick(.05);g.time=r.warningUntil!;g.tick(.05);assert.ok(r.lockdownDoor,'three waiting students produce a real temporary door lock');
 const completed=g.state.players.find(p=>p.slot===r.tasks[0].ownerSlot)!,door=g.world.objects.find(o=>o.id===r.lockdownDoor)!;completed.x=door.x+35;completed.y=door.y;assert.ok(action(g,completed.id,{kind:'interact',target:door.id}).ok);assert.ok(!g.state.doors.includes(door.id),'the locked route can be manually reopened');
 const cabinet=g.world.objects.find(o=>o.id==='hide-'+r.gathering.slice(7))!;completed.x=cabinet.x;completed.y=cabinet.y;assert.ok(action(g,completed.id,{kind:'hide'}).ok);assert.equal(completed.status,'hidden');assert.ok(action(g,completed.id,{kind:'hide'}).ok);
 g.capture(completed);assert.ok(r.tasks[0].completed);const rescuer=g.state.players.find(p=>p.id!==completed.id)!;rescuer.x=completed.x-40;rescuer.y=completed.y;rescuer.safeUntil=g.time+100;g.state.enemy.x=1;g.state.enemy.y=1;assert.ok(action(g,rescuer.id,{kind:'interact',target:`revive:${completed.id}`}).ok);for(let i=0;i<60&&completed.status==='captured';i++)g.tick(.05);assert.equal(completed.status,'active');assert.ok(r.tasks[0].completed);assert.equal(g.state.presentation,null);
});
test('grace expiry reassigns a missing clue; a lone student cannot advance or solve',()=>{
 const g=readyGame(3),r=g.state.investigation!,task=r.tasks[0],p=g.state.players.find(p=>p.slot===task.ownerSlot)!;p.connected=false;g.director.disconnect(p,false);g.time+=89;g.tick(.05);assert.equal(task.ownerSlot,p.slot);g.time+=2;g.tick(.05);assert.notEqual(task.ownerSlot,p.slot);assert.equal(task.completed,false);
 const leaving=g.state.players.find(s=>s.connected)!;leaving.connected=false;g.director.disconnect(leaving,true);g.tick(.05);assert.ok(g.state.waitingForTeam);const active=g.state.players.find(s=>s.connected)!,m=investigationById(task.id)!,o=g.world.objects.find(o=>o.id===m.anchor)!;active.x=o.x;active.y=o.y;assert.equal(action(g,active.id,{kind:'interact',target:o.id}).ok,false);assert.equal(g.state.presentation,null);
});
test('all five chapters and ten rounds complete with 2, 3 and 4 students',()=>{
 for(const count of [2,3,4]){const g=readyGame(count,100+count);for(let chapter=0;chapter<5;chapter++){
  assert.equal(g.state.chapter,chapter);rounds(g);
  for(const puzzle of PUZZLES.filter(p=>p.chapter===chapter)){const solver=puzzle.id==='final'?count-1:0,p=g.state.players[solver],o=g.world.objects.find(o=>o.id==='p-'+puzzle.id)!;p.x=o.x;p.y=o.y;
   if(puzzle.id==='isolate'){for(const [i,id] of ['switch-lab','switch-library'].entries()){const index=count===2?i:i+1,switchPlayer=g.state.players[index],sw=g.world.objects.find(o=>o.id===id)!;switchPlayer.x=sw.x;switchPlayer.y=sw.y;assert.ok(action(g,switchPlayer.id,{kind:'interact',target:id}).ok);}p.x=o.x;p.y=o.y;}
   if(puzzle.id==='final'){assert.ok(action(g,p.id,{kind:'decision',target:o.id,choice:'preserve'}).ok);const plates=g.world.objects.filter(o=>o.id.startsWith('plate-')).slice(-count);g.state.players.forEach((p,i)=>{p.x=plates[i].x;p.y=plates[i].y;});}
   const result=action(g,p.id,{kind:'solve',target:o.id,answer:puzzle.answer});assert.ok(result.ok,`${count} players / ${puzzle.id}: ${result.error}`);
  }
  assert.equal(g.state.chapter,chapter,'terminal completion alone cannot change chapter');regroup(g);if(chapter<4){assert.equal(g.state.chapter,chapter+1);finishStory(g);}
 }
 assert.equal(g.state.phase,'won');assert.equal(g.state.revelations.length,10);assert.equal(g.state.solved.length,18);assert.ok(validCheckpoint(g.checkpoint()));}
});
test('every narrated beat is a bundled playable PCM WAV with measured timing',()=>{
 for(const [id,clip] of Object.entries(CLIPS)){const bytes=readFileSync(new URL(`../client/public/assets/narration/${id}.wav`,import.meta.url));assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WAVE');let offset=12,length=0;while(offset+8<=bytes.length){const size=bytes.readUInt32LE(offset+4);if(bytes.toString('ascii',offset,offset+4)==='data'){length=size;break;}offset+=8+size+(size%2);}assert.ok(length>22050);assert.ok(Math.abs(clip.seconds-length/44100-1.2)<.02);}
});
