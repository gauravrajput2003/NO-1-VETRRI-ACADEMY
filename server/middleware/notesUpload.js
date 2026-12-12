const multer = require('multer');
const {
  SCREENSHOT_MAX_BYTES, maxPdfBytes, pdfTooLargeMessage,
} = require('../utils/notesHelpers');

/**
 * Notes-store uploads. Memory storage is fine: PDFs are capped at 10MB (free Cloudinary plan),
 * screenshots at 5MB. Real content checks (magic bytes) happen in the controllers.
 */
const PDF_MIME = ['application/pdf'];
const IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'];

const rejection = (message) => Object.assign(new Error(message), { status: 400, isUploadError: true });

const notesFileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxPdfBytes(), files: 2, fields: 20 },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'pdf') {
      return PDF_MIME.includes(file.mimetype) ? cb(null, true) : cb(rejection('Only PDF files are allowed for notes.'));
    }
    if (file.fieldname === 'cover' || file.fieldname === 'qr') {
      return IMAGE_MIME.includes(file.mimetype) ? cb(null, true) : cb(rejection('Images must be JPG, PNG or WebP.'));
    }
    return cb(rejection('Unexpected file field.'));
  },
});

const screenshotUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: SCREENSHOT_MAX_BYTES, files: 1, fields: 10 },
  fileFilter: (req, file, cb) => {
    if (file.fieldname !== 'screenshot') return cb(rejection('Unexpected file field.'));
    return [...IMAGE_MIME, 'application/pdf'].includes(file.mimetype)
      ? cb(null, true)
      : cb(rejection('Please send your payment screenshot as a JPG, PNG or WebP picture.'));
  },
});

// Converts multer failures into the project's { success, message } shape.
const runUpload = (middleware) => (req, res, next) => middleware(req, res, (error) => {
  if (!error) return next();
  if (error.code === 'LIMIT_FILE_SIZE') {
    const message = error.field === 'pdf' ? pdfTooLargeMessage() : 'This file is too big. Please send a file under 5 MB.';
    return res.status(413).json({ success: false, message });
  }
  if (error instanceof multer.MulterError) return res.status(400).json({ success: false, message: 'We could not use this file. Please check it and try again.' });
  if (error.isUploadError) return res.status(400).json({ success: false, message: error.message });
  return next(error);
});

module.exports = {
  uploadNoteFiles: runUpload(notesFileUpload.fields([{ name: 'pdf', maxCount: 1 }, { name: 'cover', maxCount: 1 }])),
  uploadQrImage: runUpload(notesFileUpload.fields([{ name: 'qr', maxCount: 1 }])),
  uploadScreenshot: runUpload(screenshotUpload.single('screenshot')),
};
