'use strict';
// ============================================================================
// دليل سلوكي لبنود الطاقة الاستيعابية من باب الـAPI نفسه (مش من باب الدالة).
//   UJ-CAP-1 عربيات متاحة لكل خط · UJ-CAP-2 الطلب المتوقع · UJ-CAP-3 فجوة العرض والطلب
//   UJ-CAP-4 تنبيه نقص التغطية · UJ-CAP-5 توزيع الموارد بين العملاء · UJ-CAP-7 حجز العربية
//   node test/uj-cap-api.test.js
//
// الفرق عن test/capacity.test.js: ده بينادي route() — نفس المدخل اللي server.js بيستخدمه —
// فبيغطي كمان شكل الـJSON، ومعاملات الشهر والتاريخ، وبوابة الصلاحية، ورفض الحجز المتعارض.
// كل رقم متوقع هنا محسوب بالإيد من الفيكستشر اللي تحت، مش مأخوذ من ناتج الكود.
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0, pass = 0;
const ok = (cond, label, extra) => { if (cond) { pass++; console.log('✓ ' + label); } else { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } };
const eq = (got, want, label) => ok(Math.abs((+got) - (+want)) <= 0.011, label, `متوقع ${want} · طلع ${got}`);
const same = (got, want, label) => ok(String(got) === String(want), label, `متوقع ${want} · طلع ${got}`);

// ---------------------------------------------------------------- الفيكستشر
// شهر واحد ثابت: 2026-12 (31 يوم). تاريخ القياس: 2026-12-20.
// عربيات (5): TR-A · TR-B · TR-C · TR-E متاحة، وTR-D «في عملية».
// نقلات (4) في ديسمبر: القاهرة→الإسكندرية ×2 (TR-A, TR-B) · القاهرة→أسيوط ×1 (TR-D) · طنطا→المنصورة ×1 (TR-C).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uj-cap-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, start_date TEXT, delivery_date TEXT, truck TEXT,
  offer TEXT, client TEXT, client_name TEXT, from_place TEXT, to_place TEXT, qty REAL, tons REAL, c_amt REAL, s_payable REAL, margin REAL, is_test INTEGER DEFAULT 0);
CREATE TABLE trucks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, tons REAL, base_place TEXT, work_areas TEXT, type TEXT, is_test INTEGER DEFAULT 0);
`);
// 2026-12-21: المسار بينادي computeAll اللي بيقرا جداول تانية (offers وأخواتها)، والفييكستشر كان فيه operations/trucks بس
// فكان بيقع بـ«no such table: offers». السكيما الكاملة كلها CREATE TABLE IF NOT EXISTS، فبتحط الناقص ومابتلمسش الموجود.
try { db.exec(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8')); } catch (e) { console.log('schema load: ' + String(e.message || e).slice(0, 120)); }
const insOp = db.prepare('INSERT INTO operations(code,status,start_date,delivery_date,truck,client,client_name,from_place,to_place,qty,c_amt,s_payable,margin,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,0)');
insOp.run('OP-1', 'تم التسليم', '2026-12-01', '2026-12-02', 'TR-A', 'C-1', 'شركة أ', 'القاهرة', 'الإسكندرية', 20, 10000, 8000, 2000);
insOp.run('OP-2', 'تم التسليم', '2026-12-03', '2026-12-05', 'TR-D', 'C-2', 'شركة ب', 'القاهرة', 'أسيوط', 30, 5000, 5000, 0);
insOp.run('OP-3', 'تم التسليم', '2026-12-10', '2026-12-10', 'TR-C', 'C-1', 'شركة أ', 'طنطا', 'المنصورة', 10, 2000, 1000, 1000);
insOp.run('OP-4', 'تم التسليم', '2026-12-08', '2026-12-08', 'TR-B', 'C-2', 'شركة ب', 'القاهرة', 'الإسكندرية', 15, 4000, 3500, 500);
const insT = db.prepare('INSERT INTO trucks(code,status,tons,base_place,work_areas,type,is_test) VALUES(?,?,?,?,?,?,0)');
insT.run('TR-A', 'متاحة', 40, 'القاهرة', 'القاهرة', 'تريلا');
insT.run('TR-B', 'متاحة', 40, 'القاهرة', 'القاهرة', 'تريلا');
insT.run('TR-C', 'متاحة', 40, 'طنطا', 'الغربية', 'فرش');
insT.run('TR-D', 'في عملية', 40, 'القاهرة', 'القاهرة', 'تريلا');
insT.run('TR-E', 'متاحة', 30, 'القاهرة', 'القاهرة', 'فرش');

const settings = { kpi: { available_truck_status: 'متاحة', coverage_min_trucks: 1, history_weeks: 8, reserve_horizon_days: 7 } };
const C = require('../capacity').setDb({ db, getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, noTest: () => '' });
C.ensure();

const p2 = (n) => String(n).padStart(2, '0');
const addD = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- باب الـAPI
// نفس الـctx اللي server.js بيبعته للموديول (req/res/p/method/u/send/readBody/forbid/bad).
let last = null;
const httpErr = (status) => (m) => { const e = new Error(m); e.status = status; return e; };
function call(method, p, query, body, user) {
  last = null;
  const ctx = {
    req: {}, res: {}, url: new URL('https://x/api/' + p.join('/') + (query ? '?' + query : '')),
    p: p, method: method, u: user || { username: 'admin', role: 'admin' },
    send: (res, code, data) => { last = { code: code, data: data }; },
    readBody: async () => body || {},
    forbid: httpErr(403), bad: httpErr(400),
  };
  const handled = C.route(ctx);
  return Promise.resolve(handled).then((h) => ({ handled: h, code: last && last.code, data: last && last.data }));
}

(async () => {
  // UJ-CAP-2 — الطلب المتوقع: توقّع مسجّل لخط القاهرة→الإسكندرية = 5، والخطوط التانية من التاريخ
  await call('POST', ['capacity', 'forecast'], '', { route: 'القاهرة → الإسكندرية', period: '2026-12', expected: 5, note: 'شغل متعاقد عليه' });
  const fc = await call('GET', ['capacity', 'forecast'], 'period=2026-12');
  eq(fc.code, 200, 'UJ-CAP-2 · POST/GET التوقّع بيردّ 200');
  eq(fc.data.rows.length, 1, 'UJ-CAP-2 · توقّع واحد مسجّل لشهر 2026-12');
  eq(fc.data.rows[0].expected, 5, 'UJ-CAP-2 · التوقّع المسجّل = 5 نقلات');

  // ملخص الشاشة
  const sum = await call('GET', ['capacity'], 'month=2026-12&date=2026-12-20');
  eq(sum.code, 200, 'GET /api/capacity بيردّ 200');
  same(sum.handled, true, 'الراوتر بيعتبر capacity مساره');

  // UJ-CAP-1 — عربيات متاحة: 5 عربيات، TR-D في عملية → المتاح يوم 2026-12-20 = 4
  eq(sum.data.trucks_total, 5, 'UJ-CAP-1 · إجمالي العربيات = 5');
  eq(sum.data.available_total, 4, 'UJ-CAP-1 · المتاح فعليًا يوم 20 ديسمبر = 4 (TR-D في عملية)');
  eq(sum.data.routes.length, 3, 'UJ-CAP-1 · عدد الخطوط = 3');
  const rAlex = sum.data.routes.find((r) => r.route === 'القاهرة → الإسكندرية');
  const rAsyut = sum.data.routes.find((r) => r.route === 'القاهرة → أسيوط');
  const rTanta = sum.data.routes.find((r) => r.route === 'طنطا → المنصورة');
  ok(rAlex && rAsyut && rTanta, 'UJ-CAP-1 · الخطوط التلاتة ظاهرة في الرد');
  eq(rAlex.supply, 3, 'UJ-CAP-1 · خط القاهرة→الإسكندرية: 3 عربيات متاحة في منطقته');
  eq(rTanta.supply, 1, 'UJ-CAP-1 · خط طنطا→المنصورة: عربية واحدة في منطقته');
  same(rTanta.scope, 'منطقة الخط', 'UJ-CAP-1 · العرض بيتحسب من منطقة الخط مش من كل الأسطول');
  eq(rAlex.pool, 4, 'UJ-CAP-1 · حجم بركة خط القاهرة = 4 (TR-A, TR-B, TR-D, TR-E)');

  // UJ-CAP-2 — الطلب المتوقع على مستوى الخطوط
  eq(rAlex.expected, 5, 'UJ-CAP-2 · الطلب المتوقع على القاهرة→الإسكندرية = 5 (توقّع مسجّل)');
  same(rAlex.basis, 'مسجّل', 'UJ-CAP-2 · مصدر التوقّع مكتوب: مسجّل');
  eq(rAsyut.expected, 0.3, 'UJ-CAP-2 · خط بلا توقّع: متوسط تاريخي = 1 نقلة ÷ 12 أسبوع × 4 أسابيع = 0.3');
  ok(/متوسط آخر 8 أسبوع/.test(String(rAsyut.basis)), 'UJ-CAP-2 · الخط بلا توقّع بيقول مصدره: متوسط تاريخي', rAsyut.basis);

  // UJ-CAP-3 — الفجوة = المتاح − المتوقع
  eq(rAlex.gap, -2, 'UJ-CAP-3 · فجوة القاهرة→الإسكندرية = 3 − 5 = −2');
  eq(rAsyut.gap, 2.7, 'UJ-CAP-3 · فجوة القاهرة→أسيوط = 3 − 0.3 = 2.7');
  eq(rTanta.gap, 0.7, 'UJ-CAP-3 · فجوة طنطا→المنصورة = 1 − 0.3 = 0.7');
  const first = sum.data.routes[0];
  ok(first.gap <= rAlex.gap && first.gap <= rAsyut.gap && first.gap <= rTanta.gap, 'UJ-CAP-3 · الخطوط مرتبة بالأشد نقصًا (الأول = أصغر فجوة)');
  eq(first.gap, -2, 'UJ-CAP-3 · أول خط في الترتيب هو اللي فجوته −2');

  // UJ-CAP-4 — تنبيه نقص التغطية: خط واحد بس تحت الصفر
  eq(sum.data.alerts.length, 1, 'UJ-CAP-4 · تنبيه واحد بس (الخط اللي فجوته سالبة)');
  same(sum.data.alerts[0].route, 'القاهرة → الإسكندرية', 'UJ-CAP-4 · التنبيه على خط القاهرة→الإسكندرية');
  same(sum.data.alerts[0].level, 'warn', 'UJ-CAP-4 · المستوى warn (فيه عربيات بس مش كفاية)');
  eq(sum.data.alerts[0].supply, 3, 'UJ-CAP-4 · التنبيه شايل المتاح = 3');
  eq(sum.data.alerts[0].expected, 5, 'UJ-CAP-4 · التنبيه شايل المتوقع = 5');
  ok(/نقص تغطية/.test(String(sum.data.alerts[0].text)), 'UJ-CAP-4 · نص التنبيه بيقول نقص تغطية', sum.data.alerts[0].text);

  // UJ-CAP-5 — التوزيع بين العملاء: 4 نقلات، شركة أ 2 وشركة ب 2
  const alloc = await call('GET', ['capacity', 'allocation'], 'month=2026-12');
  eq(alloc.code, 200, 'UJ-CAP-5 · GET allocation بيردّ 200');
  eq(alloc.data.totals.ops, 4, 'UJ-CAP-5 · إجمالي النقلات = 4');
  eq(alloc.data.totals.clients, 2, 'UJ-CAP-5 · عدد العملاء = 2');
  eq(alloc.data.totals.revenue, 21000, 'UJ-CAP-5 · إجمالي الإيراد = 10,000 + 5,000 + 2,000 + 4,000 = 21,000');
  eq(alloc.data.clients[0].ops_share, 50, 'UJ-CAP-5 · نصيب أكبر عميل = 2 من 4 = 50%');
  eq(alloc.data.clients[0].revenue, 12000, 'UJ-CAP-5 · إيراد شركة أ = 12,000');
  eq(alloc.data.concentration, 50, 'UJ-CAP-5 · التركّز على أكبر عميل = 50%');
  eq(alloc.data.routes.length, 3, 'UJ-CAP-5 · التوزيع بيقسّم على 3 خطوط كمان');
  eq(sum.data.allocation.ops, 4, 'UJ-CAP-5 · نفس الرقم بيظهر في ملخص الشاشة');

  // UJ-CAP-7 — حجز العربية قبل النقلة
  const day1 = addD(1), day2 = addD(2);
  const before = await call('GET', ['capacity', 'routes'], 'month=2026-12&date=' + day1);
  eq(before.data.routes.find((r) => r.route === 'القاهرة → الإسكندرية').supply, 3, 'UJ-CAP-7 · قبل الحجز: 3 متاحين');
  const rv = await call('POST', ['capacity', 'reservations'], '', { truck: 'TR-E', route: 'القاهرة → الإسكندرية', from_date: day1, to_date: day2, note: 'نقلة متعاقد عليها' }, { username: 'ops', role: 'operations' });
  eq(rv.code, 200, 'UJ-CAP-7 · POST حجز بيردّ 200');
  same(rv.data.code, 'RS-001', 'UJ-CAP-7 · كود الحجز الأول = RS-001');
  const after = await call('GET', ['capacity', 'routes'], 'month=2026-12&date=' + day1);
  eq(after.data.routes.find((r) => r.route === 'القاهرة → الإسكندرية').supply, 2, 'UJ-CAP-7 · بعد الحجز: المتاح نزل من 3 لـ2');
  const list = await call('GET', ['capacity', 'reservations'], 'from=' + day1 + '&to=' + day2);
  eq(list.data.rows.length, 1, 'UJ-CAP-7 · الحجز ظاهر في قايمة الحجوزات');
  same(list.data.rows[0].status, 'محجوز', 'UJ-CAP-7 · حالة الحجز = محجوز');
  same(list.data.rows[0].truck, 'TR-E', 'UJ-CAP-7 · الحجز على العربية الصح');

  let clash = null;
  try { await call('POST', ['capacity', 'reservations'], '', { truck: 'TR-E', from_date: day2, to_date: day2 }, { username: 'ops', role: 'operations' }); } catch (e) { clash = e.message; }
  ok(clash && /محجوزة بالفعل/.test(clash), 'UJ-CAP-7 · حجز متعارض على نفس العربية مرفوض', clash);
  let busyOp = null;
  try { await call('POST', ['capacity', 'reservations'], '', { truck: 'TR-D', from_date: '2026-12-04', to_date: '2026-12-04' }, { username: 'ops', role: 'operations' }); } catch (e) { busyOp = e.message; }
  ok(busyOp && /عليها نقلة/.test(busyOp), 'UJ-CAP-7 · حجز عربية عليها نقلة في نفس اليوم مرفوض', busyOp);

  const cancel = await call('POST', ['capacity', 'reservations', 'RS-001'], '', {}, { username: 'admin', role: 'admin' });
  same(cancel.data.status, 'ملغي', 'UJ-CAP-7 · الإلغاء بيرجّع الحالة ملغي');
  const back = await call('GET', ['capacity', 'routes'], 'month=2026-12&date=' + day1);
  eq(back.data.routes.find((r) => r.route === 'القاهرة → الإسكندرية').supply, 3, 'UJ-CAP-7 · بعد الإلغاء: العربية رجعت (3 متاحين)');
  let notBoss = null;
  try { await call('POST', ['capacity', 'reservations', 'RS-001'], '', {}, { username: 'ops', role: 'operations' }); } catch (e) { notBoss = e; }
  ok(notBoss && notBoss.status === 403, 'UJ-CAP-7 · إلغاء الحجز محجوز للإدارة (403)', notBoss && notBoss.message);

  // بوابة الصلاحية — نفس رسالة برود اللي ظهرت لحساب الاختبار
  let gate = null;
  try { await call('GET', ['capacity'], 'month=2026-12', null, { username: 'shot', role: 'reviewer' }); } catch (e) { gate = e; }
  ok(gate && gate.status === 403, 'البوابة: دور مش من الإدارة بياخد 403');
  same(gate && gate.message, 'الطاقة الاستيعابية للإدارة والأقسام المسؤولة بس', 'البوابة: نفس نص الرفض اللي على برود');

  const unknown = await call('GET', ['capacity', 'nope'], '');
  same(unknown.handled, false, 'مسار فرعي غير معروف بيرجع false (مش 200 فاضي)');

  // ملخص الأرقام: كل بند برقمه
  console.log('\n— الأرقام اللي كل بند بيثبتها —');
  console.log('UJ-CAP-1  المتاح 4 من 5 · القاهرة→الإسكندرية 3 · طنطا→المنصورة 1');
  console.log('UJ-CAP-2  توقّع مسجّل 5 · تاريخي 0.3');
  console.log('UJ-CAP-3  فجوة −2 / 2.7 / 0.7');
  console.log('UJ-CAP-4  تنبيه واحد · warn · متاح 3 مقابل متوقع 5');
  console.log('UJ-CAP-5  4 نقلات · 2 عملاء · 50% · إيراد 21,000');
  console.log('UJ-CAP-7  RS-001 · 3 ← 2 · إلغاء يرجعها 3');

  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
  console.log(fails ? `\nFAIL ${fails} من ${pass + fails}` : `\nOK ${pass} فحص`);
  process.exit(fails ? 1 : 0);
})();
