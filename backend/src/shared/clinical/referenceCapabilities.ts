import { createHash } from 'node:crypto';
import { BiologicalRangeEvaluator } from './rangeEvaluator.js';
import { savedResultUnitConflict } from './resultUnits.js';

export const REFERENCE_CAPABILITY_VERSION = 'reference-rules-2026-12-10-v3';

/** No credentials or URL query values are included in the fingerprint. */
export function databaseTargetFingerprint(connection: string): string {
  const url = new URL(connection);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('PostgreSQL database URL required');
  const target = `${url.hostname.toLowerCase()}:${url.port || '5432'}${url.pathname}?schema=${url.searchParams.get('schema') || 'public'}`;
  return createHash('sha256').update(target).digest('hex');
}

export function referenceCapabilities(connection: string) {
  const threshold = { minAge: 18, maxAge: 1000, gender: 'Any', lowerBound: 0, upperBound: 200, lowerOperator: 'none' as const, upperOperator: 'lt' as const };
  const pregnant = { ...threshold, clinicalContext: 'pregnant' };
  return {
    version: REFERENCE_CAPABILITY_VERSION,
    databaseTarget: databaseTargetFingerprint(connection),
    checks: {
      strictUpperLimit: BiologicalRangeEvaluator.evaluate(200, [threshold], 30, 'Female').flag === 'HIGH',
      adultAgeBoundary: BiologicalRangeEvaluator.evaluate(199, [threshold], 17, 'Female').flag === 'UNSPECIFIED',
      unknownPregnancy: BiologicalRangeEvaluator.evaluate(199, [pregnant], 30, 'Female').flag === 'UNSPECIFIED',
      knownPregnancy: BiologicalRangeEvaluator.evaluate(199, [pregnant], 30, 'Female', 'Years', 'pregnant').flag === 'NORMAL',
      changedResultUnit: Boolean(savedResultUnitConflict({ value: '7', unit: 'mg/dL' }, 'U/L')),
      groupedNumericResult: BiologicalRangeEvaluator.evaluate('1,000', [{ ...threshold, lowerBound: 500, upperBound: 1500, lowerOperator: 'gte', upperOperator: 'lte' }], 30, 'Female').flag === 'NORMAL',
      referenceOnly: BiologicalRangeEvaluator.evaluate(201, [{ ...threshold, referenceOnly: true, displayRange: 'Often <200' }], 30, 'Female').flag === 'UNSPECIFIED',
    },
  };
}

/** Requires an authenticated response from the deployed backend for this exact database. */
export async function verifyReferenceDeployment(connection: string, endpoint: string, token: string, additionalChecks: Array<keyof ReturnType<typeof referenceCapabilities>['checks']> = []) {
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new Error('A valid deployed capability URL is required'); }
  const isolated = process.env.NODE_ENV === 'test' && url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !isolated) || url.username || url.password || url.search || url.hash || !url.pathname.endsWith('/api/v1/pathology/reference-capabilities') || !token) throw new Error('Invalid deployed capability verification configuration');
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000), redirect: 'error' });
  if (!response.ok) throw new Error(`Deployed evaluator verification failed (${response.status})`);
  const payload: any = await response.json();
  const expected = referenceCapabilities(connection), actual = payload?.data;
  const required = [...Object.keys(expected.checks).filter(key => key !== 'referenceOnly'), ...additionalChecks];
  if (!payload?.success || actual?.version !== expected.version || actual?.databaseTarget !== expected.databaseTarget || required.some(key => actual?.checks?.[key] !== true || expected.checks[key as keyof typeof expected.checks] !== true)) throw new Error('Deployed evaluator does not prove compatibility with the selected database');
}
