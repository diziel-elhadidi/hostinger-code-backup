'use strict';
// UJ-ORG-9 — أدوار العميل: مراجعة وتأكيد على الشاشة.
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const hits = (app.match(/أدوار العميل|أدوار المستخدمين|orgteam/g) || []).length;
ok(hits > 0, 'فيه شاشة/كود لأدوار العميل', 'public/app.js: صفر ذكر لأدوار العميل/orgteam');
console.log((fail ? 'FAIL' : 'PASS') + ' uj-org-9 ' + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
