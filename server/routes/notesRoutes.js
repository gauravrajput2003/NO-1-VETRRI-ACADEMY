const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const c = require('../controllers/notesController');
const { requireNoteStudent, requireNoteStudentAny, optionalNoteStudent } = require('../middleware/notesAuth');
const { notesAuthLimiter, notesRegisterLimiter, notesAccessLimiter, notesSampleClickLimiter } = require('../middleware/rateLimiter');

const check = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ success: false, message: errors.array()[0].msg, errors: errors.array() });
  next();
};

// Public (metadata only)
router.get('/', optionalNoteStudent, c.listNotes);
router.get('/settings', c.getPublicSettings);
router.post('/sample-click', notesSampleClickLimiter, c.recordSampleClick);

// Student auth
router.post('/auth/register', notesRegisterLimiter, [
  body('name').trim().notEmpty().withMessage('Please enter your name.'),
  body('phone').trim().notEmpty().withMessage('Please enter your mobile number.'),
  body('password').isString().isLength({ min: 6, max: 72 }).withMessage('Password must be at least 6 characters.'),
  check,
], c.registerStudent);
router.post('/auth/login', notesAuthLimiter, c.loginStudent);
router.get('/auth/me', requireNoteStudentAny, c.getMyProfile);
router.post('/auth/change-password', requireNoteStudentAny, c.changePassword);

// Student (authenticated)
router.get('/checkout-info', requireNoteStudent, c.getCheckoutInfo);
router.get('/mine', requireNoteStudent, c.getMyLibrary);

// Open a note. Anonymous callers may only open samples; everything is rate-limited.
router.get('/:id/access', optionalNoteStudent, notesAccessLimiter, c.openNote);

module.exports = router;