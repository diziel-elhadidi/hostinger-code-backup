'use strict';
// ============================================================================
// docchain.js — UJ-PAY-04-2: سجل مسؤولية المستند في الطريق (مين استلم وامتى).
//
// المشكلة اللي بيحلها: البوليصة الأصلية بتسيب مكتب ديزل وتمشي مع السواق وتوصل للعميل،
// ومفيش في النظام سجل مين شايلها في كل لحظة — فلما تيجي مطالبة أو نزاع، مفيش دليل مسؤولية.
//
// القاعدة: سلسلة تسليمات لكل (نقلة · نوع مستند). كل تسليم صف: من مين · لمين · امتى · ملاحظة.
// التسليم الجديد لازم يبدأ من **الحائز الحالي** (آخر تسليم) — عشان السلسلة ماتتقطعش.
// مفيش حذف: التسليم الغلط بيتصحح بتسليم عكسي بملاحظة.
//
// الدوال النقية هي المصدر الوحيد: holderOf / append / chainOk.
//
//   GET  /api/doc-chain?operation=OP-…&kind=bol   { holder, rows[] }
//   POST /api/doc-chain                            { operation, kind, to, at, note }
// ============================================================================
const HOLDERS = { office: 'مكتب ديزل', driver: 'السواق', client: 'العميل', carrier: 'الجهة المشغّلة', courier: 'الكوريير' };
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;

const norm = (rows) => (rows || []).filter((r) => String(r.voided || '') !== '1' && !r.voided_at)
  .slice().sort((a, b) => (String(a.at || '') < String(b.at || '') ? -1 : String(a.at || '') > String(b.at || '') ? 1 : N(a.id) - N(b.id)));

// الحائز الحالي: آخر تسليم، وإلا الحائز الابتدائي (المكتب)
function holderOf(rows, initial) {
  const rs = norm(rows);
  return rs.length ? String(rs[rs.length - 1].to || '') : String(initial || 'office');
}

// التحقق من تسليم جديد: لازم يبدأ من الحائز الحالي، ومالوش نفس الوجهة، وفيه وقت
function validate(rows, input, initial) {
  const b = input || {};
  const cur = holderOf(rows, initial);
  const to = String(b.to || '').trim();
  if (!HOLDERS[to]) return { ok: false, msg: 'الحائز «' + (to || '(فاضي)') + '» غير معروف — القايمة: ' + Object.keys(HOLDERS).join(' · ') };
  if (to === cur) return { ok: false, msg: 'المستند مع ' + HOLDERS[cur] + ' بالفعل — مفيش تسليم لنفس الحائز' };
  if (!String(b.at || '').trim()) return { ok: false, msg: 'وقت التسليم مطلوب' };
  return { ok: true, value: { from: cur, to, at: String(b.at).trim(), note: String(b.note || '').trim() || null } };
}

// فحص سلامة السلسلة: كل تسليم لازم يبدأ من اللي قبله، وأول تسليم يبدأ من الحائز الابتدائي
function chainOk(rows, initial) {
  const rs = norm(rows);
  let cur = String(initial || 'office');
  const gaps = [];
  for (const r of rs) {
    if (String(r.from || '') !== cur) gaps.push({ at: r.at || null, expected_from: cur, got_from: r.from || null });
    cur = String(r.to || '');
  }
  return { ok: gaps.length === 0, holder: cur, gaps };
}

module.exports = { HOLDERS, holderOf, validate, chainOk };
