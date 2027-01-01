'use strict';
// UJ-DEP-26 — بوابة الديبوزيت قبل التحرك (movegate.readiness): الشروط كلها بتظهر، والناقص بيمنع
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-DEP-26');
const { readiness } = N.req('movegate');
const base = { stage_no: 4, has_truck: true, has_driver: true, client_ok: 'موافق', accept_state: 'accepted', today: '2026-12-22',
  deposit: { mode: 'block', required: 1000, collected: 750, missing: 250, cur: 'EGP', deposit_pct: 10 } };
const r1 = readiness(base);
N.ok(r1.can_move === false, 'ديبوزيت ناقص ٢٥٠ → مفيش تحرك', r1.blockers);
const dep = (r1.conditions || []).find((c) => c.key === 'deposit');
N.ok(!!dep && dep.ok === false, 'شرط الديبوزيت موجود وفاشل', dep);
N.ok(!!dep && dep.required === 1000 && dep.collected === 750 && dep.missing === 250 && dep.currency === 'EGP' && dep.mode === 'block' && dep.percent === 10,
  'الشرط بيرجّع المطلوب والمتحصل والناقص والعملة والوضع والنسبة', dep);
const r2 = readiness(Object.assign({}, base, { deposit: { mode: 'block', required: 1000, collected: 1000, missing: 0, cur: 'EGP', deposit_pct: 10 } }));
N.ok(r2.can_move === true, 'الديبوزيت اتكمل → التحرك مسموح', r2.blockers);
const r3 = readiness(Object.assign({}, base, { deposit: { mode: 'warn', required: 1000, collected: 0, missing: 1000, cur: 'EGP', deposit_pct: 10 } }));
N.ok(r3.can_move === true, 'وضع warn بيسجل ومبيوقفش التحرك', r3.blockers);
const r4 = readiness(Object.assign({}, base, { deposit: { mode: 'block', error: 'قراءة التحصيل وقعت' } }));
N.ok(r4.can_move === false, 'فشل فحص الديبوزيت بيقفل البوابة (fail-closed)', r4.blockers);
const r5 = readiness(Object.assign({}, base, { stage_no: 5 }));
N.ok(r5.already_moved === true && r5.can_move === false, 'النقلة اللي اتحركت خلاص مفيش تحرك تاني', { a: r5.already_moved, c: r5.can_move });
const r6 = readiness(Object.assign({}, base, { has_driver: false }));
N.ok(r6.can_move === false && (r6.blockers || []).some((b) => b.key === 'assign'), 'سواق ناقص → شرط الإسناد فاشل', r6.blockers);
N.done();
