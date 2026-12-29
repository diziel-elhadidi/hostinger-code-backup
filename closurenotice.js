'use strict';
// ============================================================================
// closurenotice.js — UJ-TR-04 «إشعار الإغلاق» (قسم: إنهاء الخدمة وحذف البيانات · الدور: عميل)
//
// المشكلة: طلب إغلاق/حذف حساب العميل كان بيتبلّغ بيه **المدراء بس**؛ العميل نفسه ماكانش بياخد
// إشعار مكتوب يقول إيه اللي هيحصل وامتى وإيه اللي هيتحفظ وإزاي يتراجع — وده اللي البند بيقفله.
//
// اللي بيعمله:
//   إشعار مبدئي  → عند تسجيل طلب الحذف: التاريخ المتوقع + الالتزامات المفتوحة + اللي هيتحذف
//                  واللي القانون بيلزمنا نحتفظ بيه (١٢ شهر — قرار محمد) + إزاي يلغي الطلب.
//   إشعار نهائي  → عند التنفيذ: الحساب اتقفل، والمحتفظ بيه، وطريقة التواصل.
//   كل إشعار بيتسجل في closure_notices (صف واحد لكل إشعار) وبيتبعت للمستخدم نفسه،
//   والعميل بيقرا إشعاراته من بوابته: GET /api/portal/closure-notice.
//   الإلغاء بيعلّم الإشعار «ملغي» — مفيش إشعار شغال على طلب ملغي.
// ============================================================================
const D = require('./db');

const RETENTION_MONTHS = 12;   // قرار محمد: الاحتفاظ ١٢ شهر للمستندات (pre-launch-policy-decisions)
const KINDS = ['مبدئي', 'نهائي'];
const S = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS closure_notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    username TEXT,
    party_code TEXT,
    request_id INTEGER,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    due_at TEXT,
    reason TEXT,
    status TEXT NOT NULL DEFAULT 'مرسل',
    created_at TEXT NOT NULL,
    created_by TEXT
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_closure_user ON closure_notices(user_id, status)');
  _ready = true;
}

function text(kind, o) {
  const due = String(o && o.due_at || '').slice(0, 10);
  const dues = (o && o.dues && o.dues.length) ? o.dues : null;
  if (kind === 'مبدئي') {
    const lines = [
      'طلبك بإغلاق حسابك اتسجل' + (due ? ' — التنفيذ بعد ٣٠ يوم في ' + due : ' — التنفيذ بعد ٣٠ يوم') + '.',
      'حسابك شغال لحد التنفيذ، وتقدر تلغي الطلب من «حسابي» في أي وقت قبل التاريخ ده.',
      'اللي بيتحذف: بيانات الحساب الشخصية وبيانات الدخول والجلسات.',
      'اللي بيتحفظ: المستندات والبيانات المالية لمدة ' + RETENTION_MONTHS + ' شهر — القانون بيلزمنا بالاحتفاظ بيها.',
    ];
    if (dues) lines.push('التزامات لسه مفتوحة لازم تتقفل قبل التنفيذ: ' + dues.join(' · ') + '.');
    return { title: 'إشعار إغلاق حسابك', body: lines.join('\n') };
  }
  const lines = [
    'حسابك اتقفل' + (due ? ' في ' + due : '') + ' بناءً على طلبك.',
    'بيانات الدخول اتعمّت والجلسات اتقفلت.',
    'المستندات والبيانات المالية محفوظة لمدة ' + RETENTION_MONTHS + ' شهر حسب القانون، وبعدها بتتمسح.',
    'لو محتاج حاجة من مستنداتك أو عندك استفسار، كلّم التشغيل.',
  ];
  return { title: 'تم إغلاق حسابك', body: lines.join('\n') };
}

// إرسال إشعار إغلاق (بيعمل صف + بيبعت للمستخدم نفسه + تدقيق)
function send(userId, opts) {
  ensure();
  const o = opts || {};
  const kind = KINDS.includes(String(o.kind)) ? String(o.kind) : 'مبدئي';
  const t = text(kind, o);
  const at = D.now();
  const username = S(o.username, 80) || null;
  const party = S(o.party_code, 40) || null;
  const r = D.db.prepare('INSERT INTO closure_notices(user_id,username,party_code,request_id,kind,title,body,due_at,reason,status,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(Number(userId) || null, username, party, o.request_id == null ? null : Number(o.request_id), kind, t.title, t.body, o.due_at ? String(o.due_at).slice(0, 30) : null, S(o.reason, 300) || null, 'مرسل', at, S(o.by, 80) || 'system');
  const id = Number(r.lastInsertRowid);
  // الإشعار للمستخدم نفسه (مش للمدراء) — ده اللي كان ناقص
  let delivered = false;
  try {
    const NT = require('./notify');
    const ids = [Number(userId)].filter((x) => x > 0);
    if (ids.length) { NT.safe(() => NT.notify(ids, { title: t.title, title_en: kind === 'مبدئي' ? 'Your account closure notice' : 'Your account is closed', body: t.body, body_en: kind === 'مبدئي' ? 'Your account closure request is registered; it takes effect after 30 days.' : 'Your account has been closed.', url: '/portal/#/me', tag: 'closure-' + id, type: 'account' })); delivered = true; }
  } catch (e) { require('./procsafe').note('swallowed_notify:closure', e, { where: 'closurenotice.send' }); }
  try { D.audit(S(o.by, 80) || 'system', 'closure_notice_' + (kind === 'مبدئي' ? 'initial' : 'final'), 'users', String(userId || ''), { notice: id, request_id: o.request_id == null ? null : Number(o.request_id), delivered }); } catch (e) { }
  return { id, kind, title: t.title, body: t.body, delivered };
}

// إلغاء الطلب: إشعاراته المبدئية بتتقفل
function cancelFor(userId, requestId, by) {
  ensure();
  const r = D.db.prepare("UPDATE closure_notices SET status='ملغي' WHERE user_id=? AND status='مرسل' AND kind='مبدئي'" + (requestId == null ? '' : ' AND request_id=?')).run(...(requestId == null ? [Number(userId)] : [Number(userId), Number(requestId)]));
  try { D.audit(S(by, 80) || 'system', 'closure_notice_cancelled', 'users', String(userId || ''), { n: r.changes }); } catch (e) { }
  return Number(r.changes) || 0;
}

function listFor(userId, opts) {
  ensure();
  const o = opts || {};
  const rows = D.db.prepare('SELECT id,kind,title,body,due_at,status,created_at FROM closure_notices WHERE user_id=? ORDER BY id DESC LIMIT ?').all(Number(userId), Math.min(Number(o.limit) || 20, 100));
  return { notices: rows, retention_months: RETENTION_MONTHS };
}

// GET /api/portal/closure-notice — إشعارات العميل هو بس
function serve(p, method, ctx) {
  const { u, res, send: reply, bad } = ctx;
  if (!(p[0] === 'portal' && p[1] === 'closure-notice' && !p[2])) return false;
  if (!u) throw bad('سجّل الدخول');
  if (method !== 'GET') throw bad('قراءة بس.');
  return reply(res, 200, listFor(u.id)), true;
}

module.exports = { RETENTION_MONTHS, KINDS, ensure, text, send, cancelFor, listFor, serve };
