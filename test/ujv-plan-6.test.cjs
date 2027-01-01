'use strict';
// UJ-PLAN-6 — مشاركة الخطة: لينك صفحة عامة بتوكن، وبيتقرا بالتوكن
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PLAN-6');
const { boot, PLAN } = require('./ujplan-harness.cjs');
const { p } = boot();
const a = p.create('CL01', PLAN, 'c');
const s = p.share('CL01', a.id, 'c');
N.ok(s.ok === true && /^\/plan\.html\?t=[a-f0-9]{32}$/.test(s.url), 'لينك مشاركة بتوكن ٣٢ حرف', s && s.url);
const pub = p.byToken(s.token);
N.ok(!!pub && pub.from_place === PLAN.from_place && pub.to_place === PLAN.to_place && pub.tons === 20, 'اللينك بيرجّع بيانات الخطة', pub);
N.ok(pub.est_price === 2000, 'السعر التقديري ظاهر في المشاركة', pub && pub.est_price);
N.ok(p.byToken('abc') === null, 'توكن غلط مبيرجّعش حاجة', p.byToken('abc'));
const s2 = p.share('CL01', a.id, 'c');
N.ok(s2.token === s.token, 'نفس التوكن لو اتشاركت تاني', [s.token, s2.token]);
p.unshare('CL01', a.id, 'c');
N.ok(p.byToken(s.token) === null, 'إلغاء المشاركة بيقفل اللينك', true);
N.done();
