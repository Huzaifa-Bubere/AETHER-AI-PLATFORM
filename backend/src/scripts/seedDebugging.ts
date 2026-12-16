import 'dotenv/config';
import mongoose from 'mongoose';
import { seedDebuggingProblems } from '../debugging/services/seed.service';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(uri);
  try {
    const result = await seedDebuggingProblems();
    // eslint-disable-next-line no-console
    console.log('[seed:debugging]', JSON.stringify(result, null, 2));
    if (result.failed > 0) process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

main().catch(err => {
  // eslint-disable-next-line no-console
  console.error('[seed:debugging] failed:', err?.message || err);
  process.exit(1);
});
