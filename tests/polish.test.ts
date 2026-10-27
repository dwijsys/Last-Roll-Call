import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Gait,actionFrame} from '../client/src/animation.js';
import {Game} from '../server/src/simulation/game.js';
import {generateWorld,passable,canStand} from '../shared/world.js';

test('moving interaction, pickup, use and rescue poses preserve walking; stationary actions still render',()=>{
 const game=new Game(427,'p','a'.repeat(24)),player=game.addPlayer('p','Student');
 for(const animation of ['interact','pickup','use','rescued']){player.animation=animation;assert.equal(actionFrame(player,6,112),null);assert.notEqual(actionFrame(player,6,0),null);}
 player.status='captured';assert.equal(actionFrame(player,6,112),45);player.status='hidden';assert.equal(actionFrame(player,6,112),44);
 player.connected=false;assert.equal(actionFrame(player,6,112),47);
 const gait=new Gait();gait.update(14,112,false,0);const phase=gait.phase;gait.update(3,0,false,0);assert.equal(gait.phase,phase,'corrections at rest cannot advance the next step');assert.equal(gait.stepped,false);
});

test('indexed door collision matches the original geometry across cells, corners, and door transitions',()=>{
 const world=generateWorld(427),door=world.objects.find(o=>o.id==='door-lab')!;
 const reference=(x:number,y:number,doors:string[])=>{const tx=Math.floor(x/32),ty=Math.floor(y/32);return !(tx<0||ty<0||tx>=world.width||ty>=world.height||world.solid[ty*world.width+tx])&&!world.objects.some(o=>o.kind==='door'&&doors.includes(o.id)&&Math.abs(o.x-x)<19&&Math.abs(o.y-y)<19);};
 for(const doors of [[],['door-lab'],['door-lab','door-library'],[],['missing-door']])for(let i=0;i<5000;i++){const x=(i*71)%3700-15,y=(i*137)%3150-15;assert.equal(passable(world,x,y,doors),reference(x,y,doors));assert.equal(canStand(world,x,y,doors),[[-8,-6],[8,-6],[-8,6],[8,6]].every(([dx,dy])=>reference(x+dx,y+dy,doors)));}
 assert.equal(passable(world,door.x,door.y,[]),true);assert.equal(passable(world,door.x,door.y,[door.id]),false);assert.equal(passable(world,door.x,door.y,[]),true);
});

test('Evaluator respects a newly closed door on a cached route and keeps speed through path turns',()=>{
 const game=new Game(427,'p','a'.repeat(24)),enemy=game.state.enemy,door=game.world.objects.find(o=>o.id==='door-lab')!;
 enemy.x=door.x-38;enemy.y=door.y;enemy.state='patrol';game.state.doors=[door.id];
 const ai=game as any;ai.destination={x:door.x+38,y:door.y};ai.path=[{...ai.destination}];ai.aiClock=10;
 for(let i=0;i<4;i++)ai.updateEnemy(.05);
 assert.ok(enemy.x<door.x-26,'body cannot pass through the newly closed door');assert.ok(canStand(game.world,enemy.x,enemy.y,[door.id]));
 game.state.doors=[];ai.path=[{x:door.x+38,y:door.y}];ai.aiClock=10;
 for(let i=0;i<25;i++)ai.updateEnemy(.05);assert.ok(enemy.x>door.x,'opening the door restores passage');
 enemy.x=game.world.spawn.x;enemy.y=game.world.spawn.y;ai.path=[{x:enemy.x+1,y:enemy.y},{x:enemy.x+1,y:enemy.y+20}];ai.aiClock=10;const origin={x:enemy.x,y:enemy.y};ai.updateEnemy(.05);
 assert.ok(Math.abs((enemy.x-origin.x)+(enemy.y-origin.y)-73*.05)<1e-6,'the remaining tick is consumed after a waypoint');
});
