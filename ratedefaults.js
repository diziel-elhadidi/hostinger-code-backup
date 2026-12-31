'use strict';
// ============================================================================
// ratedefaults.js — **كل** نسب التقسيم بتتقرا من الإعدادات. مفيش رقم فلوس مكتوب هنا.
//
// قرار main (٣١ ديسمبر ٢٠٢٦): ٨٠/٢/١٨ **ملغي بالكامل**، والـ١٨٪ والـ٢٠٪ والـ٨٪ مايفضلوش
// مكتوبين في أي ملف. الأرقام بتتسجل في الإعدادات (مفتاح rates_model) عن طريق
// ops/rates-model-2027.js، والكود بيقراها بس.
//
// لو إعداد ناقص: خطأ صريح RATES-NOT-CONFIGURED — مفيش رجوع صامت لرقم قديم،
// لأن الرقم القديم هو اللي بيدفع فلوس غلط على نقلات حقيقية.
// ============================================================================
const CODE = 'RATES-NOT-CONFIGURED';

const KEYS = {
  truck: 'truck_pct',                 // نصيب العربية من سعر العربية (صافي، صفر خصم)
  diesel_client: 'diesel_client_pct', // نصيب ديزل من سعر العميل
  diesel_truck: 'diesel_truck_pct',   // نصيب ديزل من سعر العربية
  agent: 'agent_commission_pct', // عمولة الوكيل — بتخرج من نصيب ديزل
  admin: 'admin_pct',            // مصاريف إدارية فوق سعر العميل
  insurance: 'insurance_reserve_pct',
  vat: 'vat_rate',
  driver: 'driver_pct',
  client_markup: 'client_markup_pct',
};

function settings() { try { return require('./db').getSettings() || {}; } catch (e) { return {}; } }
function raw(k) { const s = settings(); return s && s[k] != null && s[k] !== '' ? s[k] : null; }

function num(k) {
  const v = raw(k);
  if (v == null) { const e = new Error(CODE + ': الإعداد «' + k + '» مش متسجل — النسب بتتقرا من الإعدادات بس.'); e.code = CODE; e.setting = k; throw e; }
  const n = Number(v);
  if (!isFinite(n)) { const e = new Error(CODE + ': الإعداد «' + k + '» مش رقم.'); e.code = CODE; e.setting = k; throw e; }
  return n;
}
function orNull(k) { const v = raw(k); if (v == null) return null; const n = Number(v); return isFinite(n) ? n : null; }

// 0.02 → { pct: 0.02, value: 2, ar: '٢٪', en: '2%' }
function fmt(pct) {
  const val = Math.round((+pct || 0) * 10000) / 100;
  const num_ = String(val);
  return { pct: +pct || 0, value: val, ar: num_.replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]) + '٪', en: num_ + '%' };
}

function readAll() {
  const out = {}; const missing = [];
  for (const [name, key] of Object.entries(KEYS)) { const v = orNull(key); if (v == null) missing.push(key); out[name] = v; }
  return { rates: out, missing, ready: missing.length === 0 };
}

module.exports = {
  CODE, KEYS, fmt, readAll, num, orNull,
  get DEFAULT_TRUCK_PCT() { return num(KEYS.truck); },
  // نصيب ديزل بقى جزئين (قرار محمد ٣١ ديسمبر ٢٠٢٦): نسبة من سعر العميل + نسبة من سعر العربية.
  get DEFAULT_DIESEL_CLIENT_PCT() { return num(KEYS.diesel_client); },
  get DEFAULT_DIESEL_TRUCK_PCT() { return num(KEYS.diesel_truck); },
  // مجموع الجزئين — للعرض والتقارير بس. **ممنوع** يُستخدم في حساب نصيب.
  get DEFAULT_DIESEL_PCT() { return num(KEYS.diesel_client) + num(KEYS.diesel_truck); },
  get DEFAULT_DIESEL_COMMISSION_PCT() { return num(KEYS.diesel_client) + num(KEYS.diesel_truck); },
  // @deprecated — الاسم ده كان يعني «الوعاء المخصوم من سعر العربية»، ومعناه اتغيّر تمامًا.
  get DEFAULT_COMM_PCT() { return num(KEYS.diesel_client) + num(KEYS.diesel_truck); },
  get DEFAULT_AGENT_PCT() { return num(KEYS.agent); },
  get DEFAULT_ADMIN_ON_TOP_PCT() { return num(KEYS.admin); },
  get DEFAULT_INSURANCE_RESERVE_PCT() { return orNull(KEYS.insurance) == null ? 0 : num(KEYS.insurance); },
  get DEFAULT_VAT_RATE() { return num(KEYS.vat); },
  get DEFAULT_DRIVER_PCT() { return orNull(KEYS.driver) == null ? 0 : num(KEYS.driver); },
  get DEFAULT_CLIENT_MARKUP_PCT() { return orNull(KEYS.client_markup) == null ? 0 : num(KEYS.client_markup); },
  get DEFAULT_INSURANCE_PCT() { return orNull(KEYS.insurance) == null ? 0 : num(KEYS.insurance); },
  DEFAULT_INSURANCE_BASE: 'trip',
  DEFAULT_INSURANCE_MODE: 'percent',
  DEFAULT_COMM_NEGOTIATION_STEP_PCT: 0,
};
