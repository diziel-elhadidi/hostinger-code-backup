'use strict';
// ============================================================================
// offerpresent.js — سجل «العرض اتعرض على العميل» (OFFER-PRESENTED-LOG)
//
// قرار محمد ١ يناير ٢٠٢٧ (عبر main): مفيش تثبيت سعر. الرقم بيتغيّر عادي طول ما
// العروض بتتقدم لحد ما العميل يوافق — والمطلوب **سجل عندنا** لكل سعر اتعرض:
// السعر · وقت العرض · النقلة · مين شافه · إيه اللي اتغيّر.
//
// التعريف: «اتعرض» = اللحظة اللي السيرفر فيها بيبني رد للعميل وفيه رقم:
//   • portal.js:1350 — قايمة طلبات العميل (كل مرة يفتح بوابته)
//   • portal.js:1575 — عرض واحد بالتفصيل (orderView)
// مفيش حدث «إرسال» في الكود، وحالة «مرسل للعميل» بتتحط بإيد الموظف — فمش مصدر.
//
// القواعد:
//   • إضافة بس: مفيش UPDATE ولا DELETE على الجدول (append-only).
//   • صف جديد بس لما السعر يتغيّر (أو أول مرة) — نفس السعر يتعرض تاني = مفيش صف.
//   • first_presented_at على العرض نفسه = أول وقت اتشاور فيه السعر ده.
//   • rates_snapshot = النسب والإضافات وقت العرض — ده اللي بيجاوب «إيه اللي اتغيّر».
// ============================================================================
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

function ensure(D) {
  D.db.exec(`CREATE TABLE IF NOT EXISTS offer_presentations(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    offer TEXT NOT NULL,
    quote TEXT,
    operation TEXT,
    price REAL,
    unit TEXT,
    prev_price REAL,
    delta REAL,
    presented_at TEXT NOT NULL,
    seen_by TEXT,
    party TEXT,
    source TEXT,
    rates TEXT,
    extras REAL,
    ip TEXT
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_offer_presentations_offer ON offer_presentations(offer, id)');
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_offer_presentations_at ON offer_presentations(presented_at)');
  // عمود «أول وقت اتشاور فيه السعر» على العرض — يتضاف مرة واحدة
  try {
    const cols = D.db.prepare("PRAGMA table_info(offers)").all().map((c) => c.name);
    if (!cols.includes('first_presented_at')) D.db.exec('ALTER TABLE offers ADD COLUMN first_presented_at TEXT');
  } catch (e) { /* الجدول لسه مش موجود — أول ensure بيعمله */ }
}

function lastRow(D, offer) {
  try { return D.db.prepare('SELECT * FROM offer_presentations WHERE offer=? ORDER BY id DESC LIMIT 1').get(String(offer)) || null; } catch (e) { return null; }
}

// النسب والإضافات وقت العرض — «إيه اللي اتغيّر» بتتقرا من هنا
function snapshot(D) {
  try {
    const S = D.getSettings() || {};
    return {
      truck_pct: S.truck_pct ?? null,
      diesel_pct: S.diesel_pct ?? null,
      agent_commission_pct: S.agent_commission_pct ?? null,
      admin_fee_pct: S.admin_fee_pct ?? null,
      insurance_reserve_pct: S.insurance_reserve_pct ?? null,
      vat_rate: S.vat_rate ?? null,
      client_markup_pct: S.client_markup_pct ?? null,
    };
  } catch (e) { return null; }
}

// note(D, offerRow, opts) — بيسجّل العرض لو السعر جديد. بيرجّع الصف اللي اتكتب أو null.
function note(D, f, opts) {
  const o = opts || {};
  if (!f || !f.code) return null;
  ensure(D);   // الجدول لازم يتعمل قبل أي قراءة/كتابة — حتى لو السعر لسه مش معروف
  // السعر اللي العميل شافه فعلاً: اللي بيتبعت في الرد (opts.price) — مش عمود مخزّن
  const _raw = o.price != null ? o.price : (f.client_price != null && Number(f.client_price) > 0 ? f.client_price : f.price);
  const price = _raw == null ? null : r2(_raw);
  if (!(Number(price) > 0)) return null;            // عرض بلا سعر مش «اتعرض»
  const prev = lastRow(D, f.code);
  const prevPrice = prev && prev.price != null ? r2(prev.price) : null;
  if (prevPrice != null && Math.abs(prevPrice - price) < 0.005) return null;   // نفس السعر — مفيش صف جديد
  const at = D.now();
  const rates = snapshot(D);
  try {
    D.db.prepare(`INSERT INTO offer_presentations(offer,quote,operation,price,unit,prev_price,delta,presented_at,seen_by,party,source,rates,extras,ip)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      String(f.code), o.quote ? String(o.quote) : null, f.operation ? String(f.operation) : null, price,
      f.unit ? String(f.unit) : null, prevPrice,
      prevPrice == null ? null : r2(price - prevPrice),
      at, o.seenBy ? String(o.seenBy) : null, o.party ? String(o.party) : null,
      o.source ? String(o.source) : null, rates ? JSON.stringify(rates) : null,
      o.extras == null ? null : r2(o.extras), o.ip ? String(o.ip).slice(0, 60) : null);
  } catch (e) { return null; }
  // أول وقت اتشاور فيه السعر — مرة واحدة على العرض
  try {
    const row = D.db.prepare('SELECT first_presented_at FROM offers WHERE code=?').get(String(f.code));
    if (row && !row.first_presented_at) D.db.prepare('UPDATE offers SET first_presented_at=? WHERE code=?').run(at, String(f.code));
  } catch (e) { /* العمود مش موجود في بيئة قديمة */ }
  try { D.bump(); } catch (e) {}
  return { offer: f.code, price, prev_price: prevPrice, at };
}

function noteMany(D, rows, opts) {
  const out = [];
  for (const f of rows || []) { const r = note(D, f, opts); if (r) out.push(r); }
  return out;
}

// تقرير الأدمن: اسم العميل · النقلة/الطلب · السعر · التاريخ
function list(D, opts) {
  const o = opts || {};
  ensure(D);
  const lim = Math.min(500, Math.max(1, +(o.limit || 100)));
  try {
    return D.db.prepare(`SELECT p.id, p.offer, p.operation, p.price, p.unit, p.prev_price, p.delta,
        p.presented_at, p.seen_by, p.party, p.source, p.rates, p.extras,
        f.client AS client_code, pt.name AS client_name, f.from_place, f.to_place, f.status AS offer_status
      FROM offer_presentations p LEFT JOIN offers f ON f.code = p.offer LEFT JOIN parties pt ON pt.code = f.client
      ${o.offer ? 'WHERE p.offer = ?' : ''}
      ORDER BY p.id DESC LIMIT ${lim}`).all(...(o.offer ? [String(o.offer)] : []));
  } catch (e) { return []; }
}

module.exports = { ensure, note, noteMany, list, lastRow };
