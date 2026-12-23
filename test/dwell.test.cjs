'use strict';
/* العطلة (dwell) — الأرقام اللي السواق والتشغيل بيشوفوها.
   node test/dwell.test.cjs  ·  من غير سيرفر: قاعدة SQLite في الذاكرة + إعدادات محقونة. */
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const mem = new DatabaseSync(':memory:');
const settings = { free_load_hours: 6, free_unload_hours: 6, dwell_block_hours: 6, dwell_block_fee_egp: 500 };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, children: [], paths: [],
  exports: { db: mem, getSettings: () => settings, audit: () => {} } };

const DW = require('../dwell');
DW.ensure();

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   - ' + m); } else { fail++; console.log('FAIL - ' + m); } };

const T = (h) => new Date(Date.UTC(2026, 11, 18, 4 + h, 0, 0)).toISOString();
const row = (marks, acks) => ({ code: 'OP-1', dwell_json: JSON.stringify({ marks, acks }) });
const M = (h, by) => ({ at: T(h), by: by || 'drv1', role: 'driver' });

// ١) تحميل ٧ ساعات مع ٦ مجانية = ساعة زيادة = بلوك واحد
let r = DW.compute(row({ load_arrived: M(0), load_done: M(7) }, {}));
ok(r.hours.load === 1, 'زيادة التحميل = ساعة واحدة (' + r.hours.load + ')');
ok(r.blocks.load === 1, 'بلوكات التحميل = ١ (' + r.blocks.load + ')');
ok(r.billable_blocks === 1, 'إجمالي البلوكات = ١');
ok(r.fee_egp === 500, 'الرسم = 500 (' + r.fee_egp + ')');
// 2026-12-24: تحديث تيست بسبب كوميت أحدث — a61769b0 (2026-12-19) «إلغاء تأكيد العميل لكل علامة + مراجعة جديدة».
// الحالة بقت من المراجعة: «من غير علامات» / «تحتاج مراجعة» / «مسجّلة».
ok(r.state === 'تحتاج مراجعة', 'زيادة عدّت السماح = «تحتاج مراجعة» (' + r.state + ')');
ok(r.review.reasons.some((x) => x.kind === 'dwell_over_free' && x.side === 'load'), 'سبب المراجعة: عطلة عدّت السماح المجاني');

// ٢) ١٣ ساعة = ٧ زيادة = بلوكين (ceil 7/6)
r = DW.compute(row({ load_arrived: M(0), load_done: M(13) }, {}));
ok(r.hours.load === 7 && r.blocks.load === 2, '١٣ ساعة = ٧ زيادة = بلوكين (' + r.blocks.load + ')');

// ٣) جوه المسموح = صفر رسم
r = DW.compute(row({ load_arrived: M(0), load_done: M(6) }, {}));
ok(r.blocks.load === 0 && r.fee_egp === 0, '٦ ساعات بالظبط = صفر رسم');

// ٤) تأكيد العميل بنفس الوقت = «مؤكدة»
r = DW.compute(row({ load_arrived: M(0), load_done: M(7) }, { load_done: { at: T(7), by: 'client1' } }));
// a61769b0: تأكيد العميل اتلغى — السواق هو اللي بيوثّق، ومفيش دلتا مع العميل.
ok(r.state === 'تحتاج مراجعة', 'تأكيد عميل ما بيغيّرش الحالة (' + r.state + ')');
ok(!('load_done' in r.deltas) || r.deltas.load_done == null, 'مفيش دلتا تأكيد عميل (' + JSON.stringify(r.deltas) + ')');

// ٥) فرق أكتر من ٣٠ دقيقة = «فيها فرق» ومتعلّم
r = DW.compute(row({ load_arrived: M(0), load_done: M(7) }, { load_done: { at: T(8), by: 'client1' } }));
ok(r.flagged.indexOf('load_done') >= 0, 'فرق ٦٠ دقيقة بيتعلّم flagged');
ok(r.state === 'تحتاج مراجعة', 'الحالة من المراجعة مش من تأكيد العميل (' + r.state + ')');
ok(r.review.needs === true, 'المراجعة مطلوبة');

// ٦) خصم بمبلغ وبنسبة، والإجمالي ما يقلبش سالب
r = DW.compute(Object.assign(row({ load_arrived: M(0), load_done: M(13) }, {}), { dwell_discount_egp: 200 }));
ok(r.fee_before_discount === 1000 && r.fee_egp === 800, 'خصم ٢٠٠ من ١٠٠٠ = ٨٠٠ (' + r.fee_egp + ')');
r = DW.compute(Object.assign(row({ load_arrived: M(0), load_done: M(13) }, {}), { dwell_discount_egp: 99999 }));
ok(r.fee_egp === 0, 'خصم أكبر من الإجمالي = صفر مش سالب (' + r.fee_egp + ')');

// ٧) إعدادات مختلفة بتتقرأ (مش أرقام مثبتة في الكود)
settings.dwell_block_fee_egp = 750;
r = DW.compute(row({ load_arrived: M(0), load_done: M(7) }, {}));
ok(r.fee_egp === 750, 'الرسم بيتبع إعداد dwell_block_fee_egp (' + r.fee_egp + ')');
settings.dwell_block_fee_egp = 500;

// ٨) مفيش علامات = صفر
r = DW.compute(row({}, {}));
ok(r.has_marks === false && r.fee_egp === 0, 'نقلة بلا علامات = صفر رسم');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
