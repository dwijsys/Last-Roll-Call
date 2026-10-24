import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import pg from 'pg';
import { EVIDENCE, PUZZLES } from '../../../shared/campaign.js';
import { INVESTIGATIONS } from '../../../shared/investigations.js';
import type { Checkpoint } from '../../../shared/types.js';
export function validCheckpoint(c:unknown):c is Checkpoint {
 if(!c||typeof c!=='object')return false;const a=c as Checkpoint;
 if(!(a.version===1&&Number.isInteger(a.seed)&&Number.isInteger(a.chapter)&&a.chapter>=0&&a.chapter<5&&Array.isArray(a.solved)&&Array.isArray(a.evidence)&&typeof a.complete==='boolean'&&typeof a.savedAt==='string'&&[null,'preserve','erase'].includes(a.decision)))return false;
 if(a.solved.some(s=>!PUZZLES.some(p=>p.id===s))||a.evidence.some(s=>!EVIDENCE.some(e=>e.id===s)))return false;
 if(PUZZLES.some(p=>p.chapter<a.chapter&&!a.solved.includes(p.id)))return false;
 if(a.investigation!==undefined){
  const save=a.investigation;
  if(!save||typeof save.introSeen!=='boolean'||!Array.isArray(save.revelations)||save.revelations.some(id=>typeof id!=='string'||!/^reveal-[0-4]-[01]$/.test(id)))return false;
  const r=save.round;if(r!==null){
   if(!r||r.chapter!==a.chapter||![0,1].includes(r.round)||!['investigating','regroup','revelation','deductions'].includes(r.stage)||!['gather-courtyard','gather-lab','gather-library','gather-hostel','gather-block'].includes(r.gathering)||!Number.isFinite(r.encounterAt)||!Number.isInteger(r.encounterCount)||!Array.isArray(r.tasks)||r.tasks.length!==4||new Set(r.tasks.map(t=>t.id)).size!==4)return false;
   for(const t of r.tasks){const m=INVESTIGATIONS.find(m=>m.id===t.id&&m.chapter===r.chapter&&m.round===r.round);if(!m||!Number.isInteger(t.ownerSlot)||t.ownerSlot<0||t.ownerSlot>3||typeof t.inspected!=='boolean'||typeof t.completed!=='boolean'||!Number.isInteger(t.hints)||t.hints<0||t.hints>4||t.completed&&!m.evidence.every(e=>a.evidence.includes(e)))return false;}
   if(r.stage!=='investigating'&&r.tasks.some(t=>!t.completed))return false;
  }
 }
 return !a.complete||PUZZLES.every(p=>a.solved.includes(p.id));
}
export class CheckpointStore {
 private pool:pg.Pool|null=null;private data:Record<string,Checkpoint>={};private queue=Promise.resolve();
 constructor(private file='.data/checkpoints.json',private url=process.env.DATABASE_URL){}
 async init(){if(this.url){this.pool=new pg.Pool({connectionString:this.url,max:5});await this.pool.query('CREATE TABLE IF NOT EXISTS checkpoints (code TEXT PRIMARY KEY, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');}
  else{if(process.env.NODE_ENV==='production')throw new Error('DATABASE_URL is required in production; refusing ephemeral checkpoint storage.');try{this.data=JSON.parse(await readFile(this.file,'utf8'));}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')console.warn('Checkpoint file invalid; starting with an empty store.');}}}
 async load(code:string){if(!/^[a-f0-9]{24}$/.test(code))return null;const c=this.pool?(await this.pool.query('SELECT data FROM checkpoints WHERE code=$1',[code])).rows[0]?.data:this.data[code];return validCheckpoint(c)?structuredClone(c):null;}
 async save(code:string,c:Checkpoint){if(!validCheckpoint(c))throw new Error('Invalid checkpoint');if(this.pool){await this.pool.query('INSERT INTO checkpoints(code,data) VALUES($1,$2) ON CONFLICT(code) DO UPDATE SET data=$2,updated_at=NOW()',[code,JSON.stringify(c)]);return;}
  this.data[code]=structuredClone(c);this.queue=this.queue.catch(()=>{}).then(async()=>{await mkdir(dirname(this.file),{recursive:true});await writeFile(this.file+'.tmp',JSON.stringify(this.data),'utf8');await rename(this.file+'.tmp',this.file);});await this.queue;
 }
 async close(){await this.queue;await this.pool?.end();}
}
