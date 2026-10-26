/** One reusable receiver per teammate. The local microphone never enters it. */
export function radioFilters(context:BaseAudioContext){
 const high=context.createBiquadFilter();high.type='highpass';high.frequency.value=300;high.Q.value=.707;
 const low=context.createBiquadFilter();low.type='lowpass';low.frequency.value=3400;low.Q.value=.707;
 const compressor=context.createDynamicsCompressor();compressor.threshold.value=-24;compressor.knee.value=18;compressor.ratio.value=3;compressor.attack.value=.004;compressor.release.value=.16;
 const saturation=context.createWaveShaper(),curve=new Float32Array(1024);
 // Near-unity at speech levels, gently rounded peaks; no bit crushing.
 for(let i=0;i<curve.length;i++){const x=i/(curve.length-1)*2-1;curve[i]=Math.tanh(x*1.15)/1.15;}
 saturation.curve=curve;saturation.oversample='2x';
 high.connect(low).connect(compressor).connect(saturation);
 return {input:high,output:saturation,nodes:[high,low,compressor,saturation]};
}

export class Transmission {
 active=false;private lastVoice=-Infinity;
 update(rms:number,now:number){
  if(rms>(this.active?.018:.028))this.lastVoice=now;
  const active=now-this.lastVoice<280,changed=active!==this.active;this.active=active;return changed;
 }
 reset(){this.active=false;this.lastVoice=-Infinity;}
}

export class RadioReceiver {
 readonly stream:MediaStream;
 private nodes:AudioNode[];
 private noise:AudioBufferSourceNode;
 private hiss:GainNode;
 private squelch:GainNode;
 private volume:GainNode;
 private destination:MediaStreamAudioDestinationNode;
 private transmitting=false;
 private interference=0;
 private disposed=false;
 constructor(private context:AudioContext,input:AudioNode,noiseBuffer:AudioBuffer){
  const filters=radioFilters(context),output=context.createGain();output.gain.value=.85;
  this.volume=context.createGain();this.destination=context.createMediaStreamDestination();
  input.connect(filters.input);filters.output.connect(output);output.connect(this.volume).connect(this.destination);
  this.noise=context.createBufferSource();this.noise.buffer=noiseBuffer;this.noise.loop=true;
  const noiseFilter=context.createBiquadFilter();noiseFilter.type='bandpass';noiseFilter.frequency.value=1900;noiseFilter.Q.value=.7;
  this.hiss=context.createGain();this.hiss.gain.value=0;this.squelch=context.createGain();this.squelch.gain.value=0;
  this.noise.connect(noiseFilter);noiseFilter.connect(this.hiss).connect(output);noiseFilter.connect(this.squelch).connect(output);this.noise.start();
  this.nodes=[...filters.nodes,output,this.noise,noiseFilter,this.hiss,this.squelch,this.volume,this.destination];this.stream=this.destination.stream;
 }
 setDeafened(value:boolean){this.volume.gain.setTargetAtTime(value?0:1,this.context.currentTime,.008);}
 setInterference(value:number){this.interference=Math.max(0,Math.min(1,value));this.updateHiss();}
 transmission(active:boolean){
  if(active===this.transmitting||this.disposed)return;this.transmitting=active;this.updateHiss();
  const now=this.context.currentTime,g=this.squelch.gain;g.cancelScheduledValues(now);g.setValueAtTime(0,now);g.linearRampToValueAtTime(active?.035:.025,now+.004);g.exponentialRampToValueAtTime(.0001,now+(active?.035:.065));g.setValueAtTime(0,now+.07);
 }
 private updateHiss(){this.hiss.gain.setTargetAtTime(this.transmitting?.002+this.interference*.006:0,this.context.currentTime,.025);}
 dispose(){if(this.disposed)return;this.disposed=true;this.noise.stop();for(const node of this.nodes)node.disconnect();for(const track of this.stream.getTracks())track.stop();}
}

export function radioNoise(context:AudioContext){
 const buffer=context.createBuffer(1,context.sampleRate*2,context.sampleRate),samples=buffer.getChannelData(0);
 for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
 return buffer;
}
