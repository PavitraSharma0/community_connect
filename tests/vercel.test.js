import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createVercelApp, deploymentOrigins } from '../server/adapters/vercel.js';
import { connectDatabase } from '../server/config/database.js';
import { MongoRateLimitStore } from '../server/middleware/rate-limit-store.js';
import { AuthLimit } from '../server/models/index.js';
let mongo;
const env = { APP_ORIGIN: 'https://community.example', VERCEL_URL: 'community-preview.vercel.app', VERCEL_PROJECT_PRODUCTION_URL: 'community.vercel.app' };
before(async () => {
 mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: { version: '8.0.16' } });
 process.env.MONGODB_URI = mongo.getUri('vercel_tests');
});
after(async () => { await mongoose.disconnect(); await mongo?.stop(); });

test('concurrent cold requests initialize once and warm invocations reuse the database', async () => {
 const a = createVercelApp({ env });
 const responses = await Promise.all(Array.from({ length: 5 }, () => request(a).get('/api/campaigns').expect(200)));
 for (const response of responses) assert.equal(response.body.length, 6);
 const first = await connectDatabase();
 assert.equal(await connectDatabase(), first);
 await request(a).get('/api/health').expect(200, { ok: true });
});

test('Vercel sessions survive app instances and enforce exact deployment origins', async () => {
 const a = createVercelApp({ env }), b = createVercelApp({ env });
 const signup = await request(a).post('/api/auth/register').set('Origin', env.APP_ORIGIN).set('X-Forwarded-For', '192.0.2.10').send({ email: 'vercel@example.com', password: 'secure-test-password' }).expect(201);
 const cookie = signup.headers['set-cookie'][0];
 assert.match(cookie, /Secure/); assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/);
 const me = await request(b).get('/api/me').set('Cookie', cookie.split(';')[0]).expect(200);
 assert.equal(me.body.account.email, 'vercel@example.com');
 await request(b).post('/api/campaigns/green-weekend/views').set('Origin', `https://${env.VERCEL_URL}`).set('Cookie', cookie.split(';')[0]).expect(200);
 await request(b).post('/api/campaigns/green-weekend/views').set('Origin', 'https://unrelated.vercel.app').set('Cookie', cookie.split(';')[0]).expect(403);
 await request(b).post('/api/auth/logout').set('Origin', env.APP_ORIGIN).set('Cookie', cookie.split(';')[0]).expect(200);
 await request(a).get('/api/me').set('Cookie', cookie.split(';')[0]).expect(401);
});

test('authentication throttling is shared between serverless instances and isolated by client IP', async () => {
 const apps = [createVercelApp({ env }), createVercelApp({ env })];
 for (let i = 0; i < 30; i++) await request(apps[i % 2]).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.20').send({}).expect(400);
 await request(apps[1]).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.20').send({}).expect(429);
 await request(apps[0]).post('/api/auth/login').set('X-Forwarded-For', '192.0.2.21').send({}).expect(400);
 const stores = [new MongoRateLimitStore(), new MongoRateLimitStore()];
 stores.forEach(store => store.init({ windowMs: 900000 }));
 const hits = await Promise.all(Array.from({ length: 10 }, (_, i) => stores[i % 2].increment('concurrent-test')));
 assert.deepEqual(hits.map(hit => hit.totalHits).sort((a,b) => a-b), [1,2,3,4,5,6,7,8,9,10]);
 const doc = await AuthLimit.findById(stores[0].bucket('concurrent-test').id);
 assert.ok(doc.expiresAt > new Date());
});

test('connection failure returns a safe retryable response and later requests recover', async () => {
 let attempts = 0;
 const app = createVercelApp({ env, connect: async () => { if (++attempts === 1) throw new Error('mongodb://private-secret'); return connectDatabase(); } });
 const failed = await request(app).get('/api/health').expect(503);
 assert.equal(JSON.stringify(failed.body).includes('private-secret'), false);
 assert.equal(failed.headers['cache-control'], 'no-store');
 await request(app).get('/api/health').expect(200);
});

test('deployment origins normalize paths and reject insecure configuration', () => {
 assert.deepEqual(deploymentOrigins({ APP_ORIGIN: 'https://community.example/' }), ['https://community.example']);
 assert.throws(() => deploymentOrigins({ APP_ORIGIN: 'http://community.example' }), /HTTPS/);
 assert.deepEqual(deploymentOrigins({}), []);
});
