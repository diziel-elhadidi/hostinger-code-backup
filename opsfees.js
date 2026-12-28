'use strict';
// ============================================================================
// opsfees.js — ٢٨ ديسمبر ٢٠٢٦
// قرار محمد (رسالة 282143390): «ضيفها مصاريف تحميل ومصاريف تفريغ / عطله تحميل عطله تفريغ»
//
// أربع بنود مستقلة على النقلة، كل واحد **بمبلغ ومتحمّل لوحده**:
//   بياتات تحميل  c_overnight_load   ·  متحمّله dwell_load_bearer
//   بياتات تفريغ  c_overnight_unload ·  متحمّله dwell_unload_bearer
//   مصاريف تحميل  c_load_fee         ·  متحمّله load_fee_bearer
//   مصاريف تفريغ  c_unload_fee       ·  متحمّله unload_fee_bearer
//
// قواعد ثابتة:
//   • البند بيدخل سعر العميل **بس** لما المتحمّل «العميل». «الشركة» أو «المورد» = مايدخلش.
//   • المتحمّل الفاضي = لسه ماتحددش: البند مايدخلش، وبيظهر تحذير ظاهر (مفيش بند صامت).
//   • النقلة القديمة اللي فيها c_overnight بس (بلا الحقلين الجداد) بتتقرا زي ما هي بالحرف،
//     وبتفضل سطر «بياتات» واحد في الفاتورة — مفيش كسر ولا تغيير أرقام.
//   • كل نص جديد متولّد بلغتين (label · label_en) — قاعدة محمد.
// الملف مستقل: مفيش require جواه، عشان يتختبر من غير قاعدة بيانات.
// ============================================================================

const ITEMS = [
  { key: 'c_overnight_load', bearer_key: 'dwell_load_bearer', label: 'بياتات تحميل', label_en: 'Loading overnight', kind: 'overnight' },
  { key: 'c_overnight_unload', bearer_key: 'dwell_unload_bearer', label: 'بياتات تفريغ', label_en: 'Unloading overnight', kind: 'overnight' },
  { key: 'c_load_fee', bearer_key: 'load_fee_bearer', label: 'مصاريف تحميل', label_en: 'Loading expenses', kind: 'fee' },
  { key: 'c_unload_fee', bearer_key: 'unload_fee_bearer', label: 'مصاريف تفريغ', label_en: 'Unloading expenses', kind: 'fee' },
];
const BEARERS = ['العميل', 'الشركة', 'المورد'];
const LEGACY_KEY = 'c_overnight';

const has = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s]/g, '')); return isFinite(n) ? n : 0; };
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;

// متحمّل مقبول ولا لأ (الفاضي = ماتحددش)
function bearerOf(op, key) {
  const b = String((op || {})[key] || '').trim();
  return BEARERS.indexOf(b) >= 0 ? b : '';
}

// الأربع بنود: مبلغ · متحمّل · داخل في سعر العميل · ناقص متحمّل
function split(op) {
  const o = op || {};
  const anyNew = ITEMS.some((it) => has(o[it.key]));
  const rows = ITEMS.map((it) => {
    const amount = anyNew ? r2(num(o[it.key])) : 0;
    const bearer = bearerOf(o, it.bearer_key);
    return {
      key: it.key, bearer_key: it.bearer_key, label: it.label, label_en: it.label_en, kind: it.kind,
      amount, bearer, on_client: bearer === 'العميل' && amount > 0,
      missing_bearer: amount > 0 && !bearer,
    };
  });
  const clientItems = rows.filter((r) => r.on_client).reduce((s, r) => s + r.amount, 0);
  const legacyAmt = anyNew ? 0 : r2(num(o[LEGACY_KEY]));
  return {
    rows,
    legacy: !anyNew,                       // النقلة على الحقل القديم
    legacy_amount: legacyAmt,
    client_items: r2(clientItems),          // البنود الجديدة اللي على العميل
    client_extra: r2(clientItems + legacyAmt), // اللي بيتضاف لسعر العميل (مع القديم لو هو اللي شغال)
    client_total_by_kind: {
      overnight: r2(rows.filter((r) => r.kind === 'overnight' && r.on_client).reduce((s, r) => s + r.amount, 0)),
      fee: r2(rows.filter((r) => r.kind === 'fee' && r.on_client).reduce((s, r) => s + r.amount, 0)),
    },
    warnings: rows.filter((r) => r.missing_bearer).map((r) => r.label + ': المبلغ ' + r.amount + ' من غير متحمّل — ما دخلش سعر العميل'),
  };
}

// سطور الفاتورة (عرض): القديم سطر «بياتات» واحد زي ما هو، والجديد سطر لكل بند على العميل
function invoiceLines(op) {
  const s = split(op);
  if (s.legacy) return s.legacy_amount > 0 ? [{ description: 'بياتات', description_en: 'Overnight', line_total: s.legacy_amount }] : [];
  return s.rows.filter((r) => r.on_client).map((r) => ({ description: r.label, description_en: r.label_en, line_total: r.amount }));
}

module.exports = { ITEMS, BEARERS, LEGACY_KEY, split, invoiceLines, bearerOf };
