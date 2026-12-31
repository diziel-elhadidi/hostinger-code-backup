'use strict';
// priceguard.js — UJ-RT-4 · UJ-RT-5 · UJ-RT-6 · UJ-RT-10
// قرار محمد 2026-12-31: **ترشيح** — البيع تحت المرجع الاسترشادي (indicative_min) مسموح،
// بس بيطلّع تحذير ظاهر، وبيلزمه موافقة مدير قبل ما النقلة تكمل. النظام **مش بيرفض** البيع،
// وكل نقلة اتباعت تحت المرجع بتظهر في تقرير انحراف بسبب الموافقة ومين وافق.
//
// المرجع نفسه من reftariff.js (١١ وجهة · فرش ٣٠ طن) — أي حالة بره نطاقه مالهاش مرجع، ومفيش تحذير.

const D = require('./db');

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS price_guard (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    offer TEXT NOT NULL,
    operation TEXT,
    price REAL NOT NULL,
    ref_price REAL,
    ref_min REAL,
    ref_max REAL,
    gap REAL,                          -- price − ref_min (سالب = تحت المرجع)
    gap_pct REAL,                      -- النسبة من المرجع
    state TEXT NOT NULL,               -- ok | below_pending | below_approved
    reason TEXT,
    approved_by TEXT,
    approved_at TEXT,
    created_at TEXT NOT NULL
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS price_guard_offer ON price_guard(offer)');
  D.db.exec('CREATE INDEX IF NOT EXISTS price_guard_state ON price_guard(state)');
}

// UJ-RT-4 + UJ-RT-10: الحارس بيرجّع قرار **استشاري** — بيوصّف، وميمنعش.
function check(input) {
  const i = input || {};
  let RT; try { RT = require('./reftariff'); } catch (e) { return { applies: false, reason: 'no_reftariff' }; }
  const hit = RT.lookup({ from_place: i.from_place, to_place: i.to_place, truck_type: i.truck_type, tons: i.tons });
  if (!hit) return { applies: false, reason: 'out_of_tariff' };
  const price = +i.price || 0;
  const below = price > 0 && price < +hit.indicative_min;
  const gap = price - +hit.indicative_min;
  return {
    applies: true,
    below,
    price,
    ref_price: hit.price,
    ref_min: hit.indicative_min,
    ref_max: hit.indicative_max,
    gap,
    gap_pct: +hit.price ? +(gap / +hit.price * 100).toFixed(2) : null,
    market_date: hit.market_date,
    message: below
      ? ('السعر أقل من الحد الأدنى الاسترشادي (' + hit.indicative_min + ' ج للنقلة) — لازم موافقة مدير قبل ما النقلة تكمل')
      : '',
  };
}

// بيسجّل قرار الحارس على عرض. مفيش منع: العرض بيتسجل بحالته (ok / below_pending).
function record(opts) {
  ensure();
  const o = opts || {};
  const r = check(o);
  if (!r.applies) return { applies: false, state: null };
  const state = r.below ? 'below_pending' : 'ok';
  D.db.prepare('INSERT INTO price_guard (offer, operation, price, ref_price, ref_min, ref_max, gap, gap_pct, state, reason, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(String(o.offer || ''), o.operation ? String(o.operation) : null, r.price, r.ref_price, r.ref_min, r.ref_max, r.gap, r.gap_pct, state, String(o.reason || ''), D.now());
  if (r.below) { try { D.audit((o.by || 'system'), 'price_below_reference', 'offers', String(o.offer || ''), { price: r.price, ref_min: r.ref_min, gap: r.gap }); } catch (e) { } }
  return Object.assign({ applies: true, state }, r);
}

function latest(offer) {
  ensure();
  try { return D.db.prepare('SELECT * FROM price_guard WHERE offer=? ORDER BY id DESC LIMIT 1').get(String(offer || '')) || null; } catch (e) { return null; }
}

// UJ-RT-5: موافقة مدير على البيع تحت المرجع — بسبب مكتوب إجباري.
function approve(offer, u, reason) {
  ensure();
  const row = latest(offer);
  if (!row) throw new Error('مفيش حارس سعر على العرض ده');
  if (row.state !== 'below_pending') return { ok: true, state: row.state, unchanged: true };
  const why = String(reason || '').trim();
  if (why.length < 3) throw new Error('اكتب سبب الموافقة على البيع تحت المرجع');
  D.db.prepare('UPDATE price_guard SET state=?, reason=?, approved_by=?, approved_at=? WHERE id=?')
    .run('below_approved', why, String((u && u.username) || ''), D.now(), row.id);
  try { D.audit((u && u.username) || 'system', 'price_below_reference_approved', 'offers', String(offer), { reason: why, gap: row.gap }); } catch (e) { }
  return { ok: true, state: 'below_approved' };
}

// هل النقلة مسموح تكمل؟ (مفيش منع للبيع — بس التقدّم بيستنى الموافقة)
function tripBlocked(offer) {
  const row = latest(offer);
  return !!(row && row.state === 'below_pending');
}

// UJ-RT-6: تقرير الانحراف — كل نقلة اتباعت تحت المرجع، بالسبب ومين وافق.
function report(opts) {
  ensure();
  const o = opts || {};
  const lim = Math.min(Math.max(+o.limit || 200, 1), 1000);
  const rows = D.db.prepare(`SELECT * FROM price_guard WHERE state IN ('below_pending','below_approved') ORDER BY id DESC LIMIT ${lim}`).all();
  const approved = rows.filter(r => r.state === 'below_approved').length;
  return {
    count: rows.length,
    approved,
    pending: rows.length - approved,
    total_gap: +rows.reduce((a, r) => a + (Number(r.gap) || 0), 0).toFixed(2),
    rows,
  };
}

module.exports = { ensure, check, record, latest, approve, tripBlocked, report };
