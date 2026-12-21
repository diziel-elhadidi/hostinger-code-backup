'use strict';
// test/uj-proj-trips.test.js — بند ٤٩ (2026-12-21): ربط النقلة بمشروع + جدول نقلات وفلوس المشروع.
//   node test/uj-proj-trips.test.js
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

db.exec('CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, start_date TEXT, delivery_date TEXT, client_name TEXT, truck TEXT, c_rate REAL, s_rate REAL, client_price REAL, supplier_price REAL, distance_km REAL)');

const OP = require('../opproject').setDb(db);

// العمود بيتضاف على قاعدة قديمة من غير مشروع — ومفيش backfill
OP.ensure();
const cols = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
ok(cols.includes('project'), 'عمود project اتضاف على operations', cols);

const ins = db.prepare('INSERT INTO operations(code,status,start_date,delivery_date,client_name,truck,c_rate,s_rate,client_price,supplier_price,distance_km,project) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
ins.run('OP-1', 'تم التسليم', '2026-12-01', '2026-12-02', 'شركة أ', 'T-1', 100, 80, 10000, 8000, 300, 'PJ-1');
ins.run('OP-2', 'جاري التنفيذ', '2026-12-03', '', 'شركة ب', 'T-2', 90, 70, 5000, 3500, 200, 'PJ-1');
ins.run('OP-3', 'تم التسليم', '2026-12-04', '2026-12-05', 'شركة أ', 'T-1', 100, 80, 7000, 6000, 150, 'PJ-2');
ins.run('OP-4', 'تم التسليم', '2026-12-06', '2026-12-07', 'شركة ج', 'T-3', 100, 80, 4000, 3000, 120, null);   // نقلة قديمة من غير مشروع

const r1 = OP.tripsOf('PJ-1');
ok(r1.rows.length === 2, 'PJ-1 بيرجّع نقلتيه بس', r1.rows.length);
ok(r1.totals.client === 15000 && r1.totals.supplier === 11500 && r1.totals.margin === 3500, 'إجماليات PJ-1 صح (عميل ١٥٠٠٠ · مورد ١١٥٠٠ · هامش ٣٥٠٠)', r1.totals);
ok(r1.rows.every((x) => x.margin === x.client_price - x.supplier_price), 'هامش كل نقلة = عميل − مورد', r1.rows.map((x) => x.margin));

const r2 = OP.tripsOf('PJ-2');
ok(r2.rows.length === 1 && r2.totals.client === 7000, 'PJ-2 لوحده ما بياخدش نقلات PJ-1', r2.totals);

const r0 = OP.tripsOf('');
ok(r0.rows.length === 0 && r0.totals.count === 0, 'من غير كود مشروع مفيش صفوف ولا أرقام');

const all = db.prepare('SELECT count(*) c FROM operations WHERE project IS NULL').get();
ok(Number(all.c) === 1, 'النقلة القديمة فضلت من غير مشروع (مفيش backfill)', all.c);

// المسار: صلاحية + قراءة
(async () => {
  let out = null, code = 0;
  const ctx = (role, path) => ({ p: ['projects', 'PJ-1', 'trips'], method: 'GET', u: { id: 1, username: 'x', role }, res: {}, url: new URL('http://x' + path), send: (r, c, b) => { code = c; out = b; } });
  await OP.route(ctx('admin'));
  ok(code === 200 && out && out.rows.length === 2, 'GET /api/projects/PJ-1/trips بترجّع النقلات', code);
  code = 0; out = null;
  try { await OP.route(ctx('driver')); } catch (e) { code = e.status || 500; }
  ok(code === 403, 'دور مش مسموح بيترفض ٤٠٣', code);
  const handled = await OP.route({ p: ['projects', 'PJ-1'], method: 'GET', u: { role: 'admin' }, send: () => {} });
  ok(handled === false, 'أي مسار تاني بيرجع false (مش بيسرق راوت)', handled);
  console.log((fails ? 'فشل: ' + fails : 'OK') + ' · نجح: ' + (checks - fails) + ' · إجمالي ' + checks);
  process.exit(fails ? 1 : 0);
})();
