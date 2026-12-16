import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { seedSystemDesign } from '../systemDesign/services/seed.service';

dotenv.config();

async function main() {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://localhost:27017/aether';
  await mongoose.connect(uri);
  const result = await seedSystemDesign(null);
  // eslint-disable-next-line no-console
  console.log('System Design seed complete:', JSON.stringify(result));
  await mongoose.disconnect();
}

main().catch((error) => {
  // eslint-disable-next-line no-console
  console.error('System Design seed failed:', error);
  process.exit(1);
});
