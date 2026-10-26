// Production build, isolated saves, actual WebRTC and rendered canvas captures.
import { chromium, type Page } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import ts from 'typescript';
const {createApp}=await import('../dist/server/server/src/app.js');
const {CheckpointStore}=await import('../dist/server/server/src/persistence/store.js');
await mkdir('test-results',{recursive:true});const directory=await mkdtemp('test-results/radio-');
const server=await createApp({store:new CheckpointStore(directory+'/saves.json','')});await new Promise<void>(r=>server.http.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${(server.http.address() as {port:number}).port}`;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH??'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',`--use-file-for-fake-audio-capture=${resolve('client/public/assets/narration/intro-0.wav')}`]});
const errors:string[]=[],results:Record<string,unknown>={};
async function waitFor(check:()=>boolean){const deadline=Date.now()+8000;while(!check()){if(Date.now()>deadline)throw new Error('Condition timed out');await new Promise(r=>setTimeout(r,50));}}
try{
 const pages:Page[]=[];
 for(let i=0;i<4;i++){
  const context=await browser.newContext({viewport:{width:1280,height:800},isMobile:i===3,hasTouch:i===3,recordVideo:i===0?{dir:directory,size:{width:1280,height:800}}:undefined});await context.grantPermissions(['microphone'],{origin:base});
  await context.addInitScript(()=>{
   const state=(window as any).__radioTest={audio:[],contexts:[],mics:[],sources:[],peers:[],filters:0,noise:0};
   const OriginalPeer=window.RTCPeerConnection;window.RTCPeerConnection=class extends OriginalPeer{constructor(options?:RTCConfiguration){super(options);state.peers.push(this);}};
   const OriginalAudio=window.Audio;window.Audio=class extends OriginalAudio{constructor(src?:string){super(src);state.audio.push(this);}};
   const OriginalContext=window.AudioContext;window.AudioContext=class extends OriginalContext{
    constructor(options?:AudioContextOptions){super(options);state.contexts.push(this);}
    createBiquadFilter(){state.filters++;return super.createBiquadFilter();}
    createBufferSource(){state.noise++;return super.createBufferSource();}
    createMediaStreamSource(stream:MediaStream){const source=super.createMediaStreamSource(stream);state.sources.push(source);return source;}
   };
   const capture=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async constraints=>{const stream=await capture(constraints);state.mics.push(stream);return stream;};
  });
  const page=await context.newPage();pages.push(page);page.on('pageerror',e=>errors.push(e.message));await page.goto(base);await page.click('#onboarding-skip');await page.click('#room-shortcut');await page.fill('#player-name','Radio '+(i+1));
 }
 await pages[0].click('#create-room');await pages[0].locator('#copy-code').waitFor();const code=(await pages[0].locator('#copy-code').innerText()).split(' ')[0];
 for(const page of pages.slice(1)){await page.fill('#room-code',code);await page.click('#join-room');await page.locator('#ready').waitFor();}
 for(const page of pages)await page.click('#join-voice');for(const page of pages)await page.waitForFunction(()=>document.querySelector('#voice-status')?.textContent?.includes('3 LINKED'));
 const graph=await pages[0].evaluate(()=>{const t=(window as any).__radioTest;return {filters:t.filters,outputs:t.audio.filter((a:HTMLAudioElement)=>a.srcObject&&a.dataset.radioBridge!=='true').length,micEnabled:t.mics[0].getAudioTracks()[0].enabled};});assert.equal(graph.filters,9);assert.equal(graph.outputs,3);assert.equal(graph.micEnabled,true);
 results.initialGraph=graph;
 results.audioProbe=await pages[0].evaluate(async()=>{const t=(window as any).__radioTest,c=t.contexts.find((c:AudioContext)=>c.state==='running'),streams=[t.mics[0],...t.audio.filter((a:HTMLAudioElement)=>a.srcObject&&a.dataset.radioBridge!=='true').map((a:HTMLAudioElement)=>a.srcObject)],nodes=streams.map((s:MediaStream)=>{const source=c.createMediaStreamSource(s),analyser=c.createAnalyser();source.connect(analyser);return {source,analyser};});const peaks=nodes.map(()=>0);for(let frame=0;frame<100;frame++){await new Promise(r=>setTimeout(r,20));nodes.forEach(({analyser}:any,i:number)=>{const data=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(data);peaks[i]=Math.max(peaks[i],Math.sqrt(data.reduce((n,x)=>n+x*x,0)/data.length));});}nodes.forEach(({source,analyser}:any)=>{source.disconnect();analyser.disconnect();});return {peaks,states:t.contexts.map((c:AudioContext)=>c.state),audio:t.audio.map((a:HTMLAudioElement)=>({paused:a.paused,muted:a.muted}))};});
 results.peerProbe=await Promise.all(pages.map(page=>page.evaluate(async()=>{const t=(window as any).__radioTest,stats=[];for(const p of t.peers){const s=await p.getStats();stats.push([...s.values()].filter((v:any)=>['inbound-rtp','outbound-rtp','media-source'].includes(v.type)).map((v:any)=>({type:v.type,kind:v.kind,energy:v.totalAudioEnergy,bytes:v.bytesReceived??v.bytesSent,packets:v.packetsReceived??v.packetsSent})));}return {stats,speaking:document.querySelectorAll('.voice-speaking.is-speaking').length,tracks:t.sources.map((s:MediaStreamAudioSourceNode)=>s.mediaStream.getTracks().map(t=>({enabled:t.enabled,muted:t.muted,state:t.readyState})))}})));
 assert.ok((results.audioProbe as {peaks:number[]}).peaks.slice(1).every(value=>value>.01),'each receiver contains actual processed speech');
 await pages[0].waitForFunction(()=>document.querySelectorAll('.voice-speaking.is-speaking').length>=2);
 const recording=await pages[0].evaluate(async()=>{const t=(window as any).__radioTest,output=t.audio.find((a:HTMLAudioElement)=>a.srcObject&&a.dataset.radioBridge!=='true'),recorder=new MediaRecorder(output.srcObject),chunks:Blob[]=[];recorder.ondataavailable=e=>chunks.push(e.data);const finished=new Promise<string>(resolve=>{recorder.onstop=async()=>{const bytes=new Uint8Array(await new Blob(chunks).arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));resolve(btoa(binary));};});recorder.start();setTimeout(()=>recorder.stop(),3000);return finished;});await writeFile('test-results/radio-received.webm',Buffer.from(recording,'base64'));
 await pages[0].click('#voice-mode');assert.equal(await pages[0].evaluate(()=>(window as any).__radioTest.mics[0].getAudioTracks()[0].enabled),false);
 await pages[0].keyboard.down('v');assert.equal(await pages[0].evaluate(()=>(window as any).__radioTest.mics[0].getAudioTracks()[0].enabled),true);
 await pages[0].keyboard.up('v');assert.equal(await pages[0].evaluate(()=>(window as any).__radioTest.mics[0].getAudioTracks()[0].enabled),false);
 await pages[0].keyboard.down('v');await pages[0].evaluate(()=>window.dispatchEvent(new Event('blur')));assert.equal(await pages[0].evaluate(()=>(window as any).__radioTest.mics[0].getAudioTracks()[0].enabled),false);await pages[0].keyboard.up('v');
 await pages[0].click('#mute-voice');await pages[0].keyboard.down('v');assert.equal(await pages[0].evaluate(()=>(window as any).__radioTest.mics[0].getAudioTracks()[0].enabled),false);await pages[0].keyboard.up('v');await pages[0].click('#mute-voice');
 await pages[3].click('#voice-mode');const talk=pages[3].locator('#radio-talk');
 // Real pointer capture requires an active pointer; use browser mouse/touch emulation.
 const box=await talk.boundingBox();assert.ok(box);await pages[3].mouse.move(box.x+box.width/2,box.y+box.height/2);await pages[3].mouse.down();assert.equal(await pages[3].evaluate(()=>(window as any).__radioTest.mics[0].getAudioTracks()[0].enabled),true);await talk.dispatchEvent('pointercancel');await pages[3].mouse.up();assert.equal(await pages[3].evaluate(()=>(window as any).__radioTest.mics[0].getAudioTracks()[0].enabled),false);
 await pages[0].click('#deafen-voice');assert.equal(await pages[0].evaluate(()=>(window as any).__radioTest.audio.filter((a:HTMLAudioElement)=>a.srcObject&&a.dataset.radioBridge!=='true').every((a:HTMLAudioElement)=>a.muted)),true);await pages[0].click('#deafen-voice');await pages[0].click('#voice-mode');
 const stableFilters=await pages[0].evaluate(()=>(window as any).__radioTest.filters);await pages[0].waitForTimeout(1000);assert.equal(await pages[0].evaluate(()=>(window as any).__radioTest.filters),stableFilters);
 results.voice={...graph,pushToTalk:'keyboard, blur, mute override, mobile pointer cancellation',simultaneousTalkers:true,reusedNodes:true};
 // Render deterministic speech through the SAME production DSP and export a
 // listening sample. This measures signal quality, not subjective listening.
 const dsp=ts.transpileModule(await readFile('client/src/radio.ts','utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}}).outputText;
 await pages[0].addScriptTag({type:'module',content:dsp+'\nwindow.__radioFilters=radioFilters;'});
 await pages[0].waitForFunction(()=>Boolean((window as any).__radioFilters));
 const sample=await pages[0].evaluate(async()=>{
  const bytes=await(await fetch('/assets/narration/intro-0.wav')).arrayBuffer(),decoder=new AudioContext(),decoded=await decoder.decodeAudioData(bytes);await decoder.close();
  const context=new OfflineAudioContext(1,decoded.length,decoded.sampleRate),source=context.createBufferSource();source.buffer=decoded;const filters=(window as any).__radioFilters(context);source.connect(filters.input);filters.output.connect(context.destination);source.start();const output=await context.startRendering(),samples=output.getChannelData(0);
  let energy=0,peak=0;for(const value of samples){energy+=value*value;peak=Math.max(peak,Math.abs(value));}
  const frequencies=new Float32Array([80,1000,8000]),magnitudes=new Float32Array(3),phase=new Float32Array(3);filters.nodes[0].getFrequencyResponse(frequencies,magnitudes,phase);const high=[...magnitudes];filters.nodes[1].getFrequencyResponse(frequencies,magnitudes,phase);
  const pcm=new Int16Array(samples.length);for(let i=0;i<samples.length;i++)pcm[i]=Math.round(Math.max(-1,Math.min(1,samples[i]))*32767);
  let binary='';const data=new Uint8Array(pcm.buffer);for(let i=0;i<data.length;i+=8192)binary+=String.fromCharCode(...data.subarray(i,i+8192));
  return {pcm:btoa(binary),rate:output.sampleRate,rms:Math.sqrt(energy/samples.length),peak,response:high.map((v,i)=>20*Math.log10(v*magnitudes[i]))};
 });
 const pcm=Buffer.from(sample.pcm,'base64'),header=Buffer.alloc(44);header.write('RIFF');header.writeUInt32LE(36+pcm.length,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(sample.rate,24);header.writeUInt32LE(sample.rate*2,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(pcm.length,40);await writeFile('test-results/radio-speech.wav',Buffer.concat([header,pcm]));
 assert.ok(sample.rms>.005&&sample.peak<.95);assert.ok(sample.response[0]<-20&&sample.response[1]>-2&&sample.response[2]<-12);results.signal={rms:sample.rms,peak:sample.peak,responseDb:sample.response};
 for(const page of pages)await page.click('#ready');await pages[0].click('#start');for(const page of pages){await page.locator('#story-skip').waitFor();await page.click('#story-skip');}for(const page of pages)await page.locator('#shared-briefing').waitFor({state:'detached'});
 const room=server.rooms.get(code)!,g=room.game;for(const player of g.state.players)player.safeUntil=1e9;
 // Keep the camera's own scene running while observing another player's moves.
 await pages[0].bringToFront();await pages[0].waitForTimeout(400);
 const positions=[];
 for(const [name,keys]of [['east',['d']],['southeast',['s','d']],['south',['s']],['southwest',['s','a']],['west',['a']],['northwest',['w','a']],['north',['w']],['northeast',['w','d']]] as [string,string[]][]){
  for(const key of keys)await pages[0].keyboard.down(key);const before={x:g.state.players[0].x,y:g.state.players[0].y};await pages[0].waitForTimeout(500);await pages[0].screenshot({path:`test-results/walk-${name}.png`});for(const key of keys)await pages[0].keyboard.up(key);await pages[0].waitForTimeout(180);const p=g.state.players[0];assert.ok(Math.hypot(p.x-before.x,p.y-before.y)>10,name+' moves');positions.push({name,x:p.x,y:p.y});
 }
 await pages[0].keyboard.down('Shift');await pages[0].keyboard.down('d');await pages[0].waitForTimeout(300);await pages[1].screenshot({path:'test-results/remote-running.png'});
 for(let i=0;i<8;i++){await pages[0].screenshot({path:`test-results/run-frame-${i}.png`,clip:{x:530,y:290,width:220,height:220}});await pages[0].waitForTimeout(45);}
 await pages[0].keyboard.up('d');await pages[0].keyboard.up('Shift');await pages[0].waitForTimeout(250);const stop={x:g.state.players[0].x,y:g.state.players[0].y};await pages[0].waitForTimeout(250);assert.ok(Math.hypot(g.state.players[0].x-stop.x,g.state.players[0].y-stop.y)<.1);await pages[0].screenshot({path:'test-results/movement-idle.png'});
 results.movement={directions:positions,stopped:true,video:directory};
 await pages[3].context().close();await pages[0].waitForFunction(()=>document.querySelector('#voice-status')?.textContent?.includes('2 LINKED'));assert.equal(await pages[0].evaluate(()=>(window as any).__radioTest.audio.filter((a:HTMLAudioElement)=>a.srcObject&&a.dataset.radioBridge!=='true').length),2);
 for(const page of pages.slice(0,3)){await page.click('#pause-button');await page.click('#leave-settings');assert.equal(await page.evaluate(()=>(window as any).__radioTest.mics.every((s:MediaStream)=>s.getTracks().every(t=>t.readyState==='ended'))),true);assert.equal(await page.evaluate(()=>(window as any).__radioTest.audio.filter((a:HTMLAudioElement)=>a.srcObject&&a.dataset.radioBridge!=='true').length),0);}
 assert.deepEqual(errors,[]);results.result='PASS';console.log(JSON.stringify({result:results.result,voice:results.voice,signal:results.signal,movement:results.movement,errors},null,2));
}finally{await writeFile('test-results/locomotion-radio-results.json',JSON.stringify({...results,errors},null,2));await browser.close();await server.close();}
