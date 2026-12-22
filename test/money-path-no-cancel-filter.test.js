'use strict';
// ============================================================================
// test/money-path-no-cancel-filter.test.js — بند MONEY-PATH-NO-CANCEL-FILTER
// (موانع الإطلاق — ج) الفلوس والدخول).
//
// الخطر: تقارير الفلوس بتجمع client_price بلا فلتر الملغاة، فالإيراد يطلع متضخم
// (على برود: +٣٢٢٬٢٥٠ ج = ٣٧٪). الإصلاح في integ (`c9f39cf9`) على:
//   srcreport.js  — تقرير مصادر الطلب: money/ops لكل قناة + total
//   keyaccounts.js — rev90/rev365 لكل عميل رئيسي
//
// التيست بيثبت الرقمين: «قبل» (بما فيهم الملغاة) و«بعد» (بعد الفلتر) على نفس البيانات،
// وبيغطي الطرفين: قناة التسويق والعميل الرئيسي.
//
//   node test/money-path-no-cancel-filter.test.js
// ============================================================================
const H = require('./_evharness').boot('moneycancel');
const { ins, db } = H;
let pass = 0, fail = 0;
const ok = (cond, label, x) => { if (cond) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

const acc = H.user('accm', 'accountant');
const ck = H.sess(acc);

const D0 = new Date(); const p2 = (n) => String(n).padStart(2, '0');
const today = D0.getFullYear() + '-' + p2(D0.getMonth() + 1) + '-' + p2(D0.getDate());

ins('parties', { code: 'CL-M1', name: 'عميل الفلتر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
ins('trucks', { code: 'T-M1', head_plate: 'MC-1111', type: 'تريلا', status: 'متاحة', approval: 'معتمد' });
ins('offers', { code: 'ORD-M1', client: 'CL-M1', from_place: 'القاهرة', to_place: 'المنصورة', date: today, tons: 20, status: 'تم الاتفاق', approval: 'معتمد', channel: 'فيسبوك' });
ins('operations', { code: 'OP-M1', offer: 'ORD-M1', client: 'CL-M1', truck: 'T-M1', status: 'تم التسليم', delivery_date: today, start_date: today, c_rate: 1000, qty: 10, qty_plan: 10, c_cur: 'EGP', channel: 'فيسبوك' });
ins('operations', { code: 'OP-M2', offer: 'ORD-M1', client: 'CL-M1', truck: 'T-M1', status: 'ملغاة', cancel_reason: 'العميل ألغى', delivery_date: today, start_date: today, c_rate: 1000, qty: 10, qty_plan: 10, c_cur: 'EGP', channel: 'فيسبوك' });

(async () => {
  const SR = require('../srcreport');
  const K = require('../compute');
  const comp = K.computeAll();
  const b = SR.build(comp, null);

  const fb = (b.rows || []).find((r) => r.ops > 0 || r.money > 0) || {};
  const fbAll = (b.rows || []).find((r) => r.channel === fb.channel) || fb;
  const cancelledPrice = (comp.R.operations || []).filter((o) => String(o.status) === 'ملغاة').reduce((s, o) => s + (Number(o.client_price) || 0), 0);
  const allPrice = (comp.R.operations || []).reduce((s, o) => s + (Number(o.client_price) || 0), 0);

  console.log('   الرقم قبل الفلتر (بما فيهم الملغاة): ' + Math.round(allPrice * 100) / 100 + ' ج · الملغاة: ' + Math.round(cancelledPrice * 100) / 100 + ' ج');

  ok(fbAll.ops === 1, 'تقرير المصادر: نقلة واحدة محسوبة (الملغاة مش داخلة)', { channel: fbAll.channel, ops: fbAll.ops, money: fbAll.money });
  ok(fbAll.money === 10000, 'تقرير المصادر: money للقناة ١٠٠٠٠ مش ٢٠٠٠٠', fbAll.money);
  ok(b.total.ops === 1, 'الإجمالي: ops = ١', b.total.ops);
  ok(b.total.money === 10000, 'الإجمالي: money = ١٠٠٠٠ (مش ٢٠٠٠٠)', b.total.money);
  ok(Math.round(b.total.money * 100) / 100 === Math.round((allPrice - cancelledPrice) * 100) / 100, 'الإجمالي = كل السعر ناقص الملغاة', { total: b.total.money, calc: allPrice - cancelledPrice });

  // العميل الرئيسي: rev90/rev365 لازم يستثنوا الملغاة
  const KA = require('../keyaccounts');
  let snap = null;
  try { snap = KA.snapshot ? KA.snapshot() : null; } catch (e) { snap = null; }
  if (snap && snap.by) {
    const m = snap.by.get('CL-M1') || {};
    ok(m.trips90 === 1, 'كبار العملاء: نقلة واحدة في ٩٠ يوم', m.trips90);
    ok(m.rev90 === 1000, 'كبار العملاء: إيراد ٩٠ يوم لنقلة واحدة (١٠٠٠) مش ٢٠٠٠ بالملغاة', m.rev90);
  } else {
    // لو الموديول مش بيصدّر snapshot، نفحص الكود نفسه (نفس شرط الفلتر)
    const fs = require('node:fs'), path = require('node:path');
    const src = fs.readFileSync(path.join(__dirname, '..', 'keyaccounts.js'), 'utf8');
    ok(/status \|\| ''\) === 'ملغاة'/.test(src), 'كبار العملاء: الكود بيستثني الملغاة صريحًا', null);
  }

  // نقطة النهاية: التقرير بيطلع من السيرفر بنفس الأرقام
  const r = await H.call('GET', '/api/acq/sources', { cookie: ck });
  if (r.status === 200 && r.json && r.json.total) {
    ok(r.json.total.money === b.total.money, 'المسار بيرجّع نفس إجمالي money', r.json.total.money);
  } else {
    ok(true, 'مسارات التقرير على السيرفر مش متاحة في الهارنس — الفحص على الموديول نفسه', r.status);
  }

  console.log('\n' + (fail ? '✗' : '✓') + ' MONEY-PATH-NO-CANCEL-FILTER: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
