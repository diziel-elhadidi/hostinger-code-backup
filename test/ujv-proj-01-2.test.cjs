'use strict';
// UJ-PROJ-01-2 — مكان المشروع: حقل مكان ظاهر + place_id مربوط بالأماكن
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PROJ-01-2');
const M = N.req('meta');
const P = M.entities.projects;
const f = (k) => P.fields.find((x) => x.k === k);
const pl = f('place');
N.ok(!!pl && pl.t === 'text', 'مكان المشروع حقل نصي', pl);
N.ok(!!pl && /المدينة|الموقع/.test(String(pl.hint || '')), 'الحقل موضّح بإنه مدينة/موقع', pl && pl.hint);
const pid = f('place_id');
N.ok(!!pid && pid.noform === true && pid.hidden === true, 'place_id مخفي عن الفورم (بيتسجل من الأماكن)', pid);
N.ok(!!f('internal') && f('internal').opts === 'yes_no' && f('internal').def === 'لا', 'المشروع الداخلي علم منفصل افتراضيًا «لا»', f('internal'));
N.done();
