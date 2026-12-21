'use strict';
// UJ-PLAN-6 — مشاركة الخطة
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', PLAN, 'c');
const s = p.share('CL01', a.id, 'c');
ok(/^[a-f0-9]{32}$/.test(s.token), 'التوكن ٣٢ حرف');
ok(s.url === '/plan.html?t=' + s.token, 'لينك المشاركة صح');
const v = p.byToken(s.token);
ok(v && v.from_place === PLAN.from_place && v.est_price === 2000, 'اللينك بيعرض الخطة والسعر');
ok(!('party_code' in v) && !('id' in v), 'اللينك مش بيكشف كود العميل ولا رقم الخطة');
ok(p.byToken('x'.repeat(32)) === null, 'توكن غلط بيرجع فاضي');
const again = p.share('CL01', a.id, 'c');
ok(again.token === s.token, 'المشاركة التانية بنفس التوكن');
p.unshare('CL01', a.id, 'c');
ok(p.byToken(s.token) === null, 'بعد الإلغاء اللينك مبيشتغلش');
finish();
