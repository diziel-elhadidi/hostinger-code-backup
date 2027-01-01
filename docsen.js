'use strict';
// ============================================================================
// docsen.js — UJ-I18N-7 (2026-12-20): نسخة إنجليزية للمستند.
// المشكلة: المستندات (بوليصة، إيصال/فاتورة، كشف حساب) بتتطبع عربي بس — العميل الأجنبي
//   أو الشريك اللي مش بيقرا عربي مش عنده نسخة.
// الحل: مولّد مستند إنجليزي من نفس البيانات (مش نسخة تانية من الأرقام): عناوين إنجليزي،
//   اتجاه LTR، والتواريخ dd/mm/yyyy، والأرقام لاتينية. أسماء الأطراف والأماكن تفضل كما هي
//   (بيانات مش تسميات) — الترجمة للتسميات بس.
//   GET /api/docs-en/:kind/:code      kind = waybill | invoice | statement
//   بيرجّع { kind, code, lang:'en', html }
// ============================================================================
const D = require('./db');
const K = require('./compute');
const IL = require('./i18nlists');
// قيمة enum تتطبع بالإنجليزي في المستند الإنجليزي (قاعدة: صفر كود/تسمية داخلية في المستند)
const en = (list, v) => { try { const p = IL.labelOf(list, v); return p ? p.en : (v == null ? '—' : String(v)); } catch (e) { return v == null ? '—' : String(v); } };

const kindOf = { waybill: 'بوليصة شحن', invoice: 'فاتورة/إيصال', statement: 'كشف حساب' };
const L = {
  waybill: 'WAYBILL', invoice: 'INVOICE / RECEIPT', statement: 'STATEMENT OF ACCOUNT',
  issued: 'Issue date', trip: 'Trip', status: 'Status', client: 'Client', supplier: 'Supplier',
  truck: 'Truck', driver: 'Driver', from: 'From', to: 'To', cargo: 'Cargo', tons: 'Tons',
  price: 'Price', currency: 'Currency', vat: 'VAT', total: 'Total', paid: 'Paid', remaining: 'Remaining',
  no: 'No.', date: 'Date', type: 'Type', amount: 'Amount', reference: 'Reference',
  company: 'Company', tax_id: 'Tax ID', commercial_register: 'Commercial register', phone: 'Phone',
  address: 'Address', period: 'Period', all_amounts: 'All amounts in', none: 'None', note: 'Notes',
  generated: 'Generated', page: 'Document', signature: 'Signature',
};
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };

// dd/mm/yyyy بأرقام لاتينية
function dmy(v) {
  const s = String(v || '').slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? m[3] + '/' + m[2] + '/' + m[1] : (s || '—');
}
function money(n, cur) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  const s = v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (cur ? cur + ' ' : '') + s;
}
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const txt = (s) => (s == null || String(s).trim() === '' ? '—' : String(s).trim());

function settings() { try { return D.getSettings() || {}; } catch (e) { return {}; } }
function one(sql, ...a) { try { return D.db.prepare(sql).get(...a) || null; } catch (e) { return null; } }
function many(sql, ...a) { try { return D.db.prepare(sql).all(...a); } catch (e) { return []; } }

// بيانات المستند: النقلة + عرضها (العميل والمسار والحمولة) + الطرف
function dataOf(code) {
  const op = one('SELECT * FROM operations WHERE 1=1' + D.noTest('operations') + ' AND  code=?', String(code || ''));
  if (!op) throw nf('النقلة ' + code + ' غير موجودة');
  const of = op.offer ? one('SELECT * FROM offers WHERE 1=1' + D.noTest('offers') + ' AND  code=?', String(op.offer)) : null;
  const clientCode = (of && of.client) || op.client || null;
  const client = clientCode ? one('SELECT * FROM parties WHERE 1=1' + D.noTest('parties') + ' AND  code=?', String(clientCode)) : null;
  const truck = op.truck ? one('SELECT * FROM trucks WHERE 1=1' + D.noTest('trucks') + ' AND  code=?', String(op.truck)) : null;
  const driver = op.driver ? one('SELECT * FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND  code=?', String(op.driver)) : null;
  return { op, of, client, truck, driver, cur: (of && of.currency) || op.c_cur || 'EGP' };
}

function head(title, sub) {
  const S = settings();
  const company = S.company_name || S.brand_name || 'Diziel';
  return `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><title>${esc(title)} — ${esc(sub || '')}</title>
<style>body{font-family:system-ui,Arial,sans-serif;margin:28px;color:#111}table{border-collapse:collapse;width:100%;margin:14px 0}
td,th{border:1px solid #ccc;padding:6px 8px;text-align:left;font-size:14px}th{background:#f3f4f6}h1{font-size:20px;margin:0 0 4px}
.muted{color:#666;font-size:12px}.kv{display:grid;grid-template-columns:180px 1fr;gap:4px 12px;font-size:14px}</style></head><body>
<div><h1>${esc(company)} — ${esc(title)}</h1><div class="muted">${esc(L.generated)}: ${dmy(K.todayISO())}</div></div>
<div class="muted">${[String(S.company_address || '').trim(), S.company_phone ? esc(L.phone) + ': ' + esc(S.company_phone) : '', S.company_tax_id ? esc(L.tax_id) + ': ' + esc(S.company_tax_id) : ''].filter(Boolean).join(' · ')}</div>`;   // PROD-ADDRESS-PHONE-DATA
}

function waybill(code) {
  const d = dataOf(code); const S = settings();
  const rows = [
    [L.trip, d.op.code], [L.issued, dmy(d.op.date || d.op.start_date)], [L.status, en('op_status', d.op.status)],
    [L.client, txt(d.client && d.client.name)], [L.supplier, txt(d.of && d.of.supplier)],
    [L.truck, txt(d.op.truck)], [L.driver, txt(d.driver && d.driver.name)],
    [L.from, txt(d.of && d.of.from_place)], [L.to, txt(d.of && d.of.to_place)],
    [L.cargo, txt(d.of && d.of.cargo)], [L.tons, txt(d.of && d.of.tons)],
    [L.price, money(d.op.client_price != null ? d.op.client_price : (d.of && d.of.price), d.cur)],
  ];
  return head(L.waybill, d.op.code) + '<h2 style="font-size:15px">' + esc(L.page) + '</h2><div class="kv">' +
    rows.map(([k, v]) => '<div><b>' + esc(k) + '</b></div><div>' + esc(v) + '</div>').join('') + '</div>' +
    '<p class="muted">' + esc(String(S.waybill_terms_en || '').replace(/^Liability for the cargo\s*\n+/, '')) + '</p>' +   // 2026-12-25 (أمر-٢٧٢): فلتر سقف العمولة اتشال من مسار الطباعة — النص الإنجليزي بيتطبع بالحرف
    '<table><tr><th>' + esc(L.signature) + ' — ' + esc(L.company) + '</th><th>' + esc(L.signature) + ' — ' + esc(L.client) + '</th></tr><tr><td style="height:60px"></td><td></td></tr></table></body></html>';
}

function invoice(code) {
  const d = dataOf(code); const S = settings();
  const net = Number(d.op.client_price != null ? d.op.client_price : (d.of && d.of.price)) || 0;
  // إعداد فاضي/غلط ⇒ الافتراضي الرسمي، مش صفر (كان بيسقط لصفر بصمت)
  const _vr = Number(S.vat_rate);
  const vatRate = (Number.isFinite(_vr) && _vr > 0 && _vr <= 1) ? _vr : require('./ratedefaults').DEFAULT_VAT_RATE;
  const vat = Math.round(net * vatRate * 100) / 100;
  const total = Math.round((net + vat) * 100) / 100;
  const paid = many('SELECT * FROM ledger WHERE 1=1' + D.noTest('ledger') + ' AND  operation=? AND party=?', d.op.code, (d.client && d.client.code) || '')
    .filter((r) => String(r.type || '').includes('تحصيل') && !r.merged).reduce((s, r) => s + (Number(r.net) || 0), 0);
  const paidR = Math.round(paid * 100) / 100;
  const rows = [
    [L.no, d.op.code], [L.date, dmy(d.op.date || d.op.start_date)], [L.client, txt(d.client && d.client.name)],
    [L.from, txt(d.of && d.of.from_place)], [L.to, txt(d.of && d.of.to_place)], [L.cargo, txt(d.of && d.of.cargo)],
  ];
  return head(L.invoice, d.op.code) + '<div class="kv">' + rows.map(([k, v]) => '<div><b>' + esc(k) + '</b></div><div>' + esc(v) + '</div>').join('') + '</div>' +
    '<table><tr><th>' + esc(L.type) + '</th><th>' + esc(L.amount) + '</th></tr>' +
    '<tr><td>' + esc(L.price) + '</td><td>' + money(net, d.cur) + '</td></tr>' +
    '<tr><td>' + esc(L.vat) + ' (' + (vatRate * 100).toFixed(2) + '%)</td><td>' + money(vat, d.cur) + '</td></tr>' +
    '<tr><th>' + esc(L.total) + '</th><th>' + money(total, d.cur) + '</th></tr>' +
    '<tr><td>' + esc(L.paid) + '</td><td>' + money(paidR, d.cur) + '</td></tr>' +
    '<tr><td>' + esc(L.remaining) + '</td><td>' + money(Math.round((total - paidR) * 100) / 100, d.cur) + '</td></tr></table>' +
    '<p class="muted">' + esc(L.all_amounts) + ': ' + esc(d.cur) + '</p></body></html>';
}

function statement(clientCode, q) {
  const o = q || {};
  const party = one('SELECT * FROM parties WHERE 1=1' + D.noTest('parties') + ' AND  code=?', String(clientCode || ''));
  if (!party) throw nf('الطرف ' + clientCode + ' غير موجود');
  const from = String(o.from || '').slice(0, 10), to = String(o.to || '').slice(0, 10);
  const rows = many('SELECT * FROM ledger WHERE 1=1' + D.noTest('ledger') + ' AND  party=?', party.code).filter((r) => {
    if (r.merged) return false;
    const d = String(r.date || '').slice(0, 10);
    return (!from || d >= from) && (!to || d <= to);
  }).sort((a, b) => String(a.date).localeCompare(String(b.date)) || (a.id - b.id));
  let bal = 0;
  const body = rows.map((r, i) => {
    const amt = Number(r.net) || 0; bal = Math.round((bal + amt) * 100) / 100;
    const cur = r.cur || r.currency || 'EGP';
    return '<tr><td>' + (i + 1) + '</td><td>' + dmy(r.date) + '</td><td>' + esc(txt(r.type)) + '</td><td>' + esc(txt(r.operation)) + '</td><td>' + money(amt, cur) + '</td><td>' + money(bal, cur) + '</td></tr>';
  }).join('');
  return head(L.statement, party.name) + '<div class="kv"><div><b>' + esc(L.client) + '</b></div><div>' + esc(txt(party.name)) + '</div>' +
    '<div><b>' + esc(L.period) + '</b></div><div>' + esc(dmy(from) + ' — ' + dmy(to)) + '</div></div>' +
    '<table><tr><th>' + esc(L.no) + '</th><th>' + esc(L.date) + '</th><th>' + esc(L.type) + '</th><th>' + esc(L.reference) + '</th><th>' + esc(L.amount) + '</th><th>' + esc(L.total) + '</th></tr>' +
    (body || '<tr><td colspan="6">' + esc(L.none) + '</td></tr>') + '</table></body></html>';
}

function build(kind, code, q) {
  if (!kindOf[kind]) throw err('نوع مستند غير معروف: ' + kind + ' — المتاح: ' + Object.keys(kindOf).join(' · '));
  if (!code) throw err('اكتب كود المستند');
  const html = kind === 'waybill' ? waybill(code) : kind === 'invoice' ? invoice(code) : statement(code, q);
  return { kind, code: String(code), lang: 'en', title: L[kind], html };
}

async function route(ctx) {
  const { p, method, u, send } = ctx;
  if (!p || p[0] !== 'docs-en') return false;
  if (method !== 'GET') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  const kind = String(p[1] || ''), code = decodeURIComponent(p[2] || '');
  const q = Object.fromEntries((ctx.url && ctx.url.searchParams) || []);
  send(ctx.res, 200, build(kind, code, q));
  return true;
}

module.exports = { build, waybill, invoice, statement, dmy, money, route, L, kindOf };
