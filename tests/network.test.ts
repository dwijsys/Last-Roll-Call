import { test } from 'node:test';
import assert from 'node:assert/strict';
import { io, type Socket } from 'socket.io-client';
import { createApp } from '../server/src/app.js';
import { CheckpointStore } from '../server/src/persistence/store.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const ackSamples:number[]=[];
const emit=(s:Socket,event:string,data:unknown):Promise<any>=>{const started=performance.now();return new Promise((resolve,reject)=>s.timeout(4000).emit(event,data,(err:Error|null,r:unknown)=>{if(err)reject(err);else{ackSamples.push(performance.now()-started);resolve(r);}}));};
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
test('real Socket.IO clients: room limits, ready gate, synchronization, session replacement, host transfer, save recovery',async()=>{const dir=await mkdtemp(join(tmpdir(),'lrc-net-')),server=await createApp({store:new CheckpointStore(join(dir,'save.json'),'')});await new Promise<void>(r=>server.http.listen(0,'127.0.0.1',r));const address=server.http.address() as {port:number},url=`http://127.0.0.1:${address.port}`,clients:Socket[]=[];const connect=async()=>{const s=io(url,{transports:['websocket'],forceNew:true,reconnection:false});clients.push(s);await new Promise<void>((r,j)=>{s.on('connect',r);s.on('connect_error',j);});return s;};try{
 assert.equal((await(await fetch(url+'/health')).json() as any).ok,true);const html=await fetch(url);assert.equal(html.status,200);assert.match(await html.text(),/LAST ROLL CALL/);assert.equal((await fetch(url+'/campaign/recovery')).status,200);assert.match((await fetch(url+'/assets/student-0-hd.png')).headers.get('content-type')??'',/image\/png/);const host=await connect(),created=await emit(host,'create',{name:'One'});assert.ok(created.ok);assert.match(created.code,/^[A-F0-9]{6}$/);assert.equal((await emit(host,'start',{})).ok,false);const invalid=await connect();assert.equal((await emit(invalid,'join',{name:'Invalid',code:'ZZZZZZ'})).ok,false);
 const guests=[];for(let i=1;i<4;i++){const s=await connect(),welcome=await emit(s,'join',{name:'Student '+i,code:created.code});assert.ok(welcome.ok);guests.push({s,welcome});}
 assert.equal((await emit(invalid,'join',{name:'Five',code:created.code})).ok,false);await emit(host,'ready',true);for(const {s} of guests)await emit(s,'ready',true);assert.ok((await emit(host,'start',{})).ok);for(const s of [host,...guests.map(g=>g.s)])assert.ok((await emit(s,'action',{kind:'skip-story'})).ok);await wait(120);
 const room=server.rooms.get(created.code)!;assert.equal(room.game.state.phase,'playing');const before=room.game.state.players[0].x;host.emit('input',{x:1,y:0,angle:0,sprint:false,light:true,seq:1});await wait(150);assert.ok(room.game.state.players[0].x>before);
 const observed=await new Promise<any>(r=>guests[0].s.once('state',r));assert.equal(observed.players.length,4);assert.ok(observed.players[0].x>before);let snapshots=0;const countSnapshot=()=>snapshots++;guests[0].s.on('state',countSnapshot);await wait(350);guests[0].s.off('state',countSnapshot);assert.ok(snapshots>=2&&snapshots<=5,`expected about 10 snapshots/second, received ${snapshots} in 350ms`);
 host.disconnect();await wait(100);assert.equal(room.game.state.host,guests[0].welcome.playerId);const recovered=await connect();assert.ok((await emit(recovered,'resume',{code:created.code,token:created.token})).ok);assert.equal(room.game.state.players.length,4);assert.ok(room.game.state.players[0].connected);
 const replacement=await connect();assert.ok((await emit(replacement,'resume',{code:created.code,token:created.token})).ok);await wait(70);assert.equal(recovered.connected,false);assert.ok(room.game.state.players[0].connected);
 assert.equal((await emit(invalid,'resume',{code:created.code,token:'wrong'})).ok,false);await wait(150);const restore=await emit(invalid,'create',{name:'Restored',checkpoint:created.state.checkpointCode});assert.ok(restore.ok);assert.equal(restore.world.seed,created.world.seed);assert.notEqual(restore.state.checkpointCode,created.state.checkpointCode,'restoring forks the save to prevent concurrent rooms overwriting each other');
 assert.equal((await emit(guests[0].s,'action',{kind:'solve',target:'p-final',answer:['Present together']})).ok,false);const sortedAcks=[...ackSamples].sort((a,b)=>a-b);console.log(`Socket.IO loopback ACK RTT: ${sortedAcks.length} samples, median ${sortedAcks[Math.floor(sortedAcks.length/2)].toFixed(2)} ms, p95 ${sortedAcks[Math.floor(sortedAcks.length*.95)].toFixed(2)} ms`);
 }finally{clients.forEach(s=>s.disconnect());await server.close();await rm(dir,{recursive:true,force:true});}});

test('2-4 player rooms start at their ready capacity and relay authenticated voice signaling',async()=>{const dir=await mkdtemp(join(tmpdir(),'lrc-size-')),server=await createApp({store:new CheckpointStore(join(dir,'save.json'),'' )});await new Promise<void>(r=>server.http.listen(0,'127.0.0.1',r));const address=server.http.address() as {port:number},url=`http://127.0.0.1:${address.port}`,clients:Socket[]=[];const connect=async()=>{const s=io(url,{transports:['websocket'],forceNew:true,reconnection:false});clients.push(s);await new Promise<void>((resolve,reject)=>{s.on('connect',resolve);s.on('connect_error',reject);});return s;};try{for(const count of [2,3,4]){const host=await connect(),created=await emit(host,'create',{name:`Host ${count}`});assert.ok(created.ok);await emit(host,'ready',true);assert.equal((await emit(host,'start',{})).ok,false,'a single player must not start');const players=[{socket:host,id:created.playerId}];for(let i=1;i<count;i++){const socket=await connect(),welcome=await emit(socket,'join',{name:`Player ${i}`,code:created.code});assert.ok(welcome.ok);players.push({socket,id:welcome.playerId});await emit(socket,'ready',true);}for(const player of players){const joined=await emit(player.socket,'voice:join',{});assert.ok(joined.ok);assert.equal(joined.peers.length,players.indexOf(player));assert.ok(joined.iceServers.some((ice:{urls:string|string[]})=>String(ice.urls).startsWith('stun:')));}const received=new Promise<any>(resolve=>players[1].socket.once('voice:signal',resolve));assert.ok((await emit(players[0].socket,'voice:signal',{to:players[1].id,description:{type:'offer',sdp:'v=0\\r\\n'}})).ok);assert.equal((await received).from,players[0].id);assert.equal((await emit(host,'start',{})).ok,true);assert.equal(server.rooms.get(created.code)?.game.state.players.length,count);const outsider=await connect();assert.equal((await emit(outsider,'join',{name:'Fifth',code:created.code})).ok,false);assert.equal((await emit(outsider,'voice:signal',{to:players[0].id,description:{type:'offer',sdp:'v=0'}})).ok,false);assert.equal((await emit(players[0].socket,'voice:leave',{})).ok,true);assert.equal(server.rooms.get(created.code)?.voicePlayers.size,count-1);}}finally{clients.forEach(socket=>socket.disconnect());await server.close();await rm(dir,{recursive:true,force:true});}});

test('captured status, rescue progress and revival synchronize to 2-, 3- and 4-player teams',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'lrc-rescue-')),server=await createApp({store:new CheckpointStore(join(dir,'save.json'),'' )});
 await new Promise<void>(resolve=>server.http.listen(0,'127.0.0.1',resolve));
 const address=server.http.address() as {port:number},url=`http://127.0.0.1:${address.port}`,clients:Socket[]=[];
 const connect=async()=>{const socket=io(url,{transports:['websocket'],forceNew:true,reconnection:false});clients.push(socket);await new Promise<void>((resolve,reject)=>{socket.on('connect',resolve);socket.on('connect_error',reject);});return socket;};
 const waitForState=(socket:Socket,predicate:(state:any)=>boolean)=>new Promise<any>((resolve,reject)=>{
  const timer=setTimeout(()=>{socket.off('state',listener);reject(new Error('Timed out waiting for synchronized rescue state.'));},5000);
  const listener=(state:any)=>{if(predicate(state)){clearTimeout(timer);socket.off('state',listener);resolve(state);}};
  socket.on('state',listener);
 });
 try{
  for(const count of [2,3,4]){
   const host=await connect(),created=await emit(host,'create',{name:`Rescue host ${count}`}),members=[{socket:host,id:created.playerId}];
   assert.ok(created.ok);await emit(host,'ready',true);
   for(let i=1;i<count;i++){const socket=await connect(),welcome=await emit(socket,'join',{name:`Rescue player ${i}`,code:created.code});assert.ok(welcome.ok);members.push({socket,id:welcome.playerId});await emit(socket,'ready',true);}
   for(const member of members)assert.ok((await emit(member.socket,'ready',true)).ok);
   assert.ok((await emit(host,'start',{})).ok);
   for(const member of members)assert.ok((await emit(member.socket,'action',{kind:'skip-story'})).ok);
   await wait(300);
   const room=server.rooms.get(created.code)!,game=room.game,rescuer=game.state.players[0],target=game.state.players[count-1];
   target.x=game.world.spawn.x;target.y=game.world.spawn.y;rescuer.x=target.x-40;rescuer.y=target.y;rescuer.safeUntil=game.time+100;
   const lastKnown={x:target.x,y:target.y},evidence=[...game.state.evidence],solved=[...game.state.solved];
   const capturedState=waitForState(members[count-1].socket,(snapshot:any)=>snapshot.players.find((player:any)=>player.id===target.id)?.status==='captured');
   game.capture(target);game.state.enemy.x=1;game.state.enemy.y=1;
   const captured=await capturedState;assert.deepEqual({x:captured.players.find((player:any)=>player.id===target.id).x,y:captured.players.find((player:any)=>player.id===target.id).y},lastKnown);
   const progressState=waitForState(members[count-1].socket,(snapshot:any)=>snapshot.rescue?.progress>=.1);
   assert.ok((await emit(host,'action',{kind:'interact',target:`revive:${target.id}`})).ok);
   const progress=await progressState;assert.equal(progress.rescue.targetId,target.id);assert.equal(progress.rescue.rescuerId,rescuer.id);
   const restoredState=waitForState(members[count-1].socket,(snapshot:any)=>snapshot.players.find((player:any)=>player.id===target.id)?.status==='active');
   const restored=await restoredState;assert.equal(restored.rescue,null);assert.deepEqual(restored.evidence,evidence);assert.deepEqual(restored.solved,solved);
   assert.equal(game.state.players.find((player:any)=>player.id===target.id)?.status,'active');
  }
 }finally{clients.forEach(socket=>socket.disconnect());await server.close();await rm(dir,{recursive:true,force:true});}
});
