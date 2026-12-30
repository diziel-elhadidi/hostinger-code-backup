'use strict';
// ============================================================================
// test/uj-score-02.test.cjs — UJ-SCORE-02: توصيل docscore.sweep
//   العيب: docscore.sweep مبني بالكامل (تجميع المنتهي والقريب، إشعار واحد لكل مستند في اليوم،
//   dry-run) و**صفر نداءات** في النظام — ونوع الإشعار 'sweep' كان بيظهر وعمره ما اتبعت.
//   الإصلاح: b35f0910 (مؤقت في server.js). الدليل: على 10684c2c بيفشل.
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

ok(/require\('\.\/docscore'\)\.sweep\(\)/.test(SRV), 'UJ-SCORE-02: السيرفر بينادي docscore.sweep فعلاً', null);
ok(/setInterval\(_dsRun/.test(SRV), 'UJ-SCORE-02: النداء بمؤقت متكرر (مش مرة واحدة عند الإقلاع)', null);
ok(/docscore_sweep/.test(SRV), 'UJ-SCORE-02: التكرار محكوم بـdocscore_sweep (إشعار واحد لكل مستند في اليوم)', null);

const DS = fs.readFileSync(path.join(ROOT, 'docscore.js'), 'utf8');
ok(/function sweep\s*\(/.test(DS), 'UJ-SCORE-02: docscore.sweep موجودة', null);
ok(/module\.exports[\s\S]*sweep/.test(DS), 'UJ-SCORE-02: sweep مصدَّرة', null);

// نوع الإشعار 'sweep' معرّف ومتوصّل
const NT = fs.readFileSync(path.join(ROOT, 'notiftypes.js'), 'utf8');
ok(/sweep/.test(NT), 'UJ-SCORE-02: نوع الإشعار sweep معرّف في notiftypes', null);

// مفيش تسجيل مكرر لنفس المستند في نفس اليوم (القفل موجود في الموديول نفسه)
ok(/docscore_sweep/.test(DS), 'UJ-SCORE-02: الموديول بيسجّل اليوم في docscore_sweep (منع التكرار)', null);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
