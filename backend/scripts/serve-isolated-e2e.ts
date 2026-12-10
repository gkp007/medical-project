import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const marker = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-e2e-schema.json'), 'utf8'));
const schema = process.env.ISOLATED_E2E_SCHEMA || marker.schema;
if (!/^codex_e2e_[a-f0-9]{24}$/.test(schema)) throw new Error('Invalid isolated schema marker');
const url = new URL(process.env.DATABASE_URL || '');
url.searchParams.set('schema', schema);
process.env.DATABASE_URL = url.toString();
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'isolated-test-secret-not-used-outside-this-process';
process.env.REPORT_SHARE_SECRET = 'isolated-report-share-secret-distinct-and-long';
process.env.PUBLIC_REPORT_BASE_URL = 'http://127.0.0.1:5178';
process.env.CORS_ORIGIN = 'http://127.0.0.1:5178,http://localhost:5178';
const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/core/database/prisma.client.js');
const server = createApp().listen(51550, '127.0.0.1', () => console.log(`Isolated test API ready (schema ${schema})`));
async function stop() { server.close(); await prisma.$disconnect(); process.exit(0); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
