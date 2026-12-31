// BTN-BANK-LINE-404 — أزرار مطابقة سطر الكشف (تسوية/تجاهل/مطابقة/فك) كانت بتنادي مسارات مش موجودة
// والدوال نفسها مكتوبة (settle/setMatch/unmatch). الفحص بيمشي على السيرفر الحقيقي بجلسة محاسب.
const H = require('./_evharness').boot('bankline');
const assert = require('assert');
(async () => {
  const D = H.D;
  const acc = H.user('bl_acct', 'accountant');
  const ck = H.sess(acc);
  // حساب بنكي + كشف + سطرين (واحد مدين وواحد دائن)
  const a = await H.call('POST', '/api/bank/accounts', { cookie: ck, body: { code: 'BA-1', label: 'بنك اختبار', currency: 'EGP', gl_account: '1020' } });
  assert.ok([200, 201].includes(a.status), 'حساب بنكي اتعمل — ' + a.status + ' ' + String(a.body).slice(0, 120));
  const accId = (JSON.parse(a.body) || {}).id;
  D.db.prepare("INSERT INTO bank_statements (account_id, period_from, period_to, file_name, is_test) VALUES (?,?,?,?,0)").run(accId, '2026-12-01', '2026-12-31', 'x.csv');
  const stId = D.db.prepare('SELECT id FROM bank_statements ORDER BY id DESC LIMIT 1').get().id;
  const mkLine = (seq, debit, credit, desc) => {
    D.db.prepare("INSERT INTO bank_statement_lines (statement_id, seq, value_date, description, debit, credit, match_status, is_test) VALUES (?,?,?,?,?,?, 'unmatched', 0)").run(stId, seq, '2026-12-20', desc, debit, credit);
    return D.db.prepare('SELECT id FROM bank_statement_lines ORDER BY id DESC LIMIT 1').get().id;
  };
  const l1 = mkLine(1, 5000, 0, 'إيداع عميل'), l2 = mkLine(2, 0, 700, 'مصروف بنكي'), l3 = mkLine(3, 0, 300, 'عمولة');

  let r = await H.call('POST', '/api/bank/line/' + l2 + '/ignore', { cookie: ck, body: {} });
  assert.strictEqual(r.status, 200, 'زر التجاهل بيرد ٢٠٠ — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 100));
  assert.strictEqual(JSON.parse(r.body).match_status, 'ignored', 'السطر بقى متجاهَل');

  r = await H.call('POST', '/api/bank/line/' + l3 + '/match', { cookie: ck, body: { kind: 'invoice', ref: 'INV-1', amount: 300 } });
  assert.strictEqual(r.status, 200, 'زر المطابقة بيرد ٢٠٠ — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 100));
  assert.strictEqual(JSON.parse(r.body).match_status, 'matched', 'السطر بقى مطابَق');

  r = await H.call('POST', '/api/bank/line/' + l3 + '/unmatch', { cookie: ck, body: {} });
  assert.strictEqual(r.status, 200, 'فك المطابقة بيرد ٢٠٠ — الفعلي ' + r.status);
  assert.strictEqual(JSON.parse(r.body).match_status, 'unmatched', 'السطر رجع غير مطابَق');

  r = await H.call('POST', '/api/bank/line/' + l1 + '/settle', { cookie: ck, body: { contra_account: '1200' } });
  assert.strictEqual(r.status, 200, 'زر التسوية بيرد ٢٠٠ — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 120));
  const body = JSON.parse(r.body) || {};
  assert.strictEqual(body.line && body.line.match_status, 'settled', 'السطر بقى متسوّى');
  assert.ok(body.entry && body.entry.no, 'اتعمل قيد تسوية برقم — ' + JSON.stringify(body.entry));
  assert.ok(/مسار غير موجود/.test(String((await H.call('POST', '/api/bank/line/999999/settle', { cookie: ck, body: {} })).body)) === false, 'السطر الغلط بيرد «غير موجود» مش «مسار غير موجود»');

  console.log('BTN-BANK-LINE-ACTIONS PASS ' + JSON.stringify({ ignore: 'ignored', match: 'matched', unmatch: 'unmatched', settle: body.entry && body.entry.no }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
