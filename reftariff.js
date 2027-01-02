'use strict';
// reftariff.js — UJ-REF-TARIFF
// تعريفة مرجعية ثابتة لـ١١ وجهة من مصنع الصالحية الجديدة، عربيات فرش حمولة ٤٠ طن.
// المصدر: عرض سعر ديزل رقم 2026/12/18-01 المقدَّم لشركة مرادكو (١١ وجهة)، واعتمده محمد 2026-12-22.
// الأسعار للنقلة كاملة للعربية الواحدة محمّلة من المصنع، بدون ضريبة قيمة مضافة.
// حدود الاسترشادي: −١٥٪ / +١٥٪ حوالين سعر العرض، مقرّبة لأقرب ٢٥ جنيه.
// التعريفة بتحكم الـ١١ وجهة دي بس، ولـ«فرش ٤٠ طن» بس. أي حالة تانية بترجع null ويفضل محرك التسعير زي ما هو.

const ORIGIN = 'الصالحية الجديدة';
const TRUCK = 'تريلا فرش (سطحة)';
const TONS = 40;
const SPREAD = 0.15;   // الافتراضي — REFTARIFF-SPREAD-SETTING: القيمة السارية من الإعدادات (settings.reftariff_spread)
// رقم واحد في مكان واحد: أي حساب للاسترشادي بيقرا من هنا، والشاشة بتعدّل نفس الإعداد.
function spread() {
  try {
    const D = require('./db');
    const v = Number(((D.getSettings && D.getSettings()) || {}).reftariff_spread);
    return Number.isFinite(v) && v >= 0 && v <= 1 ? v : SPREAD;
  } catch (e) { return SPREAD; }
}
const STEP = 25;
const NOTE = 'تعريفة مرادكو المعتمدة — عربية فرش ٤٠ طن، سعر النقلة كاملة بدون ضريبة';

// كل صف: الاسم الرسمي · المسافة (OSRM على الطرق الفعلية) · سعر العرض · أسماء بديلة للوجهة
// REFTARIFF-FROM-SETTINGS (قرار محمد ٢٨٤ · ٢ يناير ٢٠٢٧ — «أيوه» على تطبيق جدول ٤٠ طن من الإعداد):
//   الجدول بيتقرا من settings.reftariff_rows (مصفوفة JSON). اللي تحت **بذرة افتراضية بس** —
//   أي تعديل من الإعداد بيغلبها، والكود مابيقفلش الأرقام.
const SEED_ROWS = [
  { name: 'مسطرد', km: 107.2, price: 16675, alias: ['مسطرد', 'المسطرد'] },
  { name: 'عرابي — القاهرة', km: 113.6, price: 17325, alias: ['عرابي — القاهرة', 'عرابي القاهرة', 'عرابى القاهرة', 'عرابي'] },
  { name: 'المنصورة', km: 89.3, price: 14000, alias: ['المنصورة', 'منصورة'] },
  { name: 'المطرية', km: 103.2, price: 16000, alias: ['المطرية', 'المطرية (الدقهلية)', 'مطرية'] },
  { name: 'الزقازيق', km: 56.1, price: 11325, alias: ['الزقازيق', 'زقازيق'] },
  { name: 'البحيرة', km: 184.6, price: 23325, alias: ['البحيرة', 'البحيرة (دمنهور)', 'دمنهور'] },
  { name: 'الفيوم', km: 216.2, price: 25325, alias: ['الفيوم', 'فيوم'] },
  { name: 'المنيا', km: 368.7, price: 33325, alias: ['المنيا', 'منيا'] },
  { name: 'أسيوط', km: 489.1, price: 38000, alias: ['أسيوط', 'اسيوط'] },
  { name: 'الأقصر', km: 743.0, price: 48000, alias: ['الأقصر', 'الاقصر', 'أقصر', 'اقصر'] },
  { name: 'أسوان', km: 951.5, price: 56675, alias: ['أسوان', 'اسوان'] },
];

const ORIGIN_ALIAS = ['الصالحية الجديدة', 'الصالحية', 'صالحية', 'الصالحيه الجديده', 'الصالحيه'];
const TRUCK_ALIAS = ['تريلا فرش (سطحة)', 'تريلا فرش', 'فرش'];

// الصفوف السارية: من الإعداد لو موجودة وصالحة، وإلا البذرة. صف بلا اسم أو بلا سعر موجب بيتشال.
function rows() {
  try {
    const D = require('./db');
    const raw = (D.getSettings() || {}).reftariff_rows;
    const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (Array.isArray(o) && o.length) {
      const out = o.map((r) => ({
        name: String((r && r.name) || '').trim(),
        km: Number(r && r.km) || 0,
        price: Number(r && r.price) || 0,
        alias: Array.isArray(r && r.alias) && r.alias.length ? r.alias.map((a) => String(a)) : [String((r && r.name) || '')],
      })).filter((r) => r.name && r.price > 0);
      if (out.length) return out;
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'reftariff.js:rows' }); }
  return SEED_ROWS;
}

function norm(s) {
  return String(s == null ? '' : s).trim().toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function round25(v) { return Math.round((+v || 0) / STEP) * STEP; }

function indicative(price) {
  const p = +price || 0;
  const sp = spread();
  return { price: p, indicative_min: round25(p * (1 - sp)), indicative_max: round25(p * (1 + sp)) };
}

function matchList(list, value) {
  const v = norm(value);
  if (!v) return false;
  for (const a of list) if (norm(a) === v) return true;
  return false;
}

// بيرجّع صف التعريفة لو الطلب مطابق تمامًا: من الصالحية الجديدة · الوجهة من الـ١١ · فرش · ٤٠ طن.
// غير كده بيرجّع null — النداء بيحوّل بعدها على محرك التسعير.
function lookup(input) {
  const i = input || {};
  if (!matchList(ORIGIN_ALIAS, i.from_place)) return null;
  if (!matchList(TRUCK_ALIAS, i.truck_type)) return null;
  if (i.tons == null || String(i.tons).trim() === '') return null;
  if (+i.tons !== TONS) return null;
  const to = norm(i.to_place);
  if (!to) return null;
  for (const r of rows()) {
    if (!matchList(r.alias, i.to_place)) continue;
    const p = indicative(r.price);
    return {
      to: r.name, km: r.km, tons: TONS, truck_type: TRUCK,
      price: p.price, indicative_min: p.indicative_min, indicative_max: p.indicative_max,
      spread: spread(), cur: 'EGP', note: NOTE, tariff: true,
    };
  }
  return null;
}

// الغلاف اللي بيستخدمه transportplans.estimate: التعريفة الأول، ولو مفيش مطابقة يمشي المحرك.
function forEstimate(input, engine) {
  const hit = lookup(input);
  if (hit) return hit;
  return typeof engine === 'function' ? engine() : null;
}

module.exports = { ORIGIN, TRUCK, TONS, SPREAD, STEP, NOTE, ROWS: SEED_ROWS, SEED_ROWS, rows, lookup, indicative, forEstimate, round25, norm, spread };

