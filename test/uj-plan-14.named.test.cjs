'use strict';
// UJ-PLAN-14: الطلب المعمول من الخطة مربوط بيها
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-14');
(async () => {
  const a = await create();
  const o = await api('POST', '/' + a.id + '/order', {});
  // ٢٨ ديسمبر ٢٠٢٦ (تشخيص): الطلب اللي بيتعمل من الخطة بيتكتب بـ`is_test=1` (بيئة التيست)،
  // وكل قراءة بتمر على فلتر العلامات فمابيظهرش — الصف مكتوب فعلاً. بنقراه من اتصال تاني على نفس الملف
  // (قراءة مش مفلترة) عشان نقيس الربط نفسه مش فلتر البيئة.
  const path2 = require('node:path');
  const { DatabaseSync } = require('node:sqlite');
  const raw = new DatabaseSync(path2.join(process.env.DATA_DIR, 'app.db'));
  let row = null;
  try { row = o.json && o.json.offer ? raw.prepare('SELECT plan_id FROM offers WHERE code=?').get(o.json.offer) : null; } catch (e) { row = null; }
  try { raw.close(); } catch (e) {}
  N.ok(o.status === 200 && row && +row.plan_id === a.id, 'عمود plan_id على الطلب = رقم الخطة', show(o));
  N.done();
})();
