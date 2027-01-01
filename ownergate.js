'use strict';
// 2026-12-15 (قاعدة محمد، غير قابلة للكسر): ممنوع تسجيل عربية على مالك من غير:
//   ١) تليفون للمالك  ٢) بطاقة الرقم القومي  ٣) اسم الرخصة = اسم البطاقة
// السبب: ورق مارس عمره ٩ شهور — المالك ممكن يكون باع أو توفي أو سافر.
// القاعدة متكودة دايمًا ومختبرة؛ التطبيق (المنع) بيتفعّل بفلاج owner_gate_enforce (افتراضي false).

const D = require('./db');
const ID = require('./identity');

const RULES = {
  owner_missing: { ar: 'لا مالك مسجل على المركبة', en: 'No owner recorded on the truck' },
  owner_phone_missing: { ar: 'لا تليفون للمالك', en: 'Owner phone missing' },
  owner_national_id_missing: { ar: 'لا بطاقة رقم قومي للمالك', en: 'Owner national ID missing' },
  license_name_missing: { ar: 'اسم المالك في الرخصة غير مسجل', en: 'Licence owner name not recorded' },
  license_name_mismatch: { ar: 'اسم الرخصة غير مطابق لاسم البطاقة ولا توكيل', en: 'Licence name does not match the ID name and no power of attorney' }
};

const { flagOn } = require('./flags');
function enforce() {
  try { return flagOn((D.getSettings() || {}).owner_gate_enforce); } catch (e) { return false; }
}

function partyOf(code) {
  const c = String(code || '').trim();
  if (!c) return null;
  try { return D.db.prepare('SELECT code,name,phone,national_id,status,is_archived FROM parties WHERE code=?').get(c) || null; } catch (e) { return null; }
}

const blank = (v) => v == null || String(v).trim() === '';
const POA_OK = (v) => { const s = String(v || '').trim(); return s !== '' && !require('./statuskeys').isPendingPoa(s); };

// فحص صف مركبة (كامل أو سيُكتب) — يرجع كل المخالفات، لا أول واحدة
function checkPayload(row) {
  const r = row || {};
  const p = partyOf(r.supplier) || partyOf(r.owner1) || partyOf(r.owner) || null;
  const v = [];
  if (!p && blank(r.owner_name)) v.push('owner_missing');
  const phone = p && !blank(p.phone) ? p.phone : r.owner_phone;
  if (blank(phone)) v.push('owner_phone_missing');
  if (!p || blank(p.national_id)) v.push('owner_national_id_missing');
  const licName = String(r.license_owner_name || '').trim();
  if (!licName) v.push('license_name_missing');
  else if (p && !blank(p.name) && ID.normText(p.name) !== ID.normText(licName) && !POA_OK(r.poa_state)) v.push('license_name_mismatch');
  const violations = v.map((code) => ({ code: code, ar: RULES[code].ar, en: RULES[code].en }));
  return { ok: violations.length === 0, enforce: enforce(), violations: violations, owner: p ? { code: p.code, name: p.name, phone: p.phone || null, national_id: p.national_id || null } : null, license_owner_name: licName || null, poa_state: r.poa_state || null };
}

function checkTruck(code) {
  let row = null;
  try { row = D.db.prepare('SELECT * FROM trucks WHERE code=?').get(String(code || '')) || null; } catch (e) { row = null; }
  if (!row) return { ok: false, enforce: enforce(), violations: [{ code: 'truck_missing', ar: 'العربية غير موجودة', en: 'Truck not found' }] };
  const out = checkPayload(row);
  out.truck = row.code;
  out.plate = row.head_plate || '';
  // 2026-12-21: warngate — off = نفس السلوك القديم بالحرف.
  const _g = require('./warngate').gate('ownergate', out.ok === false, row.code, { violations: (out.violations || []).map((v) => v.code) });
  if (_g.ok === false) return out;
  return Object.assign({}, out, { mode: _g.mode, would_block: !!_g.would_block, ok: true });
}

// قايمة العربيات المخالفة للقاعدة — للعرض والمراجعة
function violationsList(opts) {
  const A = 'COALESCE(t.is_archived,0)=0' + (opts && opts.include_test ? '' : ' AND CAST(COALESCE(t.is_test,0) AS REAL)=0');
  let rows = [];
  try { rows = D.db.prepare('SELECT t.code, t.head_plate, t.owner1, t.owner_name, t.owner_phone, t.license_owner_name, t.poa_state FROM trucks t WHERE ' + A).all(); } catch (e) { rows = []; }
  const out = [];
  for (const r of rows) {
    const c = checkPayload(r);
    if (!c.ok) out.push({ code: r.code, plate: r.head_plate || '', owner_code: r.owner1 || null, owner_name: (c.owner && c.owner.name) || r.owner_name || '', violations: c.violations });
  }
  return out;
}

module.exports = { enforce, checkPayload, checkTruck, violationsList, RULES };
