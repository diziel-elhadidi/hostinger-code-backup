'use strict';
// ============================================================================
// test/DEF-382-portal-entry-rewrite.test.cjs — DEF-382 (شق /portal · /client/ · /supplier/)
//   البند: مداخل بورتال العميل بترجّع 404. الحل المطلوب: **rewrite** على index.html (200، مفيش 302)،
//   عشان الـhash (#/requests/<كود>) يفضل في العنوان والـSPA يقراه — التحويل 302 بيرمي الـhash.
//   node test/DEF-382-portal-entry-rewrite.test.cjs
// ============================================================================
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const root = path.join(__dirname, '..');
const srv = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

for (const p of ['/portal', '/portal/', '/client', '/client/', '/supplier', '/supplier/']) {
  ok('DEF-382: ' + p + ' مربوط بالـSPA', srv.includes("pth === '" + p + "'"));
}
ok('DEF-382: التحويل rewrite على /index.html (مش صفحة تانية)', /pth === '\/portal'[\s\S]{0,400}?'\/index\.html'/.test(srv));
ok('DEF-382: مفيش 302/redirect لمسارات البورتال', !/pth === '\/portal'[\s\S]{0,200}writeHead\(30[12]/.test(srv));
ok('DEF-382: /index.html في قايمة الصفحات العامة (الـSPA بيدير الدخول)', /'\/index\.html'/.test(srv));

const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
ok('DEF-382: الـSPA بيحل #/requests/<كود> (شرط ما نكسرش الرابط)', /#\/requests\//.test(app));
console.log('DEF-382-portal: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
