import {performance} from 'node:perf_hooks';
import {mkdir,writeFile} from 'node:fs/promises';
import {generateWorld,canStand,pathfind} from '../shared/world.js';
import {Game} from '../server/src/simulation/game.js';

const world=generateWorld(427),doors=['door-lab','door-library'];let checksum=0;
function measure(run:()=>void){run();const samples=[];for(let i=0;i<7;i++){const start=performance.now();run();samples.push(performance.now()-start);}samples.sort((a,b)=>a-b);return {medianMs:samples[3],minMs:samples[0],maxMs:samples[6]};}
const collision=measure(()=>{for(let i=0;i<40000;i++){const o=world.objects[i%world.objects.length];checksum+=Number(canStand(world,o.x+(i%7),o.y,i%2?doors:[]));}});
const paths=measure(()=>{for(let i=0;i<100;i++)checksum+=pathfind(world,world.spawn,world.objects[(i*13)%world.objects.length],i%2?doors:[]).length;});
const ticks=[];for(let sample=0;sample<8;sample++){
 const game=new Game(427,'0','a'.repeat(24));for(let i=0;i<4;i++){const p=game.addPlayer(String(i),'Student');p.ready=true;p.safeUntil=1e9;}
 game.start();game.state.presentation=null;
 const start=performance.now();for(let tick=0;tick<600;tick++){for(const p of game.state.players)game.setInput(p.id,{x:tick%80<40?1:-1,y:0,angle:0,sprint:false,light:true,seq:tick});game.tick(.05);}if(sample)ticks.push(performance.now()-start);
}
ticks.sort((a,b)=>a-b);
const results={seed:427,collision40000:collision,paths100:paths,ticks600:{medianMs:ticks[3],minMs:ticks[0],maxMs:ticks[6]},checksum};
await mkdir('test-results',{recursive:true});await writeFile(`test-results/profile-${process.argv[2]??'current'}.json`,JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));
