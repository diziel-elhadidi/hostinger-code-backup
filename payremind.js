'use strict';
// ============================================================================
// payremind.js — تذكير سداد آلي متدرّج (بند: تذكير سداد آلي متدرّج)
//   القاعدة: النظام ينبّه ويقترح، مش يبعت لوحده من غير قرار.
//   - التذكيرات بتتولد على درجات (٣/٧/١٥/٣٠ يوم متأخر) — الدرجات من الإعدادات.
//   - كل تذكير بيتسجل بنصه العربي والإنجليزي وقت توليده، فلو القالب اتغيّر بعدين السجل بيفضل زي ما اتبعت.
//   - الاستحقاق بيتحسب من duedate.js (نفس معادلة قايمة التحصيل).
//   - إيقاف تلقائي: مستند اتصفّى = مفيش تذكير جديد، وكل تذكير لسه «مستحق» بيتوقف بسبب مكتوب.
//   - الإرسال نفسه (إيميل/واتساب) مش من هنا: run() بيرجّع التذكيرات المستحقة، والإرسال بيمر
//     من مسار الإرسال المعتمد. مفيش رسالة بتطلع لعميل من غير قرار ومحتوى معتمد.
//
//   GET  /api/pay-reminders?date=YYYY-MM-DD      المستحقات + التذكيرات المسجلة
//   POST /api/pay-reminders/run  {date}          يولّد المستحق الناقص + يوقف اللي اتصفّى
//   POST /api/pay-reminders/sent {id}            يسجل إن التذكير اتبعت (مين وامتى)
//   GET  /api/pay-reminders/templates            القوالب بالعربي والإنجليزي
// ============================================================================
const { day, daysBetween, dueOf } = require('./duedate');

// PAYREMIND-UTC-DAY (بند 316): المرجع كان `new Date().toISOString().slice(0,10)` = يوم UTC.
// بين ١٢ و٢ فجر القاهرة (UTC+2) اليوم في UTC لسه إمبارح، فـdays_late بيقل بيوم والشريحة (٣/٧/١٥/٣٠)
// بتتأخر يوم كامل. مصدر «النهاردة» في النظام كله هو dzday (Africa/Cairo) — مفيش نسخة تانية هنا.
function todayCairo(when) {
  try { const v = require('./cairoday').todayISO(when); if (v) return v; } catch (e) { /* fallback تحت */ }
  return new Date().toISOString().slice(0, 10);
}

let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit, getSettings: d.getSettings, noTest: d.noTest };
  try { ensure(); } catch (e) { console.error('payremind.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS pay_reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    doc_kind TEXT NOT NULL, doc TEXT NOT NULL, client TEXT, client_name TEXT,
    tier INTEGER NOT NULL, days_late INTEGER, amount REAL, due_date TEXT,
    state TEXT NOT NULL DEFAULT 'مستحق', body_ar TEXT, body_en TEXT,
    created_at TEXT, sent_at TEXT, sent_by TEXT, stop_reason TEXT)`);
  x.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ix_pay_reminders_doc_tier ON pay_reminders(doc_kind, doc, tier)');
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_pay_reminders_state ON pay_reminders(state)');
}

const TIERS_DEFAULT = [3, 7, 15, 30];
// UJ-PAY-02-2 (2026-12-22): تذكير قبل الميعاد كمان — الدرجات دي أيام قبل الاستحقاق (كان بعد التأخير بس)
const TIERS_BEFORE_DEFAULT = [7, 3, 1];
function tiersBefore() {
  let t = null;
  try { const s = (DB().getSettings && DB().getSettings()) || {}; t = s.payremind && s.payremind.tiers_before; } catch (e) { t = null; }
  const arr = Array.isArray(t) ? t.map(Number).filter(n => Number.isFinite(n) && n > 0) : [];
  return (arr.length ? arr : TIERS_BEFORE_DEFAULT).slice().sort((a, b) => a - b);
}
// باقي N يوم على الاستحقاق → أقرب درجة لسه ما فاتتش (سالبة عشان ماتتلخبطش مع درجات التأخير)
function tierBeforeFor(daysLeft, list) {
  const L = (list || tiersBefore()).filter(n => n >= Number(daysLeft));
  return L.length ? -Math.min(...L) : null;
}
function tiers() {
  let t = null;
  try { const s = (DB().getSettings && DB().getSettings()) || {}; t = s.payremind && s.payremind.tiers; } catch (e) { t = null; }
  const arr = Array.isArray(t) ? t.map(Number).filter(n => Number.isFinite(n) && n > 0) : [];
  return (arr.length ? arr : TIERS_DEFAULT).slice().sort((a, b) => a - b);
}
// أعلى درجة وصلها المستند: ١٠ أيام متأخر = درجة ٧ (مش ٣ تاني)
function tierFor(daysLate, list) {
  const L = (list || tiers()).filter(n => n <= Number(daysLate));
  return L.length ? Math.max(...L) : null;
}

// القوالب — عربي وإنجليزي، والمتغيرات بين أقواس
const TEMPLATES = {
  3: {
    ar: 'الأستاذ/ة {client}، تحية طيبة. مستحق عليكم مبلغ {amount} ج.م عن {doc} كان ميعاده {due}، ومضى عليه {days} يوم. برجاء المراجعة والسداد في أقرب وقت. شكراً لتعاملكم مع ديزل.',
    en: 'Dear {client}, a balance of EGP {amount} for {doc} was due on {due} and is now {days} days overdue. Kindly review and settle at your earliest convenience. Thank you for working with Diziel.'
  },
  7: {
    ar: 'الأستاذ/ة {client}، تذكير ثانٍ: مبلغ {amount} ج.م عن {doc} مستحق منذ {due} ({days} يوم). لو هناك استفسار أو مشكلة في المستند، كلّمنا وحدد لنا موعد السداد. ديزل.',
    en: 'Dear {client}, second reminder: EGP {amount} for {doc} has been due since {due} ({days} days). If there is a query or a document issue, please contact us to agree a payment date. Diziel.'
  },
  15: {
    ar: 'الأستاذ/ة {client}، المبلغ {amount} ج.م عن {doc} متأخر {days} يوم (ميعاد الاستحقاق {due}). بنطلب تحديد موعد سداد مكتوب خلال ٧ أيام، وإلا هيتم إيقاف الطلبات الجديدة لحين التسوية. إدارة الحسابات — ديزل.',
    en: 'Dear {client}, EGP {amount} for {doc} is now {days} days overdue (due {due}). We ask for a written payment date within 7 days; otherwise new requests will be held until the account is settled. Accounts Department — Diziel.'
  },
  30: {
    ar: 'الأستاذ/ة {client}، المبلغ {amount} ج.م عن {doc} متأخر {days} يوم. الملف اتحول لمسؤول التحصيل للمتابعة المباشرة. برجاء التواصل على أقرب وقت لتسوية الحساب. إدارة ديزل.',
    en: 'Dear {client}, EGP {amount} for {doc} is now {days} days overdue. The file has been passed to our collections officer for direct follow-up. Please contact us as soon as possible to settle the account. Diziel Management.'
  }
};
// UJ-PAY-02-2: قوالب ما قبل الميعاد — نبرة ودّية، مفيش مطالبة قبل الاستحقاق
TEMPLATES[-7] = {
  ar: 'الأستاذ/ة {client}، تذكير ودّي: مبلغ {amount} ج.م عن {doc} ميعاد استحقاقه {due}، باقي {days} يوم. لو تحب نرتب موعد السداد أو فيه استفسار على المستند، كلّمنا. شكراً لتعاملكم مع ديزل.',
  en: 'Dear {client}, a friendly note: EGP {amount} for {doc} is due on {due} ({days} days from now). If you would like to agree a payment date or have a query about the document, please contact us. Thank you for working with Diziel.'
};
TEMPLATES[-3] = {
  ar: 'الأستاذ/ة {client}، مبلغ {amount} ج.م عن {doc} ميعاده {due}، باقي {days} يوم على الاستحقاق. برجاء المراجعة والتجهيز، ولو فيه أي استفسار كلّمنا قبل الميعاد. ديزل.',
  en: 'Dear {client}, EGP {amount} for {doc} is due on {due}, {days} days from now. Kindly review and prepare payment; if anything is unclear, please contact us before the due date. Diziel.'
};
TEMPLATES[-1] = {
  ar: 'الأستاذ/ة {client}، تذكير: مبلغ {amount} ج.م عن {doc} ميعاده بكرة ({due}). لو السداد اتنفذ بلّغنا بالمرجع عشان نسجله. ديزل.',
  en: 'Dear {client}, reminder: EGP {amount} for {doc} is due tomorrow ({due}). If payment is already made, please share the reference so we can record it. Diziel.'
};
function templateOf(tier) { return TEMPLATES[tier] || null; }
function render(tpl, vars) {
  if (!tpl) return null;
  return String(tpl).replace(/\{(client|doc|amount|days|due)\}/g, (m, k) => String(vars[k] == null ? '' : vars[k]));
}
const money = (n) => { const v = Number(n) || 0; return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };

// المستحقات: بوليصات سارية لسه فيها مبلغ، وميعادها معروف
function receivables(today) {
  const x = DB();
  const t = day(today) || todayCairo();
  let base = [];
  try {
    base = x.db.prepare(
      'SELECT b.id AS bol_id, b.bol_no, b.snapshot, o.code AS op_code, o.delivery_date, ' +
      'f.code AS offer_code, f.client, f.pay_due_date, f.credit_days, p.credit_days AS party_credit_days, p.name AS client_name ' +
      "FROM bols b JOIN operations o ON o.code=b.op_code JOIN offers f ON f.code=o.offer " +
      "LEFT JOIN parties p ON p.code=f.client WHERE b.status='valid'" + (x.noTest ? x.noTest('bols', 'b') : '') + ' ORDER BY b.id DESC LIMIT 5000'
    ).all();
  } catch (e) { return []; }
  const out = [];
  for (const r of base) {
    let sn = {}; try { sn = JSON.parse(r.snapshot || '{}'); } catch (e) { sn = {}; }
    const total = Number((sn.money || sn).client_prevat) || 0;
    if (!(total > 0)) continue;
    let paid = 0;
    try { paid = Number(x.db.prepare("SELECT COALESCE(SUM(amount),0) s FROM bol_payments WHERE bol_id=? AND status='مدفوعة'").get(r.bol_id).s) || 0; } catch (e) { require('./moneyfail').throwMoney('payremind.js:98', e, { bol: r.bol_no, op: r.op_code }); }   // كان paid = 0: التذكير كان بيطلب المبلغ كامل بدل المتبقي
    const remaining = Math.round((total - paid) * 100) / 100;
    const d = dueOf(r);
    if (!(remaining > 0) || !d.due) continue;
    const late = daysBetween(t, d.due);
    out.push({ doc_kind: 'بوليص', doc: String(r.bol_no), client: r.client || null, client_name: r.client_name || '', total, paid, remaining, due: d.due, due_src: d.src, days_late: late == null ? null : late, op_code: r.op_code || '' });
  }
  out.sort((a, b) => (b.days_late || 0) - (a.days_late || 0));
  return out;
}

function pendingRows() {
  // UI-113: الرقم مع التذكير — من غيره الشاشة بتعلّم «اتبعت» ومفيش طريق فعلي للعميل.
  try {
    const x = DB();
    const rows = x.db.prepare("SELECT * FROM pay_reminders WHERE state='مستحق' ORDER BY tier DESC, id DESC").all();
    const ph = new Map();
    try { for (const p of x.db.prepare('SELECT code, phone, phone2 FROM parties').all()) ph.set(String(p.code || ''), String(p.phone || p.phone2 || '')); } catch (e) { }
    return rows.map(r => Object.assign({}, r, { client_phone: ph.get(String(r.client || '')) || '' }));
  } catch (e) { return []; }
}
function allRows(limit) { try { return DB().db.prepare('SELECT * FROM pay_reminders ORDER BY id DESC LIMIT ?').all(Math.min(500, Math.max(1, Number(limit) || 200))); } catch (e) { return []; } }

// إيقاف اللي اتصفّى — بيرجع اللي اتوقف
function stopSettled(today) {
  const x = DB(); const t = day(today) || todayCairo();
  const live = new Map(receivables(t).map(r => [r.doc, r]));
  const stopped = [];
  for (const p of pendingRows()) {
    const liveRow = live.get(String(p.doc));
    const settled = !liveRow || !(liveRow.remaining > 0);
    if (!settled) continue;
    x.db.prepare("UPDATE pay_reminders SET state='موقوف', stop_reason=? WHERE id=?").run('اتصفّى — مفيش مبلغ باقي على المستند', p.id);
    stopped.push({ id: p.id, doc: p.doc, tier: p.tier });
  }
  return stopped;
}

// توليد المستحق: لكل مستند، درجة واحدة بس (أعلى درجة وصلها)، ومرة واحدة
function generate(today, user) {
  const x = DB(); const t = day(today) || todayCairo();
  ensure();
  const list = tiers();
  const stopped = stopSettled(t);
  const created = [], skipped = [];
  const rows = receivables(t).filter(r => r.days_late != null && r.days_late >= Math.min(...list));
  for (const r of rows) {
    const tier = tierFor(r.days_late, list);
    if (!tier) continue;
    const exists = x.db.prepare('SELECT id FROM pay_reminders WHERE doc_kind=? AND doc=? AND tier=?').get(r.doc_kind, r.doc, tier);
    if (exists) { skipped.push({ doc: r.doc, tier, why: 'متولّد قبل كده' }); continue; }
    const tpl = templateOf(tier) || {};
    const vars = { client: r.client_name || r.client || '', doc: r.doc, amount: money(r.remaining), days: r.days_late, due: r.due };
    const at = (x.now && x.now()) || new Date().toISOString();
    x.db.prepare('INSERT INTO pay_reminders(doc_kind,doc,client,client_name,tier,days_late,amount,due_date,state,body_ar,body_en,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(r.doc_kind, r.doc, r.client, r.client_name, tier, r.days_late, r.remaining, r.due, 'مستحق', render(tpl.ar, vars), render(tpl.en, vars), at);
    created.push({ doc: r.doc, client: r.client_name, tier, days_late: r.days_late, amount: r.remaining, due: r.due });
  }
  // UJ-PAY-02-2: تذكير قبل الميعاد — المستندات اللي لسه ما استحقتش وقربت
  const listB = tiersBefore();
  const soon = receivables(t).filter(r => r.days_late != null && r.days_late < 0 && -r.days_late <= Math.max.apply(null, listB));
  for (const r of soon) {
    const tier = tierBeforeFor(-r.days_late, listB);
    if (!tier) continue;
    const exists = x.db.prepare('SELECT id FROM pay_reminders WHERE doc_kind=? AND doc=? AND tier=?').get(r.doc_kind, r.doc, tier);
    if (exists) { skipped.push({ doc: r.doc, tier, why: 'متولّد قبل كده' }); continue; }
    const tpl = templateOf(tier) || {};
    const vars = { client: r.client_name || r.client || '', doc: r.doc, amount: money(r.remaining), days: -r.days_late, due: r.due };
    const at = (x.now && x.now()) || new Date().toISOString();
    x.db.prepare('INSERT INTO pay_reminders(doc_kind,doc,client,client_name,tier,days_late,amount,due_date,state,body_ar,body_en,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(r.doc_kind, r.doc, r.client, r.client_name, tier, r.days_late, r.remaining, r.due, 'مستحق', render(tpl.ar, vars), render(tpl.en, vars), at);
    created.push({ doc: r.doc, client: r.client_name, tier, days_late: r.days_late, amount: r.remaining, due: r.due, before_due: true });
  }
  if (created.length || stopped.length) { try { x.audit((user && u_name(user)) || 'payremind', 'pay_reminders_run', 'pay_reminders', '', { created: created.length, stopped: stopped.length, date: t }); } catch (e) { } }
  return { date: t, tiers: list, tiers_before: listB, created_count: created.length, created, stopped, skipped_count: skipped.length, skipped };
}
const u_name = (u) => String((u && (u.username || u.name)) || '').trim();

function markSent(id, user) {
  const x = DB(); ensure();
  const r = x.db.prepare('SELECT * FROM pay_reminders WHERE id=?').get(Number(id));
  if (!r) { const e = new Error('التذكير غير موجود'); e.status = 404; throw e; }
  if (r.state === 'موقوف') { const e = new Error('التذكير موقوف (المستند اتصفّى) — مش هيتسجل كمُرسل'); e.status = 400; throw e; }
  x.db.prepare("UPDATE pay_reminders SET state='اتبعت', sent_at=?, sent_by=? WHERE id=?").run((x.now && x.now()) || new Date().toISOString(), u_name(user) || 'system', r.id);
  return { ok: true, id: r.id, doc: r.doc, tier: r.tier };
}

function overview(date) {
  ensure();
  const t = day(date) || todayCairo();
  const list = tiers();
  const recv = receivables(t);
  const dueNow = recv.filter(r => r.days_late != null && r.days_late >= Math.min(...list))
    .map(r => Object.assign({}, r, { tier: tierFor(r.days_late, list) }));
  return { date: t, tiers: list, receivable_count: recv.length, due_count: dueNow.length, due: dueNow, pending: pendingRows(), recent: allRows(100) };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'pay-reminders') return false;
  const role = String((u && u.role) || '');
  const SEE = ['admin', 'reviewer', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'followup'];
  const RUN = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr'];
  if (!SEE.includes(role)) throw forbid('تذكيرات السداد للحسابات والإدارة');
  if (method === 'GET' && p[1] === 'templates') return send(res, 200, { tiers: tiers(), templates: TEMPLATES }), true;
  if (method === 'GET' && !p[1]) { const q = new URL(req.url, 'https://x').searchParams.get('date') || ''; return send(res, 200, overview(q)), true; }
  if (method === 'POST' && p[1] === 'run') { if (!RUN.includes(role)) throw forbid('توليد التذكيرات للحسابات والإدارة'); const b = await readBody(req); return send(res, 200, generate(b && b.date, u)), true; }
  if (method === 'POST' && p[1] === 'sent') { if (!RUN.includes(role)) throw forbid('تسجيل الإرسال للحسابات والإدارة'); const b = await readBody(req); return send(res, 200, markSent(b && b.id, u)), true; }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, tiers, tiersBefore, tierFor, TEMPLATES, templateOf, render, receivables, generate, stopSettled, markSent, overview, todayCairo };
