import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import electron from 'electron';
await import('./build-main.mjs');
const server = await createServer(); await server.listen();
const address = server.resolvedUrls.local[0];
const child = spawn(electron,['.'],{stdio:'inherit',env:{...process.env,VITE_DEV_SERVER_URL:address}});
child.on('exit',()=>{ void server.close();process.exit(); });
