'use strict';
// ============================================================================
// docprint.js — UJ-CLOSE-03: طباعة المستندات الناقصة (POD · تصريح الدخول · سند العهدة)
//
// الموجود قبل كده: البوليصة · عرض السعر · الاتفاقية · فاتورة/مستخلص الإيجار · كشف الحساب ·
// دفتر اليومية · سداد الضريبة. الناقص كان: إثبات التسليم، تصريح الدخول، سند العهدة
// (وتقرير الحادث موجود على فرع wp-41، ونموذج المطالبة عند وكيل النشر — مش هعيدهم هنا).
//
// القواعد:
//  - طبعة واحدة موحّدة (ترويسة الشركة + بيانات + توقيعات) عشان أي مستند يطلع بنفس الشكل.
//  - قراءة فقط: الموديول مش بيكتب في أي جدول، ومش بيغيّر أي حالة.
//  - مفيش أرقام مكتوبة في الكود: اسم الشركة ورقم التواصل من إعدادات النظام.
//  - كل حقل فاضي بيطلع «—» مش «undefined»، والمستند بيقول صراحةً لو بياناته ناقصة.
// ============================================================================
const D = require('./db');
const STAFF = ['admin', 'executive', 'accountant', 'operations', 'sales'];

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dash = (v) => { const s = String(v == null ? '' : v).trim(); return s ? esc(s) : '—'; };
const money = (v) => { const n = +v; return Number.isFinite(n) ? n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'; };
const day = (v) => { const t = String(v || '').trim(); const m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[3]}/${m[2]}/${m[1]}`; const d = t && t.includes('T') ? new Date(t) : null; if (d && !Number.isNaN(d.getTime())) return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`; return t; };   // قرار محمد: dd/mm/yyyy بأرقام لاتينية

function settings() { try { return D.getSettings() || {}; } catch (e) { return {}; } }
// NO-PUBLIC-PHONE (قرار محمد ١ يناير ٢٠٢٧ عبر main): رقم الشركة على المستندات = company_phone وبس. مفيش بديل برقم الطوارئ.
function brand() { const S = settings(); return { name: S.company_name || 'ديزل', phone: S.company_phone || '', email: S.company_email || '' }; }

function page(title, subtitle, body, note) {
  const b = brand();
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — ${esc(b.name)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  *{box-sizing:border-box} body{font-family:"Cairo","Segoe UI",Tahoma,sans-serif;margin:0;padding:24px;color:#111;background:#fff}
  .doc{max-width:820px;margin:0 auto}
  header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #1B2A31;padding-bottom:10px;margin-bottom:16px}
  header .b{font-size:22px;font-weight:700;color:#1B2A31}
  header .s{font-size:12px;color:#555;margin-top:2px}
  h1{font-size:19px;margin:0 0 2px}
  .sub{color:#555;font-size:12px;margin-bottom:14px}
  table{width:100%;border-collapse:collapse;margin:10px 0 16px}
  th,td{border:1px solid #cfd6dd;padding:8px 10px;font-size:13px;text-align:right;vertical-align:top}
  th{background:#f2f5f8;width:34%;font-weight:600}
  .warn{border:2px solid #c8a24a;background:#fffaf0;padding:10px;border-radius:8px;font-size:12.5px;margin:10px 0}
  .sign{display:flex;gap:14px;margin-top:26px}
  .sign div{flex:1;border-top:1px solid #333;padding-top:6px;font-size:12px;text-align:center;color:#333}
  footer{margin-top:26px;border-top:1px solid #ddd;padding-top:8px;font-size:11px;color:#666;display:flex;justify-content:space-between}
  .no{font-size:12px;color:#555}
  @media print{ body{padding:0} .noprint{display:none} }
</style></head><body><div class="doc">
<header><div><div class="b">${esc(b.name)}</div><div class="s">${esc([b.phone, b.email].filter(Boolean).join(' · '))}</div></div>
<div class="no">${esc(subtitle || '')}</div></header>
<h1>${esc(title)}</h1>
${note ? `<div class="warn">${note}</div>` : ''}
${body}
<footer><span>${esc(b.name)} — مستند مطبوع من النظام</span><span>${esc((() => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; })())}</span></footer>
</div></body></html>`;
}

const dt = (v) => { const t = String(v || '').trim(); if (!t) return ''; const m = t.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/); if (m) return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`; return day(t); };
function rows(pairs) { return `<table>${pairs.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join('')}</table>`; }
function signatures(list) { return `<div class="sign">${list.map((x) => `<div>${esc(x)}</div>`).join('')}</div>`; }

// ---------- ١) إثبات التسليم (POD) ----------
function podHtml(op) {
  const o = op || {};
  const missing = [];
  if (!o.proof_doc_id && !o.proof_at) missing.push('مفيش إثبات تسليم مسجّل على النقلة');
  if (!o.closed_at) missing.push('النقلة لسه مش مقفولة');
  const body = rows([
    ['النقلة', dash(o.code)],
    ['العميل', dash(o.client_name || o.client)],
    ['خط السير', dash(o.route || [o.from_place, o.to_place].filter(Boolean).join(' ← '))],
    ['الشاحنة', dash(o.plate || o.truck)],
    ['السائق', dash(o.driver_name || o.driver)],
    ['تاريخ التحميل', dash(day(o.load_done_at || o.start_date))],
    ['تاريخ التسليم', dash(day(o.delivery_date || o.unload_done_at || o.closed_at))],
    ['حالة البضاعة عند التسليم', dash(o.cargo_condition_delivery)],
    ['ملاحظة حالة البضاعة', dash(o.cargo_condition_delivery_note)],
    ['مين رفع إثبات التسليم', dash(o.proof_by_role)],
    ['وقت الإثبات', dash(dt(o.proof_at))],
    ['مصدر الإثبات', dash(o.proof_source)]
  ]);
  const note = missing.length ? 'المستند ناقص: ' + missing.map(esc).join(' · ') : null;
  return page('إثبات تسليم البضاعة', 'POD — ' + String(o.code || ''), body + signatures(['المستلم', 'السائق', 'مندوب ديزل']), note);
}

// ---------- ٢) تصريح الدخول ----------
function permitHtml(p) {
  const r = p || {};
  const missing = [];
  if (!r.truck && !r.plate) missing.push('مفيش عربية محددة');
  if (!r.driver && !r.driver_name) missing.push('مفيش سائق محدد');
  const body = rows([
    ['رقم التصريح', dash(r.code)],
    ['النقلة', dash(r.op_code || r.operation)],
    ['الجهة / مكان التحميل', dash(r.site || r.place || r.from_place)],
    ['العميل', dash(r.client_name || r.client)],
    ['العربية', dash(r.plate || r.truck)],
    ['السائق', dash(r.driver_name || r.driver)],
    ['رقم رخصة العربية', dash(r.truck_license)],
    ['رقم رخصة السائق', dash(r.driver_license)],
    ['من تاريخ', dash(day(r.from_date || r.valid_from || r.date))],
    ['إلى تاريخ', dash(day(r.to_date || r.valid_to || r.expiry))],
    ['الحالة', dash(r.status_label || r.status)]
  ]);
  const note = missing.length ? 'التصريح ناقص: ' + missing.map(esc).join(' · ') : null;
  return page('تصريح دخول لجهة التحميل', 'PERMIT — ' + String(r.code || ''), body + signatures(['العميل / الجهة', 'السائق', 'ديزل']), note);
}

// ---------- ٣) سند العهدة ----------
function custodyHtml(c) {
  const r = c || {};
  const body = rows([
    ['رقم السند', dash(r.code)],
    ['التاريخ', dash(day(r.date))],
    ['النقلة', dash(r.operation)],
    ['خط السير', dash(r.route)],
    ['العميل', dash(r.client_name)],
    ['المورد', dash(r.supplier_name)],
    ['الشاحنة', dash(r.plate)],
    ['السائق', dash(r.driver_name)],
    ['المبلغ', money(r.amount) + ' ' + dash(r.cur || 'جنيه')],
    ['تُخصم من', dash(r.side)],
    ['طريقة الدفع', dash(r.method)],
    ['المستلم', dash(r.received_by)],
    ['رقم الإيصال', dash(r.doc_no)],
    ['الحالة', dash(r.state)]
  ]);
  const note = !(r.amount > 0) ? 'المبلغ غير مسجّل على السند — راجعه قبل التوقيع.' : null;
  return page('سند عهدة نقدية', 'CUSTODY — ' + String(r.code || ''), body + signatures(['المستلم (السائق)', 'المسلّم', 'الحسابات']), note);
}

// ---------- قفل الطباعة: المستند اللي بياناته ناقصة ما يتطبعش ----------
function podLock(o) {
  const r = o || {};
  if (!r.proof_doc_id && !r.proof_at) return 'مفيش إثبات تسليم مسجّل على النقلة — الطبعة مقفولة لحد ما الإثبات يترفع.';
  if (!r.closed_at) return 'النقلة لسه مش مقفولة — الطبعة مقفولة لحد الإقفال.';
  return null;
}
function lockedHtml(title, code, why) {
  return page(title, 'LOCKED — ' + code, `<div class="warn"><b>الطبعة مقفولة.</b><br>${esc(why)}</div>
<p style="font-size:13px">ده مش تحذير على مستند مطبوع — المستند نفسه مش بيتولّد. رفع الإثبات أو إقفال النقلة بيفتح الطبعة تلقائيًا.</p>`, null);
}

// ---------- التوجيه ----------
const KINDS = { pod: 'operations', permit: 'entry_permits', custody: 'custody' };

function render(kind, code) {
  const k = String(kind || '').toLowerCase();
  if (!KINDS[k]) return { ok: false, status: 404, error: 'نوع مستند غير معروف' };
  let row = null;
  if (k === 'pod') {
    row = D.getRow('operations', code); if (!row) return { ok: false, status: 404, error: 'النقلة غير موجودة' };
    // UJ-CLOSE-03 (قرار main): مستند إثبات التسليم ما يتطبعش ناقص — لو مفيش إثبات أو النقلة مش مقفولة، الطبعة مقفولة.
    const lock = podLock(row);
    if (lock) return { ok: false, status: 409, locked: true, error: lock, html: lockedHtml('إثبات تسليم البضاعة', String(code), lock) };
    return { ok: true, html: podHtml(row), title: 'إثبات تسليم — ' + code };
  }
  if (k === 'custody') { row = D.getRow('custody', code); if (!row) return { ok: false, status: 404, error: 'سند العهدة غير موجود' }; return { ok: true, html: custodyHtml(row), title: 'سند عهدة — ' + code }; }
  // تصريح الدخول: جدول خاص — القراءة متسامحة مع أسماء الأعمدة
  try {
    const rowsA = D.db.prepare('SELECT * FROM entry_permits WHERE code=?').all(String(code));
    row = rowsA && rowsA[0];
  } catch (e) { row = null; }
  if (!row) return { ok: false, status: 404, error: 'التصريح غير موجود' };
  return { ok: true, html: permitHtml(row), title: 'تصريح دخول — ' + code };
}

async function route({ req, res, p, method, u, send, bad, forbid }) {
  if (p[0] !== 'print') return false;
  if (!u || !STAFF.includes(u.role)) throw forbid('الطباعة للموظفين');
  if (method !== 'GET') throw bad('الطباعة GET فقط');
  const out = render(p[1], decodeURIComponent(p[2] || ''));
  if (!out.ok) { res.writeHead(out.status || 400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(out.html || ('<p dir="rtl" style="font-family:sans-serif">' + esc(out.error) + '</p>')); return true; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(out.html);
  return true;
}

module.exports = { route, render, podHtml, permitHtml, custodyHtml, podLock, lockedHtml, KINDS };
