'use strict';
// test/bol-print-follows-role.test.js — BOL-PRINT-BY-ROLE (٢٩ ديسمبر ٢٠٢٦)
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
ok(/const _copyKey = x\.kind === 'client' \? 'client' : x\.kind === 'owner' \? 'owner' : 'carrier';/.test(SRC), 'BOL-PRINT-BY-ROLE: النسخة بتتحدد من دور الطابع');
ok(/BOL\.printHtml\(Object\.assign\(\{\}, row, \{ signatures: sigs \}\), _copyKey,/.test(SRC), 'BOL-PRINT-BY-ROLE: الطباعة بقت بتمرر _copyKey');
ok(SRC.indexOf("BOL.printHtml(Object.assign({}, row, { signatures: sigs }), 'client',") < 0, 'BOL-PRINT-BY-ROLE: مفيش «client» ثابت في الطباعة');
console.log('\nbol-print-follows-role: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
