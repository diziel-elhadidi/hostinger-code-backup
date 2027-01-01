'use strict';
// ============================================================================
// truckroutes.js — قيود نوع الشاحنة على الوجهة (قرار محمد ١ يناير ٢٠٢٧)
// كلامه بالحرف: «تسعير الجرار زي التريلا بس فيه اماكن بتمنعه منها السودان والخليج».
//
// القاعدة كلها هنا — مكان واحد. ممنوع `if (country === 'السودان')` مبعتر في pricing.js
// أو أي ملف تاني. أي ملف محتاج القيد بيستدعي الدالة من هنا.
//
// ملاحظات التنفيذ:
//  • الوجهة بتتحدد بالترتيب: الإحداثيات (geo-guard.countryAt ⇒ ISO) الأول، وبعدها النص
//    الحر `offers.country` عن طريق خريطة الدول اللي في i18n (مش خريطة تانية).
//    السبب: `offers.country` نص حر من العميل — «السودan» بحروف لاتينية أو «سودان» من غير «ال»
//    كانت هتفوّت القيد. الإحداثيات مصدر محسوب مش مكتوب.
//  • مفيش وجهة معروفة ⇒ القيد بيتخطى (مش بيقفل) — بس بيرجّع skipped بسبب واضح عشان يبان
//    في اللوج/الرد إن القيد عدّى لعدم معرفة الوجهة، مش لأنه اتفحص وعدّى.
//  • جنوب السودان (SS) **مش** السودان (SD): محمد قال «السودان»، وجنوب السودان مسموح.
//    ده افتراضي معلَّم هنا ومستني تأكيد (parent ١ يناير ٢٠٢٧).
//  • القيد على الإنشاء والتعديل بس — قراءة/عرض النقلات القديمة ما بتتلمسش.
// ============================================================================

// الجرار: السودان + دول الخليج الستة. مفاتيح بـISO من geo-guard/i18n.
const RESTRICTED = {
  jarar: ['SD', 'SA', 'AE', 'KW', 'QA', 'BH', 'OM'],
};

// أسماء الجرار قبل ما كود `jarar` يدخل typecode (وكيل الشاشات بيضيفه).
// بعد ما يدخل، codeOf('جرار') هيرجّع 'jarar' واللجوء ده مالوش لزمة بس مش بيضر.
const CODE_ALIASES = {
  jarar: ['jarar', 'جرار'],
};

function norm(s) {
  return String(s == null ? '' : s)
    .replace(/[\u064B-\u0652\u0670]/g, '')   // تشكيل
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ').trim().toLowerCase();
}

// كود النوع: من typecode الأول، وبعدين الأسماء البديلة
function truckCode(truck) {
  const v = String(truck == null ? '' : truck).trim();
  if (!v) return null;
  try { const c = require('./typecode').codeOf(v); if (c) return c; } catch (e) { /* typecode مش مقروء ⇒ نكمل بالبدائل */ }
  const n = norm(v);
  for (const code of Object.keys(CODE_ALIASES)) {
    if (CODE_ALIASES[code].some((a) => norm(a) === n)) return code;
  }
  return null;
}

// خريطة اسم الدولة (عربي/إنجليزي) ⇒ ISO من i18n — مصدر واحد، مفيش خريطة تانية
let _isoByText = null;
function isoByText() {
  if (_isoByText) return _isoByText;
  const m = new Map();
  try {
    const C = (require('./i18n').T || {}).countries || {};
    for (const name of Object.keys(C)) {
      const pair = C[name] || [];
      const iso = String(pair[0] || '').toUpperCase();
      if (!iso) continue;
      m.set(norm(name), iso);
      if (pair[1]) m.set(norm(pair[1]), iso);
    }
  } catch (e) { /* i18n مش مقروء ⇒ مفيش مطابقة نصية، الإحداثيات لسه شغالة */ }
  _isoByText = m;
  return m;
}

function isoFromText(txt) {
  const n = norm(txt);
  if (!n) return null;
  const m = isoByText();
  if (m.has(n)) return m.get(n);
  // «سودان» من غير «ال»
  const bare = n.replace(/^ال/, '');
  for (const k of m.keys()) if (k.replace(/^ال/, '') === bare) return m.get(k);
  return null;
}

// الوجهة: { iso, src, confident }
//   src: 'geo' | 'text' | 'none'
function destCountry(offer) {
  const o = offer || {};
  const lat = Number(o.to_lat), lng = Number(o.to_lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    try {
      const c = require('./geo-guard').countryAt(lat, lng);
      if (c && c.iso) return { iso: String(c.iso).toUpperCase(), src: 'geo', confident: true };
    } catch (e) { /* geo-guard مش مقروء ⇒ نكمل بالنص */ }
  }
  const txt = o.country || o.to_country || o.dest_country || '';
  const iso = isoFromText(txt);
  if (iso) return { iso, src: 'text', confident: true };
  return { iso: null, src: 'none', confident: false };
}

// هل النوع ممنوع على الدولة دي؟
function isRestricted(truck, iso) {
  const code = truckCode(truck);
  if (!code || !iso) return false;
  const list = RESTRICTED[code];
  if (!Array.isArray(list) || !list.length) return false;
  return list.indexOf(String(iso).toUpperCase()) >= 0;
}

// الفحص الرئيسي — مش بيرمي بنفسه: بيرجّع قرار، والمنادي بيترجمه لخطأ 400 بالرسالة.
//   { ok, blocked, skipped, iso, src, code, truck }
function checkDest(truck, offer) {
  const t = String(truck == null ? '' : truck).trim();
  const code = truckCode(t);
  if (!code) return { ok: true, blocked: false, skipped: 'no_truck_code', truck: t, code: null };
  if (!RESTRICTED[code]) return { ok: true, blocked: false, skipped: 'no_restriction', truck: t, code };
  const d = destCountry(offer);
  if (!d.confident) return { ok: true, blocked: false, skipped: 'unknown_dest', truck: t, code, iso: null, src: d.src };
  if (isRestricted(t, d.iso)) return { ok: false, blocked: true, skipped: null, truck: t, code, iso: d.iso, src: d.src };
  return { ok: true, blocked: false, skipped: null, truck: t, code, iso: d.iso, src: d.src };
}

function message(truck, iso) {
  return 'نوع النقل «' + String(truck || '') + '» مش متاح على الوجهة دي (الدولة: ' + String(iso || '') +
    ') — اختار تريلا. الجرار مسموح جوّه مصر وليبيا وباقي الوجهات، وممنوع على السودان ودول الخليج.';
}

// بوابة ترمي 400 برسالة واضحة — بنمرّر `bad` زي clienttrucktypes عشان نفس شكل الخطأ.
function assertTruckAllowedOnDest(truck, offer, bad) {
  const r = checkDest(truck, offer);
  if (r.ok) return r;
  const err = message(r.truck, r.iso);
  if (typeof bad === 'function') throw bad(err);
  const e = new Error(err); e.status = 400; e.code = 'TRUCK_DEST_RESTRICTED';
  throw e;
}

module.exports = {
  RESTRICTED, CODE_ALIASES, truckCode, destCountry, isoFromText, isRestricted,
  checkDest, assertTruckAllowedOnDest, message,
};
