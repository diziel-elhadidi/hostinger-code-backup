'use strict';
// ============================================================================
// test/uj-price-07-claim-approval.test.js — UJ-PRICE-07 (اعتماد معالجة التأمين)
//   الخطة قالت إن اعتماد/رفض المطالبة مش مقفول. الاختبار ده بيثبت السلوك الفعلي:
//   اعتماد أو رفض المطالبة للإدارة والحسابات بس — الأوبريشن والمبيعات بياخدوا 403،
//   والمحاسب بيعدي، والرفض من غير سبب مرفوض، والراوت بيمرّر الدور صح.
//   node test/uj-price-07-claim-approval.test.js
//   على كوميت قديم: CLAIMSTORE_JS=/path/old/claimstore.js node test/uj-price-07-claim-approval.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
const D = {
  db, now: () => '2026-12-22T05:00:00.000Z', audit: () => {}, bump: () => {}, getRow: () => null, getSettings: () => ({}),
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; } },
};
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', D);

let CS;
try { CS = require(process.env.CLAIMSTORE_JS || '../claimstore'); } catch (e) { console.log('✗ تحميل claimstore فشل: ' + e.message); process.exit(1); }
CS.ensure();

const ins = (code) => db.prepare('INSERT INTO claims(code,incident,status,history,amount,party) VALUES(?,?,?,?,?,?)').run(code, 'INC-' + code, 'متقدمة', '[]', 5000, 'CL-1');
ins('CLM-1'); ins('CLM-2');

// ١) الأوبريشن ممنوع من الاعتماد
{ let e = null; try { CS.setStatus('CLM-1', 'مقبولة', { role: 'operations', username: 'ops1' }, {}); } catch (x) { e = x; }
  ok(e && e.status === 403, '١) الأوبريشن ممنوع من اعتماد المطالبة (403)', e ? String(e.status) + ' ' + e.message : 'عدّى!'); }

// ٢) المبيعات ممنوعة
{ let e = null; try { CS.setStatus('CLM-1', 'مقبولة', { role: 'sales', username: 's1' }, {}); } catch (x) { e = x; }
  ok(e && e.status === 403, '٢) المبيعات ممنوعة من الاعتماد (403)', e ? String(e.status) : 'عدّى!'); }

// ٣) المحاسب بيعدي
{ let e = null, r = null; try { r = CS.setStatus('CLM-1', 'مقبولة', { role: 'accountant', username: 'acc1' }, { reason: 'الشركة وافقت على التعويض' }); } catch (x) { e = x; }
  ok(!e && r && r.ok === true, '٣) المحاسب بيعتمد المطالبة', e ? e.message : '');
  ok(!e && r && String(r.claim.status) === 'مقبولة', '٣) الحالة بقت «مقبولة»', r ? String(r.claim.status) : '-'); }

// ٤) الرفض من غير سبب مرفوض
{ let e = null; try { CS.setStatus('CLM-2', 'مرفوضة', { role: 'accountant', username: 'acc1' }, {}); } catch (x) { e = x; }
  ok(e && e.status === 400, '٤) رفض من غير سبب → 400', e ? String(e.status) + ' ' + e.message : 'عدّى!'); }

// ٥) الراوت بيمرّر الدور (مش بيتخطى الحارس)
(async () => {
  ins('CLM-3');
  const mk = (u) => { const out = { sent: null }; return { out, ctx: { req: { headers: {} }, res: {}, url: new URL('http://x/api/claims/CLM-3/status'), p: ['claims', 'CLM-3', 'status'], method: 'POST', u,
    send: (r, code, body) => { out.sent = { code, body }; return true; }, readBody: async () => ({ status: 'مقبولة', reason: 'قرار مكتوب' }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }), bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) } }; };
  const a = mk({ id: 1, role: 'operations', username: 'ops1' }); let ea = null;
  try { await CS.route(a.ctx); } catch (x) { ea = x; }
  ok(ea && ea.status === 403, '٥) الراوت بيرفض الأوبريشن (403)', ea ? String(ea.status) : 'عدّى!');
  const b = mk({ id: 2, role: 'accountant', username: 'acc1' }); let eb = null;
  try { await CS.route(b.ctx); } catch (x) { eb = x; }
  ok(!eb && b.out.sent && b.out.sent.code === 200, '٥) الراوت بيعدّي المحاسب ويرجع 200', eb ? eb.message : JSON.stringify(b.out.sent || {}).slice(0, 100));

  console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
