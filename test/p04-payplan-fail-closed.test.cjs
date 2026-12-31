'use strict';
// P04 · PAYPLAN-FAIL-CLOSED — «COLLECT على جدول ناقص: المقاسين اللي مش مفترضين»
// القياس: نكسر جدول خطة السداد فعليًا، ونشوف خطة النقلة بترجع إيه: خطأ بوابة مفهوم (409) ولا 500 خام ولا خطة فاضية بتوحي إن مفيش مستحقات.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04payplan');
  const D = require('../db');
  const PP = require('../payplan.js');
  const now = new Date().toISOString();
  s.D.db.prepare("INSERT INTO offers(code,date,client,from_place,to_place,cargo,tons,unit,calc,qty_plan,price,status,created_at,updated_at) VALUES('OF-PP','2026-12-31','CL-X','القاهرة','أسوان','جاف',20,'طن','بالوزن',20,5000,'تم الاتفاق',?,?)").run(now, now);
  s.D.db.prepare("INSERT INTO operations(code,offer,status,c_rate,qty_plan,start_date,created_at,updated_at) VALUES('OP-PP','OF-PP','جاري التنفيذ',250,20,'2026-12-31',?,?)").run(now, now);

  let good = null, goodErr = null;
  try { good = PP.planFor('OP-PP'); } catch (e) { goodErr = e; }
  console.log('  (خطة عادية: ' + (goodErr ? 'خطأ ' + goodErr.message : JSON.stringify(good).slice(0, 120)) + ')');
  ok(!goodErr, 'خطة السداد بتتقرأ في الحالة العادية', goodErr ? String(goodErr.message).slice(0, 80) : 'ok');

  // نكسر الجدول
  D.db.exec('ALTER TABLE dz_trip_payplan RENAME TO dz_trip_payplan_broken');
  let broke = null, brokeErr = null;
  try { broke = PP.planFor('OP-PP'); } catch (e) { brokeErr = e; }
  console.log('  (جدول مكسور: ' + (brokeErr ? 'status=' + (brokeErr.status || '?') + ' · ' + String(brokeErr.message).slice(0, 100) : 'رجع ' + JSON.stringify(broke).slice(0, 80)) + ')');
  ok(!!brokeErr, 'جدول ناقص ⇒ خطأ مش خطة فاضية', brokeErr ? 'throw' : 'returned ' + JSON.stringify(broke).slice(0, 60));
  ok(!!brokeErr && (brokeErr.status === 409 || /بواب|خطة|تعذر/.test(String(brokeErr.message))), 'الخطأ مفهوم (409/رسالة بوابة) مش 500 خام', brokeErr ? 'status=' + brokeErr.status : '—');
  D.db.exec('ALTER TABLE dz_trip_payplan_broken RENAME TO dz_trip_payplan');

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-payplan — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
