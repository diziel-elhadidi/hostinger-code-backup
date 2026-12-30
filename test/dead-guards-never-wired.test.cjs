'use strict';
// test/dead-guards-never-wired.test.cjs — بند DEAD-GUARDS-NEVER-WIRED — كوميت bd461d5.
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const calls = server.split("ownergate').checkTruck(").length - 1;
ok(calls >= 2, 'ownergate.checkTruck بيتنادى من server.js (إنشاء النقلة + تغيير العربية)', calls);
ok(server.includes("ownerlock').guardChange("), 'ownerlock.guardChange بيتنادى عند أي تعديل على النقلة', '');
const OG = require('../ownergate'); const OL = require('../ownerlock');
ok(typeof OG.checkTruck === 'function', 'ownergate.checkTruck موجودة', typeof OG.checkTruck);
ok(typeof OL.guardChange === 'function', 'ownerlock.guardChange موجودة', typeof OL.guardChange);
console.log('\n' + pass + ' ok · ' + fail + ' bad');
process.exit(fail ? 1 : 0);
