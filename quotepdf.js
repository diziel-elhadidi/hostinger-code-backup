'use strict';
// quotepdf.js — بند ١٨١: عرض السعر للعميل بترقيم وPDF.
// الترقيم كان مبني (salesquotes.nextNo)، والناقص كان **مخرج PDF** للعرض. هنا المخرج:
// صفحة طباعة A4 مقاس واحد (HTML + @page) بتتحوّل PDF من المتصفح «طباعة → حفظ كـPDF» —
// بدون مكتبة PDF على السيرفر، وبنفس أرقام العرض المسجّلة في sales_quotes.
// الصلاحية: الموظف المختص أو عميل العرض نفسه. أي حد تاني 403.
const D = require('./db');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// عزل الأرقام والنِسب داخل النص العربي (٥٠٪ كانت بتطلع ٠٪ في الطباعة بسبب اتجاه النص)
const bidi = (s) => String(s == null ? '' : s).replace(/([0-9\u0660-\u0669][0-9\u0660-\u0669.,\u066B\u066C%\u066A]*)/g, '\u2066$1\u2069');
const N = (x) => (x == null || x === '' ? 0 : Number(x) || 0);
const money = (n, cur) => (n == null || !isFinite(Number(n)) ? '—' : (Math.round(Number(n) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + (cur || 'ج.م'));

const STAFF = ['admin', 'executive', 'sales_mgr', 'sales', 'acc_mgr', 'accountant', 'fin_mgr'];

function getQuote(no) {
  let q = null;
  try { q = D.db.prepare('SELECT * FROM sales_quotes WHERE no=?').get(String(no || '')); } catch (e) { q = null; }
  if (!q) { try { q = D.db.prepare('SELECT * FROM sales_quotes WHERE code=?').get(String(no || '')); } catch (e) { q = null; } }
  return q;
}
function lines(q) {
  let ls = [];
  try { ls = typeof q.lines === 'string' ? JSON.parse(q.lines) : (q.lines || []); } catch (e) { ls = []; }
  return Array.isArray(ls) ? ls : [];
}

function html(q, opts) {
  const o = opts || {};
  const L = lines(q);
  const cur = o.currency || 'ج.م';
  const total = L.reduce((s, x) => s + N(x.amount != null ? x.amount : N(x.qty || 1) * N(x.price)), 0);
  const rows = L.map((x, i) => `<tr><td class="c">${i + 1}</td><td>${esc(x.desc || x.name || '')}</td><td class="c">${esc(x.qty == null ? '' : x.qty)}</td><td class="l">${esc(x.unit || '')}</td><td class="l">${money(x.price, cur)}</td><td class="l">${money(x.amount != null ? x.amount : N(x.qty || 1) * N(x.price), cur)}</td></tr>`).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>عرض سعر ${esc(q.no || q.code)}</title>
<style>
@page { size: A4; margin: 14mm 12mm; }
* { box-sizing: border-box; }
body { font-family: "Segoe UI", Tahoma, Arial, sans-serif; color: #111; font-size: 12px; margin: 0; }
.head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0b3d2e; padding-bottom: 8px; margin-bottom: 10px; }
.brand { font-size: 20px; font-weight: 700; color: #0b3d2e; }
.meta { text-align: left; font-size: 11px; line-height: 1.6; }
.meta b { color: #0b3d2e; }
h1 { font-size: 15px; margin: 10px 0 6px; }
.to { margin: 6px 0 10px; line-height: 1.7; }
table { width: 100%; border-collapse: collapse; margin-top: 6px; }
th, td { border: 1px solid #cfd8d3; padding: 6px 8px; vertical-align: top; }
th { background: #eef4f1; font-weight: 700; }
td.c { text-align: center; } td.l { text-align: left; direction: ltr; }
tfoot td { font-weight: 700; background: #f7faf8; }
.terms { margin-top: 12px; font-size: 11px; line-height: 1.8; white-space: pre-wrap; }
.sign { margin-top: 26px; display: flex; justify-content: space-between; font-size: 11px; }
.sign div { width: 45%; border-top: 1px solid #333; padding-top: 6px; text-align: center; }
.noprint { margin: 10px 0; }
@media print { .noprint { display: none !important; } }
</style></head><body>
<div class="noprint"><button onclick="window.print()">طباعة / حفظ كـ PDF</button></div>
<div class="head"><div><div class="brand">ديزل</div><div>وسيط شحن بري — نقل وتشغيل شاحنات</div></div>
<div class="meta"><div><b>عرض سعر رقم:</b> ${esc(q.no || q.code)}</div><div><b>التاريخ:</b> ${esc(q.date || '')}</div><div><b>الصلاحية:</b> ${esc(q.validity == null ? '' : q.validity + ' يوم')}</div></div></div>
<h1>${esc(q.subtitle || 'عرض سعر نقل')}</h1>
<div class="to"><div><b>السيد/السادة:</b> ${esc(q.client_name || '')}</div>${q.attn ? `<div><b>عناية:</b> ${esc(q.attn)}</div>` : ''}${q.lead_text ? `<div>${esc(bidi(q.lead_text))}</div>` : ''}</div>
<table><thead><tr><th style="width:34px">#</th><th>البند</th><th style="width:60px">الكمية</th><th style="width:70px">الوحدة</th><th style="width:110px">السعر</th><th style="width:120px">الإجمالي</th></tr></thead>
<tbody>${rows || '<tr><td colspan="6" class="c">لا توجد بنود</td></tr>'}</tbody>
<tfoot><tr><td colspan="5" class="c">الإجمالي</td><td class="l">${money(total, cur)}</td></tr></tfoot></table>
${q.terms ? `<div class="terms">${esc(bidi(q.terms))}</div>` : ''}
${q.letter ? `<div class="terms">${esc(bidi(q.letter))}</div>` : ''}
<div class="sign"><div>توقيع العميل / الموافقة</div><div>عن ديزل</div></div>
</body></html>`;
}

async function route({ req, res, p, method, u, send, forbid, bad, nf }) {
  // /api/quotes/:no/print
  if (p[0] !== 'quotes' || !p[1] || p[2] !== 'print' || method !== 'GET') return false;
  const q = getQuote(decodeURIComponent(p[1]));
  if (!q) throw nf('عرض السعر غير موجود');
  const role = String((u && u.role) || '');
  const isStaff = STAFF.includes(role);
  const isClient = !!(q.client && u && String(u.party || '') === String(q.client));
  if (!isStaff && !isClient) throw forbid('مخرج العرض لموظف المبيعات أو عميل العرض نفسه.');
  const H = html(q, { currency: 'ج.م' });
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  res.end(H);
  return true;
}

module.exports = { getQuote, lines, html, route };
