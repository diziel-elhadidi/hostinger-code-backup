'use strict';
// 2026-12-21: أرشيف المستندات #/library فوق جدول attachments — قراءة بس، بصلاحيات الرؤية نفسها.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');

test('السيرفر: مسار /api/library موجود وبيقرا من attachments', () => {
  assert.ok(/p\[0\] === 'docarchive'/.test(SRV), 'مفيش مسار library');
  const i = SRV.indexOf("p[0] === 'docarchive'");
  const body = SRV.slice(i, i + 2200);
  assert.ok(body.includes('FROM attachments'), 'مش بيقرا من attachments');
  assert.ok(body.includes('LIMIT 800'), 'مفيش سقف للصفوف');
});

test('السيرفر: الفلاتر الأربعة موجودة (نوع الكيان · اللي رفعه · من · إلى · بحث)', () => {
  const i = SRV.indexOf("p[0] === 'docarchive'");
  const body = SRV.slice(i, i + 2200);
  for (const f of ['entity=?', 'created_by=?', 'substr(created_at,1,10)>=?', 'substr(created_at,1,10)<=?', 'name LIKE ?']) {
    assert.ok(body.includes(f), 'فلتر ناقص: ' + f);
  }
});

test('السيرفر: بيطبّق صلاحية الكيان ونطاق الرؤية، وممنوع على حسابات الأطراف/السواقين', () => {
  const i = SRV.indexOf("p[0] === 'docarchive'");
  const body = SRV.slice(i, i + 2200);
  assert.ok(body.includes('def.read || []).includes(u.role)'), 'مفيش فحص صلاحية الكيان');
  assert.ok(body.includes('canSeeRow'), 'مفيش فحص نطاق الرؤية');
  assert.ok(body.includes('u.role === PT.ROLE || u.role === DR.ROLE'), 'مفتوح لحسابات الأطراف');
  assert.ok(!body.includes('DELETE FROM'), 'فيه حذف — المفروض قراءة بس');
});

test('الواجهة: pageLibrary موجودة ومتسجلة على #/library', () => {
  assert.ok(APP.includes('async function pageLibrary(main)'), 'مفيش صفحة library');
  assert.ok(APP.includes("k === 'library') await pageLibrary(main)"), 'الصفحة مش متسجلة في الموجّه');
});

test('الواجهة: عرض وتنزيل من نفس مسار المرفقات، وبلا أي حذف', () => {
  const i = APP.indexOf('async function pageLibrary(main)');
  const body = APP.slice(i, i + 4000);
  assert.ok(body.includes('/api/attachments/'), 'مفيش لينكات عرض/تنزيل');
  assert.ok(!body.includes("method: 'DELETE'"), 'فيه حذف في الواجهة');
});
