'use strict';
// الإغلاق اليومي للمقر: تقرير اليوم + قواعد الإقفال + إيميل للمالك.
// المصدر الوحيد للقواعد: /api/aihq/close/* بينادي من هنا.
//
// 2026-12-22 (UJ-BG-01) — الموديول ده كان **ميت بالكامل**: صفر ذكر في server.js، يعني
// start() عمرها ما اشتغلت ولا أي راوت من اللي مكتوب في التعليق كان مركّب. وأول ما بيتوصّل
// كان هيبعت إيميل للمالك لوحده كل يوم ويقفل مهام حقيقية من غير إنسان. القرارين:
//   • الإرسال: **توليد بس، مفيش إرسال آلي** (نفس قرار محمد في payremindtick.js). الجوب
//     بيحسب التقرير ويسجّله في التدقيق وبس؛ الإيميل بيطلع من POST /api/aihq/close/send.
//   • الإقفال التلقائي للمهام: **مطفي افتراضيًا** (aihq_close_auto_tick=off) — قرار معلّق
//     لمحمد في «قرارات محمد». الافتراضي هو اللي بيمشي: الإقفال بزرار POST .../tick.
const D = require('./db');
const mail = require('./mail');

const DEFAULT_TIME = '18:00';                 // بتوقيت القاهرة
const DEFAULT_TO = 'diziel.eg@gmail.com';
const OPEN = "status NOT IN ('منفذ','منفذة','مكتملة')";
const AUTO_KEY = 'aihq_close_auto_tick';      // off افتراضيًا — شوف فوق

function setting(k, dflt) { try { const s = D.getSettings() || {}; const v = s[k]; return (v == null || String(v).trim() === '') ? dflt : String(v).trim(); } catch (e) { return dflt; } }
const autoTickOn = () => String(setting(AUTO_KEY, 'off')).trim().toLowerCase() === 'on';

// أرقام اليوم — قراءة بس، مفيش أي تعديل على أي صف
function readReport() {
  const today = new Date().toISOString().slice(0, 10);
  let row = {}, depts = [];
  try {
    row = D.db.prepare(`SELECT
      (SELECT COUNT(*) FROM tasks WHERE substr(COALESCE(done_at,''),1,10)=?) AS closed_today,
      (SELECT COUNT(*) FROM tasks WHERE substr(COALESCE(created_at,''),1,10)=?) AS opened_today,
      (SELECT COUNT(*) FROM tasks WHERE ${OPEN}) AS open_total,
      (SELECT COUNT(*) FROM tasks WHERE late_at IS NOT NULL AND ${OPEN}) AS late_total,
      (SELECT COUNT(*) FROM tasks) AS total`).get(today, today) || {};
    depts = D.db.prepare(`SELECT dept, COUNT(*) AS total, SUM(CASE WHEN status IN ('منفذ','منفذة','مكتملة') THEN 1 ELSE 0 END) AS done
      FROM tasks WHERE dept IS NOT NULL AND TRIM(dept) <> '' GROUP BY dept ORDER BY total DESC`).all();
  } catch (e) { console.error('hq close report read', e && e.message); }
  return { today: today, closed_now: 0, late_now: 0, closed_today: row.closed_today || 0, opened_today: row.opened_today || 0, open_total: row.open_total || 0, late_total: row.late_total || 0, total: row.total || 0, depts: depts };
}

// قواعد الإقفال: (1) مهمة عليها إثبات ونسبة 100% تتقفل. (2) متأخرة = عدّى تاريخ التسليم، أو من غير تاريخ تسليم وعدّى عليها 5 أيام.
// بتعدّل صفوف tasks — مبتتنفّذش من الجوب إلا لو الإعداد on (شوف فوق).
function closeTick() {
  const now = new Date().toISOString();
  let closed = 0, late = 0, notified = 0;
  try {
    // 2026-12-23: الإقفال كان بيحصل **من غير أي إشعار** — المهمة تتقفل وصاحبها مايعرفش.
    // بنقرا المكلّفين قبل التحديث، وبعد الإقفال نبعت لكل واحد إشعار (كل مكلّف مرة واحدة).
    let targets = [];
    try {
      targets = D.db.prepare(`SELECT code, assignee FROM tasks WHERE ${OPEN} AND proof_at IS NOT NULL AND TRIM(COALESCE(proof_at,'')) <> '' AND COALESCE(pct,0) >= 100`).all();
    } catch (e) { targets = []; }
    const r1 = D.db.prepare(`UPDATE tasks SET status='مكتملة', done_at=COALESCE(done_at,?), updated_at=?, updated_by='الوكيل'
      WHERE ${OPEN} AND proof_at IS NOT NULL AND TRIM(COALESCE(proof_at,'')) <> '' AND COALESCE(pct,0) >= 100`).run(now, now);
    closed = r1.changes || 0;
    const r2 = D.db.prepare(`UPDATE tasks SET late_at=? WHERE (late_at IS NULL OR late_at='') AND ${OPEN} AND (
        (TRIM(COALESCE(due,'')) <> '' AND date(due) IS NOT NULL AND date(due) < date('now'))
        OR (TRIM(COALESCE(due,'')) = '' AND created_at IS NOT NULL AND (julianday('now') - julianday(created_at)) > 5)
      )`).run(now);
    late = r2.changes || 0;
    // إشعار الإقفال: لكل مكلّف مرة واحدة، ولو الإشعار وقع يتسجل في notify_failures مش يختفي
    if (closed && targets.length) {
      const NT = require('./notify');
      const ids = new Set();
      for (const t of targets) {
        if (!t || !t.assignee) continue;
        try { const u = D.db.prepare('SELECT id FROM users WHERE username=? AND active=1').get(String(t.assignee)); if (u && u.id) ids.add(u.id); } catch (e) {}
      }
      for (const id of ids) {
        try { NT.notify([id], { title: 'مهمتك اتقفلت تلقائيًا', title_en: 'Your task was auto-closed', body: 'الإغلاق اليومي للمقر قفل ' + closed + ' مهمة عليها إثبات ومكتملة ١٠٠٪.', tag: 'hq_close', url: '/tasks' }); notified++; }
        catch (e) { try { require('./notifyfail').record({ module: 'aiclose', ref: 'hq_close', recipients: 1 }, e); } catch (x) {} }
      }
    }
  } catch (e) { console.error('hq close rules', e && e.message); }
  const rep = readReport();
  rep.closed_now = closed; rep.late_now = late; rep.notified_now = notified;
  return rep;
}

function reportText(rep) {
  const L = [];
  L.push('تقرير المقر اليومي — ' + rep.today);
  L.push('');
  L.push('اتقفل النهاردة: ' + rep.closed_today + ' مهمة');
  L.push('اتفتح النهاردة: ' + rep.opened_today + ' مهمة');
  L.push('المفتوح الآن: ' + rep.open_total + ' مهمة');
  L.push('المتأخر: ' + rep.late_total + ' مهمة');
  L.push('إجمالي المهام: ' + rep.total + ' مهمة');
  L.push('');
  if (rep.depts && rep.depts.length) {
    L.push('الأقسام:');
    rep.depts.forEach(function (d) { L.push('- ' + d.dept + ': ' + d.total + ' مهمة، خلص منها ' + (d.done || 0)); });
    L.push('');
  }
  L.push('اتنفّذ الإغلاق الساعة ' + setting('aihq_close_time', DEFAULT_TIME) + ' بتوقيت القاهرة.');
  return L.join('\n');
}

function cairoClock() {
  const parts = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date()).forEach(function (x) { parts[x.type] = x.value; });
  return { day: parts.year + '-' + parts.month + '-' + parts.day, hm: parts.hour + ':' + parts.minute };
}

// src: 'timer' أو 'manual'. opts.dry = مفيش إيميل. opts.tick = ينفّذ قواعد الإقفال؟
// الافتراضي: manual → tick، timer → autoTickOn(). الجوب دايمًا dry.
async function dailyRun(src, opts) {
  const dry = !!(opts && opts.dry);
  const tick = (opts && opts.tick != null) ? !!opts.tick : (src === 'manual' ? true : autoTickOn());
  const rep = tick ? closeTick() : readReport();
  const text = reportText(rep);
  const to = setting('aihq_close_report_to', DEFAULT_TO);
  const subject = 'تقرير المقر اليومي — ' + rep.today;
  let sent = 0, err = null;
  if (!dry) {
    try {
      const cfg = mail.config();
      if (!cfg) err = 'إعدادات البريد غير مهيأة';
      else { const r = await mail.send([{ to: to, subject: subject, text: text, html: '<pre dir="rtl" style="font:14px/1.8 Tahoma,Arial;white-space:pre-wrap">' + String(text).replace(/[&<>]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]; }) + '</pre>' }], cfg); sent = (r && r.sent) || 0; err = (r && r.err) || null; }
    } catch (e) { err = e && e.message; }
  }
  try { D.audit('النظام', 'hq_daily_close', 'aihq', src, { closed: rep.closed_now, late: rep.late_now, dry: dry, tick: tick, sent: sent, to: to, err: err }); } catch (e) {}
  return { report: rep, text: text, to: to, sent: sent, err: err, dry: dry, tick: tick };
}

let timer = null, lastDay = null;
function start() {
  if (timer) return;
  timer = setInterval(function () {
    try {
      const t = cairoClock();
      if (t.hm !== setting('aihq_close_time', DEFAULT_TIME)) return;
      if (lastDay === t.day) return;
      lastDay = t.day;
      // توليد بس: التقرير بيتحسب ويتسجل، ومفيش إيميل. الإقفال التلقائي حسب الإعداد (off افتراضيًا).
      dailyRun('timer', { dry: true }).catch(function (e) { console.error('hq daily close failed', e && e.message); });
    } catch (e) { console.error('hq close timer', e && e.message); }
  }, 60000).unref();
  console.log('hq daily close armed at', setting('aihq_close_time', DEFAULT_TIME), 'Africa/Cairo (dry, auto_tick=' + (autoTickOn() ? 'on' : 'off') + ')');
}

const ROLES = ['admin', 'executive', 'ops_mgr'];
async function route(ctx) {
  const { res, p, method, u, send, forbid, nf } = ctx;
  if (!p || p[0] !== 'aihq' || p[1] !== 'close') return false;
  const role = String((u && u.role) || '');
  if (!ROLES.includes(role)) throw forbid('الإغلاق اليومي للمقر للإدارة والتشغيل');
  if (method === 'GET' && p[2] === 'report') {
    const rep = readReport();
    return send(res, 200, { report: rep, text: reportText(rep), auto_tick: autoTickOn(), time: setting('aihq_close_time', DEFAULT_TIME) }), true;
  }
  if (method === 'POST' && p[2] === 'tick') {   // إقفال بزرار — الفعل البشري
    const rep = closeTick();
    try { D.audit((u && u.username) || 'system', 'hq_close_tick', 'aihq', 'manual', { closed: rep.closed_now, late: rep.late_now }); } catch (e) { }
    return send(res, 200, { report: rep, text: reportText(rep) }), true;
  }
  if (method === 'POST' && p[2] === 'send') {   // إرسال التقرير بزرار — مفيش إرسال آلي
    const out = await dailyRun('manual', { dry: false, tick: false });
    return send(res, 200, out), true;
  }
  throw nf('مسار الإغلاق غير موجود');
}

module.exports = { closeTick, readReport, reportText, dailyRun, start, route, setting, autoTickOn };
