const mongoose = require('mongoose');

// Singleton document (key: 'default').
const notesSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'default', unique: true },
    prices: {
      class10: { type: Number, default: 0, min: 0 }, // 0 = not set; checkout is disabled
      class12: { type: Number, default: 0, min: 0 },
    },
    upiId: { type: String, trim: true, default: '' },
    payeeName: { type: String, trim: true, default: '' },
    qrImageUrl: { type: String, default: '' },
    qrImagePublicId: { type: String, default: '' },
    whatsappNumber: { type: String, trim: true, default: '' }, // digits with country code
    supportText: { type: String, trim: true, maxlength: 300, default: '' },
    verificationHours: { type: Number, default: 24, min: 1, max: 168 },
    // Optional marketing text for the store page. Hidden on the page while empty.
    verificationTime: { type: String, trim: true, maxlength: 80, default: '' }, // e.g. "within 24 hours"
    guaranteeText: { type: String, trim: true, maxlength: 200, default: '' },
  },
  { timestamps: true },
);

module.exports = mongoose.model('NotesSettings', notesSettingsSchema);