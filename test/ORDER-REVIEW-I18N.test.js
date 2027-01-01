'use strict';
// ============================================================================
// test/ORDER-REVIEW-I18N.test.js — شاشة مراجعة الطلب: مفيش ليبل بلا ترجمة
// (١ يناير ٢٠٢٧ — قرار main: «Automatic» ظهر مكان «To»، وليبلات المراجعة كانت عربي خام)
// القاعدة: كل ليبل بيدخل reviewNodes عبر add('…') لازم يكون في قاموس الواجهة، وميكونش لاتيني خام.
// التشغيل: node test/ORDER-REVIEW-I18N.test.js [مسار app.js]
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const AR = /[\u0600-\u06FF]/;

const SRC = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = SRC.indexOf('const reviewNodes = () => {');
const j = SRC.indexOf('const syncDates = ', i);
ok(i > 0 && j > i, '١) لقيت reviewNodes في app.js', [i, j]);
const body = SRC.slice(i, j);

const labels = [...new Set([...body.matchAll(/add\(\s*'([^']{1,40})'/g)].map((m) => m[1]))];
ok(labels.length >= 10, '٢) ليبلات المراجعة اتقرأت', labels.length);

// قاموس الواجهة
const dictSrc = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8');
const keys = new Set([...dictSrc.matchAll(/"([^"]{1,80})"\s*:/g)].map((m) => m[1]));

const noEntry = labels.filter((l) => !keys.has(l) && !keys.has(l + ':'));
ok(noEntry.length === 0, '٣) كل ليبل في المراجعة له سطر في قاموس الواجهة', noEntry);
const latin = labels.filter((l) => !AR.test(l));
ok(latin.length === 0, '٤) مفيش ليبل لاتيني خام (زي Automatic) في المراجعة', latin);

// الليبل والقيمة لازم يمروا على tr()/valEn() وdir="auto"
ok(/tr\(k\)/.test(body), '٥) الليبل بيمر على tr() قبل العرض');
ok(/valEn\(v\)/.test(body), '٦) القيمة بتمرك على valEn() قبل العرض');
ok(/dir: 'auto'/.test(body), '٧) dir="auto" على الليبل والقيمة (الأرقام والوحدات مابتتقلبش)');

console.log('\nORDER-REVIEW-I18N: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
