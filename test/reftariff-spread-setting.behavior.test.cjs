'use strict';
// ============================================================================
// REFTARIFF-SPREAD-SETTING — هامش ±تعريفة مرادكو بقى إعداد (افتراضي ١٥٪)
//   كان const في الكود؛ بقى settings.reftariff_spread، والحساب بيقراه.
//   الإصلاح: 427db107 · الأب: 427db107^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('reftariff-');
const D = require('../db');
const R = require('../reftariff');
let pass = 0, fail = 0;
const CODE = 'REFTARIFF-SPREAD-SETTING';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };
try {
  const base = R.indicative(1000);
  ok('الافتراضي ±١٥٪: ٨٥٠ · ١١٥٠', +base.indicative_min === 850 && +base.indicative_max === 1150, base);
  D.setSetting('reftariff_spread', 0.3);
  const wide = R.indicative(1000);
  ok('بعد ما الإعداد بقى ٣٠٪: ٧٠٠ · ١٣٠٠', +wide.indicative_min === 700 && +wide.indicative_max === 1300, wide);
  D.setSetting('reftariff_spread', 0.05);
  const tight = R.indicative(1000);
  ok('و٥٪: ٩٥٠ · ١٠٥٠', +tight.indicative_min === 950 && +tight.indicative_max === 1050, tight);
} catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
