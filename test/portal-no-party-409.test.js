'use strict';
// ============================================================================
// test/portal-no-party-409.test.js — NO_PARTY (٢٢ ديسمبر ٢٠٢٦، أمر main)
//   حساب بوابة شغال بلا طرف (party = NULL) كان بيرجع ٤٠٤ «الطرف المرتبط بالحساب
//   غير موجود» — يعني «مش موجود» لحساب موجود وشغال.
//   الصح: ٤٠٩ + كود NO_PARTY + رسالة تقول «مستني ربط بطرف».
//   node test/portal-no-party-409.test.js
// ============================================================================
require('./_harness').prepare('portalnoparty');
const P = require('../portal');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

const mkErr = (status) => (m) => { const e = new Error(m || 'x'); e.status = status; return e; };
const ctx = (p, u, method) => ({
  req: { headers: {} }, res: {}, url: '/api/portal/' + p.join('/'), p: ['portal'].concat(p), method: method || 'POST',
  u, send: () => true, readBody: async () => ({}), bad: mkErr(400), forbid: mkErr(403), nf: mkErr(404),
});
const call = async (c) => { try { await P.route(c); return null; } catch (e) { return e; } };
const U = { id: 90001, role: 'portal', username: '01143977496', name: 'account-no-party', party: null, token: 'noparty-token' };

(async () => {
  { const e = await call(ctx(['shipments', 'OP-X', 'truck'], U, 'POST'));
    ok(!!e, '١) الطلب بيرمي خطأ مش بيكمل', e && e.status);
    ok(!!e && e.status === 409, '١) الحساب بلا طرف = ٤٠٩ مش ٤٠٤', e && e.status);
    ok(!!e && e.code === 'NO_PARTY', '١) الخطأ ليه كود NO_PARTY', e && e.code);
    ok(!!e && /مش مربوط بطرف/.test(String(e.message)), '١) الرسالة بتقول «مش مربوط بطرف»', e && e.message); }
  { const e = await call(ctx(['statement'], U, 'GET'));
    ok(!!e && e.status === 409 && e.code === 'NO_PARTY', '٢) طلبات العميل بنفس الكود ٤٠٩', e && e.status); }
  { const e = await call(ctx(['shipments', 'OP-X', 'truck'], Object.assign({}, U, { role: 'client' }), 'POST'));
    ok(!!e && e.status === 403, '٣) الدور الغلط لسه ٤٠٣ (مش ٤٠٩)', e && e.status); }

  console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail === 0 ? 0 : 1);
})();
