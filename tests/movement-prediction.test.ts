import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MovementPrediction } from '../client/src/prediction.js';
import { locomotionFrame, Gait, facingRow, WALK_CYCLE_DISTANCE, RUN_CYCLE_DISTANCE } from '../client/src/animation.js';
import { RemoteMotion } from '../client/src/interpolation.js';
import { move, smoothAngle } from '../shared/movement.js';
import { generateWorld, canStand } from '../shared/world.js';
import { Game } from '../server/src/simulation/game.js';

test('prediction uses server collision rules and replays unacknowledged input across jitter',()=>{
 const w=generateWorld(100),g=new Game(100,'p','a'.repeat(24)),p=g.addPlayer('p','Student'),predictor=new MovementPrediction();
 predictor.reconcile(p,w,[]);const before=p.x;
 for(let seq=0;seq<12;seq++)predictor.step(w,{x:1,y:0,angle:0,sprint:false,light:true,seq},.05,[]);
 assert.ok(predictor.state!.x>before+40,'local movement renders before the next snapshot');
 const authoritative={...p,vx:0,vy:0};for(let seq=0;seq<10;seq++)move(w,authoritative,{x:1,y:0,angle:0,sprint:false,light:true,seq},.05,[]);
 predictor.reconcile({...p,...authoritative,inputSeq:9},w,[]);assert.ok(predictor.state!.x>authoritative.x,'unacknowledged commands are replayed');
 predictor.reconcile({...p,...authoritative,inputSeq:11},w,[]);assert.equal(predictor.state!.x,authoritative.x);
 const wall={...p,x:4*32+10,y:4*32+16,vx:0,vy:0};predictor.reconcile(wall,w,[]);for(let seq=12;seq<32;seq++)predictor.step(w,{x:-1,y:-1,angle:0,sprint:true,light:true,seq},.05,[]);assert.ok(canStand(w,predictor.state!.x,predictor.state!.y));
 predictor.reconcile({...p,status:'captured',x:880,y:1500,inputSeq:32},w,[]);assert.equal(predictor.state!.x,880);assert.equal(predictor.state!.vx,0);
});
test('flashlight smoothing takes the short turn across the angle wrap',()=>{const from=Math.PI-.05,to=-Math.PI+.05;const next=smoothAngle(from,to,.016);assert.ok(next>from&&next<from+.1);});
test('locomotion frames follow rendered travel at high refresh rates and return to idle when stopped',()=>{
 assert.equal(locomotionFrame(12,2,false),0,'visual corrections below walking speed do not trigger a gait');
 assert.deepEqual(Array.from({length:8},(_,frame)=>locomotionFrame(frame*WALK_CYCLE_DISTANCE/8,112,false)),[1,2,3,4,5,6,7,8]);
 assert.equal(locomotionFrame(RUN_CYCLE_DISTANCE,182,true),1,'running loops on its own distance-based cadence');
 assert.equal(locomotionFrame(WALK_CYCLE_DISTANCE,112,false),1,'walking completes a full gait cycle after its configured stride');
});

test('fixed commands are simulated and acknowledged exactly once, including queued turns',()=>{
 const g=new Game(100,'p','a'.repeat(24)),p=g.addPlayer('p','One');g.addPlayer('q','Two');for(const player of g.state.players){player.ready=true;player.safeUntil=1e9;}g.start();g.state.presentation=null;
 const prediction=new MovementPrediction();prediction.reconcile(p,g.world,[]);
 for(let seq=0;seq<90;seq++){
  const input={x:seq<40?1:0,y:seq>=40&&seq<70?1:0,angle:0,sprint:seq<60,light:true,seq,fixed:true};
  prediction.step(g.world,input,1/60,[]);g.setInput(p.id,input);g.setInput(p.id,input);
  if(seq%3===2){g.tick(.05);assert.equal(p.inputSeq,seq);assert.ok(Math.hypot(p.x-prediction.state!.x,p.y-prediction.state!.y)<1e-6);prediction.reconcile(p,g.world,[]);}
 }
 assert.equal(p.moving,false);
});

test('movement distance is stable at 30, 60, and 144 Hz, including acceleration and braking',()=>{
 const w=generateWorld(100),results=[];
 for(const hz of [30,60,144]){const p={...w.spawn,vx:0,vy:0,stamina:100,facing:0,moving:false,sprinting:false};for(let frame=0;frame<hz;frame++)move(w,p,{x:1,y:1,angle:0,sprint:false,light:true,seq:frame},1/hz);for(let frame=0;frame<hz/2;frame++)move(w,p,{x:0,y:0,angle:0,sprint:false,light:true,seq:frame},1/hz);results.push(p);}
 for(const p of results){assert.ok(Math.hypot(p.x-results[0].x,p.y-results[0].y)<.1);assert.equal(p.moving,false);}
});

test('eight-way facing is stable at boundaries and running preserves gait phase',()=>{
 assert.deepEqual(Array.from({length:8},(_,i)=>facingRow(Math.PI/2+i*Math.PI/4)),[0,1,2,3,4,5,6,7]);
 assert.equal(facingRow(Math.PI/2+Math.PI/8+.01,0),0);
 const gait=new Gait();gait.update(14,112,false,0);const phase=gait.phase;const frame=gait.update(0,182,true,0);assert.equal(gait.phase,phase);assert.equal(frame%17,11);assert.equal(gait.update(0,0,false,0)%17,0);
});

test('remote interpolation tolerates jitter, holds at stops and resets on rescue teleport',()=>{
 const g=new Game(100,'p','a'.repeat(24)),p=g.addPlayer('p','One'),buffer=new RemoteMotion();
 for(let i=0;i<5;i++)buffer.push({...p,x:100+i*10,y:100,vx:100,vy:0},i*100,1000+i*100+(i%2)*25);
 let last=0;for(let now=1100;now<1700;now+=16){const sample=buffer.sample(now)!;assert.ok(sample.x>=last);assert.ok(sample.x<=140,'no extrapolation through obstacles');last=sample.x;}
 buffer.push({...p,x:1000,y:2000},600,1600);assert.equal(buffer.sample(1700)!.x,1000);
});

test('queued input cannot exceed server time and reconnect clears stale commands',()=>{
 const g=new Game(100,'p','a'.repeat(24)),p=g.addPlayer('p','One');g.addPlayer('q','Two');for(const player of g.state.players){player.ready=true;player.safeUntil=1e9;}g.start();g.state.presentation=null;
 const start=p.x;for(let seq=0;seq<200;seq++)g.setInput(p.id,{x:1,y:0,angle:0,sprint:true,light:true,seq,fixed:true});g.tick(.05);assert.ok(p.x-start<3,'a burst cannot buy simulation time');
 g.clearInput(p.id);const stopped=p.x;g.tick(.05);assert.equal(p.x,stopped);g.setInput(p.id,{x:-1,y:0,angle:0,sprint:false,light:true,seq:0,fixed:true});g.tick(.05);assert.ok(p.x<stopped,'new connection can restart sequence numbering');
});

test('foot contacts occur twice per cycle and corrections at rest produce no footsteps',()=>{
 const gait=new Gait();let contacts=0;for(let i=0;i<56;i++){gait.update(1,112,false,0);if(gait.stepped)contacts++;}assert.equal(contacts,2);gait.update(.5,0,false,0);assert.equal(gait.stepped,false);
});
