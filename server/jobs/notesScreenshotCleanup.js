const cron = require('node-cron');
const { purgeExpiredScreenshots } = require('../services/notesCleanupService');
const { warnDev } = require('../utils/logger');

let running = false;

// Daily at 03:30 server time.
const startNotesScreenshotCleanupJob = () => cron.schedule('30 3 * * *', async () => {
  if (running) return;
  running = true;
  try { await purgeExpiredScreenshots(); } catch (error) { warnDev('[NotesCleanup] run failed:', error.message); } finally { running = false; }
});

module.exports = { startNotesScreenshotCleanupJob };