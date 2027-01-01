'use strict';
// 2026-12-21: checkRef كان بيرمي «غير موجود» على صف حقيقي مش محمّل في الموديل (بلاغ فورم النزاعات).
// الحراسة: الصف بيتقرا من القاعدة قبل الحكم، وفحص الرؤية بعده هو اللي يرفض، والرسالة واحدة للحالتين.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const start = src.indexOf('function checkRef(');
const end = src.indexOf('function trailerRef(');
assert.ok(start > 0 && end > start, 'checkRef مش موجود أو ترتيبه اتغير');
const body = src.slice(start, end);
const throwLine = body.split('\n').find((l) => l.includes('throw') && l.includes('غير موجود'));

test('checkRef بيقرا الصف من القاعدة لما يغيب عن الموديل', () => {
  const iModel = body.indexOf('comp.R[f.ref]');
  const iDb = body.indexOf('WHERE code=?');
  assert.ok(iModel > 0 && iDb > 0, 'مفيش قراءة من القاعدة');
  assert.ok(throwLine, 'مفيش سطر رمي «غير موجود»');
  const iThrow = body.indexOf(throwLine);
  assert.ok(iModel < iDb && iDb < iThrow, 'القراءة من القاعدة لازم تكون قبل رمي «غير موجود»');
});

test('الحالتين بنفس الرسالة — مفيش رسالة صلاحيات منفصلة تسرّب وجود الصف', () => {
  const throws = body.split('\n').filter((l) => l.includes('throw') && l.includes('غير موجود'));
  assert.strictEqual(throws.length, 2, 'عدد رسائل «غير موجود»: ' + throws.length);
});
