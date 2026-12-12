const mongoose = require('mongoose');

const noteCounterSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  seq: { type: Number, default: 0 },
});

// 'VA-2026-0001' - the sequence restarts every calendar year.
noteCounterSchema.statics.nextOrderId = async function nextOrderId(date = new Date()) {
  const year = date.getFullYear();
  const counter = await this.findOneAndUpdate(
    { key: `order-${year}` },
    { $inc: { seq: 1 } },
    { new: true, upsert: true },
  );
  return `VA-${year}-${String(counter.seq).padStart(4, '0')}`;
};

module.exports = mongoose.model('NoteCounter', noteCounterSchema);