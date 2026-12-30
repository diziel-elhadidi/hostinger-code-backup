'use strict';
// UI-178: لينكات الموقع ماتروحش لـanchors ميتة — كل لينك لصفحة موجودة أو لـid موجود فعلًا.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const seo = fs.readFileSync(path.join(__dirname, '..', 'seo.js'), 'utf8');
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
console.log('UI-178 — لينكات حيّة');
t(!/href="\/#calc"/.test(seo), 'مفيش لينك لـ#calc الميت');
t(!/href="\/#track"/.test(seo), 'مفيش لينك لـ#track الميت');
t(/href="\/calculator"/.test(seo), 'الحاسبة بتروح /calculator (صفحة موجودة)');
t(/href="\/track"/.test(seo), 'التتبع بيروح /track (صفحة موجودة)');
t(/'\/track': \[/.test(srv) && /'\/calculator': \[/.test(srv), 'الصفحتين متسجلين في السيرفر فعلًا');
t(/id="about"/.test(seo), 'لينك «عن ديزل» ليه هدف موجود في الصفحة (#about)');
const ids = new Set((seo.match(/id="([a-z0-9-]+)"/g) || []).map((x) => x.slice(4, -1)));
const anchors = new Set((seo.match(/href="\/#([a-z0-9-]+)"/g) || []).map((x) => x.replace('href="/#', '').replace('"', '')));
t([...anchors].every((a) => ids.has(a)), 'كل anchor في الموقع ليه عنصر بالـid ده (' + [...anchors].join(', ') + ')');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
