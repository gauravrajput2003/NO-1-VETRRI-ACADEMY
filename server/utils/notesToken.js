const jwt = require('jsonwebtoken');

// Notes-store students use their own signing secret so a notes token can never be
// mistaken for a school-portal (User) token, and vice versa.
const secret = () => {
  const base = process.env.NOTES_JWT_SECRET || (process.env.JWT_SECRET ? `${process.env.JWT_SECRET}:notes-store` : '');
  if (!base) throw new Error('NOTES_JWT_SECRET (or JWT_SECRET) is not configured');
  return base;
};

const signNoteToken = (student) => jwt.sign(
  { sub: String(student._id), typ: 'note-student', tv: student.tokenVersion || 0 },
  secret(),
  { expiresIn: process.env.NOTES_JWT_EXPIRE || '30d' },
);

const verifyNoteToken = (token) => {
  const claims = jwt.verify(token, secret());
  if (claims.typ !== 'note-student') throw new Error('Wrong token type');
  return claims;
};

const bearerToken = (req) => {
  const header = req.headers?.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7) : '';
};

// Used by rate limiters (cheap, no DB): returns the student id or ''.
const studentIdFromRequest = (req) => {
  const token = bearerToken(req);
  if (!token) return '';
  try { return verifyNoteToken(token).sub || ''; } catch { return ''; }
};

module.exports = { signNoteToken, verifyNoteToken, bearerToken, studentIdFromRequest };