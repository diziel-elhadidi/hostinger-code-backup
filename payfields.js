'use strict';
// وسيلة الدفع وشرط السداد: حقول مضافة على الفواتير والأقساط + تعبئة شروط السداد وطرق الدفع.
// إضافة فقط: أعمدة جديدة (ALTER ADD COLUMN) ومسارات جديدة تحت /api/payfields. لا أي تغيير على منطق قائم.
const D = require('./db'); const M = require('./meta');

const N = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s]/g, '')); return isFinite(n) ? n : 0; };
const r2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;
const BASE = M.BASE_CUR;
const WRITE_ROLES = ['admin', 'accountant', 'fin_mgr'];
const READ_ROLES = ['admin', 'executive', 'accountant', 'fin_mgr'];
const nowISO = () => new Date().toISOString();
const err = (code, m) => { const e = new Error(m); e.status = code; return e; };
const logAct = (action, entity, id, extra) => { try { require('./actionlog').log(Object.assign({ action, entity, entity_id: id || null, surface: 'system' }, extra || {})); } catch (x) { console.error('payfields.alog', x.message); } };
// قائمة الوسائل المعتمدة (نفس المسميات التي تستخدمها المحاسبة في التحصيل)
// PAY-METHODS-TWO-LISTS (قرار محمد ٣١ ديسمبر ٢٠٢٦): مصدر واحد — meta.DEFAULT_LISTS.pay_methods.
// كانت هنا قايمة تانية («محفظة إلكترونية» بدل «محفظة إيزي كاش»، وناقصة «شيك» ترتيبًا) فبقى في قايمتين متعارضتين.
const METHODS = (M.DEFAULT_LISTS && M.DEFAULT_LISTS.pay_methods) || ['كاش', 'تحويل بنكي', 'إنستاباي', 'محفظة إيزي كاش', 'شيك', 'بطاقة'];
// القايمة الفعّالة: لو المالك عدّل settings.lists.pay_methods نستخدمها، وإلا الافتراضية من meta
const liveMethods = () => {
  try { const L = (D.getSettings() || {}).lists || {}; if (Array.isArray(L.pay_methods) && L.pay_methods.length) return L.pay_methods; } catch (e) {}
  return METHODS;
};

let _ready = false;
function col(table, name, ddl) {
  try { const cols = D.db.prepare('PRAGMA table_info(' + table + ')').all().map((c) => c.name); if (cols.length && cols.indexOf(name) < 0) D.db.prepare('ALTER TABLE ' + table + ' ADD COLUMN ' + ddl).run(); } catch (e) { console.error('payfields.col', table, name, e.message); }
}
function ensure() {
  if (_ready) return;
  col('invoices', 'method', "method TEXT");
  col('invoices', 'pay_terms', "pay_terms TEXT");
  col('invoices', 'credit_days', "credit_days INTEGER");
  col('installment_schedule', 'method', "method TEXT");
  col('installment_schedule', 'reference', "reference TEXT");
  col('dz_installment_lines', 'method', "method TEXT");
  col('dz_installment_lines', 'reference', "reference TEXT");
  col('contract_pay_terms', 'updated_at', "updated_at TEXT");
  _ready = true;
}

// ---------- الفواتير ----------
function invoice(no) {
  ensure();
  const inv = D.db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(String(no || ''));
  if (!inv) return null;
  inv.paid = r2(D.db.prepare('SELECT coalesce(sum(amount),0) s FROM invoice_payments WHERE invoice_no=?').get(inv.invoice_no).s);
  inv.remaining = r2(N(inv.total) - inv.paid);
  const due = String(inv.due_date || '').slice(0, 10);
  inv.overdue_days = due ? Math.max(0, Math.round((Date.parse(require('./dzday').today() + 'T00:00:00Z') - Date.parse(due + 'T00:00:00Z')) / 86400000)) : null;
  inv.payments = D.db.prepare('SELECT id,at,amount,currency,method,reference,note,received_by FROM invoice_payments WHERE invoice_no=? ORDER BY at DESC').all(inv.invoice_no);
  return inv;
}
function invoiceList(q) {
  ensure();
  const sql = "SELECT invoice_no,party_code,party_name,issue_date,due_date,currency,total,status,method,pay_terms,credit_days FROM invoices WHERE coalesce(is_test,0)=" + (q && q.showTest ? '1' : '0') + ' ORDER BY issue_date DESC, id DESC LIMIT 300';
  return D.db.prepare(sql).all();
}
function updateInvoice(no, body, u) {
  ensure();
  const inv = D.db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(String(no || ''));
  if (!inv) throw err(404, 'الفاتورة غير موجودة');
  const method = body && body.method !== undefined ? String(body.method || '').trim() : inv.method;
  if (method && liveMethods().indexOf(method) < 0) throw err(400, 'وسيلة دفع غير معتمدة: ' + method + ' — المسموح: ' + METHODS.join(' / '));
  const terms = body && body.pay_terms !== undefined ? String(body.pay_terms || '').trim().slice(0, 300) : inv.pay_terms;
  const cd = body && body.credit_days !== undefined ? (body.credit_days === '' || body.credit_days == null ? null : Math.max(0, Math.round(N(body.credit_days)))) : inv.credit_days;
  D.db.prepare('UPDATE invoices SET method=?, pay_terms=?, credit_days=? WHERE invoice_no=?').run(method || null, terms || null, cd, inv.invoice_no);
  logAct('update', 'invoices', inv.invoice_no, { before: { method: inv.method, pay_terms: inv.pay_terms, credit_days: inv.credit_days }, after: { method: method || null, pay_terms: terms || null, credit_days: cd } });
  return invoice(inv.invoice_no);
}

// ---------- الأقساط ----------
function plans(q) {
  ensure();
  const out = [];
  for (const p of D.db.prepare('SELECT * FROM installment_plans ORDER BY id DESC LIMIT 200').all()) {
    const lines = D.db.prepare('SELECT * FROM installment_schedule WHERE plan=? ORDER BY seq').all(p.code);
    out.push({ kind: 'installment_plan', id: p.id, code: p.code, party: p.customer, party_name: p.customer_name, method: p.method || '', provider: p.provider || '', tenor: p.tenor_months, total: p.financed_total || p.cash_amount, invoice_no: p.invoice_no || '', operation: p.operation || '', currency: BASE, lines: lines.map((l) => ({ id: l.id, seq: l.seq, due_date: l.due_date, amount: l.amount, paid_at: l.paid_at, paid_amount: l.paid_amount, status: l.status, method: l.method || '', reference: l.reference || '' })) });
  }
  for (const p of D.db.prepare('SELECT * FROM dz_installments ORDER BY id DESC LIMIT 200').all()) {
    const lines = D.db.prepare('SELECT * FROM dz_installment_lines WHERE plan_id=? ORDER BY seq').all(p.id);
    out.push({ kind: 'dz_installment', id: p.id, code: p.ref, party: p.party_id, party_name: p.party_label, method: '', provider: p.provider || '', tenor: p.n, total: p.total_payable || p.total, invoice_no: p.invoice_ref || '', operation: p.operation_id || '', currency: p.currency || BASE, lines: lines.map((l) => ({ id: l.id, seq: l.seq, due_date: l.due_date, amount: l.amount, paid_at: l.paid_at, paid_amount: l.paid_at ? l.amount : null, status: l.status, method: l.method || '', reference: l.reference || '' })) });
  }
  return out;
}
function setLine(table, id, body, u) {
  ensure();
  if (['installment_schedule', 'dz_installment_lines'].indexOf(table) < 0) throw err(400, 'جدول غير معروف');
  const l = D.db.prepare('SELECT * FROM ' + table + ' WHERE id=?').get(+id);
  if (!l) throw err(404, 'سطر القسط غير موجود');
  const method = body && body.method !== undefined ? String(body.method || '').trim() : l.method;
  if (method && liveMethods().indexOf(method) < 0) throw err(400, 'وسيلة دفع غير معتمدة: ' + method);
  const ref = body && body.reference !== undefined ? String(body.reference || '').trim().slice(0, 80) : l.reference;
  D.db.prepare('UPDATE ' + table + ' SET method=?, reference=? WHERE id=?').run(method || null, ref || null, l.id);
  logAct('update', table, table + ':' + l.id, { before: { method: l.method, reference: l.reference }, after: { method: method || null, reference: ref || null } });
  return D.db.prepare('SELECT * FROM ' + table + ' WHERE id=?').get(l.id);
}

// ---------- شروط السداد على مستوى الطرف ----------
function terms(party) {
  ensure();
  return D.db.prepare('SELECT * FROM contract_pay_terms WHERE party_code=? ORDER BY id').get(String(party || '')) ? D.db.prepare('SELECT * FROM contract_pay_terms WHERE party_code=? ORDER BY id').all(String(party)) : [];
}
function saveTerms(party, body, u) {
  ensure();
  const code = String((body && body.party_code) || party || '').trim();
  if (!code) throw err(400, 'كود الطرف مطلوب');
  const p = D.db.prepare('SELECT code,name FROM parties WHERE code=?').get(code);
  if (!p) throw err(404, 'الطرف غير موجود');
  const vals = [N(body && body.deposit_pct), N(body && body.after_load_pct), N(body && body.before_unload_pct)];
  const sum = r2(vals[0] + vals[1] + vals[2]);
  if (sum > 100.01) throw err(400, 'مجموع النسب أكبر من 100% (' + sum + '%)');
  const name = String((body && body.name) || 'شروط السداد').trim().slice(0, 120);
  const have = D.db.prepare('SELECT id FROM contract_pay_terms WHERE party_code=? AND name=?').get(code, name);
  if (have) {
    D.db.prepare('UPDATE contract_pay_terms SET deposit_pct=?, after_load_pct=?, before_unload_pct=?, active=?, notes=?, updated_at=? WHERE id=?').run(vals[0], vals[1], vals[2], body && body.active === 0 ? 0 : 1, String((body && body.notes) || '').slice(0, 300) || null, nowISO(), have.id);
    logAct('update', 'contract_pay_terms', code + ':' + name, { after: { deposit: vals[0], after_load: vals[1], before_unload: vals[2] } });
    return D.db.prepare('SELECT * FROM contract_pay_terms WHERE id=?').get(have.id);
  }
  const info = D.db.prepare('INSERT INTO contract_pay_terms (party_code,code,name,deposit_pct,after_load_pct,before_unload_pct,active,notes,created_at,created_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, 'PT-' + code, name, vals[0], vals[1], vals[2], body && body.active === 0 ? 0 : 1, String((body && body.notes) || '').slice(0, 300) || null, nowISO(), (u && u.username) || null, nowISO());
  logAct('create', 'contract_pay_terms', code + ':' + name, { after: { deposit: vals[0], after_load: vals[1], before_unload: vals[2] } });
  return D.db.prepare('SELECT * FROM contract_pay_terms WHERE id=?').get(Number(info.lastInsertRowid));
}

// ---------- طرق الدفع المحفوظة للعميل ----------
function clientMethods(party) {
  ensure();
  return D.db.prepare('SELECT id,kind,label,details,COALESCE(is_default,0) AS is_default,created_at FROM client_pay_methods WHERE party_code=? ORDER BY COALESCE(is_default,0) DESC, id').all(String(party || ''));
}

// ---------- «القسط الجاي» للعميل ----------
function nextDue(party) {
  ensure();
  const today = require('./dzday').today();
  const out = [];
  for (const p of D.db.prepare('SELECT * FROM installment_plans WHERE customer=? ORDER BY id DESC').all(String(party || ''))) {
    const l = D.db.prepare("SELECT * FROM installment_schedule WHERE plan=? AND coalesce(status,'') NOT IN ('مسدد','مدفوع') AND due_date>=? ORDER BY due_date LIMIT 1").get(p.code, today)
      || D.db.prepare("SELECT * FROM installment_schedule WHERE plan=? AND coalesce(status,'') NOT IN ('مسدد','مدفوع') ORDER BY due_date LIMIT 1").get(p.code);
    if (l) out.push({ plan: p.code, invoice_no: p.invoice_no || '', due_date: l.due_date, amount: r2(l.amount), seq: l.seq, method: l.method || p.method || '', reference: l.reference || '', provider: p.provider || '' });
  }
  for (const p of D.db.prepare('SELECT * FROM dz_installments WHERE party_id=? ORDER BY id DESC').all(String(party || ''))) {
    const l = D.db.prepare("SELECT * FROM dz_installment_lines WHERE plan_id=? AND coalesce(status,'') NOT IN ('مسدد','مدفوع') ORDER BY due_date LIMIT 1").get(p.id);
    if (l) out.push({ plan: p.ref, invoice_no: p.invoice_ref || '', due_date: l.due_date, amount: r2(l.amount), seq: l.seq, method: l.method || '', reference: l.reference || '', provider: p.provider || '' });
  }
  return out.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'payfields') return false;
  ensure();
  const role = (u && u.role) || '';
  if (!READ_ROLES.includes(role) && role !== 'reviewer') throw forbid('وسيلة الدفع وشرط السداد للحسابات والإدارة فقط');
  const need = () => { if (!WRITE_ROLES.includes(role)) throw forbid('التعديل للحسابات والإدارة فقط'); };
  const showTest = role === 'admin' && String((req && req.url) || '').includes('show_test=1');
  const qs = new URL(String((req && req.url) || ''), 'http://x').searchParams;

  if (method === 'GET' && p[1] === 'methods' && !p[2]) return send(res, 200, { methods: liveMethods() }), true;
  if (method === 'GET' && p[1] === 'invoices' && !p[2]) return send(res, 200, { invoices: invoiceList({ showTest }) }), true;
  if (method === 'GET' && p[1] === 'invoice' && p[2]) { const v = invoice(decodeURIComponent(p[2])); if (!v) throw nf('الفاتورة غير موجودة'); return send(res, 200, v), true; }
  if (method === 'POST' && p[1] === 'invoice' && p[2]) { need(); return send(res, 200, updateInvoice(decodeURIComponent(p[2]), await readBody(req), u)), true; }
  if (method === 'GET' && p[1] === 'plans' && !p[2]) return send(res, 200, { plans: plans() }), true;
  if (method === 'POST' && p[1] === 'line' && p[2] && p[3]) { need(); return send(res, 200, setLine(String(p[2]), p[3], await readBody(req), u)), true; }
  if (method === 'GET' && p[1] === 'terms' && p[2]) return send(res, 200, { terms: terms(p[2]) }), true;
  if (method === 'POST' && p[1] === 'terms') { need(); const b = await readBody(req); return send(res, 200, saveTerms(b && b.party_code, b, u)), true; }
  if (method === 'GET' && p[1] === 'client-methods' && p[2]) return send(res, 200, { methods: clientMethods(p[2]) }), true;
  if (method === 'GET' && p[1] === 'next-due' && p[2]) return send(res, 200, { due: nextDue(p[2]) }), true;
  return false;
}

module.exports = { ensure, route, METHODS, liveMethods, invoice, invoiceList, updateInvoice, plans, setLine, terms, saveTerms, clientMethods, nextDue };
