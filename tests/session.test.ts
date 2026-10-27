import {test} from 'node:test';
import assert from 'node:assert/strict';
import {io,type Socket} from 'socket.io-client';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server/src/app.js';
import {CheckpointStore} from '../server/src/persistence/store.js';
import {keyboardMovement} from '../client/src/input.js';
import {EVIDENCE,PUZZLES} from '../shared/campaign.js';
import type {ChatMessage,RoomWelcome} from '../shared/types.js';

const emit=(socket:Socket,event:string,data:unknown):Promise<any>=>new Promise((resolve,reject)=>socket.timeout(3000).emit(event,data,(error:Error|null,result:unknown)=>error?reject(error):resolve(result)));
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(predicate:()=>boolean){const deadline=Date.now()+4000;while(!predicate()){assert.ok(Date.now()<deadline,'server transition timed out');await wait(25);}}
async function fixture(){
 const dir=await mkdtemp(join(tmpdir(),'lrc-session-')),server=await createApp({store:new CheckpointStore(join(dir,'saves.json'),'')});
 await new Promise<void>(resolve=>server.http.listen(0,'127.0.0.1',resolve));const url=`http://127.0.0.1:${(server.http.address() as {port:number}).port}`,clients:Socket[]=[];
 return {server,async connect(){const socket=io(url,{transports:['websocket'],forceNew:true,reconnection:false});clients.push(socket);await new Promise<void>((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);});return socket;},async close(){clients.forEach(s=>s.disconnect());await server.close();await rm(dir,{recursive:true,force:true});}};
}

test('mixed WASD and arrow inputs share axes without double speed or conflicting directions',()=>{
 const keys=(...names:string[])=>Object.fromEntries(names.map(name=>[name,{isDown:true}]));
 assert.deepEqual(keyboardMovement(keys('W')),{x:0,y:-1});assert.deepEqual(keyboardMovement(keys('UP')),{x:0,y:-1});
 assert.deepEqual(keyboardMovement(keys('W','UP','D','RIGHT')),{x:1,y:-1});
 assert.deepEqual(keyboardMovement(keys('LEFT','D','UP','S')),{x:0,y:0});
 assert.deepEqual(keyboardMovement(keys('A','DOWN')),{x:-1,y:1});
});

test('duplicate create requests produce one room, and an empty live lobby keeps a usable code',async()=>{
 const f=await fixture();try{
  const host=await f.connect(),responses=await Promise.all([emit(host,'create',{name:'Host'}),emit(host,'create',{name:'Host'})]);
  assert.equal(responses.filter(result=>result.ok).length,1);assert.equal(f.server.rooms.size,1);const created=responses.find(result=>result.ok),room=f.server.rooms.get(created.code)!;
  await emit(host,'leave',{});assert.equal(room.game.state.players.length,0);
  const newcomer=await f.connect(),joined=await emit(newcomer,'join',{name:'New host',code:created.code});assert.ok(joined.ok);assert.equal(joined.code,created.code);assert.equal(room.game.state.host,joined.playerId);
  const peer=await f.connect();await emit(peer,'join',{name:'Peer',code:created.code});await emit(newcomer,'ready',true);await emit(peer,'ready',true);assert.ok((await emit(newcomer,'start',{})).ok);
 }finally{await f.close();}
});

test('2, 3, and 4 teammates receive room-only chat through lobby, story, play, and failure',async()=>{
 const f=await fixture();try{
  const outsider=await f.connect(),other=await emit(outsider,'create',{name:'Other room'});let leaked=0;outsider.on('chat:message',()=>leaked++);
  const unaffiliated=await f.connect();assert.equal((await emit(unaffiliated,'chat:send','No room')).ok,false);
  for(const count of [2,3,4]){
   const host=await f.connect(),created=await emit(host,'create',{name:'Host'}),members=[host],received:ChatMessage[][]=[[]];host.on('chat:message',message=>received[0].push(message));
   for(let i=1;i<count;i++){const peer=await f.connect();assert.ok((await emit(peer,'join',{code:created.code,name:`Player ${i}`})).ok);members.push(peer);received.push([]);peer.on('chat:message',message=>received[i].push(message));}
   const room=f.server.rooms.get(created.code)!;
   for(const message of ['Lobby <img src=x onerror=alert(1)>','Story','Gameplay','After failure']){
    if(message==='Story'){for(const peer of members)await emit(peer,'ready',true);assert.ok((await emit(host,'start',{})).ok);assert.ok(room.game.state.presentation);}
    if(message==='Gameplay'){for(const peer of members)await emit(peer,'action',{kind:'skip-story'});await until(()=>!room.game.state.presentation);}
    if(message==='After failure'){room.game.state.phase='defeat';await until(()=>Boolean(room.game.state.result));}
    assert.ok((await emit(host,'chat:send',message)).ok);await until(()=>received.every(messages=>messages.at(-1)?.text===message));
    assert.ok(received.every(messages=>messages.at(-1)?.playerId===created.playerId));
   }
   assert.equal(leaked,0);assert.equal(f.server.rooms.get(other.code)!.chat.length,0);
   const resumed=await f.connect(),welcome=await emit(resumed,'resume',{code:created.code,token:created.token});assert.equal(welcome.chat.length,4);assert.equal(room.game.state.players.length,count);
   assert.equal((await emit(resumed,'chat:send',{text:'Spoof',room:other.code,name:'Someone else'})).ok,false);
   assert.equal((await emit(resumed,'chat:send','x'.repeat(501))).ok,false);assert.equal((await emit(resumed,'chat:send','\n\0')).ok,false);
   assert.ok((await emit(resumed,'chat:send','Fifth')).ok);assert.equal((await emit(resumed,'chat:send','Too fast')).ok,false);
   assert.equal(room.chat.length,5,'invalid/rate-limited messages are not recorded');
   // Expire the server rate window without a ten-second wall-clock delay per batch.
   for(let batch=0;batch<21;batch++){room.chatRates.clear();for(let i=0;i<5;i++)assert.ok((await emit(resumed,'chat:send',`History ${batch}-${i}`)).ok);await wait(125);}
   assert.equal(room.chat.length,100);assert.equal(room.chat.at(-1)?.text,'History 20-4');
   assert.equal((await emit(resumed,'resume',{code:other.code,token:other.token})).ok,false,'cannot silently change socket rooms');
   await emit(resumed,'leave',{});assert.equal((await emit(resumed,'chat:send','Gone')).ok,false);
  }
 }finally{await f.close();}
});

test('results return to the same lobby; checkpoint retry and restart preserve members and archive saves',async()=>{
 const f=await fixture();try{for(const count of [2,3,4]){
  const host=await f.connect(),created:RoomWelcome=await emit(host,'create',{name:'Host'}),members=[host];
  for(let i=1;i<count;i++){const peer=await f.connect();await emit(peer,'join',{code:created.code,name:`Peer ${i}`});members.push(peer);}
  const room=f.server.rooms.get(created.code)!,ids=room.game.state.players.map(p=>p.id);let starts=0;host.on('match',()=>starts++);
  const start=async()=>{for(const peer of members)assert.ok((await emit(peer,'ready',true)).ok);assert.ok((await emit(members[0],'start',{})).ok);assert.equal((await emit(members[0],'start',{})).ok,false);};
  await start();await emit(host,'chat:send','Keep our team together');
  const original=room.game,originalKey=original.state.checkpointCode;original.state.evidence=[EVIDENCE[0].id];original.state.solved=[PUZZLES[0].id];original.state.phase='defeat';await until(()=>Boolean(original.state.result));
  assert.ok(original.state.players.every(p=>!p.ready));assert.equal((await emit(host,'start',{})).ok,false,'result is not a startable lobby');
  original.state.result!.returnAt=Date.now()-1;await until(()=>original.state.phase==='lobby');
  for(const socket of members)assert.ok(f.server.io.sockets.sockets.get(socket.id!)?.rooms.has(created.code));
  assert.equal((await emit(members[1],'match:mode','restart')).ok,false);
  await emit(host,'ready',true);assert.ok((await emit(host,'match:mode','restart')).ok);assert.ok(room.game.state.players.every(p=>!p.ready));await emit(host,'match:mode','retry');
  const checkpoint=structuredClone(room.finished!);await start();await until(()=>starts===1);
  assert.notEqual(room.game,original);assert.equal(room.game.world.seed,checkpoint.seed);assert.deepEqual(room.game.state.evidence,checkpoint.evidence);assert.deepEqual(room.game.state.solved,checkpoint.solved);assert.notEqual(room.game.state.checkpointCode,originalKey);
  assert.deepEqual(room.game.state.players.map(p=>p.id),ids);assert.equal(room.game.state.host,created.playerId);assert.equal(room.chat.length,1);
  await room.saveQueue;assert.equal((await f.server.store.load(originalKey))?.complete,false);
  const retryKey=room.game.state.checkpointCode;room.game.state.solved=PUZZLES.map(p=>p.id);room.game.state.phase='won';await until(()=>room.game.state.result?.outcome==='won');room.game.state.result!.returnAt=Date.now()-1;await until(()=>room.game.state.phase==='lobby');
  host.disconnect();await until(()=>!room.game.state.players[0].connected);assert.equal(room.game.state.host,created.playerId);
  const reconnected=await f.connect(),welcome=await emit(reconnected,'resume',{code:created.code,token:created.token});members[0]=reconnected;
  assert.equal(welcome.code,created.code);assert.equal(welcome.state.phase,'lobby');assert.equal(welcome.state.result.mode,'restart');assert.equal(welcome.chat.length,1);
  await start();await room.saveQueue;
  assert.equal((await f.server.store.load(retryKey))?.complete,true,'the completed checkpoint stays complete after the lobby transition');
  assert.equal(room.game.state.chapter,0);assert.deepEqual(room.game.state.evidence,[]);assert.deepEqual(room.game.state.solved,[]);assert.equal(room.game.state.result,undefined);
  assert.deepEqual(room.game.state.players.map(p=>p.id),ids);assert.ok(room.game.state.players.every(p=>p.status==='active'&&p.inventory.join(',')==='battery,decoy'));assert.equal(room.game.state.host,created.playerId);
  assert.equal(f.server.rooms.get(created.code),room);assert.equal(room.tokens.size,count);assert.equal(room.sockets.size,count);
 }}finally{await f.close();}
});

test('replay serializes slow checkpoint saves, rejects duplicate starts, and rechecks the roster',async()=>{
 const f=await fixture();let release:()=>void=()=>{};
 try{
  const host=await f.connect(),created=await emit(host,'create',{name:'Host'}),peer=await f.connect(),joined=await emit(peer,'join',{code:created.code,name:'Peer'});
  await emit(host,'ready',true);await emit(peer,'ready',true);await emit(host,'start',{});
  const room=f.server.rooms.get(created.code)!,game=room.game;game.state.phase='defeat';await until(()=>Boolean(game.state.result));game.state.result!.returnAt=Date.now()-1;await until(()=>game.state.phase==='lobby');await room.saveQueue;
  await emit(host,'ready',true);await emit(peer,'ready',true);
  const save=f.server.store.save.bind(f.server.store);let saving=false;
  const gate=new Promise<void>(resolve=>release=resolve);
  f.server.store.save=async(code,checkpoint)=>{saving=true;await gate;await save(code,checkpoint);};
  const pending=emit(host,'start',{});await until(()=>saving);
  assert.equal((await emit(host,'start',{})).ok,false);peer.disconnect();await until(()=>!game.state.players[1].connected);release();
  assert.equal((await pending).ok,false,'readiness must still hold after storage completes');assert.equal(room.game,game);
  const resumed=await f.connect();await emit(resumed,'resume',{code:created.code,token:joined.token});await emit(resumed,'ready',true);
  const responses=await Promise.all([emit(host,'start',{}),emit(host,'start',{})]);assert.equal(responses.filter(result=>result.ok).length,1);assert.notEqual(room.game,game);assert.equal(room.game.state.players.length,2);
 }finally{release();await f.close();}
});
