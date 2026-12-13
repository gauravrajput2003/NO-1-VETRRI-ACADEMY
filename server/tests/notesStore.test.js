/**
 * Notes-store end-to-end test.
 *   npm run test:notes   (from server/)
 *
 * Safety:
 *  - Database: mongodb-memory-server ONLY. MONGO_URI from .env is removed before anything connects.
 *  - Cloudinary: the real account, but only under vettri/_e2e (NOTES_STORAGE_ROOT). Every asset created is
 *    deleted in `after`, and a final check lists the prefix to prove nothing leaked.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
delete process.env.MONGO_URI; // never let a test reach the real database
process.env.NOTES_STORAGE_ROOT = 'vettri/_e2e';
process.env.NODE_ENV = 'test';
process.env.NOTES_JWT_SECRET = 'test-notes-secret';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const express = require('express');
const mongoose = require('mongoose');
const mongoSanitize = require('express-mongo-sanitize');
const PDFDocument = require('pdfkit');
const { MongoMemoryServer } = require('mongodb-memory-server');

const cloudinary = require('../config/cloudinary');
const storage = require('../services/notesStorage');
const User = require('../models/User');
const Note = require('../models/Note');
const NoteOrder = require('../models/NoteOrder');
const NoteAccess = require('../models/NoteAccess');
const NoteStudent = require('../models/NoteStudent');
const { generateToken } = require('../utils/generateToken');
const { seedNotes } = require('../scripts/seedNotes');
const { purgeExpiredScreenshots } = require('../services/notesCleanupService');

let mongod; let server; let base; let adminToken;
const state = {};

const makePdf = (label, pages = 2) => new Promise((resolve) => {
  const doc = new PDFDocument();
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  doc.on('end', () => resolve(Buffer.concat(chunks)));
  for (let i = 0; i < pages; i += 1) { if (i) doc.addPage(); doc.fontSize(20).text(`${label} - page ${i + 1}`); }
  doc.end();
});
// 1x1 transparent PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

const call = async (method, path, { token, json, form } = {}) => {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (form) body = form;
  const res = await fetch(`${base}${path}`, { method, headers, body });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: res.status, data, text };
};

const formOf = (fields, files = {}) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
  for (const [k, f] of Object.entries(files)) form.append(k, new Blob([f.buffer], { type: f.type }), f.name);
  return form;
};

const fetchBinary = async (url) => {
  const res = await fetch(url);
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, buf, type: res.headers.get('content-type') };
};

const registerStudent = async (name, phone, password = 'pass1234') => {
  const r = await call('POST', '/api/notes/auth/register', { json: { name, phone, password } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data.token;
};

before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri('notes_e2e'));
  assert.ok(/127\.0\.0\.1|localhost/.test(mongoose.connection.host), 'tests must run on the in-memory DB');

  const app = express();
  app.use(express.json());
  app.use(mongoSanitize());
  app.use('/api/notes', require('../routes/notesRoutes'));
  app.use('/api/note-orders', require('../routes/noteOrderRoutes'));
  app.use('/api/admin/notes', require('../routes/notesAdminRoutes'));
  app.use((err, req, res, next) => res.status(err.status || 500).json({ success: false, message: err.message })); // eslint-disable-line no-unused-vars
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${server.address().port}`;

  const admin = await User.create({ name: 'Test Admin', mobile: '9000000001', password: 'admin-pass-1', role: 'admin' });
  adminToken = generateToken(admin._id, 'admin', 0);
  state.admin = admin;
  await seedNotes({ log: () => {} });
});

after(async () => {
  // Remove every asset any test created, then prove nothing is left under vettri/_e2e.
  try {
    for (const note of await Note.find()) {
      if (note.cloudinaryPublicId) await storage.remove({ publicId: note.cloudinaryPublicId, resourceType: note.resourceType, deliveryType: 'authenticated' });
      if (note.coverPublicId) await storage.remove({ publicId: note.coverPublicId, resourceType: 'image', deliveryType: 'upload' });
    }
    for (const order of await NoteOrder.find()) if (order.screenshot?.publicId) await storage.remove(order.screenshot);
    const leaks = [];
    for (const [resource_type, type] of [['raw', 'authenticated'], ['image', 'authenticated'], ['image', 'upload'], ['raw', 'upload']]) {
      const list = await cloudinary.api.resources({ resource_type, type, prefix: 'vettri/_e2e', max_results: 50 });
      leaks.push(...list.resources.map((r) => r.public_id));
    }
    if (leaks.length) {
      console.error('LEAKED ASSETS under vettri/_e2e:', leaks);
      for (const id of leaks) {
        for (const [resource_type, type] of [['raw', 'authenticated'], ['image', 'authenticated'], ['image', 'upload'], ['raw', 'upload']]) {
          await cloudinary.uploader.destroy(id, { resource_type, type, invalidate: true }).catch(() => {});
        }
      }
    }
    state.leaks = leaks;
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await mongod.stop();
  }
  assert.deepEqual(state.leaks, [], 'no Cloudinary assets may remain under vettri/_e2e');
});

test('seed creates DRAFT legacy notes and price 0; seed is idempotent', async () => {
  const drafts = await Note.find({ classLevel: 10 });
  assert.equal(drafts.length, 4);
  assert.ok(drafts.every((n) => n.isPublished === false && n.coverUrl.startsWith('/notes/cbsemaths/')));
  await seedNotes({ log: () => {} });
  assert.equal(await Note.countDocuments({ classLevel: 10 }), 4);
  const settings = await call('GET', '/api/admin/notes/settings', { token: adminToken });
  assert.equal(settings.data.settings.prices.class10, 0);
  assert.equal(settings.data.settings.prices.class12, 0);
  const pub = await call('GET', '/api/notes?classLevel=10');
  assert.equal(pub.data.notes.length, 0, 'drafts are not public');
});

test('price = 0 closes checkout (checkout-info and order creation)', async () => {
  state.tokenA = await registerStudent('Asha Student', '9876543210');
  const info = await call('GET', '/api/notes/checkout-info?classLevel=10', { token: state.tokenA });
  assert.equal(info.data.priceSet, false);
  assert.ok(!('amount' in info.data) && !('upiId' in info.data));
  const order = await call('POST', '/api/note-orders', {
    token: state.tokenA,
    form: formOf({ classLevel: 10, edition: 'cbse' }, { screenshot: { buffer: PNG, type: 'image/png', name: 's.png' } }),
  });
  assert.equal(order.status, 409);
  assert.equal(order.data.code, 'PRICING_NOT_SET');
  const pub = await call('GET', '/api/notes/settings');
  assert.equal(pub.data.settings.checkoutOpen['10'], false);
});

test('admin sets price + payment details; the price never appears in public responses', async () => {
  const put = await call('PUT', '/api/admin/notes/settings', {
    token: adminToken,
    json: { prices: { class10: 499, class12: 599 }, upiId: 'vettri@okbank', payeeName: 'No.1 Vettri Academy', whatsappNumber: '+91 90477 58389', verificationHours: 12 },
  });
  assert.equal(put.status, 200, JSON.stringify(put.data));
  assert.equal((await call('PUT', '/api/admin/notes/settings', { token: adminToken, json: { prices: { class10: -5 } } })).status, 400);
  assert.equal((await call('PUT', '/api/admin/notes/settings', { token: adminToken, json: { prices: { class10: 12.5 } } })).status, 400);
  const pub = await call('GET', '/api/notes/settings');
  assert.equal(pub.data.settings.checkoutOpen['10'], true);
  for (const text of [pub.text, (await call('GET', '/api/notes')).text, (await call('GET', '/api/notes?classLevel=12')).text]) {
    assert.ok(!/499|599|vettri@okbank|upi:\/\/|qrImage/i.test(text), 'public responses must not contain price/UPI/QR');
  }
});

test('admin uploads: validation (10MB limit, real PDF check, edition rules)', async () => {
  const good = await makePdf('CBSE Real Numbers');
  // too large -> rejected by OUR check (413) with the helpful message
  const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(10 * 1024 * 1024 + 10, 0x20)]);
  const tooBig = await call('POST', '/api/admin/notes', {
    token: adminToken,
    form: formOf({ title: 'Huge', classLevel: 10, subject: 'Maths' }, { pdf: { buffer: big, type: 'application/pdf', name: 'huge.pdf' } }),
  });
  assert.equal(tooBig.status, 413);
  assert.match(tooBig.data.message, /below 10MB.*ilovepdf/i);
  // wrong mime
  const notPdf = await call('POST', '/api/admin/notes', {
    token: adminToken,
    form: formOf({ title: 'Doc', classLevel: 10, subject: 'Maths' }, { pdf: { buffer: Buffer.from('hello'), type: 'text/plain', name: 'a.txt' } }),
  });
  assert.equal(notPdf.status, 400);
  // pdf mime but not a PDF
  const fake = await call('POST', '/api/admin/notes', {
    token: adminToken,
    form: formOf({ title: 'Fake', classLevel: 10, subject: 'Maths' }, { pdf: { buffer: Buffer.from('not really a pdf file at all'), type: 'application/pdf', name: 'fake.pdf' } }),
  });
  assert.equal(fake.status, 400);
  assert.match(fake.data.message, /not a valid PDF/i);
  // missing pdf / title
  assert.equal((await call('POST', '/api/admin/notes', { token: adminToken, form: formOf({ title: 'x', classLevel: 10, subject: 'Maths' }) })).status, 400);
  assert.equal(await Note.countDocuments({ title: { $in: ['Huge', 'Doc', 'Fake'] } }), 0);
  state.goodPdf = good;
});

test('admin uploads CBSE, Matric and sample notes; files are private', async () => {
  const mk = async (title, extra, label) => {
    const r = await call('POST', '/api/admin/notes', {
      token: adminToken,
      form: formOf({ title, classLevel: 10, subject: 'Maths', description: 'desc', pageCount: 2, ...extra }, {
        pdf: { buffer: await makePdf(label), type: 'application/pdf', name: `${label}.pdf` },
        cover: { buffer: PNG, type: 'image/png', name: 'cover.png' },
      }),
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    return r.data.note;
  };
  state.cbse = await mk('CBSE Real Numbers', { edition: 'cbse', isPublished: true }, 'cbse');
  state.matric = await mk('Matric Real Numbers', { edition: 'matric', isPublished: true }, 'matric');
  state.sample = await mk('Free Sample', { edition: 'both', isPublished: true, isSample: true }, 'sample');
  state.draft = await mk('Draft Note', { edition: 'both', isPublished: false }, 'draft');
  const row = await Note.findById(state.cbse.id).lean();
  assert.ok(row.cloudinaryPublicId.startsWith('vettri/_e2e/notes/class-10/maths/'), row.cloudinaryPublicId);
  assert.ok(row.cloudinaryPublicId.endsWith('.pdf'));
  assert.ok(row.coverUrl.startsWith('https://') && row.coverPublicId);
  // raw delivery URL of the private asset must NOT work
  const direct = await fetchBinary(`https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/raw/upload/${row.cloudinaryPublicId}`);
  assert.notEqual(direct.status, 200);
  // class 12 forces edition "both"
  const c12 = await call('POST', '/api/admin/notes', {
    token: adminToken,
    form: formOf({ title: 'Physics Ch1', classLevel: 12, subject: 'Physics', edition: 'cbse', isPublished: true }, { pdf: { buffer: await makePdf('p12'), type: 'application/pdf', name: 'p12.pdf' } }),
  });
  assert.equal(c12.status, 201);
  assert.equal(c12.data.note.edition, 'both');
  // publishing a draft with no file is refused
  const seeded = await Note.findOne({ title: 'AI Mathematics: Polynomials', edition: 'cbse' });
  const flags = await call('PATCH', `/api/admin/notes/${seeded._id}/flags`, { token: adminToken, json: { isPublished: true } });
  assert.equal(flags.status, 400);
  // usage card numbers come from our DB
  const usage = await call('GET', '/api/admin/notes/usage', { token: adminToken });
  assert.equal(usage.data.usage.perClass['10'].count, 8); // 4 seeded + 4 uploaded
  assert.ok(usage.data.usage.notesBytes > 0);
});

test('stranger sees metadata only; locked notes stay locked; sample opens via signed URL', async () => {
  const list = await call('GET', '/api/notes?classLevel=10');
  assert.equal(list.data.notes.length, 3, 'drafts hidden');
  assert.ok(!/cloudinary|vettri\/_e2e|publicId|res\.cloudinary\.com\/[^"]*\/raw/i.test(list.text.replace(/https:\/\/res\.cloudinary\.com\/[^"]+\/image\/upload\/[^"]+/g, '')), 'no storage ids / file urls');
  assert.ok(list.data.notes.find((n) => n.isSample).unlocked);
  assert.ok(!list.data.notes.find((n) => n.title === 'CBSE Real Numbers').unlocked);

  const locked = await call('GET', `/api/notes/${state.cbse.id}/access`);
  assert.equal(locked.status, 401);
  assert.equal((await call('GET', `/api/notes/${state.draft.id}/access`)).status, 404);

  const sample = await call('GET', `/api/notes/${state.sample.id}/access`);
  assert.equal(sample.status, 200);
  assert.ok(Date.parse(sample.data.expiresAt) > Date.now() && Date.parse(sample.data.expiresAt) < Date.now() + 11 * 60 * 1000, 'about 10 min');
  const file = await fetchBinary(sample.data.url);
  assert.equal(file.status, 200);
  assert.equal(file.buf.slice(0, 5).toString(), '%PDF-');
  assert.match(file.type, /pdf/);

  // a registered student with no access is still locked
  const none = await call('GET', `/api/notes/${state.cbse.id}/access`, { token: state.tokenA });
  assert.equal(none.status, 403);
  assert.equal(none.data.code, 'LOCKED');
});

test('checkout reveals amount + UPI link only to a logged-in student; order stores amount at purchase', async () => {
  assert.equal((await call('GET', '/api/notes/checkout-info?classLevel=10')).status, 401);
  const info = await call('GET', '/api/notes/checkout-info?classLevel=10', { token: state.tokenA });
  assert.equal(info.data.priceSet, true);
  assert.equal(info.data.amount, 499);
  assert.equal(info.data.upiId, 'vettri@okbank');
  assert.match(info.data.upiLink, /^upi:\/\/pay\?pa=vettri%40okbank&pn=No\.1%20Vettri%20Academy&am=499&cu=INR$/);

  const shot = { screenshot: { buffer: PNG, type: 'image/png', name: 'pay.png' } };
  assert.equal((await call('POST', '/api/note-orders', { token: state.tokenA, form: formOf({ classLevel: 10, edition: 'cbse' }) })).status, 400, 'screenshot required');
  assert.equal((await call('POST', '/api/note-orders', { token: state.tokenA, form: formOf({ classLevel: 10, edition: 'cbse' }, { screenshot: { buffer: Buffer.from('not an image at all, really'), type: 'image/png', name: 'x.png' } }) })).status, 400, 'content is checked, not just mime');
  assert.equal((await call('POST', '/api/note-orders', { token: state.tokenA, form: formOf({ classLevel: 10, edition: 'icse' }, shot) })).status, 400, 'edition required for class 10');
  const big = await call('POST', '/api/note-orders', { token: state.tokenA, form: formOf({ classLevel: 10, edition: 'cbse' }, { screenshot: { buffer: Buffer.alloc(5 * 1024 * 1024 + 10, 1), type: 'image/png', name: 'big.png' } }) });
  assert.equal(big.status, 413);

  const order = await call('POST', '/api/note-orders', { token: state.tokenA, form: formOf({ classLevel: 10, edition: 'cbse', utr: ' 4123 4567 8901 ' }, shot) });
  assert.equal(order.status, 201, JSON.stringify(order.data));
  assert.match(order.data.order.orderId, /^VA-\d{4}-0001$/);
  assert.equal(order.data.order.amount, 499);
  assert.equal(order.data.order.status, 'PENDING');
  assert.equal(order.data.order.utr, '412345678901');
  assert.equal(order.data.verificationHours, 12);
  state.orderA = order.data.order;
  const stored = await NoteOrder.findById(state.orderA.id).lean();
  assert.ok(stored.screenshot.publicId.startsWith('vettri/_e2e/payments/'));
  assert.equal(stored.screenshot.deliveryType, 'authenticated');

  const dup = await call('POST', '/api/note-orders', { token: state.tokenA, form: formOf({ classLevel: 10, edition: 'cbse' }, shot) });
  assert.equal(dup.status, 409);
  assert.equal(dup.data.code, 'ORDER_PENDING');

  // price change afterwards does not touch the existing order
  await call('PUT', '/api/admin/notes/settings', { token: adminToken, json: { prices: { class10: 999 } } });
  const mine = await call('GET', '/api/note-orders/mine', { token: state.tokenA });
  assert.equal(mine.data.orders[0].amount, 499);
  assert.equal((await call('GET', '/api/notes/checkout-info?classLevel=10', { token: state.tokenA })).data.amount, 999);
  await call('PUT', '/api/admin/notes/settings', { token: adminToken, json: { prices: { class10: 499 } } });
});

test('admin reviews: screenshot viewer, duplicate UTR warning, reject needs reason', async () => {
  state.tokenB = await registerStudent('Babu Student', '9123456780');
  const orderB = await call('POST', '/api/note-orders', {
    token: state.tokenB,
    form: formOf({ classLevel: 10, edition: 'matric', utr: '412345678901' }, { screenshot: { buffer: PNG, type: 'image/png', name: 'pay.png' } }),
  });
  assert.equal(orderB.status, 201);
  state.orderB = orderB.data.order;

  const list = await call('GET', '/api/admin/notes/orders?status=PENDING', { token: adminToken });
  assert.equal(list.data.total, 2);
  const a = list.data.orders.find((o) => o.orderId === state.orderA.orderId);
  assert.deepEqual(a.duplicateUtrOrders, [state.orderB.orderId]);
  assert.equal((await call('GET', '/api/admin/notes/orders/pending-count', { token: adminToken })).data.count, 2);
  assert.equal((await call('GET', `/api/admin/notes/orders?q=9876543210`, { token: adminToken })).data.total, 1);
  assert.equal((await call('GET', `/api/admin/notes/orders?q=${state.orderB.orderId}`, { token: adminToken })).data.total, 1);

  const shot = await call('GET', `/api/admin/notes/orders/${state.orderA.id}/screenshot`, { token: adminToken });
  assert.equal(shot.status, 200);
  const img = await fetchBinary(shot.data.url);
  assert.equal(img.status, 200);
  assert.equal(img.buf.slice(1, 4).toString(), 'PNG');

  const noReason = await call('PATCH', `/api/admin/notes/orders/${state.orderB.id}/reject`, { token: adminToken, json: {} });
  assert.equal(noReason.status, 400);
});

test('approve -> student opens PDF (edition rule) -> revoke -> access gone', async () => {
  const approve = await call('PATCH', `/api/admin/notes/orders/${state.orderA.id}/approve`, { token: adminToken });
  assert.equal(approve.status, 200, JSON.stringify(approve.data));
  assert.equal(approve.data.order.status, 'APPROVED');
  const stored = await NoteOrder.findById(state.orderA.id).lean();
  assert.equal(String(stored.reviewedBy), String(state.admin._id));
  assert.ok(stored.reviewedAt && stored.screenshotDeleteAfter);
  const days = Math.round((stored.screenshotDeleteAfter - stored.reviewedAt) / 86400000);
  assert.equal(days, 90);
  assert.equal((await call('PATCH', `/api/admin/notes/orders/${state.orderA.id}/approve`, { token: adminToken })).status, 409, 'cannot approve twice');
  assert.equal(await NoteAccess.countDocuments({ revokedAt: null }), 1);

  const open = await call('GET', `/api/notes/${state.cbse.id}/access`, { token: state.tokenA });
  assert.equal(open.status, 200, JSON.stringify(open.data));
  assert.equal(open.data.watermark, '9876543210');
  const pdf = await fetchBinary(open.data.url);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.buf.slice(0, 5).toString(), '%PDF-');

  // CBSE access does not unlock Matriculation (same price, one edition) but unlocks "both" notes
  assert.equal((await call('GET', `/api/notes/${state.matric.id}/access`, { token: state.tokenA })).status, 403);
  assert.equal((await call('GET', `/api/notes/${state.sample.id}/access`, { token: state.tokenA })).status, 200);
  // class 12 is a different class
  const c12 = await Note.findOne({ classLevel: 12 });
  assert.equal((await call('GET', `/api/notes/${c12._id}/access`, { token: state.tokenA })).status, 403);

  const lib = await call('GET', '/api/notes/mine', { token: state.tokenA });
  assert.deepEqual(lib.data.notes.map((n) => n.title).sort(), ['CBSE Real Numbers', 'Draft Note'].filter((t) => t !== 'Draft Note').concat(['Free Sample']).sort());

  // manual grant for the other edition is easy
  const grant = await call('POST', '/api/admin/notes/access/grant', { token: adminToken, json: { phone: '9876543210', classLevel: 10, edition: 'matric' } });
  assert.equal(grant.status, 201);
  assert.equal((await call('GET', `/api/notes/${state.matric.id}/access`, { token: state.tokenA })).status, 200);
  await call('POST', '/api/admin/notes/access/revoke', { token: adminToken, json: { accessId: grant.data.access.id } });
  assert.equal((await call('GET', `/api/notes/${state.matric.id}/access`, { token: state.tokenA })).status, 403);

  // revoke the order's access
  const detail = await call('GET', `/api/admin/notes/orders/${state.orderA.id}`, { token: adminToken });
  const active = detail.data.access.find((x) => x.grantedByOrder === state.orderA.id && !x.revokedAt);
  const revoke = await call('POST', '/api/admin/notes/access/revoke', { token: adminToken, json: { accessId: active.id } });
  assert.equal(revoke.status, 200);
  const after = await call('GET', `/api/notes/${state.cbse.id}/access`, { token: state.tokenA });
  assert.equal(after.status, 403);
  assert.equal((await call('GET', '/api/notes/mine', { token: state.tokenA })).data.notes.length, 0);
  assert.equal((await call('POST', '/api/admin/notes/access/revoke', { token: adminToken, json: { accessId: active.id } })).status, 404);
});

test('reject -> student sees reason -> re-upload -> pending; deleting a rejected order removes its asset', async () => {
  const reject = await call('PATCH', `/api/admin/notes/orders/${state.orderB.id}/reject`, { token: adminToken, json: { reason: 'Screenshot is blurry' } });
  assert.equal(reject.status, 200);
  const before = await NoteOrder.findById(state.orderB.id).lean();
  assert.ok(before.screenshotDeleteAfter);
  const mine = await call('GET', '/api/note-orders/mine', { token: state.tokenB });
  assert.equal(mine.data.orders[0].status, 'REJECTED');
  assert.equal(mine.data.orders[0].rejectReason, 'Screenshot is blurry');

  const re = await call('POST', `/api/note-orders/${state.orderB.id}/resubmit`, { token: state.tokenB, form: formOf({ utr: '999888777666' }, { screenshot: { buffer: PNG, type: 'image/png', name: 'again.png' } }) });
  assert.equal(re.status, 200, JSON.stringify(re.data));
  assert.equal(re.data.order.status, 'PENDING');
  const after = await NoteOrder.findById(state.orderB.id).lean();
  assert.notEqual(after.screenshot.publicId, before.screenshot.publicId, 'screenshot replaced');
  assert.equal(after.resubmitCount, 1);
  // old asset deleted
  await assert.rejects(cloudinary.api.resource(before.screenshot.publicId, { resource_type: 'image', type: 'authenticated' }));
  // a non-rejected order cannot be re-submitted or deleted
  assert.equal((await call('POST', `/api/note-orders/${state.orderB.id}/resubmit`, { token: state.tokenB, form: formOf({}, { screenshot: { buffer: PNG, type: 'image/png', name: 'x.png' } }) })).status, 409);
  assert.equal((await call('DELETE', `/api/admin/notes/orders/${state.orderB.id}`, { token: adminToken })).status, 409);

  await call('PATCH', `/api/admin/notes/orders/${state.orderB.id}/reject`, { token: adminToken, json: { reason: 'Wrong amount' } });
  const doomed = await NoteOrder.findById(state.orderB.id).lean();
  const del = await call('DELETE', `/api/admin/notes/orders/${state.orderB.id}`, { token: adminToken });
  assert.equal(del.status, 200);
  await assert.rejects(cloudinary.api.resource(doomed.screenshot.publicId, { resource_type: 'image', type: 'authenticated' }));
  assert.equal(await NoteOrder.countDocuments({ _id: state.orderB.id }), 0);
});

test('90-day screenshot cleanup deletes the asset and keeps the order', async () => {
  const orderA = await NoteOrder.findById(state.orderA.id);
  const publicId = orderA.screenshot.publicId;
  assert.equal((await purgeExpiredScreenshots()).deleted, 0, 'not due yet');
  orderA.screenshotDeleteAfter = new Date(Date.now() - 1000);
  await orderA.save();
  const result = await purgeExpiredScreenshots();
  assert.equal(result.deleted, 1);
  const kept = await NoteOrder.findById(state.orderA.id).lean();
  assert.equal(kept.screenshot.publicId, '');
  assert.ok(kept.screenshot.deletedAt);
  await assert.rejects(cloudinary.api.resource(publicId, { resource_type: 'image', type: 'authenticated' }));
  assert.equal((await call('GET', `/api/admin/notes/orders/${state.orderA.id}/screenshot`, { token: adminToken })).status, 404);
});

test('forgot password: admin temp password forces a change; manual grant creates accounts', async () => {
  const student = await NoteStudent.findOne({ phone: '9876543210' });
  const reset = await call('POST', `/api/admin/notes/students/${student._id}/reset-password`, { token: adminToken });
  assert.equal(reset.status, 200);
  assert.ok(reset.data.tempPassword.length >= 8);
  assert.equal((await call('GET', '/api/notes/mine', { token: state.tokenA })).status, 401, 'old sessions are signed out');
  const login = await call('POST', '/api/notes/auth/login', { json: { phone: '9876543210', password: reset.data.tempPassword } });
  assert.equal(login.status, 200);
  assert.equal(login.data.student.mustChangePassword, true);
  const blocked = await call('GET', '/api/notes/mine', { token: login.data.token });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.code, 'PASSWORD_CHANGE_REQUIRED');
  const changed = await call('POST', '/api/notes/auth/change-password', { token: login.data.token, json: { currentPassword: reset.data.tempPassword, newPassword: 'brandNew1' } });
  assert.equal(changed.status, 200);
  assert.equal((await call('GET', '/api/notes/mine', { token: changed.data.token })).status, 200);
  assert.equal((await call('POST', '/api/notes/auth/login', { json: { phone: '9876543210', password: 'wrong' } })).status, 400);

  const manual = await call('POST', '/api/admin/notes/access/grant', { token: adminToken, json: { phone: '9555555555', name: 'Walk In', classLevel: 12, edition: 'cbse' } });
  assert.equal(manual.status, 201);
  assert.ok(manual.data.tempPassword, 'new account gets a temporary password to share on WhatsApp');
  assert.equal(manual.data.access.edition, 'both', 'class 12 is always both');
  const tmp = await call('POST', '/api/notes/auth/login', { json: { phone: '9555555555', password: manual.data.tempPassword } });
  assert.equal(tmp.data.student.mustChangePassword, true);
});

test('auth separation: student tokens cannot reach admin APIs; admin APIs need a token', async () => {
  const tokenC = await registerStudent('Chitra', '9000011111');
  assert.ok([401, 403].includes((await call('GET', '/api/admin/notes/orders', { token: tokenC })).status));
  assert.equal((await call('GET', '/api/admin/notes/orders')).status, 401);
  assert.equal((await call('POST', '/api/notes/auth/register', { json: { name: 'Dup', phone: '9000011111', password: 'abcdef' } })).status, 409);
  assert.equal((await call('POST', '/api/notes/auth/register', { json: { name: 'Bad', phone: '12345', password: 'abcdef' } })).status, 400);
});

test('rate limit on opening notes triggers (per student) and samples are limited per IP', async () => {
  const token = await registerStudent('Limit Tester', '9333333333');
  process.env.NOTES_ACCESS_LIMIT_PER_HOUR = '3';
  try {
    const codes = [];
    for (let i = 0; i < 5; i += 1) codes.push((await call('GET', `/api/notes/${state.sample.id}/access`, { token })).status);
    assert.deepEqual(codes, [200, 200, 200, 429, 429]);
    const body = await call('GET', `/api/notes/${state.sample.id}/access`, { token });
    assert.equal(body.data.code, 'OPEN_LIMIT');
  } finally { delete process.env.NOTES_ACCESS_LIMIT_PER_HOUR; }
});

test('replacing a PDF and deleting a note delete the Cloudinary assets', async () => {
  const before = await Note.findById(state.matric.id).lean();
  const replaced = await call('PATCH', `/api/admin/notes/${state.matric.id}`, {
    token: adminToken,
    form: formOf({ title: 'Matric Real Numbers v2' }, { pdf: { buffer: await makePdf('matric v2', 3), type: 'application/pdf', name: 'v2.pdf' } }),
  });
  assert.equal(replaced.status, 200, JSON.stringify(replaced.data));
  const mid = await Note.findById(state.matric.id).lean();
  assert.notEqual(mid.cloudinaryPublicId, before.cloudinaryPublicId);
  await assert.rejects(cloudinary.api.resource(before.cloudinaryPublicId, { resource_type: 'raw', type: 'authenticated' }), 'old PDF removed on replace');
  assert.ok((await cloudinary.api.resource(mid.cloudinaryPublicId, { resource_type: 'raw', type: 'authenticated' })).bytes > 0);

  const del = await call('DELETE', `/api/admin/notes/${state.matric.id}`, { token: adminToken });
  assert.equal(del.status, 200);
  await assert.rejects(cloudinary.api.resource(mid.cloudinaryPublicId, { resource_type: 'raw', type: 'authenticated' }), 'PDF removed on delete');
  await assert.rejects(cloudinary.api.resource(mid.coverPublicId, { resource_type: 'image', type: 'upload' }), 'cover removed on delete');

  // reorder + flags
  const reorder = await call('PATCH', '/api/admin/notes/reorder', { token: adminToken, json: { items: [{ id: state.cbse.id, order: 50 }, { id: state.sample.id, order: 40 }] } });
  assert.equal(reorder.status, 200);
  const flags = await call('PATCH', `/api/admin/notes/${state.cbse.id}/flags`, { token: adminToken, json: { isSample: true } });
  assert.equal(flags.data.note.isSample, true);
});

test('free-sample click counter: anonymous, only known buttons, shows in admin usage', async () => {
  for (const source of ['bar', 'header', 'hero', 'sticky', 'section', 'hero']) {
    const r = await call('POST', '/api/notes/sample-click', { json: { board: 'cbse', source } });
    assert.equal(r.status, 204, source);
  }
  assert.equal((await call('POST', '/api/notes/sample-click', { json: { board: 'icse', source: 'hero' } })).status, 400, 'unknown board');
  assert.equal((await call('POST', '/api/notes/sample-click', { json: { board: 'matric', source: 'section' } })).status, 204, 'matric sample');
  assert.equal((await call('POST', '/api/notes/sample-click', { json: { board: 'cbse', source: 'x' } })).status, 400, 'unknown button');
  const usage = await call('GET', '/api/admin/notes/usage', { token: adminToken });
  assert.equal(usage.data.usage.sampleClicks, 6);
  const saved = await mongoose.connection.db.collection('notecounters').find({ key: /^sample-click-/ }).toArray();
  assert.ok(saved.every((row) => Object.keys(row).every((k) => ['_id', 'key', 'seq', '__v'].includes(k))), 'only counters are stored, no personal data');
});