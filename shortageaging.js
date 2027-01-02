'use strict';
// ============================================================================
// shortageaging.js — UJ-OPS-10 (٢ يناير ٢٠٢٧)
// بلاغ عجز فاضل «بانتظار القرار» أقدم من ٧ أيام ⇒ تنبيه لغرفة الحسابات.
// القاعدة (قرار main): مفيش أي تغيير في قواعد القرار ولا في المبالغ — تنبيه بس.
//   · مابيتكررش كل يوم: مرة عند تجاوز ٧ أيام، وبعدها كل ٧ أيام كحد أقصى.
//   · البلاغ اللي اتقفل بيخرج فورًا (الفحص بيقرا الحالة الحالية كل مرة).
//   · الرسالة: كود البلاغ · النقلة · المبلغ · عدد الأيام · ومين عليه القرار دلوقتي.
// ============================================================================
const D = require('./db');

const WAIT = 'بانتظار القرار';
const DAY_MS = 24 * 3600 * 1000;
const AFTER_DAYS = 7;
let _ready = false;
function ensure() {
  if (_ready) return;
  try { const have = new Set(D.db.prepare('PRAGMA table_info(shortages)').all().map((r) => r.name));
    if (!have.has('aging_notified_at')) D.db.exec('ALTER TABLE shortages ADD COLUMN aging_notified_at TEXT'); } catch (e) { /* الجدول مش موجود على قاعدة قديمة */ }
  _ready = true;
}
const day = (v) => { const t = Date.parse(String(v || '')); return isNaN(t) ? null : t; };
const iso = (ms) => new Date(ms).toISOString();

// مين عليه القرار دلوقتي: المحاسب أو مدير النظام — واللي سجّل البلاغ مستثنى (claims.js:222)
function deciderNote() { return 'الحسابات (محاسب أو مدير النظام) — مش اللي سجّل البلاغ'; }

function amountText(x) {
  const c = x.c_amount == null ? null : +x.c_amount, s = x.s_amount == null ? null : +x.s_amount;
  if (c == null && s == null) return 'لسه ما اتحددش (البلاغ مستني قرار)';
  const parts = []; if (c > 0) parts.push('على العميل ' + c + ' ج'); if (s > 0) parts.push('على المورد ' + s + ' ج');
  return parts.join(' · ') || 'صفر';
}

function sweep(opt) {
  const o = opt || {};
  const db = o.db || D.db;
  const NT = o.notify || require('./notify');
  const audit = o.audit || ((...a) => { try { D.audit(...a); } catch (e) {} });
  if (!o.db) ensure();
  const nowMs = o.now ? day(o.now) : Date.now();
  if (nowMs == null) return { notified: 0, checked: 0 };
  let rows = [];
  // قاعدة قديمة/ستَب ممكن يكون مفيهاش is_test — الفلتر بيتضاف بس لو العمود موجود
  const _hasTest = (() => { try { return db.prepare('PRAGMA table_info(shortages)').all().some((c) => c.name === 'is_test'); } catch (e) { return false; } })();
  try { rows = db.prepare("SELECT * FROM shortages WHERE COALESCE(status,'')=?" + (_hasTest ? ' AND COALESCE(is_test,0)=0' : '')).all(WAIT); }
  catch (e) { return { notified: 0, checked: 0, error: String((e && e.message) || e) }; }
  let notified = 0;
  for (const x of rows) {
    const born = day(x.created_at) ?? day(x.created) ?? null;
    if (born == null) continue;
    const ageDays = Math.floor((nowMs - born) / DAY_MS);
    if (ageDays < AFTER_DAYS) continue;
    const last = day(x.aging_notified_at);
    if (last != null && (nowMs - last) < AFTER_DAYS * DAY_MS) continue;   // مفيش تكرار قبل ٧ أيام
    const msg = 'بلاغ عجز ' + x.code + ' — النقلة ' + (x.operation || '—') + ' — المبلغ: ' + amountText(x) +
      ' — مفتوح ' + ageDays + ' يوم — القرار على: ' + deciderNote();
    let sent = false;
    try {
      const ids = (o.recipients && o.recipients.length ? o.recipients : (NT.staffExact(['accountant', 'admin']) || []));
      const creator = x.created_by ? db.prepare('SELECT id FROM users WHERE username=?').get(String(x.created_by)) : null;
      const to = ids.filter((id) => !creator || Number(id) !== Number(creator.id));
      if (to.length) { NT.notify(to, { title: 'بلاغ عجز مفتوح من ' + ageDays + ' يوم', body: msg, url: '/staff/#/shortages', tag: 'shortage-aging-' + x.code, kind: 'money', ref_type: 'shortages', ref_code: x.code }); sent = true; }
    } catch (e) { sent = false; }
    if (!sent) continue;
    try { db.prepare('UPDATE shortages SET aging_notified_at=? WHERE code=?').run(iso(nowMs), x.code); } catch (e) {}
    try { audit('system', 'shortage_aging_notify', 'shortages', String(x.code), { age_days: ageDays, at: iso(nowMs) }); } catch (e) {}
    notified++;
  }
  return { notified, checked: rows.length };
}

module.exports = { sweep, ensure, AFTER_DAYS, WAIT };
