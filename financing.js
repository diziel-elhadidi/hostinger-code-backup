'use strict';
// ============================================================================
// financing.js — TRIP-FINANCING-PARTY (قرار محمد ٣١ ديسمبر ٢٠٢٦)
//   مين بيستحمل الصبر في النقلة. كل نقلة تتسجل بواحدة من تلات حالات، ولكل حالة سعر وعمولة:
//   ١) client_paid     — العميل دفع (كاش/عربون): السعر العادي وعمولة ديزل العادية.
//   ٢) agent_financed  — الوكيل مستحمل: العميل بيصبر، ديزل بتوصّله بالوكيل، والوكيل بيصرف ويستحمل
//                        ⇒ النظام بيسجل الوكيل طرفًا ممولًا (financing_party).
//   ٣) truck_financed  — العربية مستحملة: عربية المالك أو الوكيل اللي بيستحمل الصبر وبيصرف ويستنى.
//      ديزل مش عندها عربيات ومش بتقدّم فلوس — السجل ده بيسمّي الطرف المستحمل بس. سعرها أعلى
//                        (financing_truck_markup_pct) وعمولة ديزل وساطة بسيطة (financing_brokerage_pct).
//   البوابة financing_gate = '1' بتمنع أي نقلة من غير حالة — افتراضيًا مقفولة عشان النقلات
//   القديمة ماتتوقفش؛ لما محمد يفتحها كل نقلة جديدة لازم تحدد حالتها.
//   الملف ده بيحسب بس — مفيش كتابة فلوس هنا.
// ============================================================================
const STATES = {
  client_paid: { ar: 'العميل دفع', en: 'Client paid' },
  agent_financed: { ar: 'الوكيل مستحمل', en: 'Agent financed' },
  truck_financed: { ar: 'العربية مستحملة', en: 'Truck financed' },
};
const KEYS = Object.keys(STATES);
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const truthy = (v) => v === true || String(v) === '1' || String(v) === 'true';

function settings() {
  let S = {};
  try { S = require('./db').getSettings() || {}; } catch (e) { S = {}; }
  const num = (v, d) => (v == null || v === '' || !Number.isFinite(+v) || +v < 0 || +v >= 0.9) ? d : +v;
  return {
    gate: truthy(S.financing_gate),
    truckMarkup: num(S.financing_truck_markup_pct, 0),        // سعر أعلى للعربية المستحملة
    brokerage: num(S.financing_brokerage_pct, 0),             // عمولة وساطة ديزل في الحالة دي
  };
}
const norm = (v) => {
  const s = String(v == null ? '' : v).trim();
  if (KEYS.includes(s)) return s;
  if (/^العميل/.test(s) || /client/i.test(s)) return 'client_paid';
  if (/وكيل|agent/i.test(s)) return 'agent_financed';
  if (/عربي|عربية|truck/i.test(s)) return 'truck_financed';
  return null;
};
function stateOf(op) {
  const o = op || {};
  return norm(o.financing_state != null && o.financing_state !== '' ? o.financing_state : o.finance_state);
}
function assertFinanced(op) {
  const s = stateOf(op);
  if (s) return s;
  const e = new Error('النقلة من غير تحديد «مين بيستحمل الصبر» (العميل دفع · الوكيل مستحمل · العربية مستحملة) — من غيرها كل الأرقام بتتحسب كأنها كاش.');
  e.status = 400; e.code = 'TRIP_FINANCING_REQUIRED';
  throw e;
}
// تعديل السعر والعمولة على الحالة. بيرجّع نفس الشكل لو مفيش تغيير.
function apply(price, commission, op) {
  const st = stateOf(op);
  const cfg = settings();
  const base = { state: st, price: r2(price), commission: r2(commission), financing_party: null, markup: 0, brokerage: 0 };
  if (!st) return base;
  if (st === 'truck_financed') {
    base.markup = cfg.truckMarkup;
    base.price = r2(r2(price) * (1 + cfg.truckMarkup));
    base.brokerage = cfg.brokerage;
    base.commission = r2(base.price * cfg.brokerage);
  }
  if (st === 'agent_financed') {
    const a = String((op && (op.agent || op.financing_party)) || '').trim();
    base.financing_party = a || null;
  }
  return base;
}
function ensureColumns(db) {
  const d = db || require('./db').db;
  for (const c of ['financing_state TEXT', 'financing_party TEXT']) {
    try { if (!d.prepare('PRAGMA table_info(operations)').all().some((x) => x.name === c.split(' ')[0])) d.exec('ALTER TABLE operations ADD COLUMN ' + c); } catch (e) { }
  }
}
module.exports = { STATES, KEYS, settings, stateOf, assertFinanced, apply, ensureColumns, norm };
