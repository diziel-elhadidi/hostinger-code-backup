'use strict';
// UJ-PLAN-5 — تحويل الخطة لطلب بضغطة واحدة
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-5');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p, offers } = boot();
const a = p.create('CL01', PLAN, 'c');
const r = p.order('CL01', a.id, {}, 'c');
N.ok(!!r && r.offer === 'OF1', 'الطلب اتعمل من الخطة', r && r.offer);
N.ok(offers.length === 1 && offers[0].from_place === PLAN.from_place && offers[0].tons === 20, 'الطلب واخد نفس مسار الخطة وحمولتها', offers[0]);
N.ok(p.get('CL01', a.id).locked === true, 'الخطة اتقفلت بعد الطلب', p.get('CL01', a.id).locked);
let t = null; try { p.order('CL01', a.id, {}, 'c'); } catch (e) { t = e; }
N.ok(!!t && t.status === 409, 'طلب تاني من نفس الخطة المتفلقة بيترفض', t && t.message);
N.done();
