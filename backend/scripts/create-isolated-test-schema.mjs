import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const url = new URL(process.env.DATABASE_URL);
if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('Expected PostgreSQL');
// A fresh unpredictable schema avoids touching the application schema or data.
const schema = `codex_e2e_${randomBytes(12).toString('hex')}`;
url.searchParams.set('schema', schema);
const run = spawnSync(process.execPath, ['node_modules/prisma/build/index.js', 'db', 'push', '--skip-generate'], {
  env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: url.toString() },
  stdio: 'pipe', encoding: 'utf8',
});
if (run.status !== 0) {
  // Prisma output can contain connection information. Do not print the URL.
  const output = `${run.stdout || ''}\n${run.stderr || ''}`;
  const code = output.match(/\bP\d{4}\b/)?.[0] || (output.toLowerCase().includes('permission denied') ? 'permission denied' : 'unknown');
  throw new Error(`Failed to create isolated schema (exit ${run.status}, ${code}); no application schema was selected.`);
}
const marker = join(tmpdir(), 'medicalproject-e2e-schema.json');
writeFileSync(marker, JSON.stringify({ schema, createdAt: new Date().toISOString() }));
console.log(JSON.stringify({ schema, marker, status: 'created' }));
