'use strict';
// test/UJ-DOCS-ROLES-GATE-1230.test.js — بوابة الأدوار على /api/portal/docs (٣٠ ديسمبر ٢٠٢٦، بند ب)
//   الحارس في server.js كان بيسمح للوكيل بـ agent/legal/terms بس، وللسواق بـ driver/docs — فالبوابة كانت 403.
//   node test/UJ-DOCS-ROLES-GATE-1230.test.js
const _os = require('node:os'), _fs = require('node:fs'), _p = require('node:path');
const _dir = _p.join(_os.tmpdir(), 'dz-test-docsgate-' + process.pid);
_fs.mkdirSync(_dir, { recursive: true }); _fs.writeFileSync(_p.join(_dir, '.drill'), '');
process.env.DATA_DIR = _dir;
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

let S;
try { S = require('../server'); } catch (e) { console.log('✗ تحميل server.js فشل: ' + (e && e.message)); process.exit(1); }
const A = S.allowsPortalDocs;
if (typeof A !== 'function') { console.log('✗ allowsPortalDocs مش مصدَّرة'); process.exit(1); }

const docs = ['portal', 'docs'];
ok(A('agent', docs) === true, 'الوكيل بيعدي على /api/portal/docs');
ok(A('driver', docs) === true, 'السواق بيعدي على /api/portal/docs');
ok(A('portal', docs) === true, 'البوابة (مالك/مزود/عميل) زي ما كانت');
ok(A('admin', docs) === false, 'أدوار تانية (admin) مش بتاخد استثناء من الحارس ده');
ok(A('agent', ['portal', 'me']) === false, 'الاستثناء على المستندات بس — مش كل /api/portal/*');
ok(A('driver', ['portal', 'home']) === false, 'السواق مش بياخد /api/portal/home بالاستثناء ده');
ok(A('agent', ['agent', 'quotes']) === false, 'مسارات الوكيل التانية مش داخلة في الاستثناء');
ok(A('agent', []) === false && A(null, docs) === false, 'مدخلات ناقصة بترجع false مش بترمي');

console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ' + pass + ' ✓ / ' + fail + ' ✗ — UJ-DOCS-ROLES-GATE-1230');
process.exit(fail ? 1 : 0);
