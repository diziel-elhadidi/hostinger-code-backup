'use strict';
// ============================================================================
// اختبار الطاقة الاستيعابية والحجز (capacity.js) — من غير سيرفر ومن غير قاعدة النظام.
//   node test/capacity.test.js
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (got, want, label) => ok(Math.abs((+got) - (+want)) <= 0.011, label, `متوقع ${want} · طلع ${got}`);
const same = (got, want, label) => ok(String(got) === String(want), label, `متوقع ${want} · طلع ${got}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capacity-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, start_date TEXT, delivery_date TEXT, truck TEXT,
  client TEXT, client_name TEXT, from_place TEXT, to_place TEXT, qty REAL, tons REAL, c_amt REAL, s_payable REAL, margin REAL, is_test INTEGER DEFAULT 0);
CREATE TABLE trucks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, tons REAL, base_place TEXT, work_areas TEXT, type TEXT, is_test INTEGER DEFAULT 0);
`);
const ins = db.prepare('INSERT INTO operations(code,status,start_date,delivery_date,truck,client,client_name,from_place,to_place,qty,c_amt,s_payable,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0)');
ins.run('OP-1', 'تم التسليم', '2026-12-01', '2026-12-02', 'T-1', 'C-1', 'شركة أ', 'القاهرة', 'الإسكندرية', 20, 10000, 8000);
ins.run('OP-2', 'تم التسليم', '2026-12-03', '2026-12-05', 'T-1', 'C-2', 'شركة ب', 'القاهرة', 'أسيوط', 30, 5000, 5000);
ins.run('OP-3', 'تم التسليم', '2026-12-10', '2026-12-10', 'T-2', 'C-1', 'شركة أ', 'طنطا', 'المنصورة', 10, 2000, 1000);
const tr = db.prepare('INSERT INTO trucks(code,status,tons,base_place,work_areas,type,is_test) VALUES(?,?,?,?,?,?,0)');
tr.run('T-1', 'في عملية', 40, 'القاهرة', 'القاهرة', 'قلاب');
tr.run('T-2', 'متاحة', 40, 'القاهرة', 'القاهرة', 'قلاب');
tr.run('T-3', 'متاحة', 40, 'طنطا', 'الغربية', 'فرش');
tr.run('T-4', 'متاحة', 30, 'القاهرة', 'القاهرة', 'فرش');

const settings = { kpi: { available_truck_status: 'متاحة', coverage_min_trucks: 1, history_weeks: 8, reserve_horizon_days: 7 } };
const C = require('../capacity').setDb({ db, getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, noTest: () => '' });
C.ensure();

const today = new Date(); const p2 = (n) => String(n).padStart(2, '0');
const todayStr = today.getFullYear() + '-' + p2(today.getMonth() + 1) + '-' + p2(today.getDate());
const addD = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

// CAP-2: توقّع مسجّل
const f = C.saveForecast({ route: 'القاهرة → الإسكندرية', period: '2026-12', expected: 5, note: 'شغل متعاقد عليه' }, { username: 'admin' });
ok(f.ok, 'حفظ توقّع الطلب');
const fl = db.prepare('SELECT * FROM capacity_forecast WHERE period=?').all('2026-12');
eq(fl.length, 1, 'التوقّع اتسجل مرة واحدة');

const r = C.routes('2026-12', '2026-12-20');
eq(r.trucks_total, 4, 'عدد العربيات');
eq(r.available_total, 3, 'CAP-1 عربيات متاحة يوم ٢٠ ديسمبر (T-1 في عملية)');
eq(r.routes.length, 3, 'عدد الخطوط من التاريخ + التوقّع');
const cairo = r.routes.find((x) => x.route === 'القاهرة → الإسكندرية');
eq(cairo.supply, 2, 'CAP-1 عربيات متاحة على خط القاهرة (T-2 و T-4)');
eq(cairo.expected, 5, 'CAP-2 الطلب المتوقع من التوقّع المسجّل');
eq(cairo.gap, -3, 'CAP-3 الفجوة = ٢ متاح - ٥ مطلوب');
same(cairo.basis, 'مسجّل', 'مصدر التوقّع مسجّل');
const tanta = r.routes.find((x) => x.route === 'طنطا → المنصورة');
eq(tanta.supply, 1, 'خط طنطا: عربية واحدة في منطقته');
same(tanta.scope, 'منطقة الخط', 'نطاق العرض = منطقة الخط');
ok(r.routes[0].gap <= r.routes[r.routes.length - 1].gap, 'الخطوط مرتبة بالأشد نقصًا');
ok(r.alerts.length >= 1, 'CAP-4 فيه تنبيه نقص تغطية', r.alerts.length);
const al = r.alerts.find((x) => x.route === 'القاهرة → الإسكندرية');
ok(al && al.gap === -3, 'التنبيه على خط القاهرة بالفجوة الصح');
same(al.level, 'warn', 'مستوى التنبيه = تحذير (فيه عربيات بس مش كفاية)');

// CAP-7: حجز
const rv = C.reserve({ truck: 'T-2', route: 'القاهرة → الإسكندرية', from_date: addD(1), to_date: addD(2), note: 'نقلة متعاقد عليها' }, { username: 'ops' });
ok(rv.ok, 'CAP-7 حجز العربية قبل النقلة', JSON.stringify(rv));
same(rv.code, 'RS-001', 'كود الحجز الأول');
let err = null; try { C.reserve({ truck: 'T-2', from_date: addD(2), to_date: addD(3) }, { username: 'ops' }); } catch (e) { err = e.message; }
ok(err && /محجوزة بالفعل/.test(err), 'حجز متعارض مرفوض', err);
err = null; try { C.reserve({ truck: 'T-1', from_date: '2026-12-04', to_date: '2026-12-04' }, { username: 'ops' }); } catch (e) { err = e.message; }
ok(err && /عليها نقلة/.test(err), 'حجز عربية عليها نقلة مرفوض', err);
err = null; try { C.reserve({ truck: 'T-3', from_date: addD(40), to_date: addD(41) }, { username: 'ops' }); } catch (e) { err = e.message; }
ok(err && /الحجز المسبق/.test(err), 'حجز خارج مدى الحجز المسبق مرفوض', err);
err = null; try { C.reserve({ truck: 'T-9', from_date: addD(1), to_date: addD(1) }, { username: 'ops' }); } catch (e) { err = e.message; }
ok(err && /غير موجودة/.test(err), 'عربية غير موجودة مرفوضة', err);

const rv2 = C.routes('2026-12', addD(1));
const cairo2 = rv2.routes.find((x) => x.route === 'القاهرة → الإسكندرية');
eq(cairo2.supply, 1, 'بعد الحجز: عربية واحدة متاحة على الخط');

const list = C.reservations(addD(1), addD(3));
eq(list.rows.length, 1, 'قايمة الحجوزات');
same(list.rows[0].status, 'محجوز', 'حالة الحجز');
const cx = C.cancelReservation('RS-001', { username: 'admin' });
same(cx.status, 'ملغي', 'إلغاء الحجز');
const cairo3 = C.routes('2026-12', addD(1)).routes.find((x) => x.route === 'القاهرة → الإسكندرية');
eq(cairo3.supply, 2, 'بعد الإلغاء: العربية رجعت متاحة');
ok(C.cancelReservation('RS-999') === null, 'إلغاء حجز غير موجود = null');

// CAP-5
const a = C.allocation('2026-12');
eq(a.totals.ops, 3, 'CAP-5 إجمالي النقلات');
eq(a.totals.clients, 2, 'عدد العملاء');
same(a.clients[0].client, 'شركة أ', 'أكبر عميل بالنقلات');
eq(a.clients[0].ops, 2, 'نقلات أكبر عميل');
eq(a.clients[0].ops_share, 66.7, 'نصيب أكبر عميل من النقلات');
eq(a.clients[0].revenue, 12000, 'إيراد أكبر عميل');
eq(a.concentration, 66.7, 'تركّز الموارد على أكبر عميل');
eq(a.routes.length, 3, 'الخطوط في التوزيع');

// CAP-8
const flt = C.fleet('2026-12');
eq(flt.days, 31, 'CAP-8 أيام الشهر');
eq(flt.trucks, 4, 'عدد العربيات في التقرير');
eq(flt.used, 2, 'عربيات اشتغلت');
eq(flt.idle_count, 2, 'عربيات عاطلة');
const t1 = flt.rows.find((x) => x.code === 'T-1');
eq(t1.busy_days, 5, 'T-1 شغالة ٥ أيام');
eq(t1.pct, 16.1, 'نسبة استخدام T-1');
eq(t1.margin, 2000, 'هامش T-1');
ok(flt.by_type.length === 2, 'تقرير بالنوع', JSON.stringify(flt.by_type.map((x) => x.type)));

try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? `\nFAIL ${fails}` : '\nOK capacity all checks');
process.exit(fails ? 1 : 0);
