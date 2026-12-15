// Reverse-proxy configuration (Render/Vercel terminate TLS in front of the app).
// Importing the app in module mode starts no listener and touches no database.
const test = require('node:test');
const assert = require('node:assert/strict');

const app = require('../server');

test('trust proxy is exactly one hop', () => {
  // One hop = the platform proxy. `true` would trust every hop, letting a client spoof
  // its address through X-Forwarded-For and bypass the rate limiters.
  assert.equal(app.get('trust proxy'), 1);
});
