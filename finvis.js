'use strict';
// ============================================================================
// finvis.js — UJ-ORG-14 + UJ-ORG-14.1: إخفاء العمولة والتكلفة والهامش عن السيلز
//
// قرار محمد (٣٠ ديسمبر ٢٠٢٦، عبر main — 313142125):
//   • يتخفي عن **السيلز**: commission · commission_amt · ins_cost · ins_margin (على صفوف النقلات).
//   • يفضل ظاهر للسيلز: price (سعر العميل) · balance وoverdue (رصيد عميله والمتأخرات).
//   • مفيش حجب على أي دور تاني (مالك · محاسب · تنفيذي · مدير مالي).
//   • الصلاحيات من مصدر واحد — مش شرط مكتوب بالإيد في كل شاشة.
//
// المصدر الواحد ده. أي شاشة/راوت بترجّع صف فيه الأربعة لازم تعدّي من mask()،
// ومسارات الكتابة تعدّي من assertWritable() — مش كل شاشة تكتب شرطها.
// ============================================================================
const HIDE_FROM = { sales: ['commission', 'commission_amt', 'ins_cost', 'ins_margin'] };
// اللي بيفضل ظاهر للسيلز عن قصد (قرار محمد) — موجود هنا للتوثيق والفحص، مش للحجب.
const KEEP_FOR_SALES = ['price', 'client_price', 'balance', 'overdue', 'fx_balance'];

const roleOf = (u) => String((u && u.role) || '').trim();
function hiddenFor(u, entity) {   // entity للتوثيق: القاعدة نفسها على كل الكيانات (صف النقلة والعرض ولوحة العميل)
  const list = HIDE_FROM[roleOf(u)];
  return list ? list.slice() : [];
}
function isHiddenKey(u, key) { return hiddenFor(u).indexOf(String(key || '')) >= 0; }

// صف واحد: نسخة من غير المفاتيح المحجوبة (مش بنعدّل الأصل)
function mask(entity, row, u) {
  if (!row || typeof row !== 'object') return row;
  const hide = hiddenFor(u, entity);
  if (!hide.length) return row;
  const out = Object.assign({}, row);
  for (const k of hide) delete out[k];
  return out;
}
function maskRows(entity, rows, u) {
  const hide = hiddenFor(u, entity);
  if (!hide.length || !Array.isArray(rows)) return rows;
  return rows.map((r) => mask(entity, r, u));
}

// مسار الكتابة: السيلز مايكتبش الأربعة (حتى لو حقل مسموح له في الميتا) — رفض صريح مش تجاهل صامت
function assertWritable(u, input) {
  if (!input || typeof input !== 'object') return;
  const hide = hiddenFor(u);
  if (!hide.length) return;
  const hit = hide.filter((k) => Object.prototype.hasOwnProperty.call(input, k));
  if (!hit.length) return;
  const e = new Error('عمولة ديزل وتكلفة/هامش التأمين مش من صلاحية السيلز: ' + hit.join(' · '));
  e.status = 400; e.code = 'FIN_FIELD_SALES_DENIED';
  throw e;
}

// القاعدة كبيانات — للمصفوفة والشاشات (مصدر واحد بدل شرح في كل مكان)
function matrix() {
  return {
    rule: 'UJ-ORG-14 · UJ-ORG-14.1 (قرار محمد 313142125، ٣٠ ديسمبر ٢٠٢٦)',
    hide_from: Object.keys(HIDE_FROM).map((r) => ({ role: r, keys: HIDE_FROM[r].slice() })),
    keep_visible: { sales: KEEP_FOR_SALES.slice() },
    entities: ['operations', 'offers', 'parties'],
  };
}

module.exports = { HIDE_FROM, KEEP_FOR_SALES, hiddenFor, isHiddenKey, mask, maskRows, assertWritable, matrix };
