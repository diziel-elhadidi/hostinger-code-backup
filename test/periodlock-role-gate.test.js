'use strict';
// UJ-ACC-08-FIN-CLOSE-NO-GATE — بند 106 (مسار المحاسب والمراجع)
//   العيب: مفيش بوابة دور على الإقفال المالي في السيرفر — أي حد يقفل الشهر.
//   الاختبار بيتأكد إن مسار /api/periodlock (lock/unlock) بيمنع غير المالية والإدارة،
//   وإن المالية والإدارة بيعدّوا، وإن القاعدة مطبقة في الكود نفسه (مش في الشاشة بس).
//   node test/periodlock-role-gate.test.js
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'periodlock.js'), 'utf8');

ok(/const _canLock = SC\.top\(u\) \|\| SC\.moneyBoss\(u\)/.test(SRC), 'UJ-ACC-08-FIN-CLOSE-NO-GATE: بوابة الدور موجودة في periodlock.js (top أو moneyBoss)');
// ١ يناير ٢٠٢٧ (تحويل الواجهة للفصحى — فرع instinct/msa-0101): رسالة البوابة اتحوّلت من «… بس» لـ«… فقط». التيست بيدوّر على نص الرسالة في المصدر، فاتحدّث. مفيش منطق اتغيّر.
ok(/if \(!_canLock && p\[1\] !== 'correct' && method !== 'GET'\) throw forbid\('قفل الفترات للإدارة ومدير الحسابات فقط'\)/.test(SRC), 'UJ-ACC-08-FIN-CLOSE-NO-GATE: القفل والفتح ممنوعين لغير المالية والإدارة');
ok(/p\[1\] === 'unlock'/.test(SRC) && /p\[1\] === 'lock'/.test(SRC), 'UJ-ACC-08-FIN-CLOSE-NO-GATE: المسارين (lock/unlock) تحت نفس البوابة');

// بديل db: الاختبار عن البوابة، مش عن قاعدة البيانات
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const stmt = { get: () => null, all: () => [], run: () => ({}) };
stub('../db', { db: { prepare: () => stmt, exec: () => {} }, audit: () => {}, now: () => '2026-12-25T00:00:00Z', hasTestCol: () => false, getSettings: () => ({}), setSetting: () => {} });
const PL = require('../periodlock');

const forbid = (m) => { const e = new Error(m); e.status = 403; e.code = 'FORBIDDEN'; throw e; };
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const ctx = (u, p, method) => ({
  req: {}, res: {}, p, method, u, url: '/api/' + p.join('/'),
  send: () => true, readBody: async () => ({}), bad, forbid, nf: () => { const e = new Error('not found'); e.status = 404; throw e; },
});

(async () => {
  let thrown = null;
  try { await PL.route(ctx({ username: 'ops1', role: 'operations' }, ['periodlock', 'lock'], 'POST')); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 403, 'UJ-ACC-08-FIN-CLOSE-NO-GATE: موظف تشغيل ماينفعش يقفل الشهر (403)', thrown && (thrown.status + ' ' + thrown.message));

  thrown = null;
  try { await PL.route(ctx({ username: 'sales1', role: 'sales' }, ['periodlock', 'unlock'], 'POST')); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 403, 'UJ-ACC-08-FIN-CLOSE-NO-GATE: موظف مبيعات ماينفعش يفتح شهر مقفول (403)');

  thrown = null;
  try { await PL.route(ctx({ username: 'drv', role: 'driver' }, ['periodlock', 'lock'], 'POST')); } catch (e) { thrown = e; }
  ok(thrown && thrown.status === 403, 'UJ-ACC-08-FIN-CLOSE-NO-GATE: السواق ماينفعش يقفل الشهر (403)');

  // الإدارة بتعدي بوابة الدور (بترجع قبل ما توصل لقاعدة البيانات في GET)
  thrown = null; let sent = null;
  try { await PL.route({ req: {}, res: {}, p: ['periodlock'], method: 'GET', u: { username: 'admin', role: 'admin' }, url: '/api/periodlock', send: (res, code, body) => { sent = body; return true; }, readBody: async () => ({}), bad, forbid, nf: () => { throw new Error('nf'); } }); } catch (e) { thrown = e; }
  ok(thrown === null && sent && Array.isArray(sent.months), 'UJ-ACC-08-FIN-CLOSE-NO-GATE: مدير النظام بيعدي البوابة ويشوف الأشهر المقفولة', thrown && thrown.message);

  console.log(fails ? `\n${fails} فشل` : '\nUJ-ACC-08-FIN-CLOSE-NO-GATE: كل الفحوص نجحت');
  process.exit(fails ? 1 : 0);
})();
