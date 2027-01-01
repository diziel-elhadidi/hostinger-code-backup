'use strict';
/* ============================================================================
   idverify.js — التحقق من هوية الحساب: الفيش الجنائي والسجل التجاري (UJ-VR-07)
   2026-12-21.

   الفكرة: المستندات اللي بتثبت «مين ده» مش واحدة لكل الأنواع:
     • فرد (عميل/مورد فرد/سواق)  → بطاقة الرقم القومي، والسواق كمان فيش جنائي.
     • شركة (عميل شركة/مورد عام/مزود خدمة/وكيل) → السجل التجاري والبطاقة الضريبية.
   قبل كده القوايم كانت متكررة في أكتر من مكان، والفيش كان اختياري على السواق من غير أي بوابة.
   الملف ده المصدر الواحد للقايمة ولحالة كل حساب.

   البوابة (id_verify_enforce) مقفولة افتراضيًا زي باقي بوابات المستندات: مقفولة = الحالة تتعرض
   والناقص يبان بالاسم من غير ما تقفل شغل قايم؛ ومفتوحة = مفيش تفعيل لحساب ناقص مستنداته.
   ============================================================================ */
const D = require('./db');

// نفس تطبيع documents.js: «ال» التعريف وأشكال الألف والياء والتاء المربوطة ما تفرقش في اسم المستند
const norm = (v) => String(v == null ? '' : v).trim().toLowerCase()
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u0640]/g, '').replace(/\s+/g, ' ')
  .replace(/(^|\s)ال/g, '$1')   // «ال» التعريف من أول كل كلمة — «السجل التجاري» = «سجل تجاري»
  .trim();

const NID = 'بطاقة الرقم القومي';
const CR = 'السجل التجاري';
const TAX = 'البطاقة الضريبية';
const FISH = 'فيش جنائي';

// القايمة لكل نوع حساب. client_class/supplier_class بيفرّقوا الفرد عن الشركة.
function requirements(kind, cls) {
  const k = String(kind || '');
  const c = String(cls || '');
  // قرار محمد ٣١ ديسمبر ٢٠٢٦ (تليجرام 319420724): «وافق وفيه تحقيق شخصية زودو» — بوابة أول طلب
  //   بتطلب **تلاتة** للشركة: السجل التجاري + البطاقة الضريبية + تحقيق الشخصية (بطاقة الرقم القومي).
  //   الفرد زي ما هو (بطاقة الرقم القومي = تحقيق الشخصية أصلًا).
  if (k === 'client') return c === 'فرد' ? [NID] : [CR, TAX, NID];
  if (k === 'supplier') return c === 'فرد' ? [NID] : [CR, TAX];
  if (k === 'agent') return [CR, TAX];
  if (k === 'driver') return [NID, FISH];
  if (k === 'staff') return [NID];
  return [];
}

// المستندات المتاحة: من طلب التسجيل (signup_docs) أو من مرفقات السجل بعد التفعيل (attachments)
function docsFromSignup(signupId) {
  try { return D.db.prepare('SELECT title AS kind, status FROM signup_docs WHERE signup_id=?').all(Number(signupId) || 0); } catch (e) { return []; }
}
function docsFromEntity(entity, code) {
  try { return D.db.prepare('SELECT kind, review AS status FROM attachments WHERE entity=? AND ref_code=?').all(String(entity || ''), String(code || '')); } catch (e) { return []; }
}

// حالة التحقق: الناقص بالاسم، والموجود بالاسم — والمقبول = مرفوع ومعتمد (أو مرفوع لو الاعتماد مش مطلوب)
function status(kind, cls, docs) {
  const need = requirements(kind, cls);
  const have = new Set();
  for (const d of (docs || [])) {
    const t = norm(d && (d.kind || d.title));
    if (!t) continue;
    const st = norm(d.status || '');
    if (st && !/^(معتمد|مرفوع|ok|approved|مستني|بانتظار)/.test(st)) continue;   // مرفوض/ناقص مايتحسبش
    have.add(t);
  }
  const present = need.filter((n) => have.has(norm(n)));
  const missing = need.filter((n) => !have.has(norm(n)));
  return { kind: String(kind || ''), class: String(cls || ''), required: need, present, missing, ok: missing.length === 0 };
}

function enforce() {
  try { return require('./flags').flagOn((D.getSettings() || {}).id_verify_enforce); } catch (e) { return false; }
}

// البوابة: بترجع الحالة، وبترمي 400 بالناقص بالاسم لو المفتاح مفتوح
function gate(kind, cls, docs, opts) {
  const st = status(kind, cls, docs);
  const on = opts && opts.enforce != null ? !!opts.enforce : enforce();
  if (on && !st.ok) {
    const e = new Error('التحقق من الهوية ناقص: ' + st.missing.join('، ') + ' — ارفع المستند واعتمده الأول.');
    e.status = 400; e.code = 'ID_VERIFY_MISSING'; e.verify = st;
    throw e;
  }
  return st;
}

module.exports = { requirements, status, enforce, gate, docsFromSignup, docsFromEntity, norm, NID, CR, TAX, FISH };
