'use strict';
// DEF-051 — /staff/ كان بيتحوّل إجباريًا لـ/app/staff/ (تطبيق فلاتر) ⇒ مفيش حساب موظف/مالك يفتح لوحة الويب.
const H = require('./_evharness').boot('def051');
let pass = 0, bad = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ok DEF-051: ' + n); } else { bad++; console.log('✗ x DEF-051: ' + n + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
setTimeout(() => { console.log('✗ x DEF-051: HARD TIMEOUT'); process.exit(3); }, 90000);
(async () => {
  try {
    for (const p of ['/staff/', '/staff']) {
      const r = await H.call('GET', p);
      const body = String(r.body || '');
      ok(r.status === 200, '١) GET ' + p + ' بيرد ٢٠٠ (مش تحويل)', r.status + ' ' + String((r.headers && r.headers.location) || ''));
      ok(r.status === 200 && /id=["']app["']/.test(body) && /app\.js/.test(body), '٢) GET ' + p + ' بيخدم قشرة لوحة الموظفين نفسها', body.slice(0, 120));
    }
    const f = await H.call('GET', '/app/staff');
    ok(f.status === 302, '٣) تطبيق فلاتر /app/staff زي ما هو (تحويل الشرطة بس)', f.status);
  } catch (e) { bad++; console.log('✗ x DEF-051: استثناء — ' + e.message); }
  console.log('COUNTER ok=' + pass + ' bad=' + bad);
  process.exit(bad || !pass ? 1 : 0);
})();
