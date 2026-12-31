'use strict';
// ============================================================================
// test/uj-tx-07-tax-per-client.test.js — UJ-TX-07
//   تقرير ضريبي لكل عميل: طرف · فترة · نوع · إجمالي · ضريبة · صافي، وتصدير CSV،
//   وفلتر طرف على /api/tax نفسه. السقف ٥٠ ألف صف وبعد كده 413.
//   الدليل: على release 5cb92cf480 مفيش clients() ولا راوت /api/tax/clients ولا فلتر طرف.
//   node test/uj-tx-07-tax-per-client.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
const D = { db, DATA_DIR: '/tmp/dz-test-data', dir: '/tmp/dz-test-data', now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getSettings: () => ({}), getRow: () => null, noTest: () => '', tx: (f) => f() };
const stub = (rel, ex) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('../db', D);
try { stub('../onboard', { ensure: () => {}, route: async () => false }); } catch (e) { /* مش موجود */ }

const par = new Map([['CL-1', { name: 'شركة النور', tax_no: '200-111-222', national_id: '' }], ['CL-2', { name: 'شركة الأمل', tax_no: '', national_id: '28801011234567' }]]);
const ops = [
  { code: 'OP-1', _due: true, c_rate: 14, c_cur: 'جنيه', c_vat_amt: 140, client_price: 1000, client: 'CL-1', client_name: 'شركة النور', start_date: '2026-11-05', c_vat_at: null, status: 'مقفلة مالياً', _periodic: false, _kx: false },
  { code: 'OP-2', _due: true, c_rate: 14, c_cur: 'جنيه', c_vat_amt: 70, client_price: 500, client: 'CL-1', client_name: 'شركة النور', start_date: '2026-12-10', c_vat_at: null, status: 'مقفلة مالياً', _periodic: false, _kx: false },
  { code: 'OP-3', _due: true, c_rate: 14, c_cur: 'جنيه', c_vat_amt: 210, client_price: 1500, client: 'CL-2', client_name: 'شركة الأمل', start_date: '2026-12-12', c_vat_at: null, status: 'مقفلة مالياً', _periodic: false, _kx: false },
];
const R = { operations: ops, offers: [], custody: [], ledger: [{ code: 'WHT-1', date: '2026-12-15', type: 'خصم ضريبي من عميل', party: 'CL-1', cur: 'جنيه', total: 30, _wht: true }], tax_payments: [], expenses: [] };
stub('../compute', {
  BASE: 'جنيه', curOf: (c) => c || 'جنيه', mul: (a, b) => Math.round(((+a) * (+b)) * 100) / 100,
  N: (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v,
  round2: (v) => Math.round((+v) * 100) / 100,
  blank: (v) => v == null || v === '',
  todayISO: () => '2026-12-22',
  computeAll: () => ({ R, maps: { par, ops: new Map(ops.map((o) => [o.code, o])) }, today: '2026-12-22', S: { vat_rate: 14, wht_client_rate: 1, wht_supplier_rate: 1 } }),
});

let T;
try { T = require(process.env.TAXCLIENTS_JS || '../taxclients'); } catch (e) { console.log('✗ تحميل tax فشل: ' + e.message); process.exit(1); }
ok(typeof T.clients === 'function', '٠) clients موجودة (على الكود القديم مش موجودة)');
if (typeof T.clients !== 'function') { console.log('\nFAILED: ' + fails); process.exit(1); }

// ١) تقرير لكل عميل
{ const d = T.clients(null);
  ok(d.count === 2, '١) طرفين في التقرير', String(d.count));
  ok(d.rows[0].party === 'CL-2' && d.rows[0].vat === 210, '١) الترتيب بالضريبة تنازلي', JSON.stringify(d.rows.map((r) => [r.party, r.vat])));
  const c1 = d.rows.find((r) => r.party === 'CL-1');
  ok(c1.vat === 210 && c1.base === 1500 && c1.net === 1710, '١) CL-1: ضريبة ٢١٠ على إجمالي ١٥٠٠ وصافي ١٧١٠', JSON.stringify({ vat: c1.vat, base: c1.base, net: c1.net }));
  ok(c1.documents === 2 && c1.tax_no === '200-111-222', '١) مستندين ورقمه الضريبي', JSON.stringify({ n: c1.documents, tax: c1.tax_no }));
  ok(c1.wht_withheld === 30, '١) خصم وتحصيل العميل ٣٠ في عمود منفصل', String(c1.wht_withheld));
  ok(d.totals.vat === 420 && d.totals.base === 3000 && d.totals.net === 3420, '١) الإجماليات = مجموع الأطراف', JSON.stringify(d.totals));
  const c2 = d.rows.find((r) => r.party === 'CL-2');
  ok(c2.national_id === '28801011234567', '١) الرقم القومي بدل الضريبي لو مفيش ضريبي', c2.national_id); }

// ٢) فلتر طرف + فلتر فترة
{ const d = T.clients(null, { party: 'CL-2' });
  ok(d.count === 1 && d.rows[0].party === 'CL-2', '٢) فلتر طرف واحد', String(d.count));
  const f = T.clients(null, { from: '2026-12-01', to: '2026-12-31' });
  ok(f.count === 2 && f.totals.vat === 280, '٢) فلتر فترة (ديسمبر) = ٧٠ + ٢١٠', JSON.stringify({ vat: f.totals.vat }));
  const g = T.clients(null, { from: '2026-11-01', to: '2026-11-30' });
  ok(g.count === 1 && g.rows[0].party === 'CL-1' && g.totals.vat === 140, '٢) نوفمبر = ١٤٠ على طرف واحد', JSON.stringify(g.totals)); }

// ٣) فلتر طرف على /api/tax نفسه
// ٣) الفصل: tax.js فضل نسخة release بالظبط، والتقرير الجديد في ملف منفصل (مفيش استبدال لملف موجود وقت الدمج)
{ const taxSrc = fs.readFileSync(path.join(__dirname, '..', 'tax.js'), 'utf8');
  ok(!/function clients\(/.test(taxSrc) && !/clientsCsv/.test(taxSrc), '٣) tax.js مافيهوش التقرير الجديد — ملف منفصل');
  // 2026-12-25 (بند TAX-BY-PARTY-REVERTED): byParty رجع لتقرير الضريبة لكل عميل، فالexports بقى فيه byParty.
  // الفحص بيتأكد إن الأربعة الأساسيين لسه موجودين وإن byParty موجود — مش بيثبّت شكل السطر بالحرف.
  { const exp = (taxSrc.match(/module\.exports = \{([^}]*)\}/) || [])[1] || '';
    const has = (n) => new RegExp('(^|,)\\s*' + n + '\\s*(,|$)').test(exp);
    ok(['account', 'items', 'rules', 'route'].every(has), '٣) tax.js لسه بيصدّر account/items/rules/route', exp.trim());
    ok(has('byParty'), '٣) و byParty موجود (تقرير الضريبة لكل عميل)', exp.trim()); } }

// ٤) CSV
{ const d = T.clients(null);
  const csv = T.clientsCsv(d);
  const lines = csv.split('\n');
  ok(/^الطرف,الكود,الرقم الضريبي,الفترة,النوع,عدد المستندات,الإجمالي,الضريبة,الصافي$/.test(lines[0]), '٤) رأس الأعمدة بالمطلوب', lines[0]);
  ok(lines.some((l) => l.indexOf('شركة النور') === 0 && l.indexOf('قيمة مضافة') > 0), '٤) سطر قيمة مضافة للعميل');
  ok(lines.some((l) => l.indexOf('خصم وتحصيل') > 0), '٤) سطر خصم وتحصيل');
  ok(lines[lines.length - 1].indexOf('الإجمالي') === 0, '٤) سطر إجمالي في الآخر');
  ok(lines.length === 1 + 3 + 1 + 1, '٤) عدد السطور = ٤ حركة/شهر + إجمالي', String(lines.length)); }

// ٥) السقف والراوت
{ ok(T.MAX_ROWS === 50000, '٥) السقف ٥٠ ألف صف', String(T.MAX_ROWS));
  const src = fs.readFileSync(process.env.TAXCLIENTS_JS || path.join(__dirname, '..', 'taxclients.js'), 'utf8');
  ok(/writeHead\(413/.test(src), '٥) فوق السقف بيرجع 413');
  ok(/p\[0\] !== 'tax-clients'/.test(src), '٥) راوت /api/tax-clients موجود (موديول منفصل عن tax.js)');
  ok(/clients\(q\('cur'\), \{ from: q\('from'\), to: q\('to'\), party: q\('party'\) \}\)/.test(src), '٥) /api/tax-clients بياخد party/from/to من الكويري');
  ok(/text\/csv/.test(src), '٥) تصدير CSV بـcontent-type صح'); }

// ٦) الراوت: الأدوار والتنسيقات
const mkCtx = (role, qs) => {
  const forbid = (m) => { const e = new Error(m); e.code = 'FORBID'; throw e; };
  const sent = {}; const res = { writeHead: (s, h) => { sent.status = s; sent.headers = h; }, end: (b) => { sent.body = b; } };
  return { sent, ctx: { req: {}, res, url: new URL('http://x/api/tax-clients' + (qs || '')), p: ['tax-clients'], method: 'GET', u: { role, username: 'u' }, send: (r, s, b) => { sent.status = s; sent.body = b; return true; }, readBody: async () => ({}), forbid, bad: (m) => { const e = new Error(m); e.code = 'BAD'; throw e; }, nf: (m) => { const e = new Error(m); e.code = 'NF'; throw e; } } };
};
(async () => {
  { const { ctx, sent } = mkCtx('accountant'); const r = await T.route(ctx);
    ok(r === true && sent.status === 200 && sent.body && sent.body.count === 2, '٦) المحاسب بيقرا التقرير', JSON.stringify({ status: sent.status, count: sent.body && sent.body.count })); }
  { const { ctx } = mkCtx('sales'); let code = null; try { await T.route(ctx); } catch (e) { code = e.code; }
    ok(code === 'FORBID', '٦) المبيعات ممنوعين من تقرير الضريبة', String(code)); }
  { const { ctx, sent } = mkCtx('accountant', '?format=csv');
    await T.route(ctx);
    ok(sent.status === 200 && /text\/csv/.test(String(sent.headers && sent.headers['Content-Type'])) && /شركة النور/.test(String(sent.body)), '٦) format=csv بيرجع ملف CSV', JSON.stringify({ status: sent.status, type: sent.headers && sent.headers['Content-Type'] }));
    ok(String(sent.body).charCodeAt(0) === 0xFEFF, '٦) BOM عشان الإكسل يقرا العربي'); }

  console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
