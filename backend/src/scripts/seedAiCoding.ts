import 'dotenv/config';
import mongoose from 'mongoose';
import { seedAiCoding } from '../aiCoding/services/seed.service';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(uri);
  try {
    const result = await seedAiCoding(process.env.SEED_ADMIN_ID || 'admin-seed');
    console.log('[seed:ai-coding]', JSON.stringify(result, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('[seed:ai-coding] failed:', err?.message || err);
  process.exit(1);
});
