'use strict';
// ============================================================================
// truckmoney.js — سطور الفلوس على شاحنة النقلة في مكان واحد:
//   UJ-TRUCK-04 · نولون العميل   — خانة سعر العميل للشاحنة (operations.c_rate → client_price)
//   UJ-TRUCK-05 · نولون الوكيل   — سطر الوكيل على الشاحنة (op_agent: النسبة والمبلغ وصافي المالك)
//   UJ-TRUCK-06 · الإجمالي والربحية — سطر الإجمالي وسطر الربحية
// ----------------------------------------------------------------------------
// القواعد:
//  • قراءة فقط. مفيش حساب مالي جديد هنا: الأرقام من compute.js (client_price / supplier_price /
//    margin / margin_pct) ومن op_agent اللي بيديره links.js. الموديول بيجمعهم في سطور الشاشة.
//  • مفيش رقم افتراضي: لو مفيش نولون أو مفيش وكيل على الشاحنة، السطر بيرجع null مع سبب مكتوب.
//  • من يرى ماذا (تاب «كل البنود»): نولون العميل ونولون الوكيل للأوبرشن والإدارة والحسابات.
//    الربحية للإدارة والتنفيذي بس. العميل والمورد ما يشوفوهاش من هنا.
//  • كل نص عربي وإنجليزي.
// ============================================================================
const M = require('./meta');
const D = require('./db');

const T = {
  client: { ar: 'نولون العميل', en: 'Customer freight' },
  agent: { ar: 'نولون الوكيل', en: 'Agent freight' },
  supplier: { ar: 'نولون المورد (المالك)', en: 'Supplier freight (owner)' },
  total: { ar: 'الإجمالي', en: 'Total' },
  profit: { ar: 'الربحية', en: 'Profitability' },
};

// أدوار الرؤية — من قوائم meta نفسها، مفيش قايمة مالية خامسة
const SEE_FREIGHT = [...new Set(['admin', 'executive', 'operations', 'ops_mgr', ...M.FINANCE])];   // UJ-TRUCK-04 · UJ-TRUCK-05
const SEE_PROFIT = ['admin', 'executive'];                                                        // UJ-TRUCK-06
const AGENT_STATUS = { pending: { ar: 'بانتظار موافقة المالك', en: 'Waiting for owner' }, accepted: { ar: 'موافق', en: 'Accepted' }, rejected: { ar: 'مرفوض', en: 'Rejected' } };

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const nz = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);

function canSeeFreight(u) { return !!u && SEE_FREIGHT.includes(String(u.role || '')); }
function canSeeProfit(u) { return !!u && SEE_PROFIT.includes(String(u.role || '')); }

function ensure() {
  // op_agent بتتعمل في appapi.js — هنا نتأكد إنها موجودة عشان القراءة ما ترميش على قاعدة قديمة
  D.db.exec('CREATE TABLE IF NOT EXISTS op_agent (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT UNIQUE, agent TEXT, party TEXT, pct REAL, status TEXT, reason TEXT, created_at TEXT, decided_at TEXT, set_by TEXT)');
  return true;
}

function agentRow(op) { ensure(); try { return D.db.prepare('SELECT * FROM op_agent WHERE operation=?').get(String(op)) || null; } catch (e) { return null; } }
function agentName(code) { if (!code) return null; try { const a = D.db.prepare('SELECT name, name_en FROM agents WHERE code=?').get(String(code)); return a ? (a.name || code) : String(code); } catch (e) { return String(code); } }

// سطر الوكيل: النسبة من op_agent والمبلغ من نولون المورد — نفس قاعدة links.splitOf بالحرف، بدون أي كتابة
function agentLine(o) {
  const row = agentRow(o.code);
  if (!row) return { present: false, why: { ar: 'الشاحنة ليس عليها وكيل مفعّل', en: 'No active agent on this truck' } };
  const price = o.supplier_price != null && o.s_cur === M.BASE_CUR ? +o.supplier_price : null;
  const pct = nz(row.pct) || 0;
  const amount = price == null ? null : r2(price * pct / 100);
  const st = AGENT_STATUS[String(row.status || '')] || { ar: String(row.status || '—'), en: String(row.status || '—') };
  return {
    present: true, agent: row.agent || null, agent_name: agentName(row.agent), party: row.party || null,
    pct, amount, owner_net: price, on_top: true,
    price, currency: o.s_cur || M.BASE_CUR, status: row.status || null, status_label: st,
    set_by: row.set_by || null, decided_at: row.decided_at || null,
    why: price == null ? { ar: 'نولون المورد لسه مش مسجّل — عمولة الوكيل بتتحسب لما يتسجل', en: 'Supplier freight not recorded yet' } : null,
  };
}

// السطور كلها لنقلة واحدة
function lines(code, u) {
  const c = require('./compute').computeAll();
  const o = c.maps.ops.get(String(code));
  if (!o) return null;
  const out = { code: o.code, truck: o.truck || null, plate: o.plate || null, status: o.status || null, currency: o.c_cur || M.BASE_CUR, hidden: [], at: new Date().toISOString() };
  const freight = canSeeFreight(u);
  const profit = canSeeProfit(u);
  // قرار محمد ٢١ ديسمبر: عمولة الوكيل **فوق** نولون العربية — مش خصم من المالك.
  //   نولون العربية (للمالك) + عمولة الوكيل = الإجمالي اللي العميل بيدفعه · ربح ديزل = الإجمالي − المورد − العمولة
  const ag = agentLine(o);
  const base = nz(o.c_rate) != null && nz(o.qty) != null ? r2(+o.c_rate * +o.qty) : nz(o.client_price);
  const commission = ag.present ? ag.amount : 0;
  const ruleTotal = base == null ? null : r2(base + commission);
  const billed = nz(o.client_price);
  out.client = freight ? { label: T.client, rate: nz(o.c_rate), qty: nz(o.qty), base, commission, total_rule: ruleTotal, billed, currency: o.c_cur || M.BASE_CUR,
    commission_gap: billed != null && ruleTotal != null ? r2(billed - ruleTotal) : null,
    why: billed == null ? { ar: 'نولون العميل لسه مش مسجّل', en: 'Customer freight not recorded yet' } : null } : null;
  if (!freight) out.hidden.push('client');
  out.agent = freight ? Object.assign({ label: T.agent }, ag) : null;
  if (!freight) out.hidden.push('agent');
  out.supplier = freight ? { label: T.supplier, total: nz(o.supplier_price), currency: o.s_cur || M.BASE_CUR } : null;
  // الإجمالي: عميل + مورد (لو الاتنين بعملة واحدة، وإلا ما بنجمعش عملتين)
  const ct = nz(o.client_price), st = nz(o.supplier_price);
  const sameCur = (o.c_cur || M.BASE_CUR) === (o.s_cur || M.BASE_CUR);
  out.total = freight ? {
    label: T.total, base, commission, client: ct, supplier: st, rule_total: ruleTotal, currency: sameCur ? (o.c_cur || M.BASE_CUR) : null,
    sum: ct != null && st != null && sameCur ? r2(ct + st) : null,
    why: !sameCur ? { ar: 'عملة العميل مختلفة عن عملة المورد — مفيش جمع', en: 'Different currencies — no sum' } : (ct == null || st == null ? { ar: 'ناقص نولون عميل أو مورد', en: 'Missing freight' } : null),
  } : null;
  if (!freight) out.hidden.push('total');
  // ربح ديزل بقاعدة محمد: الإجمالي اللي العميل بيدفعه − تكلفة المورد − عمولة الوكيل
  const profitRule = ct == null || st == null || !sameCur ? null : r2(ct - st - commission);
  out.profit = profit ? { label: T.profit, margin: nz(o.margin), margin_pct: nz(o.margin_pct), other_costs: nz(o.other_costs), commission, rule: profitRule, currency: sameCur ? (o.c_cur || M.BASE_CUR) : null,
    why: nz(o.margin) == null ? { ar: 'الربحية بتحتاج نولون عميل ونولون مورد بعملة واحدة', en: 'Profit needs both freights in one currency' } : null,
    rule_note: { ar: 'القاعدة: إجمالي العميل − المورد − عمولة الوكيل', en: 'Rule: customer total − supplier − agent commission' } } : null;
  if (!profit) out.hidden.push('profit');
  out.can = { freight, profit };
  return out;
}

// تعيين نسبة الوكيل من الداشبورد (كانت موجودة في links.setMargin بس مفيش مسار HTTP بيوصلها)
function setAgentPct(code, pct, u) {
  const L = require('./links');
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const nf = (m) => Object.assign(new Error(m), { status: 404 });
  const r = L.setMargin({ by: (u && u.username) || 'system', op: String(code), pct, bad, nf });
  D.bump();
  return Object.assign({ ok: true }, r, { lines: lines(code, u) });
}

const WRITE_ROLES = ['admin', 'executive', 'ops_mgr', 'operations'];
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'truck-money') return false;
  if (!u) throw forbid('تسجيل الدخول مطلوب');
  if (!canSeeFreight(u)) throw forbid('سطور النولون للأوبرشن والإدارة والحسابات');
  if (method === 'GET') {
    if (!p[1]) throw nf();
    const v = lines(p[1], u);
    if (!v) throw nf('النقلة غير موجودة');
    return send(res, 200, v), true;
  }
  if (method !== 'POST') throw nf();
  if (p[2] === 'agent-pct') {
    if (!WRITE_ROLES.includes(String(u.role || ''))) throw forbid('نسبة الوكيل للإدارة ومدير التشغيل');
    const b = (await readBody(req)) || {};
    return send(res, 200, setAgentPct(p[1], b.pct, u)), true;
  }
  throw nf();
}

module.exports = { lines, agentLine, setAgentPct, canSeeFreight, canSeeProfit, route, ensure, T, SEE_FREIGHT, SEE_PROFIT };
