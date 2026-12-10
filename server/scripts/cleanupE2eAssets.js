/**
 * Deletes everything under the Cloudinary test prefix `vettri/_e2e` (and nothing else).
 * Use after manual / browser testing that ran with NOTES_STORAGE_ROOT=vettri/_e2e.
 *
 *   node scripts/cleanupE2eAssets.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const cloudinary = require('../config/cloudinary');

const PREFIX = 'vettri/_e2e';

(async () => {
  let removed = 0;
  for (const [resource_type, type] of [['raw', 'authenticated'], ['image', 'authenticated'], ['image', 'upload'], ['raw', 'upload']]) {
    const list = await cloudinary.api.resources({ resource_type, type, prefix: PREFIX, max_results: 100 });
    for (const asset of list.resources) {
      if (!asset.public_id.startsWith(`${PREFIX}/`)) continue; // never touch anything outside the test prefix
      await cloudinary.uploader.destroy(asset.public_id, { resource_type, type, invalidate: true });
      removed += 1;
      console.log('deleted', resource_type, type, asset.public_id);
    }
  }
  console.log(`Removed ${removed} test asset(s) under ${PREFIX}/`);
})().catch((error) => { console.error(error.message); process.exit(1); });
