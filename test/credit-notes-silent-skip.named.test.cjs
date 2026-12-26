'use strict';
// ============================================================================
// CREDIT-NOTES-SILENT-SKIP — الإشعار الدائن يتعمل فعلًا ومايتخطاش في صمت
//   العيب: جدول credit_notes مكانش بيتعمل على القاعدة (server.js مكانش بينادي ensure)
//   ⇒ أي إشعار دائن كان بيتخطى في صمت / بيرمي.
//   التيست: السيرفر بيقوم ← المحاسب بيصدر إشعار دائن من الراوت الحقيقي ← مستند مرقّم.
//   الأب: d476191e · الإصلاح: 4ee06617
// ============================================================================
const H = require('./_evharness').boot('credit-notes-skip');
const CODE = 'CREDIT-NOTES-SILENT-SKIP';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const D = require('../db');
  const tbl = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='credit_notes'").get();
  ok(!!tbl, 'جدول credit_notes اتعمل مع إقلاع السيرفر (مش متخطي في صمت)', tbl && tbl.name);

  H.ins('parties', { code: 'CL-CN', name: 'عميل الإشعار', type: 'عميل مباشر', tax_class: 'شركة' });
  const u = H.user('cn_acct', 'accountant');
  const cookie = H.sess(u);

  const r = await H.call('POST', '/api/credit-notes', { cookie, body: { party: 'CL-CN', issue_date: '2026-12-26', subtotal: 500, vat_rate: 14, reason: 'خصم عجز معتمد' } });
  ok(r.status === 200, 'إصدار إشعار دائن بيرد 200', r.status + ' ' + String(r.body).slice(0, 200));
  const code = r.json && (r.json.code || (r.json.row && r.json.row.code));
  ok(!!code && /^CN-/.test(String(code)), 'الإشعار طلع برقم مستند CN-…', code);
  const row = code ? D.db.prepare('SELECT * FROM credit_notes WHERE code=?').get(String(code)) : null;
  ok(!!row && Number(row.subtotal) === 500, 'الإشعار محفوظ بالمبلغ', row && JSON.stringify({ c: row.code, s: row.subtotal }));

  const l = await H.call('GET', '/api/credit-notes?party=CL-CN', { cookie });
  const lrows = (l.json && Array.isArray(l.json.rows)) ? l.json.rows : (Array.isArray(l.json) ? l.json : []);
  ok(l.status === 200 && lrows.some((x) => x.code === code), 'الإشعار بيظهر في القايمة', l.status + ' ' + String(l.body).slice(0, 120));

  H.done(null, { pass, fail });
})();
