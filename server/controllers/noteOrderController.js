const NoteOrder = require('../models/NoteOrder');
const NoteAccess = require('../models/NoteAccess');
const NoteCounter = require('../models/NoteCounter');
const storage = require('../services/notesStorage');
const { getSettings, getPrice } = require('../services/notesSettingsService');
const { errorCrit } = require('../utils/logger');
const {
  detectImage, isPdfBuffer, randomSuffix, editionForOrder, accessCoversNote,
} = require('../utils/notesHelpers');

const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });
const serverError = (res, where, error) => {
  if (error.code === 11000) return fail(res, 409, 'We are already checking your payment for this class.', { code: 'ORDER_PENDING' });
  errorCrit(`[NoteOrders] ${where}:`, error.message);
  return fail(res, error.status || 500, error.status && error.status < 500 ? error.message : 'Something went wrong. Please try again.');
};

const cleanUtr = (value) => String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 30);

const publicOrder = (order) => ({
  id: String(order._id),
  orderId: order.orderId,
  classLevel: order.classLevel,
  edition: order.edition,
  amount: order.amount,
  utr: order.utr,
  status: order.status,
  rejectReason: order.status === 'REJECTED' ? order.rejectReason : '',
  hasScreenshot: Boolean(order.screenshot?.publicId),
  resubmitCount: order.resubmitCount,
  createdAt: order.createdAt,
  reviewedAt: order.reviewedAt,
});

// Validates the file's real content (not just the client-supplied MIME) and uploads it privately.
const storeScreenshot = async (file) => {
  if (!file) {
    const error = new Error('Please send your payment screenshot.');
    error.status = 400;
    throw error;
  }
  const isPdf = isPdfBuffer(file.buffer);
  const image = detectImage(file.buffer);
  if (!isPdf && !image) {
    const error = new Error('We could not read this file. Please send a clear picture of your payment.');
    error.status = 400;
    throw error;
  }
  const asset = await storage.upload({
    buffer: file.buffer,
    kind: 'screenshot',
    folder: 'payments',
    filename: `shot-${Date.now()}-${randomSuffix()}${isPdf ? '.pdf' : ''}`,
    mimetype: isPdf ? 'application/pdf' : image,
  });
  return {
    publicId: asset.publicId,
    resourceType: asset.resourceType,
    deliveryType: asset.deliveryType,
    format: asset.format,
    bytes: asset.bytes,
  };
};

const createOrder = async (req, res) => {
  let uploaded = null;
  try {
    const classLevel = Number(req.body.classLevel);
    if (![10, 12].includes(classLevel)) return fail(res, 400, 'Choose Class 10 or Class 12.');
    const edition = editionForOrder(classLevel, req.body.edition);
    if (!edition) return fail(res, 400, 'Choose CBSE or Matriculation for Class 10.');

    const settings = await getSettings();
    const amount = getPrice(settings, classLevel);
    if (amount <= 0) {
      return fail(res, 409, 'Message us on WhatsApp for the price.', { code: 'PRICING_NOT_SET' });
    }
    const student = req.noteStudent;

    const access = await NoteAccess.find({ student: student._id, classLevel, revokedAt: null }).lean();
    if (access.some((a) => accessCoversNote(a, { classLevel, edition }))) {
      return fail(res, 409, 'You already have these notes.', { code: 'ALREADY_UNLOCKED' });
    }
    const pending = await NoteOrder.findOne({ student: student._id, classLevel, status: 'PENDING' }).select('orderId').lean();
    if (pending) {
      return fail(res, 409, `We are already checking your payment (${pending.orderId}).`, { code: 'ORDER_PENDING', orderId: pending.orderId });
    }

    // Validate + upload first so rejected submissions never burn an order number.
    uploaded = await storeScreenshot(req.file);
    const orderId = await NoteCounter.nextOrderId();
    const order = await NoteOrder.create({
      orderId,
      student: student._id,
      studentInfo: { name: student.name, phone: student.phone, email: student.email || '' },
      classLevel,
      edition,
      amount, // locked in at purchase time
      utr: cleanUtr(req.body.utr),
      screenshot: uploaded,
    });
    uploaded = null; // now owned by the order
    const verificationHours = settings.verificationHours;
    res.status(201).json({ success: true, order: publicOrder(order), verificationHours });
  } catch (error) {
    if (uploaded) await storage.remove(uploaded); // don't leave an orphan if the order failed
    serverError(res, 'createOrder', error);
  }
};

const myOrders = async (req, res) => {
  try {
    const orders = await NoteOrder.find({ student: req.noteStudent._id }).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ success: true, orders: orders.map(publicOrder) });
  } catch (error) { serverError(res, 'myOrders', error); }
};

const resubmitOrder = async (req, res) => {
  let uploaded = null;
  try {
    if (!/^[0-9a-f]{24}$/i.test(req.params.id)) return fail(res, 404, 'We could not find this order.');
    const order = await NoteOrder.findOne({ _id: req.params.id, student: req.noteStudent._id });
    if (!order) return fail(res, 404, 'We could not find this order.');
    if (order.status !== 'REJECTED') return fail(res, 409, 'You can send a new screenshot only if the first one was not accepted.');

    uploaded = await storeScreenshot(req.file);
    const previous = order.screenshot?.publicId ? { ...order.screenshot.toObject() } : null;
    const nextUtr = cleanUtr(req.body.utr);

    const updated = await NoteOrder.findOneAndUpdate(
      { _id: order._id, status: 'REJECTED' },
      {
        $set: { status: 'PENDING', rejectReason: '', screenshot: uploaded, ...(nextUtr ? { utr: nextUtr } : {}) },
        $unset: { reviewedBy: 1, reviewedAt: 1, screenshotDeleteAfter: 1 },
        $inc: { resubmitCount: 1 },
      },
      { new: true },
    );
    if (!updated) {
      await storage.remove(uploaded);
      return fail(res, 409, 'This order was just changed. Please refresh the page.');
    }
    uploaded = null;
    if (previous) await storage.remove(previous); // old screenshot is no longer needed
    const settings = await getSettings();
    res.json({ success: true, order: publicOrder(updated), verificationHours: settings.verificationHours });
  } catch (error) {
    if (uploaded) await storage.remove(uploaded);
    serverError(res, 'resubmitOrder', error);
  }
};

module.exports = { createOrder, myOrders, resubmitOrder, publicOrder, storeScreenshot, cleanUtr };
