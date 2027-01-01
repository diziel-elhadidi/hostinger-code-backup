'use strict';
// ============================================================================
// test/UJ-LOAD-05.test.js — البند: UJ-LOAD-05 «مراجعة العطلة اللي عدّت السماح أو علامة خارج الترتيب»
//   الشرط: العطلة بترفع علامة مراجعة بسبب مكتوب لما (أ) علامة مرحلة بتتسجل خارج الترتيب،
//   (ب) العطلة تعدّي السماح. والنقلة السليمة مالهاش علامة. (dwell.js:102-147)
//   node test/UJ-LOAD-05.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('dwell05');
const T = H.harness('UJ-LOAD-05');
const DW = require('../dwell');
// السماح: ٦ ساعات تحميل وتفريغ (زي الإعدادات الافتراضية في المنتج) — من غيره السماح صفر فكل عطلة "زيادة"
for (const [k, v] of [['det_free_hours_load', 6], ['det_free_hours_unload', 6]]) B.D.db.prepare('INSERT OR REPLACE INTO settings (k,v) VALUES (?,?)').run(k, JSON.stringify(v));
B.D.bump();   // إعدادات العطلة بتتقري من الكاش — لازم إعادة تحميل بعد الكتابة

const mk = (code, marks) => {
  B.ins('operations', { code, client: 'CD-DW', status: 'جاري التنفيذ', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه', dwell_json: JSON.stringify({ marks }) });
  return DW.compute(B.D.db.prepare('SELECT * FROM operations WHERE code=?').get(code));
};
const M = (at) => ({ at, by: 'driver1', role: 'driver' });

// (١) خارج الترتيب: «خلص التحميل» قبل «وصل التحميل»
const a = mk('OP-DW1', { load_done: M('2026-12-29T08:00:00Z'), load_arrived: M('2026-12-29T10:00:00Z') });
T.ok(a.review.needs === true, 'UJ-LOAD-05: العلامة خارج الترتيب بترفع مراجعة', JSON.stringify(a.review.reasons).slice(0, 160));
T.ok(a.review.reasons.some((r) => r.kind === 'out_of_order' && /قبل/.test(r.detail)), 'UJ-LOAD-05: سبب المراجعة مكتوب بالعربي (اتسجلت قبل)', JSON.stringify(a.review.reasons.map((r) => r.detail)).slice(0, 200));
T.ok(a.flagged.length > 0, 'UJ-LOAD-05: المرحلة المتأخرة متعلّمة', JSON.stringify(a.flagged));

// (٢) خلاص من غير وصول على نفس الجهة
const b = mk('OP-DW2', { unload_done: M('2026-12-30T09:00:00Z') });
T.ok(b.review.reasons.some((r) => r.kind === 'out_of_order' && r.stage === 'unload_done'), 'UJ-LOAD-05: «خلص التفريغ» من غير «وصل التفريغ» = مراجعة', JSON.stringify(b.review.reasons).slice(0, 160));

// (٣) عطلة عدّت السماح: واقف من ٨ الصبح لـ٨ بالليل (١٢ ساعة، السماح ٦)
const c = mk('OP-DW3', { load_arrived: M('2026-12-29T08:00:00Z'), load_done: M('2026-12-29T20:00:00Z') });
const over = c.review.reasons.filter((r) => r.kind === 'dwell_over_free');
T.ok(over.length === 1 && over[0].hours > 0, 'UJ-LOAD-05: العطلة اللي عدّت السماح بترفع مراجعة بسببها', JSON.stringify(c.review.reasons).slice(0, 200));
T.ok(over.length === 1 && over[0].blocks >= 1, 'UJ-LOAD-05: البلوكات المحسوبة ظاهرة على سبب المراجعة', JSON.stringify(over[0] || {}).slice(0, 160));
T.ok(c.state === 'تحتاج مراجعة', 'UJ-LOAD-05: حالة العطلة = «تحتاج مراجعة»', c.state);

// (٤) نقلة سليمة: وصل ٨ وخلص ١٠ = ساعتين (تحت السماح) ⇒ مفيش مراجعة
const d = mk('OP-DW4', { load_arrived: M('2026-12-29T08:00:00Z'), load_done: M('2026-12-29T10:00:00Z') });
T.ok(d.review.needs === false && d.state === 'مسجّلة', 'UJ-LOAD-05: النقلة السليمة مالهاش علامة مراجعة', JSON.stringify({ needs: d.review.needs, state: d.state }));
T.done();
