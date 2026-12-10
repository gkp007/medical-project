import assert from 'node:assert/strict';
import { getDlcSum } from '../../frontend/src/pages/lab/labFormulas.js';

const names = ['Neutrophils', 'Lymphocyte', 'Eosinophils', 'Monocytes', 'Basophils'];
const values = ['55', '30', '5', '8', '2'];
const percentages = names.map((name, i) => ({ id: `p${i}`, name, value: values[i], unit: '%' }));
const absolute = names.map((name, i) => ({ id: `a${i}`, name, value: '999', unit: 'x10^3/µL' }));
assert.equal(getDlcSum([...absolute, ...percentages]), 100);
assert.equal(getDlcSum(percentages.slice(0, 4)), null);
assert.equal(getDlcSum([...percentages, { ...percentages[0], id: 'duplicate' }]), null);
assert.equal(getDlcSum(percentages.map((p, i) => i === 0 ? { ...p, value: '55x' } : p)), null);
assert.equal(getDlcSum(absolute), null);
console.log('Differential total requires complete, unambiguous percentage values');
