const Note = require('../models/Note');
const NoteSubject = require('../models/NoteSubject');
const NoteStudent = require('../models/NoteStudent');
const NoteOrder = require('../models/NoteOrder');
const NoteAccess = require('../models/NoteAccess');
const NotesSettings = require('../models/NotesSettings');
const NoteCounter = require('../models/NoteCounter');
const storage = require('../services/notesStorage');
const { getSettings } = require('../services/notesSettingsService');
const { errorCrit } = require('../utils/logger');
const {
  COVER_MAX_BYTES, maxPdfBytes, pdfTooLargeMessage, normalizePhone, normalizeWhatsapp, slugify,
  randomSuffix, sanitizeFilename, isPdfBuffer, detectImage, toBool, generateTempPassword,
} = require('../utils/notesHelpers');

const SCREENSHOT_RETENTION_DAYS = 90;
const SIGNED_URL_SECONDS = 600;
const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });
const serverError = (res, where, error) => {
  errorCrit(`[NotesAdmin] ${where}:`, error.message);
  return fail(res, error.status || 500, error.status && error.status < 500 ? error.message : 'Something went wrong. Please try again.');
};
const httpError = (status, message) => Object.assign(new Error(message), { status });
const isId = (value) => /^[0-9a-f]{24}$/i.test(String(value));
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const asClass = (value) => (Number(value) === 10 || Number(value) === 12 ? Number(value) : null);

// ── Subjects ──────────────────────────────────────────────────────────────────
// Returns the stored spelling when a subject already exists (case-insensitive), otherwise adds it.
const ensureSubject = async (rawName) => {
  const name = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 60) throw httpError(400, 'Enter a subject name (2-60 characters).');
  const slug = slugify(name, 'subject');
  const doc = await NoteSubject.findOneAndUpdate({ slug }, { $setOnInsert: { name, slug } }, { new: true, upsert: true });
  return doc.name;
};

const listSubjects = async (req, res) => {
  try {
    const subjects = await NoteSubject.find().sort({ name: 1 }).lean();
    res.json({ success: true, subjects: subjects.map((s) => ({ id: String(s._id), name: s.name })) });
  } catch (error) { serverError(res, 'listSubjects', error); }
};

const addSubject = async (req, res) => {
  try {
    const name = await ensureSubject(req.body.name);
    res.status(201).json({ success: true, subject: { name } });
  } catch (error) { serverError(res, 'addSubject', error); }
};

// ── Notes ─────────────────────────────────────────────────────────────────────
const adminNote = (note) => ({
  id: String(note._id),
  title: note.title,
  classLevel: note.classLevel,
  subject: note.subject,
  edition: note.edition,
  description: note.description,
  pageCount: note.pageCount,
  fileSize: note.fileSize,
  originalFilename: note.originalFilename,
  hasFile: Boolean(note.cloudinaryPublicId),
  coverUrl: note.coverUrl,
  isSample: note.isSample,
  isPublished: note.isPublished,
  order: note.order,
  updatedAt: note.updatedAt,
  createdAt: note.createdAt,
});

const listNotes = async (req, res) => {
  try {
    const filter = {};
    const classLevel = asClass(req.query.classLevel);
    if (classLevel) filter.classLevel = classLevel;
    if (req.query.subject) filter.subject = String(req.query.subject);
    if (req.query.q) filter.title = new RegExp(escapeRegex(String(req.query.q).slice(0, 80)), 'i');
    const notes = await Note.find(filter).sort({ order: 1, createdAt: 1 }).lean();
    res.json({ success: true, notes: notes.map(adminNote) });
  } catch (error) { serverError(res, 'listNotes', error); }
};

const readPdf = (file) => {
  if (file.size > maxPdfBytes()) throw httpError(413, pdfTooLargeMessage());
  if (!isPdfBuffer(file.buffer)) throw httpError(400, 'That file is not a valid PDF.');
};
const readCover = (file) => {
  if (file.size > COVER_MAX_BYTES) throw httpError(413, 'Cover image must be 3MB or smaller.');
  if (!detectImage(file.buffer)) throw httpError(400, 'Cover must be a JPG, PNG or WebP image.');
};
const pageCountOf = (value) => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 && n < 5000 ? n : 0;
};
const folderFor = (classLevel, subject) => `notes/class-${classLevel}/${slugify(subject, 'general')}`;

const uploadPdf = (file, classLevel, subject, title) => storage.upload({
  buffer: file.buffer,
  kind: 'pdf',
  folder: folderFor(classLevel, subject),
  filename: `${slugify(title, 'notes')}-${randomSuffix()}.pdf`,
  mimetype: 'application/pdf',
});
const uploadCover = (file, classLevel, subject, title) => storage.upload({
  buffer: file.buffer,
  kind: 'cover',
  folder: `${folderFor(classLevel, subject)}/covers`,
  filename: `${slugify(title, 'cover')}-${randomSuffix()}`,
  mimetype: file.mimetype,
});

const createNote = async (req, res) => {
  const uploaded = [];
  try {
    const classLevel = asClass(req.body.classLevel);
    if (!classLevel) return fail(res, 400, 'Class must be 10 or 12.');
    const title = String(req.body.title || '').trim();
    if (title.length < 2 || title.length > 160) return fail(res, 400, 'Title is required (2-160 characters).');
    const pdf = req.files?.pdf?.[0];
    const cover = req.files?.cover?.[0];
    if (!pdf) return fail(res, 400, 'Choose a PDF file to upload.');
    readPdf(pdf);
    if (cover) readCover(cover);
    const subject = await ensureSubject(req.body.subject);
    const edition = classLevel === 12 ? 'both' : (['cbse', 'matric', 'both'].includes(req.body.edition) ? req.body.edition : 'both');
    let order = Number(req.body.order);
    if (!Number.isFinite(order)) {
      const last = await Note.findOne({ classLevel }).sort({ order: -1 }).select('order').lean();
      order = (last?.order || 0) + 1;
    }

    const pdfAsset = await uploadPdf(pdf, classLevel, subject, title);
    uploaded.push(pdfAsset);
    const coverAsset = cover ? await uploadCover(cover, classLevel, subject, title) : null;
    if (coverAsset) uploaded.push(coverAsset);

    const note = await Note.create({
      title,
      classLevel,
      subject,
      edition,
      description: String(req.body.description || '').trim().slice(0, 500),
      cloudinaryPublicId: pdfAsset.publicId,
      resourceType: pdfAsset.resourceType,
      originalFilename: sanitizeFilename(pdf.originalname),
      fileSize: pdfAsset.bytes || pdf.size,
      pageCount: pageCountOf(req.body.pageCount),
      coverUrl: coverAsset?.url || '',
      coverPublicId: coverAsset?.publicId || '',
      coverBytes: coverAsset?.bytes || 0,
      isSample: toBool(req.body.isSample, false),
      isPublished: toBool(req.body.isPublished, false),
      order,
      uploadedBy: req.user._id,
    });
    res.status(201).json({ success: true, note: adminNote(note) });
  } catch (error) {
    await Promise.all(uploaded.map((asset) => storage.remove(asset)));
    serverError(res, 'createNote', error);
  }
};

const updateNote = async (req, res) => {
  const uploaded = [];
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Note not found.');
    const note = await Note.findById(req.params.id);
    if (!note) return fail(res, 404, 'Note not found.');
    const pdf = req.files?.pdf?.[0];
    const cover = req.files?.cover?.[0];
    if (pdf) readPdf(pdf);
    if (cover) readCover(cover);

    if (req.body.title !== undefined) {
      const title = String(req.body.title).trim();
      if (title.length < 2 || title.length > 160) return fail(res, 400, 'Title is required (2-160 characters).');
      note.title = title;
    }
    if (req.body.subject !== undefined) note.subject = await ensureSubject(req.body.subject);
    if (req.body.description !== undefined) note.description = String(req.body.description).trim().slice(0, 500);
    if (req.body.edition !== undefined && note.classLevel === 10 && ['cbse', 'matric', 'both'].includes(req.body.edition)) note.edition = req.body.edition;
    if (req.body.order !== undefined && Number.isFinite(Number(req.body.order))) note.order = Number(req.body.order);
    if (req.body.isSample !== undefined) note.isSample = toBool(req.body.isSample, note.isSample);
    if (req.body.isPublished !== undefined) note.isPublished = toBool(req.body.isPublished, note.isPublished);
    if (req.body.pageCount !== undefined) note.pageCount = pageCountOf(req.body.pageCount) || note.pageCount;

    const oldAssets = [];
    if (pdf) {
      const asset = await uploadPdf(pdf, note.classLevel, note.subject, note.title);
      uploaded.push(asset);
      if (note.cloudinaryPublicId) oldAssets.push({ publicId: note.cloudinaryPublicId, resourceType: note.resourceType, deliveryType: 'authenticated' });
      note.cloudinaryPublicId = asset.publicId;
      note.resourceType = asset.resourceType;
      note.originalFilename = sanitizeFilename(pdf.originalname);
      note.fileSize = asset.bytes || pdf.size;
      if (req.body.pageCount === undefined) note.pageCount = 0;
    }
    const removeCover = toBool(req.body.removeCover, false);
    if (cover) {
      const asset = await uploadCover(cover, note.classLevel, note.subject, note.title);
      uploaded.push(asset);
      if (note.coverPublicId) oldAssets.push({ publicId: note.coverPublicId, resourceType: 'image', deliveryType: 'upload' });
      note.coverUrl = asset.url;
      note.coverPublicId = asset.publicId;
      note.coverBytes = asset.bytes || 0;
    } else if (removeCover) {
      if (note.coverPublicId) oldAssets.push({ publicId: note.coverPublicId, resourceType: 'image', deliveryType: 'upload' });
      note.coverUrl = '';
      note.coverPublicId = '';
      note.coverBytes = 0;
    }
    if (note.isPublished && !note.cloudinaryPublicId) {
      await Promise.all(uploaded.map((asset) => storage.remove(asset)));
      return fail(res, 400, 'Upload a PDF before publishing this note.');
    }
    await note.save();
    await Promise.all(oldAssets.map((asset) => storage.remove(asset))); // replaced files are deleted
    res.json({ success: true, note: adminNote(note) });
  } catch (error) {
    await Promise.all(uploaded.map((asset) => storage.remove(asset)));
    serverError(res, 'updateNote', error);
  }
};

const setFlags = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Note not found.');
    const note = await Note.findById(req.params.id);
    if (!note) return fail(res, 404, 'Note not found.');
    if (req.body.isSample !== undefined) note.isSample = toBool(req.body.isSample, note.isSample);
    if (req.body.isPublished !== undefined) note.isPublished = toBool(req.body.isPublished, note.isPublished);
    if (note.isPublished && !note.cloudinaryPublicId) return fail(res, 400, 'Upload a PDF before publishing this note.');
    await note.save();
    res.json({ success: true, note: adminNote(note) });
  } catch (error) { serverError(res, 'setFlags', error); }
};

const reorderNotes = async (req, res) => {
  try {
    const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 500) : [];
    const ops = items
      .filter((item) => isId(item?.id) && Number.isFinite(Number(item.order)))
      .map((item) => ({ updateOne: { filter: { _id: item.id }, update: { $set: { order: Number(item.order) } } } }));
    if (!ops.length) return fail(res, 400, 'Nothing to reorder.');
    await Note.bulkWrite(ops);
    res.json({ success: true, updated: ops.length });
  } catch (error) { serverError(res, 'reorderNotes', error); }
};

const deleteNote = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Note not found.');
    const note = await Note.findById(req.params.id);
    if (!note) return fail(res, 404, 'Note not found.');
    const assets = [];
    if (note.cloudinaryPublicId) assets.push({ publicId: note.cloudinaryPublicId, resourceType: note.resourceType, deliveryType: 'authenticated' });
    if (note.coverPublicId) assets.push({ publicId: note.coverPublicId, resourceType: 'image', deliveryType: 'upload' });
    const results = await Promise.all(assets.map((asset) => storage.remove(asset)));
    if (results.some((ok) => !ok)) return fail(res, 502, 'Could not delete the file from storage. Nothing was removed; please try again.');
    await note.deleteOne();
    res.json({ success: true, message: 'Note deleted.' });
  } catch (error) { serverError(res, 'deleteNote', error); }
};

// Admin preview: signed link regardless of publish state.
const openNoteAdmin = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Note not found.');
    const note = await Note.findById(req.params.id).lean();
    if (!note || !note.cloudinaryPublicId) return fail(res, 404, 'No file uploaded for this note.');
    const { url, expiresAt } = storage.signedUrl(
      { publicId: note.cloudinaryPublicId, resourceType: note.resourceType, deliveryType: 'authenticated' },
      { expiresInSeconds: SIGNED_URL_SECONDS },
    );
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, url, expiresAt, note: { id: String(note._id), title: note.title, pageCount: note.pageCount, fileSize: note.fileSize }, watermark: '' });
  } catch (error) { serverError(res, 'openNoteAdmin', error); }
};

// From our own DB only: no Cloudinary API calls (they cost credits).
const getUsage = async (req, res) => {
  try {
    const [notes, screenshots] = await Promise.all([
      Note.aggregate([{ $group: { _id: '$classLevel', count: { $sum: 1 }, bytes: { $sum: { $add: ['$fileSize', '$coverBytes'] } } } }]),
      NoteOrder.aggregate([{ $match: { 'screenshot.publicId': { $ne: '' } } }, { $group: { _id: null, count: { $sum: 1 }, bytes: { $sum: '$screenshot.bytes' } } }]),
    ]);
    const perClass = Object.fromEntries(notes.map((row) => [row._id, { count: row.count, bytes: row.bytes }]));
    const sampleClicks = (await NoteCounter.findOne({ key: 'sample-click-cbse' }).lean())?.seq || 0;
    res.json({
      success: true,
      usage: {
        totalNotes: notes.reduce((sum, row) => sum + row.count, 0),
        notesBytes: notes.reduce((sum, row) => sum + row.bytes, 0),
        screenshotCount: screenshots[0]?.count || 0,
        screenshotBytes: screenshots[0]?.bytes || 0,
        perClass,
        sampleClicks,
      },
    });
  } catch (error) { serverError(res, 'getUsage', error); }
};

// ── Settings ──────────────────────────────────────────────────────────────────
const adminSettings = (s) => ({
  prices: { class10: s.prices?.class10 || 0, class12: s.prices?.class12 || 0 },
  upiId: s.upiId,
  payeeName: s.payeeName,
  qrImageUrl: s.qrImageUrl,
  whatsappNumber: s.whatsappNumber,
  supportText: s.supportText,
  verificationHours: s.verificationHours,
  verificationTime: s.verificationTime || '',
  guaranteeText: s.guaranteeText || '',
});

const getAdminSettings = async (req, res) => {
  try { res.json({ success: true, settings: adminSettings(await getSettings()) }); } catch (error) { serverError(res, 'getAdminSettings', error); }
};

const updateSettings = async (req, res) => {
  try {
    const body = req.body || {};
    const $set = {};
    for (const key of ['class10', 'class12']) {
      const raw = body.prices?.[key];
      if (raw === undefined) continue;
      const price = Number(raw);
      if (!Number.isInteger(price) || price < 0 || price > 100000) return fail(res, 400, 'Class price must be a whole number of rupees (0 to 100000).');
      $set[`prices.${key}`] = price;
    }
    if (body.upiId !== undefined) {
      const upiId = String(body.upiId).trim();
      if (upiId && !/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(upiId)) return fail(res, 400, 'Enter a valid UPI ID, e.g. name@bank.');
      $set.upiId = upiId;
    }
    if (body.payeeName !== undefined) $set.payeeName = String(body.payeeName).trim().slice(0, 80);
    if (body.whatsappNumber !== undefined) {
      const raw = String(body.whatsappNumber).trim();
      const number = raw ? normalizeWhatsapp(raw) : '';
      if (raw && !number) return fail(res, 400, 'Enter a valid WhatsApp number with country code.');
      $set.whatsappNumber = number;
    }
    if (body.supportText !== undefined) $set.supportText = String(body.supportText).trim().slice(0, 300);
    if (body.verificationTime !== undefined) $set.verificationTime = String(body.verificationTime).trim().slice(0, 80);
    if (body.guaranteeText !== undefined) $set.guaranteeText = String(body.guaranteeText).trim().slice(0, 200);
    if (body.verificationHours !== undefined) {
      const hours = Number(body.verificationHours);
      if (!Number.isInteger(hours) || hours < 1 || hours > 168) return fail(res, 400, 'Verification time must be 1 to 168 hours.');
      $set.verificationHours = hours;
    }
    if (!Object.keys($set).length) return fail(res, 400, 'No settings to update.');
    await getSettings();
    const updated = await NotesSettings.findOneAndUpdate({ key: 'default' }, { $set }, { new: true }).lean();
    res.json({ success: true, settings: adminSettings(updated) });
  } catch (error) { serverError(res, 'updateSettings', error); }
};

const uploadQr = async (req, res) => {
  let asset = null;
  try {
    const file = req.files?.qr?.[0];
    if (!file) return fail(res, 400, 'Choose a QR image to upload.');
    if (file.size > COVER_MAX_BYTES) return fail(res, 413, 'QR image must be 3MB or smaller.');
    if (!detectImage(file.buffer)) return fail(res, 400, 'QR must be a JPG, PNG or WebP image.');
    asset = await storage.upload({ buffer: file.buffer, kind: 'publicImage', folder: 'notes/settings', filename: `upi-qr-${randomSuffix()}`, mimetype: file.mimetype });
    const current = await getSettings();
    const updated = await NotesSettings.findOneAndUpdate({ key: 'default' }, { $set: { qrImageUrl: asset.url, qrImagePublicId: asset.publicId } }, { new: true }).lean();
    asset = null;
    if (current.qrImagePublicId) await storage.remove({ publicId: current.qrImagePublicId, resourceType: 'image', deliveryType: 'upload' });
    res.json({ success: true, settings: adminSettings(updated) });
  } catch (error) {
    if (asset) await storage.remove(asset);
    serverError(res, 'uploadQr', error);
  }
};

// ── Access ────────────────────────────────────────────────────────────────────
const grantAccessRecord = async ({ studentId, classLevel, edition, order, adminId, source }) => {
  const existing = await NoteAccess.findOne({ student: studentId, classLevel, edition, revokedAt: null });
  if (existing) return existing;
  return NoteAccess.create({
    student: studentId, classLevel, edition, source, grantedByOrder: order?._id, grantedBy: adminId, grantedAt: new Date(),
  });
};

const accessDto = (a) => ({
  id: String(a._id), classLevel: a.classLevel, edition: a.edition, source: a.source,
  grantedAt: a.grantedAt, revokedAt: a.revokedAt || null, grantedByOrder: a.grantedByOrder ? String(a.grantedByOrder) : null,
});

const grantAccess = async (req, res) => {
  try {
    const classLevel = asClass(req.body.classLevel);
    if (!classLevel) return fail(res, 400, 'Class must be 10 or 12.');
    const edition = classLevel === 12 ? 'both' : req.body.edition;
    if (!['cbse', 'matric', 'both'].includes(edition)) return fail(res, 400, 'Choose CBSE, Matriculation or Both.');

    let student;
    let tempPassword = '';
    if (req.body.studentId && isId(req.body.studentId)) student = await NoteStudent.findById(req.body.studentId);
    if (!student) {
      const phone = normalizePhone(req.body.phone);
      if (!phone) return fail(res, 400, 'Enter the student\'s 10-digit mobile number.');
      student = await NoteStudent.findOne({ phone });
      if (!student) {
        const name = String(req.body.name || '').trim();
        if (name.length < 2) return fail(res, 400, 'This number has no account yet. Enter the student\'s name to create one.');
        tempPassword = generateTempPassword();
        student = await NoteStudent.create({ name, phone, password: tempPassword, mustChangePassword: true });
      }
    }
    const access = await grantAccessRecord({ studentId: student._id, classLevel, edition, adminId: req.user._id, source: 'manual' });
    res.status(201).json({
      success: true,
      access: accessDto(access),
      student: { id: String(student._id), name: student.name, phone: student.phone },
      ...(tempPassword ? { tempPassword } : {}),
    });
  } catch (error) { serverError(res, 'grantAccess', error); }
};

const revokeAccess = async (req, res) => {
  try {
    if (!isId(req.body.accessId)) return fail(res, 400, 'Access record is required.');
    const access = await NoteAccess.findOneAndUpdate(
      { _id: req.body.accessId, revokedAt: null },
      { $set: { revokedAt: new Date(), revokedBy: req.user._id } },
      { new: true },
    );
    if (!access) return fail(res, 404, 'No active access found to revoke.');
    res.json({ success: true, access: accessDto(access) });
  } catch (error) { serverError(res, 'revokeAccess', error); }
};

// ── Orders ────────────────────────────────────────────────────────────────────
const orderDto = (order, extra = {}) => ({
  id: String(order._id),
  orderId: order.orderId,
  studentId: String(order.student?._id || order.student),
  student: order.studentInfo,
  classLevel: order.classLevel,
  edition: order.edition,
  amount: order.amount,
  utr: order.utr,
  status: order.status,
  rejectReason: order.rejectReason,
  hasScreenshot: Boolean(order.screenshot?.publicId),
  screenshotDeletedAt: order.screenshot?.deletedAt || null,
  resubmitCount: order.resubmitCount,
  reviewedAt: order.reviewedAt,
  createdAt: order.createdAt,
  ...extra,
});

// For each UTR in a set of orders, which OTHER orders used the same UTR?
const duplicateMap = async (orders) => {
  const utrs = [...new Set(orders.map((o) => o.utr).filter(Boolean))];
  if (!utrs.length) return {};
  const same = await NoteOrder.find({ utr: { $in: utrs } }).select('orderId utr').lean();
  const map = {};
  for (const order of orders) {
    if (!order.utr) continue;
    map[String(order._id)] = same.filter((o) => o.utr === order.utr && String(o._id) !== String(order._id)).map((o) => o.orderId);
  }
  return map;
};

const listOrders = async (req, res) => {
  try {
    const filter = {};
    const status = String(req.query.status || '').toUpperCase();
    if (['PENDING', 'APPROVED', 'REJECTED'].includes(status)) filter.status = status;
    const q = String(req.query.q || '').trim().slice(0, 60);
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ orderId: rx }, { 'studentInfo.name': rx }, { 'studentInfo.phone': rx }, { utr: rx }];
    }
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
    const page = Math.max(Number(req.query.page) || 1, 1);
    const [orders, total, counts] = await Promise.all([
      NoteOrder.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      NoteOrder.countDocuments(filter),
      NoteOrder.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    ]);
    const dupes = await duplicateMap(orders);
    res.json({
      success: true,
      orders: orders.map((o) => orderDto(o, { duplicateUtrOrders: dupes[String(o._id)] || [] })),
      total,
      page,
      counts: Object.fromEntries(counts.map((c) => [c._id, c.count])),
    });
  } catch (error) { serverError(res, 'listOrders', error); }
};

const pendingCount = async (req, res) => {
  try { res.json({ success: true, count: await NoteOrder.countDocuments({ status: 'PENDING' }) }); } catch (error) { serverError(res, 'pendingCount', error); }
};

const getOrder = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Order not found.');
    const order = await NoteOrder.findById(req.params.id).lean();
    if (!order) return fail(res, 404, 'Order not found.');
    const [dupes, access] = await Promise.all([duplicateMap([order]), NoteAccess.find({ student: order.student }).sort({ grantedAt: -1 }).lean()]);
    res.json({ success: true, order: orderDto(order, { duplicateUtrOrders: dupes[String(order._id)] || [] }), access: access.map(accessDto) });
  } catch (error) { serverError(res, 'getOrder', error); }
};

const orderScreenshot = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Order not found.');
    const order = await NoteOrder.findById(req.params.id).lean();
    if (!order) return fail(res, 404, 'Order not found.');
    if (!order.screenshot?.publicId) return fail(res, 404, 'The screenshot was removed after the retention period.');
    const { url, expiresAt } = storage.signedUrl(order.screenshot, { expiresInSeconds: SIGNED_URL_SECONDS });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, url, expiresAt, isPdf: order.screenshot.resourceType === 'raw' });
  } catch (error) { serverError(res, 'orderScreenshot', error); }
};

const retentionDate = (from = new Date()) => new Date(from.getTime() + SCREENSHOT_RETENTION_DAYS * 24 * 60 * 60 * 1000);

const approveOrder = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Order not found.');
    const now = new Date();
    const previous = await NoteOrder.findOneAndUpdate(
      { _id: req.params.id, status: { $in: ['PENDING', 'REJECTED'] } },
      { $set: { status: 'APPROVED', rejectReason: '', reviewedBy: req.user._id, reviewedAt: now, screenshotDeleteAfter: retentionDate(now) } },
      { new: false },
    );
    if (!previous) return fail(res, 409, 'This order is not awaiting review (it may already be approved).');
    let access;
    try {
      access = await grantAccessRecord({ studentId: previous.student, classLevel: previous.classLevel, edition: previous.edition, order: previous, adminId: req.user._id, source: 'order' });
    } catch (error) {
      // Keep the order and access consistent: put the order back if granting failed.
      await NoteOrder.updateOne({ _id: previous._id }, { $set: { status: previous.status, rejectReason: previous.rejectReason }, $unset: { reviewedBy: 1, reviewedAt: 1, screenshotDeleteAfter: 1 } });
      throw error;
    }
    const order = await NoteOrder.findById(previous._id).lean();
    res.json({ success: true, order: orderDto(order), access: accessDto(access) });
  } catch (error) { serverError(res, 'approveOrder', error); }
};

const rejectOrder = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Order not found.');
    const reason = String(req.body.reason || '').trim();
    if (reason.length < 3) return fail(res, 400, 'Enter a reason so the student knows what to fix.');
    const now = new Date();
    const order = await NoteOrder.findOneAndUpdate(
      { _id: req.params.id, status: 'PENDING' },
      { $set: { status: 'REJECTED', rejectReason: reason.slice(0, 300), reviewedBy: req.user._id, reviewedAt: now, screenshotDeleteAfter: retentionDate(now) } },
      { new: true },
    ).lean();
    if (!order) return fail(res, 409, 'Only pending orders can be rejected.');
    res.json({ success: true, order: orderDto(order) });
  } catch (error) { serverError(res, 'rejectOrder', error); }
};

// Only rejected orders can be deleted; their screenshot asset is deleted with them.
const deleteOrder = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Order not found.');
    const order = await NoteOrder.findById(req.params.id);
    if (!order) return fail(res, 404, 'Order not found.');
    if (order.status !== 'REJECTED') return fail(res, 409, 'Only rejected orders can be deleted.');
    if (order.screenshot?.publicId && !(await storage.remove(order.screenshot))) {
      return fail(res, 502, 'Could not delete the screenshot from storage. Nothing was removed; please try again.');
    }
    await order.deleteOne();
    res.json({ success: true, message: 'Order deleted.' });
  } catch (error) { serverError(res, 'deleteOrder', error); }
};

// ── Students ──────────────────────────────────────────────────────────────────
const listStudents = async (req, res) => {
  try {
    const filter = {};
    const q = String(req.query.q || '').trim().slice(0, 60);
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: rx }, { phone: rx }];
    }
    const students = await NoteStudent.find(filter).sort({ createdAt: -1 }).limit(50).lean();
    const access = await NoteAccess.find({ student: { $in: students.map((s) => s._id) }, revokedAt: null }).lean();
    res.json({
      success: true,
      students: students.map((s) => ({
        id: String(s._id), name: s.name, phone: s.phone, email: s.email, isActive: s.isActive,
        mustChangePassword: Boolean(s.mustChangePassword), createdAt: s.createdAt,
        access: access.filter((a) => String(a.student) === String(s._id)).map(accessDto),
      })),
    });
  } catch (error) { serverError(res, 'listStudents', error); }
};

// Forgot password: admin sets a temporary password and sends it on WhatsApp.
const resetStudentPassword = async (req, res) => {
  try {
    if (!isId(req.params.id)) return fail(res, 404, 'Student not found.');
    const student = await NoteStudent.findById(req.params.id).select('+password');
    if (!student) return fail(res, 404, 'Student not found.');
    const tempPassword = generateTempPassword();
    student.password = tempPassword;
    student.mustChangePassword = true;
    student.tokenVersion = (student.tokenVersion || 0) + 1;
    await student.save();
    res.json({ success: true, tempPassword, student: { id: String(student._id), name: student.name, phone: student.phone } });
  } catch (error) { serverError(res, 'resetStudentPassword', error); }
};

module.exports = {
  listSubjects, addSubject, listNotes, createNote, updateNote, setFlags, reorderNotes, deleteNote, openNoteAdmin, getUsage,
  getAdminSettings, updateSettings, uploadQr, grantAccess, revokeAccess,
  listOrders, pendingCount, getOrder, orderScreenshot, approveOrder, rejectOrder, deleteOrder, listStudents, resetStudentPassword,
  ensureSubject, SCREENSHOT_RETENTION_DAYS,
};
