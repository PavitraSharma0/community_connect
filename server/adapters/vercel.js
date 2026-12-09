import express from 'express';
import { createApp } from '../app.js';
import { connectDatabase } from '../config/database.js';
import { MongoRateLimitStore } from '../middleware/rate-limit-store.js';

export function deploymentOrigins(env) {
 const values = [env.APP_ORIGIN, env.VERCEL_URL && `https://${env.VERCEL_URL}`, env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`].filter(Boolean);
 return [...new Set(values.map(value => {
  const url = new URL(value);
  if (url.protocol !== 'https:') throw new Error('Deployment origins must use HTTPS.');
  return url.origin;
 }))];
}

export function createVercelApp({ env = process.env, connect = connectDatabase } = {}) {
 const app = express();
 app.disable('x-powered-by');
 app.use(async (req, res, next) => {
  try { await connect(); next(); }
  catch {
   // Do not print the connection string or database credentials into logs/responses.
   console.error('Database initialization failed. Check MONGODB_URI and Atlas network access.');
   res.set('Cache-Control', 'no-store').status(503).json({ error: 'Database is temporarily unavailable. Please try again shortly.' });
  }
 });
 app.use(createApp({
  origin: deploymentOrigins(env), production: true, serveStatic: false,
  trustProxy: 1, authStore: new MongoRateLimitStore()
 }));
 return app;
}
