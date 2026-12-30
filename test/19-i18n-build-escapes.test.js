'use strict';
// test/19-i18n-build-escapes.test.js — I18N-BUILD-ESCAPE-1230 (٣٠ ديسمبر ٢٠٢٦)
// العيب اللي لقاه المترجم: نص فيه سطر جديد (أو U+2028/U+2029) كان ممكن يكسّر public/i18n-en.js
// لأنه بيتحمّل كـ<script> في المتصفح. الحل: البيلد بيهرّب وبيتحقق إن الملف الناتج JS صالح قبل ما يكتبه.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const BUILD = fs.readFileSync(path.join(ROOT, 'scripts', 'i18n-build.js'), 'utf8');
const EN = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

ok('الملف الناتج JS صالح', (() => { try { new Function(EN); return true; } catch (e) { return false; } })());
ok('مفيش U+2028/U+2029 خام في الملف الناتج', !/[\u2028\u2029]/.test(EN));
ok('البيلد بيهرّب فواصل السطر اليونيكودي', /u2028/.test(BUILD) && /u2029/.test(BUILD));
ok('البيلد بيتحقق إن الملف الناتج صالح قبل الكتابة', /assertParsable/.test(BUILD) && /new Function\(web\)/.test(BUILD));
ok('البيلد بيوقّف لو الملف مكسور', /assertParsable\(web, catalog\)[\s\S]{0,200}process\.exit\(1\)/.test(BUILD));
ok('النصوص اللي فيها سطر جديد موجودة ومترجمة', Object.values(CAT.entries).filter((e) => /\n/.test(e.ar || '') || /\n/.test(e.en || '')).every((e) => e.ar && e.en));
const m = {}; new Function('window', EN)(m);
ok('الكتالوج بيتحمّل كـwindow.I18N_EN', !!m.I18N_EN && Object.keys(m.I18N_EN).length > 1000);
ok('النص اللي فيه سطرين بيتقرا كامل', Object.keys(m.I18N_EN).some((k) => k.indexOf('\n') >= 0));

console.log('\n19-i18n-build-escapes: ' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) { for (const f of fails) console.log('x ' + f); process.exit(1); }
