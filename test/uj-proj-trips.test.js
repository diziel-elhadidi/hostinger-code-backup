'use strict';
// test/uj-proj-trips.test.js — بند ٤٩ (2026-12-21): ربط النقلة بمشروع + جدول نقلات وفلوس المشروع.
//   node test/uj-proj-trips.test.js
//
// 2026-12-21 (عيب اتلقط على برود، مرجعه EXNQFEF0J): النسخة الأولى من الاختبار ده كانت بتعمل جدول
//   operations بإيدها وفيه client_name · client_price · supplier_price كأعمدة **مخزَّنة**. على برود
//   الأعمدة دي محسوبة (compute.js) ومش موجودة في الجدول، فالاستعلام طلع 500 «no such column: client_name»
//   والاختبار عدّى لأنه كان بيختبر مخطط مش موجود. دلوقتي الاختبار بيشتغل على مخطط db.js الحقيقي،
//   وأول حاجة بيتأكد منها إن الأعمدة المحسوبة **مش** على الجدول — يعني لو حد رجّع يقراها من الجدول يفشل.
const path = require('path'); const fs = require('fs');
const DIR = path.join(__dirname, '..', '.projtripsdata');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
const egPath = require.resolve('../envguard');
require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, children: [], paths: [], exports: {
  ROOTS: {}, assertBoot: () => ({ ok: true }), assertNotProdWrite: () => true, drillActive: () => false,
  isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
  check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
} };
const D = require('../db');
const db = D.db;
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const OP = require('../opproject');
const cols = (t) => new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); if (!k.length) return null; return db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };

// (١) مخطط زي برود: الأعمدة المحسوبة مش على الجدول
const opCols = cols('operations');
ok(!opCols.has('client_name'), 'operations مفيهاش client_name مخزَّن (زي برود)');
ok(!opCols.has('client_price'), 'operations مفيهاش client_price مخزَّن (زي برود)');
ok(!opCols.has('supplier_price'), 'operations مفيهاش supplier_price مخزَّن (زي برود)');

OP.ensure();
ok(cols('operations').has('project'), 'عمود project اتضاف على operations');

// (٢) بيانات حقيقية: طرف عميل + عرض + نقلتين على PJ-1 ونقلة على PJ-2 ونقلة قديمة من غير مشروع
const today = new Date().toISOString().slice(0, 10);
ins('parties', { code: 'CD-1', name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
ins('places', { code: 'PL-A', name: 'القاهرة', kind: 'تحميل', active: 1 });
ins('places', { code: 'PL-B', name: 'الإسكندرية', kind: 'تنزيل', active: 1 });
ins('offers', { code: 'OF-1', date: today, client: 'CD-1', from_place_id: 'PL-A', to_place_id: 'PL-B', tons: 30, trucks_needed: 1, currency: 'جنيه' });
ins('operations', { code: 'OP-1', offer: 'OF-1', status: 'تم التسليم', start_date: '2026-12-01', delivery_date: '2026-12-02', truck: 'T-1', c_rate: 100, s_rate: 80, distance_km: 300, project: 'PJ-1' });
ins('operations', { code: 'OP-2', offer: 'OF-1', status: 'جاري التنفيذ', start_date: '2026-12-03', truck: 'T-2', c_rate: 90, s_rate: 70, distance_km: 200, project: 'PJ-1' });
ins('operations', { code: 'OP-3', offer: 'OF-1', status: 'تم التسليم', start_date: '2026-12-04', truck: 'T-1', c_rate: 100, s_rate: 80, distance_km: 150, project: 'PJ-2' });
ins('operations', { code: 'OP-4', offer: 'OF-1', status: 'تم التسليم', start_date: '2026-12-06', truck: 'T-3', c_rate: 100, s_rate: 80, distance_km: 120, project: null });

// (٣) القراءة
const r1 = OP.tripsOf('PJ-1');
ok(r1.rows.length === 2, 'PJ-1 بيرجّع نقلتيه بس', r1.rows.length);
ok(r1.rows.every((x) => x.client_name === 'شركة العميل'), 'اسم العميل جاي من العرض/الطرف — مش من عمود مخزَّن', r1.rows.map((x) => x.client_name));
ok(r1.rows.every((x) => x.client_price != null && x.supplier_price != null), 'سعر العميل والمورد محسوبين للمشروع', r1.rows.map((x) => [x.client_price, x.supplier_price]));
ok(r1.rows.every((x) => Math.abs(x.margin - (x.client_price - x.supplier_price)) < 0.011), 'هامش كل نقلة = عميل − مورد', r1.rows.map((x) => x.margin));
ok(Math.abs(r1.totals.client - r1.rows.reduce((a, x) => a + x.client_price, 0)) < 0.011, 'إجمالي العميل = مجموع النقلات', r1.totals);
ok(Math.abs(r1.totals.supplier - r1.rows.reduce((a, x) => a + x.supplier_price, 0)) < 0.011, 'إجمالي المورد = مجموع النقلات', r1.totals);
ok(Math.abs(r1.totals.margin - (r1.totals.client - r1.totals.supplier)) < 0.011, 'إجمالي الهامش = عميل − مورد', r1.totals);
ok(r1.rows[0].start_date >= r1.rows[1].start_date, 'الأحدث الأول', r1.rows.map((x) => x.start_date));

const r2 = OP.tripsOf('PJ-2');
ok(r2.rows.length === 1 && r2.rows[0].code === 'OP-3', 'PJ-2 لوحده ما بياخدش نقلات PJ-1', r2.rows.map((x) => x.code));

const r0 = OP.tripsOf('');
ok(r0.rows.length === 0 && r0.totals.count === 0, 'من غير كود مشروع مفيش صفوف ولا أرقام');

const noProj = db.prepare('SELECT count(*) c FROM operations WHERE project IS NULL').get();
ok(Number(noProj.c) === 1, 'النقلة القديمة فضلت من غير مشروع (مفيش backfill)', noProj.c);

// (٤) المسار: صلاحية + قراءة
(async () => {
  let out = null, code = 0;
  const ctx = (role) => ({ p: ['projects', 'PJ-1', 'trips'], method: 'GET', u: { id: 1, username: 'x', role }, res: {}, url: new URL('http://x/api/projects/PJ-1/trips'), send: (r, c, b) => { code = c; out = b; } });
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
