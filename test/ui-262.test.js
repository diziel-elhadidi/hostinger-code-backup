'use strict';
// test/ui-262.test.js — بند UI-262: «التوثيق الفني» مش لازم يظهر لكل موظف في القايمة.
//
// العيب القديم: _allowedBase كانت بترجّع docs للكل (`k === 'docs' ? true`)، فموظف السيلز/التشغيل
// كان شايف لينك «التوثيق الفني» في القايمة، والسيرفر بيرفض المرجع الكامل لغير الأدمن — يعني لينك
// بيوصل لصفحة ناقصة وبيزحم القايمة.
// الإصلاح: docs بقت محصورة في أدوار الإدارة/المراجعة اللي السيرفر بيسمح لها بالمرجع الكامل.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) القاعدة القديمة اتشالت
ok(!/k === 'docs' \? true/.test(APP), "UI-262: مفيش «docs ? true» في _allowedBase");

// ٢) القاعدة الجديدة محصورة بأدوار
const rule = /k === 'docs' \? (\[[^\]]*\])\.includes\(m\.user\.role\)/.exec(APP);
ok(!!rule, 'UI-262: قاعدة docs بقت مبنية على الدور');
const roles = rule ? JSON.parse(rule[1].replace(/'/g, '"')) : [];
ok(roles.includes('admin') && roles.includes('executive'), 'UI-262: الإدارة لسه شايفة التوثيق', JSON.stringify(roles));
ok(!roles.includes('sales') && !roles.includes('operations'), 'UI-262: السيلز والتشغيل مش شايفينه', JSON.stringify(roles));

// ٣) الصفحة نفسها لسه موجودة في القايمة (مشال منها حاجة، بس الرؤية اتظبطت)
ok(/['"]docs['"]/.test(APP) && /pageDocs|#\/docs/.test(APP), 'UI-262: صفحة التوثيق لسه موجودة ومش متشالة');

// ٤) المحرك اللي بيقرا القاعدة لسه شغال على _allowedBase
ok(/const _allowedBase = \(k\) =>/.test(APP), 'UI-262: _allowedBase موجودة زي ما هي');

console.log((fail ? 'FAIL' : 'OK') + ' ui-262 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
