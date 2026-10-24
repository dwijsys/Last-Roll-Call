import type { Socket } from 'socket.io-client';

type VoiceStatus='idle'|'requesting'|'connecting'|'connected'|'reconnecting'|'error';
type IceServer={urls:string|string[];username?:string;credential?:string};
type Signal={from:string;description?:RTCSessionDescriptionInit;candidate?:RTCIceCandidateInit|null};
type VoiceJoinResponse={ok:boolean;error?:string;peers?:string[];iceServers?:IceServer[]};
type Meter={source:MediaStreamAudioSourceNode;analyser:AnalyserNode;data:Uint8Array<ArrayBuffer>;stream:MediaStream};
type Peer={connection:RTCPeerConnection;initiator:boolean;audio:HTMLAudioElement|null;meter:Meter|null;pendingCandidates:RTCIceCandidateInit[]};
export interface VoiceView {status:VoiceStatus;muted:boolean;deafened:boolean;peers:string[];connectedPeers:number;speaking:Set<string>;error:string}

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

 constructor(private socket:Socket,private getPlayerId:()=>string,private changed:(view:VoiceView)=>void,private reportError:(message:string)=>void){
  socket.on('voice:peer-joined',this.onPeerJoined);
  socket.on('voice:peer-left',this.onPeerLeft);
  socket.on('voice:signal',this.onSignal);
  socket.on('disconnect',this.onDisconnect);
 }

 async join(automatic=false){
  if(this.status==='requesting'||this.status==='connecting'||this.status==='connected')return;
  if(!automatic)this.desired=true;
  const generation=++this.generation;
  this.error='';this.setStatus(automatic?'reconnecting':'requesting');
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('This browser does not support microphone access. Use a current browser over HTTPS.');
   this.stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
   if(generation!==this.generation){this.stopTracks();return;}
   for(const track of this.stream.getAudioTracks())track.enabled=!this.muted;
   this.context=new AudioContext();await this.context.resume();this.localMeter=this.createMeter(this.stream);
   if(!this.socket.connected){this.closeMedia();this.setStatus('reconnecting');return;}
   const response=await this.requestJoin();
   if(generation!==this.generation){this.closeMedia();return;}
   if(!response.ok||!response.iceServers?.length)throw new Error(response.error??'Voice chat could not connect. Check your room connection.');
   this.iceServers=response.iceServers;
   this.setStatus('connecting');
   for(const peerId of response.peers??[])this.ensurePeer(peerId,this.getPlayerId().localeCompare(peerId)<0,response.iceServers);
   this.meterTimer=setInterval(()=>this.updateMeters(),100);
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

 toggleMute(){this.muted=!this.muted;for(const track of this.stream?.getAudioTracks()??[])track.enabled=!this.muted;if(this.status==='connected'&&this.socket.connected)this.socket.timeout(5000).emit('voice:status',{muted:this.muted},(error:Error|null,response:{ok:boolean;error?:string})=>{if(error||!response?.ok)this.reportError(response?.error??'Microphone status could not be synchronized.');});this.publish();}
 toggleDeafen(){this.deafened=!this.deafened;for(const peer of this.peers.values())if(peer.audio)peer.audio.muted=this.deafened;this.publish();}
 get view():VoiceView{return{status:this.status,muted:this.muted,deafened:this.deafened,peers:[...this.peers.keys()],connectedPeers:[...this.peers.values()].filter(peer=>peer.connection.connectionState==='connected').length,speaking:new Set(this.speaking),error:this.error};}

 dispose(){
  void this.leave(false);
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
  const peer:Peer={connection,initiator,audio:null,meter:null,pendingCandidates:[]};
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
  if(peer.audio){peer.audio.pause();peer.audio.srcObject=null;}
  if(peer.meter)this.disconnectMeter(peer.meter);
  const audio=new Audio();audio.autoplay=true;audio.setAttribute('playsinline','');audio.muted=this.deafened;audio.srcObject=stream;peer.audio=audio;
  try{peer.meter=this.createMeter(stream);}catch(error){this.error=error instanceof Error?`Voice activity detection unavailable: ${error.message}`:'Voice activity detection unavailable.';this.publish();}
  void audio.play().catch(()=>{this.reportError('Your browser blocked voice playback. Tap the page and check the device audio settings.');});
  this.publish();
  for(const track of stream.getAudioTracks())track.onended=()=>this.removePeer(playerId);
 }

 private createMeter(stream:MediaStream):Meter{
  const context=this.context;if(!context)throw new Error('Voice audio context is unavailable.');
  const source=context.createMediaStreamSource(stream),analyser=context.createAnalyser();analyser.fftSize=512;source.connect(analyser);
  return{source,analyser,data:new Uint8Array(new ArrayBuffer(analyser.fftSize)),stream};
 }

 private disconnectMeter(meter:Meter){meter.source.disconnect();meter.analyser.disconnect();}

 private updateMeters(){
  const next=new Set<string>();
  if(!this.muted&&this.localMeter&&this.isSpeaking(this.localMeter))next.add(this.getPlayerId());
  for(const [id,peer]of this.peers)if(peer.meter&&this.isSpeaking(peer.meter))next.add(id);
  if(next.size!==this.speaking.size||[...next].some(id=>!this.speaking.has(id))){this.speaking=next;this.publish();}
 }

 private isSpeaking(meter:Meter){meter.analyser.getByteTimeDomainData(meter.data);let sum=0;for(const sample of meter.data){const value=(sample-128)/128;sum+=value*value;}return Math.sqrt(sum/meter.data.length)>.035;}

 private removePeer(playerId:string){
  const peer=this.peers.get(playerId);if(!peer)return;this.peers.delete(playerId);peer.connection.ontrack=null;peer.connection.onicecandidate=null;peer.connection.onnegotiationneeded=null;peer.connection.onconnectionstatechange=null;peer.connection.close();if(peer.audio){peer.audio.pause();peer.audio.srcObject=null;}if(peer.meter)this.disconnectMeter(peer.meter);if(this.speaking.delete(playerId))this.publish();else this.publish();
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
  this.speaking.clear();
 }

 private stopTracks(){for(const track of this.stream?.getTracks()??[])track.stop();this.stream=null;}
 private setStatus(status:VoiceStatus){this.status=status;this.publish();}
 private publish(){this.changed(this.view);}
}
