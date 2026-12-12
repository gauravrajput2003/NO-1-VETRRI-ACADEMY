const express = require('express');
const router = express.Router();
const c = require('../controllers/notesAdminController');
const { verifyToken } = require('../middleware/auth');
const { adminOnly } = require('../middleware/roleCheck');
const { uploadNoteFiles, uploadQrImage } = require('../middleware/notesUpload');

// Every route below needs an admin (existing User/JWT auth).
router.use(verifyToken, adminOnly);

// Static paths first, then /:id routes.
router.get('/subjects', c.listSubjects);
router.post('/subjects', c.addSubject);
router.get('/usage', c.getUsage);
router.get('/settings', c.getAdminSettings);
router.put('/settings', c.updateSettings);
router.post('/settings/qr', uploadQrImage, c.uploadQr);

router.get('/orders', c.listOrders);
router.get('/orders/pending-count', c.pendingCount);
router.get('/orders/:id', c.getOrder);
router.get('/orders/:id/screenshot', c.orderScreenshot);
router.patch('/orders/:id/approve', c.approveOrder);
router.patch('/orders/:id/reject', c.rejectOrder);
router.delete('/orders/:id', c.deleteOrder);

router.post('/access/grant', c.grantAccess);
router.post('/access/revoke', c.revokeAccess);
router.get('/students', c.listStudents);
router.post('/students/:id/reset-password', c.resetStudentPassword);

router.patch('/reorder', c.reorderNotes);
router.get('/', c.listNotes);
router.post('/', uploadNoteFiles, c.createNote);
router.get('/:id/access', c.openNoteAdmin);
router.patch('/:id/flags', c.setFlags);
router.patch('/:id', uploadNoteFiles, c.updateNote);
router.delete('/:id', c.deleteNote);

module.exports = router;