'use strict';
// test/uj-exp-01-4-time-at-loading.test.js — UJ-EXP-01-4 «مكان العهدة ووقتها» تحت UJ-EXP-01 (C-UJ-EXP-01-4)
// القرار: العهدة بتتاخد في موقع التحميل. وقت عهدة مكتوب بإيد قبل وصول العربية للتحميل
// (زي ما كان بيحصل مع فتح النقلة) مايعدّيش شرط «مكان العهدة ووقتها» في بوابة التحرك.
const H = require('./_ujops');
const { D } = H.boot('exp014time');
const CF = require('../custodyflow');
const t = H.harness();

const s = H.seed(D);
const cu = H.seedCustody(D, s);          // الوصول للتحميل ٢٠٢٦-١٢-٢٠ ٠٦:١٥Z
const pt = () => CF.gate(s.op).conditions.find((c) => c.key === 'place_time');

D.db.prepare("UPDATE custody SET custody_place='القاهرة', custody_at='2026-12-19T22:00:00.000Z' WHERE code=?").run(cu);
t.ok('وقت عهدة قبل الوصول للتحميل ⇒ الشرط مش متحقق', pt().ok === false, JSON.stringify(pt()));
t.ok('السبب مكتوب: قبل وصول العربية للتحميل', /قبل وصول العربية للتحميل/.test(pt().reason || ''), pt().reason);

D.db.prepare("UPDATE custody SET custody_at='امبارح الصبح' WHERE code=?").run(cu);
t.ok('وقت عهدة مش تاريخ ⇒ الشرط مش متحقق', pt().ok === false && /مش تاريخ صحيح/.test(pt().reason || ''), JSON.stringify(pt()));

D.db.prepare("UPDATE custody SET custody_at='2026-12-20T06:40:00.000Z' WHERE code=?").run(cu);
t.ok('وقت عهدة بعد الوصول للتحميل ⇒ الشرط متحقق', pt().ok === true, JSON.stringify(pt()));

D.db.prepare("UPDATE custody SET custody_at='2026-12-20T06:15:00.000Z' WHERE code=?").run(cu);
t.ok('وقت العهدة = وقت الوصول بالظبط ⇒ متحقق', pt().ok === true, JSON.stringify(pt()));

D.db.prepare("UPDATE custody SET custody_at=NULL WHERE code=?").run(cu);
CF.sync(s.op);
t.ok('الوقت الفاضي بيتعبى من الوصول والشرط يتحقق', pt().ok === true, JSON.stringify(pt()));

t.done();
