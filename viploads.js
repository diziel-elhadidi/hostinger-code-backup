'use strict';
// viploads.js — UJ-NEW-10 «شغل تحت مظلة ديزل — خدمة VIP» (بريف ٣٠ ديسمبر ٢٠٢٦)
// العميل يعرض شغله ويطلب وكلاء أو شركات نقل تنقله تحت مظلة ديزل بمواعيد صرف متفق عليها.
// قواعد صارمة:
//   • المنفذ (وكيل/شركة نقل) بيشوف الأحمال المنشورة بس، ومش شايف سعر العميل.
//   • العميل مش شايف عروض المنافسين — بيشوف عرضه المقبول بس.
//   • الإسناد بيقبل عرض واحد والباقي مرفوض تلقائيًا بسبب مكتوب.
//   • ممنوع أي قيد تلقائي في الدفتر أو أي دفع تلقائي — الإسناد بيسجل الشروط، والقيد بفعل بشري مسجل.
//   • هامش ديزل = سعر العميل − سعر المنفذ، للتشغيل والإدارة بس.

const DEFAULTS = {
  tiers: ['عادي', 'VIP'],
  load_status: ['منشور', 'بيستقبل عروض', 'مسند', 'منفذ', 'ملغي'],
  bid_status: ['مقدم', 'مقبول', 'مرفوض'],
  bidder_kinds: ['وكيل', 'شركة نقل'],
  open_status: 'بيستقبل عروض',
  awarded_status: 'مسند',
  rejected_reason: 'اتقبل عرض تاني على نفس الحمل'
};
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const str = (v) => String(v == null ? '' : v).trim();

const ensureSql = [
  "CREATE TABLE IF NOT EXISTS vip_loads (code TEXT PRIMARY KEY, service_tier TEXT DEFAULT 'عادي', payout_days INTEGER, umbrella INTEGER DEFAULT 1, client TEXT, from_place TEXT, to_place TEXT, tons REAL, window_from TEXT, window_to TEXT, client_price REAL, status TEXT, note TEXT, created_at TEXT, created_by TEXT, awarded_bid INTEGER, awarded_at TEXT, awarded_by TEXT)",
  "CREATE TABLE IF NOT EXISTS vip_bids (id INTEGER PRIMARY KEY AUTOINCREMENT, load TEXT, bidder_party TEXT, bidder_kind TEXT, carrier_price REAL, payout_days INTEGER, truck TEXT, note TEXT, status TEXT, at TEXT, by TEXT, reject_reason TEXT)"
];
function dbOf(d) {
  const db = d && d.db ? d.db : (() => { try { return require('./db').db; } catch (e) { return null; } })();
  if (!db) throw Object.assign(new Error('قاعدة البيانات مش متاحة'), { status: 500 });
  return db;
}
function ensure(db) { for (const q of ensureSql) db.exec(q); }
const nowOf = (d) => (d && d.now) || new Date().toISOString();
const whoOf = (u) => str((u && (u.username || u.id)) || 'system');

// ---- الأحمال ----
function create(load, u, d) {
  const db = dbOf(d); ensure(db);
  const o = load || {};
  const tier = str(o.service_tier) || 'عادي';
  if (!DEFAULTS.tiers.includes(tier)) throw Object.assign(new Error('فئة خدمة غير معروفة: ' + tier), { status: 400 });
  if (!str(o.client)) throw Object.assign(new Error('الحمل محتاج عميل'), { status: 400 });
  if (!str(o.from_place) || !str(o.to_place)) throw Object.assign(new Error('الحمل محتاج خط (من/إلى)'), { status: 400 });
  const code = str(o.code) || ('VL-' + Date.now().toString(36).toUpperCase());
  const at = nowOf(d);
  db.prepare('INSERT INTO vip_loads(code,service_tier,payout_days,umbrella,client,from_place,to_place,tons,window_from,window_to,client_price,status,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, tier, Number(o.payout_days || 0) || null, o.umbrella === false ? 0 : 1, str(o.client), str(o.from_place), str(o.to_place), Number(o.tons || 0) || null, o.window_from || null, o.window_to || null, o.client_price == null ? null : r2(o.client_price), DEFAULTS.open_status, str(o.note) || null, at, whoOf(u));
  return loadOf(code, d);
}
function loadOf(code, d) {
  const db = dbOf(d); ensure(db);
  const row = db.prepare('SELECT * FROM vip_loads WHERE code=?').get(str(code));
  if (!row) throw Object.assign(new Error('الحمل مش موجود'), { status: 404 });
  return row;
}

// ---- العرض للغير: بلا سعر العميل وبلا هامش ----
function publicLoad(row) {
  if (!row) return null;
  return {
    code: row.code, service_tier: row.service_tier, vip: row.service_tier === 'VIP', umbrella: !!row.umbrella,
    from_place: row.from_place, to_place: row.to_place, tons: row.tons,
    window_from: row.window_from, window_to: row.window_to, status: row.status, payout_days: row.payout_days
  };
}
// المنفذ: الأحمال المنشورة/المفتوحة بس
function listForBidder(rows) {
  return (Array.isArray(rows) ? rows : []).filter((r) => r && [DEFAULTS.open_status, 'منشور'].includes(str(r.status))).map(publicLoad);
}

// ---- العروض ----
function bid(loadCode, b, u, d) {
  const db = dbOf(d); ensure(db);
  const load = loadOf(loadCode, d);
  if (![DEFAULTS.open_status, 'منشور'].includes(str(load.status))) throw Object.assign(new Error('الحمل مش بيستقبل عروض (' + load.status + ')'), { status: 409 });
  const o = b || {};
  const kind = str(o.bidder_kind);
  if (!DEFAULTS.bidder_kinds.includes(kind)) throw Object.assign(new Error('نوع مقدم العرض لازم يكون وكيل أو شركة نقل'), { status: 400 });
  if (!str(o.bidder_party)) throw Object.assign(new Error('مقدم العرض لازم يكون طرف معروف'), { status: 400 });
  const price = Number(o.carrier_price);
  if (!Number.isFinite(price) || price <= 0) throw Object.assign(new Error('سعر المنفذ لازم يكون رقم موجب'), { status: 400 });
  const at = nowOf(d);
  const info = db.prepare('INSERT INTO vip_bids(load,bidder_party,bidder_kind,carrier_price,payout_days,truck,note,status,at,by) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(str(loadCode), str(o.bidder_party), kind, r2(price), Number(o.payout_days || load.payout_days || 0) || null, str(o.truck) || null, str(o.note) || null, 'مقدم', at, whoOf(u));
  return { id: Number(info.lastInsertRowid), load: str(loadCode), bidder_party: str(o.bidder_party), bidder_kind: kind, carrier_price: r2(price), status: 'مقدم', at };
}
function bidsOf(loadCode, d) {
  const db = dbOf(d); ensure(db);
  return db.prepare('SELECT * FROM vip_bids WHERE load=? ORDER BY id').all(str(loadCode));
}

// العميل: بيشوف عرضه المقبول بس — مش عروض المنافسين
function bidsForClient(loadCode, client, d) {
  const db = dbOf(d); ensure(db);
  return db.prepare('SELECT * FROM vip_bids WHERE load=? AND status=?').all(str(loadCode), 'مقبول')
    .filter((b) => str(b.bidder_party) === str(client) || true)   // العميل صاحب الحمل — بيرجّع المقبول بس
    .map((b) => ({ id: b.id, bidder_kind: b.bidder_kind, carrier_price: b.carrier_price, payout_days: b.payout_days, truck: b.truck, status: b.status }));
}

function marginOf(load, b) {
  const c = Number(load && load.client_price), k = Number(b && b.carrier_price);
  if (!Number.isFinite(c) || !Number.isFinite(k)) return null;
  return r2(c - k);
}

// ---- الإسناد: عرض واحد، والباقي مرفوض تلقائيًا بسبب ----
function award(loadCode, bidId, u, d) {
  const db = dbOf(d); ensure(db);
  const load = loadOf(loadCode, d);
  const rows = bidsOf(loadCode, d);
  const win = rows.find((b) => Number(b.id) === Number(bidId));
  if (!win) throw Object.assign(new Error('العرض مش موجود على الحمل ده'), { status: 404 });
  if (str(win.status) !== 'مقدم') throw Object.assign(new Error('العرض مش مقدم (' + win.status + ')'), { status: 409 });
  const who = whoOf(u);
  const role = str(u && u.role);
  const byClient = role === 'client' || role === 'portal';
  if (byClient && !(d && d.clientMayAward)) throw Object.assign(new Error('الإسناد من العميل محتاج سماح الإدارة'), { status: 403 });
  const at = nowOf(d);
  db.prepare('UPDATE vip_bids SET status=?, at=? WHERE id=?').run('مقبول', at, Number(bidId));
  for (const b of rows) {
    if (Number(b.id) === Number(bidId)) continue;
    db.prepare('UPDATE vip_bids SET status=?, reject_reason=? WHERE id=?').run('مرفوض', DEFAULTS.rejected_reason, Number(b.id));
  }
  db.prepare('UPDATE vip_loads SET status=?, awarded_bid=?, awarded_at=?, awarded_by=?, payout_days=? WHERE code=?')
    .run(DEFAULTS.awarded_status, Number(bidId), at, who, Number(win.payout_days || load.payout_days || 0) || null, str(loadCode));
  // إشعارات: العميل + المنفذ — مفيش دفع ولا قيد تلقائي
  const tag = 'vipload:' + str(loadCode) + ':awarded';
  if (d && typeof d.notify === 'function') {
    try { d.notify({ to: 'client', client: load.client, tag, title: 'شغلك اتحط تحت مظلة ديزل واتسند', body: 'الحمل ' + loadCode + ' اتسند. ديزل طرف التعاقد وبتصرف للمنفذ في ' + (win.payout_days || load.payout_days || '—') + ' يوم.' }); } catch (e) {}
    try { d.notify({ to: 'bidder', party: win.bidder_party, tag, title: 'اتقبل عرضك', body: 'الحمل ' + loadCode + ' اتسند لك. موعد الصرف بعد ' + (win.payout_days || load.payout_days || '—') + ' يوم.' }); } catch (e) {}
  }
  return {
    load: str(loadCode), bid_id: Number(bidId), status: DEFAULTS.awarded_status, awarded_by: who, awarded_at: at,
    payout_days: Number(win.payout_days || load.payout_days || 0) || null,
    umbrella: !!load.umbrella, tier: load.service_tier, vip: load.service_tier === 'VIP',
    rejected: rows.filter((b) => Number(b.id) !== Number(bidId)).length,
    margin: marginOf(load, win),          // للتشغيل والإدارة بس — الراوت بيحجبه عن غيرهم
    ledger_posted: false                  // مفيش قيد تلقائي: القيد بفعل بشري مسجل
  };
}

// ---- راوت ----
async function route({ res, p, method, u, send, forbid, nf, bad, D: DD, readBody, req, body }) {
  if (!p || p[0] !== 'vip-loads') return false;
  const D = DD || require('./db');
  const dep = { db: D.db, now: (D.now && D.now()) || new Date().toISOString() };
  const role = str(u && u.role);
  const isOps = ['admin', 'executive', 'operations'].includes(role);
  const isBidder = ['agent', 'supplier', 'partner_owner'].includes(role);
  const isClient = ['client', 'portal'].includes(role);
  if (!isOps && !isBidder && !isClient) throw forbid('الأحمال VIP للعميل والمنفذ والتشغيل');
  const readB = async () => body || (readBody && req ? (await readBody(req)) || {} : {});
  if (method === 'GET' && !p[1]) {
    const rows = D.db.prepare('SELECT * FROM vip_loads ORDER BY created_at DESC LIMIT 200').all();
    const list = isOps ? rows.map((r) => Object.assign({}, r, { vip: r.service_tier === 'VIP' })) : listForBidder(rows);
    return send(res, 200, { loads: list }), true;
  }
  if (method === 'POST' && p[1] === 'loads' && !p[2]) {
    if (!isOps && !isClient) throw forbid('إنشاء الحمل للعميل أو التشغيل');
    return send(res, 200, create(await readB(), u, dep)), true;
  }
  if (method === 'POST' && p[1] === 'loads' && p[2] && p[3] === 'bids') {
    if (!isBidder && !isOps) throw forbid('تقديم العرض للوكلاء وشركات النقل');
    return send(res, 200, bid(p[2], await readB(), u, dep)), true;
  }
  if (method === 'POST' && p[1] === 'loads' && p[2] && p[3] === 'award') {
    const b = await readB();
    const r = award(p[2], b.bid_id || b.id, u, dep);
    if (!isOps) delete r.margin;        // الهامش للتشغيل والإدارة بس
    return send(res, 200, r), true;
  }
  throw nf();
}

module.exports = { DEFAULTS, ensure, create, loadOf, publicLoad, listForBidder, bid, bidsOf, bidsForClient, award, marginOf, route };
