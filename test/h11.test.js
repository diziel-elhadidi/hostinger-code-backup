'use strict';
// H11 (ثابت): مصدر واحد للحمل — جامبو ٨ · فرداني ٢٥/٣٣ · دينا ٥ · تريلا ٣٠ · رأس/نقل ربع/ونش/أخرى مرفوضين.
// كمية الاقتراح = كمية الفاتورة في كل صف، والسعر ≥ أرضية الوزن.
process.env.DATA_DIR = process.env.DATA_DIR || (process.env.HOME + '/domains/test.diziel.app/ops-data');
const P = require('../pricing'), M = require('../meta'), D = require('../db');
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const cfg = P.get(), S = D.getSettings();
const fail = [], rows = [];
const priced = ['تريلا فرش (سطحة)', 'جامبو', 'فرداني', 'دينا'];
const rejected = ['رأس', 'نقل ربع', 'أخرى'];
for (const t of priced) for (const tons of [5, 10, 30, 45]) {
  let out = null;
  try { out = P.quote(cfg, { from: 'القاهرة', to: 'الإسكندرية', tons, truck_type: t }, bad); } catch (e) { fail.push(t + ' ' + tons + ' طن: رفض غير متوقع — ' + e.message); continue; }
  const bill = M.qtyInUnit({ tons, qty_plan: tons, calc: 'بالوزن (طن)', truck_type: t }, 'طن', S);
  const floor = P.floorFor ? P.floorFor(cfg, out.tons_charged) : 0;
  rows.push({ t, tons, trucks: out.trucks, charged: out.tons_charged, bill, price: out.price });
  if (Math.abs(+out.tons_charged - +bill) > 0.01) fail.push(t + ' ' + tons + ' طن: كمية الاقتراح ' + out.tons_charged + ' ≠ كمية الفاتورة ' + bill);
  if (floor > 0 && out.price < floor) fail.push(t + ' ' + tons + ' طن: السعر ' + out.price + ' أقل من الأرضية ' + floor);
}
for (const t of rejected) {
  let threw = null;
  try { P.quote(cfg, { from: 'القاهرة', to: 'الإسكندرية', tons: 10, truck_type: t }, bad); } catch (e) { threw = e.message; }
  if (!threw) fail.push(t + ': لازم يترفض ومترفضش');
}
const j = rows.find((r) => r.t === 'جامبو' && r.tons === 45);
if (!j || j.trucks !== 6) fail.push('جامبو ٤٥ طن لازم ٦ عربيات — طلع ' + (j && j.trucks));
const j5 = rows.find((r) => r.t === 'جامبو' && r.tons === 5);
if (!j5 || j5.charged !== 8) fail.push('جامبو لازم ٨ طن — طلع ' + (j5 && j5.cap));
const f5 = rows.find((r) => r.t === 'فرداني' && r.tons === 5);
if (!f5 || f5.charged !== 25) fail.push('فرداني ٢ محور لازم ٢٥ طن — طلع ' + (f5 && f5.cap));
const d5 = rows.find((r) => r.t === 'دينا' && r.tons === 5);
if (!d5 || d5.charged !== 5) fail.push('دينا لازم ٥ طن — طلع ' + (d5 && d5.cap));
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK h11 ' + rows.length + ' صف مسعّر + ' + rejected.length + ' نوع مرفوض');
