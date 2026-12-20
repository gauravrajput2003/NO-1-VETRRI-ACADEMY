const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const Doubt = require('../models/Doubt');
const User = require('../models/User');
const { listTeacherSummaries } = require('../controllers/doubtController');

const run = async (user, query = {}) => {
  let code = 200; let body;
  const res = { status(c) { code = c; return this; }, json(b) { body = b; return this; } };
  await listTeacherSummaries({ user, query }, res);
  return { code, body };
};

test('admin sees one row per teacher with counts; others are refused', async (t) => {
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });

  const mk = (name, role, i) => User.collection.insertOne({ name, role, username: `${role}${i}`, email: `${role}${i}@x.com` });
  const [{ insertedId: swathi }, { insertedId: indhu }, { insertedId: s1 }, { insertedId: s2 }] = await Promise.all([
    mk('Swathi', 'teacher', 1), mk('Indhu', 'teacher', 2), mk('Stu1', 'student', 3), mk('Stu2', 'student', 4),
  ]);
  const base = { description: 'd', status: 'open', isDeleted: false };
  await Doubt.collection.insertMany([
    { ...base, title: 'A', studentId: s1, assignedTeachers: [swathi], lastActivityAt: new Date('2025-01-02') },
    { ...base, title: 'B', studentId: s2, assignedTeachers: [swathi], status: 'resolved', lastActivityAt: new Date('2025-01-03') },
    { ...base, title: 'C', studentId: s1, assignedTeachers: [indhu], lastActivityAt: new Date('2025-01-05') },
    { ...base, title: 'Gone', studentId: s1, assignedTeachers: [indhu], isDeleted: true },
  ]);

  const { code, body } = await run({ role: 'admin' });
  assert.equal(code, 200);
  assert.deepEqual(body.teachers.map((r) => r.teacher.name), ['Indhu', 'Swathi']);
  const sw = body.teachers.find((r) => r.teacher.name === 'Swathi');
  assert.equal(sw.doubtCount, 2);
  assert.equal(sw.studentCount, 2);
  assert.equal(sw.openCount, 1);
  assert.equal(sw.lastTitle, 'B');
  assert.equal(body.teachers.find((r) => r.teacher.name === 'Indhu').doubtCount, 1);

  assert.equal((await run({ role: 'teacher' })).code, 403);
  assert.equal((await run({ role: 'student' })).code, 403);
});
