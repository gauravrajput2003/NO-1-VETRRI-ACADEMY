/**
 * One-off / cron-from-outside version of the nightly job:
 *   node scripts/cleanupNoteScreenshots.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const { purgeExpiredScreenshots } = require('../services/notesCleanupService');

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  const result = await purgeExpiredScreenshots();
  console.log('Screenshot cleanup:', result);
  await mongoose.disconnect();
})().catch((error) => { console.error(error.message); process.exit(1); });