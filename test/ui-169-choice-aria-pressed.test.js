'use strict';
// UI-169: الاختيار مايبقاش بالألوان بس — aria-pressed وعلامة ✓ ظاهرة.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
console.log('UI-169 — الاختيار مش بالألوان بس');
t(/b2\.setAttribute\('aria-pressed', on \? 'true' : 'false'\)/.test(app), 'الاختيار بيعلن حالته بـaria-pressed');
t(/dz-pick-mark/.test(app), 'فيه علامة ✓ ظاهرة على المختار');
t(/'aria-hidden': 'true', style: 'margin-inline-start:6px;font-weight:800' \}, '✓'/.test(app), 'العلامة زخرفية لقارئ الشاشة (aria-hidden)');
t(/else if \(!on && mk\) mk\.remove\(\)/.test(app), 'العلامة بتتشال لما الاختيار يتغيّر');
t(/mode\.onchange\(\); \} catch \(e\) \{ \}   \/\/ UI-169/.test(app), 'الحالة الأولية مضبوطة من أول عرض');
t(/b2\.setAttribute\('role', 'button'\)/.test(app), 'العنصر معلَّم كزرار');
t(/b2\.classList\.toggle\('on', on\)/.test(app), 'اللون لسه شغال (زيادة مش استبدال)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
