'use strict';
// DEF-239 (٣١ ديسمبر ٢٠٢٦): قالب طباعة «محضر / بلاغ» — ورق بيتسلّم لجهة رسمية (شرطة/نيابة/مؤمن).
// المصدر الوحيد للبيانات هو incidentscen.view(code) — مفيش حساب ولا نسخة تانية من الأرقام.
// عربي، بترويسة الشركة، وطباعة نضيفة (A4، بلا أزرار).
const D = require('./db');
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// DEF-239: الورق بيتسلّم لجهة رسمية — التاريخ بالعربي (٣١/١٢/٢٠٢٦) مش ISO
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const arDigits = (s) => String(s == null ? '' : s).replace(/[0-9]/g, (d) => AR_DIGITS[+d]);
const arDate = (v) => { const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? arDigits(m[3] + '/' + m[2] + '/' + m[1]) : arDigits(String(v || '')); };
const row = (k, v) => (String(v == null ? '' : v).trim() === '' ? '' : `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`);

function printHtml(code) {
  const v = require('./incidentscen').view(code);
  const S = (() => { try { return D.getSettings() || {}; } catch (e) { return {}; } })();
  const company = S.company_name || S.brand_name || 'ديزل';
  const d = v.data || {};
  // نوع الواقعة بالعربي: مفتاح داخلي (DEATH/DETENTION…) مايتطبعش على ورق رسمي
  const T = (require('./incidentscen').T) || {};
  const kind = (v.scenario && (v.scenario.ar || v.scenario.screen_ar)) || T[v.type] || v.type || '';
  const truck = v.truck || {};
  const body = [
    row('رقم المحضر', d.police_no),
    row('الجهة', d.authority),
    row('التاريخ', arDate(v.date)),
    row('نوع الواقعة', kind),
    row('عنوان الواقعة', v.title),
    row('النقلة', v.operation),
    row('العربية', [truck.plate, truck.type].filter(Boolean).join(' · ')),
    row('المطالبة', v.claim),
    row('صور كمراجع', v.photos ? v.photos + ' صورة مرفقة بالسجل' : ''),
    row('حالة الاستكمال', v.complete === true ? 'مكتمل' : (v.complete === false ? 'ناقص: ' + (v.missing || []).join(' · ') : ''))
  ].join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>محضر / بلاغ — ${esc(v.code)}</title>
<style>
  body{font:14px/1.8 "Segoe UI",Tahoma,Arial,sans-serif;color:#111;margin:0;padding:24px}
  .head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111;padding-bottom:10px;margin-bottom:16px}
  .head b{font-size:18px} .head span{color:#555;font-size:12px}
  h1{font-size:17px;margin:0 0 12px}
  table{width:100%;border-collapse:collapse}
  th,td{border:1px solid #999;padding:7px 9px;text-align:right;vertical-align:top}
  th{width:28%;background:#f2f2f2;font-weight:600}
  .sign{display:flex;gap:40px;margin-top:34px}
  .sign div{flex:1;border-top:1px solid #111;padding-top:6px;font-size:12px;color:#333}
  .foot{margin-top:18px;font-size:11px;color:#666}
  @media print{ body{padding:0} .noprint{display:none} }
</style></head><body>
<div class="head"><div><b>${esc(company)}</b><br><span>${esc(S.company_address || '')}</span></div>
<div><span>${esc(v.date ? arDate(v.date) : '')}</span></div></div>
<h1>محضر / بلاغ واقعة</h1>
<table>${body}</table>
<div class="sign"><div>توقيع المسؤول</div><div>توقيع الطرف الأول</div><div>توقيع الطرف الثاني</div></div>
<div class="foot">صدر من نظام ${esc(company)} — سجل ${esc(v.code)}${v.saved_at ? ' · آخر تحديث ' + esc(arDate(v.saved_at)) : ''}</div>
</body></html>`;
}

module.exports = { printHtml };
