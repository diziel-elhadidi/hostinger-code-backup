'use strict';
// MERGE-DROPPED-CODE — دمج 7510e25f ضيّع kaDiscount/kaVolumeTiers من pricing.js،
// وkeyaccounts.js بينادي kaDiscount ⇒ TypeError على /api/key-accounts/price-preview.
// السلوك المقاس: حساب خصم الحجم التراكمي على شرائح.
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } };

require('./_evharness').boot('itmerge');   // envguard بيمنع تحميل pricing قبل الإقلاع
const P = require('../pricing');
ok(typeof P.kaVolumeTiers === 'function', 'MERGE-DROPPED-CODE · pricing.kaVolumeTiers موجودة');
ok(typeof P.kaDiscount === 'function', 'MERGE-DROPPED-CODE · pricing.kaDiscount موجودة');
if (typeof P.kaDiscount === 'function') {
  const d = P.kaDiscount(5000, [{ from_egp: 10000, pct: 9 }, { from_egp: 1000, pct: 5 }]);
  ok(d && d.pct === 5, 'MERGE-DROPPED-CODE · حجم ٥٠٠٠ ج.م على شريحة ١٠٠٠ → خصم ٥٪', JSON.stringify(d));
  const hi = P.kaDiscount(25000, [{ from_egp: 10000, pct: 9 }, { from_egp: 1000, pct: 5 }]);
  ok(hi && hi.pct === 9, 'MERGE-DROPPED-CODE · حجم ٢٥٠٠٠ ج.م → آخر شريحة ٩٪', JSON.stringify(hi));
  const none = P.kaDiscount(500, []);
  ok(none && none.pct === 0, 'MERGE-DROPPED-CODE · مفيش شرائح → ٠٪ مش كراش', JSON.stringify(none));
  const low = P.kaDiscount(200, [{ from_egp: 1000, pct: 5 }]);
  ok(low && low.pct === 0, 'MERGE-DROPPED-CODE · أقل من أول شريحة → ٠٪', JSON.stringify(low));
}
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
