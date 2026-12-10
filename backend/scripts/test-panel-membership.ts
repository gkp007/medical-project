import assert from 'node:assert/strict';
import { parsePanelMemberReferences, resolvePanelMembers } from '../src/modules/cases/panelMembership.js';

const candidates = [{ id: 'id-a', code: 'A', name: 'First', isDeleted: false }, { id: 'id-b', code: 'B', name: 'Second', isDeleted: false }, { id: 'id-c', code: 'C', name: 'Deleted', isDeleted: true }];
assert.deepEqual(resolvePanelMembers(parsePanelMemberReferences('["B", "id-a"]'), candidates).map(item => item.id), ['id-b', 'id-a']);
assert.throws(() => resolvePanelMembers(['A', 'id-a'], candidates), /duplicated/);
assert.throws(() => resolvePanelMembers(['C'], candidates), /missing or ambiguous/);
assert.throws(() => resolvePanelMembers(['First'], candidates), /missing or ambiguous/);
assert.throws(() => resolvePanelMembers(['A'], [...candidates, { id: 'A', code: 'D', name: 'Ambiguous', isDeleted: false }]), /missing or ambiguous/);
assert.throws(() => parsePanelMemberReferences('{"bad":true}'), /list/);
assert.throws(() => parsePanelMemberReferences('["A", ""]'), /non-empty/);
assert.throws(() => parsePanelMemberReferences('invalid'), /JSON/);
console.log('Panel members resolve in order and reject duplicate, missing and ambiguous identities');
