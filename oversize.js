'use strict';
// oversize.js — HEAVY-HAUL-OVERSIZE (بريف ١٧ · ٣٠ ديسمبر ٢٠٢٦)
// إدارة النقل الثقيل والأوزان الاستثنائية.
// قرار محمد: معامل السعر صفر (تسعير يدوي) لحد ما يحدد رقم، والحدود ترشيحية وبتتغير من الإعدادات.
// الوزن من axleload نفسه — مفيش رقم وزن جديد هنا. مفيش رفض تلقائي: التحذير على الشاشة والقرار للأوبس.

const DEFAULTS = {
  width_m: 2.5,      // عرض أكبر من كده = ضخم
  height_m: 4.0,     // ارتفاع أكبر من كده = ضخم
  length_m: 18.0,    // طول أكبر من كده = ضخم
  price_pct: 0,        // نسبة الزيادة — صفر يعني السعر مايتغيّرش
  price_multiplier: 1, // ٣٠ ديسمبر ٢٠٢٦ (قرار محمد): المعامل = ١ والتسعير استرشادي
  review_first: 10   // أول ١٠ نقلات ضخمة مراجعة أوبس يدوية
};
const PERMIT_STATES = ['مطلوب', 'مقدم', 'صادر', 'مرفوض'];

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const r2 = (n) => Math.round(Number(n) * 100) / 100;

function cfgOf(settings) {
  let s = settings && settings.oversize;
  if (typeof s === 'string') { try { s = JSON.parse(s); } catch (e) { s = null; } }
  s = s && typeof s === 'object' ? s : {};
  return {
    width_m: num(s.width_m, DEFAULTS.width_m),
    height_m: num(s.height_m, DEFAULTS.height_m),
    length_m: num(s.length_m, DEFAULTS.length_m),
    price_pct: num(s.price_pct, DEFAULTS.price_pct),
    review_first: num(s.review_first, DEFAULTS.review_first)
  };
}

// حد الوزن: من axleload (تكوين المحاور) وبعده بيانات العربية — مفيش رقم جديد
function weightLimitOf(truck) {
  if (!truck) return 0;
  try {
    const AX = require('./axleload');
    if (AX && typeof AX.ofTruck === 'function') {
      const cfg = AX.ofTruck(String(truck.code || ''));
      const t = cfg && Number(cfg.effective_tons != null ? cfg.effective_tons : cfg.printed_tons);
      if (Number.isFinite(t) && t > 0) return t;
    }
  } catch (e) { /* مش متاح — بنكمل ببيانات العربية */ }
  const v = Number(truck.payload_tons != null ? truck.payload_tons : truck.tons);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

// classify — ضخم لو أي معيار اتعدّى. reasons بالعربي عشان تطلع على الشاشة زي ما هي.
function classify(dims, tons, truck, opts) {
  const c = cfgOf((opts && opts.settings) || {});
  const d = dims || {};
  const reasons = [];
  const w = num(d.width_m != null ? d.width_m : d.width, null);
  const h = num(d.height_m != null ? d.height_m : d.height, null);
  const l = num(d.length_m != null ? d.length_m : d.length, null);
  if (w != null && w > c.width_m) reasons.push('عرض');
  if (h != null && h > c.height_m) reasons.push('ارتفاع');
  if (l != null && l > c.length_m) reasons.push('طول');
  const limit = (opts && opts.weight_limit != null) ? num(opts.weight_limit, 0) : weightLimitOf(truck);
  const t = num(tons, null);
  const weight_over = t != null && limit > 0 && t > limit;
  if (weight_over) reasons.push('وزن');
  return { oversize: reasons.length > 0, reasons, needs_permit: reasons.length > 0, weight_limit: limit || null, tons: t, price_multiplier: multiplier({ oversize: c }), indicative: true, advisory: true };
}

// ---- التصريح ----
const ensureSql = "CREATE TABLE IF NOT EXISTS oversize_permits (operation TEXT PRIMARY KEY, status TEXT, no TEXT, valid_to TEXT, docs TEXT, at TEXT, by TEXT)";
function dbOf(d) {
  const db = d && d.db ? d.db : (() => { try { return require('./db').db; } catch (e) { return null; } })();
  if (!db) throw Object.assign(new Error('قاعدة البيانات مش متاحة'), { status: 500 });
  return db;
}
function ensure(db) { db.exec(ensureSql); }

function permitOf(operation, d) {
  const db = dbOf(d); ensure(db);
  const row = db.prepare('SELECT operation,status,no,valid_to,docs,at,by FROM oversize_permits WHERE operation=?').get(String(operation));
  return row || { operation: String(operation), status: 'مطلوب', no: null, valid_to: null, docs: null, at: null, by: null };
}

function setPermit(operation, status, u, d) {
  const db = dbOf(d); ensure(db);
  const st = String(status || '');
  if (!PERMIT_STATES.includes(st)) throw Object.assign(new Error('حالة تصريح غير معروفة: ' + st), { status: 400 });
  const at = (d && d.now) || new Date().toISOString();
  const who = String((u && (u.username || u.id)) || 'system');
  const b = (d && d.body) || {};
  db.prepare('INSERT INTO oversize_permits(operation,status,no,valid_to,docs,at,by) VALUES(?,?,?,?,?,?,?) ON CONFLICT(operation) DO UPDATE SET status=excluded.status,no=excluded.no,valid_to=excluded.valid_to,docs=excluded.docs,at=excluded.at,by=excluded.by')
    .run(String(operation), st, b.no || null, b.valid_to || null, b.docs || null, at, who);
  return permitOf(operation, d);
}

// ---- السعر ----
function multiplier(settings) {
  const raw = settings && settings.oversize && (typeof settings.oversize === 'object' ? settings.oversize.multiplier : null);
  const direct = Number(raw);
  if (Number.isFinite(direct) && direct > 0) return direct;   // معامل صريح من الإعدادات
  const c = cfgOf(settings || {});
  return 1 + c.price_pct / 100;
}
// التسعير استرشادي دايمًا في البند ده — مش ملزم للعميل
function indicative() { return true; }

// ---- الحارس على الشاشة: تحذير قوي، مش منع ----
function guardLoad(o, d) {
  const op = o || {};
  const cls = classify({ width_m: op.width_m, height_m: op.height_m, length_m: op.length_m }, op.tons, op.truck || { code: op.truck }, { settings: (d && d.settings) || {} });
  const permit = cls.oversize ? permitOf(op.code, d) : null;
  const issued = !!(permit && permit.status === 'صادر');
  const warn = cls.oversize && !issued;
  return {
    oversize: cls.oversize, reasons: cls.reasons, needs_permit: cls.needs_permit,
    permit_status: permit ? permit.status : null,
    warn,
    message: warn ? ('نقلة ضخمة (' + cls.reasons.join(' · ') + ') من غير تصريح صادر — محتاجة مراجعة أوبس قبل التحرك') : null
  };
}

module.exports = { DEFAULTS, PERMIT_STATES, cfgOf, weightLimitOf, classify, permitOf, setPermit, multiplier, indicative, guardLoad, ensure };
