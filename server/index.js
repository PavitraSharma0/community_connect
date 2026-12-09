import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDatabase } from './config/database.js';
const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('Set MONGODB_URI in .env (see .env.example).');
await connectDatabase(uri);
const server = createApp({ origin: process.env.APP_ORIGIN || 'http://localhost:5173', production: process.env.NODE_ENV === 'production' }).listen(process.env.PORT || 3001, () => console.log('Community Connect API listening on port', process.env.PORT || 3001));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(async () => { await mongoose.disconnect(); process.exit(0); }));
