import type { Socket } from 'socket.io-client';
import type { ChatMessage } from '../../shared/types';

/** This panel survives lobby, story, result, and HUD rebuilds. All player content uses text nodes. */
export class TeamChat {
 private root=document.createElement('aside');
 private messages:ChatMessage[]=[];
 private room='';private unread=0;private opened=false;private pending=false;private generation=0;
 private button:HTMLButtonElement;private panel:HTMLElement;private list:HTMLElement;private input:HTMLInputElement;private status:HTMLElement;
 constructor(private socket:Socket,private resetControls:()=>void){
  this.root.id='team-communication';this.root.hidden=true;
  this.root.innerHTML=`<button id="chat-toggle" aria-label="Open team chat" aria-expanded="false" aria-controls="team-chat"><span aria-hidden="true">▤</span> CHAT <b id="chat-unread" hidden></b></button><section id="team-chat" role="dialog" aria-label="Team chat" hidden><header><span>TEAM CHAT</span><button id="chat-close" aria-label="Close team chat">×</button></header><div id="chat-messages" role="log" aria-label="Room messages" aria-live="polite"></div><form id="chat-form"><label for="chat-input" class="sr-only">Message your team</label><input id="chat-input" maxlength="500" autocomplete="off" enterkeyhint="send" placeholder="Message your team…"><button id="chat-send" type="submit" aria-label="Send message">SEND</button></form><p id="chat-status" role="status"></p></section>`;
  document.body.append(this.root);
  this.button=this.root.querySelector('#chat-toggle')!;this.panel=this.root.querySelector('#team-chat')!;this.list=this.root.querySelector('#chat-messages')!;this.input=this.root.querySelector('#chat-input')!;this.status=this.root.querySelector('#chat-status')!;
  this.button.onclick=()=>this.toggle(!this.opened);this.root.querySelector<HTMLButtonElement>('#chat-close')!.onclick=()=>this.toggle(false);
  this.root.querySelector('form')!.onsubmit=event=>{event.preventDefault();void this.send();};
  this.root.addEventListener('keydown',event=>{if(!this.opened)return;if(event.isComposing&&event.key==='Enter')event.preventDefault();if(event.key==='Escape'&&!event.isComposing){event.preventDefault();this.toggle(false);}event.stopPropagation();});
  this.socket.on('chat:message',(message:ChatMessage)=>{
   if(!this.room||this.messages.some(item=>item.id===message.id))return;
   const follow=this.list.scrollHeight-this.list.scrollTop-this.list.clientHeight<48;
   this.messages.push(message);this.list.append(this.messageRow(message));
   if(this.messages.length>100){this.messages.shift();const first=this.list.firstElementChild as HTMLElement;const height=first.getBoundingClientRect().height;first.remove();if(!follow)this.list.scrollTop=Math.max(0,this.list.scrollTop-height);}
   if(follow)this.list.scrollTop=this.list.scrollHeight;
   if(!this.opened){this.unread++;this.badge();}
  });
  this.socket.on('disconnect',()=>this.status.textContent='Reconnecting… Your draft is kept.');
  this.socket.on('connect',()=>this.status.textContent='');
  const resize=()=>{const viewport=window.visualViewport;this.root.style.setProperty('--chat-height',`${Math.max(120,(viewport?.height??innerHeight)-78)}px`);this.root.style.setProperty('--chat-top',`${(viewport?.offsetTop??0)+12}px`);};
  window.visualViewport?.addEventListener('resize',resize);window.visualViewport?.addEventListener('scroll',resize);resize();
 }
 get active(){return this.opened;}
 join(room:string,history:ChatMessage[]){
  if(this.room!==room){this.generation++;this.pending=false;this.messages=[];this.unread=0;this.input.value='';this.toggle(false);}
  else if(!this.opened&&this.messages.length){const known=new Set(this.messages.map(m=>m.id));this.unread+=history.filter(m=>!known.has(m.id)).length;}
  this.room=room;this.messages=history.slice(-100);this.root.hidden=false;this.status.textContent='';this.render(true);this.badge();
 }
 clear(){this.generation++;this.pending=false;this.room='';this.messages=[];this.unread=0;this.input.value='';this.toggle(false);this.root.hidden=true;this.list.replaceChildren();}
 private toggle(open:boolean){
  this.opened=open;this.panel.hidden=!open;this.button.setAttribute('aria-expanded',String(open));document.body.classList.toggle('chat-open',open);this.resetControls();
  if(open){this.unread=0;this.badge();this.list.scrollTop=this.list.scrollHeight;this.input.focus();}else if(this.root.contains(document.activeElement))this.button.focus();
 }
 private badge(){const badge=this.root.querySelector<HTMLElement>('#chat-unread')!;badge.hidden=!this.unread;badge.textContent=this.unread>99?'99+':String(this.unread);this.button.setAttribute('aria-label',`Team chat${this.unread?`, ${this.unread} unread messages`:''}`);}
 private render(follow:boolean){
  const previousTop=this.list.scrollTop,previousHeight=this.list.scrollHeight;
  this.list.replaceChildren();
  for(const message of this.messages)this.list.append(this.messageRow(message));
  if(follow)this.list.scrollTop=this.list.scrollHeight;
  else this.list.scrollTop=Math.max(0,previousTop+Math.min(0,this.list.scrollHeight-previousHeight));
 }
 private messageRow(message:ChatMessage){
  const row=document.createElement('article'),name=document.createElement('b'),time=document.createElement('time'),body=document.createElement('p');
  row.dataset.message=message.id;name.textContent=message.name;time.dateTime=new Date(message.timestamp).toISOString();time.textContent=new Date(message.timestamp).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});body.textContent=message.text;
  row.append(name,time,body);return row;
 }
 private async send(){
  if(this.pending||!this.input.value.trim())return;
  if(!this.socket.connected){this.status.textContent='Reconnect before sending. Your draft is kept.';return;}
  const draft=this.input.value,generation=this.generation;this.pending=true;this.status.textContent='';
  this.socket.timeout(8000).emit('chat:send',draft,(error:Error|null,result:{ok:boolean;error?:string})=>{
   if(generation!==this.generation)return;this.pending=false;
   if(error||!result?.ok){this.status.textContent=result?.error??'Delivery was not confirmed. Your draft is kept.';return;}
   if(this.input.value===draft)this.input.value='';this.list.scrollTop=this.list.scrollHeight;
  });
 }
}
