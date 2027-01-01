'use strict';
// ============================================================================
// reqsteps.js — طلب النقل الأونلاين في ٣ خطوات (بند 1718 FM-12)
//
//   ١) بيانات الشحنة  ٢) بيانات التواصل  ٣) **إقرار التأمين**
//
// قاعدة محمد: التأمين **إفصاح إجباري، مش شراء إجباري**. العميل لازم يقول:
//   مؤمَّن من العميل أو من الناقل + رقم الوثيقة — أو «بدون تأمين» بإقرار مسؤولية.
// مفيش سعر تأمين ولا قسط في أي رد للعميل — إفصاح بس.
//
// الحالة محفوظة على الخادم (مسودة ٣ خطوات لكل عميل) فالتطبيق يقدر يقفل ويرجع.
// الخطوة ما تتسجلش غير لما تكون سليمة، ورسالة الرفض بتقول الناقص بالحرف.
// ============================================================================
const D = require('./db');

// كود البند: لو محمد طلب تخفيف إقرار التأمين، التعديل في المكان ده + مفتاح الإعداد
// `req_insurance_required` (meta.DEFAULT_SETTINGS). مفيش نسخة تانية من القاعدة في أي ملف.
const RULE_CODE = 'INSURANCE-DECLARATION-REQUIRED-FM12';
function disclosureRequired() {
  try { const st = D.getSettings() || {}; if (st.req_insurance_required === false) return false; } catch (e) { }
  return true;
}
const STEPS = ['shipment', 'contact', 'insurance'];
const LABELS = { shipment: 'بيانات الشحنة', contact: 'بيانات التواصل', insurance: 'إقرار التأمين' };
const INSURED_BY = { client: 'العميل', carrier: 'الناقل', none: 'بدون تأمين' };

function ensure() {
  try {
    D.db.exec("CREATE TABLE IF NOT EXISTS request_steps (party_code TEXT PRIMARY KEY, shipment TEXT, contact TEXT, insurance TEXT, updated_at TEXT)");
  } catch (e) { }
}
const parse = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
function rowOf(partyCode) { ensure(); try { return D.db.prepare('SELECT * FROM request_steps WHERE party_code=?').get(String(partyCode || '')) || null; } catch (e) { return null; } }

// ---------- الفاليديشن ----------
function validateShipment(d) {
  const x = d || {}; const why = [];
  if (!String(x.from_place || '').trim()) why.push('مكان التحميل');
  if (!String(x.to_place || '').trim()) why.push('مكان التسليم');
  const hasQty = Number(x.tons) > 0 || Number(x.pieces) > 0 || Number(x.trucks_needed) > 0;
  if (!hasQty) why.push('الكمية (طن أو عدد أو عدد شاحنات)');
  if (x.pickup_date && !/^\d{4}-\d{2}-\d{2}$/.test(String(x.pickup_date))) why.push('تاريخ التحميل (سنة-شهر-يوم)');
  return { ok: why.length === 0, missing: why, message: why.length ? 'ناقص: ' + why.join(' · ') : '' };
}
function validateContact(d) {
  const x = d || {}; const why = [];
  const name = String(x.contact_name || x.notify_name || '').trim();
  const phone = String(x.contact_phone || x.notify_phone || '').replace(/[^0-9+]/g, '');
  if (!name) why.push('اسم المسؤول');
  if (!phone) why.push('تليفون المسؤول');
  else if (!/^\+?\d{7,15}$/.test(phone)) why.push('تليفون المسؤول (٧–١٥ رقم)');
  return { ok: why.length === 0, missing: why, message: why.length ? 'ناقص: ' + why.join(' · ') : '', name, phone };
}
// الإفصاح إجباري — الشراء مش إجباري
function validateInsurance(d) {
  const x = d || {};
  const by = String(x.by || x.insured_by || '').trim().toLowerCase();
  // INSURANCE-DECLARATION-REQUIRED-FM12: الإفصاح إجباري افتراضيًا — ومفتاح واحد بيخففه لو محمد طلب
  if (!by) {
    if (!disclosureRequired()) return { ok: true, by: null, label: null, policy_no: null, ack: false, required: false, rule: RULE_CODE };
    return { ok: false, code: 'INSURANCE_NOT_DISCLOSED', rule: RULE_CODE, message: 'إقرار التأمين إجباري: قول مؤمَّن من العميل ولا من الناقل ولا بدون تأمين — الإفصاح إجباري، والشراء مش إجباري.' };
  }
  if (!INSURED_BY[by]) return { ok: false, code: 'INSURANCE_UNKNOWN', message: 'جهة التأمين «' + by + '» مش معروفة. المتاح: ' + Object.keys(INSURED_BY).join(' · ') };
  if (by === 'none') {
    if (x.ack !== true && x.acknowledged !== true) return { ok: false, code: 'NO_INSURANCE_ACK_REQUIRED', message: '«بدون تأمين» محتاج إقرار مسؤولية صريح منك (ack).' };
    return { ok: true, by: 'none', label: INSURED_BY.none, policy_no: null, ack: true };
  }
  const pol = String(x.policy_no || x.policy || '').trim();
  if (pol.length < 4) return { ok: false, code: 'POLICY_NO_REQUIRED', message: 'مؤمَّن من ' + INSURED_BY[by] + ' ⇒ رقم الوثيقة مطلوب (٤ حروف/أرقام على الأقل).' };
  return { ok: true, by: by, label: INSURED_BY[by], policy_no: pol, ack: false };
}
const VALIDATORS = { shipment: validateShipment, contact: validateContact, insurance: validateInsurance };

// ---------- الحالة والحفظ ----------
function state(partyCode) {
  const r = rowOf(partyCode);
  const done = {};
  for (const s of STEPS) { const v = r ? parse(r[s]) : null; done[s] = !!(v && v.__ok); }
  const next = STEPS.find((s) => !done[s]) || null;
  return { steps: STEPS.map((s) => ({ key: s, label: LABELS[s], done: done[s] })), done, next_step: next, ready: STEPS.every((s) => done[s]), updated_at: r ? r.updated_at : null };
}
function save(partyCode, step, data) {
  const s = String(step || '').trim();
  if (!STEPS.includes(s)) return { ok: false, code: 'UNKNOWN_STEP', message: 'خطوة «' + s + '» مش معروفة. الخطوات: ' + STEPS.join(' · ') };
  // خطوة التأمين: لو الإفصاح مش إجباري ومفيش إفصاح، بنسجلها «متخطية» عشان ما تعلقش الطلب
  const v = (s === 'insurance' && !data && !disclosureRequired()) ? { ok: true, skipped: true } : VALIDATORS[s](data);
  if (!v.ok) return Object.assign({ ok: false, step: s }, v);
  ensure();
  const payload = JSON.stringify(Object.assign({}, data || {}, { __ok: true, __at: D.now() }, v.skipped ? { __skipped: true } : {}));
  try {
    const r = rowOf(partyCode);
    if (r) D.db.prepare('UPDATE request_steps SET ' + s + '=?, updated_at=? WHERE party_code=?').run(payload, D.now(), String(partyCode));
    else D.db.prepare('INSERT INTO request_steps(party_code,' + s + ',updated_at) VALUES(?,?,?)').run(String(partyCode), payload, D.now());
  } catch (e) { return { ok: false, code: 'SAVE_FAILED', message: 'تعذّر حفظ الخطوة: ' + ((e && e.message) || e) }; }
  return Object.assign({ ok: true, step: s, label: LABELS[s] }, state(partyCode));
}
// التسليم النهائي: كل الخطوات سليمة ⇒ الحمولة جاهزة لمسار إنشاء الطلب الموجود
function submit(partyCode) {
  const st = state(partyCode);
  if (!st.ready) return { ok: false, code: 'STEPS_INCOMPLETE', message: 'فاضل خطوة: ' + (st.next_step ? LABELS[st.next_step] : '—'), state: st };
  const r = rowOf(partyCode);
  const shipment = parse(r.shipment) || {}, contact = parse(r.contact) || {}, insurance = parse(r.insurance) || {};
  const ins = validateInsurance(insurance);
  if (!ins.ok) return { ok: false, code: ins.code, message: ins.message, state: st };
  return {
    ok: true, ready: true, state: st,
    shipment: { from_place: shipment.from_place || null, to_place: shipment.to_place || null, tons: shipment.tons ?? null, pieces: shipment.pieces ?? null, trucks_needed: shipment.trucks_needed ?? null, cargo: shipment.cargo || null, pickup_date: shipment.pickup_date || null },
    contact: { name: contact.contact_name || contact.notify_name || null, phone: contact.contact_phone || contact.notify_phone || null },
    ins_declaration: { by: ins.by, policy_no: ins.policy_no, ack: !!ins.ack },
    next: { method: 'POST', path: '/api/portal/requests' },   // مفيش مسار إنشاء تاني — نفس المسار الموجود
  };
}
// إفصاح التأمين بيتحفظ على الطلب نفسه بعد الإنشاء
function persistOnOffer(code, decl) {
  const v = validateInsurance(decl);
  if (!v.ok) return v;
  // DEF-038 (UJ-ORDER-11، ٣١ ديسمبر ٢٠٢٦): طلب مؤمَّن من غير قيمة بضاعة معلنة كان بيعدّي،
  // والبوليصة بعد كده ملهاش قيمة تتطالب بيها. المؤمَّن (عميل/ناقل) لازم cargo_value > 0 على الطلب.
  if (v.by === 'client' || v.by === 'carrier') {
    let cv = null;
    try { const r = D.db.prepare('SELECT cargo_value FROM offers WHERE code=?').get(String(code)); cv = r ? Number(r.cargo_value) : null; } catch (e) { cv = null; }
    if (!(cv > 0)) return { ok: false, code: 'INSURED_VALUE_REQUIRED', message: 'الطلب مؤمَّن من ' + (v.label || v.by) + ' ⇒ لازم تكتب قيمة البضاعة المعلنة على الطلب قبل الإرسال (البوليصة بتتطالب بالقيمة).' };
  }
  try {
    // ٢٨ ديسمبر ٢٠٢٦ (قرار main): الأعمدة الأربعة بقت في schema.sql — مفيش ALTER عند التشغيل.
    // السبب: السكيما تتصلح لوحدها = انحراف بيبان في الفحص الصارم (g4-GLAUDIT-SCHEMA-STRICT) ومبيتعرفش.
    D.db.prepare('UPDATE offers SET ins_declared_by=?, ins_policy_no=?, ins_no_insurance_ack=?, ins_declared_at=? WHERE code=?')
      .run(v.by, v.policy_no || null, v.ack ? 1 : 0, D.now(), String(code));
  } catch (e) { return { ok: false, code: 'PERSIST_FAILED', message: 'تعذّر تسجيل إقرار التأمين على الطلب: ' + ((e && e.message) || e) }; }
  return { ok: true, by: v.by, policy_no: v.policy_no || null, ack: !!v.ack };
}

module.exports = { RULE_CODE, disclosureRequired, STEPS, LABELS, INSURED_BY, ensure, validateShipment, validateContact, validateInsurance, state, save, submit, persistOnOffer };
