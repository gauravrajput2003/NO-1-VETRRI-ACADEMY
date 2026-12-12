/**
 * Step-0 smoke test: can an AUTHENTICATED PDF be uploaded and opened via a signed URL
 * on this Cloudinary account (free plan)? Works only under vettri/_e2e and cleans up.
 *
 *   node scripts/cloudinarySmoke.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const PDFDocument = require('pdfkit');
const cloudinary = require('../config/cloudinary');

const FOLDER = 'vettri/_e2e/smoke';

const makePdf = () => new Promise((resolve) => {
  const doc = new PDFDocument();
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  doc.on('end', () => resolve(Buffer.concat(chunks)));
  doc.fontSize(24).text('Vettri notes smoke test');
  doc.end();
});

const upload = (buffer, options) => new Promise((resolve, reject) => {
  cloudinary.uploader.upload_stream(options, (e, r) => (e ? reject(e) : resolve(r))).end(buffer);
});

const probe = async (label, url, headers = {}) => {
  try {
    const res = await fetch(url, { headers, redirect: 'follow' });
    const buf = Buffer.from(await res.arrayBuffer());
    console.log(`[${label}] status=${res.status} type=${res.headers.get('content-type')} bytes=${buf.length} startsWithPDF=${buf.slice(0, 5).toString() === '%PDF-'} cors=${res.headers.get('access-control-allow-origin')} err=${res.headers.get('x-cld-error') || ''}`);
    return res.status === 200 && buf.slice(0, 5).toString() === '%PDF-';
  } catch (e) {
    console.log(`[${label}] FAILED`, e.message);
    return false;
  }
};

(async () => {
  const pdf = await makePdf();
  let publicId;
  try {
    const result = await upload(pdf, {
      folder: FOLDER, resource_type: 'raw', type: 'authenticated',
      public_id: `smoke-${Date.now()}.pdf`, use_filename: false, overwrite: false,
    });
    publicId = result.public_id;
    console.log('uploaded', { public_id: result.public_id, type: result.type, resource_type: result.resource_type, bytes: result.bytes });

    // A) plain URL must NOT work (that's the privacy guarantee)
    const plain = cloudinary.url(publicId, { resource_type: 'raw', type: 'upload', secure: true });
    await probe('A public /upload/ url (expect 404/401)', plain);
    const unsigned = cloudinary.url(publicId, { resource_type: 'raw', type: 'authenticated', secure: true });
    await probe('B unsigned authenticated url (expect 401/403/404)', unsigned);

    // C) signature-only delivery URL (no expiry)
    const signed = cloudinary.url(publicId, { resource_type: 'raw', type: 'authenticated', sign_url: true, secure: true });
    const okSigned = await probe('C signed delivery url (no expiry)', signed);

    // D) expiring API download url
    const expires = Math.floor(Date.now() / 1000) + 600;
    const dl = cloudinary.utils.private_download_url(publicId, '', { resource_type: 'raw', type: 'authenticated', expires_at: expires });
    const okDl = await probe('D private_download_url (expires 10m)', dl);
    const dlInline = cloudinary.utils.private_download_url(publicId, '', { resource_type: 'raw', type: 'authenticated', expires_at: expires, attachment: false });
    console.log('D url host:', new URL(dl).host, '| same as inline?', dl === dlInline);

    // E) CORS preflight-ish check for browser fetch (pdf.js) from the dev origin
    await probe('E signed delivery w/ Origin', signed, { Origin: 'http://localhost:5173' });
    await probe('F api download w/ Origin', dl, { Origin: 'http://localhost:5173' });

    console.log(okSigned || okDl ? 'RESULT: PDF delivery WORKS' : 'RESULT: PDF delivery BLOCKED - see x-cld-error above');
  } catch (e) {
    console.log('ERROR', e.message, e.http_code || '');
  } finally {
    if (publicId) {
      const del = await cloudinary.uploader.destroy(publicId, { resource_type: 'raw', type: 'authenticated', invalidate: true });
      console.log('cleanup', del);
    }
  }
})();
