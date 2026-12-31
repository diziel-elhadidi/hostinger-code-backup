'use strict';
// ============================================================================
// fuelprices.js — UJ-VENDOR-18 (٣١ ديسمبر ٢٠٢٦): تسعير السولار لكل مزود ومقارنة الأسعار.
//   كل مزود خدمة (سولار) ليه سعر لتر، بتاريخ سريان ومصدر. المقارنة بتطلع أرخص سعر،
//   والفرق بين الأرخص والأغلى، ومين من غير سعر مسجّل.
//   • السعر بيتسجل بتاريخ — مفيش تعديل على صف قديم، التاريخ هو اللي بيحدد الشغّال.
//   • مفيش نسبة ولا قاعدة فلوس هنا: الملف بيقارن أسعار معلنة وبس.
//   • المصدر إجباري (مكالمة/عرض/فاتورة) عشان السعر يبقى قابل للمراجعة.
// ============================================================================
const D = require('./db');
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 120);
const FUELS = ['سولار', 'بنزين ٩٢', 'بنزين ٩٥', 'HVO'];
let _ready = false;

function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS fuel_vendor_prices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    vendor_code TEXT NOT NULL,
    vendor_name TEXT,
    fuel TEXT NOT NULL DEFAULT 'سولار',
    price REAL NOT NULL,
    effective_at TEXT NOT NULL,
    source TEXT,
    note TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS fuel_vendor_prices_v ON fuel_vendor_prices(vendor_code, fuel, effective_at)');
  _ready = true;
}
function fail(code, msg) { const e = new Error(msg); e.status = code; return e; }

// تسجيل سعر جديد لمزود (مفيش تعديل على القديم — صف جديد بتاريخه)
function setPrice(b, by) {
  ensure();
  const x = b || {};
  const vendor = S(x.vendor_code || x.vendor, 40);
  if (!vendor) throw fail(400, 'كود المزود مطلوب');
  const fuel = S(x.fuel, 20) || 'سولار';
  if (!FUELS.includes(fuel)) throw fail(400, 'نوع الوقود غير معروف: ' + fuel + ' (المسموح: ' + FUELS.join(' · ') + ')');
  const price = r2(x.price);
  if (!(price > 0)) throw fail(400, 'سعر اللتر لازم يكون أكبر من صفر');
  const eff = S(x.effective_at, 10) || new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eff)) throw fail(400, 'تاريخ السريان لازم يكون YYYY-MM-DD');
  const source = S(x.source, 120);
  if (!source) throw fail(400, 'مصدر السعر مطلوب (عرض · مكالمة · فاتورة) — السعر من غير مصدر مش دليل');
  const name = S(x.vendor_name, 120) || (() => { try { const p = D.db.prepare('SELECT name FROM parties WHERE code=?').get(vendor); return p && p.name ? String(p.name) : null; } catch (e) { return null; } })();
  const info = D.db.prepare('INSERT INTO fuel_vendor_prices(vendor_code,vendor_name,fuel,price,effective_at,source,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(vendor, name, fuel, price, eff, source, S(x.note, 200) || null, S(by, 60) || null, D.now());
  try { D.audit(S(by, 60) || 'system', 'fuel_price_set', 'fuel_vendor_prices', String(info.lastInsertRowid), { vendor, fuel, price, effective_at: eff, source }); } catch (e) { }
  return { id: Number(info.lastInsertRowid), vendor_code: vendor, vendor_name: name, fuel, price, effective_at: eff, source };
}

// آخر سعر ساري لكل مزود لحد تاريخ (asOf)
function latest(asOf, fuel) {
  ensure();
  const day = S(asOf, 10) || new Date().toISOString().slice(0, 10);
  const f = S(fuel, 20) || 'سولار';
  const rows = D.db.prepare('SELECT * FROM fuel_vendor_prices WHERE fuel=? AND effective_at<=? ORDER BY effective_at DESC, id DESC').all(f, day);
  const seen = new Map();
  for (const r of rows) if (!seen.has(r.vendor_code)) seen.set(r.vendor_code, r);
  return [...seen.values()].map((r) => ({ vendor_code: r.vendor_code, vendor_name: r.vendor_name, price: r2(r.price), effective_at: r.effective_at, source: r.source }));
}

// مقارنة: مرتب من الأرخص، مع الفرق بين الأرخص والأغلى والنسبة
function compare(asOf, fuel) {
  const rows = latest(asOf, fuel).sort((a, b) => a.price - b.price);
  if (!rows.length) return { fuel: S(fuel, 20) || 'سولار', as_of: S(asOf, 10) || new Date().toISOString().slice(0, 10), rows: [], cheapest: null, dearest: null, spread: 0, spread_pct: 0 };
  const cheapest = rows[0], dearest = rows[rows.length - 1];
  const spread = r2(dearest.price - cheapest.price);
  return {
    fuel: S(fuel, 20) || 'سولار',
    as_of: S(asOf, 10) || new Date().toISOString().slice(0, 10),
    rows,
    cheapest,
    dearest,
    spread,
    spread_pct: cheapest.price > 0 ? Math.round((spread / cheapest.price) * 10000) / 100 : 0,
  };
}

// مزودو السولار اللي عليهم أسعار مسجلة/ناقصة — للشاشة
function vendors(fuel) {
  ensure();
  const f = S(fuel, 20) || 'سولار';
  let parties = [];
  const q = (sql) => { try { return D.db.prepare(sql).all(); } catch (e) { return null; } };
  parties = q("SELECT code,name,provider_specialty FROM parties WHERE active=1 AND (provider_specialty='سولار' OR type='مورد') ORDER BY name LIMIT 300")
    || q("SELECT code,name,provider_specialty FROM parties WHERE type='مورد' ORDER BY name LIMIT 300")
    || q("SELECT code,name FROM parties ORDER BY name LIMIT 300")
    || [];
  const priced = new Set(latest(null, f).map((r) => r.vendor_code));
  return parties.map((p) => ({ code: p.code, name: p.name, specialty: p.provider_specialty || null, priced: priced.has(p.code) }));
}
module.exports = { FUELS, ensure, setPrice, latest, compare, vendors };
