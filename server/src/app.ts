import express from 'express';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Server, type Socket } from 'socket.io';
import { Game } from './simulation/game.js';
import { CheckpointStore } from './persistence/store.js';
import type { Action, Input, ChatMessage, Checkpoint } from '../../shared/types.js';
type Room={code:string;game:Game;tokens:Map<string,string>;sockets:Map<string,string>;lastActive:number;saving:boolean;starting:boolean;departed:Set<string>;syncTick:number;chat:ChatMessage[];chatRates:Map<string,number[]>;finished?:Checkpoint;saveQueue:Promise<void>};
type Ack=(r:unknown)=>void;
export async function createApp(options:{store?:CheckpointStore;staticDir?:string}={}){
 const store=options.store??new CheckpointStore();await store.init();const app=express(),http=createServer(app);
 app.disable('x-powered-by');app.use((_req,res,next)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');next();});
 const io=new Server(http,{maxHttpBufferSize:8192,pingTimeout:20000,pingInterval:10000,cors:process.env.ALLOWED_ORIGIN?{origin:process.env.ALLOWED_ORIGIN}:undefined});
 const rooms=new Map<string,Room>();let closing=false;
 app.get('/health',(_req,res)=>res.json({ok:!closing,service:'last-roll-call',rooms:rooms.size}));
 app.use(express.static(options.staticDir??resolve('dist/client'),{maxAge:'1h'}));
 app.get('*',(_req,res)=>res.sendFile(resolve(options.staticDir??'dist/client','index.html')));
 const broadcast=(r:Room)=>io.to(r.code).emit('state',r.game.state);
 function bind(socket:Socket,room:Room,id:string,token:string,ack:Ack){
  const old=room.sockets.get(id);if(old&&old!==socket.id){const previous=io.sockets.sockets.get(old);previous?.emit('session-replaced');previous?.disconnect(true);}
  socket.data.room=room.code;socket.data.player=id;socket.join(room.code);room.sockets.set(id,socket.id);room.departed.delete(id);room.game.clearInput(id);const p=room.game.state.players.find(p=>p.id===id)!;p.connected=true;room.game.director.reconnect(p);room.lastActive=Date.now();
  ack({ok:true,code:room.code,token,playerId:id,world:room.game.world,state:room.game.state,chat:room.chat});broadcast(room);
 }
 io.on('connection',socket=>{
  let rate=0,windowStart=Date.now();
  socket.use((_packet,next)=>{if(Date.now()-windowStart>1000){windowStart=Date.now();rate=0;}if(++rate>80){next(new Error('Rate limit exceeded'));return;}next();});
  const current=()=>{const room=rooms.get(socket.data.room);return room?.sockets.get(socket.data.player)===socket.id?room:undefined;};
  const wrap=(fn:(data:any,ack:Ack)=>Promise<void>|void)=>(data:unknown,ack:unknown)=>{const reply:Ack=typeof ack==='function'?ack as Ack:()=>{};Promise.resolve().then(()=>fn(data,reply)).catch(err=>{console.error('Socket request failed:',err instanceof Error?err.message:'unknown');reply({ok:false,error:'The server could not complete that request. Please try again.'});});};
  socket.on('create',wrap(async(data,ack)=>{
   if(socket.data.room||socket.data.joining){ack({ok:false,error:'A room connection is already active.'});return;}
   if(rooms.size>=100){ack({ok:false,error:'The campus server is full. Try again shortly.'});return;}
   const name=cleanName(data?.name);if(!name){ack({ok:false,error:'Enter a name between 1 and 20 characters.'});return;}
   socket.data.joining=true;
   try{
   const checkpoint=data?.checkpoint?await store.load(String(data.checkpoint)):undefined;
   if(data?.checkpoint&&!checkpoint){ack({ok:false,error:'That checkpoint could not be found or is incompatible.'});return;}
   if(checkpoint?.complete){ack({ok:false,error:'That campaign is complete. Create a new campaign to explore another seed.'});return;}
   let code='';do{code=randomBytes(4).toString('hex').slice(0,6).toUpperCase();}while(rooms.has(code));
   const id=randomUUID(),token=randomBytes(24).toString('hex'),saveCode=randomBytes(12).toString('hex');
   const game=new Game(checkpoint?.seed??randomBytes(4).readUInt32LE(),id,saveCode,checkpoint??undefined);game.addPlayer(id,name);
   const room:Room={code,game,tokens:new Map([[token,id]]),sockets:new Map(),lastActive:Date.now(),saving:false,starting:false,departed:new Set(),syncTick:0,chat:[],chatRates:new Map(),saveQueue:Promise.resolve()};rooms.set(code,room);
   try{await store.save(saveCode,game.checkpoint());}catch(error){rooms.delete(code);throw error;}
   if(!socket.connected){rooms.delete(code);return;}
   bind(socket,room,id,token,ack);
   }finally{socket.data.joining=false;}
  }));
  socket.on('join',wrap((data,ack)=>{
   if(socket.data.room||socket.data.joining){ack({ok:false,error:'A room connection is already active.'});return;}
   const code=typeof data?.code==='string'?data.code.toUpperCase().trim():'';const room=rooms.get(code);if(!room){ack({ok:false,error:'Room not found. Check the six-character code.'});return;}
   if(room.game.state.phase!=='lobby'){ack({ok:false,error:'This campaign is underway. Original players can reconnect with their saved session.'});return;}
   if(room.game.state.players.length>=4){ack({ok:false,error:'This room already has the maximum of four players.'});return;}
   const name=cleanName(data?.name);if(!name){ack({ok:false,error:'Enter a name between 1 and 20 characters.'});return;}
   const id=randomUUID(),token=randomBytes(24).toString('hex');room.game.addPlayer(id,name);room.tokens.set(token,id);if(!room.game.state.players.some(p=>p.id===room.game.state.host))room.game.state.host=id;bind(socket,room,id,token,ack);
  }));
  socket.on('resume',wrap((data,ack)=>{if(socket.data.joining||(socket.data.room&&socket.data.room!==data?.code)){ack({ok:false,error:'Leave your current room first.'});return;}const room=rooms.get(data?.code),id=room?.tokens.get(data?.token);if(!room||!id){ack({ok:false,error:'The live room has expired or the server restarted. Use Continue Campaign with your saved checkpoint to open a new lobby.'});return;}if(socket.data.player&&socket.data.player!==id){ack({ok:false,error:'Leave your current player session first.'});return;}bind(socket,room,id,data.token,ack);}));
  socket.on('ready',wrap((data,ack)=>{const r=current(),p=r?.game.state.players.find(p=>p.id===socket.data.player);if(!r||!p||r.game.state.phase!=='lobby'){ack({ok:false,error:'Ready is available in the lobby.'});return;} p.ready=data===true;ack({ok:true});broadcast(r);}));
  socket.on('match:mode',wrap((mode,ack)=>{
   const r=current(),result=r?.game.state.result;
   if(!r||r.starting||r.game.state.host!==socket.data.player||r.game.state.phase!=='lobby'||result?.outcome!=='defeat'||!['retry','restart'].includes(mode)){ack({ok:false,error:'Only the host can select the next match after a failure.'});return;}
   if(result.mode!==mode){result.mode=mode;r.game.state.players.forEach(p=>p.ready=false);}
   ack({ok:true});broadcast(r);
  }));
  socket.on('start',wrap(async(_data,ack)=>{
   const r=current();if(!r||r.game.state.host!==socket.data.player){ack({ok:false,error:'Only the host can start the campaign.'});return;}
   const {players,phase,result,host}=r.game.state;
   if(r.starting||phase!=='lobby'||players.length<2||players.length>4||!players.every(p=>p.connected&&p.ready)){ack({ok:false,error:'At least two and no more than four connected players must all be ready.'});return;}
   r.starting=true;
   try{
   if(result){
    // Each finished campaign is saved under its original key before a replay is prepared.
    await queueSave(r);
    const roster=r.game.state.players;
    if(current()!==r||r.game.state.host!==host||roster.length<2||roster.length>4||!roster.every(p=>p.connected&&p.ready)){ack({ok:false,error:'The team changed. Everyone must be connected and ready.'});return;}
    const checkpoint=result.mode==='retry'?r.finished:undefined;
    const game=new Game(checkpoint?.seed??randomBytes(4).readUInt32LE(),host,randomBytes(12).toString('hex'),checkpoint);
    for(const player of roster){game.addPlayer(player.id,player.name);const next=game.state.players.at(-1)!;next.ready=true;next.connected=player.connected;}
    r.game=game;r.finished=undefined;
   }
   const ok=r.game.start();ack({ok});
   if(result)io.to(r.code).emit('match',{world:r.game.world,state:r.game.state});
   broadcast(r);
   }finally{r.starting=false;}
  }));
  socket.on('input',(data:Input|Input[])=>{const r=current();if(!r||r.sockets.get(socket.data.player)!==socket.id)return;for(const input of (Array.isArray(data)?data.slice(0,8):[data]))if(input&&typeof input==='object')r.game.setInput(socket.data.player,input);});
  socket.on('chat:send',wrap((data,ack)=>{
   const r=current(),player=r?.game.state.players.find(p=>p.id===socket.data.player&&p.connected);
   if(!r||!player){ack({ok:false,error:'Join a room to chat with your team.'});return;}
   if(typeof data!=='string'||data.length>500){ack({ok:false,error:'Messages must contain 1–500 characters.'});return;}
   const text=data.replace(/[\x00-\x1f\x7f]/g,' ').trim();
   if(!text){ack({ok:false,error:'Enter a message first.'});return;}
   const now=Date.now(),recent=(r.chatRates.get(player.id)??[]).filter(time=>now-time<10000);
   if(recent.length>=5){ack({ok:false,error:'Please wait before sending more messages.'});return;}
   recent.push(now);r.chatRates.set(player.id,recent);
   const message:ChatMessage={id:randomUUID(),playerId:player.id,name:player.name,text,timestamp:now};
   r.chat.push(message);if(r.chat.length>100)r.chat.shift();io.to(r.code).emit('chat:message',message);ack({ok:true});
  }));
  socket.on('action',wrap((data,ack)=>{const r=current();if(!r||!data||typeof data!=='object'||!['interact','hide','use','drop','solve','hint','decision','mission-hint','mission-solve','skip-story'].includes(data.kind)){ack({ok:false,error:'Invalid interaction.'});return;}if(data.answer&&(!Array.isArray(data.answer)||data.answer.length>12||data.answer.some((s:unknown)=>typeof s!=='string'||s.length>120))){ack({ok:false,error:'Invalid answer.'});return;}const result=r.game.action(socket.data.player,data as Action);ack({...result,state:r.game.state});broadcast(r);}));
  const depart=(explicit=false)=>{const r=current();if(!r)return;const id=socket.data.player;if(r.sockets.get(id)!==socket.id)return;r.sockets.delete(id);const p=r.game.state.players.find(p=>p.id===id);if(p){p.connected=false;p.ready=false;r.game.director.disconnect(p,explicit);}r.game.clearInput(id);
   if(explicit){r.departed.add(id);if(r.game.state.phase==='lobby')removeDeparted(r);}
   if(explicit&&r.game.state.host===id){const next=r.game.state.players.find(p=>p.connected);if(next)r.game.state.host=next.id;}r.lastActive=Date.now();broadcast(r);
  };
  socket.on('leave',wrap((_data,ack)=>{depart(true);socket.leave(socket.data.room);socket.data.room=null;socket.data.player=null;ack({ok:true});}));
  socket.on('disconnect',()=>depart());
 });
 function removeDeparted(r:Room){
  r.game.state.players=r.game.state.players.filter(p=>!r.departed.has(p.id));r.game.state.players.forEach((p,i)=>p.slot=i);
  for(const [token,id]of r.tokens)if(r.departed.has(id))r.tokens.delete(token);
  for(const id of r.departed)r.chatRates.delete(id);
  r.departed.clear();
 }
 // Serialize writes, capturing the game and checkpoint now so a later match cannot overwrite them.
 function queueSave(r:Room){
  const game=r.game,code=game.state.checkpointCode,checkpoint=structuredClone(r.finished??game.checkpoint());
  game.dirty=false;
  r.saveQueue=r.saveQueue.catch(()=>{}).then(()=>store.save(code,checkpoint)).catch(err=>{
   if(r.game===game)game.dirty=true;
   console.error('Checkpoint save failed:',err.message);io.to(r.code).emit('notice','Checkpoint storage is unavailable. Keep this room open while the server retries.');
   throw err;
  });
  // Keep rejected background writes handled; close() still observes the failure.
  void r.saveQueue.catch(()=>{});
  return r.saveQueue;
 }
 function finishMatch(r:Room){
  const state=r.game.state;
  if((state.phase==='won'||state.phase==='defeat')&&!state.result){
   r.finished=structuredClone(r.game.checkpoint());
   state.result={outcome:state.phase,returnAt:Date.now()+7000,mode:state.phase==='defeat'?'retry':'restart'};
   state.presentation=null;state.rescue=null;state.waitingForTeam=false;
   for(const p of state.players){p.ready=false;r.game.clearInput(p.id);}
   r.game.dirty=true;broadcast(r);
  }
  if(state.result&&state.phase!=='lobby'&&Date.now()>=state.result.returnAt){
   state.phase='lobby';removeDeparted(r);state.message='Your team is back in the same room. Mark Ready for the next investigation.';broadcast(r);
  }
 }
 let lastTick=performance.now(),accumulator=0;
 const interval=setInterval(()=>{const now=performance.now();accumulator=Math.min(.25,accumulator+(now-lastTick)/1000);lastTick=now;const steps=Math.floor((accumulator+1e-9)/.05);accumulator-=steps*.05;for(const [code,r]of rooms){const active=r.game.state.players.some(p=>p.connected);if(active){r.lastActive=Date.now();for(let step=0;step<steps;step++)r.game.tick(.05);r.syncTick+=steps;if(r.syncTick>=2){r.syncTick%=2;if(r.game.state.phase==='playing')broadcast(r);}}else if(Date.now()-r.lastActive>30*60*1000){rooms.delete(code);continue;}
   finishMatch(r);
   if(r.game.dirty&&!r.saving){r.saving=true;queueSave(r).catch(()=>{}).finally(()=>r.saving=false);}
  }},50);
 async function close(){closing=true;clearInterval(interval);for(const r of rooms.values())await queueSave(r);await new Promise<void>(done=>io.close(()=>done()));await store.close();}
 return {app,http,io,rooms,store,close};
}
function cleanName(name:unknown){return typeof name==='string'&&name.trim().length>0&&name.trim().length<=20?name.trim().replace(/[<>\x00-\x1f]/g,''):null;}
