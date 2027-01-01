'use strict';
// ============================================================================
// ops/truckmin-tons-impact.js — DEF-TRUCKTYPE-MINTONS · قياس أثر الحد الأدنى للفوترة
//   ١ يناير ٢٠٢٧
// بيسأل سؤال واحد: على بيانات حقيقية، كام عرض/نقلة كانت هتتحاسب على كمية مختلفة لو
//   الحد الأدنى لنوع العربية اشتغل؟ وإجمالي الفرق بالجنيه؟
//
//   node ops/truckmin-tons-impact.js /path/to/app.db [--days 90] [--json]
//
// قراءة فقط: بيفتح القاعدة readOnly ومابيكتبش فيها ولا حاجة. شغّله على **نسخة** من بيانات برود،
//   مش على ملف برود نفسه.
// الحساب من نفس الكود: meta.billableQty (اللي server.js:956 بيضرب فيه سعر الوحدة).
//   الفرق = سعر الوحدة × (الكمية المحتسبة بعد الإصلاح − الكمية المخزّنة).
// ============================================================================
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const M = require(path.join(__dirname, '..', 'meta'));

const args = process.argv.slice(2);
const dbPath = args.find((a) => !a.startsWith('--'));
const asJson = args.includes('--json');
const di = args.indexOf('--days');
const days = di >= 0 ? Math.max(1, Math.trunc(+args[di + 1]) || 90) : 90;
if (!dbPath) { console.error('الاستخدام: node ops/truckmin-tons-impact.js <app.db> [--days 90] [--json]'); process.exit(2); }

const db = new DatabaseSync(dbPath, { readOnly: true });
const q = (sql, ...p) => { try { return db.prepare(sql).all(...p); } catch (e) { return []; } };
const q1 = (sql, ...p) => { try { return db.prepare(sql).get(...p); } catch (e) { return null; } };

const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
const CALC_W = M.CALCS[0];   // «بالوزن (طن)» — القاعدة بتشتغل على الحساب بالوزن بس

let settings = {};
try { const r = q1("SELECT value FROM settings WHERE key='truck_type_min_tons'"); if (r) settings = { truck_type_min_tons: JSON.parse(r.value) }; } catch (e) { /* مفيش إعداد = الافتراضي */ }

const offers = q(
  `SELECT code, date, created_at, client, truck_type, calc, tons, qty_plan, unit_price, price, status
     FROM offers
    WHERE COALESCE(date, substr(created_at,1,10)) >= ?
      AND COALESCE(calc,'') = ?
      AND truck_type IS NOT NULL AND trim(truck_type) <> ''
    ORDER BY COALESCE(date, created_at) DESC`, since, CALC_W);

const byType = new Map();
let affected = 0, totalDelta = 0, noUnit = 0;
const examples = [];
for (const o of offers) {
  const qty = +((o.qty_plan != null && o.qty_plan !== '' ? o.qty_plan : o.tons) || 0);
  if (!(qty > 0)) continue;
  const billed = +M.billableQty({ calc: o.calc, tons: qty, truck_type: o.truck_type }, settings) || 0;
  if (!(billed > qty)) continue;
  const unit = +o.unit_price || 0;
  affected++;
  const g = byType.get(o.truck_type) || { truck_type: o.truck_type, count: 0, delta_tons: 0, delta_egp: 0 };
  g.count++; g.delta_tons += billed - qty;
  if (unit > 0) { const d = Math.round(unit * (billed - qty) * 100) / 100; totalDelta += d; g.delta_egp += d; }
  else noUnit++;
  byType.set(o.truck_type, g);
  if (examples.length < 10) examples.push({ code: o.code, date: o.date || o.created_at, client: o.client, truck_type: o.truck_type, qty, billable: billed, unit_price: unit || null, delta_egp: unit > 0 ? Math.round(unit * (billed - qty) * 100) / 100 : null });
}

const out = {
  db: path.resolve(dbPath), window_days: days, since, calc: CALC_W,
  settings_override: settings.truck_type_min_tons || null,
  offers_in_window_with_type: offers.length,
  affected, affected_without_unit_price: noUnit,
  total_delta_egp: Math.round(totalDelta * 100) / 100,
  by_type: [...byType.values()].map((g) => ({ ...g, delta_egp: Math.round(g.delta_egp * 100) / 100 })).sort((a, b) => b.delta_egp - a.delta_egp),
  examples,
};
if (asJson) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }
console.log('القاعدة: ' + out.db + '  (قراءة فقط)');
console.log('المدة: آخر ' + days + ' يوم (من ' + since + ') · الحساب: ' + CALC_W);
console.log('إعدادات الإدارة للحد الأدنى: ' + (out.settings_override ? JSON.stringify(out.settings_override) : 'مفيش — الافتراضي'));
console.log('عروض في المدة نوعها مسجّل: ' + out.offers_in_window_with_type);
console.log('عروض كانت هتتحاسب على كمية أكبر: ' + out.affected + (out.affected_without_unit_price ? ' (منهم ' + out.affected_without_unit_price + ' من غير سعر وحدة — مش داخلين في مبلغ)' : ''));
console.log('إجمالي الفرق: ' + out.total_delta_egp.toLocaleString('en-US') + ' جنيه');
for (const g of out.by_type) console.log('  · ' + g.truck_type + ': ' + g.count + ' عرض · +' + Math.round(g.delta_tons * 100) / 100 + ' طن · ' + g.delta_egp.toLocaleString('en-US') + ' جنيه');
if (examples.length) { console.log('أمثلة:'); for (const e of examples) console.log('  - ' + e.code + ' · ' + e.truck_type + ' · ' + e.qty + '⇒' + e.billable + ' طن · وحدة ' + (e.unit_price == null ? '—' : e.unit_price) + ' · فرق ' + (e.delta_egp == null ? '—' : e.delta_egp)); }
