'use strict';
// H11 (ثابت): مصدر واحد للحمل — جامبو ٨ · فرداني ٢٥/٣٣ · دينا ٥ · تريلا ٣٠ · رأس/نقل ربع/ونش/أخرى مرفوضين.
// كمية الاقتراح = كمية الفاتورة في كل صف، والسعر ≥ أرضية الوزن.
process.env.DATA_DIR = process.env.DATA_DIR || (process.env.HOME + '/domains/test.diziel.app/ops-data');
const P = require('../pricing'), M = require('../meta'), D = require('../db');
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
/* قرار main 2026-12-16: الاختبار يزرع الحد الأدنى اللي بيحتاجه في قاعدته هو — مش يتخطى نفسه.
   المطلوب: جدول المسافات + زوج أماكن حقيقي > ١٠٠ كم. إعدادات التسعير بتيجي من الافتراضي في pricing.defaults(). */
try {
  D.db.exec(`CREATE TABLE IF NOT EXISTS place_distances (a_code TEXT NOT NULL, b_code TEXT NOT NULL, km REAL, minutes REAL, source TEXT, computed_at TEXT, PRIMARY KEY (a_code, b_code))`);
  for (const c of ['minutes', 'duration_min', 'truck_empty_min', 'truck_loaded_min']) { try { D.db.exec('ALTER TABLE place_distances ADD COLUMN ' + c + ' REAL'); } catch (e) {} }
  const pairs = [['CTY-001', 'CTY-003', 220], ['CTY-001', 'CTY-018', 380], ['CTY-003', 'CTY-004', 205]];
  const ins = D.db.prepare('INSERT OR REPLACE INTO place_distances(a_code,b_code,km,minutes,source,computed_at) VALUES(?,?,?,?,?,?)');
  for (const [a, b, km] of pairs) { const mins = Math.round(km / 70 * 60); ins.run(a, b, km, mins, 'h11-seed', new Date().toISOString()); ins.run(b, a, km, mins, 'h11-seed', new Date().toISOString()); }
  const n = D.db.prepare('SELECT COUNT(*) c FROM place_distances').get().c;
  if (n < 6) fail.push('تعذر تجهيز مسافات الاختبار — ' + n + ' صف بس');
} catch (e) { fail.push('تجهيز مسافات الاختبار فشل: ' + (e && e.message)); }
/* الاعتماد التالت: قائمة أنواع العربيات بتيجي من settings.lists.truck_types — قاعدة فاضية = «تريلا» بس. */
try {
  const cur = D.getSettings().lists || {};
  const need = ['تريلا فرش (سطحة)', 'جامبو', 'فرداني', 'دينا'];
  const have = Array.isArray(cur.truck_types) ? cur.truck_types : [];
  const merged = need.concat(have.filter((t) => !need.includes(t)));
  if (have.length !== merged.length || need.some((t) => !have.includes(t))) D.setSetting('lists', Object.assign({}, cur, { truck_types: merged }));
  if (!(D.getSettings().lists.truck_types || []).includes('دينا')) fail.push('تعذر تجهيز أنواع العربيات في إعدادات الاختبار');
} catch (e) { fail.push('تجهيز أنواع العربيات فشل: ' + (e && e.message)); }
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
