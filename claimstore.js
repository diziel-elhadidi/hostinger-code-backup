'use strict';
// ============================================================================
// claimstore.js — ربط ملف المطالبة (claimfile.js) بالتخزين والراوتات — UJ-CLOSE-03
//
// claimfile.js كان موديول نقي (بحقن تبعيات) بلا تخزين ولا راوت: ١٦٤ سطر وصفر نداء.
// الموديول ده بيعمل الجزء الناقص فقط:
//   ١) جدول `claims` (رقم · حادث · وثيقة · شركة · مبلغ · حالة · مهلة إخطار · مستندات · تاريخ الحالات)
//   ٢) حقول على `incidents`: policy_no · insurer · claim_amount (إضافة آمنة، NULL على القديم)
//   ٣) راوتات: فتح · قراءة · قائمة · إضافة مستند · تسجيل إخطار · تغيير حالة
//   ٤) قائمة «مستحقة الإخطار» للمؤقّت الموجود في server.js
//
// قاعدة حاكمة: **المطالبة مستند، مش فلوس.**
//  - مفيش أي كتابة في ledger أو client_credits أو أي جدول فلوس — لا هنا ولا في claimfile.
//  - المطالبة تتسجل «مسودة/مفتوحة» وتتعتمد بقرار بشري مكتوب.
//  - منطق الحالات والمستندات الإلزامية ومنع حقول المسؤولية كله في claimfile.js — مش معاد كتابته.
//  - المهلة (٢٤ ساعة) من claimfile.HOURS_TO_NOTIFY، والقيمة الافتراضية للغرامة/المبلغ من الإعدادات.
// ============================================================================
const D = require('./db');
const CF = require('./claimfile');

const STAFF = ['admin', 'executive', 'accountant', 'operations', 'sales'];
const MANAGERS = ['admin', 'executive', 'accountant'];
let _ok = false;

function ensure() {
  if (_ok) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE,
    incident TEXT NOT NULL,
    date TEXT,
    party TEXT,
    amount REAL,
    policy_no TEXT,
    insurer TEXT,
    status TEXT NOT NULL DEFAULT 'مفتوحة',
    notify_by TEXT,
    notified_at TEXT,
    docs TEXT,
    history TEXT,
    decision_note TEXT,
    deadline_alert_at TEXT,
    decided_by TEXT,
    decided_at TEXT,
    created_by TEXT,
    created_at TEXT,
    is_test INTEGER NOT NULL DEFAULT 0)`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS claims_incident ON claims(incident)'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'claimstore.js:48' }); } catch (x) {} }
  try { D.db.exec('CREATE INDEX IF NOT EXISTS claims_status ON claims(status)'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'claimstore.js:49' }); } catch (x) {} }
  // حقول الحادث اللي المطالبة بتحتاجها — إضافة فقط، NULL على الصفوف القديمة
  try { D.db.exec('ALTER TABLE claims ADD COLUMN deadline_alert_at TEXT'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'claimstore.js:51' }); } catch (x) {} }
  const have = new Set(D.db.prepare('PRAGMA table_info(incidents)').all().map((c) => c.name));
  for (const [c, t] of [['policy_no', 'TEXT'], ['insurer', 'TEXT'], ['claim_amount', 'REAL']]) if (!have.has(c)) { try { D.db.exec('ALTER TABLE incidents ADD COLUMN ' + c + ' ' + t); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'claimstore.js:53' }); } catch (x) {} } }
  _ok = true;
}

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const who = (u) => (u && (u.username || u.name)) || 'system';
const parse = (s, d) => { try { const v = JSON.parse(s || ''); return v == null ? d : v; } catch (e) { return d; } };

function nextSeq() {
  const r = D.db.prepare("SELECT code FROM claims WHERE code LIKE 'CLM-%' ORDER BY id DESC LIMIT 1").get();
  if (!r) return 1;
  const m = String(r.code).match(/-(\d+)$/);
  return m ? (+m[1] + 1) : 1;
}


// UJ-PAY-08-1 (٢٥ ديسمبر ٢٠٢٦): المطالبة كانت «قيمة على السجل» من غير أي ربط بالفاتورة أو بكشف الحساب.
//   كل مطالبة بتتحل لفاتورة نقلتها (نفس النقلة + نفس الطرف) — قراءة بس: مفيش أي كتابة في ledger
//   أو client_credits أو invoices. المطالبة مستند، مش فلوس.
function invoiceOf(row) {
  try {
    if (!row) return null;
    const inc = D.db.prepare('SELECT operation FROM incidents WHERE code=?').get(String(row.incident || ''));
    const op = inc && inc.operation ? String(inc.operation) : '';
    if (!op) return null;
    const r = row.party
      ? D.db.prepare("SELECT invoice_no,issue_date,due_date,total,subtotal,status FROM invoices WHERE op_code=? AND UPPER(COALESCE(party_code,''))=UPPER(?) ORDER BY id DESC LIMIT 1").get(op, String(row.party))
      : D.db.prepare('SELECT invoice_no,issue_date,due_date,total,subtotal,status FROM invoices WHERE op_code=? ORDER BY id DESC LIMIT 1').get(op);
    if (!r) return null;
    return { invoice_no: r.invoice_no, issue_date: r.issue_date || null, due_date: r.due_date || null, total: r.total == null ? null : +r.total, subtotal: r.subtotal == null ? null : +r.subtotal, status: r.status || null, op_code: op };
  } catch (e) { return null; }
}

function view(row) {
  if (!row) return null;
  const claim = {
    number: row.code, incidentCode: row.incident, date: row.date, party: row.party || '',
    amount: row.amount == null ? null : +row.amount, policy: row.policy_no || null, insurer: row.insurer || '',
    status: row.status, documents: parse(row.docs, []), notifiedAt: row.notified_at || null,
    notifyBy: row.notify_by || null, history: parse(row.history, [])
  };
  const s = CF.summary(claim) || {};
  const inv = invoiceOf(row);
  return Object.assign({}, claim, {
    invoice: inv, invoice_no: inv ? inv.invoice_no : null,
    missing: s.missing || [], daysToNotify: s.daysToNotify, late: CF.isLate(claim, new Date().toISOString()),
    decision_note: row.decision_note || null, decided_by: row.decided_by || null, decided_at: row.decided_at || null,
    created_by: row.created_by || null, created_at: row.created_at || null
  });
}

function open(incidentCode, u, input) {
  ensure();
  const inc = D.getRow('incidents', String(incidentCode || ''));
  if (!inc) throw Object.assign(new Error('الحادث غير موجود'), { status: 404 });
  const ex = D.db.prepare('SELECT * FROM claims WHERE incident=?').get(String(inc.code));
  if (ex) return { ok: true, existing: true, claim: view(ex) };
  const i = input || {};
  const amount = i.amount != null ? i.amount : (inc.claim_amount != null ? inc.claim_amount : inc.claim);
  const policy = i.policy || inc.policy_no || '';
  const insurer = i.insurer || inc.insurer || '';
  const built = CF.openFromIncident({ code: inc.code, date: inc.date, party: inc.party, amount, policy, insurer }, { seq: nextSeq() });
  if (!built.ok) throw Object.assign(new Error(built.message.ar), { status: 400 });
  const c = built.claim, now = D.now();
  D.db.prepare('INSERT INTO claims(code,incident,date,party,amount,policy_no,insurer,status,notify_by,notified_at,docs,history,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(c.number, String(inc.code), c.date, c.party || null, c.amount, c.policy, c.insurer, c.status, c.notifyBy, null, JSON.stringify(c.documents), JSON.stringify(c.history), who(u), now);
  // لو الحادث لسه مفيهوش بيانات الوثيقة/المبلغ، تتسجل عليه (نفس المصدر، مش نسخة تانية)
  try {
    const patch = {};
    if (!inc.policy_no && policy) patch.policy_no = String(policy);
    if (!inc.insurer && insurer) patch.insurer = String(insurer);
    if ((inc.claim_amount == null || inc.claim_amount === '') && amount != null) patch.claim_amount = r2(amount);
    if (Object.keys(patch).length) D.update('incidents', String(inc.code), patch, who(u));
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'claimstore.js:106' }); } catch (x) {} }
  try { D.audit(who(u), 'claim_open', 'claims', c.number, { incident: inc.code, amount: c.amount, policy: c.policy || null }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'claimstore.js:107' }); } catch (x) {} }
  D.bump();
  return { ok: true, existing: false, claim: view(D.db.prepare('SELECT * FROM claims WHERE code=?').get(c.number)) };
}

function get(code) { ensure(); return view(D.db.prepare('SELECT * FROM claims WHERE code=?').get(String(code || ''))); }

function list(q) {
  ensure();
  const o = q || {};
  let rows = D.db.prepare('SELECT * FROM claims ORDER BY id DESC LIMIT 300').all();
  if (o.status) rows = rows.filter((r) => r.status === o.status);
  if (o.incident) rows = rows.filter((r) => String(r.incident) === String(o.incident));
  // UJ-PAY-08 (2026-12-22): فلتر الطرف والتاريخ (من/إلى) جنب الحالة — القايمة كانت بالحالة بس
  const dayOf = (r) => String(r.date || r.created_at || '').slice(0, 10);
  if (o.party) rows = rows.filter((r) => String(r.party || '') === String(o.party));
  if (o.from) rows = rows.filter((r) => dayOf(r) && dayOf(r) >= String(o.from).slice(0, 10));
  if (o.to) rows = rows.filter((r) => dayOf(r) && dayOf(r) <= String(o.to).slice(0, 10));
  return rows.map(view);
}

function addDoc(code, docName, u) {
  ensure();
  const row = D.db.prepare('SELECT * FROM claims WHERE code=?').get(String(code || ''));
  if (!row) throw Object.assign(new Error('المطالبة غير موجودة'), { status: 404 });
  const c = view(row);
  const res = CF.addDocument(c, docName);
  if (!res.ok) throw Object.assign(new Error(res.message.ar), { status: 400 });
  D.db.prepare('UPDATE claims SET docs=? WHERE code=?').run(JSON.stringify(res.claim.documents), row.code);
  try { D.audit(who(u), 'claim_doc', 'claims', row.code, { doc: String(docName).slice(0, 60), missing: res.missing.length }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'claimstore.js:131' }); } catch (x) {} }
  D.bump();
  return { ok: true, claim: view(D.db.prepare('SELECT * FROM claims WHERE code=?').get(row.code)), missing: res.missing };
}

function markNotified(code, u, at) {
  ensure();
  const row = D.db.prepare('SELECT * FROM claims WHERE code=?').get(String(code || ''));
  if (!row) throw Object.assign(new Error('المطالبة غير موجودة'), { status: 404 });
  const now = at || D.now();
  D.db.prepare('UPDATE claims SET notified_at=? WHERE code=?').run(now, row.code);
  try { D.audit(who(u), 'claim_notified', 'claims', row.code, { at: now, late: CF.isLate(view(row), now) }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'claimstore.js:142' }); } catch (x) {} }
  D.bump();
  return { ok: true, claim: view(D.db.prepare('SELECT * FROM claims WHERE code=?').get(row.code)) };
}

function setStatus(code, next, u, opts) {
  ensure();
  const row = D.db.prepare('SELECT * FROM claims WHERE code=?').get(String(code || ''));
  if (!row) throw Object.assign(new Error('المطالبة غير موجودة'), { status: 404 });
  const o = opts || {};
  // الاعتماد أو الرفض قرار بشري مكتوب — الإدارة/الحسابات بس، وبسبب
  if (['مقبولة', 'مرفوضة'].includes(String(next)) && !MANAGERS.includes(u && u.role)) throw Object.assign(new Error('اعتماد أو رفض المطالبة للإدارة والحسابات'), { status: 403 });
  const res = CF.setStatus(view(row), next, { reason: o.reason, by: who(u), at: D.now() });
  if (!res.ok) throw Object.assign(new Error(res.message.ar), { status: 400 });
  const note = o.reason ? String(o.reason).slice(0, 600) : null;
  D.db.prepare('UPDATE claims SET status=?, history=?, decision_note=COALESCE(?,decision_note), decided_by=?, decided_at=? WHERE code=?')
    .run(res.claim.status, JSON.stringify(res.claim.history), note, who(u), D.now(), row.code);
  try { D.audit(who(u), 'claim_status', 'claims', row.code, { to: res.claim.status, reason: note }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'claimstore.js:159' }); } catch (x) {} }
  D.bump();
  return { ok: true, claim: view(D.db.prepare('SELECT * FROM claims WHERE code=?').get(row.code)) };
}

// مستحقة الإخطار: مفتوحة/ناقصة والمهلة لسه ما عدّتش والإخطار مش مسجل
function dueList(nowIso) {
  ensure();
  const now = nowIso || new Date().toISOString();
  return D.db.prepare("SELECT * FROM claims WHERE notified_at IS NULL AND status NOT IN ('مقبولة','مرفوضة')").all()
    .map(view).filter((c) => c.notifyBy && new Date(c.notifyBy).getTime() > new Date(now).getTime())
    .sort((a, b) => String(a.notifyBy).localeCompare(String(b.notifyBy)));
}

function overdue(nowIso) {
  ensure();
  const now = nowIso || new Date().toISOString();
  return D.db.prepare("SELECT * FROM claims WHERE notified_at IS NULL AND status NOT IN ('مقبولة','مرفوضة')").all()
    .map(view).filter((c) => c.notifyBy && new Date(c.notifyBy).getTime() <= new Date(now).getTime());
}

// تنبيه مهلة الإخطار مرة واحدة لكل مطالبة — على notify.js الموجود، مفيش نظام تنبيه جديد
function alertOverdue(nowIso) {
  ensure();
  const list = overdue(nowIso).filter((c) => !D.db.prepare('SELECT deadline_alert_at FROM claims WHERE code=?').get(c.number).deadline_alert_at);
  if (!list.length) return { alerted: 0 };
  let NT = null; try { NT = require('./notify'); } catch (e) { NT = null; }
  for (const c of list) {
    try {
      if (NT) { const to = NT.staff(['operations', 'accountant', 'admin', 'executive']); if (to.length) NT.safe(() => NT.notify(to, { title: 'مطالبة فاتت مهلة الإخطار', body: 'المطالبة ' + c.number + ' (حادث ' + c.incidentCode + ') مهلة إخطار شركة التأمين ' + String(c.notifyBy || '').slice(0, 16) + ' عدّت ومفيش إخطار مسجّل.', url: '/staff/#/incidents/' + encodeURIComponent(c.incidentCode), tag: 'claim-dl-' + c.number, kind: 'claim', ref_type: 'claims', ref_code: c.number })); }
      D.db.prepare('UPDATE claims SET deadline_alert_at=? WHERE code=?').run(D.now(), c.number);
    } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'claimstore.js:190' }); } catch (x) {} }
  }
  return { alerted: list.length, codes: list.map((c) => c.number) };
}

// ---------------------------------------------------------------- UJ-CP-11: تقرير تعويضات شهري
// تجميع المطالبات بالشهر بالنوع (نوع الحادث) والطرف والحالة، مع المبالغ والمهل.
// المصدر جدول claims نفسه (+ incidents.type) — مفيش جدول ولا رقم جديد، ومفيش أي كتابة في الحسابات.
const CAP = 50000;
function monthly(month) {
  ensure();
  const mm = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || '')) ? String(month) : String(D.now()).slice(0, 7);
  let rows = [];
  try {
    rows = D.db.prepare("SELECT c.code, c.incident, c.date, c.party, c.amount, c.insurer, c.status, c.notified_at, c.notify_by, c.created_at, i.type AS incident_type, (SELECT p.name FROM parties p WHERE p.code=c.party) AS party_name FROM claims c LEFT JOIN incidents i ON i.code=c.incident WHERE substr(COALESCE(NULLIF(c.date,''), c.created_at),1,7)=? ORDER BY c.id DESC LIMIT ?" + D.noTest('claims', 'c')).all(mm, CAP);
  } catch (e) { rows = []; }
  const nowIso = D.now();
  const overdueNow = (r) => !r.notified_at && r.notify_by && String(r.notify_by) < nowIso;
  const bucket = (k) => ({ key: k || '—', claims: 0, amount: 0, open: 0, accepted: 0, rejected: 0, notified: 0, overdue: 0 });
  const byType = new Map(), byParty = new Map(), byStatus = new Map(), byInsurer = new Map();
  const add = (m, k, r) => {
    const e = m.get(k || '—') || bucket(k); m.set(k || '—', e);
    e.claims++; e.amount = Math.round((e.amount + (Number(r.amount) || 0)) * 100) / 100;
    if (String(r.status) === 'مقبولة') e.accepted++; else if (String(r.status) === 'مرفوضة') e.rejected++; else e.open++;
    if (r.notified_at) e.notified++; if (overdueNow(r)) e.overdue++;
  };
  for (const r of rows) {
    add(byType, r.incident_type || 'غير محدد', r);
    add(byParty, r.party_name || r.party || 'بدون طرف', r);
    add(byStatus, r.status, r);
    add(byInsurer, r.insurer || 'بدون شركة', r);
  }
  const sort = (m) => [...m.values()].sort((a, b) => b.amount - a.amount);
  const t = rows.reduce((s, r) => ({ claims: s.claims + 1, amount: Math.round((s.amount + (Number(r.amount) || 0)) * 100) / 100, open: s.open + (String(r.status) === 'مقبولة' || String(r.status) === 'مرفوضة' ? 0 : 1), accepted: s.accepted + (String(r.status) === 'مقبولة' ? 1 : 0), rejected: s.rejected + (String(r.status) === 'مرفوضة' ? 1 : 0), notified: s.notified + (r.notified_at ? 1 : 0), overdue: s.overdue + (overdueNow(r) ? 1 : 0) }), { claims: 0, amount: 0, open: 0, accepted: 0, rejected: 0, notified: 0, overdue: 0 });
  return { month: mm, totals: t, by_type: sort(byType), by_party: sort(byParty), by_status: sort(byStatus), by_insurer: sort(byInsurer), rows: rows.map((r) => ({ code: r.code, incident: r.incident, date: r.date, party: r.party, party_name: r.party_name || '', amount: Number(r.amount) || 0, insurer: r.insurer || '', type: r.incident_type || '', status: r.status, notified: !!r.notified_at, overdue: overdueNow(r) })) };
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'claims') return false;
  if (!u || !STAFF.includes(u.role)) throw forbid('ملف المطالبة للموظفين');
  ensure();
  if (!p[1] && method === 'GET') return send(res, 200, { ok: true, claims: list((() => { const q = new URL(String(req.url || ''), 'http://x').searchParams; return { status: q.get('status'), party: q.get('party'), from: q.get('from'), to: q.get('to'), incident: q.get('incident') }; })()), due: dueList().length, overdue: overdue().length }), true;
  if (p[1] === 'monthly' && method === 'GET') { const q = new URLSearchParams(String(req.url || '').split('?')[1] || ''); return send(res, 200, monthly(q.get('month'))), true; }   // UJ-CP-11
  if (p[1] === 'due' && method === 'GET') return send(res, 200, { ok: true, due: dueList(), overdue: overdue() }), true;
  if (p[1] === 'open' && method === 'POST') { const b = await readBody(req) || {}; if (!b.incident) throw bad('حدد الحادث'); return send(res, 200, open(b.incident, u, b)), true; }
  if (p[1] && !p[2] && method === 'GET') { const c = get(decodeURIComponent(p[1])); if (!c) throw nf('المطالبة غير موجودة'); return send(res, 200, { ok: true, claim: c }), true; }
  const code = decodeURIComponent(p[1] || '');
  if (method === 'POST' && p[2] === 'doc') { const b = await readBody(req) || {}; if (!b.doc) throw bad('اسم المستند مطلوب'); return send(res, 200, addDoc(code, b.doc, u)), true; }
  if (method === 'POST' && p[2] === 'notify') { const b = await readBody(req) || {}; return send(res, 200, markNotified(code, u, b.at)), true; }
  if (method === 'POST' && p[2] === 'status') { const b = await readBody(req) || {}; if (!b.status) throw bad('حدد الحالة'); return send(res, 200, setStatus(code, b.status, u, { reason: b.reason })), true; }
  return false;
}

module.exports = { invoiceOf, ensure, open, get, list, addDoc, markNotified, setStatus, dueList, overdue, alertOverdue, monthly, route, view, STAFF, MANAGERS };
