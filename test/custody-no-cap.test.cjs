'use strict';
// test/custody-no-cap.test.cjs — بند CUSTODY-NO-CAP — الكود اللي حط السقف: b07fe179.
// الكوميت اللي في الجدول (13cfbd3) تيست بس، فالإثبات على كوميت السقف نفسه.
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
let C = null;
try { C = require('../custodycap'); } catch (e) { console.log('x موديول custodycap مش موجود — مفيش سقف'); console.log('0 ok · 1 bad'); process.exit(1); }
const comp = { maps: { ops: new Map([['OP1', { code: 'OP1', client_price: 10000 }]]) } };
const paid = () => ({ collected: 10000 });
let c = C.check({ amount: 6000, side: 'المورد فقط', operation: 'OP1' }, { comp, paidFor: paid });
ok(c.ok === true && c.cap === 6000, 'عهدة ٦٬٠٠٠ = ٦٠٪ بالظبط → مسموحة', JSON.stringify(c));
c = C.check({ amount: 6000.01, side: 'المورد فقط', operation: 'OP1' }, { comp, paidFor: paid });
ok(c.ok === false && c.why === 'OVER_PCT', 'قِرش واحد فوق ٦٠٪ → مرفوضة', JSON.stringify(c));
c = C.check({ amount: 5000, side: 'العميل فقط', operation: 'OP1' }, { comp, paidFor: paid });
ok(c.ok === true && c.why === 'NOT_A_PAYOUT', 'عهدة «العميل فقط» مفيش عليها سقف صرف', JSON.stringify(c));
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(srv.includes("custodycap').assert("), 'السقف مفروض جوه prepare في server.js', '');
console.log('\n' + pass + ' ok · ' + fail + ' bad');
process.exit(fail ? 1 : 0);
