const NoteStudent = require('../models/NoteStudent');
const { verifyNoteToken, bearerToken } = require('../utils/notesToken');

const loadStudent = async (req) => {
  const token = bearerToken(req);
  if (!token) return { error: 'Please log in to continue.' };
  let claims;
  try { claims = verifyNoteToken(token); } catch (error) {
    return { error: error.name === 'TokenExpiredError' ? 'Session expired. Please log in again.' : 'Please log in again.' };
  }
  const student = await NoteStudent.findById(claims.sub);
  if (!student || !student.isActive) return { error: 'We could not find your account. Please contact the academy.' };
  if ((claims.tv || 0) !== (student.tokenVersion || 0)) return { error: 'Session expired. Please log in again.' };
  return { student };
};

const guard = ({ allowPasswordChange }) => async (req, res, next) => {
  try {
    const { student, error } = await loadStudent(req);
    if (error) return res.status(401).json({ success: false, message: error });
    if (student.mustChangePassword && !allowPasswordChange) {
      return res.status(403).json({ success: false, code: 'PASSWORD_CHANGE_REQUIRED', message: 'Please set a new password to continue.' });
    }
    req.noteStudent = student;
    next();
  } catch (error) { next(error); }
};

// Normal student routes.
const requireNoteStudent = guard({ allowPasswordChange: false });
// /me and change-password stay reachable while a temporary password is active.
const requireNoteStudentAny = guard({ allowPasswordChange: true });

// Attaches req.noteStudent when a valid token is present, otherwise continues anonymously.
const optionalNoteStudent = async (req, res, next) => {
  try {
    const { student } = await loadStudent(req);
    if (student && !student.mustChangePassword) req.noteStudent = student;
    next();
  } catch (error) { next(error); }
};

module.exports = { requireNoteStudent, requireNoteStudentAny, optionalNoteStudent };
