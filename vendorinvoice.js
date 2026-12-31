'use strict';
// ============================================================================
// vendorinvoice.js — P40 · VENDOR-INVOICE-REJECT-CORRECT
//   رفض فاتورة مزود بسبب، أو تصحيحها بفاتورة جديدة مربوطة بالأصل.
//   الرفض بيعكس أي قيد محاسبي **مرحّل** مربوط بالفاتورة (gl.reverse)، والفاتورة المرفوضة
//   مابتدخلش لا التسوية ولا المستخدم من سقف الائتمان. والتصحيح بيعمل فاتورة جديدة مربوطة بالأصل.
//
//   POST /api/vendor-admin/invoices/reject     { invoice_no, reason }
//   POST /api/vendor-admin/invoices/correct    { invoice_no, total, reason }
//   GET  /api/vendor-admin/invoices/events?invoice_no=   أحداث الفاتورة (أو الكل)
//   GET  /api/vendor-admin/invoices/mine                  فواتير المزود نفسه — قراءة بس، معزولة بالطرف
//                                                         من الجلسة (UJ-GAP-04: صلاحية invoices من غير مسار = وعد)
// ============================================================================
const D = require('./db');

const STAFF = ['admin', 'executive', 'accountant'];
const REJECTED = 'مرفوضة', CORRECTED = 'مصححة', OPEN = 'مفتوحة';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_invoice_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_no TEXT NOT NULL,
  party TEXT,
  action TEXT NOT NULL,
  reason TEXT,
  original_total REAL,
  new_total REAL,
  reversal_no TEXT,
  new_invoice_no TEXT,
  by_user TEXT,
  at TEXT
)`);

function inv(no) { return D.db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(clip(no, 60)) || null; }
function notifyParty(code, title, body, tag) {
  try { const NT = require('./notify'); const ids = NT.party(code) || []; if (ids.length) NT.safe(() => NT.notify(ids, { title, body, tag, type: 'billing', url: '/supplier/#/home' })); return ids.length; } catch (e) { return 0; }
}
function postedEntriesOf(no) {
  try { return D.db.prepare("SELECT * FROM gl_entries WHERE ref=? AND status='posted'").all(clip(no, 60)); } catch (e) { return []; }
}

function rejectInvoice(body, u) {
  if (!u || !STAFF.includes(u.role)) throw forbid('رفض فاتورة المزود للإدارة أو المحاسب');
  const no = clip(body && body.invoice_no, 60);
  const reason = clip(body && body.reason, 300);
  if (!no) throw err('رقم الفاتورة مطلوب');
  if (reason.length < 5) throw err('سبب الرفض إلزامي (٥ حروف على الأقل)');
  const row = inv(no); if (!row) throw nf('فاتورة غير موجودة: ' + no);
  if (String(row.status) === REJECTED) throw err('الفاتورة مرفوضة بالفعل');
  if (String(row.status) === CORRECTED) throw err('الفاتورة مصححة بالفعل');
  const now = D.now();
  let reversal = null;
  const posted = postedEntriesOf(no);
  if (posted.length) {
    const GL = require('./gl');
    const rev = GL.reverse(posted[0].id, u, 'رفض فاتورة مزود: ' + reason);
    reversal = rev && rev.no ? rev.no : null;
  }
  D.db.prepare('UPDATE invoices SET status=? WHERE invoice_no=?').run(REJECTED, no);
  D.db.prepare('INSERT INTO vendor_invoice_events(invoice_no,party,action,reason,original_total,new_total,reversal_no,by_user,at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(no, row.party_code || null, 'reject', reason, row.total != null ? r2(row.total) : null, null, reversal, u.username || null, now);
  try { D.audit(u.username || 'system', 'vendor_invoice_reject', 'invoices', no, { reason, reversal }); } catch (e) { }
  if (row.party_code) notifyParty(row.party_code, 'فاتورة مرفوضة', 'فاتورة ' + no + ' اترفضت بسبب: ' + reason, 'inv-reject-' + no);
  return { ok: true, invoice_no: no, status: REJECTED, reversal_no: reversal };
}

function correctInvoice(body, u) {
  if (!u || !STAFF.includes(u.role)) throw forbid('تصحيح فاتورة المزود للإدارة أو المحاسب');
  const no = clip(body && body.invoice_no, 60);
  const reason = clip(body && body.reason, 300);
  const total = Number(body && body.total);
  if (!no) throw err('رقم الفاتورة مطلوب');
  if (reason.length < 5) throw err('سبب التصحيح إلزامي (٥ حروف على الأقل)');
  if (!Number.isFinite(total) || total <= 0) throw err('الإجمالي المصحح لازم يكون رقم أكبر من صفر');
  const row = inv(no); if (!row) throw nf('فاتورة غير موجودة: ' + no);
  if (String(row.status) === REJECTED) throw err('فاتورة مرفوضة — اعمل فاتورة جديدة بدل التصحيح');
  if (String(row.status) === CORRECTED) throw err('الفاتورة مصححة بالفعل');
  const now = D.now();
  const newNo = no + '-R' + (D.db.prepare("SELECT COUNT(*) AS c FROM invoices WHERE invoice_no LIKE ?").get(no + '-R%').c + 1);
  D.db.prepare('UPDATE invoices SET status=? WHERE invoice_no=?').run(CORRECTED, no);
  D.db.prepare(`INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,total,status,notes,created_by,created_at)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(newNo, row.party_code || null, row.party_name || null, row.issue_date || D.now().slice(0, 10), r2(total), OPEN, 'تصحيح للفاتورة ' + no + ': ' + reason, u.username || null, now);
  D.db.prepare('INSERT INTO vendor_invoice_events(invoice_no,party,action,reason,original_total,new_total,new_invoice_no,by_user,at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(no, row.party_code || null, 'correct', reason, row.total != null ? r2(row.total) : null, r2(total), newNo, u.username || null, now);
  try { D.audit(u.username || 'system', 'vendor_invoice_correct', 'invoices', no, { reason, new_invoice: newNo, total: r2(total) }); } catch (e) { }
  if (row.party_code) notifyParty(row.party_code, 'فاتورة مصححة', 'فاتورة ' + no + ' اتصححت بفاتورة ' + newNo + ' بإجمالي ' + r2(total) + '. السبب: ' + reason, 'inv-correct-' + no);
  return { ok: true, invoice_no: no, status: CORRECTED, new_invoice_no: newNo, new_total: r2(total) };
}

function events(no) {
  const rows = no ? D.db.prepare('SELECT * FROM vendor_invoice_events WHERE invoice_no=? ORDER BY id DESC').all(clip(no, 60))
    : D.db.prepare('SELECT * FROM vendor_invoice_events ORDER BY id DESC').all();
  return { rows, totals: { events: rows.length, rejects: rows.filter((x) => x.action === 'reject').length, corrections: rows.filter((x) => x.action === 'correct').length } };
}

// UJ-GAP-04: قراءة فواتير المزود — الطرف من الجلسة مش من البودي، وقراءة بس.
function mine(u, q) {
  if (!u) throw forbid('محتاج تسجيل دخول');
  const isStaff = STAFF.includes(u.role);
  const party = isStaff ? clip(q && q.get('party'), 40) : clip(u.party, 40);
  if (!isStaff && (u.role !== 'portal' || !party)) throw forbid('فواتير المزود لحساب المزود أو للموظف');
  // DEV-DEBUG-TEXT-TO-USER: «party مطلوب للموظف» اسم عمود في القاعدة — العميل مش عارف يعني إيه طرف.
  if (!party) { try { console.warn('[vendorinvoice] missing party for staff user'); } catch (e) { } throw err('اختار الطرف الأول.'); }
  const st = clip(q && q.get('status'), 20);
  let sql = 'SELECT invoice_no,party_code,issue_date,total,status,notes FROM invoices WHERE party_code=?';
  const a = [party];
  if (st) { sql += ' AND status=?'; a.push(st); }
  sql += ' ORDER BY issue_date DESC, id DESC LIMIT 200';
  const rows = D.db.prepare(sql).all(...a);
  return { party, rows, count: rows.length, total: r2(rows.reduce((s2, x) => s2 + (Number(x.total) || 0), 0)) };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'invoices') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (method === 'POST' && p[2] === 'reject') { send(ctx.res, 200, rejectInvoice(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[2] === 'correct') { send(ctx.res, 200, correctInvoice(await readBody(ctx.req), u)); return true; }
  if (method === 'GET' && p[2] === 'mine' && !p[3]) { send(ctx.res, 200, mine(u, ctx.url && ctx.url.searchParams)); return true; }
  if (method === 'GET' && p[2] === 'events') {
    if (!STAFF.includes(u.role)) throw forbid('أحداث فواتير المزودين للإدارة والمحاسب');
    const q = ctx.url && ctx.url.searchParams;
    send(ctx.res, 200, events(q && q.get('invoice_no'))); return true;
  }
  return false;
}

module.exports = { mine, route, rejectInvoice, correctInvoice, events, STAFF, REJECTED, CORRECTED, OPEN };
