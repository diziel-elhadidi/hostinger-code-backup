'use strict';
// ============================================================================
// fuelprice.js — سعر السولار على النقلة (٣١ ديسمبر ٢٠٢٦، قرار main)
//
//   • إعداد واحد رسمي: `fuel_price` (جنيه/لتر) + `fuel_price_effective` (تاريخ السريان).
//     كل تغيير بيتسجل في `fuel_price_history` (قيمة · سريان من · مين · امتى) وفي التدقيق
//     بالقيمة القديمة والجديدة.
//   • النقلة بتاخد **snapshot** وقت إنشائها (`operations.fuel_price_at_trip`) — مش قراءة حيّة.
//     تغيير الإعداد بعد كده مابيغيّرش أي نقلة قديمة.
//   • النقلة القديمة (اتعملت قبل ما الإعداد يوجد): الحقل بيفضل **فاضي** ومصدره «مش معروف».
//     ممنوع نعبّيه بسعر حديث — ده رقم غلط على نقلة قديمة.
//   • التسعير بيقرا من النقلة؛ لو فاضي بيرجع للإعداد الساري **وبيسجّل** إنه استخدم الافتراضي.
// ============================================================================
const D = require('./db');

const WRITE_ROLES = ['admin', 'accountant', 'fin_mgr'];
const READ_ROLES = WRITE_ROLES.concat(['executive', 'ops_mgr', 'sales_mgr']);
const S_PRICE = 'fuel_price';
const S_EFF = 'fuel_price_effective';
const S_HIST = 'fuel_price_history';

let _ready = false;
function ensure() {
  if (_ready) return;
  _ready = true;
  try {
    const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
    if (cols.length && cols.indexOf('fuel_price_at_trip') < 0) D.db.exec('ALTER TABLE operations ADD COLUMN fuel_price_at_trip REAL');
    if (cols.length && cols.indexOf('fuel_price_source') < 0) D.db.exec('ALTER TABLE operations ADD COLUMN fuel_price_source TEXT');
  } catch (e) { }
}

const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s]/g, '')); return Number.isFinite(n) ? n : null; };
const day = (v) => String(v || '').slice(0, 10);
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));

function settings() { try { return D.getSettings() || {}; } catch (e) { return {}; } }
function history() {
  const raw = settings()[S_HIST];
  let a = [];
  try { a = typeof raw === 'string' ? JSON.parse(raw) : (raw || []); } catch (e) { a = []; }
  if (!Array.isArray(a)) a = [];
  return a.filter((x) => x && num(x.price) != null && isDay(x.from)).sort((x, y) => String(x.from).localeCompare(String(y.from)));
}
function current() {
  ensure();
  const S = settings();
  const h = history();
  const last = h.length ? h[h.length - 1] : null;
  return {
    price: last ? num(last.price) : num(S[S_PRICE]),
    effective: last ? last.from : (isDay(S[S_EFF]) ? S[S_EFF] : null),
    history: h,
  };
}
// السعر الساري في تاريخ معيّن — آخر سعر سريانه ≤ التاريخ
function forDate(d) {
  const want = day(d); if (!isDay(want)) return null;
  const h = history().filter((x) => String(x.from) <= want);
  if (!h.length) return null;
  const last = h[h.length - 1];
  return { price: num(last.price), effective: last.from, source: 'setting' };
}
// تغيير الإعداد — قيمة + تاريخ سريان، مع تدقيق بالقيمة القديمة والجديدة
function set(body, user) {
  ensure();
  const b = body || {};
  const price = num(b.price);
  if (!(price > 0)) { const e = new Error('سعر السولار لازم يكون رقم أكبر من صفر (جنيه/لتر)'); e.status = 400; throw e; }
  const eff = day(b.effective || D.now());
  if (!isDay(eff)) { const e = new Error('تاريخ السريان لازم يكون YYYY-MM-DD'); e.status = 400; throw e; }
  const before = current();
  const by = (user && (user.username || user.name)) || 'system';
  const at = D.now();
  const h = history().filter((x) => String(x.from) !== eff).concat([{ price: price, from: eff, by: by, at: at, reason: String(b.reason || '').slice(0, 200) }])
    .sort((x, y) => String(x.from).localeCompare(String(y.from)));
  D.setSetting(S_PRICE, price);
  D.setSetting(S_EFF, eff);
  D.setSetting(S_HIST, JSON.stringify(h));
  D.bump();
  try { D.audit(by, 'set_fuel_price', 'settings', 'fuel_price', { before: { price: before.price, effective: before.effective }, after: { price: price, effective: eff }, reason: b.reason || null }); } catch (e) { }
  try { require('./actionlog').log({ action: 'set_fuel_price', entity: 'settings', entity_id: 'fuel_price', by, detail: { before: before.price, after: price, effective: eff } }); } catch (e) { }
  return { price: price, effective: eff, history: h };
}

// الـsnapshot: بيتحسب مرة واحدة ويتحفظ على النقلة
function snapshotFor(opCode) {
  ensure();
  const code = String(opCode || '');
  const o = (() => { try { return D.db.prepare('SELECT code, created_at, status, fuel_price_at_trip, fuel_price_source FROM operations WHERE code=?').get(code) || null; } catch (e) { return null; } })();
  if (!o) return { found: false };
  if (o.fuel_price_at_trip != null && String(o.fuel_price_at_trip) !== '') {
    return { found: true, price: num(o.fuel_price_at_trip), source: o.fuel_price_source || 'trip' };
  }
  const created = day(o.created_at || '');
  const at = created && isDay(created) ? forDate(created) : null;
  if (!at) {
    // ٣١ ديسمبر ٢٠٢٦: نقلة قديمة أو مفيش سعر ساري وقت إنشائها ⇒ الحقل يفضل فاضي ونسجّل «مش معروف».
    //   ممنوع نكتب سعر حديث على نقلة قديمة.
    try { D.db.prepare("UPDATE operations SET fuel_price_source='unknown' WHERE code=? AND (fuel_price_source IS NULL OR fuel_price_source='')").run(code); } catch (e) { }
    return { found: true, price: null, source: 'unknown' };
  }
  D.db.prepare("UPDATE operations SET fuel_price_at_trip=?, fuel_price_source='snapshot' WHERE code=? AND (fuel_price_at_trip IS NULL OR fuel_price_at_trip='')").run(at.price, code);
  try { D.audit('system', 'fuel_price_snapshot', 'operations', code, { price: at.price, effective: at.effective, created_at: created }); } catch (e) { }
  return { found: true, price: at.price, source: 'snapshot' };
}

// التسعير بيقرا من هنا: النقلة أولاً، وبعدها الإعداد الساري مع تسجيل إنه افتراضي
function priceFor(opCode) {
  const s = snapshotFor(opCode);
  if (!s.found) return { price: null, source: 'not_found' };
  if (s.price != null) return { price: s.price, source: s.source };
  const cur = current();
  if (cur.price != null) {
    try { D.audit('system', 'fuel_price_default_used', 'operations', String(opCode), { price: cur.price, effective: cur.effective, why: 'fuel_price_at_trip فاضي' }); } catch (e) { }
    return { price: cur.price, source: 'default' };
  }
  return { price: null, source: 'unknown' };
}

// تعديل سعر النقلة بيد الإدارة/المالية — وكل تعديل على نقلة مقفولة بيتسجل
function setTripPrice(opCode, body, user) {
  ensure();
  const code = String(opCode || '');
  const o = (() => { try { return D.db.prepare('SELECT code, status, settled, fuel_price_at_trip FROM operations WHERE code=?').get(code) || null; } catch (e) { return null; } })();
  if (!o) { const e = new Error('النقلة ' + code + ' مش موجودة'); e.status = 404; throw e; }
  const price = num((body || {}).price);
  if (!(price > 0)) { const e = new Error('سعر السولار على النقلة لازم يكون رقم أكبر من صفر'); e.status = 400; throw e; }
  const closed = ['تم التسليم', 'مقفلة مالياً'].indexOf(String(o.status || '')) >= 0 || String(o.settled || '') === 'نعم';
  const by = (user && (user.username || user.name)) || 'system';
  D.db.prepare("UPDATE operations SET fuel_price_at_trip=?, fuel_price_source='manual' WHERE code=?").run(price, code);
  D.bump();
  try { D.audit(by, closed ? 'fuel_price_trip_change_closed' : 'fuel_price_trip_change', 'operations', code, { before: o.fuel_price_at_trip, after: price, closed: closed }); } catch (e) { }
  return { code: code, price: price, source: 'manual', closed: closed };
}

async function route({ req, res, p, method, u, send, readBody, forbid, bad, nf }) {
  if (p[0] !== 'fuel-price') return false;
  ensure();
  if (!u) throw forbid('سجّل الدخول');
  if (method === 'GET' && !p[1]) {
    if (!READ_ROLES.includes(u.role)) throw forbid('سعر السولار للموظفين');
    return send(res, 200, current()), true;
  }
  if ((method === 'PUT' || method === 'POST') && !p[1]) {
    // ٣١ ديسمبر ٢٠٢٦: تغيير السعر الرسمي للإدارة/المالية بس
    if (!WRITE_ROLES.includes(u.role)) throw forbid('تعديل سعر السولار للإدارة/المالية بس');
    const b = await readBody(req);
    return send(res, 200, set(b, u)), true;
  }
  if (p[1] === 'trip' && p[2]) {
    const code = String(p[2]);
    if (method === 'GET') {
      if (!READ_ROLES.includes(u.role)) throw forbid('سعر السولار للموظفين');
      return send(res, 200, Object.assign({ code: code }, priceFor(code), { effective: current().effective })), true;
    }
    if (!WRITE_ROLES.includes(u.role)) throw forbid('تعديل سعر السولار على النقلة للإدارة/المالية بس');
    const b = await readBody(req);
    return send(res, 200, setTripPrice(code, b, u)), true;
  }
  throw bad('طريقة غير مدعومة');
}

module.exports = { ensure, current, forDate, set, snapshotFor, priceFor, setTripPrice, route, WRITE_ROLES, READ_ROLES };
