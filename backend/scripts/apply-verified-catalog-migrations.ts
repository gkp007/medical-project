import 'dotenv/config';
import { spawn } from 'node:child_process';
import { verifyReferenceDeployment } from '../src/shared/clinical/referenceCapabilities.js';

// A current master-audit account token and the live capability endpoint are
// required. The child scripts repeat this check immediately before each write.
const connection = process.env.DATABASE_URL || '';
await verifyReferenceDeployment(connection, process.env.RANGE_MIGRATION_CAPABILITY_URL || '', process.env.RANGE_MIGRATION_TOKEN || '');
const source = process.argv.find(arg => arg.endsWith('.json'));
if (!source) throw new Error('Provide the Labsmart catalog export JSON');
const tasks: Array<[string, string[]]> = process.argv.includes('--reconciled-units-only') ? [
  ['Catalog backup', ['scripts/backup-range-migration-catalog.ts']],
  ['Workbook unit corrections', ['scripts/migrate-catalog-units.ts', source, '--apply']],
  ['Labsmart unit ranges', ['scripts/apply-labsmart-unit-ranges.ts', source, '--apply']],
  ['ASO age ranges', ['scripts/apply-aso-reference-ranges.ts', source, '--apply']],
  ['CBC absolute draft', ['scripts/prepare-inactive-cbc-absolute.ts', source, '--apply']],
] : process.argv.includes('--labsmart-units-only') ? [
  ['Catalog backup', ['scripts/backup-range-migration-catalog.ts']],
  ['Labsmart unit ranges', ['scripts/apply-labsmart-unit-ranges.ts', source, '--apply']],
] : process.argv.includes('--pregnancy-glucose-only') ? [
  ['Catalog backup', ['scripts/backup-range-migration-catalog.ts']],
  ['Pregnancy glucose ranges', ['scripts/apply-pregnancy-glucose-ranges.ts', source, '--apply']],
] : process.argv.includes('--standalone-hemoglobin-only') ? [
  ['Catalog backup', ['scripts/backup-range-migration-catalog.ts']],
  ['Standalone hemoglobin', ['scripts/apply-cbc-standalone-hemoglobin.ts', source, '--apply']],
] : process.argv.includes('--absolute-differential-only') ? [
  ['Catalog backup', ['scripts/backup-range-migration-catalog.ts']],
  ['Absolute differential ranges', ['scripts/apply-absolute-differential-ranges.ts', source, '--apply']],
] : process.argv.includes('--hba1c-only') ? [
  ['Catalog backup', ['scripts/backup-range-migration-catalog.ts']],
  ['HbA1c master', ['scripts/prepare-hba1c-master.ts', source, '--target-code=HBA1C', '--apply']],
] : [
  ['Catalog backup', ['scripts/backup-range-migration-catalog.ts']],
  ['Workbook ranges', ['scripts/import-workbook-ranges.ts', '--apply']],
  ['Additional workbook ranges', ['scripts/apply-staged-workbook-ranges.ts', '--apply']],
  ['Catalog unit corrections', ['scripts/migrate-catalog-units.ts', source, '--apply']],
  ['Labsmart fallback ranges', ['scripts/import-labsmart-fallback-ranges.ts', source, '--apply']],
  ['CBC master', ['scripts/prepare-cbc-master.ts', source, '--apply']],
];
for (const [name, args] of tasks) {
  const result = await new Promise<{ code: number | null; out: string; err: string }>((resolve, reject) => {
    const child = spawn(process.execPath, ['node_modules/tsx/dist/cli.mjs', ...args], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', chunk => { out += chunk; }); child.stderr.on('data', chunk => { err += chunk; });
    child.on('error', reject); child.on('close', code => resolve({ code, out, err }));
  });
  if (result.code !== 0) throw new Error(`${name} failed: ${result.err.slice(-1000)}`);
  const output = JSON.parse(result.out);
  console.log(JSON.stringify({ task: name, mode: output.mode, applied: output.applied ?? output.parameterCount ?? (name === 'HbA1c master' ? output.plan?.length : output.plan?.filter((p: any) => p.status === 'ready').length), skipped: output.skipped, backupPath: output.path }));
}
