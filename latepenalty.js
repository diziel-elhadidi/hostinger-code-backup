'use strict';
// latepenalty.js — UJ-LOAD-35: غرامة التأخير.
//   قبل كده: نص العقد بيقول «جزاء التأخير ٠.٥٪ من النولون عن كل يوم وبحد أقصى ١٠٪» (bol.js:553) —
//   ومفيش أي حساب وراه. الموجود كان نسب تأخير السداد (portal.js) ونص العطلة (pricing.js)، وده حاجة تانية.
//   هنا الحساب الفعلي: الميعاد المتفق عليه مع العميل (`offers.deliver_by`) مقابل التسليم الفعلي
//   (`operations.delivery_date`)، بفترة سماح، ونسبة لكل يوم، وسقف من النولون — قراءة بس.
//
// قرار المالك 54765421 (sysdec.js): ٠.٥٪ من النولون لكل يوم، بسقف ١٠٪، وفترة سماح ٤ ساعات بعد نهاية
// الوقت المجاني المتفق عليه، والقوى القاهرة الموثّقة في العملية بتوقف العد. النِسب من الإعدادات
// (`settings.late_delivery`) والافتراضي من القرار — عشان تتغير من غير كود.
const D = require('./db');

// ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد): مفيش احتياطي مخفي في الكود. الافتراضي بيتزرع مرة واحدة من
//   meta.DEFAULT_SETTINGS.late_delivery، وبعد كده الإعداد الناقص = رفض صريح.
//   الوحدة هنا **نسبة مئوية** (٠٫٥ = ٠٫٥٪) مش كسر — عكس باقي نسب النظام.
const DEF = () => { try { const d = require('./meta').DEFAULT_SETTINGS || {}; return d.late_delivery || null; } catch (e) { return null; } };
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const round2 = (n) => Math.round((num(n) + Number.EPSILON) * 100) / 100;

function cfg() {
  let s = null;
  try { s = (D.getSettings() || {}).late_delivery || null; } catch (e) { s = null; }
  const d = DEF();
  if (!s || typeof s !== 'object' || !Object.keys(s).length) {
    const e = new Error('إعدادات جزاء التأخير مش مسجّلة — سجّل settings.late_delivery (pct_per_day · cap_pct · grace_hours) الأول');
    e.code = 'LATE_DELIVERY_NOT_SET'; throw e;
  }
  if (!d) { const e = new Error('بذرة جزاء التأخير مش موجودة في meta.DEFAULT_SETTINGS'); e.code = 'LATE_DELIVERY_NO_SEED'; throw e; }
  const pick = (k) => { const v = Number(s[k]); return Number.isFinite(v) && v >= 0 ? v : Number(d[k]); };
  const out = { pct_per_day: pick('pct_per_day'), cap_pct: pick('cap_pct'), grace_hours: pick('grace_hours') };
  if (!Object.values(out).every((x) => Number.isFinite(x) && x >= 0)) { const e = new Error('إعدادات جزاء التأخير غير صالحة'); e.code = 'LATE_DELIVERY_INVALID'; throw e; }
  return out;
}

// الساعات بين ميعادين — ISO أو YYYY-MM-DD (اليوم ينتهي ٢٣:٥٩)
function hoursBetween(a, b) {
  const pa = Date.parse(String(a || '').length === 10 ? a + 'T23:59:00Z' : a);
  const pb = Date.parse(String(b || '').length === 10 ? b + 'T23:59:00Z' : b);
  if (!Number.isFinite(pa) || !Number.isFinite(pb)) return null;
  return (pb - pa) / 3600000;
}

// calc({promised, actual, freight, waived, force_majeure}) — دالة نقية، بتتست لوحدها
function calc(input, options) {
  const o = input || {}, c = Object.assign(cfg(), options || {});
  const promised = String(o.promised || '').slice(0, 10) || null;
  const actual = String(o.actual || '').slice(0, 10) || null;
  const freight = round2(o.freight);
  const base = { promised, actual, freight, pct_per_day: c.pct_per_day, cap_pct: c.cap_pct, grace_hours: c.grace_hours };
  if (o.waived) return Object.assign(base, { late: false, late_hours: 0, late_days: 0, pct: 0, amount: 0, capped: false, why: 'WAIVED' });
  if (o.force_majeure) return Object.assign(base, { late: false, late_hours: 0, late_days: 0, pct: 0, amount: 0, capped: false, why: 'FORCE_MAJEURE' });
  if (!promised || !actual) return Object.assign(base, { late: false, late_hours: null, late_days: 0, pct: 0, amount: 0, capped: false, why: !promised ? 'NO_PROMISE' : 'NOT_DELIVERED' });
  const h = hoursBetween(promised, actual);
  if (h == null) return Object.assign(base, { late: false, late_hours: null, late_days: 0, pct: 0, amount: 0, capped: false, why: 'BAD_DATE' });
  const over = h - c.grace_hours;
  if (over <= 0) return Object.assign(base, { late: false, late_hours: round2(h), late_days: 0, pct: 0, amount: 0, capped: false, why: 'IN_GRACE' });
  const days = Math.ceil(over / 24);   // كل يوم تأخير أو جزء منه = يوم
  const rawPct = days * c.pct_per_day;
  const pct = Math.min(rawPct, c.cap_pct);
  return Object.assign(base, { late: true, late_hours: round2(h), late_days: days, pct: round2(pct), amount: round2(freight * pct / 100), capped: rawPct > c.cap_pct, why: 'LATE' });
}

// الصفوف من الداتابيز: كل نقلة متسلمة في الفترة، مع ميعاد العميل من العرض
function list(from, to) {
  const q = (sql, ...a) => { try { return D.db.prepare(sql).all(...a); } catch (e) { return []; } };
  const ops = q("SELECT code, offer, truck, start_date, delivery_date, status, c_rate, qty_plan, tons, agreed_price, waiver_signed, waiver_approved_by, det_note, notes FROM operations WHERE COALESCE(delivery_date,'')<>''");   // client_price محسوب في compute مش عمود في الجدول — النولون من c_rate × الكمية
  const offers = new Map();
  for (const o of q('SELECT code, deliver_by, trip_days, client FROM offers')) offers.set(String(o.code), o);
  const clients = new Map();
  for (const p of q('SELECT code, name FROM parties')) clients.set(String(p.code), p.name);
  const rows = [];
  for (const op of ops) {
    const d = String(op.delivery_date || '').slice(0, 10);
    if (from && d < from) continue;
    if (to && d > to) continue;
    const of = offers.get(String(op.offer || ''));
    const promised = (of && of.deliver_by) ? String(of.deliver_by).slice(0, 10) : null;
    const freight = round2(num(op.c_rate) * (num(op.tons) || num(op.qty_plan))) || num(op.agreed_price);
    const waived = !!(op.waiver_signed || op.waiver_approved_by);
    const fm = /قوى قاهرة|قوة قاهرة|force majeure/i.test(String(op.det_note || '') + ' ' + String(op.notes || ''));
    const r = calc({ promised, actual: d, freight, waived, force_majeure: fm });
    const cli = (of && of.client) ? String(of.client) : null;
    rows.push(Object.assign({ code: op.code, client: cli, client_name: clients.get(String(cli || '')) || '', truck: op.truck || null, status: op.status || '' }, r));
  }
  rows.sort((a, b) => (b.amount - a.amount) || String(b.actual).localeCompare(String(a.actual)));
  const late = rows.filter((r) => r.late);
  return {
    from: from || null, to: to || null, config: cfg(),
    rows, late_count: late.length,
    totals: { ops: rows.length, late: late.length, penalty: round2(late.reduce((s, r) => s + r.amount, 0)), capped: late.filter((r) => r.capped).length },
  };
}

function monthBounds(month) {
  const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : new Date().toISOString().slice(0, 7);
  const d = new Date(Date.parse(m + '-01T00:00:00Z')); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0);
  return { from: m + '-01', to: d.toISOString().slice(0, 10), month: m };
}

async function route({ res, p, method, u, send, forbid, nf, url }) {
  if (!p || p[0] !== 'reports' || p[1] !== 'late-penalty') return false;
  const SEE = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr', 'fin_mgr', 'reports', 'data'];
  if (!u || !SEE.includes(u.role)) throw forbid('تقرير غرامة التأخير للمكتب والحسابات والإدارة');
  if (method !== 'GET') throw nf();
  let q = {}; try { q = Object.fromEntries(new URL(String(url || ''), 'http://x').searchParams); } catch (e) { q = {}; }
  const b = (q.from || q.to) ? { from: String(q.from || '1970-01-01').slice(0, 10), to: String(q.to || '2999-12-31').slice(0, 10), month: null } : monthBounds(q.month);
  // C-UJ-LOAD-35: خطأ إعدادات الغرامة (مش مسجّلة/غير صالحة) يرجع ٤٠٩ برسالته — مش «خطأ داخلي» ٥٠٠ من غير سبب.
  let data;
  try { data = list(b.from, b.to); }
  catch (e) { if (e && /^LATE_DELIVERY_/.test(String(e.code || ''))) return send(res, 409, { error: e.message, code: e.code }), true; throw e; }
  return send(res, 200, Object.assign({ month: b.month }, data)), true;
}

module.exports = { calc, list, route, cfg, monthBounds, hoursBetween, DEF };
