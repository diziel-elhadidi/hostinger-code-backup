'use strict';
// ============================================================================
// collecttickets.js — تذاكر التحصيل (بند: تذاكر تحصيلات بمواعيد وقيمة)
//   UJ-COLLECT-TICKET: تذكرة واحدة لكل بوليص سارية عليها متبقي > 0، فيها:
//     العميل · المبلغ المتبقي · تاريخ الاستحقاق ومصدره · المسؤول · الحالة · التذكير الجاي.
//   الحالات أربع بس: مفتوحة (open) · وعد بالسداد (promise) · مدفوعة (paid) · متأخرة (overdue).
//
//   قواعد محمد الملزمة اللي الموديول ده بيمشي عليها:
//   • العميل المتأخر يتوقف آليًا بعد ٤٥ يوم — الحد من collect.cfg() نفسه (مفيش رقم تاني هنا)،
//     والتذكرة بتوري «فاضل كام يوم للإيقاف» بدل ما الموظف يفتح تاب تاني.
//   • تذكير ٣ أيام قبل الاستحقاق — الدرجات من payremind (tiersBefore) زي ما هي، مش نسخة تانية.
//   • التذكير مابيبعتش رسالة خارجية: الموديول **مفيهوش أي إرسال** (مفيش إيميل/واتساب/SMS)،
//     بيعرض حالة التذكير المتولّد جوه النظام بس. الإرسال الخارجي قرار الموظف من شاشة التذكيرات.
//
//   مصدر الفلوس واحد: payremind.receivables() (بوليص + bol_payments + duedate.js).
//   مفيش جدول فلوس جديد ومفيش حساب مبلغ تاني.
//
//   GET  /api/collect-tickets?date=YYYY-MM-DD&status=&q=   التذاكر
//   GET  /api/collect-tickets/summary?date=YYYY-MM-DD      ملخص بالحالة
//   POST /api/collect-tickets/promise        {bol_no, promise_date, note}  وعد بالسداد
//   POST /api/collect-tickets/promise/clear  {bol_no, note}               إلغاء الوعد
// ============================================================================
const DD = require('./duedate');

let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit, getSettings: d.getSettings, noTest: d.noTest };
  try { ensure(); } catch (e) { console.error('collecttickets.ensure', e && e.message); }
  return _x;
}

function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS collection_promises (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_no TEXT NOT NULL,
    client TEXT,
    promise_date TEXT NOT NULL,
    note TEXT,
    by_user TEXT,
    by_role TEXT,
    state TEXT NOT NULL DEFAULT 'active',
    created_at TEXT,
    updated_at TEXT)`);
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_collection_promises_bol ON collection_promises(bol_no, state)');
}

// «النهاردة» من مصدر واحد زي باقي النظام (Cairo)
function todayISO(when) {
  try { const v = require('./cairoday').todayISO(when); if (v) return v; } catch (e) { /* fallback تحت */ }
  return new Date().toISOString().slice(0, 10);
}

// الحالات — عربي وإنجليزي في نفس المكان، والكود هو اللي بيتخزن
const STATUS = {
  open: { ar: 'مفتوحة', en: 'Open' },
  promise: { ar: 'وعد بالسداد', en: 'Promise to pay' },
  paid: { ar: 'مدفوعة', en: 'Paid' },
  overdue: { ar: 'متأخرة', en: 'Overdue' },
};
const ORDER = ['overdue', 'promise', 'open', 'paid'];

// المسؤول عن النقلة: نفس مصدر collect.js (موظف العربية على النقلة) — معلومة موجودة مش عمود جديد
function opsEmployees(x, opCodes) {
  const out = new Map();
  const list = (opCodes || []).filter(Boolean);
  if (!list.length) return out;
  try {
    const q = x.db.prepare(
      "SELECT o.code AS op, e.name AS emp FROM operations o LEFT JOIN trucks t ON t.code=o.truck " +
      "LEFT JOIN employees e ON e.code=t.ops_emp WHERE o.code IN (" + list.map(() => '?').join(',') + ")"
    ).all(...list);
    for (const r of q) out.set(String(r.op), String(r.emp || '').trim());
  } catch (e) { /* مفيش مسؤول = يظهر فاضي، مش خطأ يوقف التذكرة */ }
  return out;
}

// آخر وعد ساري على البوليصة
function activePromises(x) {
  const out = new Map();
  try {
    const rows = x.db.prepare("SELECT * FROM collection_promises WHERE state='active' ORDER BY id DESC").all();
    for (const r of rows) if (!out.has(String(r.bol_no))) out.set(String(r.bol_no), r);
  } catch (e) { /* لا */ }
  return out;
}

// آخر تذكير متولّد لكل مستند (من payremind — قراءة بس)
function reminderByDoc(x) {
  const out = new Map();
  try {
    const rows = x.db.prepare('SELECT * FROM pay_reminders ORDER BY id DESC LIMIT 2000').all();
    for (const r of rows) if (!out.has(String(r.doc))) out.set(String(r.doc), r);
  } catch (e) { /* جدول التذكيرات لسه مش موجود = مفيش تذكير */ }
  return out;
}

function collectCfg() {
  try { return require('./collect').cfg() || {}; } catch (e) { return {}; }
}
function tiersBefore() {
  // الدرجات «قبل الميعاد» من مصدرها الوحيد في payremind — مش نسخة تانية هنا
  try { const t = require('./payremind').tiersBefore(); if (Array.isArray(t) && t.length) return t; } catch (e) { /* لا */ }
  return [7, 3, 1];
}

function statusOf(t) {
  if (!(t.remaining > 0)) return 'paid';
  if (t.promise_date && DD.day(t.promise_date) >= t.today) return 'promise';
  if (t.due_date && t.due_date < t.today) return 'overdue';
  return 'open';
}

// التذاكر: قايمة واحدة لكل بوليص عليها متبقي
function tickets(opts) {
  const o = opts || {};
  const x = DB();
  const today = DD.day(o.date) || todayISO();
  const cfg = collectCfg();
  const stopDays = Number(cfg.service_stop_days) > 0 ? Number(cfg.service_stop_days) : 45;
  const stopMode = String(cfg.service_stop_mode || 'block');

  let recv = [];
  try { recv = require('./payremind').receivables(today) || []; } catch (e) { recv = []; }
  const emps = opsEmployees(x, recv.map((r) => r.op_code));
  const promises = activePromises(x);
  const rems = reminderByDoc(x);
  const before = tiersBefore().slice().sort((a, b) => a - b);

  const out = [];
  for (const r of recv) {
    const p = promises.get(String(r.doc)) || null;
    const rem = rems.get(String(r.doc)) || null;
    const daysLate = r.days_late == null ? null : Number(r.days_late);
    const t = {
      bol_no: String(r.doc),
      op_code: r.op_code || '',
      client: r.client || '',
      client_name: r.client_name || '',
      responsible: emps.get(String(r.op_code)) || '',
      total: Math.round(Number(r.total || 0) * 100) / 100,
      paid: Math.round(Number(r.paid || 0) * 100) / 100,
      remaining: Math.round(Number(r.remaining || 0) * 100) / 100,
      due_date: r.due || null,
      due_src: r.due_src || 'none',
      days_late: daysLate,
      today,
      promise_date: p ? DD.day(p.promise_date) || null : null,
      promise_note: p ? String(p.note || '') : '',
      promise_by: p ? String(p.by_user || '') : '',
    };
    t.status = statusOf(t);
    // فاضل كام يوم لحد الإيقاف الآلي (قاعدة محمد: ٤٥ يوم)
    t.days_to_stop = daysLate != null && daysLate > 0 ? Math.max(0, stopDays - daysLate) : null;
    t.stop_mode = stopMode;
    t.stop_days = stopDays;
    // التذكير الجاي: أقرب درجة «قبل الميعاد» لسه ما جاتش، وإلا درجة التأخير
    t.reminder = rem ? { tier: Number(rem.tier), state: String(rem.state || ''), at: rem.created_at || null } : null;
    t.reminder_next = (() => {
      if (!t.due_date) return null;
      if (t.status === 'paid') return null;
      const left = DD.daysBetween(t.due_date, today);   // موجب = فاضل أيام، سالب = متأخر
      if (left == null) return null;
      if (left > 0) {
        const cand = before.filter((n) => n <= left);
        if (!cand.length) return null;
        const n = Math.max(...cand);   // أقرب درجة جاية (أكبر عدد أيام لسه ما فاتش)
        return { kind: 'before_due', days_before: n, on: DD.addDays(t.due_date, -n), label_ar: 'قبل الاستحقاق بـ' + n + ' يوم', label_en: n + ' days before due' };
      }
      return { kind: 'after_due', days_before: null, on: t.due_date, label_ar: 'استحق في ' + t.due_date, label_en: 'Due on ' + t.due_date };
    })();
    out.push(t);
  }

  // التذاكر المدفوعة (آخر ٣١ يوم) — الحالة الرابعة
  if (o.include_paid !== false) {
    const empsP = opsEmployees(x, []);
    for (const p2 of paidTickets(x, today, 31)) {
      out.push(Object.assign({}, p2, {
        responsible: empsP.get(String(p2.op_code)) || '',
        due_date: null, due_src: 'none', days_late: null, today,
        promise_date: null, promise_note: '', promise_by: '',
        status: 'paid', days_to_stop: null, stop_mode: stopMode, stop_days: stopDays,
        reminder: null, reminder_next: null, paid_at: p2.paid_at,
      }));
    }
  }

  // فلترة
  let list = out;
  if (o.status) list = list.filter((t) => t.status === String(o.status));
  if (o.owner) list = list.filter((t) => String(t.responsible || '') === String(o.owner));
  const q = String(o.q || '').trim().toLowerCase();
  if (q) list = list.filter((t) => [t.bol_no, t.op_code, t.client, t.client_name, t.responsible].some((v) => String(v || '').toLowerCase().includes(q)));

  // ترتيب: المتأخر الأول وبعده الوعد، وجوه كل حالة الأقدم استحقاقًا
  list = list.slice().sort((a, b) => {
    const d = ORDER.indexOf(a.status) - ORDER.indexOf(b.status);
    if (d) return d;
    return String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'));
  });

  return { date: today, count: list.length, stop_days: stopDays, stop_mode: stopMode, tickets: list, labels: STATUS };
}

// التذاكر المدفوعة اللي اتصفّت قريب: البوليصة بتخرج من قايمة المستحقات أول ما تتصفّى،
// فالتذكرة المدفوعة بتتجاب من نفس المصدر (بوليص + bol_payments) على آخر دفعة في آخر ٣١ يوم.
function paidTickets(x, today, days) {
  const since = DD.addDays(today, -(Number(days) || 31));
  let rows = [];
  try {
    rows = x.db.prepare(
      "SELECT b.id AS bol_id, b.bol_no, b.op_code, b.snapshot, f.client, p.name AS client_name, MAX(bp.paid_at) AS last_paid " +
      "FROM bols b JOIN operations o ON o.code=b.op_code JOIN offers f ON f.code=o.offer " +
      "LEFT JOIN parties p ON p.code=f.client JOIN bol_payments bp ON bp.bol_id=b.id AND bp.status='مدفوعة' " +
      "WHERE b.status='valid' AND substr(bp.paid_at,1,10) >= ?" + (x.noTest ? x.noTest('bols', 'b') : '') +
      " GROUP BY b.id ORDER BY last_paid DESC LIMIT 500"
    ).all(since);
  } catch (e) { return []; }
  const out = [];
  for (const r of rows) {
    let sn = {}; try { sn = JSON.parse(r.snapshot || '{}'); } catch (e) { sn = {}; }
    const total = Number((sn.money || sn).client_prevat) || 0;
    if (!(total > 0)) continue;
    let paid = 0;
    try { paid = Number(x.db.prepare("SELECT COALESCE(SUM(amount),0) s FROM bol_payments WHERE bol_id=? AND status='مدفوعة'").get(r.bol_id).s) || 0; } catch (e) { continue; }
    const remaining = Math.round((total - paid) * 100) / 100;
    if (remaining > 0) continue;   // لسه عليها متبقي = مش مدفوعة
    out.push({ bol_no: String(r.bol_no), op_code: r.op_code || '', client: r.client || '', client_name: r.client_name || '', total: Math.round(total * 100) / 100, paid: Math.round(paid * 100) / 100, remaining: 0, paid_at: String(r.last_paid || '').slice(0, 10) });
  }
  return out;
}

function summary(opts) {
  const r = tickets(opts);
  const by = { open: { count: 0, amount: 0 }, promise: { count: 0, amount: 0 }, paid: { count: 0, amount: 0 }, overdue: { count: 0, amount: 0 } };
  let total = 0, outstanding = 0;
  for (const t of r.tickets) {
    by[t.status].count++;
    by[t.status].amount = Math.round((by[t.status].amount + t.remaining) * 100) / 100;
    total = Math.round((total + t.total) * 100) / 100;
    outstanding = Math.round((outstanding + t.remaining) * 100) / 100;
  }
  return { date: r.date, count: r.count, total, outstanding, by, labels: STATUS, stop_days: r.stop_days, stop_mode: r.stop_mode };
}

function setPromise(body, user) {
  const x = DB(); ensure();
  const bol = String((body && body.bol_no) || '').trim();
  if (!bol) { const e = new Error('لازم رقم البوليصة'); e.status = 400; throw e; }
  const date = DD.day(body && body.promise_date);
  if (!date) { const e = new Error('تاريخ الوعد مطلوب بصيغة YYYY-MM-DD'); e.status = 400; throw e; }
  const today = todayISO();
  if (date < today) { const e = new Error('تاريخ الوعد مش ممكن يكون قبل النهاردة (' + today + ')'); e.status = 400; throw e; }
  const note = String((body && body.note) || '').trim().slice(0, 500);
  const at = (x.now && x.now()) || new Date().toISOString();
  // وعد واحد ساري لكل بوليصة: القديم يتقفل بـ'canceled' وبيتسجل، مفيش مسح
  x.db.prepare("UPDATE collection_promises SET state='canceled', updated_at=? WHERE bol_no=? AND state='active'").run(at, bol);
  const t = tickets({ date: today }).tickets.find((z) => z.bol_no === bol) || null;
  x.db.prepare('INSERT INTO collection_promises(bol_no,client,promise_date,note,by_user,by_role,state,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(bol, t ? t.client : null, date, note, String((user && (user.username || user.name)) || 'system'), String((user && user.role) || ''), 'active', at, at);
  try { x.audit((user && user.username) || 'system', 'collect_promise_set', 'collection_promises', bol, { promise_date: date, note }); } catch (e) { /* التدقيق مايوقفش العمل */ }
  return { ok: true, bol_no: bol, promise_date: date };
}

function clearPromise(body, user) {
  const x = DB(); ensure();
  const bol = String((body && body.bol_no) || '').trim();
  if (!bol) { const e = new Error('لازم رقم البوليصة'); e.status = 400; throw e; }
  const note = String((body && body.note) || '').trim().slice(0, 500);
  const at = (x.now && x.now()) || new Date().toISOString();
  const r = x.db.prepare("UPDATE collection_promises SET state='canceled', note=?, updated_at=? WHERE bol_no=? AND state='active'").run(note, at, bol);
  try { x.audit((user && user.username) || 'system', 'collect_promise_clear', 'collection_promises', bol, { note }); } catch (e) { /* لا */ }
  return { ok: true, bol_no: bol, cleared: Number(r.changes || 0) };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'collect-tickets') return false;
  const role = String((u && u.role) || '');
  const SEE = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'operations', 'ops_mgr', 'sales_mgr', 'followup', 'reviewer'];
  const WRITE = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr', 'operations', 'ops_mgr', 'followup'];
  if (!SEE.includes(role)) throw forbid('تذاكر التحصيل للحسابات والإدارة والتشغيل');
  const qs = new URL(req.url, 'https://x').searchParams;
  if (method === 'GET' && p[1] === 'summary') return send(res, 200, summary({ date: qs.get('date') || '' })), true;
  if (method === 'GET' && !p[1]) {
    return send(res, 200, tickets({ date: qs.get('date') || '', status: qs.get('status') || '', owner: qs.get('owner') || '', q: qs.get('q') || '' })), true;
  }
  if (method === 'POST' && p[1] === 'promise' && !p[2]) {
    if (!WRITE.includes(role)) throw forbid('تسجيل الوعد للحسابات والتشغيل');
    const b = await readBody(req); return send(res, 200, setPromise(b, u)), true;
  }
  if (method === 'POST' && p[1] === 'promise' && p[2] === 'clear') {
    if (!WRITE.includes(role)) throw forbid('إلغاء الوعد للحسابات والتشغيل');
    const b = await readBody(req); return send(res, 200, clearPromise(b, u)), true;
  }
  throw nf('المسار غير موجود');
}

module.exports = { setDb, ensure, tickets, summary, setPromise, clearPromise, statusOf, STATUS, route, todayISO };
