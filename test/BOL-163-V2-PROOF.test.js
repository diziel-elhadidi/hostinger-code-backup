'use strict';
// ============================================================================
// test/BOL-163-V2-PROOF.test.js — البند: BOL-163-V2-PROOF
//   «بوليصة DZL-2026-000163 v2 — بيانات حية كاملة قابلة للطباعة»
//   الجزء الكودي: إعادة بناء لقطة البوليصة من بيانات النقلة الحية وإصدار v2، والطباعة كاملة.
//   خطوة التيست الحي على سيرفر التيست بتاعت وكيل النشر (مش هنا).
//   node test/BOL-163-V2-PROOF.test.js
// ============================================================================
const N = require('./_named')('BOL-163-V2-PROOF');
const D = N.boot();
const B = N.req('bol');
const db = D.db;

try {
  // نقلة حية بكل بياناتها الأساسية
  db.prepare("INSERT INTO trucks(code,head_plate,tons,status) VALUES(?,?,?,?)").run('ABC-123', 'ABC-123', 40, 'متاحة');
  db.prepare(`INSERT INTO operations(code,offer,truck,driver,cargo,tons,c_rate,commission,status,start_date,is_test)
              VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
    .run('OP-163', 'OF-163', 'ABC-123', 'DRV-1', 'حديد', 20, 900, 500, 'جاري التنفيذ', '2026-12-29', 1);

  // الإصدار الأول بلقطة قديمة (بضاعة مختلفة) — زي بوليصة اتعملت قبل تحديث البيانات
  const v1 = B.issue({ opCode: 'OP-163', snapshot: { route: { from_place: 'القاهرة', to_place: 'الإسكندرية' }, cargo: { desc: 'بضاعة قديمة', tons: 10 }, truck: { plate: 'OLD-999' }, money: { client_total: 1000 } }, isTest: true }, 'mohamed');
  N.ok(v1.version === 1, '١) إصدار v1 موجود');

  // إعادة البناء من البيانات الحية
  const v2 = B.reviseFromLive(v1.bol_no, 'mohamed', 'تحديث من بيانات النقلة');
  N.ok(!!v2 && v2.version === 2, '٢) إصدار v2 اتعمل من البيانات الحية');
  N.ok(v2.bol_no === v1.bol_no, '٣) نفس رقم البوليصة (إصدار جديد مش بوليصة جديدة)');
  N.ok(String(v2.snapshot.cargo.desc).includes('حديد'), '٤) البضاعة في v2 من النقلة الحية', v2.snapshot && v2.snapshot.cargo && v2.snapshot.cargo.desc);
  N.ok(String((v2.snapshot.truck || {}).plate) === 'ABC-123', '٥) العربية في v2 من النقلة الحية', (v2.snapshot.truck || {}).plate);

  // السجل: v1 القديم لسه مقروء بلقطته القديمة
  N.ok(v2.version_log.length === 2, '٦) السجل فيه إصدارين');
  const old = v2.version_log.find((x) => x.version === 1);
  N.ok(old && old.snapshot && String(old.snapshot.cargo.desc) === 'بضاعة قديمة', '٧) لقطة v1 القديمة محفوظة ومقروءة');

  // الطباعة كاملة
  const full = B.get(v2.id);
  let html = '';
  try { html = B.printHtml(full, 'client', { gate: false }) || ''; } catch (e) { html = ''; }
  N.ok(html.length > 5000, '٨) البوليصة v2 بتتطبع كاملة', 'طول المخرج: ' + html.length);
  N.ok(html.includes(v1.bol_no), '٩) رقم البوليصة ظاهر في الطباعة');
  N.ok(html.includes('حديد'), '١٠) بيانات النقلة الحية ظاهرة في الطباعة');
  N.ok(html.includes('ABC-123'), '١١) لوحة العربية الحية ظاهرة في الطباعة');
  const sections = ['الأطراف', 'الشحنة', 'المسار', 'الشروط'];
  const found = sections.filter((x) => html.includes(x));
  N.ok(found.length >= 3, '١٢) أقسام البوليصة موجودة في الطباعة', found.join(' · '));

  // مفيش رقم وهمي: بوليصة مش موجودة ⇒ خطأ واضح
  let err = null;
  try { B.reviseFromLive('DZL-2026-999999', 'mohamed'); } catch (e) { err = e; }
  N.ok(err && err.message === 'BOL_NOT_FOUND', '١٣) بوليصة مش موجودة ⇒ BOL_NOT_FOUND');
} catch (e) { N.ok(false, 'الفحص وقع', String((e && e.message) || e)); }
N.done();
