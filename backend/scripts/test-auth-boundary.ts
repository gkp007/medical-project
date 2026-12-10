import assert from 'node:assert/strict';
import { authenticate, type AuthenticatedRequest } from '../src/core/middleware/authenticate.js';

const request = { headers: {}, cookies: {} } as unknown as AuthenticatedRequest;
let observed: unknown;
await authenticate(request, {} as any, (error?: unknown) => { observed = error; });
assert.ok(observed instanceof Error, 'An unauthenticated request must be rejected');
assert.equal(request.user, undefined, 'An unauthenticated request must not acquire an identity');
console.log('Missing-session authorization check passed');
