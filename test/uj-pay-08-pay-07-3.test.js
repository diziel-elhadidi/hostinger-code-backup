'use strict';
// ============================================================================
// test/uj-pay-08-pay-07-3.test.js
//   UJ-PAY-08: قايمة المطالبات بفلتر حالة + طرف + تاريخ (من/إلى) — كانت بالحالة بس.
//   UJ-PAY-07-3: كشف حساب مزود الخدمة بفترة: الحركات داخل الفترة + رصيد افتتاحي من قبلها + رصيد ختامي.
//   node test/uj-pay-08-pay-07-3.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

// ---------- UJ-PAY-08 ----------
const db = new DatabaseSync(':memory:');
const D = {
  db, now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getRow: () => null, getSettings: () => ({}),
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; } },
};
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', D);
let CS;
try { CS = require(process.env.CLAIMSTORE_JS || '../claimstore'); } catch (e) { console.log('✗ تحميل claimstore فشل: ' + e.message); process.exit(1); }
CS.ensure();
const ins = db.prepare('INSERT INTO claims(code,incident,party,date,status,history,amount) VALUES(?,?,?,?,?,?,?)');
ins.run('C-1', 'INC-1', 'CL-1', '2026-11-05', 'مفتوحة', '[]', 1000);
ins.run('C-2', 'INC-2', 'CL-1', '2026-12-10', 'مفتوحة', '[]', 2000);
ins.run('C-3', 'INC-3', 'CL-2', '2026-12-15', 'مقبولة', '[]', 3000);

ok(CS.list({}).length === 3, '١) من غير فلتر: كل المطالبات', String(CS.list({}).length));
ok(CS.list({ party: 'CL-1' }).length === 2, '١) فلتر الطرف', String(CS.list({ party: 'CL-1' }).length));
ok(CS.list({ from: '2026-12-01' }).length === 2, '١) فلتر «من تاريخ»', String(CS.list({ from: '2026-12-01' }).length));
ok(CS.list({ to: '2026-12-11' }).length === 2, '١) فلتر «إلى تاريخ»', String(CS.list({ to: '2026-12-11' }).length));
ok(CS.list({ from: '2026-12-01', to: '2026-12-12' }).length === 1, '١) الفترة مع بعض', String(CS.list({ from: '2026-12-01', to: '2026-12-12' }).length));
ok(CS.list({ party: 'CL-1', status: 'مفتوحة' }).length === 2, '١) طرف + حالة', String(CS.list({ party: 'CL-1', status: 'مفتوحة' }).length));
ok(CS.list({ party: 'CL-9' }).length === 0, '١) طرف مش موجود = فاضي');

// الراوت بيقرا الفلاتر من الكويري
(async () => {
  { let sent = null;
    const ctx = { req: { url: '/api/claims?party=CL-1&from=2026-12-01&to=2026-12-12' }, res: {}, p: ['claims'], method: 'GET', u: { role: 'accountant', username: 'acc1' },
      send: (r, code, body) => { sent = { code, body }; return true; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }),
      forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
    await CS.route(ctx);
    ok(sent && sent.code === 200 && sent.body.claims.length === 1, '٢) الراوت بيرجّع المطالبة الواحدة داخل الفترة', sent ? String(sent.body.claims.length) : 'مفيش رد'); }

  // ---------- UJ-PAY-07-3 ----------
  const K = require('../compute');
  ok(typeof K.periodRows === 'function', '٣) periodRows موجودة في compute');
  const rows = [
    { date: '2026-11-20', invoice: 100, payment: 0 },
    { date: '2026-12-05', invoice: 200, payment: 50 },
    { date: '2026-12-20', invoice: 0, payment: 100 },
    { date: '2027-01-02', invoice: 300, payment: 0 },
  ];
  const r1 = K.periodRows(rows, { from: '2026-12-01', to: '2026-12-31' });
  ok(r1.before.length === 1 && r1.inRange.length === 2, '٣) الفترة بتفلتر الحركات', JSON.stringify({ before: r1.before.length, inRange: r1.inRange.length }));
  ok(r1.inRange.every((r) => r.date >= '2026-12-01' && r.date <= '2026-12-31'), '٣) كل حركة داخل الحدود');
  const r2 = K.periodRows(rows, { from: '2026-12-01' });
  ok(r2.inRange.length === 3 && r2.before.length === 1, '٣) «من» لوحدها بتشيل اللي قبلها', JSON.stringify({ inRange: r2.inRange.length }));
  const r3 = K.periodRows(rows, {});
  ok(r3.inRange.length === 4 && r3.before.length === 0 && r3.from === null, '٣) من غير فترة = كل الحركات (السلوك القديم)');
  const opening = r1.before.reduce((a, r) => a + (r.invoice - r.payment), 0);
  const closing = r1.inRange.reduce((a, r) => a + (r.invoice - r.payment), opening);
  ok(opening === 100 && closing === 150, '٣) الافتتاحي والختامي صح', JSON.stringify({ opening, closing }));

  { const srv = fs.readFileSync(process.env.SERVER_JS || path.join(__dirname, '..', 'server.js'), 'utf8');
    ok(/K\.statement\(p\[1\], url\.searchParams\.get\('cur'\), \{ from: url\.searchParams\.get\('from'\), to: url\.searchParams\.get\('to'\) \}\)/.test(srv), '٤) الراوت بيمرّر from/to للكشف');
    const cmp = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
    ok(/opening, closing: bal, lines \}/.test(cmp), '٤) الكشف بيرجّع الافتتاحي والختامي والفترة'); }

  console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
