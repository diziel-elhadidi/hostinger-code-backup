'use strict';
// ============================================================================
// exportkit.js — UJ-CORE-03 (الجزء اللي على السيرفر): تصدير موحّد Excel/CSV من أي جدول + ملف شهري شامل.
//
//   GET /api/export/:entity?format=xlsx|csv&from=YYYY-MM-DD&to=YYYY-MM-DD&month=YYYY-MM&limit=N
//   GET /api/export/monthly?month=YYYY-MM&format=csv        (ملف واحد شامل كل الجداول)
//
// القواعد:
//  - الصلاحية نفس صلاحية القراءة في مصفوفة الصلاحيات (M.entities[e].read) — مفيش صلاحية جديدة.
//  - الحقول المالية (f.fin) بتتشال لأي دور مش في M.FINANCE.
//  - الصفوف التجريبية بتتشال بنفس دالة D.noTest (مش مقارنة نصية على is_test — العمود نص في بعض النسخ).
//  - كاتب الـxlsx الموجود في intlprice.js هو المستخدم — مفيش كاتب جديد.
//  - كل تصدير بيتسجل في audit (export) — نفس أثر تصدير CSV القديم.
// ============================================================================
const D = require('./db');
const M = require('./meta');
const IP = require('./intlprice');

const MAX_ROWS = 50000;
const AR_DATE = /^\d{4}-\d{2}-\d{2}$/;

function entitiesFor(u) {
  const out = [];
  for (const [e, def] of Object.entries(M.entities || {})) {
    if (!def || def.system) continue;
    if (!Array.isArray(def.read) || !def.read.includes(u && u.role)) continue;
    out.push(e);
  }
  return out;
}

function fieldsFor(e, u) {
  const def = M.entities[e] || {};
  const fin = Array.isArray(M.FINANCE) && M.FINANCE.includes(u && u.role);
  return (def.fields || []).filter((f) => f && f.k && !f.hidden && !f.nosheet && (fin || !f.fin));
}

function rowsFor(e, u, opt) {
  const o = opt || {};
  const lim = Math.min(MAX_ROWS, Math.max(1, +o.limit || MAX_ROWS));
  let rows = [];
  try {
    const where = []; const args = [];
    const DATED = ['operations', 'offers', 'invoices', 'ledger', 'expenses', 'tax_payments', 'claims', 'incidents', 'rent_bills'];
    if ((o.from || o.to) && DATED.includes(String(e))) {
      const cols = new Set(D.db.prepare('PRAGMA table_info("' + String(e).replace(/"/g, '""') + '")').all().map((r) => r.name));
      const col = ['date', 'issue_date', 'start_date', 'created_at', 'delivery_date'].find((c) => cols.has(c));
      if (col) {
        if (o.from && AR_DATE.test(o.from)) { where.push('substr(' + col + ',1,10) >= ?'); args.push(o.from); }
        if (o.to && AR_DATE.test(o.to)) { where.push('substr(' + col + ',1,10) <= ?'); args.push(o.to); }
      }
    }
    const sql = 'SELECT * FROM "' + String(e).replace(/"/g, '""') + '"' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT ' + lim + D.noTest(e);
    rows = D.db.prepare(sql).all(...args);
  } catch (err) { rows = []; }
  return rows;
}

const clean = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  const s = String(v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;   // نص يبدأ بعلامة معادلة يتكتب كنص
};

function build(e, u, opt) {
  const fs = fieldsFor(e, u);
  const rows = rowsFor(e, u, opt);
  const head = fs.map((f) => f.l || f.k);
  const NG = require('./nidguard');   // 2026-12-22: نفس تقنيع الشاشة في التصدير — آخر ٤ لغير الأدمن/الـHR
  const body = rows.map((r) => fs.map((f) => clean(f.k === 'national_id' ? NG.forDisplay(r[f.k], u) : r[f.k])));
  return { entity: e, title: (M.entities[e] || {}).title || e, head, body, count: rows.length };
}

function csvOf(blocks) {
  const q = (v) => { const s = String(v === null || v === undefined ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const out = [];
  for (const b of blocks) {
    out.push(q('# ' + b.title + ' (' + b.entity + ') — ' + b.count + ' صف'));
    out.push(b.head.map(q).join(','));
    for (const r of b.body) out.push(r.map(q).join(','));
    out.push('');
  }
  return '\uFEFF' + out.join('\r\n');   // BOM عشان Excel يقرا العربي
}

function monthRange(month) {
  const mm = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || '')) ? String(month) : String(D.now()).slice(0, 7);
  const y = +mm.slice(0, 4), mo = +mm.slice(5, 7);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { month: mm, from: mm + '-01', to: mm + '-' + String(last).padStart(2, '0') };
}

// الملف الشهري الشامل: كل الجداول المسموحة في ملف CSV واحد، كل جدول بلوك بعنوانه
const MONTHLY_ENTS = ['operations', 'offers', 'parties', 'invoices', 'ledger', 'trucks', 'drivers', 'employees', 'expenses', 'tax_payments', 'claims', 'incidents'];
function monthly(month, u) {
  const p = monthRange(month);
  const allowed = new Set(entitiesFor(u));
  const blocks = [];
  for (const e of MONTHLY_ENTS) {
    if (!allowed.has(e)) continue;
    const b = build(e, u, { from: p.from, to: p.to });
    if (b.count || b.head.length) blocks.push(b);
  }
  return { month: p.month, from: p.from, to: p.to, blocks };
}

function audit(u, what, meta) {
  try { D.audit((u && u.username) || 'system', 'export', 'export', String(what), meta || {}); } catch (e) { }
}

async function route({ req, res, url, p, method, u, send, bad, forbid }) {
  if (p[0] !== 'export') return false;
  if (method !== 'GET') return false;
  const q = (url && url.searchParams) || new URLSearchParams(String(req.url || '').split('?')[1] || '');
  const fmt = String(q.get('format') || 'xlsx').toLowerCase();

  if (p[1] === 'monthly') {
    const r = monthly(q.get('month'), u);
    if (!r.blocks.length) throw forbid('مفيش جداول مسموحة لك في التصدير الشهري');
    audit(u, 'monthly', { month: r.month, tables: r.blocks.length });
    const csv = csvOf(r.blocks);
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="diziel-' + r.month + '.csv"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(csv); return true;
  }

  // EXPORT-ALL (بند ١٦ — وعد «بنظم مش بنخطف»): كل بيانات الشركة اللي الحساب مسموح له يقراها في ملف واحد.
  // نفس صلاحيات القراءة ونفس تقنيع الحقول المالية والرقم القومي — التصدير الكامل مش باب خلفي.
  if (p[1] === 'all') {
    const allowed = entitiesFor(u);
    if (!allowed.length) throw forbid('مفيش جداول مسموحة لك في التصدير');
    const manifest = { entity: 'manifest', title: 'بيان الملف', head: ['الجدول', 'العنوان', 'عدد الصفوف'], body: [], count: 0 };
    const blocks = [];
    for (const en of allowed) {
      const b = build(en, u, {});
      if (!b.head.length) continue;
      blocks.push(b); manifest.body.push([en, b.title, b.count]);
    }
    manifest.count = manifest.body.length;
    const total = blocks.reduce((a, b) => a + b.count, 0);
    audit(u, 'all', { tables: blocks.length, rows: total });
    const out = csvOf([manifest].concat(blocks));
    const stamp = String(D.now()).slice(0, 10);
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="diziel-all-data-' + stamp + '.csv"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(out); return true;
  }

  const e = String(p[1] || '');
  if (!M.entities[e]) throw bad('الجدول غير معروف');
  if (!entitiesFor(u).includes(e)) throw forbid('مالكش صلاحية قراءة ' + ((M.entities[e] || {}).title || e));
  const opt = { from: q.get('from'), to: q.get('to'), limit: q.get('limit') };
  const m = q.get('month');
  if (m) { const p2 = monthRange(m); opt.from = p2.from; opt.to = p2.to; }
  const b = build(e, u, opt);
  audit(u, e, { rows: b.count, from: opt.from || null, to: opt.to || null, format: fmt });
  if (fmt === 'csv') {
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + e + '.csv"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(csvOf([b])); return true;
  }
  const buf = IP.xlsx([b.head].concat(b.body), b.title);
  res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="' + e + '.xlsx"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(buf); return true;
}

module.exports = { route, build, monthly, csvOf, entitiesFor, fieldsFor, monthRange, MAX_ROWS };
