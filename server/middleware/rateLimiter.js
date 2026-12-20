const rateLimit = require('express-rate-limit');
const { createHash } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { buildLoginLookup } = require('../utils/loginLookup');
const { studentIdFromRequest } = require('../utils/notesToken');

const authenticatedIds = new WeakMap();
function getAuthenticatedId(req) {
  if (req.user?.id) return req.user.id;
  if (authenticatedIds.has(req)) return authenticatedIds.get(req);
  let id = null;
  // The global limiter runs before route authentication. Verify the JWT here
  // instead of treating every logged-in parent's requests as anonymous IP traffic.
  const header = req.headers?.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : req.cookies?.token;
  if (token && process.env.JWT_SECRET) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (typeof decoded.id === 'string') id = decoded.id;
    } catch { /* Invalid/expired tokens retain the anonymous IP limit. */ }
  }
  authenticatedIds.set(req, id);
  return id;
}


// ─────────────────────────────────────────────
// AUTH / LOGIN RATE LIMITER
// ─────────────────────────────────────────────
//
// 10 failed login attempts per
// IP + normalized login identifier combination every 2 minutes.
//
// Successful logins are NOT counted.
// ─────────────────────────────────────────────

const authLimiter = rateLimit({
  windowMs: 2 * 60 * 1000,

  max: 10,

  keyGenerator: (req) => {
    const identifier = req.body?.identifier ?? req.body?.email ?? req.body?.mobile ?? '';
    const key = buildLoginLookup(identifier).key;
    const digest = createHash('sha256').update(key).digest('hex');

    const ip =
      req.ip ||
      req.socket.remoteAddress ||
      'unknown';

    return `login:${ip}:${digest}`;
  },

  skipSuccessfulRequests: true,

  message: {
    success: false,
    message:
      'Too many failed login attempts. Please try again after 2 minutes.',
  },

  standardHeaders: true,
  legacyHeaders: false,
});


// ─────────────────────────────────────────────
// GENERAL API RATE LIMITER
// ─────────────────────────────────────────────
//
// Authenticated user:
//     300 requests / minute
//
// Unauthenticated:
//     100 requests / minute per IP
//
// Health, preview and download are excluded.
// ─────────────────────────────────────────────

const generalLimiter = rateLimit({
  windowMs: 60 * 1000,

  limit: (req) => {
    // Authenticated user
    if (getAuthenticatedId(req)) {
      return 300;
    }

    // Unauthenticated request
    return 100;
  },

  keyGenerator: (req) => {
    // Authenticated users get their own limit
    const userId = getAuthenticatedId(req);
    if (userId) {
      return `user:${userId}`;
    }

    // Unauthenticated users are limited by IP
    const ip =
      req.ip ||
      req.socket.remoteAddress ||
      'unknown';

    return `ip:${ip}`;
  },

  skip: (req) => {
    return (
      req.path === '/api/health' ||
      // Login has its own failed-attempt limiter. Successful parents must not
      // exhaust a shared carrier/school IP's general request allowance.
      /^\/api\/auth\/login(?:\/(?:student|teacher|admin))?\/?$/.test(req.path) ||
      req.path.includes('/download') ||
      req.path.includes('/preview')
    );
  },

  message: {
    success: false,
    message:
      'Too many requests. Please try again later.',
  },

  standardHeaders: true,
  legacyHeaders: false,
});


// ─────────────────────────────────────────────
// ENQUIRY FORM RATE LIMITER
// ─────────────────────────────────────────────
//
// 5 enquiry submissions per IP per hour.
// ─────────────────────────────────────────────

const enquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,

  max: 5,

  keyGenerator: (req) => {
    const ip =
      req.ip ||
      req.socket.remoteAddress ||
      'unknown';

    return `enquiry:${ip}`;
  },

  message: {
    success: false,
    message:
      'Too many enquiry submissions. Please try again later.',
  },

  standardHeaders: true,
  legacyHeaders: false,
});



// -----------------------------------------------------------------------------
// NOTES STORE LIMITERS
// -----------------------------------------------------------------------------
// Failed notes-student logins: 10 per IP + phone per 2 minutes (successes not counted).
const notesAuthLimiter = rateLimit({
  windowMs: 2 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => {
    const digest = createHash('sha256').update(String(req.body?.phone ?? '').replace(/\D/g, '').slice(-10)).digest('hex');
    return `notes-login:${req.ip || req.socket.remoteAddress || 'unknown'}:${digest}`;
  },
  skipSuccessfulRequests: true,
  message: { success: false, message: 'Too many wrong tries. Please wait 2 minutes and try again.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// New notes accounts: 10 per IP per hour.
const notesRegisterLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => `notes-register:${req.ip || req.socket.remoteAddress || 'unknown'}`,
  message: { success: false, message: 'Too many accounts were made from this network. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Orders / re-uploads: 10 per student per hour.
const notesOrderLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: () => Number(process.env.NOTES_ORDER_LIMIT_PER_HOUR) || 10,
  keyGenerator: (req) => `notes-order:${req.noteStudent ? String(req.noteStudent._id) : (req.ip || 'unknown')}`,
  message: { success: false, message: 'You sent too many screenshots. Please try again after some time.' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Opening a note (issues a signed PDF link). Caps bandwidth abuse and account sharing:
// 30 opens per hour per student (anonymous sample previews: per IP).
const notesAccessLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: () => Number(process.env.NOTES_ACCESS_LIMIT_PER_HOUR) || 30,
  keyGenerator: (req) => {
    const studentId = req.noteStudent ? String(req.noteStudent._id) : studentIdFromRequest(req);
    return studentId ? `notes-open:${studentId}` : `notes-open-ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
  },
  message: { success: false, code: 'OPEN_LIMIT', message: 'You opened many notes in the last hour. Please try again after some time.' },
  standardHeaders: true,
  legacyHeaders: false,
});
// Free-sample click counter: 120 per IP per hour (it only adds 1 to a counter).
const notesSampleClickLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 120,
  keyGenerator: (req) => `notes-sample:${req.ip || req.socket.remoteAddress || 'unknown'}`,
  message: { success: false, message: 'Too many requests. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = {
  notesSampleClickLimiter,
  notesAuthLimiter,
  notesRegisterLimiter,
  notesOrderLimiter,
  notesAccessLimiter,
  authLimiter,
  generalLimiter,
  enquiryLimiter,
};
