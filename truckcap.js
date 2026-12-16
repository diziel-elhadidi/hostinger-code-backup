'use strict';
// H11 (قرار main 2026-12-16): مصدر واحد لحمولة نوع العربية (payload بالطن).
// المصادر: جامبو 8 (قرار محمد) · فرداني 25/33 (قرار محمد) · تريلا 30 (TRUCK_MIN_TONS_DEFAULT) · دينا 5 (max_load_kg 5000 في truck_type_specs).
// الأنواع اللي مش بتتسعّر (رأس · نقل ربع · أي نوع مش معروف) بترجع null — والنداء بيرفض، مفيش 30 كـfallback.
const PAYLOAD_TON = { 'جامبو': 8, 'تريلا': 30, 'ترلة': 30, 'دينا': 5 };
const INDIVIDUAL_TON = { 2: 25, 3: 33 };
const UNPRICED = ['رأس', 'نقل ربع', 'ونش', 'أخرى'];
const norm = (s) => String(s == null ? '' : s).trim().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ');

function capacityTon(truckType, opts) {
  const raw = String(truckType == null ? '' : truckType).trim();
  if (!raw) return null;
  const k = norm(raw);
  for (const u of UNPRICED) if (k.indexOf(norm(u)) >= 0) return null;
  if (k.indexOf(norm('فرداني')) >= 0) {
    const ax = Number(opts && opts.axles) || 0;
    return INDIVIDUAL_TON[ax] || INDIVIDUAL_TON[2];
  }
  for (const key of Object.keys(PAYLOAD_TON)) { const nk = norm(key); if (nk && k.indexOf(nk) >= 0) return PAYLOAD_TON[key]; }
  return null;
}

function ratedOf(truckRow) {
  const n = Number(truckRow && truckRow.rated_capacity_ton);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

module.exports = { capacityTon, ratedOf, PAYLOAD_TON, INDIVIDUAL_TON, UNPRICED, norm };
