'use strict';
// ============================================================================
// UJ-DEP-29 — فلتر «الحركات المؤهلة لإيصال» بقى في السيرفر
//   العيب: الشاشة كانت بتقرا GET /api/ledger?limit=200 وتفلتر في المتصفح، فحركة
//   معتمدة قديمة ماكانتش بتظهر ومش بيتصدر لها إيصال، والمسار ماكانش عنده فلتر
//   pickable أصلًا (بيرجّع صفر مؤهل).
//   القياس سلوكي: عدد الحركات المؤهلة وحدودها من السيرفر نفسه، والحركة اللي ليها
//   إيصال بتخرج من القايمة.
//   الإصلاح: bf13f7f7 · الأب: bf13f7f7^
//   node test/uj-dep-29-pickable.behavior.test.cjs
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
let pass = 0, fails = 0;
const chk = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ x UJ-DEP-29: ' + label + (extra !== undefined ? ' — ' + String(extra).slice(0, 200) : '')); } else { pass++; console.log('✓ ok UJ-DEP-29: ' + label); } };
const db = new DatabaseSync(':memory:');
const D = {
  db, now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getRow: () => null, getSettings: () => ({}),
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; } },
  TEST_FILTER_SQL: "CAST(ifnull(is_test,'0') AS INTEGER)=0", isTestEnv: () => false, testFilterOn: () => true, hasTestCol: () => true, noTest: () => '',
};
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: D };
const DR = require(path.join(__dirname, '..', 'depositreceipts.js'));
db.exec("CREATE TABLE parties(code TEXT PRIMARY KEY, name TEXT)");
db.prepare("INSERT INTO parties(code,name) VALUES('CL-1','شركة النور')").run();
db.exec("CREATE TABLE ledger(code TEXT PRIMARY KEY, date TEXT, type TEXT, party TEXT, operation TEXT, net REAL, currency TEXT, method TEXT, ref_no TEXT, void TEXT, review TEXT, is_test INTEGER DEFAULT 0)");
db.exec("CREATE TABLE deposit_receipts(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, ledger_code TEXT NOT NULL UNIQUE, party TEXT NOT NULL, party_name TEXT, operation TEXT, currency TEXT, amount REAL NOT NULL DEFAULT 0, method TEXT, received_at TEXT NOT NULL, received_by TEXT, ref_no TEXT, note TEXT, status TEXT NOT NULL DEFAULT 'صادرة', void_reason TEXT, void_by TEXT, void_at TEXT, created_at TEXT, created_by TEXT, is_test INTEGER DEFAULT 0)");
const addL = (code, extra) => db.prepare('INSERT INTO ledger(code,date,type,party,operation,net,currency,method,ref_no,void,review,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
  .run(code, '2026-12-20', (extra && extra.type) || 'تحصيل من عميل', 'CL-1', 'OP-1', (extra && extra.net) != null ? extra.net : 1000, 'جنيه', 'نقدي', null, (extra && extra.void) || null, (extra && extra.review) || 'معتمد', 0);
addL('EL-1'); addL('EL-2'); addL('EL-3');
addL('EL-WAIT', { review: 'بانتظار الاعتماد' });
addL('EL-VOID', { void: 'نعم' });
addL('EL-SUP', { type: 'سداد لمورد' });
db.prepare("INSERT INTO deposit_receipts(code,ledger_code,party,amount,currency,received_at,created_at) VALUES('RCP-1','EL-1','CL-1',1000,'جنيه','2026-12-21','2026-12-21')").run();
(async () => {
  const P = (q) => (typeof DR.pickable === 'function' ? DR.pickable(q) : { rows: [], total: 0, limit: 0, offset: 0 });
  const pk = P({});
  chk(pk.total === 2, 'عدد المؤهل للإيصال ٢', JSON.stringify({ total: pk.total }));
  chk(pk.rows.length === 2, 'وبيرجّع صفين', pk.rows.length);
  const codes = pk.rows.map((r) => r.ledger_code).sort().join(',');
  chk(codes === 'EL-2,EL-3', 'الحركة اللي ليها إيصال (EL-1) خرجت من القايمة', codes);
  chk(!codes.includes('EL-WAIT') && !codes.includes('EL-VOID') && !codes.includes('EL-SUP'), 'اللي بانتظار الاعتماد والملغي والسداد لمورد بره القايمة', codes);
  
  const a = P({ limit: 2 }), b = P({ limit: 2, offset: 2 });
  chk(a.rows.length === 2 && a.total === 2 && b.rows.length === 0, 'limit/offset شغالين والإجمالي ثابت', JSON.stringify({ a: a.rows.length, b: b.rows.length, total: a.total }));
  let out = null;
  const ctx = { req: {}, res: {}, url: new URL('http://x/api/deposit-receipts?pickable=1&limit=2'), p: ['deposit-receipts'], method: 'GET',
    u: { username: 'ops1', role: 'operations' }, send: (r, st, bb) => { out = { status: st, body: bb }; }, readBody: async () => ({}),
    forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: (m) => { const e = new Error(m); e.status = 404; return e; } };
  try { await DR.route(ctx); } catch (e) { chk(false, 'الراوت ?pickable=1 بيشتغل', (e && e.message) || e); }
  chk(out && out.status === 200, 'الراوت بيرد 200', out && out.status);
  chk(out && out.body && out.body.total === 2 && out.body.rows.length === 2, 'الراوت بيرجّع المؤهل بس (٢ إجمالي · ٢ في الصفحة)', JSON.stringify(out && out.body && { total: out.body.total, rows: (out.body.rows || []).length }));
  console.log((fails ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fails));
  process.exit(fails ? 1 : 0);
})();
