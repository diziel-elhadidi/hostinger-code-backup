'use strict';
// moneyreview.js — 2026-12-18 (قرار محمد: «محاسب يعتمد ومديره يراجع وراه»)
// القاعدة: اعتماد المحاسب يسري فورًا (لا ينتظر موافقة مسبقة)، ويدخل قائمة «مراجعة المدير».
// المدير يراجع أو يعكس، والاعتماد يظل مسجلًا باسم المحاسب. لو لم تُراجع خلال المدة (٢ يوم) → تنبيه.
// الاعتماد نفسه ما يتغيرش هنا: هذا الملف يسجل المراجعة اللاحقة فقط.
// db يُطلب وقت الاستخدام فقط — حتى تُختبر القاعدة النقية دون قاعدة بيانات.
const db = () => require('./db');

const STATUS = { WAIT: 'بانتظار المراجعة', DONE: 'مراجع', REVERSED: 'معكوس' };
const DEFAULT_DAYS = 2;

function ensure() {
  const D = db();
  D.db.exec(`CREATE TABLE IF NOT EXISTS money_reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    amount REAL NOT NULL DEFAULT 0,
    cur TEXT NOT NULL DEFAULT 'EGP',
    approved_by TEXT NOT NULL,
    approved_at TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'بانتظار المراجعة',
    reviewed_by TEXT, reviewed_at TEXT, review_note TEXT,
    reversed_by TEXT, reversed_at TEXT, reverse_reason TEXT,
    is_test INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`);
  D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS money_reviews_u ON money_reviews(entity, entity_id)');
  D.db.exec('CREATE INDEX IF NOT EXISTS money_reviews_s ON money_reviews(status, id DESC)');
}

// هل هذا المعتمد محتاج مراجعة لاحقة؟ (محاسب غير مدير)
function needsReview(user) {
  const u = user || {};
  return String(u.role || '') === 'accountant' && !u.lead;
}

// تسجيل بعد اعتماد ناجح. لا يرمي: المراجعة اللاحقة لا تُسقط الاعتماد.
function addIfNeeded({ entity, code, amount, cur, user, isTest }) {
  const D = db();
  try {
    if (!needsReview(user)) return null;
    ensure();
    const at = new Date().toISOString();
    D.db.prepare('INSERT INTO money_reviews(entity,entity_id,amount,cur,approved_by,approved_at,status,is_test,created_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(entity,entity_id) DO NOTHING')
      .run(String(entity), String(code), Number(amount) || 0, String(cur || 'EGP'), String(user.username || user.name || ''), at, STATUS.WAIT, isTest ? 1 : 0, at);
    D.audit(user.username || '-', 'money_review_queued', entity, String(code), { amount: Number(amount) || 0, cur: cur || 'EGP' });
    return { ok: true };
  } catch (e) { try { require('./procsafe').note('money_review_add', e, { where: 'moneyreview.add' }); } catch (x) {} return null; }
}

function pending() {
  const D = db();
  ensure();
  return D.db.prepare("SELECT * FROM money_reviews WHERE status=? ORDER BY id").all(STATUS.WAIT);
}

function stale(days) {
  const D = db();
  ensure();
  const d = Number(days) > 0 ? Number(days) : DEFAULT_DAYS;
  const cut = new Date(Date.now() - d * 86400000).toISOString();
  return D.db.prepare("SELECT * FROM money_reviews WHERE status=? AND approved_at < ? ORDER BY id").all(STATUS.WAIT, cut);
}

function markReviewed(id, u, note) {
  const D = db();
  ensure();
  const r = D.db.prepare('SELECT * FROM money_reviews WHERE id=?').get(+id);
  if (!r) { const e = new Error('المراجعة غير موجودة'); e.status = 404; throw e; }
  if (r.status !== STATUS.WAIT) { const e = new Error('الحركة دي اتراجعت أو اتعكست بالفعل'); e.status = 400; throw e; }
  D.db.prepare('UPDATE money_reviews SET status=?, reviewed_by=?, reviewed_at=?, review_note=? WHERE id=?').run(STATUS.DONE, u.username, new Date().toISOString(), String(note || '').slice(0, 300) || null, r.id);
  D.audit(u.username, 'money_review_ok', r.entity, r.entity_id, { approved_by: r.approved_by, amount: r.amount });
  return { ok: true };
}

// عكس الاعتماد: يُلغي أثر الحركة على حسابها، ويظل الاعتماد مسجلًا باسم المحاسب.
function reverse(id, u, reason) {
  const D = db();
  ensure();
  const why = String(reason || '').trim();
  if (why.length < 3) { const e = new Error('اكتب سبب العكس (٣ أحرف على الأقل)'); e.status = 400; throw e; }
  const r = D.db.prepare('SELECT * FROM money_reviews WHERE id=?').get(+id);
  if (!r) { const e = new Error('المراجعة غير موجودة'); e.status = 404; throw e; }
  if (r.status !== STATUS.WAIT) { const e = new Error('الحركة دي اتراجعت أو اتعكست بالفعل'); e.status = 400; throw e; }
  const at = new Date().toISOString();
  D.tx(() => {
    if (r.entity === 'expenses') D.update('expenses', r.entity_id, { status: 'ملغى', decided_by: u.name || u.username, decided_at: at.slice(0, 10), decision_note: 'عكس اعتماد المحاسب: ' + why }, u.username);
    else if (r.entity === 'ledger') D.update('ledger', r.entity_id, { void: 'نعم', void_reason: 'عكس اعتماد المحاسب: ' + why, void_by: u.name || u.username, void_at: at.slice(0, 10) }, u.username);
    else if (r.entity === 'custody') D.update('custody', r.entity_id, { void: 'نعم', void_reason: 'عكس اعتماد المحاسب: ' + why, void_by: u.name || u.username, void_at: at.slice(0, 10) }, u.username);
    else if (r.entity === 'shortages') D.update('shortages', r.entity_id, { status: 'ملغى', decided_by: u.name || u.username, decided_at: at.slice(0, 10), decision_note: 'عكس اعتماد المحاسب: ' + why }, u.username);
    D.db.prepare('UPDATE money_reviews SET status=?, reversed_by=?, reversed_at=?, reverse_reason=? WHERE id=?').run(STATUS.REVERSED, u.username, at, why.slice(0, 300), r.id);
    D.audit(u.username, 'money_review_reversed', r.entity, r.entity_id, { approved_by: r.approved_by, amount: r.amount, reason: why.slice(0, 200) });
  });
  return { ok: true };
}

// تنبيه للمدير على المراجعات المتأخرة (يستخدمه دور مجدول يوميًا).
function alertStale(days) {
  const D = db();
  const rows = stale(days);
  if (!rows.length) return { count: 0 };
  try {
    const NT = require('./notify');
    const ids = D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('acc_mgr','admin')").all().map((x) => x.id);
    const total = rows.reduce((a, x) => a + (Number(x.amount) || 0), 0);
    if (ids.length) NT.safe(() => NT.notify(ids, { title: 'مراجعة اعتمادات متأخرة', body: rows.length + ' اعتماد من محاسبين مستني مراجعتك (إجمالي ' + total.toLocaleString('en-US') + ' جنيه) — من أكثر من ' + (Number(days) || DEFAULT_DAYS) + ' يوم.', url: '/staff/#/approvals', tag: 'money-review-stale' , type: 'approvals'}));
    D.audit('النظام', 'money_review_stale', 'money_reviews', String(rows.length), { days: Number(days) || DEFAULT_DAYS, total: total });
  } catch (e) { /* التنبيه ليس شرطًا */ }
  return { count: rows.length, total: rows.reduce((a, x) => a + (Number(x.amount) || 0), 0) };
}

// مسار الشاشة: قائمة مراجعة المدير + قرار المراجعة/العكس (مدير الحسابات ومدير النظام).
async function route({ res, p, method, u, send, readBody, forbid, nf, bad }) {
  if (!p || p[0] !== 'money-reviews') return false;
  if (!u || !require('./scope').moneyBoss(u)) throw forbid('مراجعة اعتمادات المحاسبين لمدير الحسابات ومدير النظام فقط');
  if (method === 'GET' && !p[1]) return send(res, 200, { reviews: pending(), stale: stale(DEFAULT_DAYS).map((x) => x.id) }), true;
  if (method === 'POST' && p[1] && p[2] === 'review') { const b = (await readBody({})) || {}; return send(res, 200, markReviewed(p[1], u, b.note)), true; }
  if (method === 'POST' && p[1] && p[2] === 'reverse') { const b = (await readBody({})) || {}; return send(res, 200, reverse(p[1], u, b.reason)), true; }
  throw nf();
}

module.exports = { ensure, needsReview, addIfNeeded, pending, stale, markReviewed, reverse, alertStale, route, STATUS, DEFAULT_DAYS };
