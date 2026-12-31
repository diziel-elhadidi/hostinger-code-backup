'use strict';
// test/uj-is-test-flag.test.js — 2026-12-22 · is_test عموده TEXT
// portal.js كان بيقارن party.is_test === '1' و'1.0' مش في القايمة → كل حساب تجريبي بيعدّي كأنه حقيقي.
// التيست بيسحب الهيلبر من المصدر نفسه (مش نسخة) وبيجرّبه على كل الحالات.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const m = src.match(/const isTestFlag = \(v\) => Number\(v\) === 1;/);
ok(!!m, 'الهيلبر isTestFlag موجود بالصيغة الصح');
const isTestFlag = m ? eval('(' + m[0].replace('const isTestFlag = ', '').replace(/;\s*$/, '') + ')') : () => false;

// الحالات اللي القاعدة بتحددها
[['1.0', true], ['1', true], [1, true]].forEach(([v, want]) => ok(isTestFlag(v) === want, 'is_test=' + JSON.stringify(v) + ' → تجريبي'));
[['0.0', false], [0, false], ['', false], [null, false], [undefined, false]].forEach(([v, want]) => ok(isTestFlag(v) === want, 'is_test=' + JSON.stringify(v) + ' → حقيقي'));

// مفيش مقارنة نصية قديمة فاضلة في الملف
ok(!/is_test === '1'/.test(src), 'مفيش is_test === \'1\' في portal.js');
ok(!/is_test === 1 \|\|/.test(src), 'مفيش مقارنة is_test القديمة في portal.js');
ok(/partyIsTest = \(code\) => \{ try \{ return isTestFlag\(/.test(src), 'partyIsTest بيستخدم الهيلبر (كان !!value و\'0.0\' بتعدي)');
ok(src.indexOf('isTestFlag(party.is_test)') > 0, 'مقارنة طلب العميل بقت بالهيلبر');


// ٣) نفس العيب في SQL: is_test TEXT و'0.0' مش بتساوي 0 في المقارنة القديمة
const dbjs = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
const canon = (dbjs.match(/const TEST_FILTER_SQL = "([^"]+)"/) || [])[1];
ok(canon === "CAST(ifnull(is_test,'0') AS INTEGER)=0", 'الصيغة المعتمدة في db.js', canon);
ok(src.indexOf("COALESCE(is_test,0)=0") === -1, 'مفيش COALESCE(is_test,0) في portal.js');
ok((src.match(/CAST\(ifnull\(is_test,'0'\) AS INTEGER\)=0/g) || []).length >= 2, 'فلتر النقلات والعربيات بالصيغة المعتمدة');

console.log(fail ? ('FAILED ' + fail) : 'PASS');
process.exit(fail ? 1 : 0);
