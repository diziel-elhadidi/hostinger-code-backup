'use strict';
// UJ-FL — عائلة الوقود: UJ-FL-01 (تسجيل التعبئة) · UJ-FL-04 (حدود التعبئة) · UJ-FL-05 (تنبيهات
//   الاستهلاك والتعبئة) · UJ-FL-06 (استهلاك لكل عربية). الفحص بينادي كود fuel.js الحقيقي على
//   قاعدة حقيقية، وبيقيس إن كل عربية ليها حسابها لوحدها.
//   node test/uj-fl-family.test.cjs
const N = require('./_named')('UJ-FL');
const H = require('./_evharness').boot('ujfl');
const F = require('../fuel');
const D = H.D;
F.ensureTables();
// المحفظة مشغولة: بنشحن رصيد كافي (بوابة «مفيش صرف أكبر من الرصيد» قاعدة منتج، مش بتتلمس)
try { D.db.prepare("UPDATE fuel_wallets SET balance=50000, total_topup=50000").run(); } catch (e) { }

const T1 = { code: 'TR-FL1', head_plate: 'ف ل ١', supplier: 'SUP-FL', expense_cap: 0 };
const T2 = { code: 'TR-FL2', head_plate: 'ف ل ٢', supplier: 'SUP-FL', expense_cap: 0 };
const c = { R: { trucks: [T1, T2], operations: [] }, maps: { trk: new Map([['TR-FL1', T1], ['TR-FL2', T2]]) }, today: D.now().slice(0, 10) };
let prepared = [];
const ctx = { bad: (m) => { const e = new Error(m); e.status = 400; return e; }, nf: (m) => { const e = new Error(m); e.status = 404; return e; }, prepare: (t, row) => { prepared.push(row); return { out: row }; } };
const u = { id: 1, username: 'ops_fl', name: 'مسؤول وقود' };
const party = { code: 'SUP-FL' };
const MONTH = D.now().slice(0, 7);

// UJ-FL-01 — تسجيل التعبئة
const r1 = F.addFill(ctx, u, party, 'supplier', c, { truck: 'TR-FL1', liters: 100, price: 15, total: 1500 });
const row1 = D.db.prepare('SELECT * FROM fuel_fills WHERE code=?').get(r1.code) || {};
N.ok(!!r1.code && Number(row1.liters) === 100 && Number(row1.total) === 1500, 'FL-01: التعبئة اتسجلت باللترات والمبلغ', JSON.stringify({ code: r1.code, liters: row1.liters, total: row1.total }));
N.ok(prepared.length === 1 && prepared[0].category === 'وقود', 'FL-01: التعبئة عملت مصروف تصنيفه «وقود»', prepared[0] && prepared[0].category);

// UJ-FL-04 — حدود التعبئة
const lim = F.setLimit(ctx, u, party, 'supplier', c, { truck: 'TR-FL1', period: 'شهري', amount: 1000, per_fill: 800, fills_per_day: 1 });
const limRow = D.db.prepare('SELECT * FROM fuel_limits WHERE truck=?').get('TR-FL1') || {};
N.ok(Number(limRow.amount_limit) === 1000, 'FL-04: الحد الشهري اتحفظ على العربية', JSON.stringify(limRow).slice(0, 120));

// UJ-FL-05 — التنبيهات (تجاوز الحد + رصيد المحفظة)
const al = F.refreshAlerts(c, party, 'supplier', true) || {};
const alerts = al.alerts || al || [];
const list = Array.isArray(alerts) ? alerts : [];
N.ok(list.some((a) => /overlimit|تجاوز الحد/.test(String(a.type || a.reason || a.akey || ''))), 'FL-05: تنبيه تجاوز الحد الشهري اتولد', JSON.stringify(list.slice(0, 3)).slice(0, 200));
N.ok(list.length >= 1, 'FL-05: التنبيهات راجعة من الكود مش من الشاشة', list.length);

// UJ-FL-06 — استهلاك لكل عربية (عزل)
F.addFill(ctx, u, party, 'supplier', c, { truck: 'TR-FL2', liters: 40, price: 15, total: 600 });
// FL-06: الاستهلاك لكل عربية من شاشة الوقود نفسها (home) — كل عربية بصفها وبمبلغها
const hm = F.home(c, party, 'supplier', { fuel_wallet: true }) || {};
const rows = hm.trucks || [];
const r1s = rows.find((x) => String(x.code) === 'TR-FL1') || {};
const r2s = rows.find((x) => String(x.code) === 'TR-FL2') || {};
N.ok(Number((r1s.month || {}).egp) === 1500 && Number((r2s.month || {}).egp) === 600, 'FL-06: كل عربية ليها حسابها لوحدها', JSON.stringify({ t1: r1s.month, t2: r2s.month }).slice(0, 200));
N.ok(Number((r1s.month || {}).liters) === 100 && Number((r2s.month || {}).liters) === 40, 'FL-06: اللترات لكل عربية منفصلة', JSON.stringify({ t1: r1s.month, t2: r2s.month }).slice(0, 160));
N.ok(Array.isArray(hm.fills) && hm.fills.length === 2, 'FL-06: سجل التعبئة بيرجع التعبئتين', (hm.fills || []).length);
N.done(null, { pass: 8 });
