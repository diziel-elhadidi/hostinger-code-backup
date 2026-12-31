'use strict';
// ============================================================================
// salesrfq.js — بند SALES-QUOTE-TWO-PATHS «السيلز: مسارين للتسعير»
//   (أ) السيلز يسعّر بنفسه ويعمل عرض مباشر — ده موجود في salesquotes.js (مسار العرض العادي).
//   (ب) يمرّر الطلب للوكلاء والملاك كطلب عرض سعر، يستقبل عروضهم، ويختار منها — ده اللي الموديول هنا بيكمله،
//       وبيرد على الأسئلة المفتوحة في البند بقرارات صريحة:
//         · التوزيع: على الكل أو على مجموعة مختارة (targets) — بيتحدد وقت الإنشاء.
//         · ظهور العروض: للسيلز/التشغيل بس — العميل مايشوفش عروض الموردين (visibility).
//         · مدة الصلاحية: لكل عرض ميعاد صلاحية، والعرض المنتهي مايتختارش.
//         · الإشعار: بيتسجل حدث إشعار لكل جهة مستهدفة (وبيتنادى notify لو متاح).
//
//   POST /api/rfq {offer, targets|'all', due_at, note}
//   GET  /api/rfq?status=&offer=
//   POST /api/rfq/:id/quotes {supplier, price, currency, valid_until, note}
//   POST /api/rfq/:id/pick {quote_id, reason}
//   GET  /api/rfq/:id
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit };
  try { ensure(); } catch (e) { console.error('salesrfq.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS rfq_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, targets TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT 'all', status TEXT NOT NULL DEFAULT 'مفتوح',
    due_at TEXT, note TEXT, created_by TEXT, created_at TEXT, picked_quote INTEGER, picked_at TEXT, pick_reason TEXT)`);
  x.db.exec(`CREATE TABLE IF NOT EXISTS rfq_quotes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, rfq INTEGER NOT NULL, supplier TEXT NOT NULL,
    price REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'جنيه', valid_until TEXT, note TEXT,
    status TEXT NOT NULL DEFAULT 'مقدّم', created_at TEXT)`);
  x.db.exec(`CREATE TABLE IF NOT EXISTS rfq_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, rfq INTEGER NOT NULL, kind TEXT NOT NULL, at TEXT, by TEXT, detail TEXT)`);
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_rfq_offer ON rfq_requests(offer, status)');
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_rfq_quotes ON rfq_quotes(rfq, status)');
}
const WHO = (u) => String((u && (u.username || u.name)) || 'system');
const nowIso = (x) => (x.now && x.now()) || new Date().toISOString();
const day = (v) => { const s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };
function notify(targets, req, user) {
  try { const NT = require('./notify'); if (NT && NT.safe) NT.safe(() => NT.notify([], { title: 'طلب عرض سعر جديد', title_en: 'New quote request', body: 'طلب عرض سعر على الطلب ' + req.offer, tag: 'rfq-' + req.id, type: 'offers' })); } catch (e) { }
}

function create(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const offer = String(input.offer || '').trim();
  if (!offer) { const e = new Error('الطلب (offer) مطلوب'); e.status = 400; throw e; }
  const all = input.all === true || String(input.targets || '').toLowerCase() === 'all';
  const targets = all ? [] : (Array.isArray(input.targets) ? input.targets : String(input.targets || '').split(',')).map(s => String(s).trim()).filter(Boolean);
  if (!all && !targets.length) { const e = new Error('حدد التوزيع: الكل (all) أو قايمة وكلاء/ملاك'); e.status = 400; throw e; }
  const at = nowIso(x);
  const id = x.db.prepare('INSERT INTO rfq_requests(offer,targets,scope,status,due_at,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(offer, all ? 'all' : targets.join(','), all ? 'all' : 'selected', 'مفتوح', day(input.due_at), input.note ? String(input.note) : null, WHO(user), at).lastInsertRowid;
  x.db.prepare('INSERT INTO rfq_events(rfq,kind,at,by,detail) VALUES(?,?,?,?,?)').run(id, 'توزيع', at, WHO(user), all ? 'كل الوكلاء والملاك' : targets.join(', '));
  try { x.audit(WHO(user), 'rfq_created', 'offers', offer, { scope: all ? 'all' : targets, due_at: day(input.due_at) }); } catch (e) { }
  const req = get(id);
  notify(targets, req, user);
  return req;
}

function get(id) {
  const x = DB(); ensure();
  const r = x.db.prepare('SELECT * FROM rfq_requests WHERE id=?').get(Number(id));
  if (!r) { const e = new Error('طلب عرض السعر غير موجود'); e.status = 404; throw e; }
  r.quotes = x.db.prepare('SELECT * FROM rfq_quotes WHERE rfq=? ORDER BY price').all(r.id);
  r.events = x.db.prepare('SELECT * FROM rfq_events WHERE rfq=? ORDER BY id').all(r.id);
  return r;
}

function addQuote(id, input, user) {
  const x = DB(); ensure();
  input = input || {};
  const r = get(id);
  if (r.status !== 'مفتوح') { const e = new Error('طلب عرض السعر مقفول (' + r.status + ')'); e.status = 409; throw e; }
  const supplier = String(input.supplier || '').trim();
  if (!supplier) { const e = new Error('الجهة المقدّمة (وكيل/مالك) مطلوبة'); e.status = 400; throw e; }
  if (r.scope === 'selected' && !String(r.targets).split(',').includes(supplier)) { const e = new Error('الجهة ' + supplier + ' مش من ضمن المستهدفين في الطلب ده'); e.status = 403; throw e; }
  const price = Number(input.price);
  if (!(price > 0)) { const e = new Error('السعر لازم يكون أكبر من صفر'); e.status = 400; throw e; }
  const vu = day(input.valid_until);
  if (vu && vu < String(nowIso(x)).slice(0, 10)) { const e = new Error('ميعاد الصلاحية فات'); e.status = 400; throw e; }
  const at = nowIso(x);
  const qid = x.db.prepare('INSERT INTO rfq_quotes(rfq,supplier,price,currency,valid_until,note,status,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(r.id, supplier, Math.round(price * 100) / 100, String(input.currency || 'جنيه'), vu, input.note ? String(input.note) : null, 'مقدّم', at).lastInsertRowid;
  x.db.prepare('INSERT INTO rfq_events(rfq,kind,at,by,detail) VALUES(?,?,?,?,?)').run(r.id, 'عرض وصل', at, WHO(user), supplier + ' — ' + price);
  try { x.audit(WHO(user), 'rfq_quote', 'offers', r.offer, { supplier, price }); } catch (e) { }
  return get(r.id);
}

function pick(id, quoteId, user, reason) {
  const x = DB(); ensure();
  const r = get(id);
  if (r.status !== 'مفتوح') { const e = new Error('طلب عرض السعر مقفول (' + r.status + ')'); e.status = 409; throw e; }
  const q = x.db.prepare('SELECT * FROM rfq_quotes WHERE id=? AND rfq=?').get(Number(quoteId), r.id);
  if (!q) { const e = new Error('العرض غير موجود في الطلب ده'); e.status = 404; throw e; }
  const today = String(nowIso(x)).slice(0, 10);
  if (q.valid_until && q.valid_until < today) { const e = new Error('العرض انتهت صلاحيته (' + q.valid_until + ') — اطلب عرض محدّث'); e.status = 409; throw e; }
  const at = nowIso(x);
  x.db.exec('BEGIN');
  try {
    x.db.prepare("UPDATE rfq_quotes SET status='مختار' WHERE id=?").run(q.id);
    x.db.prepare("UPDATE rfq_quotes SET status='مرفوض' WHERE rfq=? AND id<>? AND status='مقدّم'").run(r.id, q.id);
    x.db.prepare("UPDATE rfq_requests SET status='مختار', picked_quote=?, picked_at=?, pick_reason=? WHERE id=?").run(q.id, at, reason ? String(reason) : null, r.id);
    x.db.prepare('INSERT INTO rfq_events(rfq,kind,at,by,detail) VALUES(?,?,?,?,?)').run(r.id, 'اختيار', at, WHO(user), q.supplier + ' — ' + q.price);
    x.db.exec('COMMIT');
  } catch (e) { try { x.db.exec('ROLLBACK'); } catch (x2) { } throw e; }
  try { x.audit(WHO(user), 'rfq_picked', 'offers', r.offer, { supplier: q.supplier, price: q.price, quote: q.id }); } catch (e) { }
  return get(r.id);
}

function list(opts) {
  opts = opts || {}; const x = DB(); ensure();
  let sql = 'SELECT * FROM rfq_requests WHERE 1=1'; const a = [];
  if (opts.status) { sql += ' AND status=?'; a.push(String(opts.status)); }
  if (opts.offer) { sql += ' AND offer=?'; a.push(String(opts.offer)); }
  sql += ' ORDER BY id DESC LIMIT 300';
  const rows = x.db.prepare(sql).all(...a).map(r => {
    const qs = x.db.prepare('SELECT id,supplier,price,valid_until,status FROM rfq_quotes WHERE rfq=? ORDER BY price').all(r.id);
    return Object.assign({}, r, { quotes_count: qs.length, best: qs.filter(q => q.status === 'مقدّم')[0] || null });
  });
  return { count: rows.length, rows };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'rfq') return false;
  const role = String((u && u.role) || '');
  const SEE = ['admin', 'executive', 'sales', 'sales_mgr', 'operations', 'ops_mgr', 'reviewer'];
  const WRITE = ['admin', 'executive', 'sales', 'sales_mgr', 'operations', 'ops_mgr'];
  if (!SEE.includes(role)) throw forbid('طلبات عروض الأسعار للسيلز والتشغيل');
  const url = new URL(req.url, 'https://x');
  if (method === 'GET' && !p[1]) return send(res, 200, list({ status: url.searchParams.get('status'), offer: url.searchParams.get('offer') })), true;
  if (method === 'GET' && p[1]) return send(res, 200, get(p[1])), true;
  if (method === 'POST' && !p[1]) { if (!WRITE.includes(role)) throw forbid('فتح طلب عرض سعر للسيلز'); const b = await readBody(req); return send(res, 200, create(b, u)), true; }
  if (method === 'POST' && p[2] === 'quotes') { const b = await readBody(req); return send(res, 200, addQuote(p[1], b, u)), true; }
  if (method === 'POST' && p[2] === 'pick') { if (!WRITE.includes(role)) throw forbid('اختيار العرض للسيلز'); const b = await readBody(req); return send(res, 200, pick(p[1], b.quote_id, u, b.reason)), true; }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, create, addQuote, pick, get, list };
