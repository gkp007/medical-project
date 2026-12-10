import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { databaseTargetFingerprint, referenceCapabilities, verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

process.env.NODE_ENV = 'test';
const connection = 'postgresql://synthetic:secret@localhost:5432/synthetic?schema=isolated';
assert.equal(databaseTargetFingerprint(connection), databaseTargetFingerprint('postgresql://other:other@localhost/synthetic?schema=isolated'));
assert.notEqual(databaseTargetFingerprint(connection), databaseTargetFingerprint('postgresql://other:other@localhost/synthetic?schema=public'));
let payload: any = { success: true, data: referenceCapabilities(connection) };
const server = createServer((req, res) => {
  if (req.headers.authorization !== 'Bearer synthetic') { res.writeHead(401).end(); return; }
  res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload));
});
await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  const endpoint = `http://127.0.0.1:${(server.address() as any).port}/api/v1/pathology/reference-capabilities`;
  await verifyReferenceDeployment(connection, endpoint, 'synthetic');
  await assert.rejects(() => verifyReferenceDeployment(connection, endpoint, 'wrong'), /verification failed/);
  await assert.rejects(() => verifyReferenceDeployment(connection, endpoint.replace('/reference-capabilities', '/other'), 'synthetic'), /configuration/);
  payload.data.databaseTarget = databaseTargetFingerprint('postgresql://user:pass@localhost/other?schema=isolated');
  await assert.rejects(() => verifyReferenceDeployment(connection, endpoint, 'synthetic'), /does not prove compatibility/);
  payload = { success: true, data: referenceCapabilities(connection) };
  payload.data.checks.strictUpperLimit = false;
  await assert.rejects(() => verifyReferenceDeployment(connection, endpoint, 'synthetic'), /does not prove compatibility/);
  console.log('Reference deployment verification rejects wrong credentials, database, path and evaluator behavior');
} finally { await new Promise<void>(resolve => server.close(() => resolve())); }
