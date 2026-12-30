'use strict';
// EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: عميل من غير فئة مايتعفيش من العربون قبل التحرك.
const N = require('./_named')('EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT');
N.boot();
const PG = N.req('paygate');
const comp = (cls) => ({ maps: { ops: new Map([['OP-E', { code: 'OP-E', status: 'تحت التشغيل', c_class: cls, client_price: 1000, c_cur: 'EGP' }]]) }, R: { ledger: [] } });
for (const [cls, label] of [['', 'فئة فاضية'], [' ', 'مسافة']]) {
  const r = PG.checkMove('OP-E', comp(cls));
  N.ok(r.ok === false && r.why !== 'CLIENT_EXEMPT', label + ' = البوابة مقفولة (بيدفع عربون)', JSON.stringify(r));
}
N.done();
