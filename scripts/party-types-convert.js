'use strict';
// ============================================================================
// scripts/party-types-convert.js — تحويل أنواع الأطراف (PARTY-TYPES-15)
//   قرار محمد ٣١ ديسمبر ٢٠٢٦ (عبر main). قراءة فقط إلا مع --apply --confirm.
//
//   node scripts/party-types-convert.js               تقرير dry-run (الجدول النهائي)
//   node scripts/party-types-convert.js --json        نفس الجدول JSON
//   node scripts/party-types-convert.js --apply --confirm
//
//   قواعد محمد:
//   (أ) عميل: عنده سجل تجاري أو بطاقة ضريبية ⇒ عميل شركة CD، غير كده عميل فرد CS
//       + علامة مراجعة (needs_review=1) لللي بياناته ناقصة.
//   (ب) مورد قطع غيار/سولار/زيوت/كاوتش/كروت ⇒ مزود خدمة SV بتخصصه، غير كده ⇒ وكيل AG.
//   (د) مقاول ⇒ شركة نقل TR.   (هـ) عميل باطن ⇒ عميل شركة (ومفيش نوع «باطن»).
//   بيانات التيست ماتتحولش — بتتعلّم is_test.
//   الأكواد ماتتغيّرش أبدًا (مرجوعة في العروض والقيود).
// ============================================================================
const path = require('node:path');

// الموردون اللي محمد صنّفهم بالاسم (قراءة مباشرة على قاعدة برود)
const EXPLICIT = {
  'SP-004': { type: 'مزود خدمة', specialty: 'قطع غيار' },
  'SP-005': { type: 'مزود خدمة', specialty: 'سولار' },
  'SP-006': { type: 'مزود خدمة', specialty: 'زيوت' },   // زيوت وكاوتش
  'SP-008': { type: 'شركة نقل' },
  'SU-001': { type: 'وكيل' },
  'SU-002': { type: 'وكيل' },
  'SU-003': { type: 'وكيل' },
  'SU-004': { type: 'وكيل' },
};
// بيانات تيست — ماتتحولش، تتعلّم
const TEST_CODES = ['SP-001', 'SP-002', 'SP-003', 'SP-007', 'SP-009', 'SU-QA-1230'];

function isClientType(t) { return /^عميل/.test(String(t || '').trim()); }
function hasDoc(r) { return !!(String(r.commercial_reg || '').trim() || String(r.tax_no || '').trim()); }

// القرار لصف واحد: { to, specialty, review, test, reason } أو null لو مفيش تغيير
function decide(r) {
  const code = String(r.code || '').trim();
  const type = String(r.type || '').trim();
  if (TEST_CODES.indexOf(code) >= 0) return { to: null, test: true, reason: 'بيانات تيست — تتعلّم is_test وماتتحولش' };
  if (EXPLICIT[code]) return { to: EXPLICIT[code].type, specialty: EXPLICIT[code].specialty || null, reason: 'تصنيف محمد بالاسم' };
  if (type === 'مالك فرد') return { to: 'مالك فرد', reason: 'زي ما هو — التصنيف «فرد» من اسم النوع' };
  if (type === 'مقاول') return { to: 'شركة نقل', reason: 'المقاول بيشغّل عربيات ⇒ شركة نقل' };
  if (type === 'وكيل') return { to: 'وكيل', reason: 'الاسم موجود بالفعل' };
  if (type === 'عميل باطن') return { to: 'عميل شركة', reason: 'قرار محمد: «الباطن» صفة للعملية مش نوع — الصف يبقى عميل شركة عادي' };
  if (isClientType(type)) {
    // عميل مباشر · عميل باطن · عميل
    const doc = hasDoc(r);
    return { to: doc ? 'عميل شركة' : 'عميل فرد', review: !doc, reason: doc ? 'عنده سجل تجاري/بطاقة ضريبية' : 'مفيش مستندات ⇒ عميل فرد + مراجعة' };
  }
  if (type === 'مورد' || type === 'بروكر') return { to: 'وكيل', reason: 'مورد/بروكر من غير تصنيف ⇒ وكيل' };
  return { to: null, reason: '⚠ بلا قاعدة' };
}

function load() {
  const D = require(path.join(__dirname, '..', 'db'));
  return D;
}

function plan() {
  const D = load();
  let rows = [];
  try { rows = D.db.prepare("SELECT code,name,type,COALESCE(client_class,'') AS client_class,COALESCE(commercial_reg,'') AS commercial_reg,COALESCE(tax_no,'') AS tax_no FROM parties ORDER BY code").all(); }
  catch (e) { return { error: String((e && e.message) || e) }; }
  const out = [];
  for (const r of rows) {
    const d = decide(r);
    out.push({ code: r.code, name: r.name, from: String(r.type || ''), to: d.to, specialty: d.specialty || null, review: !!d.review, test: !!d.test, reason: d.reason });
  }
  const agg = {};
  for (const x of out) { const k = (x.from || '(فاضي)') + ' → ' + (x.to || (x.test ? 'تيست (يتعلّم)' : 'بدون تغيير')); agg[k] = (agg[k] || 0) + 1; }
  return { total: out.length, aggregate: agg, rows: out };
}

function apply() {
  const D = load();
  const p = plan();
  if (p.error) throw new Error(p.error);
  const upd = D.db.prepare("UPDATE parties SET type=?, provider_specialty=COALESCE(?,provider_specialty), needs_review=COALESCE(?,needs_review) WHERE code=?");
  let n = 0;
  const tx = D.db.transaction(() => {
    for (const x of p.rows) {
      if (x.test) { try { D.db.prepare('UPDATE parties SET is_test=1 WHERE code=?').run(x.code); } catch (e) { /* عمود is_test مش موجود */ } continue; }
      if (!x.to || x.to === x.from) { if (x.review) { try { upd.run(x.from, null, 1, x.code); } catch (e) { /* */ } } continue; }
      upd.run(x.to, x.specialty, x.review ? 1 : null, x.code);
      n++;
    }
  });
  tx();
  return { changed: n, total: p.total };
}

module.exports = { decide, plan, apply, EXPLICIT, TEST_CODES };

if (require.main === module) {
  if (process.argv.includes('--apply')) {
    if (!process.argv.includes('--confirm')) { console.error('مرفوض: التحويل بيغيّر بيانات برود. ضيف --confirm لو محمد وافق على الجدول.'); process.exit(2); }
    console.log(JSON.stringify(apply(), null, 1));
  } else {
    const p = plan();
    if (process.argv.includes('--json')) console.log(JSON.stringify(p, null, 1));
    else {
      if (p.error) { console.error(p.error); process.exit(1); }
      console.log('الجدول النهائي (dry-run) — إجمالي ' + p.total + ' صف');
      for (const k of Object.keys(p.aggregate)) console.log('  ' + k + ': ' + p.aggregate[k]);
      console.log('\nكل صف:');
      for (const x of p.rows) console.log('  ' + x.code + ' · ' + x.name + ' · ' + (x.from || '—') + ' → ' + (x.to || (x.test ? 'تيست' : '—')) + (x.specialty ? ' (' + x.specialty + ')' : '') + (x.review ? ' ⚠مراجعة' : ''));
    }
  }
}
