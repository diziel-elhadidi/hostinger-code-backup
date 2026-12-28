'use strict';
// UJ-NOTIF-11 — تحذير طقس على مسار النقلة للعميل ومؤدي الخدمة.
// المتوقع: النقلة/المرحلة بتبعث إشعار نوعه طقس (weather) للعميل وللمزود عند وجود تحذير على المسار.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } };
const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
const hits = files.filter((f) => { try { return /طقس|weather|أمطار/i.test(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { return false; } });
ok(hits.length > 0, 'فيه كود تحذير طقس في السيرفر', hits.join(','));
const stage = files.find((f) => f === 'stages.js');
ok(!!stage, 'stages.js موجود (مسار النقلة)');
const src = stage ? fs.readFileSync(path.join(ROOT, stage), 'utf8') : '';
ok(/weather|طقس/i.test(src), 'مسار النقلة (stages.js) بيبعت تحذير طقس', 'stages.js: لا يوجد أي ذكر لطقس/weather');
console.log((fail ? 'FAIL' : 'PASS') + ' uj-notif-11 ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
