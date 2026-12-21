'use strict';
// ============================================================================
// 2026-12-21 (قرار محمد): أي زرع رحلات لازم يتحقق إن الرحلات النشطة ≤ عدد العربيات
//   وإن مفيش رحلتين نشطتين على نفس العربية. الزرع الأول حطّ ١٠٠ رحلة على ٦٠ عربية
//   فطلعت أرقام تشغيل مش حقيقية والنظام رفض الإسناد بعد كده.
// ============================================================================
const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];

function checkFleet(trips, trucks) {
  const list = Array.isArray(trips) ? trips : [];
  const fleet = new Set((Array.isArray(trucks) ? trucks : []).map((t) => String(t && t.code ? t.code : t).trim()).filter(Boolean));
  const active = list.filter((t) => t && ACTIVE.includes(String(t.status || '')) && String(t.truck || '').trim());
  const used = new Map();
  for (const t of active) {
    const k = String(t.truck).trim();
    used.set(k, (used.get(k) || 0) + 1);
  }
  const shared = [...used.entries()].filter(([, n]) => n > 1).map(([truck, n]) => ({ truck, count: n }));
  const unknown = [...used.keys()].filter((k) => fleet.size && !fleet.has(k));
  const overCapacity = fleet.size > 0 && active.length > fleet.size;
  return {
    ok: shared.length === 0 && unknown.length === 0 && !overCapacity,
    active: active.length,
    trucks: fleet.size,
    shared,
    unknown,
    overCapacity,
  };
}

function assertFleet(trips, trucks) {
  const r = checkFleet(trips, trucks);
  if (!r.ok) {
    const bits = [];
    if (r.overCapacity) bits.push(`رحلات نشطة ${r.active} > عربيات ${r.trucks}`);
    if (r.shared.length) bits.push(`${r.shared.length} عربية عليها أكتر من رحلة نشطة (${r.shared.slice(0, 3).map((s) => s.truck + '×' + s.count).join(', ')})`);
    if (r.unknown.length) bits.push(`${r.unknown.length} عربية مش في الأسطول (${r.unknown.slice(0, 3).join(', ')})`);
    throw new Error('زرع مرفوض — ' + bits.join(' · '));
  }
  return r;
}

module.exports = { checkFleet, assertFleet, ACTIVE };
