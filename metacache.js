'use strict';
// metacache.js — مفتاح كاش /api/meta مع الشركة جواه.
//
// المشكلة: الكاش كان بمفتاح (المستخدم + الدور + نسخة البيانات + …) من غير الشركة.
// في منصة بتخدم أكتر من شركة، نفس المستخدم/الدور في شركتين بياخد نفس المفتاح،
// فالرد بتاع شركة يتقدّم لشركة تانية — وده ثقب عزل مش مشكلة أداء.
//
// الحل: الشركة جزء من المفتاح. الشركة بتتحل من دومين الطلب (tenant.js)، والدومين
// المجهول بياخد '-' — يعني مابيتشاركش مع أي شركة معروفة.
//
// ملاحظة: الشركة بتيجي **آخر** المفتاح عن قصد — أول جزء لسه `u.id` عشان
// `dropMeta(uid)` تفضل شغالة بمسح كل نسخ المستخدم.

const T = require('./tenant');

function tenantOf(host) {
  const h = String(host || '').trim().toLowerCase();
  if (!h) return '-';                       // مفيش دومين (نداء داخلي) → مفتاح منفصل، مش ديزل
  try {
    const id = T.idFromHost(h);             // بيدوّر بالدومين بس — من غير رجوع للافتراضي
    if (id) return String(id);
    return '?host:' + T.normHost(h);        // دومين مش معلن لأي شركة: مفتاحه لوحده، مايتشاركش
  } catch (e) { return '?host:' + h; }
}

// base = المفتاح القديم زي ما هو (يبدأ بـu.id) — بنضيف عليه الشركة بس.
function withTenant(base, host) {
  return String(base) + '|t=' + tenantOf(host);
}

module.exports = { tenantOf, withTenant };
