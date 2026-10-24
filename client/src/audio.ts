export class Atmosphere {
 private context:AudioContext|null=null; private master:GainNode|null=null; private volume=Number(localStorage.getItem('lrc-volume')??'.35');private lastStep=0;private lastDanger=0;
 start(){if(this.context){void this.context.resume();return;}const c=this.context=new AudioContext();this.master=c.createGain();this.master.gain.value=this.volume;this.master.connect(c.destination);
  const hum=c.createOscillator(),g=c.createGain();hum.type='sine';hum.frequency.value=48;g.gain.value=.045;hum.connect(g).connect(this.master);hum.start();
  const buffer=c.createBuffer(1,c.sampleRate*4,c.sampleRate),data=buffer.getChannelData(0);let last=0;for(let i=0;i<data.length;i++){last=(last+(Math.random()*2-1)*.015)/1.02;data[i]=last;}const source=c.createBufferSource();source.buffer=buffer;source.loop=true;const gain=c.createGain();gain.gain.value=.18;source.connect(gain).connect(this.master);source.start();
 }
 setVolume(v:number){this.volume=v;localStorage.setItem('lrc-volume',String(v));if(this.master)this.master.gain.value=v;}
 getVolume(){return this.volume;}
 tone(frequency:number,duration=.15,type:OscillatorType='sine',volume=.12){const c=this.context;if(!c||!this.master)return;const o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.value=frequency;g.gain.setValueAtTime(volume,c.currentTime);g.gain.exponentialRampToValueAtTime(.001,c.currentTime+duration);o.connect(g).connect(this.master);o.start();o.stop(c.currentTime+duration);}
 cue(kind:string){if(kind==='solve'){[392,493,587].forEach((f,i)=>setTimeout(()=>this.tone(f,.5),i*100));}else if(kind==='alarm'){this.tone(620,.5,'sawtooth',.04);setTimeout(()=>this.tone(440,.5,'sawtooth',.04),350);}else if(kind==='door')this.tone(75,.25,'triangle');else if(kind==='evidence'){this.tone(780,.15);setTimeout(()=>this.tone(1040,.2),90);}else this.tone(260,.1,'triangle');}
 update(moving:boolean,sprinting:boolean,danger:boolean){const now=performance.now();if(moving&&now-this.lastStep>(sprinting?230:360)){this.tone(65+Math.random()*25,.07,'triangle',.1);this.lastStep=now;}if(danger&&now-this.lastDanger>700){this.tone(48,.25,'sine',.3);setTimeout(()=>this.tone(52,.2,'sine',.2),180);this.lastDanger=now;}}
}
