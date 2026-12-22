'use strict';
// لو فيه ملف APK فعلي على الديسك → بنخدمه هو (200 بالملف)، والسجل احتياطي.
// 2026-12-22: التيست كان بيعتمد على وجود APK كبير (٦٤ ميجا) في الشجرة — في نسخة من غير الملف
// (كلون جزئي أو blob ناقص) كان بيفشل من غير أي عيب في الكود. بقى بيعمل ملف تجريبي بنفسه ويمسحه.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const A = require('../dlalias');

const DIR = path.join(__dirname, '..', 'public', 'download', 'apk', 'client');
const FIX = path.join(DIR, 'zz-fixture-test.apk');
const hadDir = fs.existsSync(DIR);
let made = false;

test.before(() => {
  try { fs.mkdirSync(DIR, { recursive: true }); } catch (e) {}
  if (!fs.existsSync(FIX)) { fs.writeFileSync(FIX, 'fixture'); made = true; }
});
test.after(() => {
  try { if (made) fs.unlinkSync(FIX); } catch (e) {}
  try { if (!hadDir) fs.rmdirSync(DIR); } catch (e) {}
});

test('الملف الموجود على الديسك بيكسب', () => {
  const u = A.targetOrDisk({ apps: [{ key: 'client', latest: { available: true, url: '/x.apk' } }] }, 'client');
  assert.ok(/^\/download\/apk\/client\/.+\.apk$/.test(u), 'got: ' + u);
});
test('مفيش ملف → السجل', () => {
  assert.strictEqual(A.targetOrDisk({ apps: [{ key: 'nope-key', latest: { available: true, url: '/x.apk' } }] }, 'nope-key'), '/x.apk');
});
test('مفيش الاتنين → فاضي', () => { assert.strictEqual(A.targetOrDisk({ apps: [] }, 'nope-key'), ''); });
