'use strict';
// بند ٤٦٠ — ربط المالك والسائق على نفس الحساب: التحقق من إنهم نفس الشخص (رقم قومي واحد).
// بند ٤٧ — ربط السائق بالمورد في الإسناد: هل مورد السائق هو نفسه مورد الشاحنة؟
// الموديول للقراءة بس: بيقول الحقيقة، مش بيمنع ومش بيكتب على أي سجل.
//   GET /api/assigncheck?driver=DR-1&truck=TR-1   → { identity, supplier }
//   GET /api/assigncheck?driver=DR-1&party=P-10   → { identity }

const ROLE = ['admin', 'executive', 'ops_mgr', 'operations', 'data'];

function txt(v) { return String(v == null ? '' : v).trim(); }
// أرقام عربية → لاتينية، وشيل المسافات والشرط
function digits(v) {
  return txt(v).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9]/g, '');
}
// الرقم القومي الصالح ١٤ رقم. أقل من كده (أو فاضي) = مش معروف، مش «مختلف».
function idState(v) { const d = digits(v); if (d.length !== 14) return { known: false, id: d || null }; return { known: true, id: d }; }

// نفس الشخص؟ known=false يعني مفيش رقم قومي كامل على واحد منهم
function identity(driver, party) {
  const a = idState(driver && driver.national_id), b = idState(party && party.national_id);
  if (!a.known || !b.known) {
    const miss = [];
    if (!a.known) miss.push('السائق');
    if (!b.known) miss.push('الطرف');
    return { same: null, known: false, why: 'مفيش رقم قومي كامل على: ' + miss.join(' و ') };
  }
  return { same: a.id === b.id, known: true, why: a.id === b.id ? 'نفس الرقم القومي' : 'رقمين مختلفين' };
}

// مورد السائق = مورد الشاحنة؟
function supplierMatch(driver, truck) {
  const ds = txt(driver && driver.supplier), ts = txt(truck && truck.supplier);
  if (!ds || !ts) return { same: null, known: false, driver_supplier: ds || null, truck_supplier: ts || null, why: !ds ? 'السائق مش مربوط بمورد' : 'الشاحنة مش مربوطة بمورد' };
  return { same: ds === ts, known: true, driver_supplier: ds, truck_supplier: ts, why: ds === ts ? 'نفس المورد' : 'السائق والشاحنة لموردين مختلفين' };
}

function check(data) {
  const d = data || {};
  const out = { driver: txt(d.driver && d.driver.code) || null };
  if (d.party) out.identity = identity(d.driver, d.party);
  if (d.truck) out.supplier = supplierMatch(d.driver, d.truck);
  return out;
}

let _D = null;
function store() { if (!_D) _D = require('./db'); return _D; }
function row(D, table, code) { try { return D.db.prepare('SELECT * FROM ' + table + ' WHERE code=?').get(code) || null; } catch (e) { return null; } }

async function route(c) {
  const { p, method, u, send, bad } = c;
  if (!p || p[0] !== 'assigncheck') return false;
  if (p[1] || method !== 'GET') return false;
  if (!u) throw bad('سجّل الدخول الأول');
  if (!ROLE.includes(u.role)) throw bad('فحص الإسناد للتشغيل ومسؤول الأسطول');
  const q = (c.req && c.req.url ? c.req.url.split('?')[1] || '' : '');
  const par = new Map(q.split('&').map((x) => x.split('=')).map(([k, v]) => [decodeURIComponent(k || ''), decodeURIComponent(v || '')]));
  const dcode = txt(par.get('driver')), tcode = txt(par.get('truck')), pcode = txt(par.get('party'));
  if (!dcode) throw bad('اكتب كود السائق');
  if (!tcode && !pcode) throw bad('اكتب كود الشاحنة أو كود الطرف');
  const D = store();
  const data = { driver: row(D, 'drivers', dcode) };
  if (!data.driver) throw bad('السائق مش موجود');
  if (tcode) data.truck = row(D, 'trucks', tcode);
  if (pcode) data.party = row(D, 'parties', pcode);
  send(c.res, 200, check(data));
  return true;
}

module.exports = { identity, supplierMatch, check, digits, idState, route, ROLE };
