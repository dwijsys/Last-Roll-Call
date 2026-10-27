import {chromium,type Page} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
const baseline=process.argv.includes('--baseline'),label=baseline?'baseline':'after';
const {createApp}=await import('../dist/server/server/src/app.js');
const {CheckpointStore}=await import('../dist/server/server/src/persistence/store.js');
await mkdir('test-results',{recursive:true});const dir=await mkdtemp('test-results/polish-');
const server=await createApp({store:new CheckpointStore(dir+'/saves.json','')});await new Promise<void>(resolve=>server.http.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${(server.http.address() as {port:number}).port}`;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-dev-shm-usage']});
const pages:Page[]=[],errors:string[]=[],results:Record<string,unknown>={};
try{
 for(let i=0;i<2;i++){
  const context=await browser.newContext({viewport:{width:1280,height:800}});await context.addInitScript({content:`window.__name = (fn) => fn; let phaser; Object.defineProperty(window, 'Phaser', {configurable:true,get:()=>phaser,set:value=>{phaser=value;const Game=value.Game;value.Game=new Proxy(Game,{construct(target,args){const game=Reflect.construct(target,args);window.__game=game;return game;}});}});`});await context.addInitScript(()=>{localStorage.setItem('lrc-onboarding-v2','complete');localStorage.setItem('lrc-narration-muted','true');});
  const page=await context.newPage();pages.push(page);page.on('pageerror',error=>errors.push(error.message));await page.goto(base);await page.click('#room-shortcut');await page.fill('#player-name',`Polish ${i}`);
 }
 await pages[0].click('#create-room');await pages[0].locator('#copy-code').waitFor();const code=(await pages[0].locator('#copy-code').innerText()).split(' ')[0];await pages[1].fill('#room-code',code);await pages[1].click('#join-room');await pages[1].locator('#ready').waitFor();
 results.renderer=await pages[0].evaluate(()=>({phaser:typeof (window as any).Phaser,capturedGame:Boolean((window as any).__game)}));
 let lobbySnapshots=0;
 // Count actual state deliveries from the server socket while the lobby is idle.
 const serverSocket=server.io.sockets.sockets.get(roomSocketId());const observe=(event:string)=>{if(event==='state')lobbySnapshots++;};serverSocket?.onAnyOutgoing(observe);await pages[0].waitForTimeout(1100);serverSocket?.offAnyOutgoing(observe);results.idleLobbySnapshots=lobbySnapshots;
 function roomSocketId(){return server.rooms.get(code)!.sockets.values().next().value!;}
 for(const page of pages)await page.click('#ready');await pages[0].click('#start');for(const page of pages){await page.locator('#story-skip').waitFor();await page.click('#story-skip');}for(const page of pages)await page.locator('#shared-briefing').waitFor({state:'detached'});
 const room=server.rooms.get(code)!,game=room.game;for(const p of game.state.players)p.safeUntil=1e9;
 await pages[0].bringToFront();await pages[0].waitForTimeout(7000);
 results.idle=await pages[0].evaluate(async()=>{
  let mutations=0;const observer=new MutationObserver(entries=>mutations+=entries.length);observer.observe(document.querySelector('.hud')!,{subtree:true,childList:true,characterData:true,attributes:true});
  const frames:number[]=[];let last=performance.now();await new Promise<void>(resolve=>{const frame=(now:number)=>{frames.push(now-last);last=now;if(frames.length<180)requestAnimationFrame(frame);else resolve();};requestAnimationFrame(frame);});observer.disconnect();frames.sort((a,b)=>a-b);return {hudMutations:mutations,frames:frames.length,meanFrameMs:frames.reduce((a,b)=>a+b,0)/frames.length,p95FrameMs:frames[Math.floor(frames.length*.95)]};
 });
 await pages[0].screenshot({path:`test-results/polish-${label}-desktop.png`});
 // Capture real character frames after an interaction while travelling.
 const p=game.state.players[0];p.animation='interact';(game as any).animationUntil.set(p.id,game.time+2);server.io.to(code).emit('state',game.state);
 await pages[0].keyboard.down('d');await pages[0].waitForTimeout(250);await pages[0].screenshot({path:`test-results/polish-${label}-moving-interaction.png`});results.movingInteraction=await pages[0].evaluate(()=>{const scene=(window as any).__game?.scene.getScene('campus');const p=scene?.me(),sprite=scene?.people.get(p.id);return sprite?{texture:sprite.texture.key,frame:sprite.frame.name,x:sprite.x}:null;});await pages[0].keyboard.up('d');
 const visualPosition=()=>pages[0].evaluate(()=>{const scene=(window as any).__game?.scene.getScene('campus');return scene?.people.get(scene.me().id)?.x;});const visualBefore=await visualPosition();
 const before=p.x;await pages[0].context().setOffline(true);await pages[0].keyboard.down('d');await pages[0].waitForTimeout(700);await pages[0].screenshot({path:`test-results/polish-${label}-offline.png`});results.offlineVisualTravel=(await visualPosition())-visualBefore;await pages[0].keyboard.up('d');results.offlineAuthoritativeTravel=p.x-before;await pages[0].context().setOffline(false);await pages[0].waitForTimeout(1800);
 const chat=pages[0];await chat.click('#chat-toggle');await chat.fill('#chat-input','wasd');await chat.keyboard.press('Enter');await chat.waitForTimeout(300);results.chatDraftAfterEnter=await chat.locator('#chat-input').inputValue();await chat.locator('#chat-input').press('Escape');
 if(!baseline){
  assert.equal((results.movingInteraction as any).texture,'gait-0');assert.ok(Math.abs(results.offlineVisualTravel as number)<12);assert.equal(results.idleLobbySnapshots,0);assert.ok((results.idle as any).hudMutations<100);assert.equal(results.chatDraftAfterEnter,'');
  // Observe actual Phaser frames, including the remote student's buffered motion.
  for(const page of pages)await page.evaluate(()=>{const scene=(window as any).__game.scene.getScene('campus');(window as any).__poses=[];scene.events.on('postupdate',()=>{for(const [id,sprite]of scene.people){const list=(window as any).__poses;list.push({id,texture:sprite.texture.key,frame:Number(sprite.frame.name),x:sprite.x,y:sprite.y});if(list.length>500)list.shift();}});});
  const directions=[['s'],['s','a'],['a'],['a','w'],['w'],['w','d'],['d'],['s','d']],cycles=[];
  for(const sprint of [false,true])for(const [direction,keys]of directions.entries()){
   game.clearInput(p.id);p.x=game.world.spawn.x;p.y=game.world.spawn.y;server.io.to(code).emit('state',game.state);await pages[0].waitForTimeout(400);await pages[0].evaluate(()=>(window as any).__poses=[]);
   await pages[0].bringToFront();if(sprint)await pages[0].keyboard.down('Shift');for(const key of keys)await pages[0].keyboard.down(key);await pages[0].waitForTimeout(750);for(const key of keys)await pages[0].keyboard.up(key);if(sprint)await pages[0].keyboard.up('Shift');
   const poses=await pages[0].evaluate(id=>(window as any).__poses.filter((pose:any)=>pose.id===id),p.id),frames=[...new Set<number>(poses.filter((pose:any)=>pose.texture==='gait-0'&&Math.floor(pose.frame/17)===direction).map((pose:any)=>pose.frame%17))];
   assert.ok(frames.filter(frame=>sprint?frame>=9:frame>=1&&frame<=8).length>=5,`direction ${direction}, sprint ${sprint}: ${frames}`);
   const remoteFrames=await pages[1].evaluate(({id,direction})=>Array.from(new Set<number>((window as any).__poses.filter((pose:any)=>pose.id===id&&pose.texture==='gait-0'&&Math.floor(pose.frame/17)===direction).map((pose:any)=>pose.frame%17))),{id:p.id,direction});
   assert.ok(remoteFrames.filter(frame=>sprint?frame>=9:frame>=1&&frame<=8).length>=3,`remote direction ${direction}, sprint ${sprint}: ${remoteFrames}`);cycles.push({direction,sprint,frames,remoteFrames});
   if(direction===6){
    const png=await pages[0].evaluate(({frames,sprint})=>{const scene=(window as any).__game.scene.getScene('campus'),texture=scene.textures.get('gait-0'),canvas=document.createElement('canvas');canvas.width=8*128;canvas.height=216;const ctx=canvas.getContext('2d')!;ctx.fillStyle='#152326';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=false;for(let i=0;i<8;i++){const f=texture.get(6*17+(sprint?9:1)+i);ctx.drawImage(f.source.image,f.cutX,f.cutY,f.cutWidth,f.cutHeight,i*128,0,128,192);ctx.fillStyle='#d8c997';ctx.font='12px monospace';ctx.fillText(`${i+1}${frames.includes((sprint?9:1)+i)?' played':''}`,i*128+10,208);}return canvas.toDataURL('image/png').split(',')[1];},{frames,sprint});await writeFile(`test-results/verified-${sprint?'run':'walk'}-frames.png`,Buffer.from(png,'base64'));
   }
  }
  results.directionalCycles=cycles;
  await pages[0].waitForTimeout(500);const idle=await pages[0].evaluate(()=>{const scene=(window as any).__game.scene.getScene('campus');return Number(scene.people.get(scene.me().id).frame.name)%17;});assert.equal(idle,0);
  await pages[0].click('#journal-button');await pages[0].keyboard.press('Tab');assert.equal(await pages[0].locator('.modal').count(),1,'Tab navigates within the journal without toggling it');assert.ok(await pages[0].evaluate(()=>!!document.activeElement?.closest('.modal')));await pages[0].keyboard.press('Escape');assert.equal(await pages[0].locator('.modal').count(),0,'Escape closes the journal without opening settings');
 }
 await pages[0].click('#pause-button');await pages[0].selectOption('#control-mode','touch');await pages[0].setViewportSize({width:667,height:375});await pages[0].waitForTimeout(300);await pages[0].screenshot({path:`test-results/polish-${label}-mobile.png`});
 results.errors=errors;if(!baseline)assert.deepEqual(errors,[]);console.log(JSON.stringify(results,null,2));
}finally{await writeFile(`test-results/polish-${label}.json`,JSON.stringify({...results,errors},null,2));await browser.close();await server.close();}
