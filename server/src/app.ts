import express from 'express';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Server, type Socket } from 'socket.io';
import { Game } from './simulation/game.js';
import { CheckpointStore } from './persistence/store.js';
import type { Action, Input } from '../../shared/types.js';
type Room={code:string;game:Game;tokens:Map<string,string>;sockets:Map<string,string>;lastActive:number;saving:boolean;syncTick:number;voicePlayers:Set<string>};
type Ack=(r:unknown)=>void;
type IceServer={urls:string|string[];username?:string;credential?:string};
export async function createApp(options:{store?:CheckpointStore;staticDir?:string;iceServers?:IceServer[]}={}){
 const store=options.store??new CheckpointStore();await store.init();const app=express(),http=createServer(app);
 const iceServers=options.iceServers??readIceServers();
 app.disable('x-powered-by');app.use((_req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');next();});
 const io=new Server(http,{maxHttpBufferSize:8192,pingTimeout:20000,pingInterval:10000,cors:process.env.ALLOWED_ORIGIN?{origin:process.env.ALLOWED_ORIGIN}:undefined});
 const rooms=new Map<string,Room>();let closing=false;
 app.get('/health',(_req,res)=>res.json({ok:!closing,service:'last-roll-call',rooms:rooms.size}));
 app.use(express.static(options.staticDir??resolve('dist/client'),{maxAge:'1h'}));
 app.get('*',(_req,res)=>res.sendFile(resolve(options.staticDir??'dist/client','index.html')));
 const broadcast=(r:Room)=>io.to(r.code).emit('state',r.game.state);
 function bind(socket:Socket,room:Room,id:string,token:string,ack:Ack){
  const old=room.sockets.get(id);if(old&&old!==socket.id){removeVoicePlayer(room,id,io);const previous=io.sockets.sockets.get(old);previous?.emit('session-replaced');previous?.disconnect(true);}
  socket.data.room=room.code;socket.data.player=id;socket.join(room.code);room.sockets.set(id,socket.id);room.game.clearInput(id);const p=room.game.state.players.find(p=>p.id===id)!;p.connected=true;room.game.director.reconnect(p);room.lastActive=Date.now();
  ack({ok:true,code:room.code,token,playerId:id,world:room.game.world,state:room.game.state});broadcast(room);
 }
 io.on('connection',socket=>{
  let rate=0,windowStart=Date.now();
  socket.use((_packet,next)=>{if(Date.now()-windowStart>1000){windowStart=Date.now();rate=0;}if(++rate>80){next(new Error('Rate limit exceeded'));return;}next();});
  const current=()=>rooms.get(socket.data.room);
  const wrap=(fn:(data:any,ack:Ack)=>Promise<void>|void)=>(data:unknown,ack:unknown)=>{const reply:Ack=typeof ack==='function'?ack as Ack:()=>{};Promise.resolve().then(()=>fn(data,reply)).catch(err=>{console.error('Socket request failed:',err instanceof Error?err.message:'unknown');reply({ok:false,error:'The server could not complete that request. Please try again.'});});};
  socket.on('create',wrap(async(data,ack)=>{
   if(socket.data.room){ack({ok:false,error:'Leave your current room first.'});return;}
   if(rooms.size>=100){ack({ok:false,error:'The campus server is full. Try again shortly.'});return;}
   const name=cleanName(data?.name);if(!name){ack({ok:false,error:'Enter a name between 1 and 20 characters.'});return;}
   const checkpoint=data?.checkpoint?await store.load(String(data.checkpoint)):undefined;
   if(data?.checkpoint&&!checkpoint){ack({ok:false,error:'That checkpoint could not be found or is incompatible.'});return;}
   if(checkpoint?.complete){ack({ok:false,error:'That campaign is complete. Create a new campaign to explore another seed.'});return;}
   let code='';do{code=randomBytes(4).toString('hex').slice(0,6).toUpperCase();}while(rooms.has(code));
   const id=randomUUID(),token=randomBytes(24).toString('hex'),saveCode=randomBytes(12).toString('hex');
   const game=new Game(checkpoint?.seed??randomBytes(4).readUInt32LE(),id,saveCode,checkpoint??undefined);game.addPlayer(id,name);
   const room:Room={code,game,tokens:new Map([[token,id]]),sockets:new Map(),lastActive:Date.now(),saving:false,syncTick:0,voicePlayers:new Set()};rooms.set(code,room);
   await store.save(saveCode,game.checkpoint());
   bind(socket,room,id,token,ack);
  }));
  socket.on('join',wrap((data,ack)=>{
   if(socket.data.room){ack({ok:false,error:'Leave your current room first.'});return;}
   const code=typeof data?.code==='string'?data.code.toUpperCase().trim():'';const room=rooms.get(code);if(!room){ack({ok:false,error:'Room not found. Check the six-character code.'});return;}
   if(room.game.state.phase!=='lobby'){ack({ok:false,error:'This campaign is underway. Original players can reconnect with their saved session.'});return;}
   if(room.game.state.players.length>=4){ack({ok:false,error:'This room already has the maximum of four players.'});return;}
   const name=cleanName(data?.name);if(!name){ack({ok:false,error:'Enter a name between 1 and 20 characters.'});return;}
   const id=randomUUID(),token=randomBytes(24).toString('hex');room.game.addPlayer(id,name);room.tokens.set(token,id);bind(socket,room,id,token,ack);
  }));
  socket.on('resume',wrap((data,ack)=>{const room=rooms.get(data?.code),id=room?.tokens.get(data?.token);if(!room||!id){ack({ok:false,error:'The live room has expired or the server restarted. Use Continue Campaign with your saved checkpoint to open a new lobby.'});return;}bind(socket,room,id,data.token,ack);}));
  socket.on('ready',wrap((data,ack)=>{const r=current(),p=r?.game.state.players.find(p=>p.id===socket.data.player);if(!r||!p||r.game.state.phase!=='lobby')return; p.ready=data===true;ack({ok:true});broadcast(r);}));
  socket.on('start',wrap((_data,ack)=>{const r=current();if(!r||r.game.state.host!==socket.data.player){ack({ok:false,error:'Only the host can start the campaign.'});return;}const ok=r.game.start();ack({ok,error:ok?undefined:'At least two and no more than four connected players must all be ready.'});broadcast(r);}));
  socket.on('input',(data:Input|Input[])=>{const r=current();if(!r||r.sockets.get(socket.data.player)!==socket.id)return;for(const input of (Array.isArray(data)?data.slice(0,8):[data]))if(input&&typeof input==='object')r.game.setInput(socket.data.player,input);});
  socket.on('voice:join',wrap((data,ack)=>{const r=current(),id=socket.data.player,player=r?.game.state.players.find(p=>p.id===id);if(!r||!id||r.sockets.get(id)!==socket.id||!player?.connected){ack({ok:false,error:'Join a campus room before joining voice chat.'});return;}const peers=[...r.voicePlayers].filter(peer=>peer!==id&&Boolean(r.sockets.get(peer)));r.voicePlayers.add(id);player.voiceJoined=true;player.micMuted=data?.muted!==false;for(const peer of peers){const peerSocket=r.sockets.get(peer);if(peerSocket)io.to(peerSocket).emit('voice:peer-joined',{playerId:id});}ack({ok:true,peers,iceServers});broadcast(r);}));
  socket.on('voice:status',wrap((data,ack)=>{const r=current(),id=socket.data.player,player=r?.game.state.players.find(p=>p.id===id);if(!r||!id||r.sockets.get(id)!==socket.id||!player?.connected||!r.voicePlayers.has(id)||typeof data?.muted!=='boolean'){ack({ok:false,error:'Join voice chat before changing microphone status.'});return;}player.micMuted=data.muted;ack({ok:true});broadcast(r);}));
  socket.on('voice:leave',wrap((_data,ack)=>{const r=current();if(r){removeVoicePlayer(r,socket.data.player,io);broadcast(r);}ack({ok:true});}));
  socket.on('voice:signal',wrap((data,ack)=>{const r=current(),from=socket.data.player,to=data?.to;if(!r||typeof from!=='string'||r.sockets.get(from)!==socket.id||!r.voicePlayers.has(from)||typeof to!=='string'||!r.voicePlayers.has(to)){ack({ok:false,error:'Voice signaling is only available between connected voice participants in your room.'});return;}const target=r.sockets.get(to);if(!target){removeVoicePlayer(r,to,io);ack({ok:false,error:'That player is no longer connected to voice chat.'});return;}const description=data.description,candidate=data.candidate;let signal:Record<string,unknown>|null=null;if(description&&typeof description==='object'&&(description.type==='offer'||description.type==='answer')&&typeof description.sdp==='string'&&description.sdp.length<=6000)signal={description:{type:description.type,sdp:description.sdp}};else if(candidate===null)signal={candidate:null};else if(candidate&&typeof candidate==='object'&&typeof candidate.candidate==='string'&&candidate.candidate.length<=4096&&(candidate.sdpMid===null||candidate.sdpMid===undefined||typeof candidate.sdpMid==='string')&&(candidate.sdpMLineIndex===null||candidate.sdpMLineIndex===undefined||Number.isInteger(candidate.sdpMLineIndex)))signal={candidate:{candidate:candidate.candidate,sdpMid:candidate.sdpMid??null,sdpMLineIndex:candidate.sdpMLineIndex??null,...(typeof candidate.usernameFragment==='string'?{usernameFragment:candidate.usernameFragment}:{})}};if(!signal){ack({ok:false,error:'Invalid voice signaling data.'});return;}io.to(target).emit('voice:signal',{from,...signal});ack({ok:true});}));
  socket.on('action',wrap((data,ack)=>{const r=current();if(!r||!data||typeof data!=='object'||!['interact','hide','use','drop','solve','hint','decision','mission-hint','mission-solve','skip-story'].includes(data.kind)){ack({ok:false,error:'Invalid interaction.'});return;}if(data.answer&&(!Array.isArray(data.answer)||data.answer.length>12||data.answer.some((s:unknown)=>typeof s!=='string'||s.length>120))){ack({ok:false,error:'Invalid answer.'});return;}const result=r.game.action(socket.data.player,data as Action);ack({...result,state:r.game.state});broadcast(r);}));
  socket.on('retry',wrap((_data,ack)=>{const r=current();if(!r||r.game.state.host!==socket.data.player){ack({ok:false,error:'The host can restore the checkpoint.'});return;}ack({ok:r.game.retry()});broadcast(r);}));
  const depart=(explicit=false)=>{const r=current();if(!r)return;const id=socket.data.player;if(r.sockets.get(id)!==socket.id)return;removeVoicePlayer(r,id,io);r.sockets.delete(id);const p=r.game.state.players.find(p=>p.id===id);if(p){p.connected=false;p.ready=false;r.game.director.disconnect(p,explicit);}r.game.clearInput(id);
   if(explicit&&r.game.state.phase==='lobby'){r.game.state.players=r.game.state.players.filter(p=>p.id!==id);r.game.state.players.forEach((p,i)=>p.slot=i);for(const [token,player]of r.tokens)if(player===id)r.tokens.delete(token);}
   if(r.game.state.host===id){const next=r.game.state.players.find(p=>p.connected);if(next)r.game.state.host=next.id;}r.lastActive=Date.now();broadcast(r);
  };
  socket.on('leave',wrap((_data,ack)=>{depart(true);socket.leave(socket.data.room);socket.data.room=null;socket.data.player=null;ack({ok:true});}));
  socket.on('disconnect',()=>depart());
 });
 let lastTick=performance.now(),accumulator=0;
 const interval=setInterval(()=>{const now=performance.now();accumulator=Math.min(.25,accumulator+(now-lastTick)/1000);lastTick=now;const steps=Math.floor((accumulator+1e-9)/.05);accumulator-=steps*.05;for(const [code,r]of rooms){const active=r.game.state.players.some(p=>p.connected);if(active){r.lastActive=Date.now();for(let step=0;step<steps;step++)r.game.tick(.05);r.syncTick+=steps;if(r.syncTick>=2){r.syncTick%=2;broadcast(r);}}else if(Date.now()-r.lastActive>30*60*1000){rooms.delete(code);continue;}
   if(r.game.dirty&&!r.saving){r.saving=true;r.game.dirty=false;store.save(r.game.state.checkpointCode,r.game.checkpoint()).catch(err=>{r.game.dirty=true;console.error('Checkpoint save failed:',err.message);io.to(r.code).emit('notice','Checkpoint storage is unavailable. Keep this room open while the server retries.');}).finally(()=>r.saving=false);}
  }},50);
 async function close(){closing=true;clearInterval(interval);for(const r of rooms.values())await store.save(r.game.state.checkpointCode,r.game.checkpoint());await new Promise<void>(done=>io.close(()=>done()));await store.close();}
 return {app,http,io,rooms,store,close};
}
function cleanName(name:unknown){return typeof name==='string'&&name.trim().length>0&&name.trim().length<=20?name.trim().replace(/[<>\x00-\x1f]/g,''):null;}
function removeVoicePlayer(room:Room,id:unknown,io:Server){if(typeof id!=='string'||!room.voicePlayers.delete(id))return;const player=room.game.state.players.find(p=>p.id===id);if(player){player.voiceJoined=false;player.micMuted=true;}for(const peer of room.voicePlayers){const socketId=room.sockets.get(peer);if(socketId)io.to(socketId).emit('voice:peer-left',{playerId:id});}}
function readIceServers():IceServer[]{const setting=process.env.WEBRTC_ICE_SERVERS;if(!setting)return[{urls:'stun:stun.l.google.com:19302'}];let parsed:unknown;try{parsed=JSON.parse(setting);}catch{throw new Error('WEBRTC_ICE_SERVERS must be a JSON array of ICE server objects.');}if(!Array.isArray(parsed)||parsed.length===0)throw new Error('WEBRTC_ICE_SERVERS must contain at least one ICE server.');return parsed.map((server,index)=>{if(!server||typeof server!=='object')throw new Error(`Invalid ICE server at index ${index}.`);const value=server as Record<string,unknown>,urls=value.urls;if(!(typeof urls==='string'&&/^(stun|stuns|turn|turns):/i.test(urls))&&!(Array.isArray(urls)&&urls.length>0&&urls.every(url=>typeof url==='string'&&/^(stun|stuns|turn|turns):/i.test(url))))throw new Error(`Invalid ICE server URL at index ${index}.`);if(value.username!==undefined&&typeof value.username!=='string'||value.credential!==undefined&&typeof value.credential!=='string')throw new Error(`Invalid ICE server credentials at index ${index}.`);return{urls:urls as string|string[],...(typeof value.username==='string'?{username:value.username}:{}),...(typeof value.credential==='string'?{credential:value.credential}:{})};});}
