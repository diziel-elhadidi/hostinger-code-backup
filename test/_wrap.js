'use strict';
// غلاف «تيست باسم البند» حوالين تيست سلوكي موجود: بيشغّله زي ما هو ويطلّع سطوره بكود البند (✓ ok / ✗ x).
// أي سطر فشل أو خروج غير صفري = فشل. التأكيدات نفسها في الملف الأصلي، مش هنا.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
module.exports = (code, file) => {
  const p = spawnSync(process.execPath, [path.join(__dirname, file)], { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 120000, maxBuffer: 32e6 });
  const lines = (p.stdout + '\n' + p.stderr).split('\n').map((l) => l.trim());
  const good = lines.filter((l) => /^(✓|✅|ok |PASS)/.test(l));
  const bad = lines.filter((l) => /^(✗|✘|❌|x |not ok|FAIL)/.test(l));
  const strip = (l) => l.replace(/^(✓|✅|✗|✘|❌)?\s*(not ok|ok|x|PASS|FAIL)?\s*/, '').replace(code + ':', '').trim();
  for (const l of good) console.log(`✓ ok ${code}: ${strip(l)}`);
  for (const l of bad) console.log(`✗ x ${code}: ${strip(l)}`);
  let n = bad.length;
  if (!n && p.status !== 0) {
    const why = lines.filter((l) => /Error/.test(l))[0] || lines.filter(Boolean).pop() || String(p.error || p.signal);
    console.log(`✗ x ${code}: ${file} وقع (${p.status}) — ${why.slice(0, 200)}`); n = 1;
  }
  if (!n && !good.length) console.log(`✓ ok ${code}: ${file} نجح — ${lines.filter(Boolean).pop() || ''}`);
  console.log(`COUNTER ok=${good.length} bad=${n}`);
  process.exit(n ? 1 : 0);
};
