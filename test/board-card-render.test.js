'use strict';
// 2026-12-19 (عطل اللوحة): البورد كان بيحط الصفوف الخام جوه h() بدل ما يمرّرها على cardEl → «[object Object]».
// التست ده بينفّذ تعبير الرسم الحقيقي من app.js ويشوف الأبناء: لازم كلهم كروت، مفيش صف خام.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let n = 0, bad = 0;
const t = (ok, msg) => { n++; if (!ok) { bad++; console.log('✗ ' + msg); } else console.log('  ✓ ' + msg); };
const calls = (src.match(/cardEl\b/g) || []).length;
t(calls >= 2, 'cardEl متنادى فعلًا (تعريف + نداء) — العدد ' + calls);
t(/show\.map\(cardEl\)/.test(src), 'رندر عمود اللوحة بيمرّر الصفوف على cardEl');
const dev = (src.match(/items\.map\(devCard\)/g) || []).length;
t(dev >= 1, 'لوحة بنود التطوير بتمرّر على devCard (' + dev + ')');
// تنفيذ تعبير الرسم الحقيقي
const m = src.match(/h\('div', \{ class: 'klist' \}, \(\(\) => \{[\s\S]*?\}\)\(\)\)/);
t(!!m, 'لقيت تعبير رسم klist في app.js');
if (m) {
  const h = (tag, props, ...kids) => ({ tag, props: props || {}, kids });
  const cardEl = (r) => ({ tag: 'div', cls: 'kcard', row: r.code });
  const items = [{ code: 'A-1', title: 'صف أول' }, { code: 'A-2', title: 'صف تاني' }];
  let _budget = 100;
  let out;
  try { out = eval(m[0]); } catch (e) { out = null; console.log('  (eval فشل: ' + e.message + ')'); }
  const flat = (a) => (a || []).flatMap((x) => Array.isArray(x) ? flat(x) : [x]);
  const kids = flat(out && out.kids ? out.kids : []);
  const raw = kids.filter((k) => k && k.code && !k.cls);
  t(kids.length === 2, 'العمود بيرسم كارتين (' + kids.length + ')');
  t(raw.length === 0, 'مفيش صف خام جوه العمود (' + raw.length + ')');
  t(kids.every((k) => k && k.cls === 'kcard'), 'كل ابن كارت من cardEl');
}
console.log((bad ? '✗ ' : '✓ ') + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
