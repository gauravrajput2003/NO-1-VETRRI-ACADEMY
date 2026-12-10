const crypto = require('crypto');

const PDF_MAX_MB_DEFAULT = 10; // Cloudinary free plan: 10MB for non-image files
const SCREENSHOT_MAX_BYTES = 5 * 1024 * 1024;
const COVER_MAX_BYTES = 3 * 1024 * 1024;

const maxPdfBytes = () => {
  const mb = Number(process.env.NOTES_MAX_PDF_MB);
  return (Number.isFinite(mb) && mb > 0 ? mb : PDF_MAX_MB_DEFAULT) * 1024 * 1024;
};
const maxPdfMb = () => Math.round((maxPdfBytes() / 1024 / 1024) * 10) / 10;
const pdfTooLargeMessage = () => `The PDF is larger than ${maxPdfMb()}MB. Compress the PDF below ${maxPdfMb()}MB, e.g. with ilovepdf.`;

// Indian mobile numbers: accept +91 / 0 prefixes and spaces, store the 10 digits.
const normalizePhone = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  const ten = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(ten) ? ten : '';
};

// WhatsApp numbers keep the country code (digits only). A bare 10-digit number gets 91.
const normalizeWhatsapp = (value) => {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : '';
};

const slugify = (value, fallback = 'item') => {
  const slug = String(value || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
  return slug || fallback;
};

const randomSuffix = () => crypto.randomBytes(5).toString('hex');

// Strip paths and control characters; this only ever labels downloads and DB rows.
const sanitizeFilename = (name = '') => String(name).split(/[\\/]/).pop().replace(/[^\w.\- ()]/g, '_').slice(0, 120);

const isPdfBuffer = (buffer) => Boolean(buffer && buffer.length > 8 && buffer.slice(0, 5).toString('latin1') === '%PDF-');

const detectImage = (buffer) => {
  if (!buffer || buffer.length < 12) return '';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buffer.slice(0, 4).toString('latin1') === 'RIFF' && buffer.slice(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return '';
};

const toBool = (value, fallback = undefined) => {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'boolean') return value;
  return ['true', '1', 'on', 'yes'].includes(String(value).toLowerCase());
};

// Temporary passwords avoid look-alike characters (0/O, 1/l/I).
const generateTempPassword = (length = 8) => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(length), (byte) => alphabet[byte % alphabet.length]).join('');
};

// One place that decides whether an Access record unlocks a note. Change the edition rule here.
const accessCoversNote = (access, note) => {
  if (!access || access.revokedAt) return false;
  if (access.classLevel !== note.classLevel) return false;
  return access.edition === 'both' || note.edition === 'both' || access.edition === note.edition;
};

const editionForOrder = (classLevel, requested) => {
  if (Number(classLevel) === 12) return 'both';
  return ['cbse', 'matric'].includes(requested) ? requested : '';
};

const priceKey = (classLevel) => `class${Number(classLevel)}`;

module.exports = {
  SCREENSHOT_MAX_BYTES, COVER_MAX_BYTES, maxPdfBytes, maxPdfMb, pdfTooLargeMessage,
  normalizePhone, normalizeWhatsapp, slugify, randomSuffix, sanitizeFilename,
  isPdfBuffer, detectImage, toBool, generateTempPassword, accessCoversNote, editionForOrder, priceKey,
};