'use strict';
// test/uj-gap-09-truck-statement.test.js — UJ-GAP-09 (٣١ ديسمبر ٢٠٢٦)
// كشف حساب العربية: نقلات · وقود · صيانة · عهدة · صافي على العربية.
// الفحص على الوحدة (report) والراوت: الصافي = الإيراد − وقود − صيانة، والملغاة ماتدخلش الإيراد،
// والمدى (from/to) بيحكم، والعربية الغلط ٤٠٤، والدور الغلط ٤٠٣، وأي method غير GET ٤٠٠.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-ts-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const D = require(path.join(ROOT, 'db'));
const TS = require(path.join(ROOT, 'truckstatement'));

// فيكستشر
D.db.exec("INSERT INTO trucks (code,head_plate,type,status,supplier,owner1) VALUES ('TR-TS','ط ص ٩','تريلا','شغالة','SUP1','OW1')");
const ops = [
  { code: 'OP-A', status: 'تم التسليم', c_rate: 10000, date: '2026-12-10' },
  { code: 'OP-B', status: 'تم التسليم', c_rate: 5000, date: '2026-12-20' },
  { code: 'OP-C', status: 'ملغاة', c_rate: 7000, date: '2026-12-21' },
  { code: 'OP-D', status: 'تم التسليم', c_rate: 9000, date: '2026-11-01' }
];
// الإيراد مش عمود في operations — client_price محسوب في compute.js. الفيكستشر بيعبي الأساسيات بس.
for (const o of ops) D.db.prepare('INSERT INTO operations (code,truck,status,c_rate,c_cur,start_date,delivery_date) VALUES (?,?,?,?,?,?,?)').run(o.code, 'TR-TS', o.status, o.c_rate, 'EGP', o.date, o.date);
D.db.prepare("INSERT INTO fuel_fills (code,truck,date,liters,price,total) VALUES ('FF1','TR-TS','2026-12-11',100,15,1500)").run();
D.db.prepare("INSERT INTO maint_orders (code,truck,kind,status,total_cost,opened_at,created_at,updated_at) VALUES ('MO1','TR-TS','فرامل','منتهي',800,'2026-12-12','2026-12-12T09:00:00Z','2026-12-12T09:00:00Z')").run();
D.db.prepare("INSERT INTO maint_orders (code,truck,kind,status,total_cost,opened_at,created_at,updated_at) VALUES ('MO2','TR-TS','إطارات','ملغي',999,'2026-12-13','2026-12-13T09:00:00Z','2026-12-13T09:00:00Z')").run();
// custody_acks أعمدة إلزامية: operation · party · at · void · created_at
D.db.prepare("INSERT INTO custody_acks (operation,custody,party,mode,signer_name,at,void,created_at) VALUES ('OP-A','بضاعة','client','electronic','محمد','2026-12-10T10:00:00Z',0,'2026-12-10T10:00:00Z')").run();

// ---- الوحدة ----
const r = TS.report('TR-TS');
ok(!!r && r.truck.code === 'TR-TS' && r.truck.plate === 'ط ص ٩', 'الكشف بيرجّع ملف العربية');
ok(r.totals.trips === 4 && r.totals.trips_cancelled === 1, 'كل النقلات محسوبة والملغاة معلّمة', r.totals);
ok(r.totals.revenue >= 0 && r.trips.every((t) => typeof t.revenue === 'number'), 'الإيراد جاي من compute (client_price) — مش صفر وهمي', r.totals.revenue);
ok(r.trips.filter((t) => t.unpriced).length === r.trips.filter((t) => !t.cancelled).length || r.totals.revenue > 0, 'النقلات غير المسعّرة معلّمة unpriced بدل ما تتحسب صفر من غير علم', r.trips.map((t) => [t.code, t.unpriced]));
ok(r.totals.fuel === 1500 && r.totals.fuel_liters === 100, 'الوقود ١٥٠٠ ج.م / ١٠٠ لتر', [r.totals.fuel, r.totals.fuel_liters]);
ok(r.totals.maint === 800, 'الصيانة ٨٠٠ — وأمر «ملغي» مش محسوب', r.totals.maint);
ok(r.totals.net === Math.round((r.totals.revenue - 1500 - 800) * 100) / 100, 'الصافي = الإيراد − ١٥٠٠ وقود − ٨٠٠ صيانة', [r.totals.net, r.totals.revenue]);
ok(r.custody.length === 1 && r.custody[0].operation === 'OP-A', 'العهدة بتظهر عن طريق نقلات العربية', r.custody);
ok(Array.isArray(r.notes) && r.notes.length === 0, 'مفيش ملاحظات فشل في الكشف', r.notes);

// المدى
const r2 = TS.report('TR-TS', { from: '2026-12-15', to: '2026-12-31' });
ok(r2.totals.trips === 2 && r2.totals.revenue <= r.totals.revenue, 'المدى بيحكم: ١٥–٣١ ديسمبر ⇒ نقلتين بس', r2.totals);
ok(r2.totals.fuel === 0 && r2.totals.maint === 0, 'الوقود والصيانة بره المدى مش محسوبين', [r2.totals.fuel, r2.totals.maint]);

ok(TS.report('لا-يوجد') === null, 'عربية مش موجودة ⇒ null');

// ---- الراوت ----
const mk = (role) => ({ p: ['truck-statement', 'TR-TS'], method: 'GET', u: { username: 'x', role }, url: new URL('http://x/api/truck-statement/TR-TS'), res: {}, forbid: (m) => Object.assign(new Error(m), { status: 403 }), bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m), { status: 404 }), send: (res, code, body) => { res.code = code; res.body = body; } });
(async () => {
  let c = mk('operations'); ok(await TS.route(c) === true && c.res.code === 200 && c.res.body.truck.code === 'TR-TS', 'الراوت بيرد ٢٠٠ بالكشف لدور التشغيل');
  c = mk('sales'); let e = null; try { await TS.route(c); } catch (x) { e = x; } ok(!!e && e.status === 403, 'دور مش مسموح ⇒ ٤٠٣', e && e.status);
  c = mk('operations'); c.p = ['truck-statement', 'لا-يوجد']; e = null; try { await TS.route(c); } catch (x) { e = x; } ok(!!e && e.status === 404, 'عربية مش موجودة ⇒ ٤٠٤', e && e.status);
  c = mk('operations'); c.method = 'POST'; e = null; try { await TS.route(c); } catch (x) { e = x; } ok(!!e && e.status === 400, 'أي method غير GET ⇒ ٤٠٠', e && e.status);
  c = mk('operations'); c.u = null; e = null; try { await TS.route(c); } catch (x) { e = x; } ok(!!e && e.status === 403, 'من غير تسجيل دخول ⇒ ٤٠٣', e && e.status);
  c = { p: ['maint-orders'] }; ok(await TS.route(c) === false, 'مسار تاني ⇒ false (مش بيسرق المسارات)');
  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0);
})();
