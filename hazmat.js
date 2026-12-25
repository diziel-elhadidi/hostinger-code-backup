'use strict';
// hazmat.js — قاعدة المواد الخطرة على المنصة (HAZARDOUS-CLIENT-ONLY)
const MSG = 'المواد الخطرة مش متاحة على المنصة حاليًا.';
function isHazardous(v) {
  return v === true || v === 1 || ['نعم', 'true', '1', 'yes'].includes(String(v == null ? '' : v).trim().toLowerCase());
}
function assertAllowed(v, fail) {
  if (!isHazardous(v)) return true;
  const e = new Error(MSG);
  e.status = 400; e.code = 'HAZARDOUS_NOT_AVAILABLE';
  if (typeof fail === 'function') { try { fail(MSG); } catch (x) { throw x; } }
  throw e;
}
module.exports = { MSG, isHazardous, assertAllowed };
