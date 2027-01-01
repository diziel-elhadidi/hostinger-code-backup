'use strict';
// UJ-LEDGER-TB — ميزان المراجعة: journal.trialBalance الحقيقية + المسار GET /api/ledger/trial-balance.
const DIR = require('./_drill').mk('p03tb-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03tb');
const D = H.D;
const J = require('../journal');

(async () => {
  const tb = J.trialBalance(new URL('http://x/api/ledger/trial-balance'), {});
  H.ok(!!tb && typeof tb.count === 'number' && Array.isArray(tb.rows), 'UJ-LEDGER-TB: الدالة بترجع صفوف حسابات');
  H.ok(tb.balanced === true && Math.abs(tb.total_debit - tb.total_credit) < 0.01, 'UJ-LEDGER-TB: الميزان متوازن (مدين = دائن)', tb.total_debit + ' / ' + tb.total_credit);
  H.ok(Object.prototype.hasOwnProperty.call(tb, 'diff'), 'UJ-LEDGER-TB: الفرق مكشوف في الرد (diff) مش مخبي');

  const acc = H.user('acc_tb1', 'accountant');
  const r1 = await H.call('GET', '/api/ledger/trial-balance', { cookie: H.sess(acc) });
  H.ok(r1.status === 200 && r1.json && r1.json.balanced === true, 'UJ-LEDGER-TB: GET /api/ledger/trial-balance بيرجع ٢٠٠ ومتوازن', r1.status + ' ' + String(r1.body).slice(0, 120));

  const ops = H.user('ops_tb1', 'operations');
  const r2 = await H.call('GET', '/api/ledger/trial-balance', { cookie: H.sess(ops) });
  H.ok(r2.status === 403, 'UJ-LEDGER-TB: موظف تشغيل ممنوع من الميزان (٤٠٣)', r2.status);

  H.done();
})();
