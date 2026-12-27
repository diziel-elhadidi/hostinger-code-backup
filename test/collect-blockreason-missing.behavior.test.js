'use strict';
// ============================================================================
// test/collect-blockreason-missing.behavior.test.js — COLLECT-BLOCKREASON-MISSING
//   العيب: بوابة الائتمان كانت متنادية من جوه فرع الـledger، وcollect.blockReason
//   نفسها مش موجودة — النداء في try/catch بيرجّع {blocked:false} فالبوابة ميتة على
//   مسار إنشاء العرض: عميل عدّى حده كان بياخد طلب جديد عادي.
//   اللي بيتقاس (قيمة): كود الرد + وجود صف العرض + سطر التدقيق + الوضع credit_gate_mode.
//   الهارنس: test/_api-fixture.js
//   node test/collect-blockreason-missing.behavior.test.js
// ============================================================================
const F = require('./_api-fixture').boot('collectbr');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  const O = F.owner();
  // عميل آجل حده ١٠٠٠ جنيه، والطلب ١٠٠٠٠ — عدّى الحد بمرتين
  F.party('CL-OVER', { name: 'عميل متأخر', credit_limit: 1000, credit_days: 0 });   // آجل بلا أيام متفق عليها ⇒ اللي فوق الحد بيتمنع (الأيام المتفق عليها = معلومة بس)
  // عميل تاني حده مفتوح — المسار الشرعي
  F.party('CL-OK', { name: 'عميل سليم', credit_limit: 5000000, credit_days: 30 });
  const count = () => F.count('offers');
  const mk = (client) => ({ client, from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد تسليح', tons: 20, unit: 'طن', trucks_needed: 1, price: 10000, deliver_by: '2026-12-30', weigh_tol: 0.003, pay_terms: 'آجل' });

  // ١) فوق الحد ⇒ ممنوع، ومفيش صف
  const b1 = count();
  const r1 = await F.call('POST', '/api/offers', mk('CL-OVER'), O.ck);
  const body1 = String(r1.body || '');
  ok(r1.status === 400, 'عميل عدّى حده: الطلب اترفض ٤٠٠ (مش ٢٠٠)', { status: r1.status, body: body1.slice(0, 200) });
  ok(/ائتمان|الحد|موقوف/.test(body1), 'الرفض بيقول السبب (حد الائتمان) مش رسالة عامة', body1.slice(0, 200));
  ok(count() === b1, 'مفيش صف عرض اتسجل للعميل اللي عدّى حده', count() + ' vs ' + b1);
  const aud = F.all("SELECT action FROM audit WHERE action LIKE 'credit_%' LIMIT 10").map((r) => r.action);
  ok(aud.length >= 1, 'المحاولة مسجلة في التدقيق (credit_warn/credit_gate_error)', aud);

  // ٢) المسار الشرعي: عميل داخل حده بيتسجل
  const b2 = count();
  const r2 = await F.call('POST', '/api/offers', mk('CL-OK'), O.ck);
  ok(r2.status === 200 && !!(r2.json && r2.json.code), 'عميل داخل حده: الطلب بيتسجل ٢٠٠ + كود', { status: r2.status, body: String(r2.body).slice(0, 160) });
  ok(count() === b2 + 1, 'وفيه صف جديد في العروض', count() + ' vs ' + (b2 + 1));

  // ٣) الوضع من الإعداد: off بيطفي البوابة (وساعتها العميل اللي عدّى حده بيعدي)
  F.setting('credit_gate_mode', 'off');
  const b3 = count();
  const r3 = await F.call('POST', '/api/offers', mk('CL-OVER'), O.ck);
  ok(r3.status === 200 && count() === b3 + 1, 'credit_gate_mode=off: البوابة مطفية والطلب بيعدي', { status: r3.status, body: String(r3.body).slice(0, 140) });
  F.setting('credit_gate_mode', 'block');
  const b4 = count();
  const r4 = await F.call('POST', '/api/offers', mk('CL-OVER'), O.ck);
  ok(r4.status === 400 && count() === b4, 'credit_gate_mode=block: البوابة رجعت تمنع', { status: r4.status });

  console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
  F.done();
  process.exit(fail ? 1 : 0);
})();
