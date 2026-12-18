'use strict';
// ============================================================================
// dzday.js — يوم التشغيل بتوقيت القاهرة (Africa/Cairo) من مصدر واحد
//   ليه: كان فيه ٣ طرق مختلفة لتعريف «النهاردة» في السيرفر:
//     1) new Date().toISOString().slice(0,10)        → يوم UTC (بيقلب الساعة ٢ أو ٣ الفجر بتوقيت القاهرة)
//     2) new Date(d - d.getTimezoneOffset()*60000)   → يوم السيرفر (Hostinger UTC = نفس المشكلة)
//     3) Date.now() + 2*3600e3                       → +٢ ثابتة (غلط في التوقيت الصيفي المصري)
//   النتيجة: «طلبات النهاردة» و«متأخر» ورخص السواقين وميعاد التحميل بتتحسب يوم غلط
//   من ١٢ بالليل لـ٢/٣ الفجر، وأيام بتتكرر أو بتضيع مرتين في السنة.
//   الحل: Intl بتوقيت القاهرة — بيتعامل مع التوقيت الصيفي لوحده.
// ============================================================================
const TZ = 'Africa/Cairo';
let _fmt = null;
try { _fmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) { _fmt = null; }

// يوم القاهرة لِلحظة معيّنة (افتراضيًا دلوقتي) — YYYY-MM-DD
function today(when) {
  const d = when === undefined || when === null ? new Date() : new Date(when);
  if (isNaN(d.getTime())) return null;
  if (_fmt) { try { return _fmt.format(d); } catch (e) { /* fallthrough */ } }
  return new Date(d.getTime() + 2 * 3600e3).toISOString().slice(0, 10);   // احتياطي: +٢ (من غير توقيت صيفي)
}

// جمع/طرح أيام على تاريخ YYYY-MM-DD — على أساس UTC عشان مفيش تحويل توقيت في النص
function addDays(iso, n) {
  const t = Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z');
  if (isNaN(t)) return null;
  return new Date(t + Number(n || 0) * 86400000).toISOString().slice(0, 10);
}

// أول ١٠ حروف من أي تاريخ/طابع زمني — YYYY-MM-DD
function dayOf(v) { return v === null || v === undefined || v === '' ? null : String(v).slice(0, 10); }

module.exports = { TZ, today, addDays, dayOf };
