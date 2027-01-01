'use strict';
// DEF-380: كشف حساب العميل — الإجماليات لازم تطابق صفوف الكشف (مش أصفار من أرقام الطرف الناقصة).
const DIR = require('./_drill').mk('def380-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def380');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + m); };

(async () => {
  try {
    H.ins('parties', { code: 'CL-S380', name: 'عميل كشف', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_days: 30 });
    H.ins('offers', { code: 'OF-S380', date: '2026-12-01', client: 'CL-S380', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', tons: 20, calc: 'بالوزن (طن)', c_rate: 1000, client_price: 20000 });
    H.ins('operations', { code: 'OP-S380', offer: 'OF-S380', client: 'CL-S380', status: 'مقفلة مالياً', approval: 'معتمد', start_date: '2026-12-02', delivery_date: '2026-12-03', c_rate: 1000, c_qty: 20, unit: 'طن', cinv: 20000, client_price: 20000 });

    const uid = H.user('s380-client', 'portal', { party: 'CL-S380' });
    const ck = H.sess(uid);
    const r = await H.call('GET', '/api/portal/statement', { cookie: ck });
    ok(r.status === 200, '١) كشف الحساب بيرد', r.status + ' ' + JSON.stringify(r.json || {}).slice(0, 160));
    const j = r.json || {};
    const lines = j.lines || [];
    ok(lines.length > 0, '٢) الكشف فيه صفوف', lines.length);
    const invSum = Math.round(lines.reduce((a, l) => a + (Number(l.invoice) || 0), 0) * 100) / 100;
    const paidSum = Math.round(lines.reduce((a, l) => a + (Number(l.payment) || 0), 0) * 100) / 100;
    const t = j.totals || {};
    ok(typeof t.invoiced === 'number' && typeof t.paid === 'number' && typeof t.balance === 'number', '٣) الإجماليات أرقام مش undefined', JSON.stringify(t));
    ok(Number(t.invoiced) === invSum, '٤) إجمالي الفواتير = مجموع صفوف الكشف', JSON.stringify({ t: t.invoiced, sum: invSum }));
    ok(Number(t.paid) === paidSum, '٥) إجمالي المدفوع = مجموع صفوف الكشف', JSON.stringify({ t: t.paid, sum: paidSum }));
    ok(Math.abs(Number(t.balance) - (invSum - paidSum)) < 0.01, '٦) الرصيد = الفواتير − المدفوع', JSON.stringify({ b: t.balance, exp: invSum - paidSum }));
    ok(Number(t.invoiced) > 0, '٧) الإجمالي مش صفر رغم وجود شغل على الطرف', t.invoiced);
  } catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
