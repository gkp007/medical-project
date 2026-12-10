import assert from 'node:assert/strict';
import { validateNormalValues } from '../src/shared/clinical/validateNormalValues.js';

const range = { gender: 'Any', minAge: 0, minAgeUnit: 'Years', maxAge: 18, maxAgeUnit: 'Years', lowerBound: 1, upperBound: 5 };
assert.equal(validateNormalValues({ selectType: 'numeric_range', ranges: [range, { ...range, minAge: 18, maxAge: 120 }] }).length, 2);
assert.throws(() => validateNormalValues({ selectType: 'numeric_range', ranges: [range, { ...range, minAge: 17 }] }), /overlap/);
assert.throws(() => validateNormalValues({ selectType: 'numeric_range', ranges: [{ ...range, minAge: -1 }] }), /Invalid/);
assert.throws(() => validateNormalValues({ selectType: 'numeric_range', ranges: [{ ...range, lowerBound: 6 }] }), /Invalid/);
assert.throws(() => validateNormalValues({ selectType: 'text', textualNormal: ' ' }), /normal text/);
assert.deepEqual(validateNormalValues({ selectType: 'text', textualNormal: 'Negative' }), []);
console.log('Normal-value validation checks ages, overlap, bounds and text');
