'use strict';
// test/dead-guards.test.js — «الحراس المبنيين وغير الموصولين»
// النمط: دالة اسمها assert*/gate*/guard*/check* معرّفة ومصدّرة وليها صفر نداءات في كود الإنتاج.
// بتتقرا كأنها حماية، وهي مابتغطيش حاجة. النهاردة لقينا ٦ (roles.allows · docscore.canSee ·
// docscore.assertGate · docscore.sweep · paygate.checkMove · مسار السائق) — docscore.sweep اتوصل.
// القاعدة: خط أساس في ops/dead-guards-baseline.json. أي اسم جديد = فشل. وأي اسم اتوصل لازم يطلع من القايمة.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SKIP = /^(node_modules|public|test|ops|\.git)$/;
const walk = (d, out) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.')) continue; const p = path.join(d, e.name); if (e.isDirectory()) { if (SKIP.test(e.name)) continue; walk(p, out); } else if (e.name.endsWith('.js')) out.push(p); } return out; };
const files = walk(ROOT, []);
const srcs = new Map(files.map((f) => [f, fs.readFileSync(f, 'utf8')]));
const RE = /^(assert|gate|guard|check)/i;
const found = [];
for (const [f, s] of srcs) {
  const m = s.match(/module\.exports\s*=\s*\{([\s\S]*?)\n?\}/);
  if (!m) continue;
  const names = m[1].split(',').map((x) => x.trim().split(':')[0].trim()).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n) && RE.test(n) && !/^[A-Z0-9_]+$/.test(n));
  for (const n of names) {
    const rx = new RegExp('\\b' + n + '\\s*\\(', 'g'), defRx = new RegExp('(?:function\\s+|(?:const|let|var)\\s+)' + n + '\\s*\\(', 'g');
    let total = 0;
    for (const [f2, s2] of srcs) total += (s2.match(rx) || []).length - (f2 === f ? (s2.match(defRx) || []).length : 0);
    if (total === 0) found.push(path.relative(ROOT, f) + ':' + n);
  }
}
const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'ops', 'dead-guards-baseline.json'), 'utf8')).allowed || [];
// ALLOWLIST موثّق (١ يناير ٢٠٢٧، أمر main): حارس ميت لأن **الميزة نفسها مش مبنية** — يتسجل بسبب،
// والفشل لو السطر من غير سبب. ده مش خط أساس: الخط معناه «ميت ومش هنصلحه».
let allow = [];
{
  const ap = path.join(ROOT, 'ops', 'baseline', 'dead-guards-allowlist.txt');
  if (fs.existsSync(ap)) {
    for (const line of fs.readFileSync(ap, 'utf8').split('\n')) {
      const l = line.trim();
      if (!l || l.startsWith('#')) continue;
      const m = l.match(/^([A-Za-z0-9_.\/-]+:[A-Za-z0-9_$]+)\s*[—–-]\s*(.+)$/);
      if (!m || String(m[2]).trim().length < 10) { fail++; console.log('✗ سطر allowlist من غير سبب موثّق: ' + l.slice(0, 120)); continue; }
      allow.push(m[1]);
    }
  }
}
const fresh = found.filter((x) => !base.includes(x) && !allow.includes(x)).sort();
const stale = base.filter((x) => !found.includes(x)).sort();
let fail = 0;
if (fresh.length) { fail++; console.log('✗ حراس جدد مبنيين ومش موصولين (' + fresh.length + '):\n  ' + fresh.join('\n  ')); }
else console.log('✓ مفيش حارس جديد غير موصول');
if (stale.length) { fail++; console.log('✗ سطور في خط الأساس بقت موصولة — اطلعها من ops/dead-guards-baseline.json:\n  ' + stale.join('\n  ')); }
else console.log('✓ خط الأساس كله لسه مطابق');
if (fail) { console.log('\nFAIL dead-guards'); process.exit(1); }
console.log('\nOK dead-guards — ' + found.length + ' حارس في خط الأساس');
