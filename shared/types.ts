export const TILE = 32;
export type Vec = { x: number; y: number };
export type Item = 'battery' | 'decoy' | 'medkit';
export type PlayerStatus = 'active' | 'hidden' | 'captured';
export interface Player extends Vec { id:string; name:string; slot:number; connected:boolean; ready:boolean; status:PlayerStatus; angle:number; facing:number; battery:number; stamina:number; inventory:Item[]; moving:boolean; sprinting:boolean; light:boolean; animation:string; safeUntil:number; vx?:number; vy?:number; inputSeq?:number }
export interface Input { x:number; y:number; angle:number; sprint:boolean; light:boolean; seq:number; fixed?:boolean }
export interface WorldObject extends Vec { id:string; kind:'evidence'|'puzzle'|'switch'|'hide'|'door'|'item'|'alarm'|'rescue'|'map'; label:string; ref?:string; chapter:number }
export interface Zone { id:string; name:string; subtitle:string; x:number; y:number; w:number; h:number; floor:number }
export interface Prop extends Vec { kind:number; solid:boolean }
export interface World { width:number; height:number; tiles:number[]; solid:number[]; zones:Zone[]; objects:WorldObject[]; props:Prop[]; spawn:Vec; seed:number }
export interface Evidence { id:string; title:string; location:string; text:string; optional?:boolean }
export interface Puzzle { id:string; chapter:number; title:string; location:string; prompt:string; clues:string[]; options:string[]; answer:string[]; hints:string[]; success:string; requires?:string[]; cooperative?:boolean }
export interface InvestigationTask { id:string; ownerSlot:number; inspected:boolean; completed:boolean; hints:number }
export interface InvestigationRound { chapter:number; round:number; stage:'investigating'|'regroup'|'revelation'|'deductions'; tasks:InvestigationTask[]; gathering:string; encounterAt:number; encounterCount:number; warningUntil?:number; lockdownDoor?:string; lockdownUntil?:number }
export interface Presentation { id:string; clips:string[]; index:number; startedAt:number; endsAt:number; votes:string[] }
export interface RescueProgress { rescuerId:string; targetId:string; progress:number }
export interface InvestigationSave { round:InvestigationRound|null; revelations:string[]; introSeen:boolean }
export interface Checkpoint { version:1; seed:number; chapter:number; solved:string[]; evidence:string[]; decision:string|null; complete:boolean; savedAt:string; investigation?:InvestigationSave }
export interface Enemy extends Vec { state:'patrol'|'investigate'|'search'|'chase'|'capture'|'return'; target:string|null; angle:number }
export interface ChatMessage { id:string; playerId:string; name:string; text:string; timestamp:number }
export interface MatchResult { outcome:'won'|'defeat'; returnAt:number; mode:'retry'|'restart' }
export interface Snapshot { result?:MatchResult; tick:number; phase:'lobby'|'playing'|'defeat'|'won'; players:Player[]; host:string; chapter:number; solved:string[]; evidence:string[]; doors:string[]; collected:string[]; drops:(Vec & {id:string;item:Item})[]; enemy:Enemy; event:{kind:string;until:number;text:string}|null; switches:Record<string,{player:string;until:number}>; message:string; decision:string|null; elapsed:number; checkpointCode:string; time:number; investigation:InvestigationRound|null; revelations:string[]; presentation:Presentation|null; waitingForTeam:boolean; rescue:RescueProgress|null }
export interface RoomWelcome { code:string; token:string; playerId:string; world:World; state:Snapshot; chat:ChatMessage[] }
export type Action = { kind:'interact'|'hide'|'use'|'drop'|'solve'|'hint'|'decision'|'mission-hint'|'mission-solve'|'skip-story'; target?:string; answer?:string[]; choice?:string };
export const EMPTY_INPUT:Input={x:0,y:0,angle:0,sprint:false,light:true,seq:0};
