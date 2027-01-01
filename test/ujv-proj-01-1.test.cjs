'use strict';
// UJ-PROJ-01-1 — الحالة والموعد: حالة بافتراضي «نشط» + موعد انتهاء + ألوان وفلتر
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-PROJ-01-1');
const M = N.req('meta');
const P = M.entities.projects;
const f = (k) => P.fields.find((x) => x.k === k);
const st = f('status');
N.ok(!!st && st.opts === 'project_status' && st.def === 'نشط', 'الحالة من قايمة project_status والافتراضي «نشط»', st);
N.ok(st.filter === 'select', 'الحالة بتتفلتر في الشاشة', st.filter);
const b = P.badge_status || {};
N.ok(!!b['نشط'] && !!b['متوقف'] && !!b['منتهي'], 'لكل حالة لون', b);
N.ok(f('due').t === 'date', 'موعد الانتهاء حقل تاريخ', f('due'));
const L = (M.FIXED && M.FIXED.project_status) || [];
N.ok(L.length === 3 && L.includes('نشط') && L.includes('متوقف') && L.includes('منتهي'), 'قايمة حالات المشروع: نشط/متوقف/منتهي', L);
N.done();
