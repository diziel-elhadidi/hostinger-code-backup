'use strict';
// ============================================================================
// COMPUTE-SCOPE-400 · البوابة — عمود مش موجود في where يبقى ٤٠٠ مش خطأ سيرفر
//   القاعدة (طلب main ٢٢ ديسمبر): طلب المستخدم الغلط (عمود مش موجود / اسم عمود غير صالح)
//   بيرجع 400 برسالة مفهومة — مش no such column ولا 500. والعمود الصحيح بيمشي عادي.
//   node test/uj-compute-scope-400.test.js
// ============================================================================
const H = require('./_ujops');
const { D } = H.boot('cscope400');
const C = require('../compute');
const t = H.harness();

const opCode = (() => { try { const s = H.seed(D); return s.op; } catch (e) { return null; } })();

t.ok('٠) بيانات النقلات موجودة (شرط التيست نفسه)', () => {
  const n = D.db.prepare('SELECT COUNT(*) c FROM operations').get().c;
  if (!(n > 0)) throw new Error('مفيش نقلات في قاعدة التيست');
});

t.ok('١) عمود مش موجود في where ⇒ ٤٠٠ «عمود غير معروف»', () => {
  let e = null;
  try { C.computeAll({ scope: { entity: 'operations', where: { foo_bar_mish_mawgood: 'x' }, limit: 5 } }); } catch (x) { e = x; }
  if (!e) throw new Error('مافيش خطأ — الطلب عدّى بعمود مش موجود');
  if (+e.status !== 400) throw new Error('الحالة: ' + e.status);
  if (!/عمود غير معروف/.test(String(e.message))) throw new Error('الرسالة: ' + e.message);
});

t.ok('٢) اسم عمود فيه رموز غير صالحة ⇒ ٤٠٠ «اسم عمود غير صالح»', () => {
  let e = null;
  try { C.computeAll({ scope: { entity: 'operations', where: { 'code; DROP': 'x' }, limit: 5 } }); } catch (x) { e = x; }
  if (!e) throw new Error('مافيش خطأ');
  if (+e.status !== 400) throw new Error('الحالة: ' + e.status);
});

t.ok('٣) العمود الصحيح بيمشي وبيرجّع صفوف من غير أي خطأ', () => {
  const R = C.computeAll({ scope: { entity: 'operations', where: { status: 'جاري التنفيذ' }, limit: 5 } });
  if (!R || !Array.isArray(R.operations)) throw new Error('مفيش صفوف: ' + JSON.stringify(R && Object.keys(R || {})).slice(0, 120));
  if (!R.operations.every((o) => String(o.status) === 'جاري التنفيذ')) throw new Error('الفلتر مامشيش');
});

t.ok('٤) كيان مش موجود ⇒ رسالة «كيان غير معروف»', () => {
  let e = null;
  try { C.computeAll({ scope: { entity: 'mish_kayan', limit: 5 } }); } catch (x) { e = x; }
  if (!e) throw new Error('مافيش خطأ');
  if (!/كيان غير معروف/.test(String(e.message))) throw new Error('الرسالة: ' + e.message);
});

t.done();
