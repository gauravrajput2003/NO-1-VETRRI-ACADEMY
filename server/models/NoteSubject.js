const mongoose = require('mongoose');

const noteSubjectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    slug: { type: String, required: true, unique: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model('NoteSubject', noteSubjectSchema);