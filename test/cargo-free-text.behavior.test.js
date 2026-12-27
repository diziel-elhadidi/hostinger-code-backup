'use strict';
// ============================================================================
// test/cargo-free-text.behavior.test.js — CARGO-FREE-TEXT
//   العيب: نوع البضاعة كان بيتخزن نص حر زي ما المستخدم كتبه، فالبوليصة مابتعررفش
//   نوع البضاعة المعياري ولا قواعد السلامة المرتبطة بيه.
//   الإصلاح `c1cc4607`: `buildSnapshot` بيحوّل النص لكود معياري (cargotypes.resolve)
//   وبياخد `safety_rules` من جدول cargo_types، واللافتة العربية للعرض.
// ============================================================================
const H = require('./_evharness').boot('cargofree');
const D = H.D;
const B = require('../bol');

// جدول أنواع البضاعة: النوع المعياري STEEL + قواعد سلامته
H.ins('cargo_types', { code: 'STEEL', name_ar: 'حديد وصلب', active: 1, safety_rules: 'ربط الحمولة بأحزمة معدنية — ممنوع الوقوف على الحمولة' });

const trip = { code: 'OP-1', cargo: 'حديد', tons: 10, client: 'C1', from_place: 'القاهرة', to_place: 'الإسكندرية', date: '2026-12-02' };
const s = B.buildSnapshot(trip);
H.ok(!!s, 'CARGO-FREE-TEXT: لقطة البوليصة اتبنت', !!s);
const cg = (s && s.cargo) || {};
H.ok(String(cg.code || '') === 'STEEL', 'CARGO-FREE-TEXT: نوع البضاعة اتخزن كود معياري (STEEL) مش نص حر', cg.code);
H.ok(String(cg.desc || '') === 'حديد وصلب', 'CARGO-FREE-TEXT: اللافتة العربية بقت الاسم المعياري', cg.desc);
H.ok(/أحزمة معدنية/.test(String(cg.safety || '')), 'CARGO-FREE-TEXT: قواعد السلامة من cargo_types وصلت للبوليصة', cg.safety);

// نص مش في القايمة يفضل زي ما هو (مفيش كسر)
const s2 = B.buildSnapshot({ code: 'OP-2', cargo: 'بضاعة غريبة مش في القايمة', tons: 5, client: 'C1', from_place: 'القاهرة', to_place: 'أسوان', date: '2026-12-03' });
const cg2 = (s2 && s2.cargo) || {};
H.ok(String(cg2.desc || '') === 'بضاعة غريبة مش في القايمة', 'CARGO-FREE-TEXT: النص غير المعروف بيفضل زي ما هو', cg2.desc);

H.done('CARGO-FREE-TEXT');
