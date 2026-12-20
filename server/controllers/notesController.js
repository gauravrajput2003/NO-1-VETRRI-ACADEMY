const Note = require('../models/Note');
const NoteStudent = require('../models/NoteStudent');
const NoteAccess = require('../models/NoteAccess');
const NoteOrder = require('../models/NoteOrder');
const NoteCounter = require('../models/NoteCounter');
const storage = require('../services/notesStorage');
const { getSettings, resolveWhatsapp, getPrice, buildUpiLink } = require('../services/notesSettingsService');
const { signNoteToken } = require('../utils/notesToken');
const { errorCrit } = require('../utils/logger');
const { normalizePhone, accessCoversNote, maxPdfMb, priceKey } = require('../utils/notesHelpers');

const SIGNED_URL_SECONDS = 600; // ~10 minutes
const asClass = (value) => (Number(value) === 10 || Number(value) === 12 ? Number(value) : null);
const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });
const serverError = (res, where, error) => {
  errorCrit(`[Notes] ${where}:`, error.message);
  return fail(res, error.status || 500, error.status && error.status < 500 ? error.message : 'Something went wrong. Please try again.');
};

// Metadata only. Never the storage id, never a URL to the PDF.
const publicNote = (note, unlocked = false) => ({
  id: String(note._id),
  title: note.title,
  classLevel: note.classLevel,
  subject: note.subject,
  edition: note.edition,
  description: note.description,
  pageCount: note.pageCount,
  fileSize: note.fileSize,
  coverUrl: note.coverUrl,
  isSample: note.isSample,
  unlocked: Boolean(note.isSample || unlocked),
});

const activeAccessFor = (studentId) => (studentId ? NoteAccess.find({ student: studentId, revokedAt: null }).lean() : []);

// ── Public ────────────────────────────────────────────────────────────────────
const listNotes = async (req, res) => {
  try {
    const classLevel = asClass(req.query.classLevel);
    const filter = { isPublished: true };
    if (classLevel) filter.classLevel = classLevel;
    const notes = await Note.find(filter)
      .select('-cloudinaryPublicId -storageProvider -resourceType -originalFilename -uploadedBy -coverPublicId -coverBytes')
      .sort({ order: 1, createdAt: 1 })
      .lean();
    const access = await activeAccessFor(req.noteStudent?._id);
    const subjects = {};
    for (const note of notes) subjects[note.subject] = (subjects[note.subject] || 0) + 1;
    res.json({
      success: true,
      notes: notes.map((note) => publicNote(note, access.some((a) => accessCoversNote(a, note)))),
      subjects: Object.entries(subjects).map(([name, count]) => ({ name, count })),
    });
  } catch (error) { serverError(res, 'listNotes', error); }
};

// No price, UPI, or QR here: those are revealed only inside authenticated checkout.
const getPublicSettings = async (req, res) => {
  try {
    const settings = await getSettings();
    res.json({
      success: true,
      settings: {
        whatsappNumber: resolveWhatsapp(settings),
        supportText: settings.supportText,
        verificationHours: settings.verificationHours,
        verificationTime: settings.verificationTime || '',
        guaranteeText: settings.guaranteeText || '',
        maxPdfMb: maxPdfMb(),
        // Whether checkout is open for a class (a flag, not the amount).
        checkoutOpen: { 10: getPrice(settings, 10) > 0, 12: getPrice(settings, 12) > 0 },
      },
    });
  } catch (error) { serverError(res, 'getPublicSettings', error); }
};

// ── Student auth ──────────────────────────────────────────────────────────────
const validPassword = (value) => typeof value === 'string' && value.length >= 6 && value.length <= 72;

const registerStudent = async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const phone = normalizePhone(req.body.phone);
    const email = String(req.body.email || '').trim().toLowerCase();
    if (name.length < 2 || name.length > 80) return fail(res, 400, 'Please enter your name.');
    if (!phone) return fail(res, 400, 'Please enter a 10-digit mobile number.');
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(res, 400, 'Please enter a correct email, or leave it empty.');
    if (!validPassword(req.body.password)) return fail(res, 400, 'Password must be at least 6 characters.');
    if (await NoteStudent.exists({ phone })) {
      return fail(res, 409, 'This number already has an account. Please log in instead.', { code: 'PHONE_EXISTS' });
    }
    const student = await NoteStudent.create({ name, phone, email, password: req.body.password });
    res.status(201).json({ success: true, token: signNoteToken(student), student: student.toPublic() });
  } catch (error) {
    if (error.code === 11000) return fail(res, 409, 'This number already has an account. Please log in instead.', { code: 'PHONE_EXISTS' });
    serverError(res, 'registerStudent', error);
  }
};

const loginStudent = async (req, res) => {
  try {
    const phone = normalizePhone(req.body.phone);
    const password = req.body.password;
    if (!phone || typeof password !== 'string' || !password) return fail(res, 400, 'Please enter your mobile number and password.');
    const student = await NoteStudent.findOne({ phone }).select('+password');
    // One message for both cases so the endpoint cannot be used to discover registered numbers.
    if (!student || !(await student.matchPassword(password))) return fail(res, 400, 'The mobile number or password is wrong.', { code: 'INVALID_CREDENTIALS' });
    if (!student.isActive) return fail(res, 403, 'This account is closed. Please contact the academy.');
    student.lastLoginAt = new Date();
    await student.save();
    res.json({ success: true, token: signNoteToken(student), student: student.toPublic() });
  } catch (error) { serverError(res, 'loginStudent', error); }
};

const getMyProfile = async (req, res) => res.json({ success: true, student: req.noteStudent.toPublic() });

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!validPassword(newPassword)) return fail(res, 400, 'The new password must have at least 6 characters.');
    const student = await NoteStudent.findById(req.noteStudent._id).select('+password');
    if (typeof currentPassword !== 'string' || !(await student.matchPassword(currentPassword))) {
      return fail(res, 400, 'The current password is wrong.');
    }
    if (currentPassword === newPassword) return fail(res, 400, 'Please choose a different password.');
    student.password = newPassword;
    student.mustChangePassword = false;
    student.tokenVersion = (student.tokenVersion || 0) + 1; // signs out other devices
    await student.save();
    res.json({ success: true, message: 'Password updated.', token: signNoteToken(student), student: student.toPublic() });
  } catch (error) { serverError(res, 'changePassword', error); }
};

// ── Checkout (authenticated) ──────────────────────────────────────────────────
// The only place the amount, UPI ID and QR are revealed.
const getCheckoutInfo = async (req, res) => {
  try {
    const classLevel = asClass(req.query.classLevel);
    if (!classLevel) return fail(res, 400, 'Choose Class 10 or Class 12.');
    const settings = await getSettings();
    const whatsappNumber = resolveWhatsapp(settings);
    const amount = getPrice(settings, classLevel);
    if (amount <= 0) {
      return res.json({
        success: true,
        priceSet: false,
        message: 'Message us on WhatsApp for the price.',
        whatsappNumber,
      });
    }
    const [pending, access] = await Promise.all([
      NoteOrder.findOne({ student: req.noteStudent._id, classLevel, status: 'PENDING' }).select('orderId').lean(),
      activeAccessFor(req.noteStudent._id),
    ]);
    res.json({
      success: true,
      priceSet: true,
      classLevel,
      amount,
      currency: 'INR',
      upiId: settings.upiId,
      payeeName: settings.payeeName,
      qrImageUrl: settings.qrImageUrl,
      upiLink: buildUpiLink(settings, amount),
      whatsappNumber,
      verificationHours: settings.verificationHours,
      pendingOrderId: pending?.orderId || null,
      ownedEditions: access.filter((a) => a.classLevel === classLevel).map((a) => a.edition),
    });
  } catch (error) { serverError(res, 'getCheckoutInfo', error); }
};

// ── Student library ───────────────────────────────────────────────────────────
const getMyLibrary = async (req, res) => {
  try {
    const access = await activeAccessFor(req.noteStudent._id);
    if (!access.length) return res.json({ success: true, access: [], notes: [] });
    const notes = await Note.find({ isPublished: true, classLevel: { $in: [...new Set(access.map((a) => a.classLevel))] } })
      .select('title classLevel subject edition description pageCount fileSize coverUrl isSample order')
      .sort({ order: 1, createdAt: 1 })
      .lean();
    res.json({
      success: true,
      access: access.map((a) => ({ id: String(a._id), classLevel: a.classLevel, edition: a.edition, grantedAt: a.grantedAt })),
      notes: notes.filter((note) => access.some((a) => accessCoversNote(a, note))).map((note) => publicNote(note, true)),
    });
  } catch (error) { serverError(res, 'getMyLibrary', error); }
};

// ── Open a note: published AND (sample OR active access) -> short-lived signed URL ──
const openNote = async (req, res) => {
  try {
    if (!/^[0-9a-f]{24}$/i.test(req.params.id)) return fail(res, 404, 'We could not find this note.');
    const note = await Note.findById(req.params.id).lean();
    // Drafts look identical to missing notes.
    if (!note || !note.isPublished) return fail(res, 404, 'We could not find this note.');
    if (!note.isSample) {
      if (!req.noteStudent) return fail(res, 401, 'Please log in to read your notes.', { code: 'LOGIN_REQUIRED' });
      const access = await NoteAccess.find({ student: req.noteStudent._id, classLevel: note.classLevel, revokedAt: null }).lean();
      if (!access.some((a) => accessCoversNote(a, note))) {
        return fail(res, 403, 'These notes are locked. Pay for your class to read them.', { code: 'LOCKED' });
      }
    }
    if (!note.cloudinaryPublicId) return fail(res, 404, 'This note is not ready yet.');
    const { url, expiresAt } = storage.signedUrl(
      { publicId: note.cloudinaryPublicId, resourceType: note.resourceType, deliveryType: 'authenticated' },
      { expiresInSeconds: SIGNED_URL_SECONDS },
    );
    res.set('Cache-Control', 'no-store');
    res.json({
      success: true,
      url,
      expiresAt,
      note: { id: String(note._id), title: note.title, pageCount: note.pageCount, fileSize: note.fileSize },
      watermark: req.noteStudent ? req.noteStudent.phone : '',
    });
  } catch (error) { serverError(res, 'openNote', error); }
};

// Free-sample clicks: a plain counter per board and per button. No names, numbers or IP addresses are stored.
const SAMPLE_BOARDS = ['cbse', 'matric'];
const SAMPLE_SOURCES = ['bar', 'header', 'hero', 'sticky', 'section'];
const recordSampleClick = async (req, res) => {
  try {
    const board = String(req.body?.board || '');
    const source = String(req.body?.source || '');
    if (!SAMPLE_BOARDS.includes(board) || !SAMPLE_SOURCES.includes(source)) return fail(res, 400, 'Unknown sample.');
    await Promise.all([
      NoteCounter.updateOne({ key: `sample-click-${board}` }, { $inc: { seq: 1 } }, { upsert: true }),
      NoteCounter.updateOne({ key: `sample-click-${board}-${source}` }, { $inc: { seq: 1 } }, { upsert: true }),
    ]);
    res.status(204).end();
  } catch (error) { serverError(res, 'recordSampleClick', error); }
};

module.exports = {
  recordSampleClick, listNotes, getPublicSettings, registerStudent, loginStudent, getMyProfile, changePassword,
  getCheckoutInfo, getMyLibrary, openNote, publicNote, priceKey,
};
