const mongoose = require('mongoose');

const noteSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    classLevel: { type: Number, enum: [10, 12], required: true },
    subject: { type: String, required: true, trim: true, maxlength: 60 },
    // Class 10: cbse | matric | both. Class 12 notes are normally "both".
    edition: { type: String, enum: ['cbse', 'matric', 'both'], default: 'both' },
    description: { type: String, trim: true, maxlength: 500, default: '' },
    // Private PDF. Never returned by public endpoints. Empty on seeded drafts until a PDF is uploaded.
    storageProvider: { type: String, default: 'cloudinary' },
    cloudinaryPublicId: { type: String, default: '' },
    resourceType: { type: String, default: 'raw' },
    originalFilename: { type: String, default: '' },
    fileSize: { type: Number, default: 0 },
    pageCount: { type: Number, default: 0 },
    // Cover is a public marketing image (or a /notes/... path bundled with the client).
    coverUrl: { type: String, default: '' },
    coverPublicId: { type: String, default: '' },
    coverBytes: { type: Number, default: 0 },
    isSample: { type: Boolean, default: false },
    isPublished: { type: Boolean, default: false },
    order: { type: Number, default: 0 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

noteSchema.index({ classLevel: 1, isPublished: 1, order: 1, createdAt: 1 });
noteSchema.index({ classLevel: 1, subject: 1 });

module.exports = mongoose.model('Note', noteSchema);