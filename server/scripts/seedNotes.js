/**
 * Notes-store seed (safe to run repeatedly; never overwrites values an admin has edited).
 *
 *   npm run seed:notes          (from server/)
 *
 * Seeds:
 *  1. An admin User, only if NO admin exists yet (uses ADMIN_NAME / ADMIN_MOBILE / ADMIN_EMAIL / ADMIN_PASSWORD).
 *     Unlike `npm run seed`, this does not touch courses.
 *  2. Default subjects.
 *  3. Settings: both class prices = 0 (checkout stays closed until the admin sets a price),
 *     WhatsApp number, QR image path (existing /notes/cbsemaths/payment-qr.jpeg).
 *  4. Migration of the existing Class 10 Maths content (Real Numbers, Polynomials; CBSE + Matriculation)
 *     as DRAFT notes (isPublished=false) that reuse the existing cover images. Upload each PDF from
 *     /admin/notes/class-10 and publish.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const User = require('../models/User');
const Note = require('../models/Note');
const NoteSubject = require('../models/NoteSubject');
const NotesSettings = require('../models/NotesSettings');
const { slugify } = require('../utils/notesHelpers');

const SUBJECTS = [
  'Maths', 'Science', 'Social Science', 'English', 'Tamil', 'Hindi',
  'Physics', 'Chemistry', 'Biology', 'Accountancy', 'Commerce', 'Economics', 'Computer Science',
];

// Values found in the existing site (NotesHub / CbseMathsNotes). Only used on first insert.
const SEED_DEFAULTS = {
  whatsappNumber: process.env.NOTES_WHATSAPP_NUMBER || '919047758389',
  upiId: process.env.NOTES_UPI_ID || '',
  payeeName: process.env.NOTES_UPI_PAYEE || '',
  qrImageUrl: '/notes/cbsemaths/payment-qr.jpeg',
  supportText: 'Need help with payment or access? Message us on WhatsApp.',
  verificationHours: 24,
};

const LEGACY_NOTES = [
  { title: 'AI Mathematics: Real Numbers', edition: 'cbse', coverUrl: '/notes/cbsemaths/cbse-cover.jpeg', description: 'Mind map, key formulae, NCERT examples and exercise practice for Real Numbers.' },
  { title: 'AI Mathematics: Polynomials', edition: 'cbse', coverUrl: '/notes/cbsemaths/cbse-cover.jpeg', description: 'Mind map, key formulae, NCERT examples and exercise practice for Polynomials.' },
  { title: 'AI Mathematics: Real Numbers', edition: 'matric', coverUrl: '/notes/cbsemaths/matriculation-cover.jpeg', description: 'Mind map, worked examples and solved exercises for Real Numbers.' },
  { title: 'AI Mathematics: Polynomials', edition: 'matric', coverUrl: '/notes/cbsemaths/matriculation-cover.jpeg', description: 'Mind map, worked examples and solved exercises for Polynomials.' },
];

const ensureAdmin = async (log) => {
  if (await User.exists({ role: 'admin' })) return log('Admin: already exists, skipped');
  const { ADMIN_MOBILE, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_MOBILE || !ADMIN_PASSWORD) return log('Admin: no admin exists and ADMIN_MOBILE / ADMIN_PASSWORD are not set, skipped');
  await User.create({
    name: process.env.ADMIN_NAME || 'Super Admin',
    mobile: ADMIN_MOBILE,
    email: process.env.ADMIN_EMAIL || undefined,
    password: ADMIN_PASSWORD,
    role: 'admin',
    institutionName: 'No.1 Vettri Academy',
  });
  return log('Admin: created');
};

const seedNotes = async ({ log = console.log } = {}) => {
  await ensureAdmin(log);

  for (const name of SUBJECTS) {
    await NoteSubject.updateOne({ slug: slugify(name) }, { $setOnInsert: { name, slug: slugify(name) } }, { upsert: true });
  }
  log(`Subjects: ${SUBJECTS.length} ensured`);

  await NotesSettings.updateOne(
    { key: 'default' },
    { $setOnInsert: { key: 'default', prices: { class10: 0, class12: 0 }, ...SEED_DEFAULTS } },
    { upsert: true },
  );
  log('Settings: defaults ensured (class prices 0 = checkout closed until set by admin)');

  let created = 0;
  for (const [index, legacy] of LEGACY_NOTES.entries()) {
    const result = await Note.updateOne(
      { classLevel: 10, title: legacy.title, edition: legacy.edition },
      {
        $setOnInsert: {
          classLevel: 10, subject: 'Maths', isPublished: false, isSample: false, order: index + 1, ...legacy,
        },
      },
      { upsert: true },
    );
    if (result.upsertedCount) created += 1;
  }
  log(`Notes: ${created} legacy Class 10 Maths draft(s) created (${LEGACY_NOTES.length - created} already existed). Upload PDFs at /admin/notes/class-10 to publish.`);
};

module.exports = { seedNotes, SEED_DEFAULTS, LEGACY_NOTES, SUBJECTS };

if (require.main === module) {
  mongoose.connect(process.env.MONGO_URI)
    .then(() => seedNotes())
    .then(() => mongoose.disconnect())
    .catch((error) => { console.error('Seed failed:', error.message); process.exit(1); });
}
