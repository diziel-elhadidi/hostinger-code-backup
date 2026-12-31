// DEF-112 (BANK-ACCOUNT-ADD-FORM-MISSING) — الـAPI موجود والشاشة مش موجودة.
// الفحص: (١) الشاشة فيها نموذج إضافة حساب بالحقول اللي الـAPI بيقبلها وبينده على المسار الصح،
//        (٢) والمسار نفسه شغّال على السيرفر: إضافة ⇒ القايمة بترجّع الحساب الجديد.
const H = require('./_evharness').boot('bankacctform');
const fs = require('node:fs'), path = require('node:path'), assert = require('assert');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

(async () => {
  // ---------- (١) الشاشة ----------
  const i = SRC.indexOf('async function pageBank(');
  assert.ok(i > 0, 'شاشة المطابقة البنكية موجودة');
  const block = SRC.slice(i, i + 4000);
  assert.ok(/إضافة حساب بنكي/.test(block), 'الشاشة فيها قسم «إضافة حساب بنكي»');
  for (const k of ['code', 'label', 'bank', 'account_no', 'iban', 'currency', 'gl_account']) {
    assert.ok(new RegExp("fld\\('" + k + "'").test(block), 'النموذج فيه خانة ' + k);
  }
  assert.ok(/api\('bank\/accounts',\s*\{\s*method:\s*'POST'/.test(block), 'النموذج بينده POST /api/bank/accounts');

  // ---------- (٢) المسار شغّال ----------
  const ck = H.sess(H.user('bk_form_acct', 'accountant'));
  let r = await H.call('POST', '/api/bank/accounts', { cookie: ck, body: { code: 'BA-NEW', label: 'البنك الأهلي — جاري', bank: 'NBE', account_no: '123456', iban: 'EG30000', currency: 'EGP', gl_account: '1020' } });
  assert.strictEqual(r.status, 200, 'إضافة حساب بنكي ⇒ ٢٠٠ — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 140));
  r = await H.call('GET', '/api/bank/accounts', { cookie: ck });
  const accs = (JSON.parse(r.body) || {}).accounts || [];
  assert.ok(accs.some((a) => a.code === 'BA-NEW' && a.gl_account === '1020'), 'الحساب الجديد ظاهر في القايمة — ' + JSON.stringify(accs.map((a) => a.code)));

  // كود مكرر ⇒ رفض واضح (مش ٥٠٠)
  r = await H.call('POST', '/api/bank/accounts', { cookie: ck, body: { code: 'BA-NEW', label: 'مكرر' } });
  assert.strictEqual(r.status, 400, 'كود مكرر ⇒ ٤٠٠ — الفعلي ' + r.status);

  console.log('DEF-112-BANK-ACCOUNT-FORM PASS ' + JSON.stringify({ form_fields: 7, post_endpoint: 'bank/accounts', created: 'BA-NEW', dup_rejected: 400 }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
