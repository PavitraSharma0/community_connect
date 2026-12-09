import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import { randomBytes, scrypt, timingSafeEqual, createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { User, Session, Campaign, SiteContent } from './models/index.js';
import { causes, skills, availability, recommendation, defaultSiteContent } from '../shared/logic.js';
const deriveKey = promisify(scrypt);
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const hash = token => createHash('sha256').update(token).digest('hex');
const snapshot = u => ({ account: { email: u.email, role: u.role || 'volunteer' }, profile: u.profile, applications: u.applications, logs: u.logs, views: u.views });
const text = (v, max, required = true) => { if (typeof v !== 'string' || v.length > max || (required && !v.trim())) fail(400, 'Invalid or missing text field.'); return v.trim(); };
function credentials(body) {
 const email = text(body.email, 120).toLowerCase();
 if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
 if (typeof body.password !== 'string' || body.password.length < 10 || body.password.length > 128) fail(400, 'Use a password between 10 and 128 characters.');
 return { email, password: body.password };
}
function profile(body, email) {
 const result = { name: text(body.name, 80), city: text(body.city, 80), bio: text(body.bio ?? '', 400, false), email };
 for (const [key, allowed] of Object.entries({ interests: causes, skills, availability })) {
  const values = body[key];
  if (!Array.isArray(values) || !values.length || values.length > allowed.length || values.some(v => !allowed.includes(v))) fail(400, `Choose valid ${key}.`);
  result[key] = [...new Set(values)];
 }
 return result;
}
export function createApp({ origin = 'http://localhost:5173', production = false, serveStatic = production, trustProxy = false, authStore } = {}) {
 const app = express();
 app.disable('x-powered-by');
 app.set('trust proxy', trustProxy);
 const origins = Array.isArray(origin) ? origin : [origin];
 app.use(helmet({ contentSecurityPolicy: production ? undefined : false }));
 app.use(express.json({ limit: '16kb' }), cookieParser());
 app.use((req, res, next) => { req.body ??= {}; next(); });
 app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('origin') && !origins.includes(req.get('origin'))) return res.status(403).json({ error: 'Origin not allowed.' });
  next();
 });
 const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: production, path: '/', maxAge: 7 * 86400000 };
 const authLimit = rateLimit({ ...(authStore ? { store: authStore } : {}), windowMs: 15 * 60000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many attempts. Try again later.' } });
 async function startSession(req, res, user) {
  if (req.cookies.cc_session) await Session.deleteOne({ tokenHash: hash(req.cookies.cc_session) });
  const token = randomBytes(32).toString('hex');
  await Session.create({ tokenHash: hash(token), userId: user._id, expiresAt: new Date(Date.now() + cookieOptions.maxAge) });
  res.cookie('cc_session', token, cookieOptions).json(snapshot(user));
 }
 app.post('/api/auth/register', authLimit, async (req, res) => {
  const { email, password } = credentials(req.body);
  const salt = randomBytes(16).toString('hex');
  const user = await User.create({ email, passwordHash: `${salt}:${(await deriveKey(password, salt, 64)).toString('hex')}` });
  res.status(201); await startSession(req, res, user);
 });
 app.post('/api/auth/login', authLimit, async (req, res) => {
  const { email, password } = credentials(req.body);
  const user = await User.findOne({ email });
  const [salt, digest] = user?.passwordHash.split(':') || ['unregistered-account-salt', '00'.repeat(64)];
  const matches = timingSafeEqual(Buffer.from(digest, 'hex'), await deriveKey(password, salt, 64));
  if (!user || !matches) fail(401, 'Email or password is incorrect.');
  await startSession(req, res, user);
 });
 app.post('/api/auth/logout', async (req, res) => {
  if (req.cookies.cc_session) await Session.deleteOne({ tokenHash: hash(req.cookies.cc_session) });
  res.clearCookie('cc_session', cookieOptions).json({ ok: true });
 });
 app.get('/api/health', (req, res) => res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({ ok: mongoose.connection.readyState === 1 }));
 app.get('/api/campaigns', async (req, res) => res.json(await listCampaigns()));
 async function communityInsights(campaigns) {
  const users = await User.find({ profile: { $ne: null } }).lean();
  const byId = Object.fromEntries(campaigns.map(c => [c.id, c]));
  const skillCounts = Object.fromEntries(skills.map(s => [s, 0]));
  const causeCounts = Object.fromEntries(causes.map(c => [c, 0]));
  const viewCounts = {};
  let totalHours = 0, campaignsJoined = 0, inPerson = 0, remote = 0;
  for (const u of users) {
   for (const s of u.profile?.skills || []) if (s in skillCounts) skillCounts[s] += 1;
   for (const c of u.profile?.interests || []) if (c in causeCounts) causeCounts[c] += 1;
   for (const [id, count] of Object.entries(u.views || {})) if (byId[id]) viewCounts[id] = (viewCounts[id] || 0) + Number(count || 0);
   for (const a of u.applications || []) {
    campaignsJoined += 1;
    if (byId[a.id]?.mode === 'Remote') remote += 1; else inPerson += 1;
   }
   for (const l of u.logs || []) totalHours += Number(l.hours || 0);
  }
  const totalVolunteers = users.length;
  const popularSkills = Object.entries(skillCounts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => [k, totalVolunteers ? Math.round((n / totalVolunteers) * 100) : 0]);
  const topCauses = Object.entries(causeCounts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const topViewed = Object.entries(viewCounts).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([id, views]) => ({ id, title: byId[id].title, cause: byId[id].cause, views }));
  return { totalVolunteers, popularSkills, topCauses, topViewed, participation: { campaignsJoined, totalHours, inPerson, remote } };
 }
 app.get('/api/insights/community', async (req, res) => res.json(await communityInsights(await listCampaigns())));
 app.get('/api/content', async (req, res) => {
  const doc = await SiteContent.findById('main').lean();
  res.json({ ...defaultSiteContent, ...(doc?.data || {}) });
 });
 app.use('/api', async (req, res, next) => {
  const session = req.cookies.cc_session && await Session.findOne({ tokenHash: hash(req.cookies.cc_session), expiresAt: { $gt: new Date() } });
  if (!session) fail(401, 'Please sign in to continue.');
  const user = await User.findById(session.userId);
  if (!user) fail(401, 'Please sign in to continue.');
  req.user = user; next();
 });
 async function mutate(req, res, fn) {
  let result;
  await mongoose.connection.transaction(async session => {
   const user = await User.findById(req.user._id).session(session);
   await fn(user, session);
   for (const field of ['profile', 'applications', 'logs', 'views']) user.markModified(field);
   await user.save({ session }); result = snapshot(user);
  });
  res.json(result);
 }
 app.get('/api/me', (req, res) => res.json(snapshot(req.user)));
 app.put('/api/profile', (req, res) => mutate(req, res, u => { u.profile = profile(req.body, u.email); }));
 app.post('/api/campaigns/:id/views', (req, res) => mutate(req, res, async (u, session) => {
  await getCampaign(req.params.id, session); u.views[req.params.id] = Math.min(100000, (u.views[req.params.id] || 0) + 1);
 }));
 app.post('/api/registrations/:id', (req, res) => mutate(req, res, async (u, session) => {
  if (!u.profile) fail(400, 'Complete your volunteer profile first.');
  const c = await getCampaign(req.params.id, session);
  if (u.applications.some(a => a.id === c._id)) return;
  const reserved = await Campaign.updateOne({ _id: c._id, remaining: { $gt: 0 } }, { $inc: { remaining: -1, registrations: 1 } }, { session });
  if (!reserved.modifiedCount) fail(409, 'This campaign is full.');
  u.applications.push({ id: c._id, attended: false, completed: [], appliedAt: new Date().toISOString() });
 }));
 app.put('/api/registrations/:id/tasks/:index', (req, res) => mutate(req, res, async (u, session) => {
  const c = await getCampaign(req.params.id, session), a = registration(u, c._id), index = Number(req.params.index);
  if (!/^\d+$/.test(req.params.index) || !Number.isInteger(index) || index < 0 || index >= c.data.tasks.length || typeof req.body.completed !== 'boolean') fail(400, 'Invalid task update.');
  a.completed = req.body.completed ? [...new Set([...a.completed, index])] : a.completed.filter(i => i !== index);
 }));
 app.put('/api/registrations/:id/attendance', (req, res) => mutate(req, res, u => {
  const a = registration(u, req.params.id);
  if (typeof req.body.attended !== 'boolean') fail(400, 'Attendance must be true or false.');
  a.attended = req.body.attended; a.attendedAt = a.attended ? new Date().toISOString() : null;
 }));
 app.post('/api/registrations/:id/hours', (req, res) => mutate(req, res, async (u, session) => {
  const c = await getCampaign(req.params.id, session); registration(u, c._id);
  const { hours, requestId } = req.body;
  const note = text(req.body.note ?? '', 500, false);
  if (typeof requestId !== 'string' || !/^[\w-]{16,80}$/.test(requestId)) fail(400, 'A valid requestId is required.');
  const previous = u.logs.find(l => l.id === requestId);
  if (previous) { if (previous.campaignId !== c._id || previous.hours !== hours || previous.note !== note) fail(409, 'requestId was already used for another entry.'); return; }
  const used = u.logs.filter(l => l.campaignId === c._id).reduce((sum, l) => sum + l.hours, 0);
  if (typeof hours !== 'number' || !Number.isFinite(hours) || hours <= 0 || hours % 0.25 !== 0 || used + hours > c.data.hours) fail(400, 'Hours must be positive quarter-hours within the campaign allowance.');
  u.logs.push({ id: requestId || randomUUID(), campaignId: c._id, hours, note, date: new Date().toISOString() });
 }));
 app.get('/api/insights', async (req, res) => {
  const campaigns = await listCampaigns(), u = req.user;
  res.json({ recommendations: campaigns.map(c => ({ ...c, ...recommendation(c, u.profile, u.views) })).sort((a, b) => b.score - a.score), totalHours: u.logs.reduce((sum, l) => sum + l.hours, 0), campaignsJoined: u.applications.length, attendance: u.applications.filter(a => a.attended).length, community: await communityInsights(campaigns) });
 });
 const requireAdmin = (req, res, next) => { if (req.user?.role !== 'admin') fail(403, 'Admin access required.'); next(); };
 const colorMap = { Environment: 'green', Education: 'peach', 'Hunger relief': 'gold', 'Health & wellbeing': 'blue', 'Community development': 'pink' };
 function validateCampaignBody(body, existingId) {
  const title = text(body.title, 120);
  const cause = text(body.cause, 60);
  if (!causes.includes(cause)) fail(400, 'Choose a valid cause.');
  const location = text(body.location, 80);
  const venue = text(body.venue, 120);
  const date = text(body.date, 20);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, 'Use YYYY-MM-DD date format.');
  const time = text(body.time, 60);
  const hours = Number(body.hours);
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24) fail(400, 'Hours must be between 0.25 and 24.');
  const mode = body.mode === 'Remote' ? 'Remote' : 'In person';
  const spots = Number(body.spots);
  if (!Number.isInteger(spots) || spots < 0 || spots > 1000) fail(400, 'Spots must be a whole number.');
  const description = text(body.description, 1000);
  const impact = text(body.impact, 160);
  const campaignSkills = Array.isArray(body.skills) ? body.skills.filter(s => skills.includes(s)) : [];
  if (!campaignSkills.length) fail(400, 'Select at least one skill.');
  const tasks = Array.isArray(body.tasks) ? body.tasks.map(t => String(t || '').trim()).filter(Boolean).slice(0, 6) : [];
  if (!tasks.length) fail(400, 'Provide at least one task.');
  const id = existingId || text(body.id || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), 60);
  if (!/^[a-z0-9-]+$/.test(id)) fail(400, 'Campaign ID must use lowercase letters, numbers, and hyphens.');
  return { id, title, cause, location, venue, date, time, hours, mode, spots, joined: Number(body.joined) || 0, skills: [...new Set(campaignSkills)], color: body.color || colorMap[cause] || 'green', description, tasks, impact };
 }
 app.put('/api/admin/content', requireAdmin, async (req, res) => {
  const next = {};
  for (const [k, def] of Object.entries(defaultSiteContent)) {
   const val = req.body?.[k];
   next[k] = typeof val === 'string' && val.trim() ? text(val, 1000) : def;
  }
  await SiteContent.findByIdAndUpdate('main', { data: next }, { upsert: true });
  res.json(next);
 });
 app.post('/api/admin/campaigns', requireAdmin, async (req, res) => {
  const data = validateCampaignBody(req.body);
  if (await Campaign.findById(data.id)) fail(409, 'A campaign with this ID already exists.');
  await Campaign.create({ _id: data.id, data, remaining: data.spots, registrations: 0 });
  res.status(201).json(await listCampaigns());
 });
 app.put('/api/admin/campaigns/:id', requireAdmin, async (req, res) => {
  const c = await Campaign.findById(req.params.id);
  if (!c) fail(404, 'Campaign not found.');
  const data = validateCampaignBody(req.body, c._id);
  data.joined = c.data.joined || 0;
  c.data = data;
  c.remaining = data.spots;
  c.markModified('data');
  await c.save();
  res.json(await listCampaigns());
 });
 app.delete('/api/admin/campaigns/:id', requireAdmin, async (req, res) => {
  const deleted = await Campaign.findByIdAndDelete(req.params.id);
  if (!deleted) fail(404, 'Campaign not found.');
  res.json(await listCampaigns());
 });
 app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));
 if (serveStatic) app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url))));
 app.use((err, req, res, next) => {
  const status = err.code === 11000 ? 409 : err.status || (err.name === 'ValidationError' ? 400 : 500);
  if (status >= 500) console.error(err);
  res.status(status).json({ error: err.code === 11000 ? 'An account with that email already exists.' : status >= 500 ? 'Unable to save right now. Please try again.' : err.message });
 });
 return app;
}
async function listCampaigns() { return (await Campaign.find().sort({ 'data.date': 1 })).map(c => ({ ...c.data, spots: c.remaining, joined: c.data.joined + c.registrations })); }
async function getCampaign(id, session) { const c = await Campaign.findById(id).session(session); if (!c) fail(404, 'Campaign not found.'); return c; }
function registration(u, id) { const a = u.applications.find(a => a.id === id); if (!a) fail(404, 'Registration not found.'); return a; }
