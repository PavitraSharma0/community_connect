import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/app.js';
import { seed } from '../server/config/seed.js';
import { User, Session, Campaign } from '../server/models/index.js';
let mongo, app;
const password = 'a-long-test-password';
const profile = { name: 'Test Volunteer', city: 'Delhi', bio: '', interests: ['Environment'], skills: ['Gardening'], availability: ['Weekends'] };
before(async () => {
 mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: { version: '8.0.16' } });
 await mongoose.connect(mongo.getUri()); await seed(); app = createApp();
});
after(async () => { await mongoose.disconnect(); if(mongo)await mongo.stop(); });
async function account(email = `${randomUUID()}@example.com`) {
 const agent = request.agent(app);
 await agent.post('/api/auth/register').send({ email, password }).expect(201);
 return agent;
}
async function volunteer() { const a = await account(); await a.put('/api/profile').send(profile).expect(200); return a; }
test('accounts use hashed passwords and private revocable sessions', async () => {
 const agent = request.agent(app), email = 'owner@example.com';
 const registered = await agent.post('/api/auth/register').send({ email, password }).expect(201);
 assert.match(registered.headers['set-cookie'][0], /HttpOnly/); assert.match(registered.headers['set-cookie'][0], /SameSite=Strict/);
 assert.equal(registered.body.passwordHash, undefined);
 const user = await User.findOne({ email }); assert.notEqual(user.passwordHash, password); assert.equal(user.passwordHash.includes(password), false);
 await agent.post('/api/auth/register').send({ email: email.toUpperCase(), password }).expect(409);
 await agent.post('/api/auth/logout').expect(200); await agent.get('/api/me').expect(401);
 await request(app).get('/api/me').set('Cookie', registered.headers['set-cookie'][0].split(';')[0]).expect(401);
 await agent.post('/api/auth/login').send({ email, password: 'wrong-password' }).expect(401);
 await agent.post('/api/auth/login').send({ email, password }).expect(200);
 assert.equal((await agent.get('/api/me')).body.account.email, email);
 await Session.updateMany({ userId: user._id }, { expiresAt: new Date(0) }); await agent.get('/api/me').expect(401);
});
test('validation, authentication and origin protection', async () => {
 await request(app).get('/api/me').expect(401);
 await request(app).post('/api/registrations/green-weekend').expect(401);
 await request(app).post('/api/auth/register').set('Origin', 'https://untrusted.example').send({ email: 'x@example.com', password }).expect(403);
 await request(app).post('/api/auth/register').send({ email: { $ne: null }, password }).expect(400);
 await request(app).post('/api/auth/register').send({ email: 'x@example.com', password: 'short' }).expect(400);
 const a = await account();
 await a.put('/api/profile').send({ ...profile, skills: ['unknown'] }).expect(400);
 await a.post('/api/registrations/green-weekend').expect(400);
 await a.put('/api/profile').send({ ...profile, email: 'impersonation@example.com', admin: true }).expect(200);
 const me = (await a.get('/api/me')).body;
 assert.equal(me.profile.email, me.account.email); assert.equal(me.profile.admin, undefined);
 await a.post('/api/campaigns/unknown/views').expect(404);
});
test('full volunteer workflow persists and another account cannot alter it', async () => {
 const a = await volunteer(), b = await volunteer();
 await a.post('/api/registrations/green-weekend').expect(200);
 await a.post('/api/registrations/green-weekend').expect(200);
 await a.put('/api/registrations/green-weekend/tasks/0').send({ completed: true }).expect(200);
 await a.put('/api/registrations/green-weekend/tasks/99').send({ completed: true }).expect(400);
 await a.put('/api/registrations/green-weekend/tasks/1').send({ completed: 'yes' }).expect(400);
 await b.put('/api/registrations/green-weekend/tasks/0').send({ completed: false }).expect(404);
 await a.put('/api/registrations/green-weekend/attendance').send({ attended: true }).expect(200);
 const log = { hours: 1.5, note: 'Planting', requestId: randomUUID() };
 await a.post('/api/registrations/green-weekend/hours').send(log).expect(200);
 await a.post('/api/registrations/green-weekend/hours').send(log).expect(200);
 await a.post('/api/registrations/green-weekend/hours').send({ ...log, hours: 2 }).expect(409);
 for (const hours of [0, -1, 5, '1', 0.1]) await a.post('/api/registrations/green-weekend/hours').send({ hours, requestId: randomUUID() }).expect(400);
 await b.post('/api/registrations/green-weekend/hours').send({ hours: 1, requestId: randomUUID() }).expect(404);
 await a.post('/api/campaigns/green-weekend/views').expect(200);
 const persisted = (await request.agent(app).post('/api/auth/login').send({ email: (await a.get('/api/me')).body.account.email, password })).body;
 assert.equal(persisted.applications.length, 1); assert.deepEqual(persisted.applications[0].completed, [0]); assert.equal(persisted.applications[0].attended, true); assert.equal(persisted.logs.length, 1); assert.equal(persisted.views['green-weekend'], 1);
 const insights = (await a.get('/api/insights')).body;
 assert.equal(insights.totalHours, 1.5); assert.equal(insights.attendance, 1); assert.equal(insights.recommendations[0].score, 70);
 assert.equal((await b.get('/api/me')).body.logs.length, 0);
 await a.put('/api/registrations/green-weekend/attendance').send({ attended: false }).expect(200);
 await a.put('/api/registrations/green-weekend/tasks/0').send({ completed: false }).expect(200);
});
test('concurrent hour logging cannot exceed the allowance or lose task updates', async () => {
 const a = await volunteer(); await a.post('/api/registrations/digital-bridges').expect(200);
 const results = await Promise.all([1,2].map(() => a.post('/api/registrations/digital-bridges/hours').send({ hours: 1.5, requestId: randomUUID() })));
 assert.deepEqual(results.map(r => r.status).sort(), [200, 400]);
 await Promise.all([0,1].map(i => a.put(`/api/registrations/digital-bridges/tasks/${i}`).send({ completed: true }).expect(200)));
 const state = (await a.get('/api/me')).body;
 assert.equal(state.logs.reduce((sum, l) => sum + l.hours, 0), 1.5); assert.deepEqual(state.applications[0].completed.sort(), [0,1]);
});
test('last campaign place is reserved atomically and seed never resets capacity', async () => {
 await Campaign.updateOne({ _id: 'design-for-good' }, { remaining: 1 });
 const a = await volunteer(), b = await volunteer();
 const results = await Promise.all([a,b].map(agent => agent.post('/api/registrations/design-for-good')));
 assert.deepEqual(results.map(r => r.status).sort(), [200,409]);
 await seed(); assert.equal((await Campaign.findById('design-for-good')).remaining, 0);
 const campaigns = (await request(app).get('/api/campaigns')).body;
 assert.equal(campaigns.find(c => c.id === 'design-for-good').spots, 0);
});

test('simultaneous duplicate registrations and log retries are idempotent', async () => {
 const a = await volunteer();
 const before = (await Campaign.findById('community-kitchen')).remaining;
 await Promise.all([1,2,3].map(() => a.post('/api/registrations/community-kitchen').expect(200)));
 assert.equal((await Campaign.findById('community-kitchen')).remaining, before - 1);
 const log = { hours: 1, note: 'One contribution', requestId: randomUUID() };
 await Promise.all([1,2,3].map(() => a.post('/api/registrations/community-kitchen/hours').send(log).expect(200)));
 const me = (await a.get('/api/me')).body;
 assert.equal(me.applications.length, 1); assert.equal(me.logs.length, 1);
});
