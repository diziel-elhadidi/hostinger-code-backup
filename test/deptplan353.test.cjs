'use strict';
// test/deptplan353.test.cjs — بند ٣٥٣: أي فرق بين رقم القسم وخطته لازم تفسير مكتوب.
const DP = require('../deptplan');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const v1 = DP.variance(100, 120), v2 = DP.variance(100, 80), v3 = DP.variance(100, 100);
ok(v1.diff === 20 && v1.over === true && v1.pct === 20, 'فرق زيادة ٢٠٪ محسوب صح', JSON.stringify(v1));
ok(v2.diff === -20 && v2.under === true && v2.pct === -20, 'فرق نقص ٢٠٪ محسوب صح', JSON.stringify(v2));
ok(v3.diff === 0, 'مطابق للخطة = فرق صفر');
ok(DP.variance(0, 5).pct === null, 'خطة صفر: النسبة null مش قسمة على صفر');
ok(DP.needsExplanation({ target: 100, actual: 120 }) === true, 'فرق من غير تفسير → محتاج تفسير');
ok(DP.needsExplanation({ target: 100, actual: 100 }) === false, 'مفيش فرق → مش محتاج تفسير');
ok(DP.needsExplanation({ target: 100, actual: 120, explained_at: '2026-12-18' }) === false, 'فرق مفسّر → خلاص');
let e = null; try { DP.explain({}, { username: 'ops1' }, 'قصير'); } catch (x) { e = x; }
ok(!!e && e.code === 'NEED_NOTE', 'تفسير أقصر من ١٠ حروف → مرفوض', e && e.code);
const ex = DP.explain({}, { username: 'ops1' }, 'عطلة في مصنع العميل أوقفت نقلتين');
ok(ex.explained_by === 'ops1' && !!ex.explained_at && /عطلة/.test(ex.explain_note), 'التفسير بيسجل مين وامتى والنص', JSON.stringify(ex));
ok(DP.pending([{ target: 10, actual: 12 }, { target: 10, actual: 10 }, { target: 10, actual: 8, explained_at: '2026-12-18' }]).length === 1, 'pending بترجع اللي محتاج تفسير بس');
console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
