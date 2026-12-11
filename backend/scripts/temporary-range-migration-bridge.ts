import 'dotenv/config';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { databaseTargetFingerprint } from '../src/shared/clinical/referenceCapabilities.js';
const origin = 'https://aasthapolyclinic.com', endpoint = 'https://medicalproject-backend.onrender.com/api/v1/pathology/reference-capabilities';
if (databaseTargetFingerprint(process.env.DATABASE_URL || '') !== '7446f5841491a57d4c8d6629969ed6a81f2b080d1471416b93b3704a32c4d0f2') throw new Error('Database target changed');
const secret = randomBytes(24).toString('hex');
const server = createServer((request, response) => {
  if (request.headers.origin !== origin || request.url !== `/${secret}`) { response.writeHead(403); response.end(); return; }
  response.setHeader('Access-Control-Allow-Origin', origin); response.setHeader('Access-Control-Allow-Private-Network', 'true'); response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS'); response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
  if (request.method !== 'POST') { response.writeHead(405); response.end(); return; }
  let token = '';
  request.on('data', chunk => { token += chunk; if (token.length > 8192) request.destroy(); });
  request.on('end', () => {
    if (!/^eyJ[A-Za-z0-9_.-]+$/.test(token)) { response.writeHead(400); response.end(); return; }
    response.writeHead(202); response.end('Accepted'); server.close();
    const child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'scripts/apply-verified-catalog-migrations.ts', 'C:/Users/hp/Downloads/labsmart-catalog-2026-12-10T00-51-57-479Z.json', '--reconciled-units-only'], { env: { ...process.env, RANGE_MIGRATION_CAPABILITY_URL: endpoint, RANGE_MIGRATION_TOKEN: token }, stdio: ['ignore', 'inherit', 'inherit'] });
    token = '';
    child.on('error', () => { console.error('Could not start migration'); process.exitCode = 1; });
    child.on('close', code => { console.log(JSON.stringify({ status: code === 0 ? 'complete' : 'failed', code })); process.exitCode = code || 0; });
  });
});
server.listen(0, '127.0.0.1', () => console.log(JSON.stringify({ port: (server.address() as any).port, path: secret })));
setTimeout(() => { if (server.listening) { server.close(); console.error('No authenticated handoff received'); process.exitCode = 1; } }, 120000).unref();
