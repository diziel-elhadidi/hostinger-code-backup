'use strict';
// test/trip-reopen-456.test.cjs — بند ٤٥٦: إعادة فتح نقلة مقفولة ماليًا برسالة وسبب.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.TR_DIR || path.join(__dirname, '..', '.testdata-tr456');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
require('../invoices');   // جدول الفواتير
const TR = require('../tripreopen');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const insOp = (code, status) => db.prepare('INSERT INTO operations(code,status,approval,start_date) VALUES(?,?,?,?)').run(code, status, 'معتمد', '2026-12-10');

insOp('OP-CLOSED', 'مقفلة مالياً');
insOp('OP-OPEN', 'تم التسليم');
insOp('OP-INV', 'مقفلة مالياً');
db.prepare("INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,status,is_test,created_at) VALUES('INV-456','OP-INV','CL-1','عميل','2026-12-18','صادرة',0,?)").run(new Date().toISOString());

// ---- ١) الحالة ----
const st = TR.state('OP-CLOSED');
ok(st.closed === true && st.can_reopen === true, 'النقلة المقفولة قابلة للفتح');
ok(TR.state('OP-OPEN').can_reopen === false, 'النقلة المفتوحة أصلًا مش قابلة');
ok(TR.state('OP-INV').can_reopen === false && TR.state('OP-INV').invoices.length === 1, 'اللي عليها فاتورة مش قابلة للفتح', JSON.stringify(TR.state('OP-INV').invoices));

// ---- ٢) الرفض ----
let e = null; try { TR.reopen({ opCode: 'OP-CLOSED', reason: 'خطأ', user: { username: 'acc1' } }); } catch (x) { e = x; }
ok(e && e.status === 400 && /١٠ حروف/.test(e.message), 'سبب قصير → مرفوض', e && e.message);
e = null; try { TR.reopen({ opCode: 'OP-OPEN', reason: 'سبب واضح وكافي للفتح', user: { username: 'acc1' } }); } catch (x) { e = x; }
ok(e && e.status === 400, 'نقلة مش مقفولة → مرفوض');
e = null; try { TR.reopen({ opCode: 'OP-INV', reason: 'سبب واضح وكافي للفتح', user: { username: 'acc1' } }); } catch (x) { e = x; }
ok(e && e.status === 409 && /فاتورة/.test(e.message), 'عليها فاتورة صادرة → مرفوض (الفلوس اتحركت)', e && e.message);
e = null; try { TR.reopen({ opCode: 'OP-NOPE', reason: 'سبب واضح وكافي للفتح', user: { username: 'acc1' } }); } catch (x) { e = x; }
ok(e && e.status === 404, 'نقلة غير موجودة → 404');

// ---- ٣) الفتح بالسبب ----
const r = TR.reopen({ opCode: 'OP-CLOSED', reason: 'فاتورة المورد اتلغت — لازم نراجع العهدة تاني', user: { username: 'acc1', name: 'إسراء' } });
ok(r.ok && r.to === 'تم التسليم' && r.by === 'إسراء', 'النقلة اتفتحت ومسجّل مين فتحها', JSON.stringify(r));
// 2026-12-22: reopen_count مش عمود مخزّن (قرار 2026-12-21) — بيتشتق من سجل التدقيق، فالاستعلام كان بيفشل بـno such column
const row = db.prepare("SELECT status,reopen_reason,reopened_by FROM operations WHERE code='OP-CLOSED'").get();
row.reopen_count = TR.reopenCount('OP-CLOSED');
ok(row.status === 'تم التسليم' && /فاتورة المورد/.test(row.reopen_reason) && row.reopened_by === 'إسراء' && row.reopen_count === 1, 'السبب والمين والوقت على النقلة', JSON.stringify(row));
const au = db.prepare("SELECT * FROM audit WHERE entity='operations' AND code=? AND action='trip_reopen'").all('OP-CLOSED');
ok(au.length === 1, 'سطر تدقيق بإعادة الفتح');

// ---- ٤) الصلاحية ----
(async () => {
  const mk = (u, method, p, body) => { let sent = null; return { ctx: { req: { url: '/api/trip-reopen' }, res: {}, p, method, u, send: (x, c, b) => { sent = { c, b }; }, readBody: async () => body || {}, forbid: (m) => Object.assign(new Error(m || 'forbidden'), { status: 403 }), bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) }, out: () => sent }; };
  let x = mk({ id: 4, username: 'ops1', role: 'operations' }, 'GET', ['trip-reopen', 'OP-CLOSED']);
  let code = 0; try { await TR.route(x.ctx); } catch (err) { code = err.status; }
  ok(code === 403, 'الأوبريشن ممنوع من إعادة الفتح (فلوس)', String(code));
  x = mk({ id: 5, username: 'acc1', role: 'accountant' }, 'GET', ['trip-reopen', 'OP-CLOSED']);
  await TR.route(x.ctx);
  ok(x.out() && x.out().c === 200 && x.out().b.reopen_count === 1, 'المحاسب بيشوف حالة النقلة');
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
