import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { io, type Socket } from 'socket.io-client';
import { createApp } from '../server/src/app.js';
import { CheckpointStore } from '../server/src/persistence/store.js';
import type { Snapshot } from '../shared/types.js';

function emit(socket:Socket,event:string,data:unknown){return new Promise<any>(resolve=>socket.emit(event,data,resolve));}

test('voice microphone status is authoritative, broadcast, and reset on leave',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'lrc-voice-status-'));
 const server=await createApp({store:new CheckpointStore(join(dir,'save.json'),'')});
 await new Promise<void>(resolve=>server.http.listen(0,'127.0.0.1',resolve));
 const address=server.http.address() as {port:number},url=`http://127.0.0.1:${address.port}`,clients:Socket[]=[];
 const connect=async()=>{
  const socket=io(url,{transports:['websocket'],forceNew:true,reconnection:false});clients.push(socket);
  await new Promise<void>((resolve,reject)=>{socket.on('connect',resolve);socket.on('connect_error',reject);});
  return socket;
 };
 try{
  const host=await connect(),created=await emit(host,'create',{name:'Host'});assert.ok(created.ok);
  const peer=await connect(),joined=await emit(peer,'join',{name:'Peer',code:created.code});assert.ok(joined.ok);
  await emit(host,'voice:join',{muted:false});await emit(peer,'voice:join',{muted:false});
  const peerState=new Promise<Snapshot>(resolve=>peer.on('state',(state:Snapshot)=>{
   if(state.players.find(player=>player.id===created.playerId)?.micMuted)resolve(state);
  }));
  assert.ok((await emit(host,'voice:status',{muted:true})).ok);
  const updated=await peerState;
  assert.equal(updated.players.find(player=>player.id===created.playerId)?.micMuted,true);
  const room=server.rooms.get(created.code);
  assert.equal(room?.game.state.players.find(player=>player.id===created.playerId)?.micMuted,true);
  assert.equal((await emit(host,'voice:status',{muted:'yes'})).ok,false);
  assert.ok((await emit(host,'voice:leave',{})).ok);
  const hostPlayer=room?.game.state.players.find(player=>player.id===created.playerId);
  assert.equal(hostPlayer?.voiceJoined,false);
  assert.equal(hostPlayer?.micMuted,true);
 }finally{
  clients.forEach(socket=>socket.disconnect());
  await server.close();
  await rm(dir,{recursive:true,force:true});
 }
});
