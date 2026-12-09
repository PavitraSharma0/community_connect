import mongoose from 'mongoose';
import { seed } from './seed.js';

// Reuse both the connection and in-flight initialization on warm function instances.
let initialization;
export function connectDatabase(uri = process.env.MONGODB_URI) {
 if (!uri) return Promise.reject(new Error('MONGODB_URI is not configured.'));
 if (!initialization || mongoose.connection.readyState === 0) {
  initialization = (async () => {
   await mongoose.connect(uri, { maxPoolSize: 5, minPoolSize: 0, serverSelectionTimeoutMS: 10000, connectTimeoutMS: 10000, bufferCommands: false });
   await seed();
   return mongoose.connection;
  })().catch(error => { initialization = undefined; throw error; });
 }
 return initialization;
}
