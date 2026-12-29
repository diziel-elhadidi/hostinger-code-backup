'use strict';
// consolidate.js — LOAD-CONSOLIDATION (بريف ١٥ · ٣٠ ديسمبر ٢٠٢٦)
// تجميع الحمولات: بنقترح، مش بننفّذ. مفيش تجميع أوتوماتيكي، ونفس الخط شرط (مفيش «قريب من»)،
// ومفيش تحويل لنقلة واحدة غير باعتماد بشري مسجل.
// حد الحمولة بييجي من axleload (حد العربية الفعلي) — مفيش رقم حمولة في الملف ده.

const DEFAULTS = { window_days: 2, status_proposed: 'مقترح', status_approved: 'معتمد' };
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const tonsOf = (o) => { const v = Number(o && (o.tons != null ? o.tons : o.weight_kg != null ? Number(o.weight_kg) / 1000 : NaN)); return Number.isFinite(v) && v > 0 ? v : 0; };
const freightOf = (o) => { const v = Number(o && (o.price != null ? o.price : o.freight != null ? o.freight : o.client_price)); return Number.isFinite(v) && v > 0 ? v : 0; };
const dayOf = (v) => { const s = String(v == null ? '' : v).trim().slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; };
const dayDiff = (a, b) => Math.abs((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);
const lineKey = (o) => String((o && o.from_place) || '').trim() + '\u0000' + String((o && o.to_place) || '').trim();

// حد العربية: من axleload الأول (تكوين المحاور/الوزن الفارغ)، وبعده بيانات العربية نفسها.
// أي حد مش معروف = صفر ⇒ العربية مش داخلة التجميع (مفيش تخمين).
function defaultLimitOf(truck) {
  if (!truck) return 0;
  try {
    const AX = require('./axleload');
    if (AX && typeof AX.ofTruck === 'function') {
      const cfg = AX.ofTruck(String(truck.code || ''));
      const t = cfg && Number(cfg.effective_tons != null ? cfg.effective_tons : cfg.printed_tons);
      if (Number.isFinite(t) && t > 0) return t;
    }
  } catch (e) { /* مش متاح في سياق التيست — بنكمل ببيانات العربية */ }
  const v = Number(truck.payload_tons != null ? truck.payload_tons : truck.tons != null ? truck.tons : truck.rated_capacity_ton);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

function cfgOf(settings) {
  const s = settings || {};
  const w = Number(s.consolidate_window_days);
  return { window_days: Number.isFinite(w) && w >= 0 ? w : DEFAULTS.window_days, status_proposed: DEFAULTS.status_proposed, status_approved: DEFAULTS.status_approved };
}

// candidates — مجموعات مقترحة: نفس الخط · التواريخ جوه النافذة · مجموع الأطنان ≤ حد العربية
function candidates(opts) {
  const o = opts || {};
  const cfg = cfgOf(o.settings);
  const windowDays = Number.isFinite(Number(o.window_days)) ? Number(o.window_days) : cfg.window_days;
  const limitOf = typeof o.limitOf === 'function' ? o.limitOf : defaultLimitOf;
  const date = dayOf(o.date);
  const offers = (Array.isArray(o.offers) ? o.offers : []).filter((x) => x && tonsOf(x) > 0);
  const trucks = (Array.isArray(o.trucks) ? o.trucks : []).filter(Boolean);
  if (!offers.length || !trucks.length) return [];
  // فلترة التاريخ: النافذة بتتحسب من التاريخ المطلوب (أو من تاريخ أول طلب لو مفيش تاريخ)
  const inWindow = offers.filter((x) => { const d = dayOf(x.date); if (!date || !d) return !date; return dayDiff(d, date) <= windowDays; });
  if (!inWindow.length) return [];
  const lines = new Map();
  for (const x of inWindow) {
    const k = lineKey(x);
    if (!k.trim()) continue;
    if (!lines.has(k)) lines.set(k, []);
    lines.get(k).push(x);
  }
  const out = [];
  for (const [k, list] of lines) {
    if (list.length < 2) continue;   // مجموعة من طلب واحد مش تجميع
    list.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.code || '').localeCompare(String(b.code || '')));
    // كل عربية بحدها المعروف: بنعبّيها بالترتيب لحد الحد، والباقي بيكمّل في عربية تانية
    const usable = trucks.map((t) => ({ truck: t, limit: Number(limitOf(t)) })).filter((x) => Number.isFinite(x.limit) && x.limit > 0);
    if (!usable.length) continue;
    let idx = 0, bucket = [], sum = 0;
    const flush = () => {
      if (bucket.length >= 2 && idx < usable.length) {
        const u = usable[idx++];
        out.push({
          line: { from: String(bucket[0].from_place || '').trim(), to: String(bucket[0].to_place || '').trim() },
          date: date || dayOf(bucket[0].date),
          offer_codes: bucket.map((x) => String(x.code || '')),
          tons: r2(sum),
          freight_total: r2(bucket.reduce((a, x) => a + freightOf(x), 0)),
          truck: String(u.truck.code || u.truck.head_plate || ''),
          limit_tons: r2(u.limit),
          status: cfg.status_proposed
        });
      }
      bucket = []; sum = 0;
    };
    for (const x of list) {
      const t = tonsOf(x);
      if (idx >= usable.length) break;
      if (sum + t > usable[idx].limit) { flush(); if (idx >= usable.length) break; }
      bucket.push(x); sum = r2(sum + t);
    }
    flush();
  }
  return out;
}

// shares — توزيع النولون بالنسبة للوزن، ومجموع الأنصبة = النولون بالقرش، وفرق التقريب على أكبر عميل
function shares(group, freight_total) {
  const members = (group && Array.isArray(group.members) ? group.members : Array.isArray(group && group.offers) ? group.offers : [])
    .map((x) => ({ code: String((x && x.code) || ''), tons: tonsOf(x) }));
  const total = Number(freight_total);
  if (!members.length || !Number.isFinite(total) || total <= 0) return [];
  const tonsSum = members.reduce((a, x) => a + x.tons, 0);
  if (!(tonsSum > 0)) return [];
  const rows = members.map((m) => ({ code: m.code, tons: r2(m.tons), share: r2((total * m.tons) / tonsSum) }));
  // فرق التقريب على أكبر عميل (بالأطنان، وأول واحد عند التساوي)
  const diff = r2(total - rows.reduce((a, x) => a + x.share, 0));
  if (diff !== 0) {
    let big = 0;
    for (let i = 1; i < rows.length; i++) if (rows[i].tons > rows[big].tons) big = i;
    rows[big].share = r2(rows[big].share + diff);
  }
  return rows;
}

// ---- الحفظ والاعتماد (قاعدة البيانات بتتمرر عشان المنطق يفضل قابل للاختبار) ----
const ensureSql = [
  "CREATE TABLE IF NOT EXISTS load_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, line_from TEXT, line_to TEXT, group_date TEXT, tons REAL, freight_total REAL, truck TEXT, status TEXT, proposed_by TEXT, proposed_at TEXT, approved_by TEXT, approved_at TEXT, converted_at TEXT, trip_code TEXT, note TEXT)",
  "CREATE TABLE IF NOT EXISTS load_group_members (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER, offer TEXT, tons REAL, share REAL, notified_at TEXT)"
];
function dbOf(d) {
  const db = d && d.db ? d.db : (() => { try { return require('./db').db; } catch (e) { return null; } })();
  if (!db) throw Object.assign(new Error('قاعدة البيانات مش متاحة'), { status: 500 });
  return db;
}
function ensure(db) { for (const q of ensureSql) db.exec(q); }

function propose(group, u, d) {
  const db = dbOf(d);
  ensure(db);
  const g = group || {};
  const codes = Array.isArray(g.offer_codes) ? g.offer_codes : [];
  if (codes.length < 2) throw Object.assign(new Error('التجميع محتاج طلبين على الأقل'), { status: 400 });
  const st = (d && d.settings && d.settings.status_proposed) || DEFAULTS.status_proposed;
  const at = (d && d.now) || new Date().toISOString();
  const who = String((u && (u.username || u.id)) || 'system');
  const info = db.prepare('INSERT INTO load_groups(line_from,line_to,group_date,tons,freight_total,truck,status,proposed_by,proposed_at,note) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(String(g.line && g.line.from || ''), String(g.line && g.line.to || ''), String(g.date || ''), r2(g.tons || 0), r2(g.freight_total || 0), String(g.truck || ''), st, who, at, String(g.note || ''));
  const id = Number(info.lastInsertRowid);
  const rows = shares({ members: codes.map((c) => ({ code: c, tons: (g.member_tons && g.member_tons[c]) || 0 })) }, Number(g.freight_total || 0));
  const byCode = new Map(rows.map((r) => [r.code, r.share]));
  for (const c of codes) {
    const t = (g.member_tons && g.member_tons[c] != null) ? Number(g.member_tons[c]) : 0;
    db.prepare('INSERT INTO load_group_members(group_id,offer,tons,share) VALUES(?,?,?,?)').run(id, String(c), r2(t), r2(byCode.get(c) || 0));
  }
  return { id, status: st, offer_codes: codes, freight_total: r2(g.freight_total || 0) };
}

// إبلاغ العميل: شرط في البند — العميل لازم يعرف إن حمولته اتجمّعت مع غيره، ووقت الإبلاغ بيتسجل لكل عضو
function notifyClients(group, d) {
  const g = group || {};
  const clients = Array.isArray(g.clients) ? g.clients.map(String).filter(Boolean) : [];
  const warnings = [];
  let notified = 0;
  if (!clients.length) return { notified: 0, clients: [], warnings: ['مفيش عملاء على المجموعة'] };
  if (d && typeof d.notify === 'function') {
    for (const c of clients) {
      try { d.notify({ kind: 'load_consolidation', client: c, offers: g.offer_codes || [], freight_total: g.freight_total, date: g.date }); notified++; }
      catch (e) { warnings.push('فشل إبلاغ ' + c + ': ' + String((e && e.message) || e).slice(0, 80)); }
    }
  } else warnings.push('قناة الإبلاغ مش متاحة');
  if (notified > 0 && d && d.db && g.id) {
    try { d.db.prepare('UPDATE load_group_members SET notified_at=? WHERE group_id=?').run((d && d.now) || new Date().toISOString(), Number(g.id)); }
    catch (e) { warnings.push('تعذّر تسجيل وقت الإبلاغ'); }
  }
  return { notified, clients, warnings };
}

function approve(id, u, d) {
  const db = dbOf(d); ensure(db);
  const at = (d && d.now) || new Date().toISOString();
  const who = String((u && (u.username || u.id)) || 'system');
  const st = (d && d.settings && d.settings.status_approved) || DEFAULTS.status_approved;
  const row = db.prepare('SELECT * FROM load_groups WHERE id=?').get(Number(id));
  if (!row) throw Object.assign(new Error('المجموعة مش موجودة'), { status: 404 });
  db.prepare('UPDATE load_groups SET status=?, approved_by=?, approved_at=? WHERE id=?').run(st, who, at, Number(id));
  // إبلاغ كل عميل في المجموعة (شرط البند) — الاعتماد بيمشي حتى لو الإبلاغ فشل، بس بيرجّع تحذيرات
  const members = db.prepare('SELECT offer FROM load_group_members WHERE group_id=?').all(Number(id)).map((m) => String(m.offer));
  const clients = Array.isArray(row && row.clients) ? row.clients : ((d && d.clients) || []);
  const ntf = notifyClients({ id: Number(id), clients, offer_codes: members, freight_total: row && row.freight_total, date: row && row.group_date }, d);
  return { id: Number(id), status: st, approved_by: who, approved_at: at, notified: ntf.notified, warnings: ntf.warnings };
}

// التحويل لنقلة واحدة: بعد الاعتماد البشري بس
function toTrip(id, u, d) {
  const db = dbOf(d); ensure(db);
  const row = db.prepare('SELECT * FROM load_groups WHERE id=?').get(Number(id));
  if (!row) throw Object.assign(new Error('المجموعة مش موجودة'), { status: 404 });
  const okSt = (d && d.settings && d.settings.status_approved) || DEFAULTS.status_approved;
  if (String(row.status || '') !== okSt || !row.approved_by) {
    throw Object.assign(new Error('مفيش تحويل لنقلة من غير اعتماد بشري مسجل (الحالة: ' + (row.status || '—') + ')'), { status: 409 });
  }
  // شرط البند: مفيش تحويل قبل ما كل الأعضاء يبقوا متبلّغين
  let pending = 0;
  try { pending = Number((db.prepare('SELECT count(*) c FROM load_group_members WHERE group_id=? AND notified_at IS NULL').get(Number(id)) || {}).c || 0); } catch (e) { pending = 0; }
  if (pending > 0) throw Object.assign(new Error('فيه ' + pending + ' عضو لسه ما اتبلّغش — مفيش تحويل قبل الإبلاغ'), { status: 409 });
  const at = (d && d.now) || new Date().toISOString();
  const code = String((d && d.trip_code) || ('OP-CONS-' + Number(id)));
  db.prepare('UPDATE load_groups SET converted_at=?, trip_code=? WHERE id=?').run(at, code, Number(id));
  return { id: Number(id), trip_code: code, converted_at: at, members: db.prepare('SELECT offer,tons,share FROM load_group_members WHERE group_id=?').all(Number(id)) };
}

// راوت الأوبس: GET /api/load-groups · POST /api/load-groups/propose · POST /api/load-groups/:id/approve · POST /api/load-groups/:id/to-trip
async function route({ res, p, method, u, send, forbid, nf, bad, D: DD, readBody, req, body }) {
  if (!p || p[0] !== 'load-groups') return false;
  if (!['admin', 'executive', 'operations'].includes(String(u && u.role))) throw forbid('تجميع الحمولات لموظفي التشغيل والإدارة');
  const D = DD || require('./db');
  const dep = { db: D.db, now: (D.now && D.now()) || new Date().toISOString(), user: (u && u.username) || 'system' };
  if (method === 'GET' && !p[1]) {
    const rows = D.db.prepare('SELECT * FROM load_groups ORDER BY id DESC LIMIT 200').all();
    const groups = rows.map((g) => Object.assign({}, g, { members: D.db.prepare('SELECT offer,tons,share FROM load_group_members WHERE group_id=?').all(g.id) }));
    return send(res, 200, { groups }), true;
  }
  if (method === 'POST' && p[1] === 'propose' && !p[2]) { const b = body || (readBody && req ? await readBody(req) : {}) || {}; return send(res, 200, propose(b, u, dep)), true; }
  if (method === 'POST' && p[1] && p[2] === 'approve' && !p[3]) return send(res, 200, approve(p[1], u, dep)), true;
  if (method === 'POST' && p[1] && p[2] === 'to-trip' && !p[3]) {
    try { return send(res, 200, toTrip(p[1], u, dep)), true; }
    catch (e) { if (e && e.status === 409) return send(res, 409, { error: e.message }), true; if (e && e.status === 404) throw nf(e.message); throw e; }   // ٤٠٩ زي اختبار الوحدة بالحرف
  }
  throw nf();
}

module.exports = { DEFAULTS, cfgOf, defaultLimitOf, candidates, shares, propose, approve, toTrip, notifyClients, ensure, route };
