// EVIDENCE-RETENTION-12M — قرار محمد ١ يناير ٢٠٢٧: الاحتفاظ بالمستندات ١٢ شهر (كان ٥ سنين).
const assert = require('assert');
const META = require('../meta');
assert.strictEqual(META.DEFAULT_SETTINGS.evidence_retention_years, 1, 'سنة واحدة = ١٢ شهر — الفعلي ' + META.DEFAULT_SETTINGS.evidence_retention_years);
console.log('EVIDENCE-RETENTION-12M PASS');
