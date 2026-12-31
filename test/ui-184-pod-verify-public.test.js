'use strict';
// test/ui-184-pod-verify-public.test.js — UI-184
// العيب: تقرير إثبات التسليم بيطبع رابط pod-verify.html للمستلم يتحقق منه، والصفحة مش في
// قائمة الصفحات العامة (PUB_HTML) فالزائر من غير حساب بياخد 401 «سجّل الدخول الأول».
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const m = SRV.match(/const PUB_HTML = new Set\(\[([\s\S]*?)\]\);/);
ok(!!m, 'قايمة PUB_HTML موجودة');
const set = m ? m[1] : '';
ok(/'\/pod-verify\.html'/.test(set), 'pod-verify.html بقت في القايمة العامة');
ok(fs.existsSync(path.join(ROOT, 'public', 'pod-verify.html')), 'الملف موجود فعلاً في public');
ok(/pod-verify/.test(SRV), 'راوت التحقق موجود');
console.log('\nui-184: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
