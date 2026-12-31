'use strict';
// test/ui-325.test.js — بند UI-325: صفحات الموقع التعريفية (/faq.html و/cargo.html …) بتطلب تسجيل دخول.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const i = S.indexOf('const PUB_HTML = new Set([');
const j = S.indexOf(']);', i);
const set = S.slice(i, j + 3);
const PAGES = ['/faq.html', '/cargo.html', '/heavy-transport-egypt.html', '/international.html', '/trucks.html', '/prices.html', '/routes.html'];
PAGES.forEach((pg) => ok(set.includes("'" + pg + "'"), 'UI-325: ' + pg + ' في الصفحات المفتوحة'));
ok(i > 0 && j > i, 'UI-325: القايمة المفتوحة اتقرت صح');
const files = PAGES.filter((pg) => !fs.existsSync(path.join(__dirname, '..', 'public', pg)));
ok(files.length === 0, 'UI-325: كل صفحة مضافة ليها ملف في public', files.join(','));
console.log((fail ? 'FAIL' : 'OK') + ' ui-325 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
