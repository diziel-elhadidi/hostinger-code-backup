'use strict';
// ============================================================================
// truckmoney.js — سطور الفلوس على شاحنة النقلة في مكان واحد:
//   UJ-TRUCK-04 · نولون العميل   — خانة سعر العميل للشاحنة (operations.c_rate → client_price)
//   UJ-TRUCK-05 · نولون الوكيل   — سطر الوكيل (عمولة ديزل بتدفعها من هامشها)
//   UJ-TRUCK-06 · الإجمالي والربحية — سطر الإجمالي وسطر الربحية
// ----------------------------------------------------------------------------
// الحساب كله من tripsplit.js (موديل محمد ٢١ ديسمبر): النقلة · المصاريف الإدارية · حساب العميل ·
// هامش ديزل · اللي العربية بتاخده · عمولة الوكيل · صافي ديزل. الموديول ده بيعرض ومش بيحسب فلوس لوحده.
//  • قراءة فقط. مفيش أي كتابة على الحساب أو الفواتير من هنا.
//  • من يرى ماذا: نولون العميل ونولون الوكيل للأوبرشن والإدارة والحسابات · الربحية للإدارة والتنفيذي بس.
//  • كل نص عربي وإنجليزي.
// ============================================================================
const M = require('./meta');
const PS = require('./permscope');   // PERMS-17 / UJ-TRUCK-05: نولون عربية الوكيل والمالك
const D = require('./db');
const TS = require('./tripsplit');

const T = {
  client: { ar: 'نولون العميل', en: 'Customer freight' },
  agent: { ar: 'نولون الوكيل', en: 'Agent freight' },
  supplier: { ar: 'نولون المورد (المالك)', en: 'Supplier freight (owner)' },
  total: { ar: 'الإجمالي', en: 'Total' },
  profit: { ar: 'الربحية', en: 'Profitability' },
  trip_expenses: { ar: 'مصاريف النقلة', en: 'Trip expenses' },
  owner_after_expenses: { ar: 'الصافي بعد المصاريف', en: 'Net after expenses' },
};

const SEE_FREIGHT = [...new Set(['admin', 'executive', 'operations', 'ops_mgr', ...M.FINANCE])];   // UJ-TRUCK-04 · UJ-TRUCK-05
const SEE_PROFIT = ['admin', 'executive'];                                                        // UJ-TRUCK-06
const AGENT_STATUS = { pending: { ar: 'بانتظار موافقة المالك', en: 'Waiting for owner' }, accepted: { ar: 'موافق', en: 'Accepted' }, rejected: { ar: 'مرفوض', en: 'Rejected' } };

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const nz = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);

function canSeeFreight(u) { return !!u && SEE_FREIGHT.includes(String(u.role || '')); }
function canSeeProfit(u) { return !!u && SEE_PROFIT.includes(String(u.role || '')); }

function ensure() {
  D.db.exec('CREATE TABLE IF NOT EXISTS op_agent (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE, agent TEXT, party TEXT, pct REAL, status TEXT, reason TEXT, created_at TEXT, decided_at TEXT, set_by TEXT)');
  TS.ensure();
  return true;
}

function agentRow(op) { ensure(); try { return D.db.prepare('SELECT * FROM op_agent WHERE operation=?').get(String(op)) || null; } catch (e) { return null; } }
function agentName(code) { if (!code) return null; try { const a = D.db.prepare('SELECT name FROM agents WHERE code=?').get(String(code)); return a ? (a.name || code) : String(code); } catch (e) { return String(code); } }

// سطر الوكيل: مين الوكيل على الشاحنة، وعمولته اللي ديزل بتدفعها من هامشها
function agentLine(o, calc) {
  const row = agentRow(o.code);
  const commission = calc ? calc.agent_commission : null;
  const pct = calc ? calc.pct.agent_commission_pct : null;
  const st = row ? (AGENT_STATUS[String(row.status || '')] || { ar: String(row.status || '—'), en: String(row.status || '—') }) : null;
  return {
    present: !!row, agent: row ? row.agent || null : null, agent_name: row ? agentName(row.agent) : null, party: row ? row.party || null : null,
    pct, amount: commission, paid_by: { ar: 'ديزل — من هامشها', en: 'Diesel — from its margin' },
    owner_net: calc ? calc.owner_net : null,
    owner_insurance: calc ? calc.owner_insurance : null,
    status: row ? row.status || null : null, status_label: st,
    why: row ? null : { ar: 'الشاحنة ليس عليها وكيل مسجّل — العمولة بتتحسب على النقلة لو فيه وكيل', en: 'No agent recorded on this truck' },
  };
}

// السطور كلها لنقلة واحدة
function lines(code, u) {
  const c = require('./compute').computeAll();
  const o = c.maps.ops.get(String(code));
  if (!o) return null;
  const out = { code: o.code, truck: o.truck || null, plate: o.plate || null, status: o.status || null, currency: o.c_cur || M.BASE_CUR, hidden: [], at: new Date().toISOString() };
  // PERMS-17 / UJ-TRUCK-05: صاحب العربية والوكيل بيشوفوا نولون عربيتهم هم (الربحية تفضل للإدارة — UJ-TRUCK-06 قرار).
  const freight = canSeeFreight(u) || (PS.isSideAccount(u) && PS.hasTruck(u, o.truck));
  const profit = canSeeProfit(u);
  const base = nz(o.c_rate) != null && nz(o.qty) != null ? r2(+o.c_rate * +o.qty) : nz(o.client_price);
  // SPLIT-SINGLE-SOURCE (٢٨ ديسمبر ٢٠٢٦): التوزيع بيتاخد من النقلة المحسوبة نفسها (نفس مسار compute)،
  // مش من نولون محسوب هنا — ده كان بيطلع رقم تالت لنفس النقلة. المدخل ناقص = رفض صريح بيتعرض في الشاشة.
  let split = null, splitErr = null;
  try { split = TS.linesFor(o.code); } catch (e) { splitErr = e; split = { source: null, pct: null, override: null, lines: [], calc: null }; }
  const calc = split.calc;
  const billed = nz(o.client_price);
  out.split = freight ? { source: split.source, pct: split.pct, override: split.override, rows: split.lines, calc,
    why: splitErr ? { ar: 'التوزيع مش محسوب: ' + (splitErr.message || ''), en: 'Split not computed: ' + (splitErr.message || '') } : null } : null;
  if (!freight) out.hidden.push('split');
  out.client = freight ? {
    label: T.client, rate: nz(o.c_rate), qty: nz(o.qty), base,
    account: calc ? calc.client_account : null, billed,
    gap: calc && billed != null ? r2(billed - calc.client_account) : null,
    currency: o.c_cur || M.BASE_CUR,
    why: billed == null ? { ar: 'نولون العميل لسه مش مسجّل', en: 'Customer freight not recorded yet' } : null,
  } : null;
  if (!freight) out.hidden.push('client');
  out.agent = freight ? Object.assign({ label: T.agent }, agentLine(o, calc)) : null;
  if (!freight) out.hidden.push('agent');
  const st = nz(o.supplier_price);
  out.supplier = freight ? {
    label: T.supplier, total: st, currency: o.s_cur || M.BASE_CUR,
    truck_take: calc ? calc.truck_take : null,
    // EXPENSES-ON-TRUCK (قرار محمد ١ يناير ٢٠٢٧): سطرين منفصلين — مصاريف النقلة والصافي بعدها
    gross: calc ? (calc.owner_gross != null ? calc.owner_gross : calc.owner) : null,
    trip_expenses: calc ? (calc.owner_expenses || 0) : null,
    net_after_expenses: null,   // EXPENSES-ON-CLIENT: مفيش خصم من نصيب العربية — المصاريف على العميل
    expenses_warning: false && calc && calc.owner_expenses > 0 && calc.owner < 0
      ? { ar: 'مصاريف النقلة (' + calc.owner_expenses + ') أكبر من نصيب العربية (' + (calc.owner_gross || 0) + ') — نصيب العربية بقى ' + calc.owner + '. النقلة عدّت بقاعدة «المصاريف على حساب العربية مهما كان الرقم».',
          en: 'Trip expenses (' + calc.owner_expenses + ') exceed the truck share (' + (calc.owner_gross || 0) + ') — truck share is now ' + calc.owner + '.' }
      : null,
    // ٢٥ ديسمبر ٢٠٢٦: المالك بياخد نصيبه ناقص نسبة التأمين — السطر بيظهر بس لو النسبة > ٠
    owner_insurance: calc ? calc.owner_insurance : 0,
    owner_net: calc ? calc.owner_net : null,
    gap: calc && st != null ? r2(st - calc.owner_net) : null,
  } : null;
  const sameCur = (o.c_cur || M.BASE_CUR) === (o.s_cur || M.BASE_CUR);
  out.total = freight ? {
    label: T.total, client_account: calc ? calc.client_account : null, truck_take: calc ? calc.owner_net : null,
    currency: sameCur ? (o.c_cur || M.BASE_CUR) : null,
    why: !sameCur ? { ar: 'عملة العميل مختلفة عن عملة المورد — مفيش جمع', en: 'Different currencies — no sum' } : (calc ? null : { ar: 'ناقص نولون للنقلة', en: 'Missing freight' }),
  } : null;
  if (!freight) out.hidden.push('total');
  out.profit = profit ? {
    label: T.profit, diesel_net: calc ? calc.diesel_net : null, diesel_margin: calc ? calc.diesel_margin : null,
    admin_fee: calc ? calc.admin_fee : null, agent_commission: calc ? calc.agent_commission : null,
    margin: nz(o.margin), margin_pct: nz(o.margin_pct), currency: sameCur ? (o.c_cur || M.BASE_CUR) : null,
    rule: calc ? calc.rule : null, rule_en: calc ? calc.rule_en : null,
    why: calc ? null : { ar: 'الربحية بتحتاج نولون للنقلة', en: 'Profit needs a freight amount' },
  } : null;
  if (!profit) out.hidden.push('profit');
  out.can = { freight, profit };
  return out;
}

// تعديل نسب النقلة الواحدة (مصاريف إدارية · هامش ديزل · عمولة الوكيل) — بسبب وسجل
function setSplit(code, body, u) {
  const r = TS.setOverride(code, body, u);
  D.bump();
  return Object.assign({ ok: true }, r, { lines: lines(code, u) });
}

const WRITE_ROLES = ['admin', 'executive', 'fin_mgr', 'acc_mgr'];
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'truck-money') return false;
  if (!u) throw forbid('تسجيل الدخول مطلوب');
  const sideAcct = PS.isSideAccount(u);
  if (!canSeeFreight(u) && !sideAcct) throw forbid('سطور النولون للأوبرشن والإدارة والحسابات، أو لصاحب العربية والوكيل على عربياتهم');
  if (method === 'GET') {
    if (!p[1]) throw nf();
    const v = lines(p[1], u);
    if (!v) throw nf('النقلة غير موجودة');
    if (sideAcct && !canSeeFreight(u) && !PS.hasTruck(u, v.truck)) throw forbid('نولون نقلة على عربية مش بتاعتك');
    return send(res, 200, v), true;
  }
  if (method !== 'POST') throw nf();
  if (p[2] === 'split') {
    if (!WRITE_ROLES.includes(String(u.role || ''))) throw forbid('نسب النقلة للإدارة والمالية');
    const b = (await readBody(req)) || {};
    return send(res, 200, setSplit(p[1], b, u)), true;
  }
  throw nf();
}

module.exports = { lines, agentLine, setSplit, canSeeFreight, canSeeProfit, route, ensure, T, SEE_FREIGHT, SEE_PROFIT };
