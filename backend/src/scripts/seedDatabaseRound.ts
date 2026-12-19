import 'dotenv/config';
import mongoose from 'mongoose';
import { seedDatabaseRound } from '../databaseRound/services/seed.service';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  await mongoose.connect(uri);
  try {
    const result = await seedDatabaseRound(process.env.SEED_ADMIN_ID || 'admin-seed');
    console.log('[seed:database-round]', JSON.stringify(result, null, 2));
    if (result.failures.length) process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error('[seed:database-round] failed:', err?.message || err);
  process.exit(1);
});
