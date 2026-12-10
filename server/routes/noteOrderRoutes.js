const express = require('express');
const router = express.Router();
const c = require('../controllers/noteOrderController');
const { requireNoteStudent } = require('../middleware/notesAuth');
const { uploadScreenshot } = require('../middleware/notesUpload');
const { notesOrderLimiter } = require('../middleware/rateLimiter');

router.use(requireNoteStudent);
router.post('/', notesOrderLimiter, uploadScreenshot, c.createOrder);
router.get('/mine', c.myOrders);
router.post('/:id/resubmit', notesOrderLimiter, uploadScreenshot, c.resubmitOrder);

module.exports = router;