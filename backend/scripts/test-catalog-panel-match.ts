import assert from 'node:assert/strict';
import { findCatalogPanel } from '../../frontend/src/pages/lab/catalogPanelMatch.js';
import { ALL_LABSMART_PANELS } from '../../frontend/src/pages/manage/allLabsmartPanelsData.js';

assert.equal(findCatalogPanel(ALL_LABSMART_PANELS, 'CBC')?.name, 'Complete Blood Count (CBC)');
assert.equal(findCatalogPanel(ALL_LABSMART_PANELS, 'CBC (with absolute counts)')?.name, 'CBC (with absolute counts)');
assert.equal(findCatalogPanel(ALL_LABSMART_PANELS, 'CBC with morphology')?.name, 'CBC with Morphology');
assert.equal(findCatalogPanel(ALL_LABSMART_PANELS, 'CBC with GBP'), undefined);
assert.equal(findCatalogPanel(ALL_LABSMART_PANELS, 'Thyroid package'), undefined);
assert.equal(findCatalogPanel([{ name: 'Other' }, { name: 'Other' }], 'Other'), undefined);
console.log('Catalog panel matching preserves distinct panels and rejects ambiguous names');
