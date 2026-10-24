import { INVESTIGATIONS } from './investigations.js';
import { canStand, pathfind } from './world.js';
import type { World } from './types.js';
export function validateInvestigations(w:World){return INVESTIGATIONS.flatMap(m=>{const o=w.objects.find(o=>o.id===m.anchor);return !o||o.chapter>m.chapter||!canStand(w,o.x,o.y)||!pathfind(w,w.spawn,o).length?[`${m.id}: missing, inaccessible or premature station`]:[];});}
