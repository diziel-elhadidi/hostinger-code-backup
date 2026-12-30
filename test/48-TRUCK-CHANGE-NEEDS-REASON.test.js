'use strict';
// TRUCK-CHANGE-NEEDS-REASON (٣٠/١٢/٢٠٢٦، قرار محمد 313726452): «ممنوع تغيير العربية إلا لو فيه عطل».
//   تغيير العربية أو السواق لازم يكون بسبب مسجّل (٣ حروف على الأقل) في المسارين: بوابة المالك/الوكيل والمكتب.
//   قاعدة الإرجاع زي ما هي (أي تغيير يرجّع owner_ok و driver_ok) — ما اتلمستش.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
try {
  const P = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/TRUCK-CHANGE-NEEDS-REASON/.test(P), '١) بوابة السبب موجودة في راوت المالك/الوكيل');
  ok(/TRUCK-CHANGE-NEEDS-REASON/.test(S), '٢) بوابة السبب موجودة في مسار المكتب');
  ok(/_why\.length < 3\) throw bad\('تغيير العربية أو السواق ممنوع إلا بسبب مسجّل/.test(P), '٣) بدون سبب ⇒ مرفوض (المالك/الوكيل)');
  ok(/input\.change_reason \|\| input\.reason/.test(S), '٤) بدون سبب ⇒ مرفوض (المكتب)');
  ok(/truck_change_reason/.test(P) && /reason: _why\.slice/.test(P), '٥) السبب بيتسجل في التدقيق مع من/متى/من-إلى');
  ok(/driver_ok: null/.test(P) && /owner_ok: null/.test(P), '٦) قاعدة الإرجاع زي ما هي (لسه بتصفّر الموافقتين)');
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
