const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

// Notes-store buyers. Deliberately separate from User (school portal accounts).
const noteStudentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, required: true, unique: true, trim: true }, // normalised 10 digits
    email: { type: String, trim: true, lowercase: true, default: '' },
    password: { type: String, required: true, select: false },
    mustChangePassword: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

noteStudentSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

noteStudentSchema.methods.matchPassword = function matchPassword(plain) {
  return bcrypt.compare(plain, this.password);
};

noteStudentSchema.methods.toPublic = function toPublic() {
  return { id: String(this._id), name: this.name, phone: this.phone, email: this.email, mustChangePassword: Boolean(this.mustChangePassword) };
};

module.exports = mongoose.model('NoteStudent', noteStudentSchema);