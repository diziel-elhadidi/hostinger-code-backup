'use strict';
// UJ-ROLES-ALLOWS: roles.allows موجودة وبتحكم — قرار الأقساط كان بيقع ٥٠٠ لأنها مش موجودة.
const N = require('./_named')('UJ-ROLES-ALLOWS');
N.boot();
const R = N.req('roles');
const call = (u) => { try { return R.allows(u, { installments: ['accountant', 'admin'] }, 'installments'); } catch (e) { return 'رمت: ' + e.message; } };
N.ok(call({ username: 'a', role: 'admin' }) === true, 'المدير مسموح له', String(call({ role: 'admin' })));
N.ok(call({ username: 'd', role: 'driver' }) === false, 'السواق مش مسموح له', String(call({ role: 'driver' })));
N.done();
