// ITEM: SEC-BANK-FILTER
// بند SEC-BANK-FILTER — كشوف البنك: account إجباري (فاضي/مش رقم/حقن = ٤٠٠) والحساب الغلط = قايمة فاضية مش كل الحسابات. متحقق على برود 3c375fa7 كمان.
'use strict';
// test/bank-statements.test.js — كشوف البنك: الفلتر إجباري (٢٢ ديسمبر ٢٠٢٦، أمر main):
// account فاضي أو مش رقم → ٤٠٠ · رقم مش موجود → قايمة فاضية · رقم صحيح → كشوفه بس.
// التشغيل: node test/bank-statements.test.js
const H = require('./_evharness').boot('bankstmt');
(async () => {
  const ck = H.sess(H.user('qa-bank', 'accountant', { email_verified: 1 }));
  const acc1 = Number(H.ins('bank_accounts', { code: 'BK-1', label: 'حساب ١', bank: 'بنك', currency: 'EGP' }));
  const acc2 = Number(H.ins('bank_accounts', { code: 'BK-2', label: 'حساب ٢', bank: 'بنك', currency: 'EGP' }));
  H.ins('bank_statements', { account_id: acc1, period_from: '2026-12-01', period_to: '2026-12-31', status: 'جديد' });
  H.ins('bank_statements', { account_id: acc2, period_from: '2026-12-01', period_to: '2026-12-31', status: 'جديد' });

  let r = await H.call('GET', '/api/bank/statements', { cookie: ck });
  H.ok('من غير account → ٤٠٠', r.status === 400, r.status + ' ' + String(r.body).slice(0, 140));
  r = await H.call('GET', '/api/bank/statements?account=', { cookie: ck });
  H.ok('account فاضي → ٤٠٠', r.status === 400, r.status + ' ' + String(r.body).slice(0, 140));
  r = await H.call('GET', '/api/bank/statements?account=abc', { cookie: ck });
  H.ok('account مش رقم → ٤٠٠', r.status === 400, r.status + ' ' + String(r.body).slice(0, 140));
  r = await H.call('GET', "/api/bank/statements?account=1%20OR%201=1--", { cookie: ck });
  H.ok('account فيه حقن → ٤٠٠', r.status === 400, r.status + ' ' + String(r.body).slice(0, 140));
  r = await H.call('GET', '/api/bank/statements?account=999999', { cookie: ck });
  H.ok('حساب مش موجود → قايمة فاضية', r.status === 200 && (((r.json || {}).statements) || []).length === 0, r.status + ' ' + String(r.body).slice(0, 140));
  r = await H.call('GET', '/api/bank/statements?account=' + acc1, { cookie: ck });
  const rows = ((r.json || {}).statements) || [];
  H.ok('حساب صحيح → كشوفه بس', r.status === 200 && rows.length === 1 && Number(rows[0].account_id) === acc1, JSON.stringify(rows).slice(0, 160));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
