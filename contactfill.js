'use strict';
// ============================================================================
// contactfill.js — CONTACT-WHATSAPP-FROM-SETTINGS (أمر main ٣١ ديسمبر ٢٠٢٦)
//   «زرار كلّمنا على واتساب» كان مكتوب بإيد في ١١٤ ملف HTML (٣٥٨ رابط) برقم واحد ثابت.
//   الرقم/الرابط بقى في مكان واحد: settings.contact_whatsapp_url، والملفات فيها العلامة
//   __CONTACT_WHATSAPP__ اللي بتتستبدل وقت الخدمة — زي addrFill بالحرف.
//   كده تغيير الرقم من الإعدادات بيمشي على كل الصفحات مرة واحدة.
// ============================================================================
const D = require('./db');
const PLACE = '__CONTACT_WHATSAPP__';
const FALLBACK = 'mailto:info@diziel.com';

// بس روابط واتساب أو mailto — أي قيمة تانية (نص حر/جافاسكريبت) بتتحول للبريد، مش بتتحقن في الصفحة.
const OK_URL = /^(https:\/\/wa\.me\/\d{6,20}|https:\/\/api\.whatsapp\.com\/send\?phone=\d{6,20}(&[A-Za-z0-9_%&=.-]*)?|mailto:[^\s"'<>]+)$/;

function raw() {
  let v = '';
  try { v = String((D.getSettings() || {}).contact_whatsapp_url || '').trim(); } catch (e) { v = ''; }
  if (!v) { try { v = String((require('./meta').DEFAULT_SETTINGS || {}).contact_whatsapp_url || '').trim(); } catch (e) { v = ''; } }
  return v;
}
function url() { const v = raw(); return OK_URL.test(v) ? v : FALLBACK; }
function fill(html) { const s = String(html == null ? '' : html); return s.indexOf(PLACE) < 0 ? s : s.split(PLACE).join(url()); }

module.exports = { fill, url, raw, PLACE, FALLBACK, OK_URL };
