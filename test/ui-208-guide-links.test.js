// UI-208 — دليل ديزل /guide كان بيبعت على /ar/apps (مفيش المسار ده على السيرفر ⇒ 404).
// المسار الحقيقي /apps (server.js:4471).
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');

const g = R('guide/index.html');
assert(!/\/ar\/apps/.test(g), 'UI-208: لينك /ar/apps لسه موجود');
assert(/href="\/apps"/.test(g), 'UI-208: لينك /apps مش موجود');
assert(!/diziel\.app\/ar\/apps/.test(g), 'UI-208: النص الظاهر لسه بيقول /ar/apps');

// المسار لازم يكون مسجّل فعلاً على السيرفر
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
assert(/'\/apps'\s*:/.test(srv), 'UI-208: /apps نفسه مش مسجّل في server.js');

// ومفيش لينكات داخلية ميتة تانية في نفس الملف
const hrefs = [...g.matchAll(/href="(\/[^"#?]*)/g)].map((m) => m[1]);
const bad = hrefs.filter((h) => h === '/ar/apps' || h.startsWith('/ar/'));
assert.deepStrictEqual(bad, [], 'UI-208: لينكات /ar/ لسه: ' + bad.join(', '));

console.log('ui-208-guide-links: 5✓ 0✗');
