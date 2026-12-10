const mongoose = require('mongoose');

const noteAccessSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'NoteStudent', required: true, index: true },
    classLevel: { type: Number, enum: [10, 12], required: true },
    edition: { type: String, enum: ['cbse', 'matric', 'both'], required: true },
    source: { type: String, enum: ['order', 'manual'], default: 'order' },
    grantedByOrder: { type: mongoose.Schema.Types.ObjectId, ref: 'NoteOrder' },
    grantedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    grantedAt: { type: Date, default: Date.now },
    revokedAt: { type: Date, default: null },
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

noteAccessSchema.index({ student: 1, classLevel: 1, revokedAt: 1 });

module.exports = mongoose.model('NoteAccess', noteAccessSchema);