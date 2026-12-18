'use strict';

const D = require('./db');
const { expiresAt } = require('./credit-hold-time');
const TERMINAL = new Set(['مرفوض', 'ملغي', 'ملغاة']);
const agreed = (o) => o && o.status === 'تم الاتفاق';
const terminal = (o) => !o ? 'deleted' : TERMINAL.has(o.status) || o.approval === 'مرفوض' ? 'closed' : +o.is_archived ? 'archived' : null;
const money = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const fail = (status, message) => Object.assign(new Error(message), { status });
function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS api_credit_holds (
    offer_id INTEGER PRIMARY KEY, offer TEXT NOT NULL, party TEXT NOT NULL, amount REAL NOT NULL,
    created_at TEXT NOT NULL, hold_expires_at TEXT NOT NULL, released_at TEXT, release_reason TEXT
  ); CREATE INDEX IF NOT EXISTS api_credit_holds_party ON api_credit_holds(party) WHERE released_at IS NULL;`);
}
function exists() { return !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='api_credit_holds'").get(); }
function byOffer(offer) { return exists() ? D.db.prepare('SELECT h.* FROM api_credit_holds h JOIN offers o ON o.id=h.offer_id WHERE o.code=?').get(offer) : null; }
function release(offerId, reason, actor, now = D.now()) {
  const r = D.db.prepare('UPDATE api_credit_holds SET released_at=?, release_reason=? WHERE offer_id=? AND released_at IS NULL RETURNING amount,party,offer').get(now, reason, offerId);
  if (r) D.audit(actor || 'system', 'api_credit_released', 'offers', r.offer, { reason, amount: r.amount, party: r.party });
  return !!r;
}
function sweep(party, now = D.now()) {
  const rows = D.db.prepare(`SELECT h.offer_id, h.hold_expires_at, o.code, o.status, o.approval, o.is_archived
    FROM api_credit_holds h LEFT JOIN offers o ON o.id=h.offer_id WHERE h.party=? AND h.released_at IS NULL`).all(party);
  let count = 0;
  for (const r of rows) {
    const reason = terminal(r.code ? r : null) || (!agreed(r) && r.hold_expires_at <= now ? 'expired' : null);
    if (reason && release(r.offer_id, reason, 'system', now)) count++;
  }
  return count;
}
function insert({ offer, party, amount, pickup, createdAt, settings }, actor) {
  const end = expiresAt(pickup, createdAt, settings);
  if (amount > 0 && end <= createdAt) throw fail(422, 'مدة حجز الائتمان لتاريخ التحميل ده خلصت. راجع التاريخ.');
  const row = D.db.prepare('SELECT id FROM offers WHERE code=?').get(offer);
  if (!row) throw new Error('الطلب غير موجود عند إنشاء حجز الائتمان');
  D.db.prepare('INSERT INTO api_credit_holds(offer_id,offer,party,amount,created_at,hold_expires_at,released_at,release_reason) VALUES(?,?,?,?,?,?,?,?)').run(row.id, offer, party, amount, createdAt, end, amount > 0 ? null : createdAt, amount > 0 ? null : 'cash');
  if (amount > 0) D.audit(actor, 'api_credit_reserved', 'offers', offer, { party, amount, hold_expires_at: end });
}
function coverage(R, offer, party) {
  const f = (R.offers || []).find(x => x.code === offer && x.client === party);
  if (!f) return 0;
  const wo = f.currency === 'EGP' ? Number(f.wo_quote) || 0 : 0;
  const billed = (R.operations || []).filter(o => o.offer === offer && o.client === party && o.c_cur === 'EGP' && o._due)
    .reduce((sum,o) => sum + (Number(o.cinv) || 0),0);
  return money(wo + billed);
}
function remainingFor(R, h, offer, now = D.now()) {
  if (!h || !offer || h.released_at || terminal(offer) || (!agreed(offer) && h.hold_expires_at <= now)) return 0;
  return money(Math.max(0, h.amount - coverage(R, h.offer, h.party)));
}
function extraOpen(R, party, now = D.now(), except = null) {
  if (!exists()) return 0;
  const rows = D.db.prepare(`SELECT h.offer,h.party,h.amount,h.hold_expires_at,o.status,o.approval,o.is_archived
    FROM api_credit_holds h JOIN offers o ON o.id=h.offer_id AND o.client=h.party
    WHERE h.party=? AND h.released_at IS NULL`).all(party);
  return money(rows.reduce((sum,h) => sum + (h.offer === except ? 0 : remainingFor(R, h, h, now)),0));
}
const CHANGE_KEYS = new Set(['status', 'approval', 'is_archived', 'client', 'currency', 'price', 'pay_terms', 'trucks_needed', 'tons', 'unit', 'unit_price']);
function affects(patch) { return !!patch && Object.keys(patch).some(k => CHANGE_KEYS.has(k)); }
function beforeOfferChange(h, old, patch, actor) {
  if (!old) throw fail(404, 'الطلب غير موجود');
  const next = { ...old, ...patch };
  const at = D.now();
  if (next.client !== h.party || String(next.currency || 'EGP') !== 'EGP') throw fail(400, 'طلب API عليه حجز ائتمان بالجنيه، لا يمكن تغيير العميل أو العملة على الطلب نفسه.');
  const closed = terminal(next);
  if (closed) { release(h.offer_id, closed, actor, at); return; }
  const CG = require('./credit-gate');
  const terms = CG.termsClass(next.pay_terms);
  if (terms === 'cash') { release(h.offer_id, 'cash', actor, at); return; }
  if (terms === 'unknown') throw fail(400, 'شروط الدفع ناقصة على طلب API.');
  const amount = CG.orderValue(next);
  if (!Number.isFinite(amount) || amount <= 0) throw fail(400, 'قيمة طلب API لازم تبقى أكبر من صفر.');
  const wasActive = !h.released_at && !terminal(old) && (agreed(old) || h.hold_expires_at > at);
  const stillExpired = !agreed(next) && h.hold_expires_at <= at;
  if (stillExpired) {
    release(h.offer_id, 'expired', actor, at);
    return;
  }
  const extra = money(wasActive ? amount - h.amount : amount);
  if (extra > 0) {
    const ev = CG.evaluate(h.party, extra, { payTerms: next.pay_terms });
    if (!ev || ev.ok !== true) throw fail(503, 'تعذر التحقق من حد الائتمان.');
    if (ev.over || !(ev.limit > 0)) throw fail(402, ev.msg);
  }
  if (extra !== 0 || !wasActive || agreed(old) !== agreed(next)) {
    D.db.prepare('UPDATE api_credit_holds SET amount=?, released_at=NULL, release_reason=NULL WHERE offer_id=?').run(amount, h.offer_id);
    const action = !wasActive ? 'api_credit_reinstated' : extra > 0 ? 'api_credit_increased' : extra < 0 ? 'api_credit_reduced' : 'api_credit_converted';
    D.audit(actor, action, 'offers', h.offer, { party: h.party, amount, change: extra, agreed: agreed(next), hold_expires_at: h.hold_expires_at });
  }
}
function onArchive(offer, on, actor) {
  const h = byOffer(offer);
  if (!h) return false;
  const old = D.db.prepare('SELECT * FROM offers WHERE code=?').get(offer);
  if (!old) return false;
  if (on) { release(h.offer_id, 'archived', actor, D.now()); return true; }
  if (h.release_reason !== 'archived') return false;
  beforeOfferChange(h, { ...old, is_archived: 1 }, { is_archived: 0 }, actor);
  return true;
}
function sweepAll() {
  if (!exists()) return 0;
  return D.tx(() => D.db.prepare('SELECT DISTINCT party FROM api_credit_holds WHERE released_at IS NULL').all().reduce((n,r) => n + sweep(r.party),0), 'immediate');
}
module.exports = { ensure, byOffer, insert, release, sweep, sweepAll, onArchive, extraOpen, remainingFor, coverage, affects, beforeOfferChange, fail, agreed, terminal, money };
