'use strict';
// ============================================================================
// CREDIT-GATE-NEW-CLIENT-FAIL-OPEN — بوابة الائتمان مابتفشلش مفتوحة لعميل جديد
//
// العيب: credit-gate.js (المسار الاحتياطي) كان بيقرا `credit_status` و`balance` من جدول `parties`
//   والعمودين مش موجودين (محسوبين في compute، مش مخزّنين). الاستعلام كان بيرمي «no such column»
//   ⇒ catch ⇒ evaluate بترجّع null ⇒ البوابة تعتبر العميل «مش معروف» وتعدّي.
//   النتيجة: عميل جديد مالوش فواتير — بالظبط الحالة اللي السياسة اتكتبت عشانها (ائتمان افتراضي صفر) — بيعدّي.
//
// التشغيل: node test/credit-gate-new-client-failopen.test.cjs
// ============================================================================
const H = require('./_evharness').boot('cgnew');
const D = H.D;
const CG = require('../credit-gate');
const C = require('../collect');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };

const t = D.now();
D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,approval,credit_limit,created_at) VALUES(?,?,?,?,?,?,?,?)').run('CL-NEW', 'عميل جديد بلا فواتير', 'عميل مباشر', 'نشط', 'شركة', 'معتمد', 0, t);
D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,approval,credit_limit,created_at) VALUES(?,?,?,?,?,?,?,?)').run('CL-LIM', 'عميل بحد ٥٠ ألف', 'عميل مباشر', 'نشط', 'شركة', 'معتمد', 50000, t);
D.bump();
const seeded = D.db.prepare("SELECT code, credit_limit FROM parties WHERE code IN ('CL-NEW','CL-LIM') ORDER BY code").all();
const byCode = Object.fromEntries(seeded.map((r) => [r.code, r]));
ok('الزرع نزل الجدول فعلًا (SELECT مباشر)', seeded.length === 2 && Number(byCode['CL-NEW'].credit_limit) === 0 && Number(byCode['CL-LIM'].credit_limit) === 50000, seeded);

// ١) عميل جديد (حد صفر) على الآجل: قرار صريح، مش null
const ev = CG.evaluate('CL-NEW', 10000, { payTerms: 'آجل ٣٠ يوم' });
ok('عميل جديد بلا فواتير: evaluate بترجّع قرار مش null', !!ev, ev);
ok('والقرار: تجاوز (ائتمان افتراضي صفر)', !!(ev && ev.over === true), ev);
const b = C.blockReason('CL-NEW', 10000, { payTerms: 'آجل ٣٠ يوم' });
ok('بوابة التحصيل: ممنوع (blocked) مش «مش معروف»', !!(b && b.blocked === true && String(b.why).length > 5), b);

// ٢) عميل بحد ٥٠ ألف: داخل الحد يعدّي، فوقه ممنوع
const inLim = C.blockReason('CL-LIM', 40000, { payTerms: 'آجل ٣٠ يوم' });
ok('عميل بحد ٥٠ ألف وطلب ٤٠ ألف: بيعدّي', !!(inLim && inLim.blocked === false), inLim);
const overLim = C.blockReason('CL-LIM', 60000, { payTerms: 'آجل ٣٠ يوم' });
ok('نفس العميل بطلب ٦٠ ألف: ممنوع بسبب مكتوب', !!(overLim && overLim.blocked === true && String(overLim.why).length > 5), overLim);

// ٣) الكاش مايتقفلش بحد الائتمان (سياسة محمد: الكاش الأول)
const cash = C.blockReason('CL-NEW', 10000, { payTerms: 'كاش' });
ok('عميل حدّه صفر بطلب كاش: بيعدّي', !!(cash && cash.blocked === false), cash);

// ٤) المسار الاحتياطي نفسه (الطرف مش داخل في المحسوب): كان بيرمي «no such column» ⇒ null ⇒ تعدية
{
  const K = require('../compute');
  const orig = K.computeAll;
  K.computeAll = () => ({ R: { parties: [], operations: [], offers: [] } });
  let ev2 = null, b2 = null;
  try { ev2 = CG.evaluate('CL-NEW', 10000, { payTerms: 'آجل ٣٠ يوم' }); b2 = C.blockReason('CL-NEW', 10000, { payTerms: 'آجل ٣٠ يوم' }); }
  finally { K.computeAll = orig; }
  ok('المسار الاحتياطي (الطرف مش في المحسوب): قرار مش null', !!ev2, ev2);
  ok('والمسار الاحتياطي بيمنع الآجل لحد صفر', !!(b2 && b2.blocked === true), b2);
}

console.log('\n' + (fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')')));
H.done(null, { pass });
