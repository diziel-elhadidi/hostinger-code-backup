'use strict';
// ============================================================================
// test/uj-core03-export.test.js — بند UJ-CORE-03 (الجزء اللي على السيرفر): تصدير Excel/CSV موحّد
// + ملف شهري شامل. الزرار على الشاشات ملك وكيل اللوحة، والفحص هنا للسيرفر بس.
//
//   GET /api/export/:entity?format=xlsx|csv&from=&to=&month=&limit=
//   GET /api/export/monthly?month=YYYY-MM            (CSV واحد فيه كل الجداول المسموحة)
//
//   node test/uj-core03-export.test.js
// ============================================================================
const H = require('./_evharness').boot('ujcore03');
const { ins } = H;
let pass = 0, fail = 0;
const ok = (cond, label, x) => { if (cond) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

const admin = H.user('adm3', 'admin');
const opsU = H.user('ops3', 'operations');
const prt = H.user('prt3', 'portal');
const ckA = H.sess(admin), ckO = H.sess(opsU), ckP = H.sess(prt);

ins('parties', { code: 'CL-3', name: 'عميل التصدير', type: 'عميل مباشر', phone: '01000003001', status: 'نشط', approval: 'معتمد' });
ins('trucks', { code: 'T-3', head_plate: 'EX-3333', type: 'تريلا', status: 'متاحة', approval: 'معتمد' });
ins('offers', { code: 'ORD-3', client: 'CL-3', from_place: 'القاهرة', to_place: 'أسوان', date: '2026-12-10', tons: 20, status: 'تم الاتفاق', approval: 'معتمد' });
ins('operations', { code: 'OP-3', offer: 'ORD-3', client: 'CL-3', truck: 'T-3', status: 'تم التسليم', delivery_date: '2026-12-12', start_date: '2026-12-10', c_rate: 1000, qty: 20, qty_plan: 20, c_cur: 'EGP' });

(async () => {
  // ١) Excel للعمليات
  const x = await H.call('GET', '/api/export/operations?format=xlsx&month=2026-12', { cookie: ckA });
  ok(x.status === 200, 'تصدير العمليات Excel بيرد 200', x.status + ' ' + (x.body || '').slice(0, 120));
  const ct = String((x.headers || {})['Content-Type'] || '');
  ok(/spreadsheetml\.sheet/.test(ct), 'نوع المحتوى xlsx', ct);
  ok(/attachment; filename="operations\.xlsx"/.test(String((x.headers || {})['Content-Disposition'] || '')), 'الملف اسمه operations.xlsx', (x.headers || {})['Content-Disposition']);

  // ٢) CSV للعمليات — فيه السطر بتاع النقلة
  const c = await H.call('GET', '/api/export/operations?format=csv&month=2026-12', { cookie: ckA });
  ok(c.status === 200, 'تصدير CSV بيرد 200', c.status);
  ok(/text\/csv/.test(String((c.headers || {})['Content-Type'] || '')), 'نوع المحتوى csv', (c.headers || {})['Content-Type']);
  ok(c.body.includes('OP-3'), 'صف النقلة موجود في الـCSV', c.body.slice(0, 160));
  ok(c.body.charCodeAt(0) === 0xFEFF, 'الـCSV فيه BOM عشان Excel يقرا العربي');

  // ٣) فلتر الشهر: نوفمبر فاضي
  const c2 = await H.call('GET', '/api/export/operations?format=csv&month=2026-11', { cookie: ckA });
  ok(!c2.body.includes('OP-3'), 'فلتر الشهر بيمنع صف ديسمبر في تقرير نوفمبر', c2.body.slice(0, 120));

  // ٤) الملف الشهري الشامل
  const m = await H.call('GET', '/api/export/monthly?month=2026-12', { cookie: ckA });
  ok(m.status === 200, 'الملف الشهري الشامل بيرد 200', m.status);
  ok(/diziel-2026-12\.csv/.test(String((m.headers || {})['Content-Disposition'] || '')), 'اسم الملف diziel-YYYY-MM.csv', (m.headers || {})['Content-Disposition']);
  ok((m.body.match(/# /g) || []).length >= 3, 'الملف فيه بلوك لكل جدول مسموح', (m.body.match(/# /g) || []).length);
  ok(m.body.includes('OP-3') && m.body.includes('عميل التصدير'), 'الملف الشامل فيه العمليات والأطراف', m.body.length);

  // ٥) الصلاحيات
  const p1 = await H.call('GET', '/api/export/operations?format=csv', { cookie: ckO });
  ok(p1.status === 200, 'دور العمليات يقدر يصدّر العمليات', p1.status);
  const p2 = await H.call('GET', '/api/export/settings?format=csv', { cookie: ckO });
  ok(p2.status === 403 || p2.status === 400, 'دور العمليات ممنوع يصدّر جدول مش من حقه (403/400)', p2.status);
  const p3 = await H.call('GET', '/api/export/operations?format=csv', { cookie: ckP });
  ok(p3.status === 403, 'بوابة العميل ممنوعة (403)', p3.status);
  const p4 = await H.call('GET', '/api/export/nosuch?format=csv', { cookie: ckA });
  ok(p4.status === 400, 'جدول مش معروف بيرد 400', p4.status);

  // ٦) الحقول المالية متشالة لدور مش مالي
  const K = require('../exportkit');
  const fOps = K.fieldsFor('operations', { role: 'operations' }).map((f) => f.k);
  const fFin = K.fieldsFor('operations', { role: 'accountant' }).map((f) => f.k);
  ok(fFin.length >= fOps.length, 'الحقول المالية بتظهر للمالية', { fin: fFin.length, ops: fOps.length });

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-CORE-03: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
