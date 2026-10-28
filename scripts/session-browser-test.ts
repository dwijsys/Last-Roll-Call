import {chromium,type Page} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import {PUZZLES} from '../shared/campaign.js';
// Production assets and real sockets; server positioning/results shorten travel and campaign duration.
const {createApp}=await import('../dist/server/server/src/app.js');
const {CheckpointStore}=await import('../dist/server/server/src/persistence/store.js');
await mkdir('test-results',{recursive:true});const dir=await mkdtemp('test-results/session-');
const server=await createApp({store:new CheckpointStore(dir+'/checkpoints.json','')});
await new Promise<void>(resolve=>server.http.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${(server.http.address() as {port:number}).port}`;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--disable-dev-shm-usage']});
const pages:Page[]=[],errors:string[]=[],results:Record<string,unknown>={};
async function until(predicate:()=>boolean,label:string){const deadline=Date.now()+10000;while(!predicate()){assert.ok(Date.now()<deadline,label);await new Promise(resolve=>setTimeout(resolve,50));}}
async function chat(page:Page,text:string){if(!await page.locator('#team-chat').isVisible())await page.click('#chat-toggle');await page.fill('#chat-input',text);await page.keyboard.press('Enter');await page.waitForFunction(()=>!(document.querySelector('#chat-input') as HTMLInputElement)?.value);}
async function closeChat(page:Page){if(await page.locator('#team-chat').isVisible())await page.locator('#chat-input').press('Escape');}
async function skip(){for(const page of pages){await page.locator('#story-skip').waitFor();await page.click('#story-skip');}for(const page of pages)await page.locator('#shared-briefing').waitFor({state:'detached'});}
try{
 for(let i=0;i<4;i++){
  const context=await browser.newContext({viewport:i===3?{width:844,height:390}:{width:1280,height:800},isMobile:i===3,hasTouch:i===3});
  await context.addInitScript(()=>{localStorage.setItem('lrc-onboarding-v2','complete');localStorage.setItem('lrc-narration-muted','true');(window as any).__mediaRequests=0;navigator.mediaDevices.getUserMedia=async()=>{(window as any).__mediaRequests++;throw new Error('Microphone must not be requested');};});
  const page=await context.newPage();pages.push(page);page.on('pageerror',error=>errors.push(error.message));await page.goto(base);await page.click('#room-shortcut');await page.fill('#player-name',`Student ${i+1}`);
 }
 await pages[0].click('#create-room');await pages[0].locator('#copy-code').waitFor();const code=(await pages[0].locator('#copy-code').innerText()).split(' ')[0];
 for(const page of pages.slice(1)){await page.fill('#room-code',code);await page.click('#join-room');await page.locator('#ready').waitFor();}
 const room=server.rooms.get(code)!,identities=room.game.state.players.map(p=>p.id),sessions=await Promise.all(pages.map(p=>p.evaluate(()=>localStorage.getItem('lrc-session'))));
 await chat(pages[0],'<img src=x onerror=alert(1)> WASD E F Q');
 await pages[1].locator('#chat-unread').waitFor({state:'visible'});await pages[1].click('#chat-toggle');assert.equal(await pages[1].locator('#chat-messages img').count(),0);assert.match(await pages[1].locator('#chat-messages').innerText(),/<img src=x onerror=alert\(1\)>/);assert.equal(await pages[1].locator('#chat-unread').isVisible(),false);
 for(const page of pages)await closeChat(page);
 await pages[0].screenshot({path:'test-results/session-lobby.png'});
 for(const page of pages)await page.click('#ready');await pages[0].click('#start');await pages[0].locator('#shared-briefing').waitFor();
 await chat(pages[0],'Chat through the shared story');await pages[1].click('#chat-toggle');assert.match(await pages[1].locator('#chat-messages').innerText(),/shared story/);for(const page of pages)await closeChat(page);await skip();
 let game=room.game;for(const player of game.state.players)player.safeUntil=1e9;
 // H owns keyboard hiding; E remains for other interactions and Space is unbound.
 const hidingPlayer=game.state.players[0],cabinet=game.world.objects.find(o=>o.kind==='hide')!;
 hidingPlayer.x=cabinet.x;hidingPlayer.y=cabinet.y;server.io.to(code).emit('state',game.state);await pages[0].bringToFront();await pages[0].waitForTimeout(350);
 await pages[0].keyboard.press('e');await pages[0].keyboard.press('Space');await pages[0].waitForTimeout(300);assert.equal(hidingPlayer.status,'active');
 await pages[0].keyboard.press('h');await until(()=>hidingPlayer.status==='hidden','H hides at a cabinet');await pages[0].waitForFunction(()=>document.querySelector('#interaction')?.textContent==='Press H to leave the cabinet');
 await pages[0].keyboard.press('e');await pages[0].waitForTimeout(300);assert.equal(hidingPlayer.status,'hidden');
 await pages[0].keyboard.press('h');await until(()=>hidingPlayer.status==='active','H leaves hiding');results.hideKey='H hides/leaves; E and Space do not toggle hiding';
 async function reset(index:number){const p=game.state.players[index];game.clearInput(p.id);p.x=game.world.spawn.x;p.y=game.world.spawn.y;p.vx=0;p.vy=0;server.io.to(code).emit('state',game.state);await pages[index].bringToFront();await pages[index].waitForTimeout(350);return p;}
 async function move(index:number,keys:string[]){const p=await reset(index),before={x:p.x,y:p.y};for(const key of keys)await pages[index].keyboard.down(key);await pages[index].waitForTimeout(450);for(const key of keys)await pages[index].keyboard.up(key);await pages[index].waitForTimeout(350);return{x:p.x-before.x,y:p.y-before.y};}
 const wasd=await move(0,['d']),arrows=await move(0,['ArrowRight']),diagonal=await move(0,['w','ArrowRight']);assert.ok(wasd.x>30&&arrows.x>30);assert.ok(diagonal.x>15&&diagonal.y< -15);assert.ok(Math.hypot(diagonal.x,diagonal.y)<Math.max(wasd.x,arrows.x)*1.35,'diagonal speed stays normalized');
 assert.ok(Math.abs(arrows.x-wasd.x)<25,'both keyboard layouts use the same physics');
 const player=await reset(0);await pages[0].click('#chat-toggle');await pages[0].waitForTimeout(300);const stopped={x:player.x,y:player.y},light=player.light;
 await pages[0].keyboard.type('wasd eqfm');await pages[0].keyboard.down('ArrowRight');await pages[0].waitForTimeout(400);await pages[0].keyboard.up('ArrowRight');await pages[0].keyboard.press('Space');await pages[0].keyboard.press('Shift');assert.ok(Math.hypot(player.x-stopped.x,player.y-stopped.y)<1);assert.equal(player.light,light);assert.equal(await pages[0].locator('.modal').count(),0);
 await pages[0].keyboard.press('Escape');assert.equal(await pages[0].locator('#team-chat').isVisible(),false);assert.equal(await pages[0].locator('.modal').count(),0);
 // Arrow defaults are canceled in gameplay, while editable fields receive their normal keys.
 const prevented=await pages[0].evaluate(()=>{const event=new KeyboardEvent('keydown',{key:'ArrowDown',code:'ArrowDown',keyCode:40,bubbles:true,cancelable:true});window.dispatchEvent(event);window.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowDown',code:'ArrowDown',keyCode:40,bubbles:true}));return event.defaultPrevented;});assert.equal(prevented,true);
 for(const mode of ['full','translucent','minimal']){
  if(mode!=='full')await pages[0].click('#hud-visibility');assert.equal(await pages[0].locator('body').getAttribute('data-hud'),mode);assert.ok(await pages[0].locator('#chat-toggle').isVisible());await pages[0].screenshot({path:`test-results/hud-${mode}.png`});
 }
 assert.equal(await pages[0].locator('.mission').isVisible(),false);assert.equal(await pages[0].locator('.teammates').isVisible(),false);assert.equal(await pages[0].locator('.vitals').isVisible(),false);assert.ok(await pages[0].locator('#minimal-location').isVisible());assert.ok(await pages[0].locator('#minimal-objective').isVisible());assert.ok(await pages[0].locator('#minimal-leads').isVisible());
 await pages[0].click('#minimal-leads');assert.ok(await pages[0].locator('.mission-detail').first().isVisible());await pages[0].click('#close-modal');
 const target=game.state.players[1];target.x=player.x+35;target.y=player.y;game.capture(target);server.io.to(code).emit('state',game.state);await pages[0].waitForFunction(()=>document.querySelector('#event-banner')?.textContent?.includes('CAPTURED'));assert.ok(await pages[0].locator('#event-banner').isVisible());await pages[0].waitForFunction(()=>document.querySelector('#interaction')?.textContent?.includes('REVIVE'));assert.ok(await pages[0].locator('#interaction').isVisible());await pages[0].screenshot({path:'test-results/hud-minimal-rescue.png'});target.status='active';target.safeUntil=1e9;
 await pages[0].reload();await pages[0].locator('#minimal-objective').waitFor();assert.equal(await pages[0].locator('body').getAttribute('data-hud'),'minimal');assert.deepEqual(game.state.players.map(p=>p.id),identities);
 const mobile=pages[3];await mobile.click('#hud-visibility');await mobile.click('#hud-visibility');assert.equal(await mobile.locator('body').getAttribute('data-hud'),'minimal');assert.equal(await mobile.locator('kbd:visible').count(),0);
 for(const selector of ['#move-pad','#aim-pad','#touch-interact','#touch-sprint','#touch-hide','#touch-item','#light-button','#chat-toggle','#hud-visibility'])assert.ok(await mobile.locator(selector).isVisible(),selector);
 const external=await move(3,['ArrowRight']);assert.ok(external.x>30,'touch mode accepts external keyboards');
 const mobilePlayer=await reset(3),start=mobilePlayer.x,box=await mobile.locator('#move-pad').boundingBox();assert.ok(box);await mobile.mouse.move(box.x+box.width*.8,box.y+box.height*.5);await mobile.mouse.down();await mobile.waitForTimeout(450);await mobile.mouse.up();await mobile.waitForTimeout(300);assert.ok(mobilePlayer.x>start+20);
 await mobile.screenshot({path:'test-results/hud-mobile-minimal.png'});await chat(mobile,'Mobile team message');await mobile.screenshot({path:'test-results/chat-mobile.png'});await closeChat(mobile);
 results.movement={wasd,arrows,diagonal,externalKeyboard:external,typing:'stationary; actions suppressed',touch:'passed'};
 // Server clock is left real: the result automatically returns every browser after seven seconds.
 game.state.phase='defeat';server.io.to(code).emit('state',game.state);for(const page of pages)await page.locator('.ending').waitFor();await chat(pages[0],'We can retry together');await closeChat(pages[0]);
 for(const page of pages){await page.locator('#ready').waitFor({timeout:12000});assert.match(await page.locator('#copy-code').innerText(),new RegExp(code));}
 assert.equal(await pages[0].locator('#replay-mode').inputValue(),'retry');assert.equal(await pages[1].locator('#replay-mode').isDisabled(),true);assert.ok(room.game.state.players.every(p=>!p.ready));
 await pages[0].selectOption('#replay-mode','restart');await pages[1].waitForFunction(()=>document.querySelector<HTMLSelectElement>('#replay-mode')?.value==='restart');await pages[0].selectOption('#replay-mode','retry');
 const oldSeed=game.world.seed;for(const page of pages)await page.click('#ready');await pages[0].click('#start');await skip();game=room.game;assert.equal(game.world.seed,oldSeed);assert.deepEqual(game.state.players.map(p=>p.id),identities);
 game.state.solved=PUZZLES.map(p=>p.id);game.state.phase='won';server.io.to(code).emit('state',game.state);for(const page of pages)await page.locator('.ending').waitFor();for(const page of pages)await page.locator('#ready').waitFor({timeout:12000});
 for(const page of pages)await page.click('#ready');await pages[0].click('#start');await skip();assert.equal(room.game.state.chapter,0);assert.deepEqual(room.game.state.solved,[]);assert.deepEqual(room.game.state.players.map(p=>p.id),identities);
 assert.deepEqual(await Promise.all(pages.map(p=>p.evaluate(()=>localStorage.getItem('lrc-session')))),sessions);assert.equal(room.game.state.host,identities[0]);assert.ok(room.chat.some(message=>message.text==='We can retry together'));
 for(const page of pages){assert.equal(await page.evaluate(()=>(window as any).__mediaRequests),0);assert.equal(await page.locator('[id*="voice"],[class*="voice"]').count(),0);}
 results.sessions='Same room code, identities, ownership, chat, and session tokens through failure → checkpoint retry → victory → new campaign';results.hud='Full/translucent/minimal; persistence, rescue, interaction, mobile controls';assert.deepEqual(errors,[]);results.result='PASS';console.log(JSON.stringify(results,null,2));
}finally{await writeFile('test-results/session-browser-results.json',JSON.stringify({...results,errors},null,2));await browser.close();await server.close();}
