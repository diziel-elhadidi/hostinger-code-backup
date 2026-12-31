'use strict';
// trucktype.js — نوع الشاحنة على العرض لازم يكون نوع معروف (قرار main ٢٢ ديسمبر ٢٠٢٦)
// قبل: الحقل t:'text' في meta، فتحقق القوايم العام (اللي بيمشي على select) ماكانش بيشتغل عليه —
// أي نص بيعدي، ونوع مش معروف بيرجّع capacityTon = null فالتسعير يرفض بعدين برسالة مش واضحة.
// القرار: `trailer` («تريلا» بنوع جسم مش مسجّل) **قيمة صحيحة** — لأن الحمل محسوب صح (٣٠ طن)
// والمعامل مش موجود، ورفضها بيمنع تعديل ١٦٠ عرض بلا مقابل. وأي نص تاني = رفض برسالة تسمّي القيم.
const TC = require('./typecode');

function allowedCodes() { return Object.keys(TC.LABELS); }
function allowedLabels() { return allowedCodes().map((c) => TC.LABELS[c]); }

// بيرجّع { ok, why, code, canonical, message } — فاضي مسموح (مش محدد)
function check(value) {
  const v = String(value == null ? '' : value).trim();
  const out = { ok: true, why: null, value: v, code: null, canonical: null, message: null };
  if (!v) { out.why = 'EMPTY'; return out; }
  const code = TC.codeOf(v);
  if (code) { out.code = code; out.canonical = TC.LABELS[code]; return out; }
  out.ok = false; out.why = 'NOT_A_TYPE';
  out.message = 'نوع الشاحنة «' + v + '» مش نوع معروف. الأنواع المسموحة: ' + allowedLabels().join(' · ') +
    '. لو الجسم مش محدد، اكتب «تريلا» — بتتسجل كـtrailer بحمل ٣٠ طن.';
  return out;
}

// ٣١ ديسمبر ٢٠٢٦ (قرار محمد عبر main): **مفيش نوع اسمه فاضي.**
//   النوع إجباري عند التسجيل (عربية ومقطورة). القديم بيتحول لتحذير مسجّل، والجديد بيترفض.
const TYPE_REQUIRED_FROM = '2026-12-31';
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد ١٧ ديسمبر — «مش قلاب»): القايمة المتاحة **للتسجيل الجديد** بالحرف:
//   جامبو · مبردة · ستائر · جوانب · مسطح · كونتر صب · لوبيد.
// الموجود المتسجل بيه «قلاب» يفضل صالح، وتعديله مايطلبش تغيير نوعه — القايمة دي للتسجيل بس.
const REGISTERABLE_CODES = ['jumbo', 'reefer', 'curtain', 'box', 'flatbed', 'container', 'lowbed'];
function needsType(createdAt) {
  const c = String(createdAt || '').slice(0, 10);
  if (!c) return false;                 // سجل قديم بلا تاريخ = مش مطالَب
  return c >= TYPE_REQUIRED_FROM;
}
function checkRequired(value, createdAt) {
  const r = check(value);
  // ٣١ ديسمبر ٢٠٢٦: «قلاب» اتشال من التسجيل الجديد — لكنه يفضل صالح على السجلات الموجودة
  // (وده اللي check() لوحده بيعمله). القرار بيتطبق على التسجيل بس.
  if (r.ok && r.why !== 'EMPTY' && needsType(createdAt) && r.code && REGISTERABLE_CODES.indexOf(r.code) < 0) {
    return Object.assign({}, r, { ok: false, why: 'NOT_REGISTERABLE', code: 'TRUCK_TYPE_NOT_REGISTERABLE',
      message: 'النوع «' + r.canonical + '» مش في قايمة التسجيل. الأنواع المتاحة: ' + REGISTERABLE_CODES.map((c) => TC.LABELS[c]).join(' · ') });
  }
  if (r.ok && r.why !== 'EMPTY') return r;
  // قيمة موجودة بس مش نوع معروف ⇒ عيب نص، مش نقص — بيرجع بكوده زي ما هو.
  if (!r.ok && r.why !== 'EMPTY') return r;
  if (!needsType(createdAt)) return Object.assign({}, r, { legacy: true });
  const out = Object.assign({}, r, { ok: false, why: 'EMPTY', code: 'TRUCK_TYPE_REQUIRED' });
  out.message = 'نوع الشاحنة/المقطورة مطلوب — مفيش نوع اسمه فاضي. الأنواع: ' + REGISTERABLE_CODES.map((c) => TC.LABELS[c]).join(' · ');
  return out;
}
function assertRequired(value, createdAt) {
  const r = checkRequired(value, createdAt);
  if (r.ok) return r;
  const e = new Error(r.message);
  e.status = 400; e.code = r.code || 'TRUCK_TYPE_INVALID';
  if (r.legacy) { try { require('./db').audit('system', 'truck_type_missing_legacy', '', { value: String(value || '') }); } catch (x) { } }
  throw e;
}

function assert(value) {
  const r = check(value);
  if (r.ok) return r;
  const e = new Error(r.message);
  e.status = 400; e.code = 'TRUCK_TYPE_INVALID'; e.check = r;
  throw e;
}

module.exports = { check, assert, allowedCodes, allowedLabels, checkRequired, assertRequired, needsType, TYPE_REQUIRED_FROM, REGISTERABLE_CODES };
