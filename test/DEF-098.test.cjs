'use strict';
// DEF-098 (UJ-GRW-01): مركز النمو — تبويب الإحالات كان بيرمي «money is not defined» لأنه في IIFE
// مالهاش وصول لتعريف البلوك اللي فوق. القاعدة: أي بلوك بيستخدم money() لازم يعرّفها جوّاه.
const fs = require('fs'), path = require('path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'adv.js'), 'utf8');
const lines = src.split('\n');

// حدود البلوكات (IIFE) في الملف
const starts = [];
lines.forEach((l, i) => { if (/^\(function|^\(\(\)|^\(async/.test(l)) starts.push(i); });
ok(starts.length >= 4, '١) الملف فيه بلوكات مستقلة', starts.length);

let offenders = [];
for (let k = 0; k < starts.length; k++) {
  const a = starts[k], b = (k + 1 < starts.length ? starts[k + 1] : lines.length);
  const seg = lines.slice(a, b).join('\n');
  const uses = /\bmoney\(/.test(seg);
  const defines = /const money\s*=/.test(seg);
  if (uses && !defines) offenders.push((a + 1) + '-' + b);
}
ok(offenders.length === 0, '٢) مفيش بلوك بيستخدم money() من غير تعريف جوّاه', offenders.join(','));

// ٣) تبويب الإحالات (اللي كان بيرمي) بيعرّف money
const refIdx = lines.findIndex((l) => /الإحالات|referral/i.test(l));
ok(refIdx > 0, '٣) لقيت بلوك الإحالات', refIdx + 1);
const seg2 = lines.slice(Math.max(0, refIdx - 40), refIdx + 200).join('\n');
ok(/const money\s*=/.test(seg2), '٤) بلوك الإحالات فيه تعريف money محلي');

// ٥) الملف بيعدّي فحص الصياغة
try { new (require('vm').Script)(src); ok(true, '٥) صياغة adv.js سليمة'); }
catch (e) { ok(false, '٥) صياغة adv.js سليمة', e.message); }

console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
