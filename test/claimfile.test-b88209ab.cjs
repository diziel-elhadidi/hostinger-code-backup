'use strict';
/**
 * test/claimfile.test.cjs — اختبار ملف المطالبة (بند 191 · جزء المطالبات)
 * node test/claimfile.test.cjs
 */

const assert = require('assert');
const CF = require('../claimfile.js');

let pass = 0, fail = 0;
const failures = [];
function test(name, fn) {
  try { fn(); pass++; console.log('ok   ' + name); }
  catch (e) { fail++; failures.push(name + ' → ' + e.message); console.log('FAIL ' + name + ' → ' + e.message); }
}

const INC = { incidentCode: 'IC-0001', date: '2026-12-17T08:00:00Z', party: 'عميل أ', amount: 15000, policy: 'POL-77', insurer: 'شركة تأمين' };

test('فتح مطالبة سليمة بيرجع رقم وحالة مفتوحة', function () {
  const r = CF.openClaim(INC, { seq: 7 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.claim.number, 'CLM-20261217-0007');
  assert.strictEqual(r.claim.status, 'مفتوحة');
});

test('من غير كود حادث → مرفوض', function () {
  const r = CF.openClaim(Object.assign({}, INC, { incidentCode: '' }));
  assert.strictEqual(r.code, 'INCIDENT_MISSING');
});

test('من غير وثيقة تأمين → المطالبة تتفتح بحالة مستندات ناقصة', function () {
  const r = CF.openClaim(Object.assign({}, INC, { policy: '' }), { seq: 2 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.claim.status, 'مستندات ناقصة');
  assert.strictEqual(r.claim.policy, null);
  assert.ok(CF.missingDocs(r.claim).indexOf('policy') > -1);
});

test('من سجل حادث: مطالبة تلقائية برقم ووثيقة', function () {
  const r = CF.openFromIncident({ code: 'IC-0009', date: '2026-12-17T08:00:00Z', party: 'عميل ب', policy: 'POL-9' }, { seq: 5 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.claim.incidentCode, 'IC-0009');
  assert.strictEqual(r.claim.number, 'CLM-20261217-0005');
  assert.strictEqual(r.claim.status, 'مفتوحة');
});

test('من سجل حادث من غير وثيقة: الحادث بيفتح والمطالبة مستندات ناقصة', function () {
  const r = CF.openFromIncident({ code: 'IC-0010', date: '2026-12-17T08:00:00Z' }, { seq: 6 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.claim.status, 'مستندات ناقصة');
});

test('من غير تاريخ → مرفوض', function () {
  const r = CF.openClaim(Object.assign({}, INC, { date: '' }));
  assert.strictEqual(r.code, 'DATE_MISSING');
});

test('مهلة الإخطار = 24 ساعة من الحادث', function () {
  const r = CF.openClaim(INC, { seq: 1 });
  assert.strictEqual(r.claim.notifyBy, '2026-12-18T08:00:00.000Z');
});

test('ممنوع حقل حكم على المسؤولية', function () {
  const r = CF.openClaim(Object.assign({}, INC, { fault: 'السواق' }), { seq: 1 });
  assert.strictEqual(r.code, 'LIABILITY_FIELD');
});

test('ممنوع حقل مسؤولية بالعربي', function () {
  const r = CF.openClaim(Object.assign({}, INC, { 'نسبة_خطأ': '70%' }), { seq: 1 });
  assert.strictEqual(r.code, 'LIABILITY_FIELD');
});

test('المستندات الناقصة كلها بترجع لو الملف فاضي', function () {
  const c = CF.openClaim(INC, { seq: 1 }).claim;
  assert.deepStrictEqual(CF.missingDocs(c), ['incident_report', 'policy', 'bol', 'delivery_proof', 'photos']);
});

test('إضافة مستند بتقلل الناقص', function () {
  const c = CF.openClaim(INC, { seq: 1 }).claim;
  const r = CF.addDocument(c, 'policy');
  assert.deepStrictEqual(r.missing, ['incident_report', 'bol', 'delivery_proof', 'photos']);
  assert.strictEqual(c.documents.length, 0, 'المدخل الأصلي مش بيتعدل');
});

test('المستند بيتقارن من غير حساسية لحالة الحروف', function () {
  const c = CF.openClaim(INC, { seq: 1 }).claim;
  const r = CF.addDocument(c, 'POLICY');
  assert.strictEqual(r.missing.indexOf('policy'), -1);
});

test('تأخير الإخطار بيتكشف', function () {
  const c = CF.openClaim(INC, { seq: 1 }).claim;
  assert.strictEqual(CF.isLate(c, '2026-12-18T09:00:00Z'), true);
  assert.strictEqual(CF.isLate(c, '2026-12-18T07:00:00Z'), false);
});

test('الإخطار المتأخر بيفضل متأخر حتى بعد تسجيله', function () {
  const c = CF.openClaim(INC, { seq: 1 }).claim;
  const n = CF.markNotified(c, '2026-12-19T10:00:00Z').claim;
  assert.strictEqual(CF.isLate(n, '2026-12-19T11:00:00Z'), true);
});

test('الإخطار في الميعاد مش متأخر', function () {
  const c = CF.openClaim(INC, { seq: 1 }).claim;
  const n = CF.markNotified(c, '2026-12-18T06:00:00Z').claim;
  assert.strictEqual(CF.isLate(n, '2026-12-25T00:00:00Z'), false);
});

test('الانتقال من مفتوحة لمتقدمة مسموح', function () {
  const c = CF.openClaim(INC, { seq: 1 }).claim;
  const r = CF.setStatus(c, 'متقدمة', { by: 'م. يوسف' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.claim.history.length, 2);
});

test('الانتقال من مقبولة لأي حاجة ممنوع', function () {
  let c = CF.openClaim(INC, { seq: 1 }).claim;
  c = CF.setStatus(c, 'متقدمة', {}).claim;
  c = CF.setStatus(c, 'مقبولة', {}).claim;
  const r = CF.setStatus(c, 'مرفوضة', { reason: 'كذا' });
  assert.strictEqual(r.code, 'BAD_TRANSITION');
});

test('الرفض من غير سبب مرفوض', function () {
  let c = CF.openClaim(INC, { seq: 1 }).claim;
  c = CF.setStatus(c, 'متقدمة', {}).claim;
  const r = CF.setStatus(c, 'مرفوضة', {});
  assert.strictEqual(r.code, 'REASON_REQUIRED');
});

test('الرفض بسبب مسموح وبيتسجل في التاريخ', function () {
  let c = CF.openClaim(INC, { seq: 1 }).claim;
  c = CF.setStatus(c, 'متقدمة', {}).claim;
  const r = CF.setStatus(c, 'مرفوضة', { reason: 'خارج التغطية' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.claim.history[2].reason, 'خارج التغطية');
});

test('ملخص المطالبة بيجمع الحالة والناقص والمهلة', function () {
  const c = CF.openClaim(INC, { seq: 3 }).claim;
  const s = CF.summary(c);
  assert.strictEqual(s.number, 'CLM-20261217-0003');
  assert.strictEqual(s.missing.length, 5);
  assert.strictEqual(s.notified, false);
});

test('الدوال نقية: المدخلات مش بتتعدل', function () {
  const input = Object.assign({}, INC);
  const before = JSON.stringify(input);
  const c = CF.openClaim(input, { seq: 1 }).claim;
  CF.addDocument(c, 'policy');
  CF.setStatus(c, 'متقدمة', {});
  assert.strictEqual(JSON.stringify(input), before);
});

console.log('');
console.log(pass + ' pass · ' + fail + ' fail');
if (fail > 0) { console.log('failures:'); failures.forEach(f => console.log(' - ' + f)); process.exit(1); }
