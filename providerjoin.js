'use strict';
// ============================================================================
// providerjoin.js — UJ-VENDOR-01 (DEF-273، ٣١ ديسمبر ٢٠٢٦، أمر main):
//   مزود الخدمة (قطع غيار · سولار · زيوت · كروت · كاوتش · تأمين) يقدر يسجّل من تطبيق الشريك.
//   قبل كده: «لا يُسجَّل شيء» — مفيش نوع عميل محتمل لمزود خدمة ولا مصدر مخصص، فالسوق كانت مقطوعة.
//
// اللي بيعمله: ياخد البيانات، يتحقق منها، ويكتب **عميل محتمل** بنوع «مزود خدمة»
// ومصدر «تطبيق الشريك» عشان المبيعات تتابعه زي أي عميل محتمل — مفيش حساب ولا اعتماد هنا،
// الحساب والاعتماد مسار تاني (onboard.js) وبيبدأ بعد ما المبيعات تتواصل.
//
// حدود متعمّدة: مفيش أسعار ولا التزامات، ومفيش تحويل تلقائي لطرف «مورد» —
// التسجيل ده طلب تواصل، مش اعتماد مورد (وده بند UJ-VENDOR-06 اللي بيتعمل من الإدارة).
// ============================================================================
const D = require('./db');

const SOURCE = 'تطبيق الشريك';
const LEAD_KIND = 'مزود خدمة';
const PHONE = /^\+?\d{7,15}$/;

function specialties() {
  try { const M = require('./meta'); const s = D.getSettings() || {}; const l = (s.lists && s.lists.provider_specialties) || M.FIXED.provider_specialties || []; return Array.isArray(l) ? l.slice() : []; } catch (e) { return []; }
}

function validate(b, list) {
  const body = b || {}; const errs = [];
  const name = String(body.name || '').trim().slice(0, 200);
  const phone = String(body.phone || '').replace(/[\s-]/g, '').slice(0, 20);
  const specialty = String(body.specialty || '').trim();
  const city = String(body.city || '').trim().slice(0, 120);
  const note = String(body.note || '').trim().slice(0, 500);
  const allowed = list || specialties();
  if (name.length < 3) errs.push('اسم المزود مطلوب (٣ حروف على الأقل).');
  if (!PHONE.test(phone)) errs.push('رقم التليفون لازم يكون من ٧ لـ١٥ رقم.');
  if (!specialty) errs.push('اختر تخصص المزود.');
  else if (allowed.length && !allowed.includes(specialty)) errs.push('التخصص مش من القايمة: ' + specialty);
  return { ok: errs.length === 0, errors: errs, clean: { name, phone, specialty, city, note } };
}

// هل نفس الموبايل سجّل خلال ٢٤ ساعة؟ (نفس منطق طلب عرض السعر على الموقع)
function dupOf(phone) {
  try {
    const r = D.db.prepare("SELECT code FROM leads WHERE phone=? AND source=? AND datetime(created_at) > datetime('now','-1 day') ORDER BY id DESC LIMIT 1").get(String(phone), SOURCE);
    return r && r.code ? r.code : null;
  } catch (e) { return null; }
}

function submit(b, who) {
  const v = validate(b);
  if (!v.ok) return v;
  const c = v.clean;
  const dup = dupOf(c.phone);
  const row = {
    name: dup ? '🔁 ' + c.name : c.name, contact: c.name, phone: c.phone,
    stage: 'جديدة', source: SOURCE, lead_kind: LEAD_KIND,
    address: c.city || null,
    notes: ['التخصص: ' + c.specialty, c.note].filter(Boolean).join('\n'),
  };
  if (dup) row.tag = 'مكرر — نفس الموبايل خلال ٢٤ ساعة';
  const code = D.insert('leads', row, who || 'تسجيل مزود خدمة — تطبيق الشريك');
  if (dup) { try { D.db.prepare('UPDATE leads SET is_dup=1, dup_of=? WHERE code=?').run(dup, code); } catch (e) { } }
  try { D.audit(who || 'partner-app', 'provider_join', 'leads', code, { specialty: c.specialty, city: c.city || '', ip: null }); } catch (e) { }
  return { ok: true, code, duplicate_of: dup || null, source: SOURCE, lead_kind: LEAD_KIND };
}

async function route({ req, res, p, method, send, readBody, bad }) {
  if (p[0] !== 'partner' || p[1] !== 'join') return false;
  if (method === 'GET') return send(res, 200, { ok: true, specialties: specialties(), source: SOURCE }), true;
  if (method !== 'POST') return false;
  const body = (await readBody(req)) || {};
  const r = submit(body, 'تسجيل مزود خدمة — تطبيق الشريك');
  if (!r.ok) throw bad(r.errors.join(' · '));
  return send(res, 200, r), true;
}

module.exports = { SOURCE, LEAD_KIND, PHONE, specialties, validate, submit, dupOf, route };
