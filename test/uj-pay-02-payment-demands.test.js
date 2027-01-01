'use strict';
// ============================================================================
// test/uj-pay-02-payment-demands.test.js — UJ-PAY-02
//   كيان «مطالبة دفع»: بيتفتح بمبلغ المستحق على العميل من الفواتير، وبيتقفل
//   بالتحصيل الفعلي بس (مش زرار)، والإقفال الجزئي مرفوض برسالة فيها المتبقي.
//   node test/uj-pay-02-payment-demands.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
db.exec(`
CREATE TABLE invoices(id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT, party_code TEXT, party_name TEXT, currency TEXT, total REAL, status TEXT, issue_date TEXT);
CREATE TABLE invoice_payments(id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT, at TEXT, amount REAL, voided_at TEXT);
CREATE TABLE parties(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT);
CREATE TABLE audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT, ip TEXT);
`);
let NOW = '2026-12-22T09:00:00.000Z';
const D = {
  db, now: () => NOW, getSettings: () => ({}), bump: () => {}, getRow: () => null,
  audit: (u, a, e, c, d) => { try { db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run(NOW, u || '-', a, e, c || '', d ? JSON.stringify(d) : null); } catch (x) {} },
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; } },
};
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', D);

let PD;
try { PD = require(process.env.PAYDEMAND_JS || '../paydemand'); } catch (e) { console.log('✗ تحميل paydemand فشل: ' + e.message); process.exit(1); }
PD.ensure();

db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run('CL-1', 'شركة النور');
const inv = db.prepare('INSERT INTO invoices(invoice_no,party_code,party_name,currency,total,status,issue_date) VALUES(?,?,?,?,?,?,?)');
inv.run('INV-1', 'CL-1', 'شركة النور', 'جنيه', 500, 'صادرة', '2026-11-01');
inv.run('INV-2', 'CL-1', 'شركة النور', 'جنيه', 500, 'صادرة', '2026-11-15');
inv.run('INV-3', 'CL-1', 'شركة النور', 'جنيه', 900, 'ملغاة', '2026-11-20');
db.prepare('INSERT INTO invoice_payments(invoice_no,at,amount,voided_at) VALUES(?,?,?,?)').run('INV-1', '2026-12-01T10:00:00Z', 200, null);

// ١) المستحق من الفواتير (المدفوع والملغاة مش داخلين)
ok(PD.outstanding('CL-1') === 800, '١) المستحق = ٨٠٠ (٥٠٠ + ٥٠٠ − ٢٠٠ مدفوع، والملغاة مش محسوبة)', String(PD.outstanding('CL-1')));

// ٢) فتح مطالبة بالمبلغ المستحق
const d1 = PD.open({ party: 'CL-1', note: 'مطالبة نوفمبر' }, { username: 'acc1' });
ok(d1 && d1.amount === 800 && d1.status === 'مفتوحة', '٢) المطالبة اتفتحت بـ٨٠٠', d1 ? JSON.stringify({ a: d1.amount, s: d1.status }) : '-');
ok(/^PD-/.test(String(d1.code)), '٢) رقم المطالبة اتولد', String(d1.code));
ok(d1.left === 800 && d1.collected === 0, '٢) المتبقي = المبلغ قبل أي تحصيل', JSON.stringify({ left: d1.left, collected: d1.collected }));

// ٣) الإقفال قبل التحصيل مرفوض
{ let e = null; try { PD.close(d1.code, {}, { username: 'acc1' }); } catch (x) { e = x; }
  ok(e && e.status === 400 && /المتبقي/.test(String(e.message)), '٣) إقفال من غير تحصيل مرفوض بالسبب', e ? e.message : 'عدّى!'); }

// ٤) تحصيل جزء → لسه مفتوحة؛ تحصيل الباقي → الإقفال يعدي
db.prepare('INSERT INTO invoice_payments(invoice_no,at,amount,voided_at) VALUES(?,?,?,?)').run('INV-2', '2026-12-22T10:00:00Z', 300, null);
{ const v = PD.view(d1.code);
  ok(v.collected === 300 && v.left === 500 && v.status === 'مفتوحة', '٤) تحصيل جزئي: لسه مفتوحة والمتبقي ٥٠٠', JSON.stringify({ c: v.collected, l: v.left })); }
db.prepare('INSERT INTO invoice_payments(invoice_no,at,amount,voided_at) VALUES(?,?,?,?)').run('INV-2', '2026-12-22T10:30:00Z', 500, null);
{ const v = PD.view(d1.code);
  ok(v.left === 0, '٤) التحصيل غطّى المبلغ', JSON.stringify({ c: v.collected, l: v.left }));
  const c = PD.close(d1.code, { ref: 'تحصيل ٢١ ديسمبر' }, { username: 'acc1' });
  ok(c.status === 'مقفولة' && c.closed_by === 'acc1', '٤) المطالبة اتقفلت بالتحصيل', JSON.stringify({ s: c.status, b: c.closed_by })); }

// ٥) الإقفال التلقائي (sync)
{ NOW = '2026-12-22T12:00:00.000Z';
  const d2 = PD.open({ party: 'CL-1', amount: 100 }, { username: 'acc1' });
  db.prepare('INSERT INTO invoice_payments(invoice_no,at,amount,voided_at) VALUES(?,?,?,?)').run('INV-1', '2026-12-22T12:30:00Z', 100, null);
  const closed = PD.sync({ username: 'system' });
  ok(closed.indexOf(d2.code) >= 0, '٥) sync قفل المطالبة اللي اتحصّلت', JSON.stringify(closed));
  ok(PD.view(d2.code).status === 'مقفولة', '٥) حالتها بقت مقفولة'); }

// ٦) الفلترة والراوت
{ ok(PD.list({ party: 'CL-1' }).length === 2, '٦) فلتر الطرف', String(PD.list({ party: 'CL-1' }).length));
  ok(PD.list({ status: 'مقفولة' }).length === 2, '٦) فلتر الحالة', String(PD.list({ status: 'مقفولة' }).length)); }

(async () => {
  { let sent = null;
    const ctx = { req: { url: '/api/payment-demands?party=CL-1' }, res: {}, url: new URL('http://x/api/payment-demands?party=CL-1'), p: ['payment-demands'], method: 'GET',
      u: { role: 'accountant', username: 'acc1' }, send: (r, code, body) => { sent = { code, body }; return true; },
      readBody: async () => ({}), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
    await PD.route(ctx);
    ok(sent && sent.code === 200 && sent.body.demands.length === 2, '٧) الراوت بيرجّع مطالبات العميل', sent ? String(sent.body.demands.length) : 'مفيش رد'); }

  { const srv = fs.readFileSync(process.env.SERVER_JS || path.join(__dirname, '..', 'server.js'), 'utf8');
    ok(/const EXT_PDEM = optReq\('\.\/paydemand\.js'\)/.test(srv), '٨) الموديول متحمّل في server.js');
    ok(/p\[0\] === 'payment-demands' \? EXT_PDEM/.test(srv), '٨) /api/payment-demands موزّع'); }

  console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
