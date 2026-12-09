import { createHash } from 'node:crypto';
import { AuthLimit } from '../models/index.js';

// Fixed windows shared by every serverless instance. TTL removes old counters.
export class MongoRateLimitStore {
 init(options) { this.windowMs = options.windowMs; }
 bucket(key) {
  const start = Math.floor(Date.now() / this.windowMs) * this.windowMs;
  return { id: `${createHash('sha256').update(key).digest('hex')}:${start}`, resetTime: new Date(start + this.windowMs) };
 }
 async increment(key) {
  const { id, resetTime } = this.bucket(key);
  const update = { $inc: { hits: 1 }, $setOnInsert: { expiresAt: resetTime } };
  let doc;
  try { doc = await AuthLimit.findOneAndUpdate({ _id: id }, update, { upsert: true, returnDocument: 'after' }); }
  catch (error) {
   if (error.code !== 11000) throw error;
   doc = await AuthLimit.findOneAndUpdate({ _id: id }, { $inc: { hits: 1 } }, { returnDocument: 'after' });
  }
  return { totalHits: doc.hits, resetTime: doc.expiresAt };
 }
 async decrement(key) { await AuthLimit.updateOne({ _id: this.bucket(key).id, hits: { $gt: 0 } }, { $inc: { hits: -1 } }); }
 async resetKey(key) { await AuthLimit.deleteOne({ _id: this.bucket(key).id }); }
}
