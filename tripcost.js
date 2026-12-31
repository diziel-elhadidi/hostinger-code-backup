'use strict';
// ============================================================================
// tripcost.js — حاسبة تكلفة النقلة قبل العرض (بند 3031)
//
//   داخلي فقط: من شاشة العرض تدخل المسافة ونوع البضاعة والحمولة بالبالتة، والنظام يطلع
//   التكلفة (سولار بالسعر الحالي · رسوم طريق · وقت · حمولة) + سعر البالتة للعميل.
//   الهدف تحسين التسعير داخليًا ومعرفة مركزنا مقابل السوق — **لا تُعلن ولا تُعرض للعميل ولا للسواق**.
//   كلام محمد: «تتبني داخلي لتحسين الأسعار داخليًا ولمعرفة وضع السوق الحالي، لكن مش هنعلنها حاليًا».
//
//   الأرقام كلها من محرك التسعير (pricing.js) — مفيش معادلة تانية هنا ومفيش رقم مكتوب.
//   pricing.costFloor = التكلفة الأرضية (سولار + سواق + صيانة + إهلاك + رسوم + ثابت × هامش).
//   pricing.quote     = سعر البيع بالطن من شرائح المسافة (نفس اللي بيطلع للعميل في العرض).
// ============================================================================
const PL = require('./pricing');

const STAFF = ['admin', 'executive', 'operations', 'ops_mgr', 'sales', 'accountant', 'data', 'reviewer'];
const DENY = ['portal', 'agent', 'driver'];
const CUR = 'EGP';

const N = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s]/g, '')); return isFinite(n) ? n : 0; };
const r2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;
const err = (m, s) => { const e = new Error(m); e.status = s || 400; return e; };

function canUse(u) {
  const role = String((u && u.role) || '');
  if (DENY.indexOf(role) !== -1) return false;
  return STAFF.indexOf(role) !== -1;
}

// input: { km, tons, pallets, truck, cargo, rough_km, trucks }
function compute(input) {
  const b = input || {};
  const km = N(b.km), tons = N(b.tons), pallets = N(b.pallets);
  if (!(km > 0)) throw err('المسافة بالكيلومتر مطلوبة');
  if (!(tons > 0)) throw err('الحمولة بالطن مطلوبة');
  if (pallets < 0) throw err('عدد البالتات لازم يكون صفر أو أكتر');
  const cfg = PL.get();
  if (!cfg) throw err('محرك التسعير مش متاح', 503);

  // التكلفة الأرضية — نفس دالة الشاشة والتقارير
  let cost = null;
  try { cost = PL.costFloor(cfg, { km, tons, truck: b.truck || '', rough_km: N(b.rough_km) }); } catch (e) { cost = null; }
  // سعر البيع — نفس دالة العرض
  let q = null, qerr = null;
  try {
    q = PL.quote(cfg, { km, tons, truck_type: b.truck || undefined, cargo: b.cargo || undefined, trucks: N(b.trucks) || 1 }, (m) => err(m));
  } catch (e) { q = null; qerr = e && e.message ? e.message : 'تعذر حساب سعر البيع'; }

  const costTotal = cost && cost.on ? r2(cost.direct) : null;
  const floorTotal = cost && cost.on ? r2(cost.floor) : null;
  const sellTotal = q ? r2(q.total != null ? q.total : q.price) : null;
  const perPallet = (total) => (pallets > 0 && total != null) ? r2(total / pallets) : null;

  return {
    internal: true,   // علامة صريحة: الرد ده مش للعميل ولا للسواق
    warning: 'داخلي فقط — ممنوع يظهر للعميل أو السواق أو أي شاشة طرف',
    currency: CUR,
    input: { km, tons, pallets, truck: b.truck || null, cargo: b.cargo || null, trucks: N(b.trucks) || 1 },
    cost: cost && cost.on ? {
      total: costTotal, per_km: cost.per_km, per_ton: cost.per_ton,
      diesel_price: cost.diesel, l_per_100: cost.l100, days: cost.days,
      lines: cost.lines || [], missing: cost.missing || [],
    } : { total: null, on: false, why: 'موديل التكلفة مقفول في إعدادات التسعير (cost.on = false)' },
    floor: floorTotal,          // أقل سعر يغطي التكلفة + الهامش
    sell: sellTotal,            // سعر البيع اللي بيطلع للعميل
    margin: (floorTotal != null && sellTotal != null) ? r2(sellTotal - floorTotal) : null,
    per_pallet: {
      cost: perPallet(costTotal),
      floor: perPallet(floorTotal),
      sell: perPallet(sellTotal),
    },
    sell_lines: q && q.lines ? q.lines : [],
    sell_error: qerr,
  };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'trip-cost') return false;
  if (!u) throw forbid('سجّل الدخول');
  if (!canUse(u)) throw forbid('الحاسبة داخلية — للستاف بس');
  if (method === 'POST' && !p[1]) {
    const b = await readBody(req);
    return send(res, 200, compute(b)), true;
  }
  if (method === 'GET' && p[1] === 'health') {
    const cfg = PL.get();
    return send(res, 200, { internal: true, pricing_on: !!cfg, cost_on: !!(cfg && cfg.cost && cfg.cost.on) }), true;
  }
  throw nf();
}

module.exports = { route, compute, canUse, STAFF, DENY, CUR };
