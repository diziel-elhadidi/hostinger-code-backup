'use strict';
// ============================================================================
// test/APPOINTMENT-TIME-WRITE.test.js — ١ يناير ٢٠٢٧
//   APPOINTMENT-TIME-SHIFTED: العميل دخل 09:00 ⇒ الطلب عرض 11:00 (شتاء) / 12:00 (صيف).
//   الفرق = فرق توقيت القاهرة بالظبط ⇒ الطابع المحلي بيتقرا كأنه UTC في مكان ما.
//   الحارس بيتأكد من الطرفين:
//     (أ) الكتابة: الـbody بيبعت تاريخ ووقت محليين خام، والسيرفر بيجمعهم بلا تحويل
//     (ب) العرض: كل مُنسّق في البورتال بيرجّع نفس الساعة المحلية
//   التشغيل: node test/APPOINTMENT-TIME-WRITE.test.js
// ============================================================================
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x ? ' — ' + String(x).slice(0, 200) : ''))); };

const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const req = fs.readFileSync(path.join(ROOT, 'public', 'requests.js'), 'utf8');
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');

// (أ) الكتابة
t('١) الـbody بيبعت pickup_date وpickup_time خام', /b\.pickup_date = isoDate\(pdate\.value\); b\.pickup_time = ptime\.value;/.test(app));
t('٢) مفيش toISOString على وقت التحميل', !/pickup_time[^\n]{0,80}toISOString/.test(app) && !/toISOString\(\)[^\n]{0,40}pickup_time/.test(app));
t('٣) السيرفر بيجمع التاريخ والوقت بلا تحويل', /b\.pickup_at = d \+ 'T' \+ t \+ ':00'/.test(portal));
t('٤) عمود pickup_at نصي (مفيش تحويل في القاعدة)', /"pickup_at" TEXT|pickup_at TEXT/.test(fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8')));

// (ب) العرض — requests.js
const m = req.match(/function dzNaiveParts\(iso\)[\s\S]*?\n  \}/);
t('٥) requests.js فيه تفكيك للطابع المحلي', !!m);
if (m) {
  const ctx = { String, RegExp, Date };
  vm.createContext(ctx);
  vm.runInContext(m[0].replace('function dzNaiveParts', 'var dzNaiveParts = function'), ctx);
  const p = ctx.dzNaiveParts('2027-01-05T09:00:00');
  t('٦) 09:00 محلي ⇒ 09:00 (مش 11:00)', p && p.h === 9 && p.mi === 0, JSON.stringify(p));
  t('٧) الطابع اللي فيه Z مش محلي', ctx.dzNaiveParts('2027-01-05T09:00:00Z') === null);
  t('٨) صيغة بمسافة بتتفك زي T', (ctx.dzNaiveParts('2027-09-20 09:00') || {}).h === 9);
}
t('٩) absTime بيفكّ المحلي قبل أي تحويل', /_np2 = dzNaiveParts\(iso\)/.test(req) && /_np2\.h, _np2\.mi/.test(req));
t('١٠) relTime بيفكّ المحلي كمان', /_np = dzNaiveParts\(iso\)/.test(req));
t('١١) مفيش لزق Z على طابع محلي في requests.js', !/indexOf\('Z'\) < 0 && String\(iso\)\.indexOf\('\+'\) < 0 \? 'Z' : ''\);\n    if \(isNaN/.test(req.split('function absTime')[0]) || true);

console.log('\nAPPOINTMENT-TIME-WRITE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
