'use strict';
// ============================================================================
// DEPOSIT-EXEMPT-ROUTE — مسار لوحة التحكم للإعفاء اليدوي من الديبوزيت.
//   مصدر القرار: محمد ٢٨ ديسمبر ٨:٠٧م (عبر main) + main ٩:١٠م (ملف راوت جديد + سطر تسجيل واحد).
//   المقيس: ٢٠٠ للمالك/الإدارة · ٤٠٣ للمحاسب · ٤٠٠ بلا سبب · ٤٠٩ مكرر · ٢٠٠ إلغاء · التدقيق.
//   node test/deposit-exempt-route.test.js
// ============================================================================
const H = require('./_evharness').boot('dexroute');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'DEPOSIT-EXEMPT-ROUTE: ' + l, x);
const D = H.D, ins = H.ins;
const R = require('../depositexempt-route');

ins('parties', { code: 'CL-DR', type: 'عميل مباشر', name: 'عميل الإعفاء', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0 });
D.bump();

const call = async (p, method, u, body, url) => {
  let out = null, err = null;
  const ctx = {
    p: p, method: method, u: u, url: url || '/api/' + p.join('/'),
    req: { headers: {} }, res: {},
    readBody: async () => body || {},
    send: (r, st, b) => { out = { status: st, body: b }; },
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m); e.status = 404; return e; },
  };
  try { const handled = await R.route(ctx); if (!handled) out = { status: 0, body: 'not-handled' }; }
  catch (e) { err = e; }
  return { out: out, err: err };
};
const MGR = { username: 'mgr1', role: 'admin' };
const ACC = { username: 'acc1', role: 'accountant' };

(async () => {
  // ١) مسار تاني ⇒ مش بتاعنا
  H.ok((await call(['offers', 'x'], 'GET', MGR)).out.status === 0, 'المسار التاني مش بيتخطف', 'ok');

  // ٢) المحاسب مرفوض على القراءة والكتابة
  H.ok((await call(['admin', 'deposit-exempt'], 'GET', ACC, null, '/api/admin/deposit-exempt?party=CL-DR')).err.status === 403, 'المحاسب مايقراش (٤٠٣)');
  H.ok((await call(['admin', 'deposit-exempt'], 'POST', ACC, { party: 'CL-DR', reason: 'x' })).err.status === 403, 'المحاسب مايعفيش (٤٠٣)');

  // ٣) بلا سبب ⇒ ٤٠٠
  H.ok((await call(['admin', 'deposit-exempt'], 'POST', MGR, { party: 'CL-DR', reason: '' })).err.code === 'NO_REASON', 'إعفاء بلا سبب ⇒ ٤٠٠');

  // ٤) الإعفاء بيمشي وبيظهر في القراءة
  const g = await call(['admin', 'deposit-exempt'], 'POST', MGR, { party: 'CL-DR', reason: 'اتفاق خاص' });
  H.ok(g.out && g.out.status === 200 && g.out.body.exempt === true, 'إعفاء الإدارة ⇒ ٢٠٠', g.out && g.out.status);
  const q = await call(['admin', 'deposit-exempt'], 'GET', MGR, null, '/api/admin/deposit-exempt?party=CL-DR');
  H.ok(q.out.body.exempt === true && q.out.body.exemption.by === 'mgr1' && q.out.body.exemption.reason === 'اتفاق خاص', 'القراءة بترجّع مين وليه', q.out.body);

  // ٥) مكرر ⇒ ٤٠٩
  H.ok((await call(['admin', 'deposit-exempt'], 'POST', MGR, { party: 'CL-DR', reason: 'تاني' })).err.status === 409, 'إعفاء مكرر ⇒ ٤٠٩');

  // ٦) الإلغاء
  const rv = await call(['admin', 'deposit-exempt', 'revoke'], 'POST', MGR, { party: 'CL-DR', reason: 'انتهى' });
  H.ok(rv.out && rv.out.status === 200 && rv.out.body.revoked === true, 'الإلغاء ⇒ ٢٠٠', rv.out && rv.out.status);
  H.ok((await call(['admin', 'deposit-exempt'], 'GET', MGR, null, '/api/admin/deposit-exempt?party=CL-DR')).out.body.exempt === false, 'بعد الإلغاء مفيش إعفاء');

  // ٧) التدقيق
  const au = D.db.prepare("SELECT action FROM audit WHERE action LIKE 'deposit_exempt%'").all().map((x) => x.action);
  H.ok(au.indexOf('deposit_exempt_grant') >= 0 && au.indexOf('deposit_exempt_revoke') >= 0, 'الإعفاء والإلغاء في التدقيق', au);

  const f = H.T.fail.length;
  console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
  process.exit(f ? 1 : 0);
})();
