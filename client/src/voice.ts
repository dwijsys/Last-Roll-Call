import { RadioReceiver, radioNoise, Transmission } from './radio';
import type { Socket } from 'socket.io-client';

type VoiceStatus='idle'|'requesting'|'connecting'|'connected'|'reconnecting'|'error';
type IceServer={urls:string|string[];username?:string;credential?:string};
type Signal={from:string;description?:RTCSessionDescriptionInit;candidate?:RTCIceCandidateInit|null};
type VoiceJoinResponse={ok:boolean;error?:string;peers?:string[];iceServers?:IceServer[]};
type Meter={source:MediaStreamAudioSourceNode;analyser:AnalyserNode;data:Uint8Array<ArrayBuffer>;stream:MediaStream};
type Peer={connection:RTCPeerConnection;initiator:boolean;audio:HTMLAudioElement|null;bridge:HTMLAudioElement|null;meter:Meter|null;radio:RadioReceiver|null;transmission:Transmission;pendingCandidates:RTCIceCandidateInit[]};
export interface VoiceView {status:VoiceStatus;muted:boolean;deafened:boolean;mode:'activation'|'ptt';talking:boolean;peers:string[];connectedPeers:number;speaking:Set<string>;error:string}

export class VoiceChat {
 private status:VoiceStatus='idle';
 private desired=false;
 private muted=false;
 private deafened=false;
 private stream:MediaStream|null=null;
 private context:AudioContext|null=null;
 private localMeter:Meter|null=null;
 private peers=new Map<string,Peer>();
 private speaking=new Set<string>();
 private meterTimer:ReturnType<typeof setInterval>|null=null;
 private generation=0;
 private error='';
 private mode:'activation'|'ptt'=localStorage.getItem('lrc-voice-mode')==='ptt'?'ptt':'activation';
 private talking=false;private noiseBuffer:AudioBuffer|null=null;private interference=0;private localTransmission=new Transmission();

 constructor(private socket:Socket,private getPlayerId:()=>string,private changed:(view:VoiceView)=>void,private reportError:(message:string)=>void){
  socket.on('voice:peer-joined',this.onPeerJoined);
  socket.on('voice:peer-left',this.onPeerLeft);
  socket.on('voice:signal',this.onSignal);
  socket.on('disconnect',this.onDisconnect);
  window.addEventListener('pointerdown',this.unlock);window.addEventListener('keydown',this.unlock);window.addEventListener('blur',this.releaseTalk);document.addEventListener('visibilitychange',this.visibilityChanged);
 }

 async join(automatic=false){
  if(this.status==='requesting'||this.status==='connecting'||this.status==='connected')return;
  if(!automatic)this.desired=true;
  const generation=++this.generation;
  this.error='';this.setStatus(automatic?'reconnecting':'requesting');
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('This browser does not support microphone access. Use a current browser over HTTPS.');
   // Create/resume while still inside the join button's user gesture.
   const context=this.context=new AudioContext();void context.resume().catch(()=>{});
   const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
   if(generation!==this.generation){for(const track of stream.getTracks())track.stop();return;}
   this.stream=stream;this.applyMicrophone();this.noiseBuffer=radioNoise(context);this.localMeter=this.createMeter(stream);
   if(!this.socket.connected){this.closeMedia();this.setStatus('reconnecting');return;}
   const response=await this.requestJoin();
   if(generation!==this.generation)return;
   if(!response.ok||!response.iceServers?.length)throw new Error(response.error??'Voice chat could not connect. Check your room connection.');
   this.iceServers=response.iceServers;
   this.setStatus('connecting');
   for(const peerId of response.peers??[])this.ensurePeer(peerId,this.getPlayerId().localeCompare(peerId)<0,response.iceServers);
   this.meterTimer=setInterval(()=>this.updateMeters(),50);
   this.setStatus('connected');
  }catch(error){
   if(generation!==this.generation)return;
   this.desired=automatic;
   this.closeMedia();
   const message=error instanceof Error?error.message:'Microphone access or voice connection failed.';
   this.error=message;this.setStatus(automatic?'reconnecting':'error');this.reportError(message);
  }
 }

 sessionReady(){if(this.desired&&this.status==='reconnecting')void this.join(true);}

 async leave(notifyServer=true){
  this.desired=false;this.generation++;
  if(notifyServer&&this.socket.connected)this.socket.emit('voice:leave',{});
  this.closeMedia();this.error='';this.setStatus('idle');
 }

 toggleMute(){this.muted=!this.muted;this.talking=false;this.applyMicrophone();if(this.status==='connected'&&this.socket.connected)this.socket.timeout(5000).emit('voice:status',{muted:this.muted},(error:Error|null,response:{ok:boolean;error?:string})=>{if(error||!response?.ok)this.reportError(response?.error??'Microphone status could not be synchronized.');});this.publish();}
 toggleDeafen(){this.deafened=!this.deafened;for(const peer of this.peers.values()){peer.radio?.setDeafened(this.deafened);if(peer.audio)peer.audio.muted=this.deafened;}this.publish();}
 toggleMode(){this.mode=this.mode==='ptt'?'activation':'ptt';localStorage.setItem('lrc-voice-mode',this.mode);this.talking=false;this.applyMicrophone();this.publish();}
 setTalking(value:boolean){value=value&&this.mode==='ptt'&&!this.muted&&this.status==='connected';if(value===this.talking)return;this.talking=value;this.applyMicrophone();this.publish();}
 setInterference(event:string|null){const level=event==='blackout'?.65:event==='flicker'?.4:0;if(level===this.interference)return;this.interference=level;for(const peer of this.peers.values())peer.radio?.setInterference(level);}
 private applyMicrophone(){const enabled=!this.muted&&(this.mode==='activation'||this.talking);for(const track of this.stream?.getAudioTracks()??[])track.enabled=enabled;if(!enabled){this.localTransmission.reset();this.speaking.delete(this.getPlayerId());}}
 private readonly releaseTalk=()=>this.setTalking(false);
 private readonly visibilityChanged=()=>{if(document.hidden)this.releaseTalk();};
 private readonly unlock=()=>{if(this.context?.state==='suspended')void this.context.resume().catch(()=>{});for(const peer of this.peers.values()){if(peer.bridge?.paused)void peer.bridge.play().catch(()=>{});if(peer.audio?.paused)void peer.audio.play().catch(()=>{});}};
 get view():VoiceView{return{status:this.status,muted:this.muted,deafened:this.deafened,mode:this.mode,talking:this.talking,peers:[...this.peers.keys()],connectedPeers:[...this.peers.values()].filter(peer=>peer.connection.connectionState==='connected').length,speaking:new Set(this.speaking),error:this.error};}

 dispose(){
  void this.leave(false);
  window.removeEventListener('pointerdown',this.unlock);window.removeEventListener('keydown',this.unlock);window.removeEventListener('blur',this.releaseTalk);document.removeEventListener('visibilitychange',this.visibilityChanged);
  this.socket.off('voice:peer-joined',this.onPeerJoined);
  this.socket.off('voice:peer-left',this.onPeerLeft);
  this.socket.off('voice:signal',this.onSignal);
  this.socket.off('disconnect',this.onDisconnect);
 }

 private requestJoin():Promise<VoiceJoinResponse>{
  return new Promise((resolve,reject)=>this.socket.timeout(10000).emit('voice:join',{muted:this.muted},(error:Error|null,response:VoiceJoinResponse)=>error?reject(new Error('The campus server did not respond to the voice request.')):resolve(response)));
 }

 private sendSignal(to:string,payload:Omit<Signal,'from'>){
  if(!this.socket.connected)return;
  this.socket.timeout(5000).emit('voice:signal',{to,...payload},(error:Error|null,response:{ok:boolean;error?:string})=>{
   if(error||!response?.ok){const message=response?.error??'Voice signaling was interrupted.';this.error=message;this.publish();}
  });
 }

 private ensurePeer(playerId:string,initiator:boolean,iceServers:IceServer[]){
  if(!playerId||playerId===this.getPlayerId()||this.peers.has(playerId)||!this.stream)return;
  const connection=new RTCPeerConnection({iceServers});
  const peer:Peer={connection,initiator,audio:null,bridge:null,meter:null,radio:null,transmission:new Transmission(),pendingCandidates:[]};
  this.peers.set(playerId,peer);
  connection.onicecandidate=event=>{if(event.candidate)this.sendSignal(playerId,{candidate:event.candidate.toJSON()});};
  connection.ontrack=event=>this.attachRemoteAudio(playerId,peer,event.streams[0]??new MediaStream([event.track]));
  connection.onnegotiationneeded=()=>{if(initiator)void this.createOffer(playerId,peer);};
  connection.onconnectionstatechange=()=>{this.publish();if(connection.connectionState==='failed'&&initiator){try{connection.restartIce();}catch{this.removePeer(playerId);}}else if(connection.connectionState==='closed')this.removePeer(playerId);};
  for(const track of this.stream.getAudioTracks())connection.addTrack(track,this.stream);
 }

 private async createOffer(playerId:string,peer:Peer){
  try{const offer=await peer.connection.createOffer();if(peer.connection.signalingState!=='stable')return;await peer.connection.setLocalDescription(offer);if(peer.connection.localDescription)this.sendSignal(playerId,{description:peer.connection.localDescription.toJSON()});}
  catch(error){this.error=error instanceof Error?`Could not start a voice connection: ${error.message}`:'Could not start a voice connection.';this.publish();}
 }

 private readonly onPeerJoined=(message:{playerId?:string})=>{
  if(!this.desired||!this.stream||typeof message?.playerId!=='string')return;
  this.ensurePeer(message.playerId,this.getPlayerId().localeCompare(message.playerId)<0,this.iceServers);
 };

 private readonly onPeerLeft=(message:{playerId?:string})=>{if(typeof message?.playerId==='string')this.removePeer(message.playerId);};

 private readonly onSignal=(message:Signal)=>{
  if(!this.desired||typeof message?.from!=='string')return;
  const peer=this.peers.get(message.from);if(!peer)return;
  void this.receiveSignal(message.from,peer,message);
 };

 private iceServers:IceServer[]=[];

 private async receiveSignal(playerId:string,peer:Peer,message:Signal){
  try{
   if(message.description){
    await peer.connection.setRemoteDescription(message.description);
    for(const candidate of peer.pendingCandidates.splice(0))await peer.connection.addIceCandidate(candidate);
    if(message.description.type==='offer'){const answer=await peer.connection.createAnswer();await peer.connection.setLocalDescription(answer);if(peer.connection.localDescription)this.sendSignal(playerId,{description:peer.connection.localDescription.toJSON()});}
   }else if(message.candidate){if(peer.connection.remoteDescription)await peer.connection.addIceCandidate(message.candidate);else peer.pendingCandidates.push(message.candidate);}
  }catch(error){this.error=error instanceof Error?`Voice negotiation failed: ${error.message}`:'Voice negotiation failed.';this.publish();}
 }

 private attachRemoteAudio(playerId:string,peer:Peer,stream:MediaStream){
  if(peer.meter?.stream===stream&&peer.radio)return;
  if(peer.audio){peer.audio.pause();peer.audio.srcObject=null;}
  if(peer.bridge){peer.bridge.pause();peer.bridge.srcObject=null;}
  peer.radio?.dispose();if(peer.meter){for(const track of peer.meter.stream.getTracks())track.onended=null;this.disconnectMeter(peer.meter);}
  peer.transmission.reset();
  try{
   if(!this.context||!this.noiseBuffer)return;
   // Chromium needs an HTML media sink to pull/decode remote RTC audio.
   // Keep it permanently silent; only the processed receiver can be audible.
   // https://issues.chromium.org/issues/40504498
   const bridge=new Audio();bridge.muted=true;bridge.volume=0;bridge.autoplay=true;bridge.setAttribute('playsinline','');bridge.dataset.radioBridge='true';bridge.srcObject=stream;peer.bridge=bridge;void bridge.play().catch(()=>{});
   peer.meter=this.createMeter(stream);peer.radio=new RadioReceiver(this.context,peer.meter.source,this.noiseBuffer);peer.radio.setDeafened(this.deafened);peer.radio.setInterference(this.interference);
   const audio=new Audio();audio.autoplay=true;audio.setAttribute('playsinline','');audio.muted=this.deafened;audio.srcObject=peer.radio.stream;peer.audio=audio;
   void audio.play().catch(()=>this.reportError('Tap the page to enable radio playback in your browser.'));
  }catch(error){this.error=error instanceof Error?`Radio playback unavailable: ${error.message}`:'Radio playback unavailable.';this.reportError(this.error);}
  this.publish();for(const track of stream.getAudioTracks())track.onended=()=>this.removePeer(playerId);
 }

 private createMeter(stream:MediaStream):Meter{
  const context=this.context;if(!context)throw new Error('Voice audio context is unavailable.');
  const source=context.createMediaStreamSource(stream),analyser=context.createAnalyser();analyser.fftSize=512;source.connect(analyser);
  return{source,analyser,data:new Uint8Array(new ArrayBuffer(analyser.fftSize)),stream};
 }

 private disconnectMeter(meter:Meter){meter.source.disconnect();meter.analyser.disconnect();}

 private updateMeters(){
  const next=new Set<string>(),now=performance.now();
  if(this.localMeter&&!this.muted&&(this.mode==='activation'||this.talking)){this.localTransmission.update(this.level(this.localMeter),now);if(this.localTransmission.active)next.add(this.getPlayerId());}
  for(const [id,peer]of this.peers)if(peer.meter){const changed=peer.transmission.update(this.level(peer.meter),now);if(changed)peer.radio?.transmission(peer.transmission.active);if(peer.transmission.active)next.add(id);}
  if(next.size!==this.speaking.size||[...next].some(id=>!this.speaking.has(id))){this.speaking=next;this.publish();}
 }
 private level(meter:Meter){meter.analyser.getByteTimeDomainData(meter.data);let sum=0;for(const sample of meter.data){const value=(sample-128)/128;sum+=value*value;}return Math.sqrt(sum/meter.data.length);}

 private removePeer(playerId:string){
  const peer=this.peers.get(playerId);if(!peer)return;this.peers.delete(playerId);peer.connection.ontrack=null;peer.connection.onicecandidate=null;peer.connection.onnegotiationneeded=null;peer.connection.onconnectionstatechange=null;peer.connection.close();peer.radio?.dispose();if(peer.bridge){peer.bridge.pause();peer.bridge.srcObject=null;}if(peer.meter)for(const track of peer.meter.stream.getTracks())track.onended=null;if(peer.audio){peer.audio.pause();peer.audio.srcObject=null;}if(peer.meter)this.disconnectMeter(peer.meter);if(this.speaking.delete(playerId))this.publish();else this.publish();
 }

 private readonly onDisconnect=()=>{
  if(!this.desired)return;
  this.generation++;this.closeMedia();this.setStatus('reconnecting');
 };

 private closeMedia(){
  if(this.meterTimer){clearInterval(this.meterTimer);this.meterTimer=null;}
  for(const id of [...this.peers.keys()])this.removePeer(id);
  if(this.localMeter)this.disconnectMeter(this.localMeter);this.localMeter=null;
  for(const track of this.stream?.getTracks()??[])track.stop();this.stream=null;
  if(this.context){void this.context.close();this.context=null;}
  this.speaking.clear();this.talking=false;this.localTransmission.reset();this.noiseBuffer=null;
 }

 private setStatus(status:VoiceStatus){this.status=status;this.publish();}
 private publish(){this.changed(this.view);}
}
