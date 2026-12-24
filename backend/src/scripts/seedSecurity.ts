import 'dotenv/config';
import mongoose from 'mongoose';
import { seedSecurity } from '../security/services/seed.service';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(uri);
  try {
    const result = await seedSecurity(process.env.SEED_ADMIN_ID || 'admin-seed');
    console.log('[seed:security]', JSON.stringify(result, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('[seed:security] failed:', err?.message || err);
  process.exit(1);
});
