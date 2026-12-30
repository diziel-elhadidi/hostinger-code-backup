'use strict';
// ============================================================================
// test/uj-acc-08-fin-close-no-gate.test.cjs — UJ-ACC-08-FIN-CLOSE-NO-GATE (مسار الفلوس)
//   القاعدة: الإقفال المالي (lock/unlock) مقفول على الإدارة والمالية بس — أي موظف تاني 403.
//   البوابة في السيرفر نفسه (periodlock.route): _canLock = scope.top || scope.moneyBoss.
//   ملاحظة إثبات: الملف نفسه اتولد بالبوابة في كوميت snapshot (f18b6d55) — مفيش كوميت تصليح
//   مستقل، فالأب (f18b6d55^) مفيهوش periodlock.js خالص. الاختبار بيفشل هناك وبيعدي هنا.
//   node test/uj-acc-08-fin-close-no-gate.test.cjs
// ============================================================================
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const stub = (rel, exports) => { let p = null; try { p = require.resolve(rel); } catch (e) { return false; } require.cache[p] = { id: p, filename: p, loaded: true, exports }; return true; };

const stmt = { get: () => null, all: () => [], run: () => ({}) };
stub('../db', { db: { prepare: () => stmt, exec: () => {}, transaction: (f) => f }, audit: () => {}, bump: () => {}, now: () => '2026-12-25T00:00:00Z', getSettings: () => ({}), setSetting: () => {} });

let PL = null, loadErr = null;
try { PL = require('../periodlock'); } catch (e) { loadErr = e; }
ok(!!PL, 'UJ-ACC-08-FIN-CLOSE-NO-GATE: موديول periodlock موجود (البوابة بتعيش في السيرفر)', loadErr && loadErr.message);
if (!PL) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

const forbid = (m) => { const e = new Error(m); e.status = 403; e.code = 'FORBIDDEN'; throw e; };
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = () => { const e = new Error('not found'); e.status = 404; throw e; };
const ctx = (u, p, method, cap) => ({ req: {}, res: {}, p, method, u, url: '/api/' + p.join('/'), send: (r, code, body) => { if (cap) cap.body = body; return true; }, readBody: async () => ({ month: '2026-11' }), bad, forbid, nf });

const roles = [['operations', 'موظف تشغيل'], ['sales', 'موظف مبيعات'], ['driver', 'سواق'], ['data', 'موظف بيانات']];
(async () => {
  for (const [role, label] of roles) {
    let e = null;
    try { await PL.route(ctx({ username: role + '1', role }, ['periodlock', 'lock'], 'POST')); } catch (x) { e = x; }
    ok(e && e.status === 403, 'UJ-ACC-08-FIN-CLOSE-NO-GATE: ' + label + ' ماينفعش يقفل الشهر (403)', e && (e.status + ' ' + e.message));
  }
  let e2 = null;
  try { await PL.route(ctx({ username: 'ops1', role: 'operations' }, ['periodlock', 'unlock'], 'POST')); } catch (x) { e2 = x; }
  ok(e2 && e2.status === 403, 'UJ-ACC-08-FIN-CLOSE-NO-GATE: موظف تشغيل ماينفعش يفتح شهر مقفول (403)', e2 && (e2.status + ' ' + e2.message));

  // المالية والإدارة بيعدّوا البوابة (مش 403)
  stub('../scope', { top: (u) => String((u && u.role) || '') === 'admin', moneyBoss: (u) => String((u && u.role) || '') === 'accountant' });
  stub('../extras', { isFin: (u) => ['accountant', 'fin_mgr'].includes(String((u && u.role) || '')) });
  delete require.cache[require.resolve('../periodlock')];
  PL = require('../periodlock');

  let cap = {};
  let e3 = null;
  try { await PL.route(ctx({ username: 'acc1', role: 'accountant' }, ['periodlock'], 'GET', cap)); } catch (x) { e3 = x; }
  ok(!(e3 && e3.status === 403), 'UJ-ACC-08-FIN-CLOSE-NO-GATE: المحاسب بيعدي بوابة الدور ويشوف الأشهر', e3 && (e3.status + ' ' + e3.message));
  ok(cap.body && Array.isArray(cap.body.months), 'UJ-ACC-08-FIN-CLOSE-NO-GATE: رد قايمة الأشهر جاي من السيرفر', cap.body);

  let e4 = null;
  try { await PL.route(ctx({ username: 'admin', role: 'admin' }, ['periodlock', 'lock'], 'POST')); } catch (x) { e4 = x; }
  ok(!(e4 && e4.status === 403), 'UJ-ACC-08-FIN-CLOSE-NO-GATE: مدير النظام بيعدي بوابة الدور على القفل', e4 && (e4.status + ' ' + e4.message));

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  process.exit(fail ? 1 : 0);
})();
