import { createVercelApp } from '../server/adapters/vercel.js';

let handler;
try {
  handler = createVercelApp();
} catch (error) {
  console.error('Vercel app initialization failed:', error?.message || error);
  handler = (req, res) => {
    res.status(500).json({ error: error?.message || 'Serverless initialization failed.' });
  };
}

// Vercel invokes the exported app; no listening port or local filesystem writes.
export default handler;
