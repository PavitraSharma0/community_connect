import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../client/src/services/api.js';
test('API client sends cookie-authenticated JSON and preserves server errors', async t => {
 let received;
 t.mock.method(globalThis, 'fetch', async (url, options) => { received = { url, options }; return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } }); });
 assert.deepEqual(await api('/profile', { method: 'PUT', body: { name: 'A' } }), { ok: true });
 assert.equal(received.url, '/api/profile'); assert.equal(received.options.credentials, 'same-origin'); assert.equal(received.options.body, '{"name":"A"}');
 globalThis.fetch.mock.mockImplementation(async () => new Response(JSON.stringify({ error: 'Please sign in.' }), { status: 401, headers: { 'content-type': 'application/json' } }));
 await assert.rejects(api('/me'), e => e.status === 401 && e.message === 'Please sign in.');
});
test('API client gives useful network and non-JSON errors', async t => {
 t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('Failed to fetch'); });
 await assert.rejects(api('/me'), /Check your connection/);
 globalThis.fetch.mock.mockImplementation(async () => new Response('<html>Proxy error</html>'));
 await assert.rejects(api('/me'), /API is unavailable/);
});
