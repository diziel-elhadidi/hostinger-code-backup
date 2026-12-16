'use strict';
// شاشة المتابعات (بند محمد 92447053): كل اللي محتاج متابعة في مكان واحد.
// الصلاحيات: نفس مصفوفة شاشات التشغيل (meta.entities.operations) — مش أوسع.
const D = require('./db');
const M = require('./meta');
const OPS = (M.entities && M.entities.operations) || { read: [], create: [], update: [] };
const CAN_READ = (u) => !!u && require('./roles').allows(u, OPS, 'read');
const CAN_CREATE = (u) => !!u && require('./roles').allows(u, OPS, 'create');
const CAN_UPDATE = (u) => !!u && require('./roles').allows(u, OPS, 'update');
const STATUSES = ['مفتوح', 'مستني رد', 'متعطل', 'مقفول'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const now = () => new Date().toISOString();
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());   // «متأخر» بتوقيت القاهرة
const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const FIELDS = { title: [200, 'البند'], party: [120, 'الجهة'], owner: [120, 'المسؤول'], last_action: [400, 'آخر إجراء'], last_action_at: [40, 'وقت آخر إجراء'], next_step: [400, 'الخطوة الجاية'], due_date: [10, 'تاريخ الاستحقاق'], status: [20, 'الحالة'], evidence: [600, 'الإثبات'] };

// الجدول بيتعمل بـfollowups-migrate.js بس. تحميل الموديول مبيغيرش القاعدة.
const hasTable = () => !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='followups'").get();

const shape = (r) => ({ id: r.id, title: r.title || '', party: r.party || '', owner: r.owner || '', last_action: r.last_action || '', last_action_at: r.last_action_at || '', next_step: r.next_step || '', due_date: r.due_date || '', status: r.status || 'مفتوح', evidence: r.evidence || '', created_at: r.created_at || '', updated_at: r.updated_at || '' });

function list() {
  const rows = D.db.prepare("SELECT * FROM followups ORDER BY CASE WHEN status='مقفول' THEN 1 ELSE 0 END, CASE WHEN due_date IS NULL OR due_date='' THEN 1 ELSE 0 END, due_date, id DESC").all();
  const parties = [...new Set(rows.map(r => r.party).filter(Boolean))].sort();
  return { rows: rows.map(shape), statuses: STATUSES, parties, today: today() };
}

// الحقول اللي جاية في الطلب بس. اللي أطول من الحد بيترفض برسالة، مبيتقصش.
function pick(b, bad) {
  const v = {};
  for (const [k, [max, label]] of Object.entries(FIELDS)) {
    if (b[k] === undefined) continue;
    v[k] = clean(b[k]);
    if (v[k].length > max) throw bad(label + ' أطول من ' + max + ' حرف');
  }
  if ('title' in v && v.title.length < 2) throw bad('اكتب اسم البند');
  if ('status' in v && !STATUSES.includes(v.status)) throw bad('الحالة غير صحيحة');
  if (v.due_date && !DATE.test(v.due_date)) throw bad('تاريخ الاستحقاق لازم يكون بالشكل 2026-12-31');
  return v;
}

function save(u, b, bad) {
  const v = pick(b, bad);
  const id = +b.id || 0; const at = now();
  if (id) {
    const cur = D.db.prepare('SELECT id FROM followups WHERE id=?').get(id);
    if (!cur) throw bad('البند مش موجود');
    const keys = Object.keys(v);   // أسماء الأعمدة من FIELDS بس
    if (!keys.length) throw bad('مفيش حاجة تتعدل');
    D.db.prepare('UPDATE followups SET ' + keys.map((k) => k + '=?').join(',') + ',updated_at=? WHERE id=?').run(...keys.map((k) => v[k]), at, id);
    D.audit(u.username, 'followup_update', 'followups', String(id), v);
    return shape(D.db.prepare('SELECT * FROM followups WHERE id=?').get(id));
  }
  if (!v.title) throw bad('اكتب اسم البند');
  const row = Object.assign(Object.fromEntries(Object.keys(FIELDS).map((k) => [k, ''])), v, { status: v.status || 'مفتوح', created_at: at, updated_at: at });
  const keys = Object.keys(row);
  const r = D.db.prepare('INSERT INTO followups(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => row[k]));
  const newId = Number(r.lastInsertRowid);
  D.audit(u.username, 'followup_add', 'followups', String(newId), { title: row.title, status: row.status });
  return shape(D.db.prepare('SELECT * FROM followups WHERE id=?').get(newId));
}

function setStatus(u, id, status, bad) {
  const st = clean(status, 20);
  if (!STATUSES.includes(st)) throw bad('الحالة غير صحيحة');
  const cur = D.db.prepare('SELECT * FROM followups WHERE id=?').get(+id);
  if (!cur) throw bad('البند مش موجود');
  D.db.prepare('UPDATE followups SET status=?, updated_at=? WHERE id=?').run(st, now(), +id);
  D.audit(u.username, 'followup_status', 'followups', String(id), { from: cur.status, to: st });
  return shape(D.db.prepare('SELECT * FROM followups WHERE id=?').get(+id));
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid }) {
  if (p[0] !== 'followups') return false;
  if (u && u.must_change) throw forbid('لازم تغيّر كلمة المرور المؤقتة أولاً');   // السطر في server.js قبل البوابة العامة
  if (method === 'GET' && !p[1]) {
    if (!u) throw forbid('سجّل الدخول');
    if (!CAN_READ(u)) throw forbid('شاشة المتابعات لفرق التشغيل والإدارة');
    if (!hasTable()) throw bad('شاشة المتابعات لسه مش متفعّلة على السيرفر ده (الجدول مش موجود)');
    return send(res, 200, Object.assign(list(), { can: { create: CAN_CREATE(u), update: CAN_UPDATE(u) } })), true;
  }
  if (method === 'POST' && !p[1]) {
    if (req.headers['x-requested-with'] !== 'app') throw forbid('طلب غير صالح');
    if (!u) throw forbid('سجّل الدخول');
    if (!CAN_CREATE(u) && !CAN_UPDATE(u)) throw forbid('إضافة أو تعديل المتابعات لفرق التشغيل والإدارة');
    const b = (await readBody(req, 100000)) || {};
    if (+b.id ? !CAN_UPDATE(u) : !CAN_CREATE(u)) throw forbid(+b.id ? 'مالكش صلاحية تعديل المتابعات' : 'مالكش صلاحية إضافة متابعة');
    if (!hasTable()) throw bad('شاشة المتابعات لسه مش متفعّلة على السيرفر ده (الجدول مش موجود)');
    return send(res, 200, { ok: true, row: save(u, b, bad) }), true;
  }
  if (method === 'POST' && p[1] === 'status' && p[2]) {
    if (req.headers['x-requested-with'] !== 'app') throw forbid('طلب غير صالح');
    if (!u) throw forbid('سجّل الدخول');
    if (!CAN_UPDATE(u)) throw forbid('مالكش صلاحية تغيير حالة المتابعة');
    if (!hasTable()) throw bad('شاشة المتابعات لسه مش متفعّلة على السيرفر ده (الجدول مش موجود)');
    const b = await readBody(req, 10000);
    return send(res, 200, { ok: true, row: setStatus(u, p[2], b.status, bad) }), true;
  }
  return false;
}

module.exports = { route, list, save, setStatus, STATUSES, CAN_READ, CAN_CREATE, CAN_UPDATE };
