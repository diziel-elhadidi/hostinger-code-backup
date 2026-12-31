'use strict';
// ============================================================================
// heavyhaul.js — بند HEAVY-HAUL-OVERSIZE «إدارة النقل الثقيل والأوزان الاستثنائية»
//   الحمولة بتتقيّم قبل التسعير: وزن مقابل سعة الشاحنة، وأبعاد مقابل الحدود النظامية
//   (عرض/ارتفاع/طول). أي تجاوز = «وزن استثنائي» أو «حجم استثنائي» وبيحتاج تصريح من جهة،
//   وبيتحمّل عليه رسم إضافي. كل ده بيتحسب من الإعدادات (مفيش أرقام مخبوزة في الكود).
//
//   GET  /api/heavy/limits                  الحدود والإعدادات الفعّالة
//   POST /api/heavy/assess  {truck, weight, width, height, length}   تقييم الحمولة
//   GET  /api/heavy/permits?op=&status=     التصاريح
//   POST /api/heavy/permits {operation, authority, permit_no, valid_until, cost, kind}
//   POST /api/heavy/permits/:id/status {status}
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit, getSettings: d.getSettings };
  try { ensure(); } catch (e) { console.error('heavyhaul.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS heavy_permits (
    id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, kind TEXT NOT NULL,
    authority TEXT, permit_no TEXT, valid_until TEXT, cost REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'مطلوب', note TEXT, opened_by TEXT, opened_at TEXT, updated_at TEXT)`);
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_heavy_permits_op ON heavy_permits(operation, status)');
}
// الحدود النظامية الافتراضية (بتتغيّر من الإعدادات: heavy_max_width_m · heavy_max_height_m · heavy_max_length_m · heavy_extra_pct)
const DEFAULTS = { max_width_m: 2.55, max_height_m: 4.0, max_length_m: 18.0, extra_pct: 15 };
const STATUSES = ['مطلوب', 'مقدّم', 'صادر', 'مرفوض', 'ملغي'];
const WHO = (u) => String((u && (u.username || u.name)) || 'system');
const nowIso = (x) => (x.now && x.now()) || new Date().toISOString();
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : null; };

function cfg() {
  const x = DB();
  let S = {};
  try { S = (x.getSettings && x.getSettings()) || {}; } catch (e) { S = {}; }
  const pick = (k, d) => { const v = num(S[k]); return v != null && v > 0 ? v : d; };
  return {
    max_width_m: pick('heavy_max_width_m', DEFAULTS.max_width_m),
    max_height_m: pick('heavy_max_height_m', DEFAULTS.max_height_m),
    max_length_m: pick('heavy_max_length_m', DEFAULTS.max_length_m),
    extra_pct: pick('heavy_extra_pct', DEFAULTS.extra_pct)
  };
}

// تقييم الحمولة: بيرجّع flags + سبب كل علم + هل محتاج تصريح + نسبة الزيادة
function assess(input) {
  input = input || {};
  const c = cfg();
  const w = num(input.weight), cap = num(input.truck && (input.truck.capacity_ton != null ? input.truck.capacity_ton : input.truck.capacity));
  const width = num(input.width), height = num(input.height), length = num(input.length);
  const flags = [];
  if (w != null && cap != null && w > cap) flags.push({ code: 'OVERWEIGHT', label: 'وزن استثنائي', detail: 'الوزن ' + w + ' طن > سعة الشاحنة ' + cap + ' طن' });
  if (width != null && width > c.max_width_m) flags.push({ code: 'OVERWIDTH', label: 'عرض استثنائي', detail: 'العرض ' + width + 'م > ' + c.max_width_m + 'م' });
  if (height != null && height > c.max_height_m) flags.push({ code: 'OVERHEIGHT', label: 'ارتفاع استثنائي', detail: 'الارتفاع ' + height + 'م > ' + c.max_height_m + 'م' });
  if (length != null && length > c.max_length_m) flags.push({ code: 'OVERLENGTH', label: 'طول استثنائي', detail: 'الطول ' + length + 'م > ' + c.max_length_m + 'م' });
  const needPermit = flags.length > 0;
  return {
    limits: c,
    flags,
    oversize: flags.some(f => f.code !== 'OVERWEIGHT'),
    overweight: flags.some(f => f.code === 'OVERWEIGHT'),
    need_permit: needPermit,
    kinds: [...new Set(flags.map(f => f.code === 'OVERWEIGHT' ? 'وزن' : 'حجم'))],
    extra_pct: needPermit ? c.extra_pct : 0,
    summary: needPermit ? flags.map(f => f.label).join(' + ') + ' — تصريح مطلوب' : 'حمولة عادية — مفيش تصريح'
  };
}

function openPermit(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const op = String(input.operation || '').trim();
  if (!op) { const e = new Error('النقلة مطلوبة'); e.status = 400; throw e; }
  const kind = String(input.kind || 'وزن').trim();
  if (!['وزن', 'حجم'].includes(kind)) { const e = new Error('نوع التصريح: وزن أو حجم'); e.status = 400; throw e; }
  const cost = num(input.cost) || 0;
  if (cost < 0) { const e = new Error('تكلفة التصريح مش سالبة'); e.status = 400; throw e; }
  const at = nowIso(x);
  const id = x.db.prepare('INSERT INTO heavy_permits(operation,kind,authority,permit_no,valid_until,cost,status,note,opened_by,opened_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(op, kind, input.authority ? String(input.authority) : null, input.permit_no ? String(input.permit_no) : null, input.valid_until ? String(input.valid_until) : null, Math.round(cost * 100) / 100, STATUSES[0], input.note ? String(input.note) : null, WHO(user), at, at).lastInsertRowid;
  try { x.audit(WHO(user), 'heavy_permit_open', 'operations', op, { kind, cost, authority: input.authority || null }); } catch (e) { }
  return getPermit(id);
}

function getPermit(id) {
  const x = DB(); ensure();
  const r = x.db.prepare('SELECT * FROM heavy_permits WHERE id=?').get(Number(id));
  if (!r) { const e = new Error('التصريح غير موجود'); e.status = 404; throw e; }
  return r;
}

function setPermitStatus(id, status, note, user) {
  const x = DB(); ensure();
  const r = getPermit(id);
  const st = String(status || '').trim();
  if (!STATUSES.includes(st)) { const e = new Error('حالة غير معروفة. المقبول: ' + STATUSES.join(' · ')); e.status = 400; throw e; }
  if (['ملغي', 'مرفوض'].includes(r.status)) { const e = new Error('التصريح مقفول (' + r.status + ')'); e.status = 409; throw e; }
  if (st === 'صادر' && !String(r.permit_no || '').trim()) { const e = new Error('مينفعش يتسجل «صادر» من غير رقم التصريح'); e.status = 400; throw e; }
  const at = nowIso(x);
  x.db.prepare('UPDATE heavy_permits SET status=?, note=COALESCE(?,note), updated_at=? WHERE id=?').run(st, note ? String(note) : null, at, r.id);
  try { x.audit(WHO(user), 'heavy_permit_status', 'operations', r.operation, { from: r.status, to: st }); } catch (e) { }
  return getPermit(r.id);
}

function listPermits(opts) {
  opts = opts || {}; const x = DB(); ensure();
  let sql = 'SELECT * FROM heavy_permits WHERE 1=1'; const a = [];
  if (opts.op) { sql += ' AND operation=?'; a.push(String(opts.op)); }
  if (opts.status) { sql += ' AND status=?'; a.push(String(opts.status)); }
  sql += ' ORDER BY id DESC LIMIT 500';
  const rows = x.db.prepare(sql).all(...a);
  const cost = rows.reduce((s, r) => s + Number(r.cost || 0), 0);
  return { count: rows.length, cost_total: Math.round(cost * 100) / 100, rows };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'heavy') return false;
  const role = String((u && u.role) || '');
  const SEE = ['admin', 'reviewer', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr', 'data', 'fleet_mgr', 'sales', 'sales_mgr'];
  const WRITE = ['admin', 'executive', 'operations', 'ops_mgr', 'data', 'fleet_mgr'];
  if (!SEE.includes(role)) throw forbid('النقل الثقيل والتشغيل');
  const url = new URL(req.url, 'https://x');
  if (method === 'GET' && p[1] === 'limits') return send(res, 200, cfg()), true;
  if (method === 'POST' && p[1] === 'assess') { const b = await readBody(req); return send(res, 200, assess(b)), true; }
  if (method === 'GET' && p[1] === 'permits' && !p[2]) return send(res, 200, listPermits({ op: url.searchParams.get('op'), status: url.searchParams.get('status') })), true;
  if (method === 'POST' && p[1] === 'permits' && !p[2]) { if (!WRITE.includes(role)) throw forbid('فتح تصريح للتشغيل'); const b = await readBody(req); return send(res, 200, openPermit(b, u)), true; }
  if (method === 'POST' && p[1] === 'permits' && p[3] === 'status') { if (!WRITE.includes(role)) throw forbid('تحديث التصريح للتشغيل'); const b = await readBody(req); return send(res, 200, setPermitStatus(p[2], b.status, b.note, u)), true; }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, assess, openPermit, getPermit, setPermitStatus, listPermits, cfg, DEFAULTS, STATUSES };
