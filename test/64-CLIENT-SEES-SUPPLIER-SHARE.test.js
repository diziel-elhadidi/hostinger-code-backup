'use strict';
// CLIENT-SEES-SUPPLIER-SHARE (٣٠/١٢/٢٠٢٦): بلوك إقفال الرحلة عند العميل كان بيوريّ «حق صاحب العربية ١٩٬٥٠٠».
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('✗ ' + m); } else console.log('✓ ' + m); };
const P = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok(/CLIENT-SEES-SUPPLIER-SHARE/.test(P), '١) البند معلَّم');
ok(/owner: \{ locked: !!_own\.locked \}/.test(P), '٢) العميل بياخد locked بس مش المبلغ');
ok(!/owner: _own,/.test(P), '٣) مفيش تمرير لكائن حق صاحب العربية كامل للعميل');
ok(!/owner: \{ locked: !!_own\.locked, amount/.test(P), '٤) مفيش amount في بلوك العميل');
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
