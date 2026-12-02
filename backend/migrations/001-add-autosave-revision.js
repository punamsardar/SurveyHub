import 'dotenv/config';
import mongoose from 'mongoose';

if (!process.env.MONGODB_URI) {
  throw new Error('MONGODB_URI must be configured before running this migration');
}

try {
  await mongoose.connect(process.env.MONGODB_URI);
  const result = await mongoose.connection.db.collection('surveys').updateMany(
    { autosaveRevision: { $exists: false } },
    { $set: { autosaveRevision: 0, lastAutosaveRequestId: '' } }
  );
  console.log(`Initialized autosave revisions on ${result.modifiedCount} surveys`);
} finally {
  await mongoose.disconnect();
}
