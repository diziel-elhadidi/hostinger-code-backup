'use strict';
// GATES-KEYED-ON-FREE-TEXT: تهجئة مختلفة للحالة (ملغي/ملغى) ماتفتحش بوابة التسليم
const N = require('./_named')('GATES-KEYED-ON-FREE-TEXT');
N.boot();
const DG = N.req('delivergate');
for (const st of ['ملغاة', 'ملغي', 'ملغى']) {
  const comp = { maps: { ops: new Map([['OP-1', { code: 'OP-1', status: st, c_cur: 'جنيه', cinv: 100, client_price: 100 }]]), off: new Map() } };
  const r = DG.check('OP-1', comp, { paidFor: () => 0 });
  N.ok(r && r.ok === false && r.why === 'CANCELED', 'نقلة حالتها «' + st + '» بترفضها بوابة التسليم كملغاة', r);
}
N.done();
