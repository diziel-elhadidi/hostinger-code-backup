'use strict';
// COLLECT-GUARD-FAIL-CLOSED: لو قراءة بيانات التحصيل وقعت، collect.guard (وضع المنع) يرجّع رفض واضح — مايرميش خطأ خام ومايعدّيش.
const N = require('./_named')('COLLECT-GUARD-FAIL-CLOSED');
const D = N.boot();
const C = N.req('collect');
D.setSetting && D.setSetting('service_stop_mode', 'block');
const real = D.getSettings();
C.setDb({ db: { prepare: () => { throw new Error('disk I/O error'); } }, getSettings: () => Object.assign({}, real, { service_stop_mode: 'block' }), noTest: () => '', audit: () => {} });
let threw = null, r = null;
try { r = C.guard('CL-TEST-1', { username: 'ops1' }, {}); } catch (e) { threw = e; }
N.ok(!threw, 'البوابة مابترميش خطأ خام لما القراءة تفشل', threw && threw.message);
N.ok(!!r && r.ok === false && r.read_failed === true, 'وضع المنع: رفض بسبب فشل القراءة (fail-closed)', JSON.stringify(r));
N.done();
