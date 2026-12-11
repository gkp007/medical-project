import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PrismaClient } from '@prisma/client';
import { BiologicalRangeEvaluator } from '../src/shared/clinical/rangeEvaluator.js';
const preview = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-labsmart-units-preview.json'), 'utf8'));
const db = new PrismaClient();
try {
  const cbc = await db.investigation.findUniqueOrThrow({ where: { code: 'CBC' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(cbc.parameters.length, 20); assert.ok(cbc.parameters.some(p => p.name === 'Hemoglobin' && p.ranges.length > 0));
  const hba1c = await db.investigation.findUniqueOrThrow({ where: { code: 'HBA1C' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(hba1c.parameters.length, 2); assert.ok(hba1c.parameters.find(p => p.name === 'HbA1c')?.ranges.length);
  const absolute = await db.investigation.findUniqueOrThrow({ where: { code: 'CBC_ABSOLUTE_LABSMART_6228740' }, include: { parameters: true } });
  assert.equal(absolute.parameters.length, 22);
  assert.equal(absolute.parameters.filter(parameter => parameter.groupBy === 'Differential Leukocyte Count (Absolute count)' && parameter.isCalculated).length, 5);
  let checked = 0;
  for (const target of preview.targets) {
    const p = await db.testParameter.findUniqueOrThrow({ where: { id: target.parameterId }, include: { ranges: true } });
    assert.equal(p.unit, target.unit); assert.equal(p.ranges.length, 1);
    const range = p.ranges[0], metadata = JSON.parse(range.textualNormal || '{}');
    assert.equal(range.lowerBound, target.low); assert.equal(range.upperBound, target.high); assert.equal(metadata.displayRange, target.metadata.displayRange); assert.equal(metadata.sourceField, target.fieldId);
    const mapped = [{ ...range, ...metadata, textualNormal: metadata.textualNormal }];
    if (metadata.upperOperator === 'lt') assert.equal(BiologicalRangeEvaluator.evaluate(target.high, mapped, 30, 'Male').flag, 'HIGH');
    checked++;
  }
  const pregnancy = await db.investigation.findUniqueOrThrow({ where: { code: 'LS_6228867' }, include: { parameters: { include: { ranges: true } } } });
  assert.equal(pregnancy.parameters.filter(p => p.ranges.some(r => JSON.parse(r.textualNormal || '{}').clinicalContext === 'pregnant')).length, 4);
  console.log(JSON.stringify({ cbcParameters: cbc.parameters.length, absoluteCbcParameters: absolute.parameters.length, absoluteCbcActive: absolute.isActiveInRatelist, hba1cParameters: hba1c.parameters.length, labsmartUnitTargetsVerified: checked, pregnancyGttFields: 4 }));
} finally { await db.$disconnect(); }
