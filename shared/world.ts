import { EVIDENCE, PUZZLES } from './campaign.js';
import { INVESTIGATIONS } from './investigations.js';
import { TILE, type Vec, type World, type Zone } from './types.js';
export function random(seed:number){let a=seed|0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
export const ZONES:Zone[]=[
 {id:'academic',name:'Academic Wing',subtitle:'Every absence leaves a trace',x:3,y:3,w:30,h:25,floor:0},
 {id:'lab',name:'Computer Laboratories',subtitle:'The machines remember',x:42,y:3,w:30,h:25,floor:1},
 {id:'library',name:'Central Library',subtitle:'Some records were never meant to be found',x:81,y:3,w:30,h:25,floor:2},
 {id:'hostel',name:'Hostel & Canteen',subtitle:'Room 203 is still occupied',x:3,y:36,w:30,h:25,floor:3},
 {id:'courtyard',name:'Central Courtyard',subtitle:'National Institute of Engineering',x:42,y:36,w:30,h:25,floor:4},
 {id:'block',name:'Sealed Block C',subtitle:'Final evaluation in progress',x:81,y:36,w:30,h:25,floor:6},
 {id:'maintenance',name:'Underground Maintenance',subtitle:'Something below is drawing power',x:42,y:69,w:30,h:25,floor:5}
];
export function generateWorld(seed:number):World {
 const rng=random(seed),width=114,height=97,tiles=Array(width*height).fill(7),solid=Array(width*height).fill(1);
 const w:World={width,height,tiles,solid,zones:ZONES.map(z=>({...z})),objects:[],props:[],spawn:{x:57*TILE,y:49*TILE},seed};
 const floor=(x:number,y:number,f:number)=>{tiles[y*width+x]=f;solid[y*width+x]=0;};
 for(const z of w.zones)for(let y=z.y+1;y<z.y+z.h-1;y++)for(let x=z.x+1;x<z.x+z.w-1;x++)floor(x,y,z.floor);
 const links=[['academic','lab'],['lab','library'],['academic','hostel'],['hostel','courtyard'],['lab','courtyard'],['library','block'],['courtyard','block'],['courtyard','maintenance']];
 for(const [a,b] of links){const za=w.zones.find(z=>z.id===a)!,zb=w.zones.find(z=>z.id===b)!;let x=za.x+15,y=za.y+12;const tx=zb.x+15,ty=zb.y+12;while(x!==tx||y!==ty){for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)floor(x+dx,y+dy,4);x+=Math.sign(tx-x);if(x===tx)y+=Math.sign(ty-y);}}
 // Room modules share a clear central aisle and perimeter paths. Furniture stays outside them.
 for(const z of w.zones){
  for(let row=0;row<3;row++)for(let col=0;col<4;col++){
   const x=z.x+4+col*6,y=z.y+4+row*7;if(Math.abs(x-(z.x+15))<3||Math.abs(y-(z.y+12))<3)continue;
   const kind=z.id==='library'?2:z.id==='lab'?1:z.id==='maintenance'?5:z.id==='courtyard'?6:z.id==='block'?7:z.id==='hostel'?3:0;
   w.props.push({x:x*TILE,y:y*TILE,kind,solid:true});for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++)solid[(y+dy)*width+x+dx]=1;
  }
  // Handcrafted side-room partitions, with generous doorways at both ends.
  if(z.id!=='courtyard')for(let y=z.y+3;y<z.y+z.h-3;y++){if(Math.abs(y-(z.y+12))<=3||y===z.y+5||y===z.y+19)continue;const x=z.x+9;tiles[y*width+x]=8;solid[y*width+x]=1;}
  const entries=[...EVIDENCE.filter(e=>e.location===z.id).map(e=>({id:'e-'+e.id,kind:'evidence' as const,label:e.title,ref:e.id,chapter:Math.min(...PUZZLES.filter(p=>p.clues.includes(e.id)).map(p=>p.chapter),e.optional?(e.id==='letter'?1:3):e.id==='map'?0:4)})),...PUZZLES.filter(p=>p.location===z.id).map(p=>({id:'p-'+p.id,kind:'puzzle' as const,label:p.title,ref:p.id,chapter:p.chapter}))];
  // Object stations are on clear accessible rows, not inside prop collisions.
  entries.forEach((o,i)=>{const x=z.x+3+(i%5)*5,y=z.y+8+Math.floor(i/5)*8;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)floor(x+dx,y+dy,z.floor);w.objects.push({...o,x:(x+.5)*TILE,y:(y+.5)*TILE});});
  w.objects.push({id:'hide-'+z.id,kind:'hide',label:'Hide in cabinet',chapter:0,x:(z.x+26.5)*TILE,y:(z.y+20.5)*TILE});
  w.objects.push({id:'door-'+z.id,kind:'door',label:'Service door',chapter:0,x:(z.x+9.5)*TILE,y:(z.y+12.5)*TILE});
  for(let i=0;i<3;i++){const x=z.x+14+Math.floor(rng()*3),y=z.y+19+i;w.objects.push({id:`supply-${z.id}-${i}`,kind:'item',label:['Battery','Noise lure','First aid'][i],ref:['battery','decoy','medkit'][i],chapter:0,x:(x+.5)*TILE,y:(y+.5)*TILE});}
 }
 w.objects.push({id:'switch-lab',kind:'switch',label:'Lab isolation switch',chapter:2,x:68.5*TILE,y:15.5*TILE},{id:'switch-library',kind:'switch',label:'Archive isolation switch',chapter:2,x:107.5*TILE,y:15.5*TILE},{id:'rescue',kind:'rescue',label:'Release containment',chapter:0,x:29.5*TILE,y:48.5*TILE},{id:'alarm',kind:'alarm',label:'Emergency alarm',chapter:0,x:59.5*TILE,y:42.5*TILE},{id:'campus-map',kind:'map',label:'Campus service map',chapter:0,x:55.5*TILE,y:47.5*TILE});
 // Four physical attendance plates, never assigned to one player twice.
 for(let i=0;i<4;i++)w.objects.push({id:'plate-'+i,kind:'switch',label:`Attendance plate ${i+1}`,chapter:4,x:(92+i*3)*TILE,y:56.5*TILE});
 // Seeded optional alcoves and debris, restricted to already passable corner tiles.
 for(const z of w.zones){const side=rng()<.5?-1:1;const x=side<0?z.x+1:z.x+z.w-2;for(let i=0;i<3;i++){const y=z.y+2+i;floor(x,y,z.floor);w.props.push({x:x*TILE,y:y*TILE,kind:8,solid:false});}}
 const final=w.objects.find(o=>o.id==='p-final')!;final.x=101*TILE;final.y=55*TILE;
 for(const m of INVESTIGATIONS){const o=w.objects.find(o=>o.id===m.anchor);if(o){o.chapter=m.chapter;o.label=m.container;}}
 // Handcrafted cross-walls define smaller rooms. Three openings preserve alternate routes.
 for(const z of w.zones)if(z.id!=='courtyard'){
  for(let x=z.x+1;x<z.x+z.w-1;x++){if([5,15,25].some(g=>Math.abs(x-z.x-g)<=1))continue;const y=z.y+10;if(w.objects.some(o=>Math.abs(o.x/TILE-x)<1.5&&Math.abs(o.y/TILE-y)<1.5))continue;tiles[y*width+x]=8;solid[y*width+x]=1;}
  const wallProp=z.id==='academic'?9:z.id==='hostel'?14:z.id==='maintenance'?12:z.id==='block'?7:2;
  for(const x of [z.x+12,z.x+21])w.props.push({x:x*TILE,y:(z.y+1)*TILE,kind:wallProp,solid:false});
 }
 // The lower archive is a real optional room, with seed-selected entrance side.
 const secretLeft=rng()<.5,sx=secretLeft?23:77,sy=76;
 for(let y=sy;y<sy+13;y++)for(let x=sx;x<sx+13;x++)floor(x,y,2);
 for(let x=Math.min(sx+6,57);x<=Math.max(sx+6,57);x++)for(let dy=-1;dy<=1;dy++)floor(x,82+dy,5);
 const secret=w.objects.find(o=>o.id==='e-audit')!;secret.x=(sx+6.5)*TILE;secret.y=(sy+5.5)*TILE;
 for(let i=0;i<4;i++)w.props.push({x:(sx+1+i*3)*TILE,y:(sy+.5)*TILE,kind:2,solid:false});
 // Bench-and-lamp islands make the arrival plaza readable without obstructing the aisle.
 for(const x of [49,62])for(const y of [43,54]){w.props.push({x:x*TILE,y:y*TILE,kind:10,solid:false});w.props.push({x:(x+1)*TILE,y:(y-2)*TILE,kind:11,solid:false});}
 // Gathering points use open aisles with multiple exits and reachable cover.
 for(const id of ['courtyard','lab','library','hostel','block']){const z=w.zones.find(z=>z.id===id)!;w.objects.push({id:'gather-'+id,kind:'map',label:z.name+' assembly point',chapter:0,x:(z.x+15.5)*TILE,y:(z.y+12.5)*TILE});}
 return w;
}
// World object topology is immutable during a match. Cache references, not door state:
// openings/lockdowns still take effect immediately through the supplied ID list.
const doorIndexes=new WeakMap<World,Map<string,Vec>>();
export function passable(w:World,x:number,y:number,doors:string[]=[]):boolean {
 const tx=Math.floor(x/TILE),ty=Math.floor(y/TILE);if(tx<0||ty<0||tx>=w.width||ty>=w.height||w.solid[ty*w.width+tx])return false;
 if(!doors.length)return true;
 let index=doorIndexes.get(w);if(!index){index=new Map(w.objects.filter(o=>o.kind==='door').map(o=>[o.id,o]));doorIndexes.set(w,index);}
 for(const id of doors){const door=index.get(id);if(door&&Math.abs(door.x-x)<19&&Math.abs(door.y-y)<19)return false;}
 return true;
}
export function canStand(w:World,x:number,y:number,doors:string[]=[]){return passable(w,x-8,y-6,doors)&&passable(w,x+8,y-6,doors)&&passable(w,x-8,y+6,doors)&&passable(w,x+8,y+6,doors);}
export function lineOfSight(w:World,a:Vec,b:Vec,doors:string[]=[]){const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/12);for(let i=1;i<n;i++)if(!passable(w,a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n,doors))return false;return true;}
export function pathfind(w:World,a:Vec,b:Vec,doors:string[]=[]):Vec[]{const sx=Math.floor(a.x/TILE),sy=Math.floor(a.y/TILE),tx=Math.floor(b.x/TILE),ty=Math.floor(b.y/TILE),start=sy*w.width+sx,goal=ty*w.width+tx;const q=[start],prev=new Map<number,number>([[start,-1]]);for(let i=0;i<q.length;i++){const k=q[i];if(k===goal)break;const x=k%w.width,y=Math.floor(k/w.width);for(const [dx,dy] of [[0,1],[1,0],[0,-1],[-1,0]]){const nx=x+dx,ny=y+dy,n=ny*w.width+nx;if(!prev.has(n)&&passable(w,(nx+.5)*TILE,(ny+.5)*TILE,doors)){prev.set(n,k);q.push(n);}}}if(!prev.has(goal))return[];const path:Vec[]=[];let k=goal;while(k!==start){path.push({x:(k%w.width+.5)*TILE,y:(Math.floor(k/w.width)+.5)*TILE});k=prev.get(k)!;}return path.reverse();}
export function validateWorld(w:World):string[]{const issues:string[]=[];for(const o of w.objects){if(!passable(w,o.x,o.y))issues.push(`${o.id} is blocked`);else if(!pathfind(w,w.spawn,o).length&&Math.hypot(w.spawn.x-o.x,w.spawn.y-o.y)>32)issues.push(`${o.id} is unreachable`);}return issues;}
export function zoneAt(w:World,p:Vec){return w.zones.find(z=>p.x>=z.x*TILE&&p.x<(z.x+z.w)*TILE&&p.y>=z.y*TILE&&p.y<(z.y+z.h)*TILE);}
