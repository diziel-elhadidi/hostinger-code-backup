'use strict';
// UJ-PLAN-11 — نسخ الخطة وتعديلها من غير ما الأصل يتغير
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-11');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', PLAN, 'c');
const cp = p.copy('CL01', a.id, 'c');
N.ok(cp.id !== a.id && /\(نسخة\)$/.test(cp.name), 'نسخة بكود جديد واسم واضح', cp.name);
const up = p.update('CL01', cp.id, { tons: 25 }, 'c');
N.ok(up.tons === 25 && up.est_price === 2500, 'التعديل بيغير الحمولة والسعر', [up.tons, up.est_price]);
N.ok(p.get('CL01', a.id).tons === 20, 'الأصل زي ما هو', p.get('CL01', a.id).tons);
const used = p.create('CL01', PLAN, 'c'); p.order('CL01', used.id, {}, 'c');
let t = null; try { p.update('CL01', used.id, { tons: 30 }, 'c'); } catch (e) { t = e; }
N.ok(!!t && t.status === 409, 'تعديل الخطة المستخدمة ممنوع', t && t.message);
const cp2 = p.copy('CL01', used.id, 'c');
N.ok(cp2.locked === false, 'نسخة الخطة المستخدمة مفتوحة', cp2.locked);
N.done();
