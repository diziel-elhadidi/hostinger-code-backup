'use strict';
// test/i18n-duplicate-keys-132.test.js — بند I18N-DUPLICATE-KEYS-132
//
// العيب القديم: public/i18n-en.js (ناتج scripts/i18n-build.js من i18n/catalog.json) كان فيه
// ١٣٢ مفتاح عربي مكرر — لأن أكتر من id في القاموس بيشتركوا في نفس النص العربي، والبانِي كان
// بيكتب سطر لكل id. التكرار نفسه مش تعارض (نفس الترجمة)، بس بيخلي الملف أكبر وأي تعديل
// على الترجمة ممكن يقع على نسخة واحدة بس.
// الإصلاح: البانِي بيكتب النص العربي مرة واحدة (seenAr) والمفتاح الصريح مرة واحدة (seenKey).
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const ROOT = path.join(__dirname, '..');
const WEB = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
const keys = [...WEB.matchAll(/^\s*"((?:[^"\\]|\\.)*)"\s*:/gm)].map((m) => m[1]);
const counts = {}; for (const k of keys) counts[k] = (counts[k] || 0) + 1;
const dupes = Object.entries(counts).filter(([, v]) => v > 1);

ok(dupes.length === 0, 'I18N-DUPLICATE-KEYS-132: صفر مفتاح مكرر في public/i18n-en.js', 'عدد: ' + dupes.length + (dupes.length ? ' — أولها: ' + dupes[0][0].slice(0, 40) : ''));
ok(keys.length >= 17000, 'I18N-DUPLICATE-KEYS-132: الكتالوج لسه كامل', 'مفاتيح: ' + keys.length);

// الملف الناتج بيتحمّل زي ما الواجهة بتحمّله
const win = {};
try { new Function('window', WEB)(win); } catch (e) { ok(false, 'I18N-DUPLICATE-KEYS-132: الملف بيتحمّل', e.message); }
const cat = win.I18N_EN || {};
const catKeys = Object.keys(cat);
ok(catKeys.length >= 17000, 'I18N-DUPLICATE-KEYS-132: window.I18N_EN اتحمّل بمفاتيحه', catKeys.length);
ok(!catKeys.some((k) => !cat[k]), 'I18N-DUPLICATE-KEYS-132: مفيش مفتاح بقيمة فاضية');

// البانِي فيه الحارس (وإلا التكرار يرجع مع أول بناء)
const BUILD = fs.readFileSync(path.join(ROOT, 'scripts', 'i18n-build.js'), 'utf8');
ok(/const seenAr = new Set\(\); const seenKey = new Set\(\);/.test(BUILD), 'I18N-DUPLICATE-KEYS-132: البانِي بيكتب النص مرة واحدة');
ok(/if \(!seenAr\.has\(e\.ar\)\) \{ seenAr\.add\(e\.ar\);/.test(BUILD), 'I18N-DUPLICATE-KEYS-132: شرط seenAr موجود في webBuild');

console.log((fail ? 'FAIL' : 'OK') + ' i18n-duplicate-keys-132 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
