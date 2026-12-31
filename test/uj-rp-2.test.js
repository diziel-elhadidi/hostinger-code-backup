'use strict';
// ============================================================================
// UJ-RP-2 — نسبة العجز (حساب الفرق والمسموح والنسبة)
//   node test/uj-rp-2.test.js
//
// التيست بينادي weightdeficit.decide الحقيقية (قرار نقي، من غير قاعدة) ويتأكد من
// حساب العجز والمسموح والنسبة في كل حالة: مفيش سماحية · جوه السماحية · عجز حقيقي ·
// عجز متبلّغ عنه · إشعار سابق · مفيش عجز.
// ============================================================================
const W = require('../weightdeficit');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

t('UJ-RP-2: من غير سماحية مسجلة مفيش حكم', () => {
  const d = W.decide({ load: 30, unload: 28 });
  ok(d.alert === false && d.why === 'NO_TOL', JSON.stringify(d));
});

t('UJ-RP-2: فرق جوه السماحية = مش عجز', () => {
  const d = W.decide({ load: 30, unload: 29.8, tol: 0.01 });   // المسموح 0.3 طن
  ok(d.alert === false && d.why === 'WITHIN_TOLERANCE', JSON.stringify(d));
  ok(d.diff === 0.2, 'الفرق: ' + d.diff);
  ok(d.allowed === 0.3, 'المسموح: ' + d.allowed);
});

t('UJ-RP-2: عجز أكبر من المسموح = تنبيه + نسبة صح', () => {
  const d = W.decide({ load: 30, unload: 28, tol: 0.01 });     // فرق 2 طن من 30
  ok(d.alert === true && d.why === 'DEFICIT', JSON.stringify(d));
  ok(d.diff === 2, 'الفرق: ' + d.diff);
  ok(d.pct === 6.67, 'النسبة: ' + d.pct);
});

t('UJ-RP-2: عجز متبلّغ عنه مايعملش تنبيه تاني', () => {
  const d = W.decide({ load: 30, unload: 28, tol: 0.01, has_shortage: true });
  ok(d.alert === false && d.why === 'SHORTAGE_LOGGED', JSON.stringify(d));
});

t('UJ-RP-2: إشعار سابق مايتكررش', () => {
  const d = W.decide({ load: 30, unload: 28, tol: 0.01, already_alerted: true });
  ok(d.alert === false && d.why === 'ALREADY_ALERTED', JSON.stringify(d));
});

t('UJ-RP-2: زيادة في التفريغ مش عجز', () => {
  const d = W.decide({ load: 30, unload: 31, tol: 0.01 });
  ok(d.alert === false && d.why === 'NO_DEFICIT', JSON.stringify(d));
});

console.log('\nuj-rp-2: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
