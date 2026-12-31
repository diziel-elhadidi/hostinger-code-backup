// SERVICE-STOP-45-DAYS — قرار محمد ١ يناير ٢٠٢٧: إيقاف العميل المتأخر بعد ٤٥ يوم (كان ٣٠).
const assert = require('assert');
const C = require('../collect');
const d = C.cfg ? C.cfg() : null;
const val = d ? d.service_stop_days : null;
assert.strictEqual(+val, 45, 'الافتراضي ٤٥ يوم — الفعلي ' + val);
console.log('SERVICE-STOP-45-DAYS PASS');
