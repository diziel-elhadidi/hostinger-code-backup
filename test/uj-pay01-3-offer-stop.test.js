'use strict';
// ============================================================================
// test/uj-pay01-3-offer-stop.test.js — بند UJ-PAY-01-3: «إيقاف الخدمة عند التأخر».
//
// التشخيص في «خطة البناء» (guard مكتوب ومش متنادي) نصه صح وسببه غلط.
// على integ الحارس collect.guard بيتنادى فعلًا: server.js عند فتح النقلة، وportal.js عند طلب العميل.
// العيب الحقيقي: كود «إيقاف الطلبات الجديدة» (قرار محمد بند ٥) كان **جوه فرع if (e === 'ledger')**
// في prepare()، وجواه شرط if (e === 'offers') — يعني شرط مستحيل، فالكود عمره ما اشتغل،
// وكان بينادي كمان collect.blockReason وهي دالة مش موجودة أصلًا (النداء ملفوف في try/catch
// بيرجّع {blocked:false}). النتيجة: إنشاء عرض لعميل متأخر كان بيعدي عادي في وضع block.
//
// الإصلاح: البلوك الميت اتشال، والحارس اتحط على مسار إنشاء العرض نفسه بنفس collect.guard
// (نفس التجاوز المسجل service_stop_override ونفس صفوف التدقيق) — مصدر واحد للحقيقة.
//
//   node test/uj-pay01-3-offer-stop.test.js
// ============================================================================
const H = require('./_evharness').boot('ujpay013');
const { ins, db, D } = H;
let pass = 0, fail = 0;
const ok = (cond, label, x) => { if (cond) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

const acc = H.user('accp', 'admin');
const ck = H.sess(acc);
const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
const C = require('../collect');
const auditRows = (action) => { try { return db.prepare('SELECT user, action, entity, code, detail FROM audit WHERE action=?').all(action); } catch (e) { return []; } };
const offerBody = (client) => ({ client, from_place: 'القاهرة', to_place: 'أسيوط', date: day(0), deliver_by: day(-3), tons: 20, status: 'جديد', channel: 'موظف', weigh_tol: 0.003, calc: 'بالوزن (طن)', unit: 'طن' });

ins('parties', { code: 'CL-P1', name: 'عميل متأخر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
ins('parties', { code: 'CL-P2', name: 'عميل منتظم', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
ins('invoices', { invoice_no: 'INV-P1', party_code: 'CL-P1', party_name: 'عميل متأخر', issue_date: day(60), due_date: day(45), currency: 'EGP', total: 50000, status: 'صادرة', created_at: day(60) });
ins('invoices', { invoice_no: 'INV-P2', party_code: 'CL-P2', party_name: 'عميل منتظم', issue_date: day(10), due_date: day(-20), currency: 'EGP', total: 8000, status: 'صادرة', created_at: day(10) });
ins('invoice_payments', { invoice_no: 'INV-P2', at: day(5), amount: 8000, currency: 'EGP', created_at: day(5) });

const setMode = (mode) => D.setSetting('collect', Object.assign({}, C.DEFAULTS, { service_stop_mode: mode, service_stop_days: 30, service_stop_min_amount: 0 }));

(async () => {
  // ٠) الحارس نفسه بيقول الحقيقة على بيانات الفواتير
  setMode('block');
  const st = C.status('CL-P1');
  const me = (st.clients || []).find((x) => x.party === 'CL-P1');
  ok(me && me.suspended === true && me.overdue === 50000 && me.oldest_days === 45, 'الحارس شايف العميل متأخر ٥٠٬٠٠٠ من ٤٥ يوم', me && { overdue: me.overdue, days: me.oldest_days, suspended: me.suspended });

  // ١) العيب: إنشاء عرض لعميل متأخر في وضع block — لازم يترفض ٤٠٠
  const r1 = await H.call('POST', '/api/offers', { cookie: ck, body: offerBody('CL-P1') });
  ok(r1.status === 400, 'وضع block: عرض لعميل متأخر مرفوض (٤٠٠)', { status: r1.status, body: String(r1.body || '').slice(0, 200) });
  ok(/موقوفة/.test(String(r1.body || '')) && /متأخر/.test(String(r1.body || '')), 'الرفض بيقول الخدمة موقوفة وبالمبلغ والأيام', String(r1.body || '').slice(0, 200));

  // ٢) مسؤول مالي بسبب مكتوب = استثناء مسجل في التدقيق
  const r2 = await H.call('POST', '/api/offers', { cookie: ck, body: Object.assign(offerBody('CL-P1'), { service_stop_override: 'استثناء إداري: العميل سدد شيك تحت التحصيل' }) });
  ok(r2.status === 200 && r2.json && r2.json.code, 'استثناء مسؤول مالي بسبب: العرض بيتسجل', { status: r2.status, body: String(r2.body || '').slice(0, 160) });
  const au = auditRows('service_stop_override');
  ok(au.length === 1 && String(au[0].code) === 'CL-P1', 'الاستثناء مسجل في التدقيق على كود العميل', au.map((a) => a.code));

  // ٣) وضع warn: الطلب بيعدي، وبيسجل تحذير في التدقيق
  setMode('warn');
  const r3 = await H.call('POST', '/api/offers', { cookie: ck, body: offerBody('CL-P1') });
  ok(r3.status === 200 && r3.json && r3.json.code, 'وضع warn: العرض بيعدي', { status: r3.status, body: String(r3.body || '').slice(0, 120) });
  ok(auditRows('service_stop_warn').length >= 1, 'وضع warn بيسجل تحذير في التدقيق');

  // ٤) وضع block على عميل منتظم: مش ممنوع
  setMode('block');
  const r4 = await H.call('POST', '/api/offers', { cookie: ck, body: offerBody('CL-P2') });
  ok(r4.status === 200 && r4.json && r4.json.code, 'عميل سدد مش ممنوع حتى في وضع block', { status: r4.status, body: String(r4.body || '').slice(0, 120) });

  // ٥) تعديل عرض قديم لعميل متأخر مش بيتمنع (الحاجز على الطلبات الجديدة بس)
  const oldCode = (r2.json && r2.json.code) || (r3.json && r3.json.code);
  const r5 = await H.call('PUT', '/api/offers/' + oldCode, { cookie: ck, body: { notes: 'متابعة' } });
  ok(r5.status === 200, 'تعديل عرض قديم لعميل متأخر مش مرفوض بالحارس', { status: r5.status, body: String(r5.body || '').slice(0, 160) });

  // ٦) مفيش كود ميت سايبه: الشرط المستحيل اللي كان جوه فرع ledger اتشال، ومفيش نداء لدالة مش موجودة
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
  ok(!/blockReason/.test(src), 'مفيش نداء لـ collect.blockReason (دالة مش موجودة) في السيرفر');
  const dead = /if \(e === 'ledger'\) \{[\s\S]{0,20000}?if \(e === 'offers' && full\.client\)/.test(src);
  ok(dead === false, 'مفيش حارس عروض مدفون جوه فرع ledger (الشرط المستحيل)');

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-PAY-01-3: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
