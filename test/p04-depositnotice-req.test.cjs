'use strict';
// DEPOSITNOTICE-REQ — إرسال إشعار العربون كان بيرمي ٥٠٠.
//   العيب: route(ctx) بيتفكّك بدون `req`، وتحته `readBody(req)` ⇒ ReferenceError على كل POST
//   لـ /deposit-notice/send ⇒ الشاشة بترجع ٥٠٠ مهما كان الطلب.
//   الفحص: نادي route الحقيقي بـctx فيه req؛ قبل الإصلاح كان بيرمي ReferenceError.
const H = require('./_evharness').boot('depositnotice-req');
const D = H.D;
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };

(async () => {
  const DN = require('../depositnotice');
  let err = null, code = null, body = null;
  const ctx = {
    req: { url: '/api/deposit-notice/send', method: 'POST', headers: {} },
    res: { writeHead(c) { code = c; }, end() { }, setHeader() { } },
    p: ['deposit-notice', 'send'], method: 'POST',
    u: { id: 1, username: 'admin-t', role: 'admin' },
    send: (res, c, b) => { code = c; body = b; return true; },
    readBody: async () => ({ offer: 'NO-SUCH-OFFER', note: 'اختبار' }),
    forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; }
  };
  try { await DN.route(ctx); } catch (e) { err = String((e && e.message) || e); }

  ok('١) مفيش ReferenceError على req', !/req is not defined|ReferenceError/i.test(String(err || '')), err ? err.slice(0, 70) : 'نضيف');
  ok('٢) المسار وصل لآخر (رد أو خطأ مجال معروف)', code !== null || (err && !/ReferenceError/.test(err)), 'code=' + code + ' err=' + String(err || '').slice(0, 40));

  // (٣) نفس الشيء على /sweep — بيستخدم نفس route
  let err2 = null;
  const ctx2 = Object.assign({}, ctx, { req: { url: '/api/deposit-notice/sweep', method: 'POST', headers: {} }, p: ['deposit-notice', 'sweep'] });
  try { await DN.route(ctx2); } catch (e) { err2 = String((e && e.message) || e); }
  ok('٣) sweep مابيرميش ReferenceError', !/req is not defined|ReferenceError/i.test(String(err2 || '')), err2 ? err2.slice(0, 70) : 'نضيف');

  // (٤) المصدر: req جوه الـdestructuring
  const fs = require('node:fs'), path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'depositnotice.js'), 'utf8');
  ok('٤) req مأخوذ من ctx', /const \{ req, res, p, method/.test(src), 'destructured');

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass: pass });
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
