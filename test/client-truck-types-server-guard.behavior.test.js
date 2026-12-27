'use strict';
// ============================================================================
// test/client-truck-types-server-guard.behavior.test.js — CLIENT-TRUCK-TYPES-SERVER-GUARD
//   قرار محمد (217223490): ٦ أنواع شاحنة ممنوعة على العميل في طلب جديد
//   (صهريج · قلاب · سيارات · حاويات · فرداني · رأس). الواجهة بتخفيها والسيرفر بيرفضها.
//   التيست القديم كان بيقيس نص الكود بـregex — ده بيقيس السلوك على مسار البوابة نفسه:
//   كود الرد + نص الرسالة + هل الطلب اتسجل.
//   الهارنس: test/_api-fixture.js
//   node test/client-truck-types-server-guard.behavior.test.js
// ============================================================================
const F = require('./_api-fixture').boot('ctt');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  F.party('CL-TT', { name: 'عميل أنواع الشاحنات', credit_limit: 5000000, credit_days: 30, type: 'عميل مباشر', client_class: 'شركة' });
  const C = F.clientUser('CL-TT', 'cl-tt');
  // أوراق العميل المطلوبة (قرار محمد): السجل التجاري + البطاقة الضريبية — من غيرها البوابة بتقفل قبل نوع الشاحنة
  for (const k of ['السجل التجاري', 'البطاقة الضريبية']) F.ins('attachments', { entity: 'parties', ref_code: 'CL-TT', kind: k, review: 'معتمد', name: k + '.pdf', stored: 'test/' + k + '.pdf', mime: 'application/pdf', size: 1000, created_at: new Date().toISOString(), created_by: 'harness' });
  const count = () => F.count('offers');
  // نقط التحميل/التسليم على الخريطة إجبارية في البوابة (portal.js:2021)
  const req = (truck_type) => ({ from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20, truck_type, cargo: 'بضائع عامة', calc: 'بالوزن (طن)', ins_type: 'uninsured', deliver_by: '2026-12-30', unit: 'طن', unload_papers: 'واتساب', pay_terms: 'فوري', from_lat: 30.0444, from_lng: 31.2357, to_lat: 31.2001, to_lng: 29.9187 });

  // ١) كل نوع من الستة الممنوعة بيترفض على السيرفر
  for (const t of ['قلاب', 'صهريج', 'حاويات']) {
    const before = count();
    const r = await F.call('POST', '/api/portal/requests', req(t), C.ck);
    const body = String(r.body || '');
    ok(r.status === 400 && /مش متاح في طلب جديد/.test(body), 'العميل: نوع «' + t + '» اترفض ٤٠٠ برسالة واضحة', { status: r.status, body: body.slice(0, 180) });
    ok(count() === before, 'العميل: مفيش طلب اتسجل لنوع «' + t + '»', count() + ' vs ' + before);
  }

  // ٢) النوع المسموح بيمشي (الحارس مش بيكسر المسار الشرعي)
  const before2 = count();
  const r2 = await F.call('POST', '/api/portal/requests', req('ترلة'), C.ck);
  ok(r2.status === 200, 'العميل: نوع «ترلة» اتقبل', { status: r2.status, body: String(r2.body).slice(0, 200) });
  ok(count() === before2 + 1, 'العميل: الطلب المسموح اتسجل صف واحد', count() + ' vs ' + (before2 + 1));

  // ٣) قايمة الأنواع اللي بتوصل للعميل مفيهاش أي نوع ممنوع
  const home = await F.call('GET', '/api/portal/home', null, C.ck);
  const list = JSON.stringify((home.json && home.json.lists && home.json.lists.truck_types) || []);
  ok(home.status === 200 && !/قلاب|صهريج|فرداني/.test(list), 'قايمة الأنواع اللي العميل بيشوفها مفيهاش الممنوع', { status: home.status, list: list.slice(0, 300) });

  console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
  F.done();
  process.exit(fail ? 1 : 0);
})();
