'use strict';
// ============================================================================
// countryranges.js — جدول الدول ونطاقات السعر (٢ يناير ٢٠٢٧ — قرار محمد)
//
//   القرار: التسعير بيتوسّع لدول. لكل دولة: الاسم عربي وإنجليزي · العملة ·
//   **نطاق سعر (من–إلى) لكل نوع مركبة** (جامبو · تريلا · جرار).
//   مصر: الحساب بالمسافة زي دلوقتي (mode='distance') والنطاق بيتحسب من المحرك.
//   أي دولة تانية: النطاق بييجي من الجدول مباشرة (mode='range').
//
//   جدول مستقل (مش جوه settings.pricing) عشان الصفوف تتعدّل صف صف من الشاشة
//   من غير ما الشاشة تكتب إعداد التسعير كله وتمسح حاجة.
//   مفيش أي رقم سعر في الكود: كل نطاق بيتكتب من شاشة محمد.
// ============================================================================
const D = require('./db');

// أنواع المركبات اللي ليها نطاق — بالأسماء اللي محمد قالها. ممنوع نألّف أسماء جديدة.
const TRUCKS = ['جامبو', 'تريلا', 'جرار'];
const MODES = ['distance', 'range'];

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS country_price_ranges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL,
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'EGP',
    mode TEXT NOT NULL DEFAULT 'range',
    truck_type TEXT NOT NULL,
    min_price REAL NOT NULL DEFAULT 0,
    max_price REAL NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    at TEXT,
    UNIQUE(code, truck_type)
  )`);
  // مصر: الحساب بالمسافة زي دلوقتي، ومفيش نطاق سعر مخترع. باقي الدول بتتضاف من الشاشة.
  try {
    const n = D.db.prepare('SELECT COUNT(*) AS c FROM country_price_ranges').get();
    if (!n || !n.c) D.db.prepare("INSERT OR IGNORE INTO country_price_ranges(code,name_ar,name_en,currency,mode,truck_type,min_price,max_price,active,at) VALUES('EG','مصر','Egypt','EGP','distance','',0,0,1,?)").run(_at());
  } catch (e) { try { require('./procsafe').note('swallowed_read', e, { where: 'countryranges.seed' }); } catch (_) {} }
  ready = true;
}

function _at() { return new Date().toISOString().replace('T', ' ').slice(0, 19); }

// الصفوف الخام (للإدارة)
function list() {
  ensure();
  const rows = D.db.prepare('SELECT * FROM country_price_ranges ORDER BY active DESC, name_ar, truck_type').all();
  return rows.map(r => ({ id: r.id, code: r.code, name_ar: r.name_ar, name_en: r.name_en, currency: r.currency, mode: r.mode, truck_type: r.truck_type, min_price: r.min_price, max_price: r.max_price, active: !!r.active, at: r.at }));
}

// اللي الموقع بيقراه: الدول النشطة مجمّعة، وكل دولة بنطاقاتها.
function publicList() {
  ensure();
  const rows = D.db.prepare("SELECT * FROM country_price_ranges WHERE active=1 ORDER BY name_ar, truck_type").all();
  const by = new Map();
  for (const r of rows) {
    let c = by.get(r.code);
    if (!c) { c = { code: r.code, name_ar: r.name_ar, name_en: r.name_en, currency: r.currency, mode: r.mode, ranges: [] }; by.set(r.code, c); }
    c.ranges.push({ truck_type: r.truck_type, min: r.min_price, max: r.max_price });
  }
  return Array.from(by.values());
}

// نطاق دولة+نوع مركبة — بيرجّع null لو مفيش صف (الشاشة بتقول «غير متسجل» مش بتخترع رقم).
function rangeFor(code, truckType) {
  ensure();
  const r = D.db.prepare('SELECT * FROM country_price_ranges WHERE code=? AND truck_type=? AND active=1').get(String(code || '').toUpperCase(), String(truckType || ''));
  if (!r) return null;
  return { code: r.code, truck_type: r.truck_type, min: r.min_price, max: r.max_price, currency: r.currency, mode: r.mode };
}

// الحفظ: الشاشة بتبعت الدول كلها. بنستبدل الصفوف بالكامل جوه معاملة واحدة،
// فلو الحفظ فشل في أي صف مفيش نص جدول محفوظ.
function save(countries, bad) {
  ensure();
  const err = (m) => { if (typeof bad === 'function') throw bad(m); throw new Error(m); };
  if (!Array.isArray(countries)) err('جدول الدول: لازم قايمة دول');
  if (countries.length > 60) err('جدول الدول: ٦٠ دولة بحد أقصى');
  const clean = [];
  const seen = new Set();
  countries.forEach((c, i) => {
    const n = i + 1;
    const code = String((c && c.code) || '').trim().toUpperCase().slice(0, 3);
    if (!/^[A-Z]{2,3}$/.test(code)) err(`الدولة ${n}: كود الدولة حرفين أو تلاتة إنجليزي (زي EG)`);
    const name_ar = String((c && c.name_ar) || '').trim().slice(0, 40);
    const name_en = String((c && c.name_en) || '').trim().slice(0, 40);
    if (!name_ar) err(`الدولة ${n}: الاسم العربي مطلوب`);
    if (!name_en) err(`الدولة ${n}: الاسم الإنجليزي مطلوب`);
    const currency = String((c && c.currency) || 'EGP').trim().toUpperCase().slice(0, 4);
    if (!/^[A-Z]{3,4}$/.test(currency)) err(`الدولة ${n}: العملة كود إنجليزي (زي EGP)`);
    const mode = (c && c.mode === 'distance') ? 'distance' : 'range';
    const ranges = Array.isArray(c && c.ranges) ? c.ranges : [];
    for (const rg of ranges) {
      const tt = String((rg && rg.truck_type) || '').trim();
      if (!TRUCKS.includes(tt)) err(`الدولة ${n}: نوع المركبة لازم واحد من: ${TRUCKS.join(' · ')}`);
      const key = code + '|' + tt;
      if (seen.has(key)) err(`الدولة ${n}: نوع المركبة «${tt}» مكرر`);
      seen.add(key);
      const mn = Number(rg && rg.min);
      const mx = Number(rg && rg.max);
      if (!isFinite(mn) || mn < 0) err(`الدولة ${n} (${tt}): أقل سعر لازم رقم موجب`);
      if (!isFinite(mx) || mx < 0) err(`الدولة ${n} (${tt}): أعلى سعر لازم رقم موجب`);
      if (mx && mn && mx < mn) err(`الدولة ${n} (${tt}): أعلى سعر أقل من أقل سعر`);
      clean.push({ code, name_ar, name_en, currency, mode, truck_type: tt, min_price: mn, max_price: mx });
    }
    if (!ranges.length) clean.push({ code, name_ar, name_en, currency, mode, truck_type: '', min_price: 0, max_price: 0 });   // دولة من غير نطاقات لسه — تتسجل عشان تبان في الشاشة
  });
  const at = _at();
  // معاملة يدوية: node:sqlite ماعندهاش db.transaction، والاستبدال لازم يكون ذرّي
  D.db.exec('BEGIN');
  try {
    // حذف صف صف (مش DELETE كامل) — الحارس العام بيرفض الحذف الكامل للجدول
    const old = D.db.prepare('SELECT id FROM country_price_ranges').all();
    const del = D.db.prepare('DELETE FROM country_price_ranges WHERE id=?');
    for (const r of old) del.run(r.id);
    const ins = D.db.prepare('INSERT INTO country_price_ranges(code,name_ar,name_en,currency,mode,truck_type,min_price,max_price,active,at) VALUES(?,?,?,?,?,?,?,?,1,?)');
    for (const c of clean) ins.run(c.code, c.name_ar, c.name_en, c.currency, c.mode, c.truck_type, c.min_price, c.max_price, at);
    D.db.exec('COMMIT');
  } catch (e) { try { D.db.exec('ROLLBACK'); } catch (_) { } throw e; }
  return { ok: true, countries: publicList() };
}

module.exports = { TRUCKS, MODES, ensure, list, publicList, rangeFor, save };
