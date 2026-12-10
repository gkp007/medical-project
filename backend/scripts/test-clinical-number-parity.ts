import assert from 'node:assert/strict';
import { parseNumericResult } from '../src/shared/clinical/rangeEvaluator.js';
import { parseClinicalNumber } from '../../frontend/src/utils/parseClinicalNumber.js';

for (const value of ['', '0', '-1.5', '.5', '1,000', '1,00', '10abc', '0x10', '1e3', 'Infinity', ' 12.5 ']) {
  assert.equal(parseClinicalNumber(value), parseNumericResult(value), `Frontend and backend disagree on ${JSON.stringify(value)}`);
}
console.log('Live result parsing matches the reference evaluator');
