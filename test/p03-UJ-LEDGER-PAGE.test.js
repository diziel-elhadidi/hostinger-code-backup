'use strict';
// UJ-LEDGER-PAGE — تصدير دفتر الحسابات CSV كامل بدل تحميل الشاشة، بسقف ٥٠ ألف صف ورسالة تضييق الفترة.
const DIR = require('./_drill').mk('p03lexp-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03lexp');
const D = H.D;

(async () => {
  const acc = H.user('acc_lexp1', 'accountant', { phone: '01000008805', phone_verified: 1, verified: 1, active: 1, must_change: 0 });
  const r1 = await H.call('GET', '/api/ledger/export', { cookie: H.sess(acc) });
  H.ok(r1.status === 200, 'UJ-LEDGER-PAGE: تصدير الدفتر بيرجع ٢٠٠ للحسابات', r1.status + ' ' + String(r1.body).slice(0, 120));
  const ct = String((r1.headers && (r1.headers['Content-Type'] || r1.headers['content-type'])) || '');
  H.ok(/csv|text/i.test(ct), 'UJ-LEDGER-PAGE: الرد CSV مش صفحة الشاشة', ct);
  H.ok(/code,date,type,party,operation,net/.test(String(r1.body)), 'UJ-LEDGER-PAGE: رأس الأعمدة في الملف', String(r1.body).slice(0, 80));

  const r2 = await H.call('GET', '/api/ledger/export?month=2026-13', { cookie: H.sess(acc) });
  H.ok(r2.status === 400, 'UJ-LEDGER-PAGE: شهر بصيغة غلط (2026-13) بيرجع ٤٠٠ مش كل الصفوف', r2.status + ' ' + String(r2.body).slice(0, 120));

  const ops = H.user('ops_lexp1', 'operations', { phone: '01000008806', phone_verified: 1, verified: 1, active: 1, must_change: 0 });
  const r3 = await H.call('GET', '/api/ledger/export', { cookie: H.sess(ops) });
  H.ok(r3.status === 403, 'UJ-LEDGER-PAGE: موظف تشغيل ممنوع من التصدير (٤٠٣)', r3.status);

  H.done();
})();
