'use strict';
// MERGE-DROPPED-CODE: kaVolumeTiers/kaDiscount (ضاعوا في دمج 7510e25f) موجودين في pricing — keyaccounts بيناديهم.
const N = require('./_named')('MERGE-DROPPED-CODE');
N.boot();
const PR = N.req('pricing');
for (const f of ['kaVolumeTiers', 'kaDiscount']) N.ok(typeof PR[f] === 'function', f + ' متصدّرة من pricing', typeof PR[f]);
let r = null, e = null;
try { r = PR.kaDiscount(1000, []); } catch (x) { e = x; }
N.ok(!e, 'نداء kaDiscount مابيرميش', e && e.message);
N.done();
