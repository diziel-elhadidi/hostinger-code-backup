'use strict';
// MERGE-DROPPED-CODE — دمج 7510e25f (wp-34-key-accounts → integ/20261222) ضيّع kaDiscount/kaVolumeTiers
// من pricing.js لما الملف اتحل بالجهة التانية، وkeyaccounts.js بينادي kaDiscount ⇒ TypeError على
// /api/key-accounts/price-preview. الكود رجع في pricing.js؛ التيست ده بيثبت السلوك والنداء.
require('./_harness').prepare('mergedrop');
const PR = require('../pricing');
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };

// ١) الدالتين موجودين ومصدّرين
ok(typeof PR.kaVolumeTiers === 'function', 'MERGE-DROPPED-CODE: kaVolumeTiers موجودة ومصدّرة في pricing.js');
ok(typeof PR.kaDiscount === 'function', 'MERGE-DROPPED-CODE: kaDiscount موجودة ومصدّرة في pricing.js');

// ٢) من غير شرائح: خصم صفر ونص واضح (مفيش قرار تسعير بيتاخد)
{
  const d = PR.kaDiscount(50000, []);
  ok(d.pct === 0 && d.tier === null, 'MERGE-DROPPED-CODE: من غير شرائح → خصم ٠٪ ونص واضح', d);
}

// ٣) شرائح: بترتب تصاعدي وبتختار آخر شريحة اتحققت
{
  const tiers = [{ from_egp: 100000, pct: 5 }, { from_egp: 20000, pct: 2 }, { from_egp: 50000, pct: 3 }];
  const sorted = PR.kaVolumeTiers(tiers).map((t) => t.from_egp);
  ok(JSON.stringify(sorted) === JSON.stringify([20000, 50000, 100000]), 'MERGE-DROPPED-CODE: الشرائح بتترتب تصاعدي', sorted);
  ok(PR.kaDiscount(60000, tiers).pct === 3, 'MERGE-DROPPED-CODE: ٦٠ ألف → شريحة ٥٠ ألف (٣٪)');
  ok(PR.kaDiscount(150000, tiers).pct === 5, 'MERGE-DROPPED-CODE: ١٥٠ ألف → شريحة ١٠٠ ألف (٥٪)');
  ok(PR.kaDiscount(10000, tiers).pct === 0, 'MERGE-DROPPED-CODE: تحت أول شريحة → ٠٪');
}

// ٤) قيم غير صالحة مش بتكسر (سالب/نص/undefined)
{
  const d1 = PR.kaDiscount(-5, [{ from_egp: 1, pct: 200 }]);
  ok(d1.pct >= 0 && d1.pct <= 100, 'MERGE-DROPPED-CODE: النسبة محصورة ٠–١٠٠', d1);
  const d2 = PR.kaDiscount(undefined, undefined);
  ok(d2 && d2.pct === 0, 'MERGE-DROPPED-CODE: مدخلات فاضية → ٠٪ مش كراش', d2);
}

// ٥) مسار النداء الحقيقي لسه بيناديها (ده اللي كان بياخد TypeError)
{
  const ka = fs.readFileSync(path.join(__dirname, '..', 'keyaccounts.js'), 'utf8');
  ok(/PR\.kaDiscount\(/.test(ka), 'MERGE-DROPPED-CODE: keyaccounts.js لسه بينادي PR.kaDiscount');
}

console.log('\nmerge-dropped-code: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
