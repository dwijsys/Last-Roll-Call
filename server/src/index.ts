import { createApp } from './app.js';
import { existsSync } from 'node:fs';
if(existsSync('.env'))process.loadEnvFile('.env');
const server=await createApp();const port=Number(process.env.PORT)||3000;
server.http.listen(port,'0.0.0.0',()=>console.log(`LAST ROLL CALL listening at http://localhost:${port}`));
let shuttingDown=false;
for(const signal of ['SIGINT','SIGTERM'] as const)process.on(signal,async()=>{if(shuttingDown)return;shuttingDown=true;console.log('Saving campaigns and closing rooms...');await server.close();process.exit(0);});
