// ORDER-FLOW-NAV (٢٩ ديسمبر ٢٠٢٦): البند كان في app.js بيتضاف دايمًا والشاشة ورا فلاج DZ_ORDERFLOW.
const fs = require('fs'), path = require('path'), assert = require('assert');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const of = fs.readFileSync(path.join(__dirname, '..', 'public', 'orderflow.js'), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
ok(!/NAV\.push\(\['orderflow'/.test(app), 'app.js ممنوع يضيف بند orderflow');
ok(/NAV\.push\(\['orderflow', 'مسار الطلبات'\]\)/.test(of), 'orderflow.js هو اللي بيضيف البند');
ok(/ORDER-FLOW-NAV/.test(of), 'تعليق السبب موجود');
ok(/typeof NAV !== 'undefined'/.test(of), 'البند بيتضاف بأمان');
console.log('PASS orderflow-nav-flag (' + n + ' checks)');
