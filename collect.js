'use strict';
// ============================================================================
// collect.js — التحصيل: تقرير نسبة التحصيل · قائمة التحصيلات من ناحية التشغيل · إيقاف الخدمة عند التأخر
//   UJ-RP-3   نسبة التحصيل: محصّل ÷ مفوتر في الفترة، لكل عميل، بجانب أعمار المديونيات.
//   UJ-OPS-12 قائمة التحصيلات: كل نقلة منفّذة بمستحقها ومحصّلها والمتبقي، وبفلتر «بلا ميعاد صرف».
//   UJ-PAY-01-3 إيقاف الخدمة: عميل عدّى حد التأخر (أيام/مبلغ) الخدمة تتوقف — warn (تسجيل) أو block (منع)
//              أو off. الاستثناء: مسؤول مالي + سبب مكتوب، وبيتسجل في audit باسمه.
// الأرقام من الفواتير والمدفوعات ودفتر اليومية — مفيش جدول تحصيل جديد. الحدود من الإعدادات collect.
//
//   GET  /api/collect?period=YYYY-MM            ملخص: نسبة التحصيل + المتحصل + المتأخر + عدد الموقوفين
//   GET  /api/collect/rate?period=YYYY-MM       تقرير نسبة التحصيل (إجمالي + لكل عميل + ٦ شهور)
//   GET  /api/collect/ops?period=YYYY-MM&nodue=1  قائمة التحصيلات من ناحية التشغيل
//   GET  /api/collect/status?party=CODE         حالة عميل: مستحق/متأخر/موقوف وليه
//   GET  /api/collect/settings · POST نفس المسار (مالي/أدمن) يعدّل حدود الإيقاف
// ============================================================================
let _x = null, _injected = false;
function setDb(x) { _x = x; _injected = true; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, getSettings: d.getSettings, setSetting: d.setSetting, noTest: d.noTest };
  return _x;
}

// الحدود الافتراضية — بتتحفظ مرة واحدة في settings.collect، وبعدها الكود بيقرا من الإعدادات بس
// ١ يناير ٢٠٢٧ (قرار محمد): إيقاف العميل المتأخر بعد ٤٥ يوم بدل ٣٠.
const DEFAULTS = { service_stop_mode: 'block', service_stop_days: 45, service_stop_min_amount: 0, rate_window_months: 6 };   // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:٠٨ص): الافتراضي منع مش تحذير
const MODES = ['warn', 'block', 'off'];
// SETTINGS-INVALID-MODE-SILENT-FALLBACK: قيمة مش في MODES كانت بترجع الافتراضي بصمت —
// يعني إعداد مكتوب غلط بيوقف التحصيل ومحمد مش هيعرف. السقوط للافتراضي بيفضل
// (البوابة مايفتحش على العميان) بس **بيتسجل**: سطر setting_invalid بالقيمة المخزّنة + noteFallback.
const _badSeen = new Set();
function cfg() {
  const x = DB();
  const s = (x.getSettings() || {}).collect || {};
  const out = Object.assign({}, DEFAULTS, s);
  const raw = out.service_stop_mode == null ? '' : String(out.service_stop_mode);
  if (!MODES.includes(raw)) {
    out.service_stop_mode = DEFAULTS.service_stop_mode;
    if (!_badSeen.has(raw)) {
      _badSeen.add(raw);
      // 2026-12-27 (مراجعة main): الـcatch الفاضي كان بيبلع فشل التدقيق — يعني التحذير اللي البند كله اتعمل عشانه
      // بيضيع بصمت. دلوقتي بيتسجل صريح في اللوج. الخطأ مايوقفش التحصيل (السقوط للافتراضي بيفضل).
      try { require('./db').audit('system', 'setting_invalid', 'settings', 'collect.service_stop_mode', { stored: raw.slice(0, 60), used: out.service_stop_mode, allowed: MODES }); } catch (e) { console.error('COLLECT_CFG_AUDIT_FAILED ' + (e && e.message)); }
    }
    try { require('./setaudit').noteFallback('collect.service_stop_mode', out.service_stop_mode); } catch (e) { console.error('COLLECT_CFG_NOTEFALLBACK_FAILED ' + (e && e.message)); }
  } else {
    try { require('./setaudit').noteSet('collect.service_stop_mode'); } catch (e) { console.error('COLLECT_CFG_NOTESET_FAILED ' + (e && e.message)); }
  }
  return out;
}
function ensure() {
  const x = DB();
  const s = x.getSettings() || {};
  if (!s.collect || typeof s.collect !== 'object') { try { x.setSetting('collect', DEFAULTS); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'collect.js:55' }); } }
}

const N = (v) => { const n = +v; return Number.isFinite(n) ? n : 0; };
const R2 = (v) => Math.round(N(v) * 100) / 100;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
const day = (v) => String(v || '').slice(0, 10);
function todayStr() { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
function monthRange(m) {
  const mm = /^\d{4}-\d\d$/.test(String(m || '')) ? String(m) : todayStr().slice(0, 7);
  const y = +mm.slice(0, 4), mo = +mm.slice(5, 7);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { month: mm, from: mm + '-01', to: mm + '-' + String(last).padStart(2, '0'), days: last };
}
function addMonths(m, n) { const y = +m.slice(0, 4), mo = +m.slice(5, 7); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); }
function daysBetween(a, b) { const t1 = Date.parse(day(a) + 'T00:00:00Z'), t2 = Date.parse(day(b) + 'T00:00:00Z'); return Number.isFinite(t1) && Number.isFinite(t2) ? Math.round((t2 - t1) / 86400000) : 0; }

// ---------------------------------------------------------------- قراءة

// COLLECT-UNAVAILABLE (قرار main ٢٢ ديسمبر ٢٠٢٦): فشل قراءة الفواتير حالة عمل معروفة، مش خطأ سيرفر.
// قبل: throw new Error خام -> ٥٠٠ وشاشة بيضا عند انشاء طلب الشحنة. بعد: خطأ معرّف ٤٠٩ بكود
// COLLECT_UNAVAILABLE ورسالة عربية مفهومة، وبيتسجل في procsafe.
// ملاحظة: ٤٠٩ مش ٥٠٣ لان معالج الاخطاء في server.js:4912 بيحوّل ٤xx بس — أي 5xx بيطلع ٥٠٠ عام.
// جدول مش موجود = مفيش ديون. مش سبب لوقف طلب عميل (قرار main ٢٢ ديسمبر ٢٠٢٦).
// أي خطأ تاني = ٤٠٩. مفيش توسيع للتخطي.
const SKIPPED = new Map();
function isMissingTable(err) { return /no such table/i.test(String((err && err.message) || err || '')); }
function skippedReads() { return Array.from(SKIPPED.entries()).map(function (kv) { return { where: kv[0], n: kv[1] }; }); }
function skip(where, err) {
  const k = String(where || '');
  SKIPPED.set(k, (SKIPPED.get(k) || 0) + 1);
  process.stderr.write('collect: تخطي فحص (' + k + ') — جدول مش موجود: ' + String((err && err.message) || err) + '\n');
  try { require('./db').audit('system', 'collect_read_skipped', 'invoices', k, { reason: 'no such table', detail: String((err && err.message) || err || '') }); } catch (x) { require('./procsafe').note('swallowed_write', x, { where: 'collect.js:87' }); }
  return null;
}
function unavailable(where, err) {
  if (isMissingTable(err)) return skip(where, err);
  const e = new Error('تعذّر التحقق من مديونية العملاء الآن — جرّب تاني بعد شوية، ولو استمر كلّم المسؤول المالي.');   // COLLECT-GUARD-FAIL-CLOSED: الرسالة للموظف مش للعميل، ومابتلومش العميل على عطل عندنا
  e.status = 409;
  e.code = 'COLLECT_UNAVAILABLE';
  e.where = String(where || '');
  e.detail = String((err && err.message) || err || '');
  try { require('./procsafe').note('collect_read_failed', err, { where: String(where || '') }); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'collect.js:97' }); }
  return e;
}
function invoices(from, to) {
  const x = DB();
  try {
    return x.db.prepare("SELECT invoice_no, op_code, party_code, party_name, issue_date, due_date, currency, total, status FROM invoices WHERE issue_date >= ? AND issue_date <= ? AND COALESCE(status,'') NOT IN ('ملغاة','مسودة')" + x.noTest('invoices', 'invoices')).all(from, to);
  } catch (e) { const _u1 = unavailable('invoices', e); if (_u1) throw _u1; return []; }
}
function payments(from, to) {
  const x = DB();
  try {
    return x.db.prepare("SELECT p.invoice_no, p.at, p.amount, p.currency FROM invoice_payments p WHERE p.at >= ? AND p.at <= ? AND p.voided_at IS NULL").all(from, to + 'T23:59:59');
  } catch (e) { const _u2 = unavailable('invoice_payments', e); if (_u2) throw _u2; return []; }
}
// UJ-OPS-12 (٢ يناير ٢٠٢٧، قرار main): النقلة المفوترة مستحقها **فاتورتها** مش صافيها.
//   client_price عند compute.js:574 قبل الضريبة، والفاتورة total بتشملها (compute.js:569 c_inv).
//   قبل كده المستحق كان c_amt/client_price الأول، فالضريبة كانت بتختفي من «المتبقي».
//   النقلة اللي مش مفوترة: نفس الترتيب القديم بالحرف. المبالغ المحسوبة والدفتر ما اتلمسوش.
function dueOf(o, invTotal) {
  const inv = N(invTotal);
  if (inv > 0) return inv;
  return N(o && o.c_amt) || N(o && o.client_price) || N(o && o.qty_plan) * N(o && o.c_rate);
}

function opCollected() {
  const x = DB();
  const m = new Map();
  try {
    for (const r of x.db.prepare("SELECT l.operation, SUM(l.net) s FROM ledger l WHERE l.type='تحصيل من عميل' AND COALESCE(l.void,'')<>'نعم' AND COALESCE(l.review,'')='معتمد' AND COALESCE(l.operation,'')<>''" + x.noTest('ledger', 'l') + " GROUP BY l.operation").all()) m.set(String(r.operation), N(r.s));
  } catch (e) {
    // بند COLLECT-OPCOLLECTED-SILENT (2026-12-25): كان catch فاضي — قراءة الدفتر لو فشلت بترجع خريطة
    // فاضية، فالتحصيل بيطلع صفر والفلوس اللي متحصّلة بتظهر ناقصة في السكوت. fail-closed زي باقي الملف.
    const _u3 = unavailable('opCollected.ledger', e); if (_u3) throw _u3;
  }
  return m;
}
function deliveredOps(from, to) {
  const x = DB();
  // 2026-12-21 (بند منفصل بأمر main — نفس نمط capacity/kpi):
  // الاستعلام القديم كان بيقرا من operations أعمدة مش موجودة (client · client_name · ops_emp_name ·
  // c_amt · client_price · kinv) → «no such column» → الـcatch بيرجّع [] → قايمة التحصيلات فاضية دايمًا.
  // العميل والخط على offers، وموظف الأوبريشن على trucks، والمبالغ محسوبة في compute — المصدر الواحد.
  if (!_injected) {
    try {
      const R = (require('./compute').computeAll() || {}).R || {};
      if (Array.isArray(R.operations) && R.operations.length) {
        const DONE = ['تم التسليم', 'مقفلة مالياً'];
        return R.operations.filter((o) => {
          if (!DONE.includes(String(o.status || ''))) return false;
          const d = day(o.delivery_date) || day(o.start_date);
          return !!d && d >= from && d <= to;
        });
      }
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'collect.js:141' }); /* نكمل بالاستعلام المباشر */ }
  }
  try {
    return x.db.prepare("SELECT o.code, f.client AS client, p.name AS client_name, o.delivery_date, o.start_date, o.c_cur, o.qty_plan, o.c_rate, o.status, (SELECT e.name FROM trucks t LEFT JOIN employees e ON e.code=t.ops_emp WHERE t.code=o.truck) AS ops_emp_name FROM operations o LEFT JOIN offers f ON f.code=o.offer LEFT JOIN parties p ON p.code=f.client WHERE COALESCE(o.status,'') IN ('تم التسليم','مقفلة مالياً') AND COALESCE(NULLIF(o.delivery_date,''), o.start_date) >= ? AND COALESCE(NULLIF(o.delivery_date,''), o.start_date) <= ?" + x.noTest('operations', 'o')).all(from, to);
  } catch (e) { const _u3 = unavailable('deliveredOps', e); if (_u3) throw _u3; return []; }
}

// ---------------------------------------------------------------- RP-3
function rate(period) {
  const p = monthRange(period);
  const inv = invoices(p.from, p.to), pay = payments(p.from, p.to);
  const invoiced = inv.reduce((a, r) => a + N(r.total), 0);
  const collected = pay.reduce((a, r) => a + N(r.amount), 0);
  const byClient = new Map();
  const bump = (code, name, k, v) => {
    const key = String(code || name || '—');
    const e = byClient.get(key) || { party: String(code || ''), client: name || code || '—', invoiced: 0, collected: 0 };
    e[k] += v; byClient.set(key, e);
  };
  for (const r of inv) bump(r.party_code, r.party_name, 'invoiced', N(r.total));
  const invByNo = new Map(inv.map((r) => [String(r.invoice_no), r]));
  for (const r of pay) { const i = invByNo.get(String(r.invoice_no)); if (i) bump(i.party_code, i.party_name, 'collected', N(r.amount)); }
  const clients = [...byClient.values()].map((e) => Object.assign(e, { invoiced: R2(e.invoiced), collected: R2(e.collected), rate: pct(e.collected, e.invoiced), outstanding: R2(Math.max(0, e.invoiced - e.collected)) })).sort((a, b) => b.invoiced - a.invoiced);
  const trend = [];
  const win = Math.max(1, Math.min(24, +cfg().rate_window_months || 6));
  for (let i = win - 1; i >= 0; i--) {
    const mm = addMonths(p.month, -i);
    if (i === 0) { trend.push({ month: mm, invoiced: R2(invoiced), collected: R2(collected), rate: pct(collected, invoiced) }); continue; }
    const r = monthRange(mm); const i2 = invoices(r.from, r.to), p2 = payments(r.from, r.to);
    const a = i2.reduce((s, x) => s + N(x.total), 0), b = p2.reduce((s, x) => s + N(x.amount), 0);
    trend.push({ month: mm, invoiced: R2(a), collected: R2(b), rate: pct(b, a) });
  }
  return { period: p.month, invoiced: R2(invoiced), collected: R2(collected), rate: pct(collected, invoiced), invoices: inv.length, payments: pay.length, clients, trend };
}

// ---------------------------------------------------------------- OPS-12
function ops(period, onlyNoDue) {
  const p = monthRange(period);
  const rows = deliveredOps(p.from, p.to);
  const coll = opCollected();
  // 2026-12-21: «مفوترة» كانت بتتقرأ من عمود operations.kinv — عمود مش موجود، فكانت دايمًا false
  // وكل نقلة كانت بتطلع «بلا ميعاد صرف» (والفلتر بيرجّع الكل). المصدر الحقيقي: invoices.op_code.
  const invByOp = new Map();
  try {
    // فواتير الشهر نفسه — نقلة اتأجرت في شهر تاني مالهاش ميعاد صرف في الشهر ده
    for (const r of DB().db.prepare("SELECT op_code, total FROM invoices WHERE COALESCE(status,'') NOT IN ('ملغاة','مسودة') AND COALESCE(op_code,'')<>'' AND issue_date >= ? AND issue_date <= ?" + DB().noTest('invoices', 'invoices')).all(p.from, p.to)) {
      const k = String(r.op_code); invByOp.set(k, (invByOp.get(k) || 0) + N(r.total));
    }
  } catch (e) {   // 2026-12-25 (COLLECT-FAIL-LOUD): كان بيكتب على stderr بس ويسيب invByOp فاضية — كل نقلة «مش مفوترة» في السكوت
    const _uo = unavailable('ops.invoices', e); if (_uo) throw _uo;
  }  const out = rows.map((o) => {
    const invTotal = invByOp.get(String(o.code)) || 0;
    const due = dueOf(o, invTotal);   // الفاتورة الأول لو النقلة مفوترة — وإلا نفس الترتيب القديم (UJ-OPS-12)
    const got = coll.get(String(o.code)) || 0;
    const d = day(o.delivery_date) || day(o.start_date);
    return {
      code: o.code, client: o.client_name || o.client || '', client_code: o.client || '', ops_emp: o.ops_emp_name || '',
      delivered: d, days: d ? daysBetween(d, todayStr()) : null, due: R2(due), collected: R2(got), left: R2(Math.max(0, due - got)),
      cur: o.c_cur || 'جنيه', invoiced: !!invTotal, no_due: !invTotal, status: o.status
    };
  }).sort((a, b) => b.left - a.left);
  const totals = out.reduce((a, r) => ({ due: a.due + r.due, collected: a.collected + r.collected, left: a.left + r.left, no_due: a.no_due + (r.no_due ? 1 : 0) }), { due: 0, collected: 0, left: 0, no_due: 0 });
  return { period: p.month, rows: onlyNoDue ? out.filter((r) => r.no_due) : out, totals: { due: R2(totals.due), collected: R2(totals.collected), left: R2(totals.left), no_due: totals.no_due, count: out.length } };
}

// ---------------------------------------------------------------- PAY-01-3
// حالة كل عميل: مستحق/متأخر من الفواتير الصادرة (مش المدفوعة)
function status(partyCode) {
  const x = DB();
  const c = cfg();
  const today = todayStr();
  let rows = [];
  try {
    rows = x.db.prepare("SELECT i.invoice_no, i.party_code, i.party_name, i.issue_date, i.due_date, i.total, (SELECT COALESCE(SUM(p.amount),0) FROM invoice_payments p WHERE p.invoice_no=i.invoice_no AND p.voided_at IS NULL) paid FROM invoices i WHERE i.status='صادرة'" + (partyCode ? ' AND i.party_code=?' : '') + x.noTest('invoices', 'i')).all(...(partyCode ? [partyCode] : []));
  } catch (e) { const _u4 = unavailable('status.invoices', e); if (_u4) throw _u4; rows = []; }
  const m = new Map();
  for (const r of rows) {
    const left = R2(N(r.total) - N(r.paid));
    if (left <= 0.005) continue;
    const key = String(r.party_code || r.party_name || '—');
    const e = m.get(key) || { party: String(r.party_code || ''), client: r.party_name || r.party_code || '—', outstanding: 0, overdue: 0, invoices: 0, oldest_days: 0, due_dates: [] };
    e.outstanding = R2(e.outstanding + left); e.invoices++;
    if (r.due_date && day(r.due_date) < today) {
      e.overdue = R2(e.overdue + left);
      const dd = daysBetween(r.due_date, today);
      if (dd > e.oldest_days) e.oldest_days = dd;
      e.due_dates.push(day(r.due_date));
    }
    m.set(key, e);
  }
  // ٢٨ ديسمبر ٢٠٢٦ (COLLECT-SUSPEND-IGNORES-INSTALLMENTS): القايمة كانت بتتبني من **الفواتير الصادرة**
  // بس، فعميل عليه أقساط متأخرة ومفيش فاتورة صادرة عليه ماكانش بيظهر في التحصيل أصلًا — يعني حارس
  // إيقاف الخدمة ماكانش بيشوفه. بنزوّد صف للطرف اللي عليه قسط متأخر، والضم تحت بيكمّل الأرقام.
  // فشل الاستكشاف مايوقفش التقرير: القراءة المالية الفعلية تحت (`overdueOf` لكل طرف) لسه بترمي ٤٠٩.
  // اللي بيتأثر هنا هو اكتشاف عميل مالوش فاتورة أصلًا — بيتسجل بصوت عالي في auditfail مش في السكوت.
  try { const IN = require('./debtplans'); for (const r of (IN.overdueAll() || [])) { const k = String(r.party || ''); if (!k || m.has(k)) continue; m.set(k, { party: k, client: r.party_name || k, outstanding: 0, overdue: 0, invoices: 0, oldest_days: 0, due_dates: [] }); } }
  catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'collect.js:237' }); try { require('./auditfail').write({ action: 'collect_status_installment_scan', entity: 'collect' }, e); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'collect.js:237' });} }
  const list = [...m.values()].map((e) => {
    const overDays = e.oldest_days >= +c.service_stop_days;
    const overAmount = e.overdue >= +c.service_stop_min_amount;
    const suspended = c.service_stop_mode !== 'off' && e.overdue > 0.005 && overDays && overAmount;
    return Object.assign(e, {
      suspended, mode: c.service_stop_mode,
      why: suspended ? ('متأخر ' + e.overdue.toLocaleString('en-US') + ' من ' + e.oldest_days + ' يوم (الحد ' + c.service_stop_days + ' يوم)') : ''
    });
  }).sort((a, b) => b.overdue - a.overdue);
  // UJ-INSTALL (2026-12-22): القسط المتأخر بيظهر في المديونيات جنب الفواتير
  // 2026-12-25 (COLLECT-FAIL-LOUD): الـcatch الفاضي كان بيسقّط القسط المتأخر من مديونية العميل بصمت —
  // يعني عميل متأخر عليه أقساط يبان نضيف، وحارس إيقاف الخدمة يعديه. نفس قاعدة باقي القراءات في الملف.
  try { const IN = require('./debtplans'); for (const row of list) { const od = IN.overdueOf(row.party); if (od.amount > 0) { row.installments_overdue = od.amount; row.overdue = R2(row.overdue + od.amount);
    // أقدم تأخير من الأقساط كمان — وإلا العميل اللي متأخر بأقساط بس يفضل «٠ يوم» فيعدّي حارس الإيقاف
    for (const r of (od.rows || [])) { const _d = r.due_date ? daysBetween(r.due_date, today) : 0; if (_d > row.oldest_days) row.oldest_days = _d; } } } }
  catch (e) { const _ui = unavailable('status.installments', e); if (_ui) throw _ui; }
  // COLLECT-SUSPEND-IGNORES-INSTALLMENTS (٢٨ ديسمبر ٢٠٢٦): الإيقاف كان بيتحسب **قبل** ضم الأقساط المتأخرة،
  // فعميل متأخر بأقساطه بس (مفيش فاتورة متأخرة) كان بيبان «نضيف» وحارس إيقاف الخدمة بيعديه.
  // القرار دلوقتي بيتحسب بعد الضم بنفس الحدود بالحرف — مفيش حد جديد ومفيش رقم محفوظ بيتغيّر.
  for (const row of list) {
    const overDays = row.oldest_days >= +c.service_stop_days;
    const overAmount = row.overdue >= +c.service_stop_min_amount;
    row.suspended = c.service_stop_mode !== 'off' && row.overdue > 0.005 && overDays && overAmount;
    row.why = row.suspended ? ('متأخر ' + row.overdue.toLocaleString('en-US') + ' من ' + row.oldest_days + ' يوم (الحد ' + c.service_stop_days + ' يوم)') : '';
  }
  const totals = list.reduce((a, r) => ({ outstanding: R2(a.outstanding + r.outstanding), overdue: R2(a.overdue + r.overdue), suspended: a.suspended + (r.suspended ? 1 : 0) }), { outstanding: 0, overdue: 0, suspended: 0 });
  return { today, mode: c.service_stop_mode, days: c.service_stop_days, min_amount: c.service_stop_min_amount, clients: list, totals, rules: { service_stop_days: c.service_stop_days, service_stop_min_amount: c.service_stop_min_amount } };
}

// الحارس: بيتنادى من مسارات إنشاء/قبول الشغل. block = يرمي خطأ، warn = يسجل بس.
function guard(partyCode, u, input, statusFn) {
  const c = cfg();
  if (c.service_stop_mode === 'off') return { ok: true, why: 'OFF' };
  const _code = String(partyCode || '').trim();
  // 2026-12-25 (قرار محمد عبر main): الدالة بترجّع كائن والراوت هو اللي بيحوّله لـ400/409.
  // (أ) مفيش حساب عميل على المستند = 400 COLLECT_NO_CLIENT.
  if (!_code) return { ok: false, code: 'COLLECT_NO_CLIENT', status: 400, why: 'مفيش حساب عميل على المستند — مينفعش أتأكد من حالة التحصيل.' };
  let st;
  try { st = (statusFn || status)(_code); }
  catch (e) {
    // (ب) فشل قراءة الحالة = خطأ مش قرار سياسة: 409 في **كل** الأوضاع — بما فيها warn.
    // ممنوع أي تحصيل يعدّي على حالة مش متأكدين منها. التدقيق: db.audit أساسًا، وauditfail.write لو هو فشل.
    const who = (u && (u.username || u.name)) || 'system';
    const meta = { at: new Date().toISOString(), where: 'collect.guard', mode: c.service_stop_mode,
      error: String((e && e.message) || e).slice(0, 300), error_code: (e && e.code) || null };
    let audited = false;
    try { require('./db').audit(who, 'service_stop_check_failed', 'parties', _code, meta); audited = true; } catch (x) { require('./procsafe').note('swallowed_write', x, { where: 'collect.js:284' }); audited = false; }
    if (!audited) { try { require('./auditfail').write({ action: 'collect_guard_read_failed', entity: 'parties', entity_id: _code, username: who, detail: meta }, e); } catch (y) { require('./procsafe').note('swallowed_read', y, { where: 'collect.js:285' }); } }
    return { ok: false, code: 'COLLECT_UNAVAILABLE', status: 409, read_failed: true, cause_code: (e && e.code) || null,
      why: 'التحقق من مديونية العميل مش شغال دلوقتي — كلّم المسؤول المالي.' };
  }
  const me = st.clients.find((x) => String(x.party) === String(partyCode));
  if (!me || !me.suspended) return { ok: true, why: 'OK' };
  const why = String((input && (input.service_stop_override || input.override_reason)) || '').trim().slice(0, 300);
  const who = (u && (u.username || u.name)) || 'system';
  let boss = false;
  try { boss = require('./scope').moneyBoss(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'collect.js:294' }); boss = false; }
  if (boss && why.length >= 5) {
    try { DB().db; require('./db').audit(who, 'service_stop_override', 'parties', partyCode, { overdue: me.overdue, oldest_days: me.oldest_days, reason: why }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'collect.js:296' }); }
    return { ok: true, override: true, why: 'OVERRIDE', client: me };
  }
  if (c.service_stop_mode === 'warn') {
    try { require('./db').audit(who, 'service_stop_warn', 'parties', partyCode, { overdue: me.overdue, oldest_days: me.oldest_days, role: (u && u.role) || null }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'collect.js:300' }); }
    return { ok: true, mode: 'warn', would_block: true, warn: true, why: 'WARN', client: me };   // 2026-12-25 (قرار محمد عبر main): warn للقرار السياسي بس
  }
  const e = new Error('الخدمة موقوفة للعميل ' + me.client + ': متأخر ' + me.overdue.toLocaleString('en-US') + ' من ' + me.oldest_days + ' يوم (الحد ' + c.service_stop_days + ' يوم). ' +
    'حصّل المتأخر أو خُد استثناء بسبب مكتوب من مسؤول مالي.');
  e.status = 400; e.code = 'SERVICE_STOP';
  throw e;
}

function summary(period) {
  const r = rate(period), o = ops(period), s = status();
  return {
    period: r.period, rate: r.rate, invoiced: r.invoiced, collected: r.collected,
    ops: { count: o.totals.count, left: o.totals.left, no_due: o.totals.no_due },
    clients: { outstanding: s.totals.outstanding, overdue: s.totals.overdue, suspended: s.totals.suspended },
    mode: s.mode, days: s.days
  };
}

function saveSettings(body, u) {
  const x = DB();
  const cur = cfg(), next = Object.assign({}, cur);
  if (body.service_stop_mode != null && MODES.includes(String(body.service_stop_mode))) next.service_stop_mode = String(body.service_stop_mode);
  for (const k of ['service_stop_days', 'service_stop_min_amount', 'rate_window_months']) {
    if (body[k] != null && body[k] !== '') { const v = +body[k]; if (Number.isFinite(v) && v >= 0) next[k] = v; }
  }
  x.setSetting('collect', next);
  try { require('./db').audit((u && u.username) || 'system', 'collect_settings', 'settings', 'collect', next); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'collect.js:327' }); }
  return { ok: true, settings: next };
}


// ---------------------------------------------------------------- المسح اليومي
// COLLECT-SWEEP-NEVER-RAN (بند 62): hostinger.js بينادي `require('./collect').start()` من 2026-12-19،
// والدالة دي مكانتش موجودة أصلًا — يعني مسح التحصيل اليومي وقاعدة إيقاف الخدمة (UJ-PAY-01-3)
// عمرهم ما اشتغلوا تلقائيًا. المسح هنا **قراءة وتسجيل بس**: بيحسب حالة كل عميل مستحق، بيسجل
// الموقوفين في audit مرة واحدة في اليوم، وبيحفظ وقت آخر تشغيل. مش بيمنع ولا بيوقف حد بنفسه —
// المنع مسؤولية guard() لما يتنادى، والوضع من الإعدادات collect.service_stop_mode.
const SWEEP_KEY = 'collect_sweep_last_run';
function sweepToday(o) {
  try { const v = require('./cairoday').todayISO(); if (v) return v; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'collect.js:340' }); /* fallback */ }
  return todayStr();
}
function start(opts) {
  const o = opts || {};
  const x = DB();
  const c = cfg();
  const t = String(o.today || sweepToday()).slice(0, 10);
  let last = null;
  try { last = (x.getSettings() || {})[SWEEP_KEY] || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'collect.js:349' }); last = null; }
  if (!o.force && String(last || '').slice(0, 10) === t) {
    return { ran: false, reason: 'already-ran-today', date: t, mode: c.service_stop_mode };
  }
  const au = (a, e, code, d) => { try { const f = (typeof x.audit === 'function') ? x.audit : require('./db').audit; f('system', a, e, code, d); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'collect.js:353' }); } };
  let st;
  try { st = status(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'collect.js:355' });
    const out = { ran: false, reason: 'status-failed', date: t, mode: c.service_stop_mode, error: String((e && e.message) || e) };
    au('collect_sweep_error', 'invoices', null, { date: t, error: out.error });
    return out;
  }
  const suspended = (st.clients || []).filter((r) => r.suspended);
  for (const r of suspended) {
    au(c.service_stop_mode === 'block' ? 'service_stop_sweep' : 'service_stop_warn', 'parties', String(r.party || ''),
      { date: t, mode: c.service_stop_mode, overdue: r.overdue, oldest_days: r.oldest_days, limit_days: c.service_stop_days, why: r.why });
  }
  try { x.setSetting(SWEEP_KEY, t); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'collect.js:365' }); /* لو الإعداد مش متاح المسح يفضل يرجع نتيجته */ }
  au('collect_sweep_run', 'invoices', null, {
    date: t, mode: c.service_stop_mode, clients: (st.clients || []).length, suspended: suspended.length, overdue: st.totals && st.totals.overdue,
  });
  return {
    ran: true, date: t, mode: c.service_stop_mode, days: c.service_stop_days,
    clients: (st.clients || []).length, suspended: suspended.length,
    overdue: (st.totals && st.totals.overdue) || 0,
    rows: suspended.map((r) => ({ party: r.party, client: r.client, overdue: r.overdue, oldest_days: r.oldest_days })),
  };
}

// ---------------------------------------------------------------- المسارات
const READ_ROLES = ['admin', 'executive', 'sales', 'operations', 'accountant', 'data'];
function isReader(u) {
  if (!u) return false;
  if (READ_ROLES.includes(u.role)) return true;
  try { return ['sales_mgr', 'ops_mgr', 'acc_mgr', 'fleet_mgr', 'partner_owner', 'fin_mgr'].includes(require('./roles').fullRole(u)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'collect.js:382' }); return false; }
}
function isMoney(u) { try { return !!u && (u.role === 'admin' || u.role === 'executive' || require('./scope').moneyBoss(u)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'collect.js:384' }); return !!u && (u.role === 'admin' || u.role === 'executive'); } }

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, bad } = ctx;
  if (p[0] !== 'collect') return false;
  if (!isReader(u)) throw forbid('التحصيل للإدارة والأقسام المسؤولة بس');
  const q = url.searchParams;
  const guardFn = (fn) => { try { return fn(); } catch (e) { throw bad(e.message || 'خطأ'); } };
  if (method === 'GET' && p.length === 1) { send(res, 200, summary(q.get('period'))); return true; }
  if (method === 'GET' && p[1] === 'rate') { send(res, 200, rate(q.get('period'))); return true; }
  if (method === 'GET' && p[1] === 'ops') { send(res, 200, ops(q.get('period'), q.get('nodue') === '1')); return true; }
  if (method === 'GET' && p[1] === 'status') { send(res, 200, status(q.get('party') || null)); return true; }
  if (method === 'GET' && p[1] === 'settings') { send(res, 200, { settings: cfg() }); return true; }
  if (method === 'POST' && p[1] === 'settings') { if (!isMoney(u)) throw forbid('حدود إيقاف الخدمة للمالية بس'); const b = await readBody(req);
    // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:٠٨ص): وضع إيقاف الخدمة مفتاح بوابة — paygateauth.canChange (٣ و١٥٩) وإلا ٤٠٣ + تدقيق.
    if (b && b.service_stop_mode != null && !require('./paygateauth').canChange(u)) {
      try { require('./db').audit((u && u.username) || 'system', 'pay_gate_mode_denied', 'settings', 'service_stop_mode', { role: (u && u.role) || null, user_id: Number(u && u.id) || null }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'collect.js:400' }); }
      throw forbid('وضع إيقاف الخدمة لمحمد أو المصرّح له بس (pay_gate_mode_authorized)');
    } send(res, 200, guardFn(() => saveSettings(b, u))); return true; }
  return false;
}


// 2026-12-22 (أمر main): حارس صرف المورد قبل إثبات التسليم — بند ٢ (قرار محمد ١٩ ديسمبر).
// كان متنادي من server.js:968 باسم مش موجود، والـcatch حواليه كان بيعدّيه بصمت (blocked:false).
// الحجب افتراضي، والاستثناء للمسؤول المالي بسبب مكتوب (spay_prepod_override) ومسجّل في التدقيق — نفس نمط guard().
function supplierPayBlock(op) {
  // 2026-12-25 (أمر main): كان catch → {blocked:false} ⇒ الفحص اللي بيقع بيفتح الصرف. الفشل = موقوف.
  try {
    if (!op) return { blocked: false, why: '' };
    if (Number(op._pod || 0) > 0) return { blocked: false, why: '' };
    return { blocked: true, why: 'سداد المورد قبل رفع إثبات التسليم (POD) للنقلة ' + String(op.code || '') + ' ممنوع.' };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'collect.js:416' });
    try { require('./actionlog').log({ action: 'read_failed', entity: 'ledger', entity_id: String((op && op.code) || ''), surface: 'system', note: String((e && e.message) || e).slice(0, 200) }); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'collect.js:417' });}
    return { blocked: true, why: 'تعذّر فحص إثبات التسليم — الصرف موقوف احتياطيًا.', fail_closed: true, error: String((e && e.message) || e).slice(0, 200) };
  }
}
// قرار صرف المورد مع قراءة النقلة: لو القراءة نفسها وقعت ⇒ موقوف (fail-closed)
function supplierPayDecision(lookup) {
  let op = null;
  try { op = typeof lookup === 'function' ? lookup() : lookup; }
  catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'collect.js:425' }); return { blocked: true, why: 'تعذّر قراءة النقلة — الصرف موقوف احتياطيًا.', fail_closed: true, error: String((e && e.message) || e).slice(0, 200) }; }
  return supplierPayBlock(op);
}

// ---- بوابة الائتمان (2026-12-23 · أمر main) ---------------------------------
// الإعداد credit_gate_mode: block (افتراضي) | warn | off.
// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٢ م — «منع فوق الحد»): الافتراضي منع، مش تحذير.
// الائتمان صفر = مفيش بوابة خالص (credit-gate.evaluate بيرجّع مسموح من أول سطر)، فالمنع الافتراضي
// ما بيقفلش العملاء الجداد. القيمة الغلط في الإعداد بترجع للافتراضي (منع) — مش تفتح بالغلط.
function creditMode() {
  let m = 'block';
  try { const s = DB().getSettings() || {}; m = String(s.credit_gate_mode == null ? 'block' : s.credit_gate_mode).trim().toLowerCase(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'collect.js:436' }); m = 'block'; }
  return (m === 'warn' || m === 'block' || m === 'off') ? m : 'block';
}
// الأرقام والسبب — مش بترمي. reason = null يعني مسموح.
function creditCheck(clientCode, order, opts) {
  const CG = require('./credit-gate');
  const ev = CG.evaluate(clientCode, order, opts || {});
  if (!ev) return { reason: null, unknown: true, limit: null, open: null, order: null, after: null, terms: null, warn: false, info: false, note: '' };
  // عميل آجل بأيام متفق عليها: معلومة بس — over بيفضل رقم حقيقي للعرض، بس مش سبب منع ولا تحذير.
  const over = ev.info === true ? false : ev.over === true;
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٦:٢٨م): «أي حالة مفيش سبب ⇒ رفض صريح مش ٢٠٠». البوابة كانت بترجّع
  // over=true وmsg فاضي ⇒ reason='' ⇒ blocked=false ⇒ الطلب بيعدّي فوق الحد من غير أي رسالة.
  // دلوقتي: لو over ومفيش نص، السبب بيتولّد من الأرقام نفسها (حد · مفتوح · طلب · بعده).
  let _why = over ? String(ev.msg || '').trim() : '';
  if (over && !_why) {
    const _n = (v) => (v == null || v === '' || isNaN(+v)) ? '—' : String(Math.round((+v) * 100) / 100);
    _why = 'تجاوز حد الائتمان: الحد ' + _n(ev.limit) + ' · المفتوح ' + _n(ev.open) + ' · الطلب ' + _n(ev.order) + ' · بعده ' + _n(ev.after);
  }
  return { reason: over ? _why : null, unknown: false, limit: ev.limit, open: ev.open, order: ev.order, after: ev.after, terms: ev.terms || null, over: ev.over === true,
    warn: ev.warn === true, info: ev.info === true, note: ev.info === true ? String(ev.msg || '') : '' };
}
// العقد اللي server.js بينادي عليه: blocked + why (نص السبب) + الأرقام.
// why = '' يعني مسموح. blocked مش معناه ممنوع فعلاً — المنع بيتقرر بالوضع (creditMode) في server.js.
//
// ٢٥ ديسمبر ٢٠٢٦ (أمر main — الفرع كان راجع عن برود): الدالة دي عقدها **بوابة الائتمان** زي برود
// (1f53202d · collect.js:371). الفرع استبدلها بفحص «إيقاف الخدمة» (المتأخرات) فبوابة الائتمان بقت
// ميتة على مسار العروض (server.js:1045): أي عميل مش متأخر كان بيرجع CLEAR حتى لو عدّى حده.
// فحص المتأخرات مكانه guard() وstatus() — مش هنا. (الفحص اللي بيثبت ده: test/credit-gate-mode.test.js)
function blockReason(clientCode, order, opts) {
  const c = creditCheck(clientCode, order, opts);
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٦:٢٨م): حارس من غير سبب = حارس مش بيحرس.
  // ملاحظة: `unknown` (مفيش كود عميل أو قراءة فاشلة) **مش** منع هنا — المنع في guard()،
  // وتيست `collect-blockreason` بيثبت ده. اللي اتصلح: over=true ونص السبب فاضي ⇒ سبب من الأرقام.
  return { blocked: !!c.reason, why: c.reason || '', unknown: !!c.unknown, limit: c.limit, open: c.open, order: c.order, after: c.after,
    unknown: !!c.unknown, terms: c.terms, kind: c.info ? 'info' : (c.reason ? 'warn' : null), note: c.note || '' };
}

// 2026-12-25: الغلاف اللي الراوت بيستخدمه — بيحوّل كائن الرفض لخطأ بالحالة الصح (400/409).
function guardOrThrow(partyCode, u, input, statusFn) {
  const r = guard(partyCode, u, input, statusFn);
  if (r && r.ok === false) { const e = new Error(r.why); e.status = r.status || 400; e.code = r.code || 'COLLECT_GUARD'; e.read_failed = !!r.read_failed; e.cause_code = r.cause_code || null; throw e; }
  return r;
}
module.exports = { setDb, dueOf, guardOrThrow, supplierPayDecision, cfg, ensure, rate, ops, status, guard, supplierPayBlock, summary, creditMode, creditCheck, blockReason, saveSettings, route, start, SWEEP_KEY, DEFAULTS, skippedReads, isMissingTable };
