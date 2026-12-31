'use strict';
// ============================================================================
// clientsearch.js — «طلب بحث عن عربيات» من العميل (todo-01M9WFJHWPEDDVYX7T7N2ZNEHD
//   و todo-01MA2AT6JZ3YGEH0FHF2Z8CXHH — الخيار (أ) اللي محمد أقره ٢٨ ديسمبر ٢٠٢٦ عبر main)
//
// الفكرة: العميل **مش بيشوف عربيات**. بيكتب طلب بحث (من/إلى/نوع العربية/الكمية) والطلب
// بيتحوّل للتشغيل بإشعار، والتشغيل بيرد بعرض (عرض سعر عادي) ويربطه بالطلب.
// الرادار (`/api/radar/client`) شغال بقرار محمد بهوية مخفية — والملف ده مابيلمسوش ومابيرجّعش
// أي عربية ولا أي رقم مورد في أي رد.
// ============================================================================
const D = require('./db');

const OPEN = 'مفتوح', CONVERTED = 'اتحوّل لعرض', CANCELED = 'ملغي';

function ensure() {
  try {
    D.db.exec('CREATE TABLE IF NOT EXISTS client_search_requests(' +
      'id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, party TEXT, from_place TEXT, to_place TEXT,' +
      'truck_type TEXT, tons REAL, trips INTEGER, need_at TEXT, note TEXT, status TEXT, offer_code TEXT,' +
      'handled_by TEXT, handled_at TEXT, handled_note TEXT, created_by TEXT, created_at TEXT)');
    D.db.exec('CREATE INDEX IF NOT EXISTS ix_csr_party ON client_search_requests(party, id)');
  } catch (e) { /* موجود */ }
}
function nextCode() {
  ensure();
  const n = Number((D.db.prepare('SELECT COUNT(*) c FROM client_search_requests').get() || {}).c || 0) + 1;
  let c = 'SR-' + String(n).padStart(4, '0');
  let i = n;
  while (D.db.prepare('SELECT 1 x FROM client_search_requests WHERE code=?').get(c)) { i++; c = 'SR-' + String(i).padStart(4, '0'); }
  return c;
}
const txt = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 120);
const num = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : null; };

// العميل بيسجّل طلب بحث — مفيش أي عربية ولا سعر هنا
function create(partyCode, b, u) {
  ensure();
  const party = txt(partyCode, 40); if (!party) { const e = new Error('الحساب مش مربوط بطرف'); e.status = 409; e.code = 'NO_PARTY'; throw e; }
  const from = txt(b && b.from_place), to = txt(b && b.to_place);
  if (!from || !to) { const e = new Error('اكتب مكان التحميل ومكان التسليم'); e.status = 400; throw e; }
  const row = {
    code: nextCode(), party, from_place: from, to_place: to,
    truck_type: txt(b && b.truck_type, 60) || null, tons: num(b && b.tons), trips: num(b && b.trips),
    need_at: txt(b && b.need_at, 20) || null, note: txt(b && b.note, 300) || null,
    status: OPEN, created_by: txt((u && (u.username || u.name)) || '', 60) || 'portal', created_at: D.now(),
  };
  D.db.prepare('INSERT INTO client_search_requests(code,party,from_place,to_place,truck_type,tons,trips,need_at,note,status,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(row.code, row.party, row.from_place, row.to_place, row.truck_type, row.tons, row.trips, row.need_at, row.note, row.status, row.created_by, row.created_at);
  try { D.audit(row.created_by, 'client_search_request', 'client_search_requests', row.code, { code: row.code, from: row.from_place, to: row.to_place, truck_type: row.truck_type, tons: row.tons, trips: row.trips }); } catch (e) {}
  notifyOps(row);
  return row;
}
function opsIds() {
  try { return D.db.prepare("SELECT id FROM users WHERE role='operations' AND COALESCE(active,1)=1").all().map((r) => Number(r.id)).filter(Boolean); }
  // مش optional: قايمة فاضية معناها «مفيش حد يتبلّغ» — بلاغ ضايع في السكوت.
  catch (e) { try { require('./procsafe').note('ops_ids_read_failed', e, { where: 'clientsearch.js:54' }); } catch (x) { /* التسجيل نفسه وقع */ } return []; }
}
function notifyOps(row) {
  try {
    const ids = opsIds(); if (!ids.length) return;
    const NT = require('./notify');
    const body = (row.from_place || '') + ' ← ' + (row.to_place || '') + (row.truck_type ? ' • ' + row.truck_type : '') + (row.tons ? ' • ' + row.tons + ' طن' : '') + (row.trips ? ' • ' + row.trips + ' نقلة' : '');
    NT.notify(ids, { title: 'العميل بيدور على عربيات — ' + row.code, body, url: '/staff/#/search-requests', tag: 'csr-' + row.code, type: 'trip', ref_type: 'client_search_request', ref_code: row.code });
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'clientsearch.notifyOps' }); } catch (x) {} }
}
function listFor(partyCode) {
  ensure();
  const party = txt(partyCode, 40);
  const rows = D.db.prepare('SELECT * FROM client_search_requests WHERE party=? ORDER BY id DESC LIMIT 100').all(party);
  return { ok: true, open_count: rows.filter((r) => r.status === OPEN).length, total: rows.length, items: rows.map(view) };
}
function listAll() {
  ensure();
  const rows = D.db.prepare('SELECT * FROM client_search_requests ORDER BY id DESC LIMIT 200').all();
  return { ok: true, open_count: rows.filter((r) => r.status === OPEN).length, total: rows.length, items: rows.map(view) };
}
function view(r) {
  return {
    code: r.code, status: r.status, from_place: r.from_place, to_place: r.to_place, truck_type: r.truck_type,
    tons: r.tons == null ? null : +r.tons, trips: r.trips == null ? null : +r.trips, need_at: r.need_at,
    note: r.note, offer_code: r.offer_code || null, handled_by: r.handled_by || null, handled_at: r.handled_at || null,
    handled_note: r.handled_note || null, created_at: r.created_at,
  };
}
// التشغيل بيرد: يربط عرض فعلي بالطلب (أو يسجّل ملاحظة الرد)
function handle(code, b, u) {
  ensure();
  const r = D.db.prepare('SELECT * FROM client_search_requests WHERE code=?').get(txt(code, 40));
  if (!r) { const e = new Error('طلب البحث غير موجود'); e.status = 404; throw e; }
  const offer = txt(b && b.offer_code, 40) || null;
  if (offer) {
    const f = D.db.prepare('SELECT code, client FROM offers WHERE code=?').get(offer);
    if (!f) { const e = new Error('العرض غير موجود'); e.status = 404; throw e; }
    if (String(f.client || '').toUpperCase() !== String(r.party || '').toUpperCase()) { const e = new Error('العرض مش على عميل طلب البحث'); e.status = 400; throw e; }
  }
  const by = txt((u && (u.username || u.name)) || '', 60) || 'ops';
  D.db.prepare('UPDATE client_search_requests SET status=?, offer_code=?, handled_by=?, handled_at=?, handled_note=? WHERE code=?')
    .run(offer ? CONVERTED : r.status, offer, by, D.now(), txt(b && b.note, 300) || null, r.code);
  try { D.audit(by, 'client_search_handle', 'client_search_requests', r.code, { offer: offer || null, note: (b && b.note) || null }); } catch (e) {}
  if (offer) {
    try {
      const ids = D.db.prepare("SELECT id FROM users WHERE party=? AND COALESCE(active,1)=1").all(r.party).map((x) => Number(x.id)).filter(Boolean);
      if (ids.length) require('./notify').notify(ids, { title: 'وصلك عرض على طلب البحث ' + r.code, body: 'العرض ' + offer + ' جاهز للمراجعة.', url: '/client/#/find-trucks', tag: 'csr-offer-' + r.code, type: 'offers', ref_type: 'client_search_request', ref_code: r.code });
    } catch (e) {}
  }
  return { ok: true, request: view(D.db.prepare('SELECT * FROM client_search_requests WHERE code=?').get(r.code)) };
}

// مسارات التشغيل (العميل في portal.js)
async function staffRoute(ctx) {
  const { res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (!p || p[0] !== 'search-requests') return false;
  if (!u) throw forbid('سجّل الدخول');
  if (['operations', 'ops_mgr', 'admin', 'executive', 'sales'].indexOf(String(u.role || '')) < 0) throw forbid('طلبات البحث للتشغيل والإدارة');
  if (method === 'GET' && !p[1]) return send(res, 200, listAll()), true;
  if (method === 'POST' && p[1] && p[2] === 'handle') { const b = (await readBody(ctx.req, 8000)) || {}; return send(res, 200, handle(p[1], b, u)), true; }
  if (method === 'GET' && p[1]) { ensure(); const r = D.db.prepare('SELECT * FROM client_search_requests WHERE code=?').get(txt(p[1], 40)); if (!r) throw nf('طلب البحث غير موجود'); return send(res, 200, { ok: true, request: view(r) }), true; }
  return false;
}

module.exports = { ensure, create, listFor, listAll, handle, staffRoute, view, OPEN, CONVERTED, CANCELED };
