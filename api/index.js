import { createVercelApp } from '../server/adapters/vercel.js';

let handler;
try {
  handler = createVercelApp();
} catch (error) {
  console.error('Vercel app initialization failed (falling back to Vercel URLs):', error?.message || error);
  handler = createVercelApp({ env: { ...process.env, APP_ORIGIN: undefined } });
}

// Vercel invokes the exported app; no listening port or local filesystem writes.
export default handler;
