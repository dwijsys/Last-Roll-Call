// Build first. Real client, Phaser rendering and sockets; isolated local save data.
// Direct server setup below accelerates visual states, never shipped to players.
import { chromium, type Page } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { EVIDENCE, PUZZLES } from '../shared/campaign.js';
import { investigationById } from '../shared/investigations.js';
const { createApp } = await import('../dist/server/server/src/app.js');
const { CheckpointStore } = await import('../dist/server/server/src/persistence/store.js');
await mkdir('test-results/ui', { recursive: true });
const dir = await mkdtemp('test-results/ui/store-');
const server = await createApp({ store: new CheckpointStore(dir + '/saves.json', '') });
await new Promise<void>(resolve => server.http.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${(server.http.address() as { port: number }).port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const pages: Page[] = [], errors: string[] = [], screenshots: string[] = [];
async function shot(page: Page, name: string) {
  await page.waitForTimeout(220);
  await page.screenshot({ path: `test-results/ui/${name}.png` });
  screenshots.push(name);
}
async function inside(page: Page, selectors: string[]) {
  for (const selector of selectors) {
    const box = await page.locator(selector).boundingBox();
    const viewport = page.viewportSize()!;
    assert.ok(box && box.x >= -1 && box.y >= -1 && box.x + box.width <= viewport.width + 1 && box.y + box.height <= viewport.height + 1, `${selector} fits ${viewport.width}×${viewport.height}: ${JSON.stringify(box)}`);
  }
}
async function separate(page: Page, selectors: string[]) {
  const boxes = await Promise.all(selectors.map(s => page.locator(s).boundingBox()));
  for (let i=0;i<boxes.length;i++) for(let j=i+1;j<boxes.length;j++) {
    const a=boxes[i],b=boxes[j];
    if(a&&b)assert.ok(a.x+a.width<=b.x+1||b.x+b.width<=a.x+1||a.y+a.height<=b.y+1||b.y+b.height<=a.y+1,`${selectors[i]} overlaps ${selectors[j]}`);
  }
}
try {
  const touchContext=await browser.newContext({viewport:{width:844,height:390},isMobile:true,hasTouch:true});
  const touchTitle=await touchContext.newPage();touchTitle.on('pageerror',e=>errors.push(e.message));await touchTitle.goto(base);await touchTitle.locator('#room-shortcut').waitFor();await shot(touchTitle,'mobile-landing');await inside(touchTitle,['#room-shortcut','#title-controls','#title-settings']);
  await touchTitle.click('#room-shortcut');await shot(touchTitle,'mobile-first-controls');assert.equal(await touchTitle.locator('#onboarding kbd').count(),0);await touchContext.close();
  for(let i=0;i<4;i++) {
    const context=await browser.newContext({viewport:{width:1440,height:900}});
    await context.addInitScript(()=>localStorage.setItem('lrc-narration-muted','true'));
    const page=await context.newPage();pages.push(page);
    page.on('pageerror',e=>errors.push(e.message));
    page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
    await page.goto(base);await page.locator('#room-shortcut').waitFor();
    assert.equal(await page.locator('#onboarding').count(),0);
    if(i===0){await shot(page,'01-landing');await page.click('#title-settings');await shot(page,'settings');await page.click('#close-modal');}
    await page.click('#room-shortcut');await page.locator('#onboarding').waitFor();
    if(i===0){await shot(page,'02-controls');await page.click('#onboarding-next');await page.click('#onboarding-prev');assert.match(await page.locator('#onboarding').innerText(),/Move and turn/);}
    await page.click('#onboarding-skip');await page.locator('#player-name').waitFor();
    if(i===0)await shot(page,'room-menu');
    await page.fill('#player-name',['Arjun','Meera','Alexandria Nightshade','Diya'][i]);
  }
  const host=pages[0];await host.click('#create-room');await host.locator('#copy-code').waitFor();
  const code=(await host.locator('#copy-code').innerText()).split(' ')[0];
  for(let i=1;i<4;i++){
    await pages[i].fill('#room-code',code);await pages[i].click('#join-room');await pages[i].locator('#ready').waitFor();
    await host.waitForFunction(count=>document.querySelectorAll('.player-card.occupied').length===count,i+1);
    await shot(host,`03-lobby-${i+1}`);
    await inside(host,['#player-slots','#start','.lobby-foot']);
  }
  await pages[1].click('#chat-toggle');await pages[1].fill('#chat-input','I found a record near reception. Let’s compare our clues.');await pages[1].keyboard.press('Enter');await pages[1].keyboard.press('Escape');
  await host.locator('#chat-unread').waitFor({state:'visible'});await host.click('#chat-toggle');await shot(host,'10-chat-lobby');await host.keyboard.press('Escape');
  for(const page of pages)await page.click('#ready');await shot(host,'03-lobby-ready');await host.click('#start');
  await host.locator('#shared-briefing').waitFor();await shot(host,'story');
  const room=server.rooms.get(code)!,game=room.game;
  game.state.presentation!.index=3;game.state.presentation!.startedAt=game.time;game.state.presentation!.endsAt=game.time+30;
  server.io.to(code).emit('state',game.state);await host.waitForFunction(()=>document.querySelector('#shared-briefing')?.textContent?.includes('Records and identities'));await shot(host,'object-briefing');
  for(const page of pages)await page.click('#story-skip');await host.locator('#shared-briefing').waitFor({state:'detached'});
  for(const player of game.state.players)player.safeUntil=1e9;
  const student=game.state.players[0],start={x:student.x,y:student.y},task=game.state.investigation!.tasks.find(t=>t.ownerSlot===student.slot)!,clue=investigationById(task.id)!;
  const anchor=game.world.objects.find(o=>o.id===clue.anchor)!;student.x=anchor.x;student.y=anchor.y;server.io.to(code).emit('state',game.state);await host.bringToFront();await host.waitForTimeout(500);await host.keyboard.press('e');await host.locator('[data-investigation-answer]').first().waitFor();await shot(host,'07-clue-inspection');await host.click('#close-modal');student.x=start.x;student.y=start.y;server.io.to(code).emit('state',game.state);
  await host.waitForTimeout(7000); // Let the existing notification expire.
  for(const mode of ['full','translucent','minimal']){
    if(mode!=='full')await host.click('#hud-visibility');
    assert.equal(await host.locator('body').getAttribute('data-hud'),mode);
    await shot(host,`hud-${mode}`);
    await separate(host,[mode==='minimal'?'.minimal-info':'.mission','.teammates','.vitals','#chat-toggle','#hud-visibility']);
  }
  await host.click('#minimal-leads');await shot(host,'08-objectives');await host.click('#close-modal');
  game.state.evidence=[EVIDENCE[0].id,EVIDENCE[1].id];server.io.to(code).emit('state',game.state);
  await host.click('#journal-button');await host.locator('[data-evidence]').first().waitFor();await shot(host,'07-evidence');await host.locator('[data-evidence]').first().click();assert.equal(await host.locator('[data-evidence].selected').count(),1);await host.click('#close-modal');
  await host.click('#map-button');await shot(host,'map');await host.click('#close-modal');
  game.capture(game.state.players[1]);server.io.to(code).emit('state',game.state);await host.waitForFunction(()=>document.querySelector('#event-banner')?.textContent?.includes('CAPTURED'));await shot(host,'09-rescue-alert');
  game.state.players[1].status='active';server.io.to(code).emit('state',game.state);
  await host.click('#chat-toggle');await host.fill('#chat-input','Meet at the assembly point after your investigation.');await host.keyboard.press('Enter');await host.waitForFunction(()=>!(document.querySelector('#chat-input') as HTMLInputElement).value);await shot(host,'10-chat-game');await host.keyboard.press('Escape');
  server.io.to(code).emit('notice','Evidence recovered. Your team’s journal is updated.');await shot(host,'09-notification');
  const mobile=pages[3];await mobile.setViewportSize({width:844,height:390});
  await mobile.click('#pause-button');await mobile.selectOption('#control-mode','touch');await mobile.locator('.touch-actions').waitFor();
  const touchControls=['#move-pad','#aim-pad','#touch-interact','#touch-sprint','#touch-hide','#touch-item','#chat-toggle','#hud-visibility'];
  for(const width of [844,667]){
    await mobile.setViewportSize({width,height:width===844?390:375});
    for(const mode of ['full','translucent','minimal']){
      if(mode!=='full')await mobile.click('#hud-visibility');
      await inside(mobile,touchControls);await separate(mobile,[...touchControls,mode==='minimal'?'.minimal-info':'.mission']);
      await shot(mobile,`mobile-${width}-${mode}`);
    }
    await mobile.click('#chat-toggle');await inside(mobile,['#team-chat','#chat-input','#chat-send']);await shot(mobile,`mobile-${width}-chat`);await mobile.keyboard.press('Escape');
    await mobile.click('#hud-visibility');
  }
  await mobile.click('#pause-button');await mobile.click('#controls-replay');assert.equal(await mobile.locator('.modal').count(),0);assert.equal(await mobile.locator('#onboarding kbd').count(),0);await shot(mobile,'mobile-controls');await mobile.click('#onboarding-skip');await mobile.click('#close-modal');
  await mobile.click('#journal-button');await shot(mobile,'mobile-journal');assert.equal(await mobile.locator('#hud-visibility').isVisible(),false);await mobile.click('#close-modal');
  await mobile.click('#chat-toggle');await mobile.setViewportSize({width:667,height:240});await inside(mobile,['#team-chat','#chat-input','#chat-send']);await shot(mobile,'mobile-chat-reduced-height');await mobile.keyboard.press('Escape');await mobile.setViewportSize({width:667,height:375});
  game.state.presentation={id:'visual-chapter',clips:['chapter-1'],index:0,startedAt:game.time,endsAt:game.time+60,votes:[]} as typeof game.state.presentation;
  server.io.to(code).emit('state',game.state);await host.locator('#shared-briefing').waitFor();await shot(host,'11-chapter');await shot(mobile,'mobile-chapter');
  game.state.presentation=null;for(const player of game.state.players)game.capture(player);await host.locator('.ending').waitFor();await shot(host,'12-failure');await shot(mobile,'mobile-failure');
  await host.locator('#ready').waitFor({timeout:12000});
  assert.ok((await host.locator('#copy-code').innerText()).includes(code));await shot(mobile,'mobile-lobby');
  // Results use existing server lifecycle; launch a checkpoint retry for victory composition.
  for(const page of pages)await page.click('#ready');await host.click('#start');for(const page of pages){await page.locator('#story-skip').waitFor();await page.click('#story-skip');}await host.locator('#shared-briefing').waitFor({state:'detached'});
  room.game.state.solved=PUZZLES.map(p=>p.id);room.game.state.phase='won';room.game.state.message=room.game.ending();server.io.to(code).emit('state',room.game.state);await host.locator('.ending').waitFor();await shot(host,'13-victory');await shot(mobile,'mobile-victory');
  assert.deepEqual(errors,[]);console.log(JSON.stringify({result:'PASS',screenshots:screenshots.length,errors},null,2));
} finally {
  await writeFile('test-results/ui/results.json',JSON.stringify({screenshots,errors},null,2));await browser.close();await server.close();
}
