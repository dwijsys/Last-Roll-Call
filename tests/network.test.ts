import { test } from 'node:test';
import assert from 'node:assert/strict';
import { io, type Socket } from 'socket.io-client';
import { createApp } from '../server/src/app.js';
import { CheckpointStore } from '../server/src/persistence/store.js';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const emit=(s:Socket,event:string,data:unknown):Promise<any>=>new Promise((resolve,reject)=>s.timeout(4000).emit(event,data,(err:Error|null,r:unknown)=>err?reject(err):resolve(r)));
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
test('real Socket.IO clients: room limits, ready gate, synchronization, session replacement, host transfer, save recovery',async()=>{const dir=await mkdtemp(join(tmpdir(),'lrc-net-')),server=await createApp({store:new CheckpointStore(join(dir,'save.json'),'')});await new Promise<void>(r=>server.http.listen(0,'127.0.0.1',r));const address=server.http.address() as {port:number},url=`http://127.0.0.1:${address.port}`,clients:Socket[]=[];const connect=async()=>{const s=io(url,{transports:['websocket'],forceNew:true,reconnection:false});clients.push(s);await new Promise<void>((r,j)=>{s.on('connect',r);s.on('connect_error',j);});return s;};try{
 assert.equal((await(await fetch(url+'/health')).json() as any).ok,true);const html=await fetch(url);assert.equal(html.status,200);assert.match(await html.text(),/LAST ROLL CALL/);assert.equal((await fetch(url+'/campaign/recovery')).status,200);assert.match((await fetch(url+'/assets/student-0-hd.png')).headers.get('content-type')??'',/image\/png/);const host=await connect(),created=await emit(host,'create',{name:'One'});assert.ok(created.ok);assert.match(created.code,/^[A-F0-9]{6}$/);assert.equal((await emit(host,'start',{})).ok,false);const invalid=await connect();assert.equal((await emit(invalid,'join',{name:'Invalid',code:'ZZZZZZ'})).ok,false);
 const guests=[];for(let i=1;i<4;i++){const s=await connect(),welcome=await emit(s,'join',{name:'Student '+i,code:created.code});assert.ok(welcome.ok);guests.push({s,welcome});}
 assert.equal((await emit(invalid,'join',{name:'Five',code:created.code})).ok,false);await emit(host,'ready',true);for(const {s} of guests)await emit(s,'ready',true);assert.ok((await emit(host,'start',{})).ok);await wait(120);
 const room=server.rooms.get(created.code)!;assert.equal(room.game.state.phase,'playing');const before=room.game.state.players[0].x;host.emit('input',{x:1,y:0,angle:0,sprint:false,light:true,seq:1});await wait(150);assert.ok(room.game.state.players[0].x>before);
 const observed=await new Promise<any>(r=>guests[0].s.once('state',r));assert.equal(observed.players.length,4);assert.ok(observed.players[0].x>before);
 host.disconnect();await wait(100);assert.equal(room.game.state.host,guests[0].welcome.playerId);const recovered=await connect();assert.ok((await emit(recovered,'resume',{code:created.code,token:created.token})).ok);assert.equal(room.game.state.players.length,4);assert.ok(room.game.state.players[0].connected);
 const replacement=await connect();assert.ok((await emit(replacement,'resume',{code:created.code,token:created.token})).ok);await wait(70);assert.equal(recovered.connected,false);assert.ok(room.game.state.players[0].connected);
 assert.equal((await emit(invalid,'resume',{code:created.code,token:'wrong'})).ok,false);await wait(150);const restore=await emit(invalid,'create',{name:'Restored',checkpoint:created.state.checkpointCode});assert.ok(restore.ok);assert.equal(restore.world.seed,created.world.seed);assert.notEqual(restore.state.checkpointCode,created.state.checkpointCode,'restoring forks the save to prevent concurrent rooms overwriting each other');
 assert.equal((await emit(guests[0].s,'action',{kind:'solve',target:'p-final',answer:['Present together']})).ok,false);
 }finally{clients.forEach(s=>s.disconnect());await server.close();await rm(dir,{recursive:true,force:true});}});
