import { createVercelApp } from '../server/adapters/vercel.js';

// Vercel invokes the exported app; no listening port or local filesystem writes.
export default createVercelApp();
