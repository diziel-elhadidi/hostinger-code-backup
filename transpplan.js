'use strict';
// 2026-12-19 (قرار محمد عبر main): «خطة النقل» — العميل يعمل خطة نقل في حسابه (اختيارية، ممكن أكتر من واحدة)
// ويختارها وقت إنشاء الطلب، فبنود الخطة (من/إلى، البضاعة، العربيات، المواعيد) تتنقل للطلب والبوليصة من غير إعادة كتابة.
// القاعدة الثابتة: كل حقل في الخطة قايمة منسدلة، والقوايم من /api/meta (meta.DEFAULT_LISTS + الإعدادات) — مفيش نص حر.
//   GET    /api/portal/plans                 خطط الحساب + خيارات القوايم
//   POST   /api/portal/plans                 إنشاء خطة (كل الحقول متحقَّق منها ضد القوايم)
//   GET    /api/portal/plans/:id             خطة واحدة
//   PUT    /api/portal/plans/:id             تعديل خطة سارية
//   POST   /api/portal/plans/:id/close       إقفال خطة (البديل الآمن للحذف)
//   DELETE /api/portal/plans/:id             حذف — بس لو الخطة عمرها ما استُخدمت في طلب
// الحذف الممنوع: خطة استُخدمت في طلب سابق تتقفل ولا تتمسح (نص قرار محمد ١٩ ديسمبر).
const D = require('./db');
const M = require('./meta');

D.db.exec(`CREATE TABLE IF NOT EXISTS transport_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  party TEXT NOT NULL,
  user_id INTEGER,
  name TEXT,
  from_place TEXT, from_lat REAL, from_lng REAL, from_desc TEXT,
  to_place TEXT, to_lat REAL, to_lng REAL, to_desc TEXT,
  cargo_kind TEXT, cargo_type TEXT,
  truck_type TEXT, qty_unit TEXT, qty REAL,
  pickup_date TEXT, deliver_date TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'سارية',
  used_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT, last_offer TEXT,
  closed_at TEXT, closed_by TEXT, closed_reason TEXT,
  created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT
)`);
try { if (!D.db.prepare('PRAGMA table_info(offers)').all().some((c) => c.name === 'plan_code')) D.db.exec('ALTER TABLE offers ADD COLUMN plan_code TEXT'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'transpplan.js:alter-offers' }); }

const ST_OPEN = 'سارية', ST_CLOSED = 'مقفولة';
const CLOSE_REASONS = ['استُخدمت في طلبات سابقة', 'العميل قفلها', 'انتهت صلاحيتها', 'بدلها بخطة جديدة'];

const L = () => (D.getSettings() || {}).lists || {};
const opt = (k) => { const v = (L() || {})[k]; return Array.isArray(v) ? v.map((x) => String((x && x.label) || x || '').trim()).filter(Boolean) : ((M.DEFAULT_LISTS[k] || []).slice()); };
const placesList = () => { try { return D.db.prepare('SELECT code, name FROM places WHERE 1=1' + D.noTest('places') + ' ORDER BY name').all().map((r) => ({ code: r.code, name: r.name })); } catch (e) { return []; } };
const cargoTypes = () => { try { return D.db.prepare('SELECT code, name_ar AS name FROM cargo_types WHERE active=1 ORDER BY sort, code').all(); } catch (e) { return []; } };

// القوايم اللي الشاشة بتبني منها المنسدلات — كلها من مصدر واحد (meta/الإعدادات/الجداول)
function options() {
  return {
    places: placesList(),
    cargo_kinds: opt('cargo_kinds'),
    cargo_types: cargoTypes(),
    truck_types: opt('truck_types'),
    qty_units: opt('qty_units'),
    close_reasons: CLOSE_REASONS,
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const num = (v) => (v === null || v === undefined || v === '' ? null : (isFinite(+v) ? +v : null));
const inList = (arr, v) => arr.map((x) => String(x).trim()).includes(String(v || '').trim());

function nextCode() {
  const rows = D.db.prepare('SELECT code FROM transport_plans').all();
  let n = 0; for (const r of rows) { const m = /^PLAN-(\d+)$/.exec(String(r.code || '')); if (m) n = Math.max(n, +m[1]); }
  return 'PLAN-' + String(n + 1).padStart(4, '0');
}

// تحقّق كل الحقول ضد القوايم — أي قيمة مش من القايمة = رفض (قاعدة محمد: مفيش نص حر)
function validate(b, bad, partial) {
  const o = options(); const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(b, k);
  const name = String(b.name == null ? '' : b.name).trim();
  if (!partial || has('name')) { if (name.length > 80) throw bad('اسم الخطة أطول من 80 حرف'); out.name = name || null; }
  for (const side of ['from', 'to']) {
    const pk = side + '_place';
    if (partial && !has(pk) && !has(side + '_lat')) continue;
    const v = String(b[pk] == null ? '' : b[pk]).trim();
    const p = o.places.find((x) => String(x.name).trim() === v || String(x.code).trim().toUpperCase() === v.toUpperCase());
    if (!p) throw bad((side === 'from' ? 'مكان التحميل' : 'مكان التسليم') + ': اختار مكان من القايمة (' + (o.places.slice(0, 3).map((x) => x.name).join(' · ') || 'لسه مفيش أماكن مسجلة') + ')');
    out[pk] = p.name; out[side + '_desc'] = String(b[side + '_desc'] == null ? '' : b[side + '_desc']).trim().slice(0, 200) || null;
    const la = num(b[side + '_lat']), ln = num(b[side + '_lng']);
    out[side + '_lat'] = la; out[side + '_lng'] = ln;
  }
  if (!partial || has('cargo_kind')) { const v = String(b.cargo_kind || '').trim(); if (v && !inList(o.cargo_kinds, v)) throw bad('نوع البضاعة لازم يكون من القايمة: ' + o.cargo_kinds.join(' · ')); out.cargo_kind = v || null; }
  if (!partial || has('cargo_type')) { const v = String(b.cargo_type || '').trim(); if (v && !o.cargo_types.some((x) => String(x.name).trim() === v || String(x.code) === v)) throw bad('نوع البضاعة التفصيلي لازم يكون من القايمة'); out.cargo_type = v || null; }
  if (!partial || has('truck_type')) { const v = String(b.truck_type || '').trim(); if (v && !inList(o.truck_types, v)) throw bad('نوع الشاحنة لازم يكون من القايمة: ' + o.truck_types.join(' · ')); out.truck_type = v || null; }
  if (!partial || has('qty_unit')) { const v = String(b.qty_unit || '').trim(); if (v && !inList(o.qty_units, v)) throw bad('الوحدة لازم تكون من القايمة: ' + o.qty_units.join(' · ')); out.qty_unit = v || null; }
  if (!partial || has('qty')) { const q = num(b.qty); if (q != null && !(q > 0)) throw bad('الكمية لازم تكون أكبر من صفر'); out.qty = q; }
  for (const k of ['pickup_date', 'deliver_date']) {
    if (partial && !has(k)) continue;
    const v = String(b[k] == null ? '' : b[k]).trim();
    if (v && !DAY.test(v)) throw bad('التاريخ لازم يكون بصيغة YYYY-MM-DD');
    out[k] = v || null;
  }
  if (!partial || has('notes')) out.notes = String(b.notes == null ? '' : b.notes).trim().slice(0, 500) || null;
  return out;
}

const view = (r) => r ? {
  id: r.id, code: r.code, name: r.name || '', party: r.party, status: r.status,
  from_place: r.from_place, from_desc: r.from_desc, from_lat: r.from_lat, from_lng: r.from_lng,
  to_place: r.to_place, to_desc: r.to_desc, to_lat: r.to_lat, to_lng: r.to_lng,
  cargo_kind: r.cargo_kind, cargo_type: r.cargo_type, truck_type: r.truck_type, qty_unit: r.qty_unit, qty: r.qty,
  pickup_date: r.pickup_date, deliver_date: r.deliver_date, notes: r.notes || '',
  used_count: r.used_count || 0, last_used_at: r.last_used_at || null, last_offer: r.last_offer || null,
  closed_at: r.closed_at || null, closed_reason: r.closed_reason || '', created_at: r.created_at, updated_at: r.updated_at,
  can_delete: !(r.used_count > 0),
} : null;

const mine = (id, party) => D.db.prepare('SELECT * FROM transport_plans WHERE id=? AND party=?').get(+id, String(party || ''));

// تستخدمها شاشة الطلب: الخطة تتحول لبنود الطلب من غير إعادة كتابة
function fillOrder(planCode, partyCode, body) {
  const p = D.db.prepare('SELECT * FROM transport_plans WHERE code=? AND party=?').get(String(planCode || '').trim().toUpperCase(), String(partyCode || ''));
  if (!p) return null;
  if (p.status !== ST_OPEN) { const e = new Error('الخطة ' + p.code + ' مقفولة — اختار خطة سارية'); e.planClosed = true; throw e; }
  const set = (k, v) => { if (v != null && v !== '' && (body[k] == null || body[k] === '')) body[k] = v; };
  set('from_place', p.from_place); set('to_place', p.to_place);
  set('from_desc', p.from_desc); set('to_desc', p.to_desc);
  set('from_lat', p.from_lat); set('from_lng', p.from_lng); set('to_lat', p.to_lat); set('to_lng', p.to_lng);
  set('cargo', p.cargo_kind); set('cargo_type', p.cargo_type); set('truck_type', p.truck_type);
  set('unit', p.qty_unit); set('tons', p.qty);
  set('pickup_at', p.pickup_date); set('deliver_by', p.deliver_date);
  body.plan_code = p.code;
  return p;
}
function markUsed(planRow, offerCode) {
  if (!planRow) return;
  try { D.db.prepare('UPDATE transport_plans SET used_count=used_count+1, last_used_at=?, last_offer=?, updated_at=? WHERE id=?').run(D.now(), String(offerCode || ''), D.now(), planRow.id); D.bump(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'transpplan.js:markUsed' }); }
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'portal' || p[1] !== 'plans') return false;
  const party = (() => { try { const c = D.getRow('parties', u.party || ''); return c ? c.code : null; } catch (e) { return null; } })();
  if (!party) throw nf('الطرف المرتبط بالحساب غير موجود');
  const pa = D.getRow('parties', party);
  if (require('./portal').kindOf(pa) !== 'client') throw forbid('خطط النقل من حساب العميل فقط');

  if (method === 'GET' && !p[2]) {
    const rows = D.db.prepare('SELECT * FROM transport_plans WHERE party=? ORDER BY id DESC LIMIT 200').all(party).map(view);
    return send(res, 200, { plans: rows, options: options(), statuses: [ST_OPEN, ST_CLOSED] }), true;
  }
  if (method === 'POST' && !p[2]) {
    const b = await readBody(req);
    const v = validate(b, bad, false);
    if (!v.from_place || !v.to_place) throw bad('الخطة محتاجة مكان تحميل ومكان تسليم من القايمة');
    const code = nextCode();
    const r = D.db.prepare(`INSERT INTO transport_plans(code,party,user_id,name,from_place,from_lat,from_lng,from_desc,to_place,to_lat,to_lng,to_desc,cargo_kind,cargo_type,truck_type,qty_unit,qty,pickup_date,deliver_date,notes,status,created_at,created_by,updated_at,updated_by)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, party, u.id || null, v.name, v.from_place, v.from_lat, v.from_lng, v.from_desc, v.to_place, v.to_lat, v.to_lng, v.to_desc, v.cargo_kind, v.cargo_type, v.truck_type, v.qty_unit, v.qty, v.pickup_date, v.deliver_date, v.notes, ST_OPEN, D.now(), u.username, D.now(), u.username);
    D.bump(); D.audit(u.username, 'transport_plan_create', 'parties', party, { plan: code });
    return send(res, 200, { ok: true, plan: view(D.db.prepare('SELECT * FROM transport_plans WHERE id=?').get(Number(r.lastInsertRowid))) }), true;
  }
  const row = p[2] ? mine(p[2], party) : null;
  if (p[2] && !row) throw nf('الخطة غير موجودة');
  if (method === 'GET' && p[2]) return send(res, 200, { plan: view(row), options: options() }), true;
  if (method === 'PUT' && p[2]) {
    if (row.status !== ST_OPEN) throw bad('الخطة مقفولة — مش بتتعدل');
    const b = await readBody(req); const v = validate(b, bad, true);
    const keys = Object.keys(v); if (!keys.length) throw bad('مفيش حقول للتعديل');
    D.db.prepare(`UPDATE transport_plans SET ${keys.map((k) => k + '=?').join(',')}, updated_at=?, updated_by=? WHERE id=?`).run(...keys.map((k) => v[k]), D.now(), u.username, row.id);
    D.bump(); D.audit(u.username, 'transport_plan_update', 'parties', party, { plan: row.code, fields: keys });
    return send(res, 200, { ok: true, plan: view(D.db.prepare('SELECT * FROM transport_plans WHERE id=?').get(row.id)) }), true;
  }
  if (method === 'POST' && p[2] && p[3] === 'close') {
    if (row.status === ST_CLOSED) return send(res, 200, { ok: true, plan: view(row) }), true;
    const b = await readBody(req); const why = String(b.reason || '').trim();
    if (!inList(CLOSE_REASONS, why)) throw bad('سبب الإقفال لازم يكون من القايمة: ' + CLOSE_REASONS.join(' · '));
    D.db.prepare('UPDATE transport_plans SET status=?, closed_at=?, closed_by=?, closed_reason=?, updated_at=? WHERE id=?').run(ST_CLOSED, D.now(), u.username, why, D.now(), row.id);
    D.bump(); D.audit(u.username, 'transport_plan_close', 'parties', party, { plan: row.code, reason: why });
    return send(res, 200, { ok: true, plan: view(D.db.prepare('SELECT * FROM transport_plans WHERE id=?').get(row.id)) }), true;
  }
  if (method === 'DELETE' && p[2] && !p[3]) {
    if (row.used_count > 0) { const e = bad('الخطة ' + row.code + ' استُخدمت في ' + row.used_count + ' طلب — مينفعش تتمسح، اقفلها بدل كده'); e.extra = { must_close: true, plan: row.code }; throw e; }
    D.db.prepare('DELETE FROM transport_plans WHERE id=?').run(row.id);
    D.bump(); D.audit(u.username, 'transport_plan_delete', 'parties', party, { plan: row.code });
    return send(res, 200, { ok: true }), true;
  }
  throw nf();
}

module.exports = { route, options, validate, fillOrder, markUsed, view, nextCode, CLOSE_REASONS, ST_OPEN, ST_CLOSED };
