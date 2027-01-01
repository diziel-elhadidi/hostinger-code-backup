'use strict';
// ============================================================================
// test/AXLE-WEIGH-WARN-TABLE.test.js — البند: AXLE-WEIGH-WARN-TABLE
//   العيب القديم: بوابة وزن الميزان كانت بتسجّل في جدول الحمولة المخططة (axleload)، فتحذيرات
//   الوزن الفعلي تختلط بالمخططة. قرار محمد ٢٥ ديسمبر: كل بوابة ليها جدولها dz_<name>_warn.
//   الشرط: تحذير وزن الميزان بيروح dz_axleweigh_warn وبس، والمخططة dz_axleload_warn وبس.
//   node test/AXLE-WEIGH-WARN-TABLE.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('axleweigh');
const T = H.harness('AXLE-WEIGH-WARN-TABLE');
const WG = require('../warngate');

const set = (k, v) => { B.D.db.prepare('INSERT OR REPLACE INTO settings (k,v) VALUES (?,?)').run(k, JSON.stringify(v)); B.D.bump(); };
set('axleweigh_gate_mode', 'warn');
set('axleload_gate_mode', 'warn');

// الجدول بيتعمل أول كتابة — غيابه = صفر صفوف (مش خطأ)
const cnt = (t) => { try { return B.D.db.prepare('SELECT COUNT(*) c FROM ' + t).get().c; } catch (e) { return 0; } };

// (١) تحذير وزن الميزان
WG.gate('axleweigh', true, 'OP-AW', { side: 'weigh', truck: 'TR-AW', limit: 30, weight: 34, pct: 13 });
T.ok(cnt('dz_axleweigh_warn') === 1, 'AXLE-WEIGH-WARN-TABLE: تحذير وزن الميزان اتسجل في dz_axleweigh_warn', String(cnt('dz_axleweigh_warn')));
T.ok(cnt('dz_axleload_warn') === 0, 'AXLE-WEIGH-WARN-TABLE: ماحصلش خلط في جدول الحمولة المخططة', String(cnt('dz_axleload_warn')));

// (٢) تحذير الحمولة المخططة
WG.gate('axleload', true, 'OP-AL', { side: 'plan', truck: 'TR-AL', limit: 30, weight: 33, pct: 10 });
T.ok(cnt('dz_axleload_warn') === 1, 'AXLE-WEIGH-WARN-TABLE: تحذير الحمولة المخططة اتسجل في dz_axleload_warn', String(cnt('dz_axleload_warn')));
T.ok(cnt('dz_axleweigh_warn') === 1, 'AXLE-WEIGH-WARN-TABLE: جدول الميزان مازادش بالحمولة المخططة', String(cnt('dz_axleweigh_warn')));

// (٣) في وضع المنع: مفيش تسجيل في جدول التحذيرات (بيمنع مش يسجل)
set('axleweigh_gate_mode', 'block');
const blocked = (() => { try { return WG.gate('axleweigh', true, 'OP-AW2', { side: 'weigh', truck: 'TR-AW', limit: 30, weight: 40, pct: 33 }); } catch (e) { return { threw: (e && (e.status || e.message)) || 'x' }; } })();
T.ok(!!blocked && (blocked.blocked === true || blocked.ok === false || !!blocked.threw), 'AXLE-WEIGH-WARN-TABLE: وضع المنع بيمنع فعلًا', JSON.stringify(blocked).slice(0, 100));
T.ok(cnt('dz_axleweigh_warn') === 1, 'AXLE-WEIGH-WARN-TABLE: وضع المنع مابيسجلش في جدول التحذيرات', String(cnt('dz_axleweigh_warn')));
T.done();
