'use strict';
// ============================================================================
// مطالبة التأمين كملف (قرار محمد ١٩ ديسمبر ٢٠٢٦): رقم مطالبة · شركة · قيمة ·
// حالة (مفتوحة · تحت المعاينة · مقبولة · مرفوضة · مصروفة) · مهلة · مستندات مطلوبة.
//   node test/insurance-1219.test.js
// ============================================================================
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };
const fs = require('node:fs'); const path = require('node:path');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const I = require('../insurance');
const SRC = R('insurance.js'), SRV = R('server.js');

ok(I.STATUS.length === 5 && I.STATUS.join('|') === 'مفتوحة|تحت المعاينة|مقبولة|مرفوضة|مصروفة', 'الحالات الخمسة بالنص المطلوب');
ok(I.deadlineState('2026-12-31', '2026-12-19').state === 'جوّه المهلة', 'مهلة بعيدة: جوّه المهلة');
ok(I.deadlineState('2026-12-22', '2026-12-19').state === 'المهلة قربت', 'باقي ٣ أيام: المهلة قربت');
const late = I.deadlineState('2026-12-10', '2026-12-19');
ok(late.state === 'فاتت المهلة' && late.days_late === 9, 'فاتت المهلة بعدد أيام التأخير', JSON.stringify(late));
ok(I.deadlineState(null, '2026-12-19').state === 'بدون مهلة', 'مفيش مهلة مسجلة');

ok(I.canMove('مفتوحة', 'تحت المعاينة').ok === true, 'مفتوحة ← تحت المعاينة');
ok(I.canMove('تحت المعاينة', 'مقبولة').ok === true, 'تحت المعاينة ← مقبولة');
ok(I.canMove('مقبولة', 'مصروفة').ok === true, 'مقبولة ← مصروفة');
ok(I.canMove('مصروفة', 'مفتوحة').ok === false, 'المصروفة مقفولة — مفيش رجوع');
ok(I.canMove('مرفوضة', 'مصروفة').ok === false, 'المرفوضة مش بتتصرف على طول');
ok(I.canMove('مرفوضة', 'تحت المعاينة').ok === true, 'المرفوضة ترجع للمعاينة');
ok(I.canMove('مفتوحة', 'حالة غريبة').ok === false, 'حالة غير معروفة مرفوضة');

ok(/claim_no/.test(SRC) && /company/.test(SRC) && /amount/.test(SRC) && /deadline/.test(SRC) && /docs_required/.test(SRC), 'حقول الملف كلها موجودة');
ok(/CREATE TABLE IF NOT EXISTS ins_claims/.test(SRC), 'جدول المطالبات موجود');
ok(/sweepDeadlines/.test(SRC), 'sweepDeadlines موجودة في insurance.js');
ok(/startJobs/.test(SRC) && /require\('\.\/insurance'\)\.startJobs\(\)/.test(SRV), 'التذكير مربوط بمشغّل الجوبات (server.js startBackground) — مش بـcollect.js');
// الأثر الحقيقي: مطالبة فاتت مهلتها → صف في collect_log، والتكرار مبيبعتش تاني
try {
  const D = require('../db'); I.ensure(); require('../collect').ensure();
  const y = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
  D.db.prepare('INSERT OR IGNORE INTO ins_claims (code, op_code, claim_no, company, amount, cur, status, deadline, opened_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .run('INS-T1', null, 'CLM-T1', 'شركة اختبار', 1000, 'EGP', 'مفتوحة', y, new Date().toISOString());
  I.sweepDeadlines();
  const row = D.db.prepare("SELECT * FROM collect_log WHERE party='INS' AND invoice=?").get('INS-T1');
  ok(!!row && row.stage === 'فاتت المهلة', 'التذكير بيتسجل في collect_log لما المهلة تفوت', row && row.stage);
  I.sweepDeadlines();
  const n = D.db.prepare("SELECT COUNT(*) c FROM collect_log WHERE party='INS' AND invoice=?").get('INS-T1').c;
  ok(n === 1, 'التكرار مبيبعتش تنبيه تاني (idempotent)', n);
} catch (e) { ok(false, 'أثر التذكير', e.message); }
ok(/require\('\.\/insurance'\)\.route/.test(SRV), 'مسارات مطالبات التأمين متوصلة في السيرفر');

console.log(fails ? `\nFAILED (${fails})` : '\nALL OK');
process.exit(fails ? 1 : 0);
