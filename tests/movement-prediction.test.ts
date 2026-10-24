import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MovementPrediction } from '../client/src/prediction.js';
import { locomotionFrame } from '../client/src/animation.js';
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
 assert.deepEqual(Array.from({length:8},(_,frame)=>locomotionFrame(frame*9.5,112,false)),[1,2,3,4,5,6,7,8]);
 assert.equal(locomotionFrame(90,182,true),1,'running loops on its own distance-based cadence');
 assert.equal(locomotionFrame(84,112,false),1,'walking completes a full gait cycle after its configured stride');
});
