'use strict';
// ============================================================================
// kpi.js — محرك المؤشرات والتقارير الموحّد
//   UJ-RP-1 الالتزام بالمواعيد · UJ-RP-2 نسبة العجز · UJ-RP-4 استخدام العربية
//   UJ-RP-6 مقارنة بالشهر السابق · UJ-RP-7 النسب على الشاشات · UJ-RP-8 لوحة موحدة · UJ-RP-9 تقرير شهري
//   UJ-SLS-6 لوحة المبيعات · UJ-SLS-9 مبيعات لكل موظف · UJ-PLN-11 المهام والإنتاجية
// المصدر: جداول النظام نفسها (operations · trucks · parties · tasks · shortages) — مفيش جدول مؤشرات منفصل
// عشان الأرقام تفضل متطابقة مع اللي على الشاشات. كل هدف/حد من الإعدادات settings.kpi — صفر رقم ثابت في المنطق.
//
//   GET  /api/kpi?month=YYYY-MM            لوحة المؤشرات الموحدة + الفرق عن الشهر السابق + سلسلة ٦ شهور
//   GET  /api/kpi/report?month=YYYY-MM     التقرير الشهري المجمّع
//   GET  /api/kpi/sales?month=YYYY-MM      لوحة المبيعات + مبيعات لكل موظف
//   GET  /api/kpi/tasks?month=YYYY-MM      تقرير المهام والإنتاجية
//   GET  /api/kpi/inline?e=parties&codes=  النسب جوه الشاشات (عميل/عربية/موظف)
//   GET  /api/kpi/agent-fuel?month=YYYY-MM تقرير الوكيل والوقود (UJ-RP-12)
//   GET  /api/kpi/settings · POST نفس المسار (أدمن/تنفيذي) يعدّل الأهداف
// ============================================================================
let _x = null, _injected = false;
function setDb(x) { _x = x; _injected = true; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, getSettings: d.getSettings, setSetting: d.setSetting, noTest: d.noTest };
  try { ensure(); } catch (e) { console.error('kpi.ensure', e.message); }
  return _x;
}

// الأهداف الافتراضية — بتتحفظ مرة واحدة في settings.kpi، وبعد كده الكود بيقرا من الإعدادات بس
const DEFAULTS = {
  on_time_target: 90,
  deficit_target: 2,
  utilization_target: 75,
  satisfaction_target: 4,
  ticket_sla_hours: 48,
  coverage_min_trucks: 1,
  history_weeks: 8,
  reserve_horizon_days: 7,
  available_truck_status: 'متاحة',
  delivered_statuses: ['تم التسليم', 'مقفلة مالياً']
};

function ensure() {
  const x = _x || DB();
  const s = x.getSettings() || {};
  if (!s.kpi || typeof s.kpi !== 'object') { try { x.setSetting('kpi', DEFAULTS); } catch (e) { } }
}

function cfg() {
  const x = DB();
  const s = x.getSettings() || {};
  const k = (s.kpi && typeof s.kpi === 'object') ? s.kpi : {};
  const out = Object.assign({}, DEFAULTS, k);
  out.delivered_statuses = Array.isArray(out.delivered_statuses) && out.delivered_statuses.length ? out.delivered_statuses : DEFAULTS.delivered_statuses;
  return out;
}

// مصدر واحد للأرقام اللي موجودة بالفعل: kpis.js (بند ٣٥٤) بيحسب ٧ مؤشرات شهرية بتعريفاتها.
// بناخد منه بدل ما نكرر الحساب — عشان ما يبقاش لنفس المؤشر رقمين مختلفين على شاشتين.
function legacyKpis(month) {
  if (_x && typeof _x.kpis === 'function') return _x.kpis(month);
  try { return require('./kpis').compute(month); } catch (e) { return null; }
}

// ---------------------------------------------------------------- أدوات
const N = (v) => { const n = +v; return Number.isFinite(n) ? n : 0; };
const R2 = (v) => Math.round(N(v) * 100) / 100;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const day = (v) => String(v || '').slice(0, 10);
function todayStr() { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function curMonth() { return todayStr().slice(0, 7); }
function monthRange(m) {
  const mm = /^\d{4}-\d\d$/.test(String(m || '')) ? String(m) : curMonth();
  const y = +mm.slice(0, 4), mo = +mm.slice(5, 7);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { month: mm, from: mm + '-01', to: mm + '-' + String(last).padStart(2, '0'), days: last };
}
function addMonths(m, n) {
  const y = +m.slice(0, 4), mo = +m.slice(5, 7);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}
function daysBetween(a, b) {
  const t1 = new Date(day(a) + 'T00:00:00Z').getTime(), t2 = new Date(day(b) + 'T00:00:00Z').getTime();
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 0;
  return Math.round((t2 - t1) / 86400000);
}

// ---------------------------------------------------------------- تحميل البيانات
// 2026-12-21 (بند UJ-RP-7/8): كان بيقرا أعمدة مش موجودة في السكيما الحقيقية
// (client · client_name · from_place · to_place · sales_emp_name · c_amt · s_payable · margin · weight_diff)
// فكل النقلات كانت بتتجمّع تحت «—» كعميل واحد، والإيراد كان بيقع على agreed_price بس.
// الحقيقة: العميل والمسار والموظف على offers/parties/employees، والإيراد والتكلفة من compute.js (clientTotal/supplierTotal).
const C = (() => { try { return require('./compute'); } catch (e) { return null; } })();
const CT = (o) => { try { return C ? C.clientTotal(o) : null; } catch (e) { return null; } };
const ST = (o) => { try { return C ? C.supplierTotal(o) : null; } catch (e) { return null; } };
function opsRows(from, to) {
  const x = DB();
  // 2026-12-21 (دليل السلوك): المصدر الواحد — نفس محرك الحساب اللي الشاشات بتقرا منه (compute.js).
  // الأعمدة المحسوبة (سعر العميل/المورد، الهامش، العميل، الخط، موظف المبيعات) مش موجودة على جدول operations،
  // فكانت التكلفة بترجع صفر (الهامش بيتضخم) والعملاء والخطوط بتتجمع في «—».
  // لما يتم حقن قاعدة بالـsetDb (اختبارات الوحدة) بنكمل بالاستعلام المباشر زي الأول.
  if (!_injected) {
    try {
      const R = (require('./compute').computeAll() || {}).R || {};
      if (Array.isArray(R.operations) && R.operations.length) {
        return R.operations
          .filter((o) => { const d = day(o.delivery_date || o.start_date); return !!d && d >= from && d <= to; })
          .sort((a, b) => String(a.start_date || '').localeCompare(String(b.start_date || '')));
      }
    } catch (e) { /* نكمل بالاستعلام المباشر */ }
  }
  const w = x.noTest('operations', 'o');
  return x.db.prepare(
    'SELECT o.*, f.client AS client_join, p.name AS client_name_join, f.from_place AS from_place, f.to_place AS to_place,' +   // 2026-12-21: نفس عيب sales_emp — الـjoin كان بيمسح client/client_name المخزّنين على النقلة
    ' se.name AS sales_emp_join, (COALESCE(o.load_weight,0) - COALESCE(o.unload_weight,0)) AS weight_diff' +   // 2026-12-21: الاسم المخزّن على النقلة (o.sales_emp_name) ميتلغي بالـjoin — كان بيخلي كل الموظفين عمود واحد «—» لما parties.sales_emp فاضي
    ' FROM operations o' +
    ' LEFT JOIN offers f ON f.code=o.offer' +
    ' LEFT JOIN parties p ON p.code=f.client' +
    ' LEFT JOIN employees se ON se.code=p.sales_emp' +
    " WHERE COALESCE(NULLIF(o.delivery_date,''), o.start_date) >= ? AND COALESCE(NULLIF(o.delivery_date,''), o.start_date) <= ?" + w +
    ' ORDER BY o.start_date').all(from, to);
}
function isDelivered(o) { return cfg().delivered_statuses.includes(String(o.status || '')); }
function isCancelled(o) { return String(o.status || '') === 'ملغاة'; }
// 2026-12-21: الإيراد والتكلفة من أعمدة حقيقية: agreed_price المتفق عليه، وإلا clientTotal/supplierTotal من compute.js
// (اللي بيحسب من c_rate/s_rate والكمية وبنود العطلات). c_amt/s_payable مش أعمدة على operations.
const revenue = (o) => N(o.agreed_price) || N(CT(o)) || 0;
const cost = (o) => N(o.samt) || N(ST(o)) || 0;
const marginOf = (o) => {
  if (o.margin != null && o.margin !== '') return N(o.margin);
  const c = CT(o), s = ST(o);
  return (c != null && s != null) ? R2(N(c) - N(s) - N(o.other_costs)) : 0;
};

// ---------------------------------------------------------------- المؤشرات
function onTime(rows) {
  // 2026-12-21: نفس قاعدة kpis.js بالحرف — اليدوي بيسبق، وإلا التسليم الفعلي مقابل آخر ميعاد متفق عليه.
  const K = (() => { try { return require('./kpis'); } catch (e) { return null; } })();
  const dbm = K && K.deliverByMap ? K.deliverByMap() : new Map();
  const tv = (o) => (K && K.onTimeOf ? K.onTimeOf(o, dbm) : String(o.on_time || ''));
  const done = rows.filter((o) => isDelivered(o) && !isCancelled(o));
  const rated = done.filter((o) => { const v = tv(o); return v === 'نعم' || v === 'لا'; });
  const yes = rated.filter((o) => tv(o) === 'نعم').length;
  return { delivered: done.length, rated: rated.length, on_time: yes, late: rated.length - yes, unrated: done.length - rated.length, pct: pct(yes, rated.length) };
}

function deficit(rows, from, to) {
  const x = DB();
  const done = rows.filter((o) => isDelivered(o) && !isCancelled(o));
  let sh = [];
  try {
    const w = x.noTest('shortages', 's');
    sh = x.db.prepare('SELECT s.* FROM shortages s WHERE s.date >= ? AND s.date <= ?' + w).all(from, to);
  } catch (e) { sh = []; }
  const byOp = new Map();
  for (const s of sh) { if (s.status === 'مرفوض' || s.status === 'ملغى') continue; if (s.operation) byOp.set(String(s.operation), (byOp.get(String(s.operation)) || 0) + N(s.c_amount)); }
  const withWeight = done.filter((o) => N(o.weight_diff) > 0);
  const flagged = new Set(withWeight.map((o) => o.code).concat([...byOp.keys()]));
  const amount = [...byOp.values()].reduce((a, b) => a + b, 0);
  const rev = done.reduce((a, o) => a + revenue(o), 0);
  return { delivered: done.length, ops: flagged.size, weight_only: withWeight.filter((o) => !byOp.has(String(o.code))).length, amount: R2(amount), revenue: R2(rev), pct_ops: pct(flagged.size, done.length), pct_amount: pct(amount, rev) };
}

function utilization(rows, from, to) {
  const x = DB();
  const days = Math.max(1, daysBetween(from, to) + 1);
  let trucks = [];
  // 2026-12-21: نفس عيب الـalias في capacity.js — الاستعلام كان بيرمي ويرجع [] (العربيات بتتضاف من النقلات بس)
  try { trucks = x.db.prepare('SELECT t.code,t.status,t.tons,t.base_place,t.work_areas FROM trucks t WHERE 1=1' + x.noTest('trucks', 't')).all(); } catch (e) { trucks = []; }
  const byTruck = new Map();
  for (const t of trucks) byTruck.set(String(t.code), { code: t.code, status: t.status || '', busy: new Set(), trips: 0, revenue: 0, margin: 0 });
  for (const o of rows) {
    if (isCancelled(o) || !o.truck) continue;
    const k = String(o.truck); if (!byTruck.has(k)) byTruck.set(k, { code: k, status: '', busy: new Set(), trips: 0, revenue: 0, margin: 0 });
    const e = byTruck.get(k); e.trips++;
    e.revenue += revenue(o); e.margin += marginOf(o);
    const a = day(o.start_date) || day(o.delivery_date), b = day(o.delivery_date) || day(o.start_date);
    if (!a) continue;
    const span = Math.max(0, daysBetween(a, b));
    for (let i = 0; i <= span; i++) { const d = new Date(new Date(a + 'T00:00:00Z').getTime() + i * 86400000).toISOString().slice(0, 10); if (d >= from && d <= to) e.busy.add(d); }
  }
  const c = cfg();
  const list = [...byTruck.values()].map((e) => ({ code: e.code, status: e.status, trips: e.trips, busy_days: e.busy.size, days, pct: pct(e.busy.size, days), revenue: R2(e.revenue), margin: R2(e.margin), idle: e.status === c.available_truck_status && e.trips === 0 })).sort((a, b) => (b.pct || 0) - (a.pct || 0));
  const used = list.filter((r) => r.trips > 0);
  const busyAll = used.reduce((a, r) => a + r.busy_days, 0);
  return { days, trucks: list.length, used: used.length, idle: list.filter((r) => r.idle).length, busy_days: busyAll, pct: pct(busyAll, used.length * days), rows: list };
}

function summary(month) {
  const p = monthRange(month);
  const rows = opsRows(p.from, p.to);
  const done = rows.filter((o) => isDelivered(o) && !isCancelled(o));
  const rev = done.reduce((a, o) => a + revenue(o), 0), cst = done.reduce((a, o) => a + cost(o), 0);
  const ot = onTime(rows), df = deficit(rows, p.from, p.to), ut = utilization(rows, p.from, p.to);
  const lg = legacyKpis(p.month);
  const legacy = {};
  if (lg && Array.isArray(lg.kpis)) { for (const k of lg.kpis) legacy[k.key] = { value: k.value, unit: k.unit, label: k.label, definition: k.definition }; }
  const out = {
    month: p.month, from: p.from, to: p.to, days: p.days,
    ops: rows.length, delivered: done.length, open: rows.filter((o) => !isDelivered(o) && !isCancelled(o)).length, cancelled: rows.filter(isCancelled).length,
    revenue: R2(rev), cost: R2(cst), margin: R2(rev - cst), margin_pct: pct(rev - cst, rev),
    on_time_pct: ot.pct, on_time: ot, deficit_pct: df.pct_ops, deficit: df, utilization_pct: ut.pct, utilization: ut,
    legacy
  };
  // التسليم في الميعاد: نفس تعريف kpis.js — لو موجود ناخد رقمه هو (مصدر واحد)
  if (legacy.on_time_pct && legacy.on_time_pct.value != null) out.on_time_pct = legacy.on_time_pct.value;
  return out;
}

// UJ-PERF-01 (2026-12-22): كاش نتيجة لوحة المؤشرات.
// نفس الدالة ونفس المدخلات بالحرف — مفيش أي تغيير في أي حساب أو رقم.
// المفتاح: الشهر + إصدار البيانات (db.getVersion بيزيد مع أي كتابة) + إعدادات kpi،
// فأي كتابة أو تغيير هدف بيكسر الكاش فورًا (نفس أسلوب كاش /api/meta الموجود).
const _dashCache = new Map();
const DASH_TTL_MS = (() => { const n = +process.env.DZ_KPI_TTL_MS; return Number.isFinite(n) && n >= 0 ? n : 30000; })();   // افتراضي 30 ثانية
// بصمة رخيصة: أقصى id في الجداول اللي بتغذّي المؤشرات (كلها O(1) على rowid) + إصدار البيانات + إعدادات kpi.
function _dashStamp() {
  const x = DB();
  let fp = '';
  try { fp = x.db.prepare("SELECT (SELECT COALESCE(MAX(id),0) FROM operations)||'/'||(SELECT COALESCE(MAX(id),0) FROM ledger)||'/'||(SELECT COALESCE(MAX(id),0) FROM tasks)||'/'||(SELECT COALESCE(MAX(id),0) FROM parties)||'/'||(SELECT COALESCE(MAX(id),0) FROM shortages)||'/'||(SELECT COALESCE(MAX(id),0) FROM trucks) AS f").get().f; } catch (e) { fp = 'x'; }
  let v = 0; try { v = require('./db').getVersion(); } catch (e) { }
  let s = ''; try { s = JSON.stringify(cfg()); } catch (e) { }
  return fp + '|' + v + '|' + s;
}
function dashboard(month, u) {
  const _k = String(month == null ? '' : month);
  const _st = _dashStamp();
  const _hit = _dashCache.get(_k);
  if (_hit && _hit.st === _st && (Date.now() - _hit.at) < DASH_TTL_MS) return _hit.data;
  const _out = _dashboardCalc(month);
  _dashCache.set(_k, { st: _st, at: Date.now(), data: _out });
  if (_dashCache.size > 40) _dashCache.clear();
  return _out;
}
function _dashboardCalc(month) {
  const c = cfg();
  const cur = summary(month), prev = summary(addMonths(cur.month, -1));
  const cmp = (now, before) => (now == null || before == null ? null : Math.round((now - before) * 10) / 10);
  const flag = (v, target, invert) => {
    if (v == null) return 'none';
    const good = invert ? v <= target : v >= target;
    if (good) return 'ok';
    return (invert ? v > target * 2 : v < target * 0.8) ? 'bad' : 'warn';
  };
  const cards = [
    { key: 'on_time', label: 'الالتزام بالمواعيد', unit: '%', value: cur.on_time_pct, target: c.on_time_target, delta: cmp(cur.on_time_pct, prev.on_time_pct), status: flag(cur.on_time_pct, c.on_time_target, false), hint: cur.on_time.rated + ' نقلة مسجلة من ' + cur.on_time.delivered },
    { key: 'deficit', label: 'نسبة العجز', unit: '%', value: cur.deficit_pct, target: c.deficit_target, delta: cmp(cur.deficit_pct, prev.deficit_pct), status: flag(cur.deficit_pct, c.deficit_target, true), hint: cur.deficit.ops + ' نقلة عليها عجز · ' + cur.deficit.amount },
    { key: 'utilization', label: 'استخدام العربيات', unit: '%', value: cur.utilization_pct, target: c.utilization_target, delta: cmp(cur.utilization_pct, prev.utilization_pct), status: flag(cur.utilization_pct, c.utilization_target, false), hint: cur.utilization.used + ' عربية شغالة من ' + cur.utilization.trucks },
    { key: 'margin_pct', label: 'هامش الربح', unit: '%', value: cur.margin_pct, target: null, delta: cmp(cur.margin_pct, prev.margin_pct), status: 'none', hint: cur.margin + ' من ' + cur.revenue },
    { key: 'ops', label: 'النقلات المنفذة', unit: '', value: cur.delivered, target: null, delta: cmp(cur.delivered, prev.delivered), status: 'none', hint: cur.open + ' مفتوحة · ' + cur.cancelled + ' ملغاة' },
    { key: 'revenue', label: 'الإيراد', unit: '', value: cur.revenue, target: null, delta: cmp(cur.revenue, prev.revenue), status: 'none', hint: 'التكلفة ' + cur.cost }
  ];
  // مؤشرات kpis.js الموجودة بالفعل: بتظهر على الشاشة بدل ما تفضل حبيسة الـAPI
  if (cur.legacy.dso_days) cards.push({ key: 'dso_days', label: 'متوسط التحصيل (يوم)', unit: ' يوم', value: cur.legacy.dso_days.value, target: null, delta: cmp(cur.legacy.dso_days.value, prev.legacy.dso_days && prev.legacy.dso_days.value), status: 'none', hint: 'من تاريخ الفاتورة لأول دفعة' });
  if (cur.legacy.overdue) cards.push({ key: 'overdue', label: 'أرصدة متأخرة', unit: '', value: cur.legacy.overdue.value, target: null, delta: cmp(cur.legacy.overdue.value, prev.legacy.overdue && prev.legacy.overdue.value), status: 'none', hint: String(cur.legacy.overdue.value != null ? '' : '') + 'فاتورة عدّى استحقاقها' });
  const series = [];
  for (let i = 5; i >= 0; i--) {
    const m = addMonths(cur.month, -i); const s = i === 0 ? cur : summary(m);
    series.push({ month: s.month, on_time: s.on_time_pct, deficit: s.deficit_pct, utilization: s.utilization_pct, margin_pct: s.margin_pct, ops: s.delivered, revenue: s.revenue });
  }
  return { month: cur.month, period: { from: cur.from, to: cur.to }, cards, series, current: cur, previous: prev, targets: c };
}

function report(month, u) {
  const c = cfg();
  const cur = summary(month);
  const rows = opsRows(cur.from, cur.to);
  const done = rows.filter((o) => isDelivered(o) && !isCancelled(o));
  const group = (keyFn) => {
    const m = new Map();
    for (const o of done) {
      const k = keyFn(o) || '—';
      const e = m.get(k) || { key: k, ops: 0, revenue: 0, margin: 0 };
      e.ops++; e.revenue += revenue(o); e.margin += marginOf(o); m.set(k, e);
    }
    return [...m.values()].map((e) => ({ key: e.key, ops: e.ops, revenue: R2(e.revenue), margin: R2(e.margin), margin_pct: pct(e.margin, e.revenue) })).sort((a, b) => b.revenue - a.revenue);
  };
  const clients = group((o) => o.client_name || o.client || o.client_name_join || o.client_join).slice(0, 15);
  const routes = group((o) => (o.from_place || '?') + ' → ' + (o.to_place || '?')).slice(0, 15);
  const sales = filterSalesBoard(salesBoard(month), u);   // 2026-12-28: الهامش للإدارة والمالية بس
  const tasks = taskProductivity(month);
  const alerts = [];
  if (cur.on_time_pct != null && cur.on_time_pct < c.on_time_target) alerts.push({ level: 'warn', text: 'الالتزام بالمواعيد ' + cur.on_time_pct + '% أقل من الهدف ' + c.on_time_target + '%' });
  if (cur.deficit_pct != null && cur.deficit_pct > c.deficit_target) alerts.push({ level: 'bad', text: 'نسبة العجز ' + cur.deficit_pct + '% أعلى من الحد ' + c.deficit_target + '%' });
  if (cur.utilization_pct != null && cur.utilization_pct < c.utilization_target) alerts.push({ level: 'warn', text: 'استخدام العربيات ' + cur.utilization_pct + '% أقل من الهدف ' + c.utilization_target + '%' });
  if (cur.on_time.unrated > 0) alerts.push({ level: 'info', text: cur.on_time.unrated + ' نقلة منفّذة من غير تحديد «تمت في الميعاد؟» — النسبة محسوبة على ' + cur.on_time.rated + ' بس' });
  return {
    month: cur.month, period: { from: cur.from, to: cur.to },
    volume: { ops: cur.ops, delivered: cur.delivered, open: cur.open, cancelled: cur.cancelled, revenue: cur.revenue, cost: cur.cost, margin: cur.margin, margin_pct: cur.margin_pct },
    quality: { on_time: cur.on_time, deficit: cur.deficit },
    capacity: { utilization_pct: cur.utilization_pct, used: cur.utilization.used, trucks: cur.utilization.trucks, idle: cur.utilization.idle },
    sales: { totals: sales.totals, rows: sales.rows },
    tasks: { totals: tasks.totals, rows: tasks.rows },
    clients, routes, alerts
  };
}

// 2026-12-28 (قرار محمد 282547953): الهامش في لوحة المبيعات لـ admin/executive/fin_mgr بس.
// موظف المبيعات يشوف إيراده هو بس (عدد + إيراد + عملاء) — من غير تكلفة ولا هامش.
const SALES_MARGIN_ROLES = ['admin', 'executive', 'fin_mgr'];
function _empNameOf(u) {
  const emp = String((u && u.employee) || '');
  if (!emp) return '';
  try { const r = DB().db.prepare('SELECT name FROM employees WHERE code=?').get(emp); return String((r && r.name) || '').trim(); } catch (e) { return ''; }
}
function filterSalesBoard(board, u) {
  const role = String((u && u.role) || '');
  const keep = SALES_MARGIN_ROLES.includes(role);
  const b = Object.assign({}, board || {});
  const strip = (r) => { const o = Object.assign({}, r); if (!keep) { delete o.cost; delete o.margin; delete o.margin_pct; } return o; };
  b.rows = (b.rows || []).map(strip);
  if (!keep) {
    const nm = _empNameOf(u);
    b.rows = nm ? b.rows.filter((r) => String(r.name || '').trim() === nm) : [];
    const t = b.rows.reduce((a, r) => ({ ops: a.ops + (r.ops || 0), revenue: a.revenue + (r.revenue || 0) }), { ops: 0, revenue: 0 });
    b.totals = { ops: t.ops, revenue: Math.round(t.revenue * 100) / 100, employees: b.rows.length };
  }
  return b;
}
function filterSalesByEmployee(perEmp, u) {
  const role = String((u && u.role) || '');
  if (SALES_MARGIN_ROLES.includes(role)) return perEmp;
  const nm = _empNameOf(u);
  const rows = (perEmp && perEmp.rows) || [];
  const mine = rows.filter((r) => String(r.name || '').trim() === nm).map((r) => {
    const o = Object.assign({}, r);
    delete o.margin; delete o.margin_pct;
    if (o.current) { o.current = Object.assign({}, o.current); delete o.current.margin; delete o.current.margin_pct; }
    if (Array.isArray(o.months)) o.months = o.months.map((m) => { const x = Object.assign({}, m); delete x.margin; delete x.margin_pct; return x; });
    return o;
  });
  return Object.assign({}, perEmp || {}, { rows: mine });
}
function salesBoard(month) {
  const p = monthRange(month);
  const rows = opsRows(p.from, p.to).filter((o) => isDelivered(o) && !isCancelled(o));
  const m = new Map();
  for (const o of rows) {
    const k = String(o.sales_emp_name || o.sales_emp_join || '—');
    const e = m.get(k) || { name: k, ops: 0, revenue: 0, cost: 0, margin: 0, clients: new Set(), tons: 0 };
    e.ops++; e.revenue += revenue(o); e.cost += cost(o); e.margin += marginOf(o); e.tons += N(o.qty) || N(o.tons);
    { const _cl = o.client_name || o.client || o.client_name_join || o.client_join; if (_cl) e.clients.add(_cl); }
    m.set(k, e);
  }
  const list = [...m.values()].map((e) => ({ name: e.name, ops: e.ops, revenue: R2(e.revenue), cost: R2(e.cost), margin: R2(e.margin), margin_pct: pct(e.margin, e.revenue), clients: e.clients.size, avg_price: e.ops ? R2(e.revenue / e.ops) : 0, tons: R2(e.tons) })).sort((a, b) => b.revenue - a.revenue);
  const t = list.reduce((a, r) => ({ ops: a.ops + r.ops, revenue: a.revenue + r.revenue, margin: a.margin + r.margin }), { ops: 0, revenue: 0, margin: 0 });
  const total = { ops: t.ops, revenue: R2(t.revenue), margin: R2(t.margin), margin_pct: pct(t.margin, t.revenue), employees: list.length };
  const rowsOut = list.map((r) => Object.assign({}, r, { share_pct: pct(r.revenue, t.revenue) }));
  return { month: p.month, totals: total, rows: rowsOut };
}

function salesByEmployee(month) {
  const p = monthRange(month);
  const months = [addMonths(p.month, -2), addMonths(p.month, -1), p.month];
  const boards = months.map((m) => salesBoard(m));
  const names = new Set(); boards.forEach((b) => b.rows.forEach((r) => names.add(r.name)));
  const allRows = opsRows(p.from, p.to).filter((o) => isDelivered(o) && !isCancelled(o));
  const rows = [...names].map((n) => {
    const per = months.map((m, i) => { const r = boards[i].rows.find((x) => x.name === n); return r ? { month: m, ops: r.ops, revenue: r.revenue, margin: r.margin, margin_pct: r.margin_pct } : { month: m, ops: 0, revenue: 0, margin: 0, margin_pct: null }; });
    const cur = per[per.length - 1], prev = per[per.length - 2];
    const cm = new Map();
    for (const o of allRows) { if (String(o.sales_emp_name || o.sales_emp_join || '—') !== n) continue; const k = o.client_name || o.client || o.client_name_join || o.client_join || '—'; cm.set(k, (cm.get(k) || 0) + revenue(o)); }
    const top = [...cm.entries()].sort((a, b) => b[1] - a[1])[0];
    return { name: n, current: cur, previous: prev, delta_pct: cur.revenue && prev.revenue ? Math.round(((cur.revenue - prev.revenue) / prev.revenue) * 1000) / 10 : null, months: per, top_client: top ? { name: top[0], revenue: R2(top[1]) } : null };
  }).sort((a, b) => b.current.revenue - a.current.revenue);
  return { month: p.month, months, rows };
}

function taskProductivity(month) {
  const x = DB();
  const p = monthRange(month);
  let rows = [];
  try { rows = x.db.prepare("SELECT * FROM tasks WHERE COALESCE(NULLIF(done_at,''), NULLIF(due,''), '') >= ? AND COALESCE(NULLIF(done_at,''), NULLIF(due,''), '') <= ?").all(p.from, p.to); } catch (e) { rows = []; }
  const m = new Map();
  const bucket = (k) => { const e = m.get(k) || { name: k, total: 0, done: 0, on_time: 0, late: 0, open: 0, overdue: 0, days: 0, days_n: 0 }; m.set(k, e); return e; };
  for (const t of rows) {
    const e = bucket(String(t.assignee_name || t.assignee || '—'));
    e.total++;
    const done = String(t.status || '') === 'مكتملة' || !!t.done_at;
    if (done) {
      e.done++;
      const dd = day(t.done_at), due = day(t.due);
      if (dd && due) { if (dd <= due) e.on_time++; else e.late++; }
      if (dd && due) { e.days += Math.max(0, daysBetween(due, dd)); e.days_n++; }
    } else {
      e.open++;
      const due = day(t.due); if (due && due < todayStr()) e.overdue++;
    }
  }
  const list = [...m.values()].map((e) => ({ name: e.name, total: e.total, done: e.done, open: e.open, overdue: e.overdue, on_time: e.on_time, late: e.late, on_time_pct: pct(e.on_time, e.on_time + e.late), done_pct: pct(e.done, e.total), avg_delay_days: e.days_n ? Math.round((e.days / e.days_n) * 10) / 10 : null })).sort((a, b) => b.done - a.done);
  const t = list.reduce((a, r) => ({ total: a.total + r.total, done: a.done + r.done, open: a.open + r.open, overdue: a.overdue + r.overdue, on_time: a.on_time + r.on_time, late: a.late + r.late }), { total: 0, done: 0, open: 0, overdue: 0, on_time: 0, late: 0 });
  return { month: p.month, totals: Object.assign({}, t, { done_pct: pct(t.done, t.total), on_time_pct: pct(t.on_time, t.on_time + t.late) }), rows: list };
}

// ---------------------------------------------------------------- UJ-RP-12: تقرير الوكيل والوقود
// الوكيل والوقود في تقرير واحد: كل وكيل بشهره — نقلاته وقيمتها وعمولته المستحقة والمصروفة،
// والعربيات اللي بيديرها واستهلاك الوقود عليها في نفس الشهر (لتر وجنيه وتكلفة وقود لكل نقلة).
// المصادر: AG.stats (نفس أرقام غرفة الوكلاء) + جداول ربط العربيات بالوكيل (نفس قاعدة agentroom)
// + fuel_fills للوقود. مفيش جدول جديد ومفيش رقم محسوب بشكل مختلف عن الشاشات.
function agentFuel(month) {
  const p = monthRange(month);
  const c = require('./compute').computeAll();
  const AG = require('./agent');
  let fuelTrucks = new Map();          // truck -> agent code
  const rows = [];
  try {
    for (const r of DB().db.prepare("SELECT truck,agent_party AS agent FROM truck_agent_links WHERE status IN ('نشط','active') ORDER BY id DESC").all()) if (!fuelTrucks.has(String(r.truck))) fuelTrucks.set(String(r.truck), String(r.agent));
    for (const r of DB().db.prepare("SELECT truck,agent FROM truck_agents WHERE status='active' ORDER BY id DESC").all()) if (!fuelTrucks.has(String(r.truck))) fuelTrucks.set(String(r.truck), String(r.agent));
  } catch (e) { fuelTrucks = new Map(); }
  let fills = [];
  try { require('./fuel').ensureTables(); fills = DB().db.prepare('SELECT truck, liters, total FROM fuel_fills WHERE substr(date,1,7)=?').all(p.month); } catch (e) { fills = []; }
  // توزيع الوقود (تحديث ٢٢ ديسمبر): تعبئة مربوطة برحلة → وكيل الرحلة من op_agent،
  // وتعبئة من غير رحلة → وكيل العربية. أي تعبئة مالها وكيل بتتجمع في صف «بدون وكيل»
  // عشان إجمالي الجدول يساوي كشف الوقود بالجنيه واللتر.
  let opAgent = new Map();
  try { for (const r of DB().db.prepare('SELECT operation, agent, status FROM op_agent').all()) { const st = String(r.status || ''); if (st === 'مرفوض' || st === 'pending') continue; opAgent.set(String(r.operation), String(r.agent)); } } catch (e) { opAgent = new Map(); }
  const fuelByAgent = new Map(); let allLiters = 0, allEgp = 0, orphanEgp = 0, orphanLiters = 0, orphanFills = 0, orphanTrucks = new Set();
  for (const f of fills) {
    const l = N(f.liters), e = N(f.total); allLiters += l; allEgp += e;
    const viaTrip = f.operation ? opAgent.get(String(f.operation)) : null;
    const ag = viaTrip || fuelTrucks.get(String(f.truck || ''));
    if (!ag) { orphanEgp += e; orphanLiters += l; orphanFills++; orphanTrucks.add(String(f.truck || '')); continue; }
    const g = fuelByAgent.get(ag) || { liters: 0, egp: 0, fills: 0, trucks: new Set() };
    g.liters += l; g.egp += e; g.fills++; g.trucks.add(String(f.truck)); fuelByAgent.set(ag, g);
  }
  let agents = [];
  try { agents = DB().db.prepare("SELECT * FROM agents WHERE COALESCE(status,'') <> 'موقوف' ORDER BY name" + (DB().noTest ? DB().noTest('agents', 'agents') : '')).all(); } catch (e) { agents = []; }
  for (const a of agents) {
    let st; try { st = AG.stats(c, a) || {}; } catch (e) { st = {}; }
    const s = st.sum || {};
    const f = fuelByAgent.get(String(a.code)) || { liters: 0, egp: 0, fills: 0, trucks: new Set() };
    const monthTrips = N(s.month_trips), monthCommission = N(s.month_commission);
    rows.push({
      agent: String(a.code), name: a.name || a.code, status: a.status || '', trip_pct: N(a.trip_pct),
      month_trips: monthTrips, month_commission: R2(monthCommission),
      trips: N(s.trips), value: R2(N(s.value)), earned: R2(N(s.earned)), paid: R2(N(s.paid)), balance: R2(N(s.balance)),
      recruits: N(s.recruits), activated: N(s.activated),
      trucks: f.trucks.size, fuel_liters: R2(f.liters), fuel_egp: R2(f.egp), fuel_fills: f.fills,
      fuel_per_trip: monthTrips > 0 ? R2(f.egp / monthTrips) : null,
      fuel_share_pct: allEgp > 0 ? pct(f.egp, allEgp) : null
    });
  }
  rows.sort((x, y) => y.fuel_egp - x.fuel_egp || y.month_commission - x.month_commission);
  // صف «بدون وكيل» — مش وكيل، بس لازم يظهر عشان الإجمالي يطابق كشف الوقود
  if (orphanFills) rows.push({ agent: '', name: 'بدون وكيل', status: '', trip_pct: null, month_trips: 0, month_commission: 0, trips: 0, value: 0, earned: 0, paid: 0, balance: 0, recruits: 0, activated: 0, trucks: orphanTrucks.size, fuel_liters: R2(orphanLiters), fuel_egp: R2(orphanEgp), fuel_fills: orphanFills, fuel_per_trip: null, fuel_share_pct: allEgp > 0 ? pct(orphanEgp, allEgp) : null, no_agent: true });
  const t = rows.reduce((s, r) => r.no_agent ? s : ({ agents: s.agents + 1, month_trips: s.month_trips + r.month_trips, month_commission: R2(s.month_commission + r.month_commission), fuel_liters: R2(s.fuel_liters + r.fuel_liters), fuel_egp: R2(s.fuel_egp + r.fuel_egp), fuel_fills: s.fuel_fills + r.fuel_fills, balance: R2(s.balance + r.balance) }), { agents: 0, month_trips: 0, month_commission: 0, fuel_liters: 0, fuel_egp: 0, fuel_fills: 0, balance: 0 });
  t.agents = rows.filter((r) => !r.no_agent).length;
  t.all_liters = R2(allLiters); t.all_egp = R2(allEgp); t.no_agent_egp = R2(orphanEgp);
  t.fuel_per_trip = t.month_trips > 0 ? R2(t.fuel_egp / t.month_trips) : null;
  return { month: p.month, period: { from: p.from, to: p.to }, rows, totals: t };
}

function inline(entity, codes, month) {
  const p = monthRange(month);
  const rows = opsRows(p.from, p.to);
  const want = new Set((codes || []).map(String));
  const out = {};
  if (entity === 'parties') {
    for (const o of rows) {
      const k = String(o.client || o.client_name || ''); if (!k || (want.size && !want.has(k))) continue;
      const e = out[k] || (out[k] = { ops: 0, rated: 0, on_time: 0, revenue: 0 });
      if (isDelivered(o) && !isCancelled(o)) { e.ops++; if (o.on_time === 'نعم' || o.on_time === 'لا') { e.rated++; if (o.on_time === 'نعم') e.on_time++; } e.revenue += revenue(o); }
    }
  } else if (entity === 'trucks') {
    const ut = utilization(rows, p.from, p.to);
    for (const r of ut.rows) if (!want.size || want.has(String(r.code))) out[r.code] = { ops: r.trips, pct: r.pct, revenue: r.revenue };
  } else if (entity === 'employees') {
    const sb = filterSalesBoard(salesBoard(p.month), u), tp = taskProductivity(p.month);   // 2026-12-28
    for (const r of sb.rows) if (!want.size || want.has(r.name)) out[r.name] = { ops: r.ops, revenue: r.revenue, margin_pct: r.margin_pct };
    for (const r of tp.rows) if (!want.size || want.has(r.name)) out[r.name] = Object.assign(out[r.name] || {}, { tasks_done: r.done, tasks_pct: r.done_pct });
  }
  for (const k of Object.keys(out)) { const e = out[k]; if (e.rated != null) e.on_time_pct = pct(e.on_time, e.rated); }
  return { entity, month: p.month, rows: out };
}

function saveTargets(body, u) {
  const x = DB();
  const next = Object.assign({}, cfg());
  for (const k of ['on_time_target', 'deficit_target', 'utilization_target', 'satisfaction_target', 'ticket_sla_hours', 'coverage_min_trucks', 'history_weeks', 'reserve_horizon_days']) {
    if (body[k] != null && body[k] !== '') { const v = +body[k]; if (!Number.isFinite(v) || v < 0) continue; next[k] = v; }
  }
  if (body.available_truck_status) next.available_truck_status = String(body.available_truck_status).slice(0, 40);
  if (Array.isArray(body.delivered_statuses) && body.delivered_statuses.length) next.delivered_statuses = body.delivered_statuses.map((s) => String(s).slice(0, 40)).slice(0, 10);
  x.setSetting('kpi', next);
  try { require('./db').audit((u && u.username) || 'system', 'kpi_settings', 'settings', 'kpi', next); } catch (e) { }
  return { ok: true, targets: next, by: (u && (u.username || u.name)) || '' };
}

// ---------------------------------------------------------------- المسارات
const READ_ROLES = ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'];
function isReader(u) {
  if (!u) return false;
  if (READ_ROLES.includes(u.role)) return true;
  try { const r = require('./roles').fullRole(u); return ['sales_mgr', 'ops_mgr', 'acc_mgr', 'fleet_mgr', 'partner_owner'].includes(r); } catch (e) { return false; }
}
const isBoss = (u) => !!u && (u.role === 'admin' || u.role === 'executive');

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid } = ctx;
  if (p[0] !== 'kpi') return false;
  if (!isReader(u)) throw forbid('التقارير والمؤشرات للإدارة والأقسام المسؤولة بس');
  const q = url.searchParams;
  if (method === 'GET' && p.length === 1) { send(res, 200, dashboard(q.get('month'), u)); return true; }
  if (method === 'GET' && p[1] === 'report') { send(res, 200, report(q.get('month'), u)); return true; }
  if (method === 'GET' && p[1] === 'sales') {   // 2026-12-28: الفلتر حسب الدور — الهامش للإدارة والمالية بس، والموظف يشوف إيراده هو
    send(res, 200, { board: filterSalesBoard(salesBoard(q.get('month')), u), per_employee: filterSalesByEmployee(salesByEmployee(q.get('month')), u) }); return true;
  }
  if (method === 'GET' && p[1] === 'tasks') { send(res, 200, taskProductivity(q.get('month'))); return true; }
  if (method === 'GET' && p[1] === 'agent-fuel') {   // UJ-RP-12: تقرير الوكيل والوقود — سيلز ممنوع (بيانات عمولات ووقود)
    let _fr = String(u && u.role || ''); try { _fr = require('./roles').fullRole(u) || _fr; } catch (e) { }
    if (_fr === 'sales' || _fr === 'sales_mgr') throw forbid('تقرير الوكيل والوقود للمكتب والحسابات والإدارة، مش للمبيعات');
    send(res, 200, agentFuel(q.get('month'))); return true; }
  if (method === 'GET' && p[1] === 'inline') { const codes = String(q.get('codes') || '').split(',').filter(Boolean); send(res, 200, inline(String(q.get('e') || 'parties'), codes, q.get('month'))); return true; }
  if (method === 'GET' && p[1] === 'settings') { send(res, 200, { targets: cfg() }); return true; }
  if (method === 'POST' && p[1] === 'settings') { if (!isBoss(u)) throw forbid('تعديل الأهداف للإدارة بس'); const b = await readBody(req); send(res, 200, saveTargets(b, u)); return true; }
  return false;
}

module.exports = { filterSalesBoard, filterSalesByEmployee, SALES_MARGIN_ROLES, setDb, cfg, ensure, monthRange, addMonths, summary, dashboard, report, salesBoard, salesByEmployee, taskProductivity, agentFuel, inline, saveTargets, onTime, deficit, utilization, route, DEFAULTS };
