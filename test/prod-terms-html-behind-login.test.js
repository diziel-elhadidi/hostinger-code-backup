'use strict';
// PROD-TERMS-HTML-BEHIND-LOGIN — صفحة الشروط على برود مفتوحة للعامة من غير تسجيل.
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } };
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const m = src.match(/const PUB_HTML = new Set\(\[([\s\S]*?)\]\)/);
ok(!!m, 'قايمة الصفحات العامة PUB_HTML موجودة');
const list = m ? m[1] : '';
ok(/'\/terms\.html'/.test(list), '/terms.html في الصفحات العامة (مش ورا تسجيل دخول)', list.slice(0, 160));
ok(/'\/privacy\.html'/.test(list), '/privacy.html كمان عامة');
console.log((fail ? 'FAIL' : 'PASS') + ' prod-terms ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
