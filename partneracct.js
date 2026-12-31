'use strict';
// 2026-12-15 (قرار محمد عبر Main): كشف الشريك/المالك — GET /api/partner/balances و GET /api/partner/statement?cur=
// الأساس: ملكية العربية من دالة واحدة (linking.ownerTruckSet) = جدول الربط truck_owner_links + الأعمدة القديمة.
// النقلة تُحسب مرة واحدة بالـop code: لو نفس المالك ظاهر كطرف مورد على نفس النقلة، السطر واحد والأدوار داخله —
//   والقيود اليدوية تُقرأ فقط عندما لا يكون المالك هو المورد على النقلة (وإلا فذلك حساب مرتين لنفس المال).
const D = require('./db'); const K = require('./compute'); const LK = require('./linking');
const BASE = () => String(K.BASE || 'EGP');
const NI = require('./numinput');   // أرقام عربية/فواصل — قراءة آمنة
const num = (v) => { const n = NI.toNum(v); return n == null ? 0 : n; };
const r2 = (v) => Math.round(num(v) * 100) / 100;
const ADMINS = ['admin', 'executive'];

// مين بيشوف كشف مين: المالك نفسه · مدير مدفوعات مفوّض (عربياته المفوّض عليها بس) · الإدارة بـ?owner=
function scopeFor(u, ownerQ, showTest) {
  const role = String((u && u.role) || '');
  const want = String(ownerQ || '').trim();
  if (want) {
    if (!ADMINS.includes(role)) throw Object.assign(new Error('كشف مالك تاني للإدارة بس'), { status: 403 });
    return { owner: want, trucks: [...LK.ownerTruckSet(want)], manager: false, as: 'admin', showTest: !!showTest };
  }
  const mine = String((u && u.party) || '').trim();
  const own = mine ? LK.ownerTruckSet(mine) : new Set();
  if (own.size) return { owner: mine, trucks: [...own], manager: false, as: 'owner', showTest: !!showTest };
  const tks = new Set();
  try {
    for (const r of D.db.prepare("SELECT truck, scope FROM truck_manager_links WHERE status='نشط' AND (manager_user_id=? OR (manager_party IS NOT NULL AND manager_party=?))").all(Number((u && u.id) || 0), mine)) {
      if (r && r.truck && (r.scope === 'payments' || r.scope === 'both')) tks.add(String(r.truck));
    }
  } catch (e) {}
  if (!tks.size) throw Object.assign(new Error('لا توجد مركبات ملكك ولا تفويض مدفوعات على أي مركبة'), { status: 403 });
  return { owner: '', trucks: [...tks], manager: true, as: 'manager', showTest: !!showTest };
}

// سطور الكشف: نقلة واحدة = سطر واحد لكل عملة
const isTest = (r) => !!(r && require('./db').isTestVal(r.is_test));
function buildLines(scope) {
  const c = K.computeAll();
  const trucks = new Set(scope.trucks.map(String));
  const owner = String(scope.owner || '');
  const showTest = !!scope.showTest;
  // OWNER-STMT-CANCELLED-COMMISSION: النقلة الملغاة مش مستحقة ولا تحت التسوية — قبل كده كانت بتدخل الكشف
  //   بسطر وsinv/samt، فالمالك يشوف فلوس على نقلة اتلغت (والرصيد يتضخم). الفلتر هنا هو نفس قاعدة
  //   approvalstate.dueOfOp و compute.js:419 (status !== 'ملغاة')، بس على مستوى سطور الكشف نفسه.
  const ops = (c.R.operations || []).filter(o => trucks.has(String(o.truck || '')) && String(o.status || '').trim() !== 'ملغاة' && (showTest || !isTest(o)));
  const offs = new Map(((c && c.R && c.R.offers) || []).map((f) => [String(f.code), f]));   // WP-01: عمولة الوكيل بتتقرا من الطلب
  const byKey = new Map();
  const mk = (code, cur) => {
    const k = code + '|' + cur;
    if (!byKey.has(k)) byKey.set(k, { operation: code, cur, date: '', truck: '', from: '', to: '', status: '', roles: [], due: 0, pending_due: 0, paid: 0, pending: false, supplier_side: false });
    return byKey.get(k);
  };
  for (const o of ops) {
    const cur = String(o.s_cur || BASE());
    const l = mk(String(o.code), cur);
    l.date = o.start_date || o.date || ''; l.truck = String(o.truck || ''); l.from = o.from_place || ''; l.to = o.to_place || ''; l.status = o.status || '';
    if (!l.roles.includes('مالك')) l.roles.push('مالك');
    if (owner && String(o.supplier || '') === owner) {   // المالك هو المورد على النقلة: الفاتورة والمدفوع من سطر المورد
      if (!l.roles.includes('مورد')) l.roles.push('مورد');
      l.supplier_side = true; l.paid = r2(l.paid + num(o.samt)); l.pending = !o._spay;
      if (o._spay) l.due = r2(l.due + num(o.sinv)); else l.pending_due = r2((l.pending_due || 0) + num(o.sinv));
      // WP-01 (قرار محمد 2026-12-20): عمولة الوكيل على طلبه بتتخصم من حساب العربية — نفس رقم كشف الوكيل
      const _ac = require('./agentcomm').ofOperation(o, offs.get(String(o.offer || '')));
      if (_ac) { l.agent_commission = r2((l.agent_commission || 0) + _ac.amount); l.agent_code = _ac.agent; l.agent_pct = _ac.pct;
        if (o._spay) l.due = r2(l.due - _ac.amount); else l.pending_due = r2((l.pending_due || 0) - _ac.amount); }
    }
  }
  for (const r of (c.R.ledger || [])) {
    if (!owner || String(r.party || '') !== owner || r._void || r.merged || (!showTest && isTest(r))) continue;
    const code = String(r.operation || ''); if (!code) continue;
    const op = ops.find(o => String(o.code) === code); if (!op) continue;
    if (String(op.supplier || '') === owner) continue;
    const l = mk(code, String(r.cur || BASE()));
    if (!l.roles.includes('مالك')) l.roles.push('مالك');
    l.date = l.date || r.date || ''; l.truck = l.truck || String(op.truck || '');
    l.due = r2(l.due + num(r.invoice)); l.paid = r2(l.paid + num(r.payment));
  }
  const lines = [...byKey.values()].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || a.operation.localeCompare(b.operation));
  const bal = {};
  for (const l of lines) { l.pending_due = r2(l.pending_due || 0); bal[l.cur] = r2((bal[l.cur] || 0) + l.due - l.paid); l.balance = bal[l.cur]; l.state = l.pending_due ? 'تحت التسوية' : ((l.due || l.paid) ? 'مسجل' : 'لا قيد'); }
  return { lines, ops };
}

function totalsOf(lines) {
  const by = new Map();
  for (const l of lines) {
    const t = by.get(l.cur) || { cur: l.cur, due: 0, paid: 0, balance: 0, pending: 0, ops: 0, no_posting: 0 };
    t.due = r2(t.due + l.due); t.paid = r2(t.paid + l.paid); t.pending = r2(t.pending + r2(l.pending_due || 0)); t.balance = r2(t.due - t.paid); t.ops++;
    if (!l.due && !l.paid && !l.pending_due) t.no_posting++;
    by.set(l.cur, t);
  }
  return [...by.values()];
}

function trucksInfo(scope) {
  let c = null; try { c = K.computeAll(); } catch (e) { c = null; }
  const out = [];
  for (const code of scope.trucks) {
    const t = (c && c.maps.trk.get(String(code))) || {};
    let share = 100;
    try { const r = D.db.prepare("SELECT share_pct FROM truck_owner_links WHERE truck=? AND owner_party=? AND status='نشط'").get(String(code), String(scope.owner || '')); if (r && r.share_pct != null) share = Number(r.share_pct); } catch (e) {}
    out.push({ code: String(code), plate: t.head_plate || '', status: t.status || '', share_pct: share, owner_party: scope.owner || '' });
  }
  return out;
}

async function route({ req, res, p, method, send, bad, forbid, nf, u }) {
  if (p[0] !== 'partner') return false;
  if (!u) throw Object.assign(new Error('سجّل الدخول الأول.'), { status: 401 });
  const qs = new URLSearchParams(String(req.url || '').split('?')[1] || '');
  const showTest = qs.get('show_test') === '1' && ADMINS.includes(String(u.role || ''));
  const scope = scopeFor(u, qs.get('owner'), showTest);
  const name = (() => { try { const r = D.getRow('parties', scope.owner); return r ? (r.name || '') : ''; } catch (e) { return ''; } })();
  if (method === 'GET' && p[1] === 'balances') {
    const { lines } = buildLines(scope);
    return send(res, 200, { ok: true, as: scope.as, manager: scope.manager, owner: { code: scope.owner || null, name }, trucks: trucksInfo(scope), currencies: totalsOf(lines), ops: lines.length, as_of: K.todayISO ? K.todayISO() : null }), true;
  }
  if (method === 'GET' && p[1] === 'statement') {
    const cur = String(qs.get('cur') || BASE()).toUpperCase();
    const { lines } = buildLines(scope);
    const mine = lines.filter(l => l.cur === cur);
    const t = totalsOf(mine)[0] || { cur, due: 0, paid: 0, balance: 0, ops: 0, no_posting: 0 };
    return send(res, 200, { ok: true, as: scope.as, manager: scope.manager, owner: { code: scope.owner || null, name }, currency: cur, currencies: totalsOf(lines), trucks: trucksInfo(scope), lines: mine, totals: t }), true;
  }
  throw bad('مسار غير معروف.');
}

module.exports = { route, scopeFor, buildLines, totalsOf };
