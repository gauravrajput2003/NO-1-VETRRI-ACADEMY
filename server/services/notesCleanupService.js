const NoteOrder = require('../models/NoteOrder');
const storage = require('./notesStorage');
const { logDev, warnDev } = require('../utils/logger');

/**
 * Deletes payment screenshots whose retention date has passed (90 days after approval/rejection).
 * The order row stays; only the file is removed and screenshot.deletedAt is stamped.
 */
const purgeExpiredScreenshots = async ({ now = new Date(), batchSize = 100 } = {}) => {
  const due = await NoteOrder.find({
    status: { $in: ['APPROVED', 'REJECTED'] },
    screenshotDeleteAfter: { $lte: now },
    'screenshot.publicId': { $ne: '' },
  }).limit(batchSize);

  let deleted = 0;
  let failed = 0;
  for (const order of due) {
    const ok = await storage.remove(order.screenshot);
    if (!ok) { failed += 1; continue; }
    order.screenshot.publicId = '';
    order.screenshot.bytes = 0;
    order.screenshot.deletedAt = now;
    await order.save();
    deleted += 1;
  }
  if (deleted || failed) logDev(`[NotesCleanup] screenshots deleted=${deleted} failed=${failed}`);
  if (failed) warnDev('[NotesCleanup] some screenshots could not be deleted; they will be retried on the next run');
  return { checked: due.length, deleted, failed };
};

module.exports = { purgeExpiredScreenshots };