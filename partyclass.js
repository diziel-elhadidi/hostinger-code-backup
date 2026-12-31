'use strict';
// ============================================================================
// partyclass.js — 2677 PARTY-CLIENT-CLASS-EMPTY (قرار محمد ٢٨ ديسمبر ٢٠٢٦، عبر main)
//   ١) التصنيف إجباري على **أي حساب حقيقي** (عميل · مورد · مالك · شريك · مكتب) من أي مسار إنشاء.
//   ٢) **مش إجباري على العميل المحتمل (lead)** — بيتطلب لما يتحوّل لحساب بس.
//      السبب (بكلامه): فرضه على الفورم التسويقي هيخسّرنا leads.
//   ٣) التصنيف الفاضي الموجود: **مايتملاش بتخمين** — يتعلّم 'unknown' ويتبلّغ، ويمنع أي عملية
//      عليها فلوس (ديبوزيت/فاتورة) لحد ما يتحدد.
// الموديول بيقرا قوايم التصنيف من meta.js وقت التشغيل، مش نسخة تانية من القوايم.
// ============================================================================
const UNKNOWN = 'unknown';

// أنواع الأطراف اللي بتتحسب «حساب حقيقي» — كل واحد ليه حقل تصنيفه في meta
const REAL_TYPES = {
  'عميل مباشر': 'client_class',
  'عميل باطن': 'client_class',
  'مورد': 'supplier_class',
  'مالك': 'owner_class',
  'مالك فرد': 'owner_class',
  'مكتب': 'owner_class',
  'شريك': 'owner_class',
  // PARTY-TYPES-15: الأنواع الجديدة
  'عميل شركة': 'client_class',
  'عميل فرد': 'client_class',
  'عميل باطن': 'client_class',
  'شركة نقل': 'supplier_class',
  'وكيل': 'supplier_class',
  'مزود خدمة': 'supplier_class',
};
// أنواع مش حسابات: العميل المحتمل والمسجّل لسه ماوصلش لحساب
const NOT_ACCOUNT = ['عميل محتمل', 'lead', 'تسجيل', ''];

function _meta() { try { return require('./meta'); } catch (e) { return {}; } }
function _lists() {
  const M = _meta() || {};
  const g = (k, d) => (Array.isArray(M[k]) && M[k].length ? M[k] : d);
  return {
    client: g('client_classes', ['فرد', 'شركة']),
    supplier: g('supplier_classes', ['عام', 'فرد', 'خدمة']),
    owner: g('owner_classes', ['فرد', 'شركة', 'مكتب']),
  };
}
function fieldFor(type) { return REAL_TYPES[String(type || '').trim()] || null; }
function isAccount(type) { return !!fieldFor(type); }

// التصنيف المسجّل على الصف (أي حقل من حقول التصنيف) — أو 'unknown'
function of(row) {
  if (!row) return UNKNOWN;
  const f = fieldFor(row.type);
  const raw = String((f && row[f]) || row.client_class || row.supplier_class || row.owner_class || '').trim();
  if (!raw) return UNKNOWN;
  if (raw.toLowerCase() === UNKNOWN) return UNKNOWN;
  return raw;
}
function isKnown(row) { return of(row) !== UNKNOWN; }
function validFor(type, value) {
  const f = fieldFor(type); if (!f) return false;
  const L = _lists();
  const list = f === 'client_class' ? L.client : f === 'supplier_class' ? L.supplier : L.owner;
  return list.indexOf(String(value || '').trim()) >= 0;
}

// بوّابة الإنشاء: الحساب الحقيقي لازم ييجي بتصنيفه. العميل المحتمل بيعدي.
function checkCreate(obj) {
  const o = obj || {};
  const type = String(o.type || '').trim();
  if (NOT_ACCOUNT.indexOf(type) >= 0 || !isAccount(type)) return { ok: true, required: false };
  const f = fieldFor(type);
  // النوع اللي اسمه بيحدد التصنيف (عميل شركة/عميل فرد/مالك فرد/مزود خدمة) مايتسألش تاني
  const imp = require('./partytypes').implied(type);
  if (imp && imp[0] === f && !String(o[f] || '').trim()) o[f] = imp[1];
  const v = String(o[f] || '').trim();
  if (!v) {
    const e = new Error('تصنيف الطرف إجباري: اختر ' + (f === 'client_class' ? 'فرد أو شركة' : f === 'supplier_class' ? 'عام أو فرد أو خدمة' : 'فرد أو شركة أو مكتب') + ' قبل إنشاء الحساب.');
    e.status = 400; e.code = 'PARTY_CLASS_REQUIRED'; e.field = f; e.type = type;
    throw e;
  }
  if (!validFor(type, v)) {
    const e = new Error('تصنيف غير معروف («' + v + '») لنوع «' + type + '» — اختر من القايمة.');
    e.status = 400; e.code = 'PARTY_CLASS_INVALID'; e.field = f; e.type = type;
    throw e;
  }
  return { ok: true, required: true, field: f, value: v };
}

// التحويل من عميل محتمل لحساب: هنا التصنيف بقى إجباري
function checkConversion(obj) { return checkCreate(obj); }

// أي عملية عليها فلوس على طرف تصنيفه مش معروف = ممنوعة (بنسجّل السبب ومش بنخمّن)
function moneyBlock(row) {
  if (!row) return { ok: false, reason: 'PARTY_NOT_FOUND', message: 'الطرف غير موجود.' };
  if (!isAccount(row.type)) return { ok: true };
  if (isKnown(row)) return { ok: true };
  return {
    ok: false, reason: 'PARTY_CLASS_UNKNOWN',
    message: 'تصنيف الطرف «' + (row.name || row.code || '') + '» غير محدد (unknown) — حدّده الأول قبل أي عملية عليها فلوس (ديبوزيت/فاتورة).',
  };
}

// تقرير: مين الحسابات الحقيقية اللي تصنيفها فاضي (للإدارة)
function report(db) {
  const out = { total_accounts: 0, unknown: 0, unmarked: 0, by_type: {}, rows: [] };
  let rows = [];
  try { rows = db.prepare('SELECT * FROM parties').all(); } catch (e) { return out; }
  for (const r of rows) {
    if (!isAccount(r.type)) continue;
    out.total_accounts++;
    const t = String(r.type || '');
    out.by_type[t] = out.by_type[t] || { total: 0, unknown: 0 };
    out.by_type[t].total++;
    if (!isKnown(r)) {
      out.unknown++; out.by_type[t].unknown++;
      const _raw = String(r[fieldFor(t)] || '').trim();
      if (!_raw) out.unmarked++;   // فاضي تمامًا (لسه ماتعلّمش) — مقابل 'unknown' المتعلّم
      out.rows.push({ code: r.code, name: r.name || '', type: t, field: fieldFor(t), marked: _raw.toLowerCase() === UNKNOWN });
    }
  }
  return out;
}

// تعلّم اللي فاضي 'unknown' — مش تخمين، ومش بيمس أي عميل محتمل ولا أي تصنيف موجود
function markUnknown(db, actor) {
  const rep = report(db);
  const f = {};
  let n = 0;
  for (const r of rep.rows) {
    const field = r.field || 'client_class';
    try { db.prepare('UPDATE parties SET "' + field + '"=? WHERE code=?').run(UNKNOWN, r.code); n++; f[field] = (f[field] || 0) + 1; } catch (e) { }
  }
  try { if (n && actor) db.prepare("INSERT INTO audit(user,action,entity,code,detail,at) VALUES(?,?,?,?,?,?)").run(String(actor), 'party_class_marked_unknown', 'parties', '', JSON.stringify({ count: n, by_field: f }), new Date().toISOString()); } catch (e) { }
  return { marked: n, by_field: f };
}

module.exports = { UNKNOWN, REAL_TYPES, fieldFor, isAccount, of, isKnown, validFor, checkCreate, checkConversion, moneyBlock, report, markUnknown };
