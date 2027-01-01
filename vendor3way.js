'use strict';
// ============================================================================
// vendor3way.js — P40 · VENDOR-INVOICE-3WAY-MATCH
//   مطابقة ثلاثية قبل الدفع: **الفاتورة** (invoices.total) ↔ **الطلب** (operations.s_rate على النقلة)
//   ↔ **الاستلام** (المستلم المسجّل من المخزن/البوابة). البوابة بتمنع اعتماد الدفع لو التلاتة مش متطابقين.
//
//   POST /api/vendor-admin/match/receipt   { invoice_no, received_amount, note? }   تسجيل استلام
//   GET  /api/vendor-admin/match?invoice=  نتيجة المطابقة والفروقات
//   POST /api/vendor-admin/match/approve   { invoice_no }                            اعتماد الدفع بعد المطابقة
//   GET  /api/vendor-admin/match/report    تقرير فروقات المطابقة
// ============================================================================
const D = require('./db');

const APPROVERS = ['admin', 'executive', 'accountant'];
const RECEIVERS = ['admin', 'executive', 'operations', 'data', 'accountant'];
const OKS = 'مطابقة', DIFF = 'فروقات', NODATA = 'ناقصة البيانات', APPROVED = 'معتمد للدفع';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_match_receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL UNIQUE,
  received_amount REAL NOT NULL,
  note TEXT,
  by_user TEXT,
  at TEXT
)`);
D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_match_approvals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL UNIQUE,
  approved_amount REAL,
  by_user TEXT,
  at TEXT
)`);

function inv(no) { return D.db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(clip(no, 60)) || null; }
function receiptOf(no) { return D.db.prepare('SELECT * FROM vendor_match_receipts WHERE invoice_no=?').get(clip(no, 60)) || null; }
function approvalOf(no) { return D.db.prepare('SELECT * FROM vendor_match_approvals WHERE invoice_no=?').get(clip(no, 60)) || null; }
function orderedOf(row) {
  if (!row || !row.op_code) return null;
  const op = D.db.prepare('SELECT code,s_rate,tons FROM operations WHERE code=?').get(clip(row.op_code, 40));
  if (!op || op.s_rate == null) return null;
  return r2(op.s_rate);
}

function matchOf(no) {
  const row = inv(no); if (!row) throw nf('فاتورة غير موجودة: ' + clip(no, 60));
  const invoiceAmount = r2(row.total);
  const ordered = orderedOf(row);
  const rec = receiptOf(row.invoice_no);
  const received = rec ? r2(rec.received_amount) : null;
  const diffs = [];
  if (ordered == null) diffs.push({ between: 'طلب', note: 'مفيش طلب/سعر مورد على النقلة' });
  if (received == null) diffs.push({ between: 'استلام', note: 'مفيش استلام مسجّل' });
  if (ordered != null && received != null && ordered !== received) diffs.push({ between: 'طلب ↔ استلام', ordered, received, delta: r2(received - ordered) });
  if (received != null && invoiceAmount !== received) diffs.push({ between: 'فاتورة ↔ استلام', invoice: invoiceAmount, received, delta: r2(invoiceAmount - received) });
  const status = diffs.length ? (ordered == null || received == null ? NODATA : DIFF) : OKS;
  return { invoice_no: row.invoice_no, party: row.party_code || null, op_code: row.op_code || null, invoice: invoiceAmount, ordered, received, status, diffs, approved: approvalOf(row.invoice_no) || null };
}

function recordReceipt(body, u) {
  if (!u || !RECEIVERS.includes(u.role)) throw forbid('تسجيل الاستلام للموظف (تشغيل/بيانات/حسابات/إدارة)');
  const no = clip(body && body.invoice_no, 60);
  const amount = Number(body && body.received_amount);
  if (!no) throw err('رقم الفاتورة مطلوب');
  if (!Number.isFinite(amount) || amount < 0) throw err('قيمة الاستلام يجب أن تكون رقم صفر أو أكبر');
  const row = inv(no); if (!row) throw nf('فاتورة غير موجودة: ' + no);
  const cur = receiptOf(no);
  if (cur) D.db.prepare('UPDATE vendor_match_receipts SET received_amount=?, note=?, by_user=?, at=? WHERE id=?').run(r2(amount), clip(body && body.note, 200) || null, u.username || null, D.now(), cur.id);
  else D.db.prepare('INSERT INTO vendor_match_receipts(invoice_no,received_amount,note,by_user,at) VALUES(?,?,?,?,?)').run(no, r2(amount), clip(body && body.note, 200) || null, u.username || null, D.now());
  return matchOf(no);
}

function approvePayment(body, u) {
  if (!u || !APPROVERS.includes(u.role)) throw forbid('اعتماد الدفع بعد المطابقة للإدارة أو المحاسب');
  const no = clip(body && body.invoice_no, 60);
  const m = matchOf(no);
  if (m.status !== OKS) throw err('الدفع مقفول: المطابقة الثلاثية مش مكتملة (' + m.status + ') — ' + m.diffs.map((d) => d.between + ': ' + (d.note || 'فرق ' + d.delta)).join(' · '));
  const cur = approvalOf(no);
  if (cur) return { ok: true, already: true, approval: cur };
  D.db.prepare('INSERT INTO vendor_match_approvals(invoice_no,approved_amount,by_user,at) VALUES(?,?,?,?)').run(no, m.invoice, u.username || null, D.now());
  try { D.audit(u.username || 'system', 'vendor_3way_approve', 'invoices', no, { amount: m.invoice }); } catch (e) { }
  return { ok: true, approval: approvalOf(no) };
}

function report() {
  const rows = D.db.prepare("SELECT invoice_no FROM invoices ORDER BY id DESC").all();
  const out = [];
  for (const r of rows) { try { out.push(matchOf(r.invoice_no)); } catch (e) { } }
  return {
    rows: out,
    totals: {
      invoices: out.length, matched: out.filter((x) => x.status === OKS).length,
      diffs: out.filter((x) => x.status === DIFF).length, missing: out.filter((x) => x.status === NODATA).length,
      approved: out.filter((x) => x.approved).length,
    },
  };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'match') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  const staff = APPROVERS.includes(u.role) || RECEIVERS.includes(u.role);
  if (!staff) throw forbid('المطابقة الثلاثية للموظفين — المزود مايشوفهاش');
  if (method === 'POST' && p[2] === 'receipt') { send(ctx.res, 200, recordReceipt(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[2] === 'approve') { send(ctx.res, 200, approvePayment(await readBody(ctx.req), u)); return true; }
  if (method === 'GET' && p[2] === 'report') { send(ctx.res, 200, report()); return true; }
  if (method === 'GET') { const q = ctx.url && ctx.url.searchParams; const no = q && q.get('invoice'); if (!no) throw err('invoice مطلوب'); send(ctx.res, 200, matchOf(no)); return true; }
  return false;
}

module.exports = { route, matchOf, recordReceipt, approvePayment, report, APPROVERS, RECEIVERS, OKS, DIFF, NODATA };
