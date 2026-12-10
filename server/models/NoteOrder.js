const mongoose = require('mongoose');

const noteOrderSchema = new mongoose.Schema(
  {
    orderId: { type: String, required: true, unique: true }, // VA-2026-0001
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'NoteStudent', required: true, index: true },
    // Snapshot at purchase time (the student may later edit their profile).
    studentInfo: {
      name: { type: String, required: true },
      phone: { type: String, required: true },
      email: { type: String, default: '' },
    },
    classLevel: { type: Number, enum: [10, 12], required: true },
    edition: { type: String, enum: ['cbse', 'matric', 'both'], required: true },
    amount: { type: Number, required: true, min: 1 }, // price when the order was placed
    utr: { type: String, trim: true, uppercase: true, default: '', index: true },
    screenshot: {
      publicId: { type: String, default: '' },
      resourceType: { type: String, default: 'image' },
      deliveryType: { type: String, default: 'authenticated' },
      format: { type: String, default: '' },
      bytes: { type: Number, default: 0 },
      deletedAt: { type: Date },
    },
    status: { type: String, enum: ['PENDING', 'APPROVED', 'REJECTED'], default: 'PENDING', index: true },
    rejectReason: { type: String, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    resubmitCount: { type: Number, default: 0 },
    // Set when the order is approved/rejected; the cleanup job removes the screenshot after this.
    screenshotDeleteAfter: { type: Date, index: true },
  },
  { timestamps: true },
);

noteOrderSchema.index({ status: 1, createdAt: -1 });
// One payment under review per student per class (also closes the double-submit race).
noteOrderSchema.index({ student: 1, classLevel: 1 }, { unique: true, partialFilterExpression: { status: 'PENDING' } });

module.exports = mongoose.model('NoteOrder', noteOrderSchema);