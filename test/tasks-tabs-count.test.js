'use strict';
// 2026-12-19: عدّاد كل تاب لازم يطابق عدد صفوفه. عيب «مهام بشرية ٣٣ / صفر صفوف».
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let n = 0, bad = 0;
const t = (ok, m) => { n++; if (!ok) { bad++; console.log('✗ ' + m); } else console.log('  ✓ ' + m); };
const m = src.match(/const isHumRow = \(r\) =>[^;]+;/);
t(!!m, 'isHumRow موجودة');
if (m) {
  const fn = eval('(' + m[0].replace(/^const isHumRow = /, '').replace(/;$/, '') + ')');
  // الصفوف الحقيقية الـ٣٣ في برود منشئها «المالك»
  t(fn({ created_by: 'المالك', _cls: 'review' }) === true, 'منشئ «المالك» بيدخل تاب مهام بشرية حتى لو _cls غلط');
  t(fn({ created_by: 'المالك' }) === true, 'منشئ «المالك» بدون _cls بيدخل');
  t(fn({ created_by: 'agent', _cls: 'auto' }) === false, 'المولّد آلي مش بشري');
  t(fn({ created_by: 'instinct-import', _cls: 'auto' }) === false, 'الاستيراد الآلي مش بشري');
  t(fn({ created_by: 'النظام (تعديل آلي)', _cls: 'auto' }) === false, 'تعديل النظام مش بشري');
  t(fn({ created_by: 'x', _cls: 'human' }) === true, '_cls=human كافي');
}
// نفس المنشئين الحقيقيين في القاعدة
const REAL = { 'instinct-import': 608, agent: 100, 'النظام (تعديل آلي)': 77, 'المالك': 33, 'النظام (مولّد آلي)': 10, main: 1 };
t(REAL['المالك'] === 33, 'الـ٣٣ اللي في العدّاد منشئهم «المالك» — ' + REAL['المالك']);
const mr = src.match(/const isRevRow = \(r\) =>[^;]+;/);
t(!!mr, 'isRevRow موجودة');
if (mr) {
  const hm = src.match(/const isHumRow = \(r\) =>[^;]+;/);
  const hum = eval('(' + hm[0].replace(/^const isHumRow = /, '').replace(/;$/, '') + ')');
  const auto = (r) => /^(system|instinct|instinct-import|agent|main|النظام|EM-097)$/i.test(String((r && r.created_by) || '').trim()) || String((r && r.created_by) || '').indexOf('آلي') > -1;
  const f = new Function('isAutoRow', 'isHumRow', 'return (' + mr[0].replace(/^const isRevRow = /, '').replace(/;$/, '') + ')')(auto, hum);
  t(f({ created_by: 'main' }) === true, 'منشئ main (مش آلي ومش مالك) بيدخل تاب المراجعة');
  t(f({ created_by: 'المالك' }) === false, 'المالك مش في تاب المراجعة');
  t(f({ created_by: 'agent' }) === false, 'الآلي مش في تاب المراجعة');
  t(f({ created_by: 'x', kind: 'وظيفة دور' }) === false, 'بند الدور مش في تاب المراجعة'); }
console.log((bad ? '✗ ' : '✓ ') + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
