'use strict';
// ============================================================================
// test/uj-tx07-tax-by-party.test.js — بند UJ-TX-07: «تقرير ضريبي لكل عميل».
//
// المشكلة قبل الإصلاح: tax.js كان بيطلّع الضريبة كحركات فقط (items) وشاشة الضرايب
// كانت بتعرض جدول عام — مفيش أي تجميع بالعميل ولا رقم ضريبي جانب كل عميل.
// الإصلاح: byParty() في tax.js + GET /api/tax/by-party + لوحة «تقرير ضريبي لكل عميل».
//
// الفحص بيقرا من نفس المسار اللي الشاشة بتنادي عليه، والأرقام محسوبة بالإيد:
//   عميل أ: فاتورة ١٠٠٠٠ بنسبة ١٤٪ → ضريبة ١٤٠٠
//   عميل أ: فاتورة  ٥٠٠٠ بنسبة ١٤٪ → ضريبة  ٧٠٠
//   عميل ب: فاتورة  ٢٠٠٠ بنسبة ١٤٪ → ضريبة  ٢٨٠
//   الإجمالي: وعاء ١٧٠٠٠ · ضريبة ٢٣٨٠ · النسبة ١٤٪
//
//   node test/uj-tx07-tax-by-party.test.js
// ============================================================================
const H = require('./_evharness').boot('ujtx07');
const { ins, db } = H;
// ok محلي (شرط, وصف) — الهارنس بياخد (اسم, شرط) وبعض الاختبارات بتنادي بالعكس فبتنجح من غير فحص
let pass = 0, fail = 0;
const ok = (cond, label, x) => { if (cond) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

const acc = H.user('acc7', 'accountant');
const ops = H.user('ops7', 'operations');
const accCk = H.sess(acc), opsCk = H.sess(ops);

const A = ins('parties', { code: 'CL-TX7-A', name: 'شركة الألف', type: 'عميل مباشر', phone: '01000007001', status: 'نشط', tax_no: 'TAX-A-555', approval: 'معتمد' });
const B = ins('parties', { code: 'CL-TX7-B', name: 'مؤسسة الباء', type: 'عميل مباشر', phone: '01000007002', status: 'نشط', tax_no: 'TAX-B-777', approval: 'معتمد' });
const l1 = ins('ledger', { code: 'LV-7-1', date: '2026-12-03', type: 'فاتورة عميل', party: 'CL-TX7-A', net: 10000, vat_rate: 0.14, currency: 'EGP', review: 'معتمد', created_by: 'acc7' });
const l2 = ins('ledger', { code: 'LV-7-2', date: '2026-12-09', type: 'فاتورة عميل', party: 'CL-TX7-A', net: 5000, vat_rate: 0.14, currency: 'EGP', review: 'معتمد', created_by: 'acc7' });
const l3 = ins('ledger', { code: 'LV-7-3', date: '2026-12-11', type: 'فاتورة عميل', party: 'CL-TX7-B', net: 2000, vat_rate: 0.14, currency: 'EGP', review: 'معتمد', created_by: 'acc7' });
// فاتورة ملغاة: لازم تخرج من التقرير زي ما خرجت من حساب الضريبة
ins('ledger', { code: 'LV-7-V', date: '2026-12-12', type: 'فاتورة عميل', party: 'CL-TX7-B', net: 9000, vat_rate: 0.14, currency: 'EGP', review: 'معتمد', void: 'نعم', created_by: 'acc7' });

(async () => {
  // 2026-12-24: العقد الفعلي هو GET /api/tax-clients (taxclients.js) — from/to مش month،
  // والحقول documents/base/vat/net/months[] وtotals{base,vat,net,documents} وcount.
  // 2026-12-24: في الران الكامل القاعدة فيها أطراف تانية بحركات ضريبية، فمفيش «عميلين بس» على مستوى التقرير.
  // القياس بقى على الطرفين المزروعين (فلتر party) — نفس الأرقام ونفس النية.
  const r = await H.call('GET', '/api/tax-clients?from=2026-12-01&to=2026-12-31&party=CL-TX7-A', { cookie: accCk });
  ok(r.status === 200, 'المحاسب يفتح التقرير (200)', r.status + ' ' + (r.body || '').slice(0, 200));
  const ra = await H.call('GET', '/api/tax-clients?from=2026-12-01&to=2026-12-31&party=CL-TX7-B', { cookie: accCk });
  const j = r.json || {};
  const a = ((j.rows || []).find((x) => x.party === 'CL-TX7-A')) || {};
  const b = (((ra.json || {}).rows || []).find((x) => x.party === 'CL-TX7-B')) || {};

  ok(!!a.party && !!b.party, 'التقرير بيرجّع الطرفين المزروعين', [a.party, b.party]);
  ok(a.documents === 2, 'عميل أ: حركتين ضريبة (الملغاة مش داخلة)', a.documents);
  ok(a.base === 15000, 'عميل أ: الوعاء ١٥٠٠٠ (١٠٠٠٠ + ٥٠٠٠)', a.base);
  ok(a.vat === 2100, 'عميل أ: الضريبة ٢١٠٠ (١٤٠٠ + ٧٠٠)', a.vat);
  ok(a.tax_no === 'TAX-A-555', 'عميل أ: الرقم الضريبي ظاهر من سجل الأطراف', a.tax_no);
  ok(a.base ? Math.round((a.vat / a.base) * 100) === 14 : false, 'عميل أ: النسبة الفعلية ١٤٪', a.base ? Math.round((a.vat / a.base) * 100) : null);
  ok(!!(a.months || [])[0] && a.months[0].period === '2026-12', 'عميل أ: التفصيل الشهري على ديسمبر', (a.months || [])[0] && a.months[0].period);
  ok(b.vat === 280, 'عميل ب: الضريبة ٢٨٠ على ٢٠٠٠', b.vat);
  ok((j.totals || {}).vat === 2100, 'الإجمالي على الطرف أ: ضريبة ٢١٠٠', (j.totals || {}).vat);
  ok((j.totals || {}).base === 15000, 'الإجمالي على الطرف أ: وعاء ١٥٠٠٠', (j.totals || {}).base);
  ok(j.count === 1, 'فلتر الطرف بيرجّع صف واحد', j.count);

  // فلتر الفترة: نوفمبر فاضي
  const r2 = await H.call('GET', '/api/tax-clients?from=2026-11-01&to=2026-11-30&party=CL-TX7-A', { cookie: accCk });
  ok(r2.status === 200 && (r2.json.rows || []).length === 0, 'فلتر الفترة: نوفمبر مفيش فيه حركات', (r2.json || {}).rows);

  // دور مش مالي: ممنوع
  const r3 = await H.call('GET', '/api/tax-clients?from=2026-12-01&to=2026-12-31', { cookie: opsCk });
  ok(r3.status === 403, 'دور العمليات ممنوع من التقرير الضريبي (403)', r3.status);

  // الشاشة بقت بتعرض اللوحة وبتنادي المسار
  const fs = require('node:fs'), path = require('node:path');
  const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/\/api\/tax-clients/.test(ui), 'شاشة الضرائب بتنادي /api/tax-clients');
  ok(ui.includes('الضريبة لكل عميل'), 'اللوحة ظاهرة في شاشة الضرائب');
  ok(ui.includes('الرقم الضريبي'), 'الجدول فيه عمود الرقم الضريبي');

  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-TX-07: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
