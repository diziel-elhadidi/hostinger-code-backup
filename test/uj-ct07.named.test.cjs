'use strict';
// uj-ct07: كل INSERT في client_contracts (كود وتيستات) بيمرّر العمود kind (NOT NULL على برود).
const N = require('./_named')('uj-ct07');
let n = 0; const bad = [];
for (const dir of ['', 'test']) {
  for (const f of N.fs.readdirSync(N.path.join(N.ROOT, dir))) {
    if (!/\.c?js$/.test(f) || /\.named\./.test(f)) continue;
    const s = N.read(N.path.join(dir, f));
    for (const m of s.matchAll(/INSERT\s+INTO\s+client_contracts\s*\(([^)]*)\)/gi)) { n++; if (/join\(/.test(m[1])) continue; /* ٢٥ ديسمبر ٢٠٢٦: قايمة أعمدة ديناميكية (ks.join) — الفحص النصي مايقدرش يحكم عليها، وبتتبني من صف فيه kind */ if (!/\bkind\b/.test(m[1])) bad.push(N.path.join(dir, f)); }
  }
}
N.ok(n > 0, 'فيه إدخالات بتتفحص', n);
N.ok(!bad.length, 'كل إدخال فيه kind', [...new Set(bad)].join(' · '));
N.done();
