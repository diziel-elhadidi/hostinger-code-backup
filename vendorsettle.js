'use strict';
// ============================================================================
// vendorsettle.js — P40 · VENDOR-MONTH-END-SETTLEMENT: تسوية رصيد آخر الشهر مع كشف حساب
//
//   GET  /api/vendor-admin/settlements?party=&period=   كشف حساب المزود للفترة (+ التسوية)
//   GET  /api/vendor-admin/settlements                  تقرير التسويات
//   POST /api/vendor-admin/settlements/close            { party, period, note? } — يقفل الرصيد
//
// القفل بيعمل **قيد محاسبي حقيقي** في gl.js (مدين ١١١٠ الموردين / دائن ١١٢٠ موردين تحت التسوية)
// مربوط بالفترة، وبيتسجل مرة واحدة لكل (مزود · شهر): تشغيله تاني بيرجّع التسوية القائمة ومابيعملش قيد مكرر.
// VENDOR-MONTH-END-SETTLEMENT-PERM: القفل لمدير النظام/التنفيذي/المحاسب — المزود مايقفلش حسابه.
// VENDOR-MONTH-END-SETTLEMENT-NOTIF: إشعار للمزود بالكشف بعد القفل.
// ============================================================================
const D = require('./db');

const CLOSERS = ['admin', 'executive', 'accountant'];
const CLOSED = 'مقفولة', OPEN = 'مفتوحة';
const PAID = ['مدفوعة', 'paid', 'مسددة', 'ملغاة', 'مرفوضة', 'مصححة'];
const ACC_PAYABLE = '1110', ACC_SETTLE = '1120';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_settlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  period TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  invoices_count INTEGER NOT NULL DEFAULT 0,
  currency TEXT,
  status TEXT NOT NULL DEFAULT '${CLOSED}',
  gl_entry_id INTEGER,
  gl_entry_no TEXT,
  closed_by TEXT,
  closed_at TEXT,
  note TEXT,
  created_at TEXT,
  UNIQUE(party, period)
)`);

function vendorRow(code) { return D.db.prepare("SELECT code,name FROM parties WHERE code=? AND type=?").get(clip(code, 40), 'مورد') || null; }
function rowOf(party, period) { return D.db.prepare('SELECT * FROM vendor_settlements WHERE party=? AND period=?').get(clip(party, 40), clip(period, 7)) || null; }
function periodOk(p) { return /^\d{4}-\d{2}$/.test(String(p || '')); }

function openInvoices(party, period) {
  const q = PAID.map(() => '?').join(',');
  return D.db.prepare(`SELECT invoice_no,total,status,issue_date FROM invoices WHERE party_code=? AND substr(COALESCE(issue_date,''),1,7)=? AND COALESCE(status,'') NOT IN (${q}) ORDER BY id`).all(clip(party, 40), clip(period, 7), ...PAID);
}

function statement(party, period) {
  if (!periodOk(period)) throw err('الفترة لازم تكون YYYY-MM');
  const v = vendorRow(party); if (!v) throw nf('مزود غير موجود: ' + clip(party, 40));
  const inv = openInvoices(v.code, period);
  const st = rowOf(v.code, period);
  const total = r2(inv.reduce((a, x) => a + (Number(x.total) || 0), 0));
  return {
    party: v.code, name: v.name, period,
    invoices: inv, invoices_count: inv.length, open_total: total,
    settlement: st || null,
    status: st ? st.status : OPEN,
    totals: { open_total: total, settled_amount: st ? st.amount : null, remaining: st ? r2(total - st.amount) : total },
  };
}

function notifyParty(code, title, body, tag) {
  try { const NT = require('./notify'); const ids = NT.party(code) || []; if (ids.length) NT.safe(() => NT.notify(ids, { title, body, tag, type: 'account', url: '/supplier/#/home' })); return ids.length; } catch (e) { return 0; }
}

function close(body, u) {
  if (!u || !CLOSERS.includes(u.role)) throw forbid('قفل تسوية المزود للإدارة أو المحاسب — المزود مايقفلش حسابه');
  const party = clip(body && body.party, 40), period = clip(body && body.period, 7);
  if (!party) throw err('كود المزود مطلوب');
  if (!periodOk(period)) throw err('الفترة لازم تكون YYYY-MM');
  const v = vendorRow(party); if (!v) throw nf('مزود غير موجود: ' + party);
  const existing = rowOf(v.code, period);
  if (existing) return { already: true, settlement: existing };   // idempotent: مفيش قيد مكرر
  const inv = openInvoices(v.code, period);
  const amount = r2(inv.reduce((a, x) => a + (Number(x.total) || 0), 0));
  const now = D.now();
  let gl = null;
  if (amount > 0) {
    const GL = require('./gl');
    gl = GL.create({
      entry_date: period + '-28', memo: 'تسوية آخر الشهر — ' + (v.name || v.code) + ' (' + period + ')', ref: 'VS-' + v.code + '-' + period,
      lines: [
        { account_code: ACC_PAYABLE, party_code: v.code, debit: amount, credit: 0, note: 'إقفال مستحق المزود' },
        { account_code: ACC_SETTLE, party_code: v.code, debit: 0, credit: amount, note: 'تحويل لموردين تحت التسوية' },
      ],
    }, u);
  }
  D.db.prepare(`INSERT INTO vendor_settlements(party,period,amount,invoices_count,currency,status,gl_entry_id,gl_entry_no,closed_by,closed_at,note,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(v.code, period, amount, inv.length, null, CLOSED, gl ? gl.id : null, gl ? gl.no : null, u.username || u.name || null, now, clip(body && body.note, 300) || null, now);
  try { D.audit(u.username || 'system', 'vendor_settlement_close', 'parties', v.code, { period, amount, invoices: inv.length, gl: gl ? gl.no : null }); } catch (e) { }
  notifyParty(v.code, 'كشف حساب ' + period, 'تم قفل تسوية شهر ' + period + ' بمبلغ ' + amount + ' على ' + inv.length + ' فاتورة.', 'vendor-settle-' + v.code + '-' + period);
  return { already: false, settlement: rowOf(v.code, period), gl: gl ? { id: gl.id, no: gl.no } : null };
}

function report() {
  const rows = D.db.prepare('SELECT * FROM vendor_settlements ORDER BY period DESC, id DESC').all();
  return { rows, totals: { count: rows.length, amount_sum: r2(rows.reduce((a, x) => a + (Number(x.amount) || 0), 0)), periods: [...new Set(rows.map((x) => x.period))].length } };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'settlements') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'GET' && !p[2]) {
    const q = ctx.url && ctx.url.searchParams;
    const party = q && q.get('party'), period = q && q.get('period');
    if (party) {
      if (!CLOSERS.includes(u.role) && !(u.role === 'portal' && String(u.party || '') === String(party))) throw forbid('كشف حساب مزود تاني للإدارة أو للمزود نفسه بس');
      send(ctx.res, 200, statement(party, period)); return true;
    }
    if (!CLOSERS.includes(u.role)) throw forbid('تقرير التسويات للإدارة والمحاسب');
    send(ctx.res, 200, report()); return true;
  }
  if (method === 'POST' && p[2] === 'close') { send(ctx.res, 200, close(await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, close, statement, report, rowOf, openInvoices, CLOSERS, CLOSED, OPEN, ACC_PAYABLE, ACC_SETTLE };
