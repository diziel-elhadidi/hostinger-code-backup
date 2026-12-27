'use strict';
// ============================================================================
// test/client-truck-types-hide.behavior.test.js — CLIENT-TRUCK-TYPES-HIDE
//   الواجهة مايصحّ توصلها أنواع الشاحنات الممنوعة على العميل (صهريج · قلاب ·
//   سيارات · حاويات · فرداني · رأس). الحارس على السيرفر بيرفضها، والبند ده عن
//   **تنقية المصدر**: القايمة اللي بتيجي للعميل في /api/portal/home.
//   اللي بيتقاس (قيمة): محتوى lists.truck_types اللي العميل بيشوفه فعلًا.
//   الهارنس: test/_api-fixture.js
//   node test/client-truck-types-hide.behavior.test.js
// ============================================================================
const F = require('./_api-fixture').boot('ctthide');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const HIDDEN = ['صهريج', 'قلاب', 'سيارات', 'حاويات', 'فرداني', 'رأس'];

(async () => {
  F.party('CL-HIDE', { name: 'عميل القايمة', credit_limit: 5000000, credit_days: 30, type: 'عميل مباشر', client_class: 'شركة' });
  const C = F.clientUser('CL-HIDE', 'cl-hide');
  const r = await F.call('GET', '/api/portal/home', null, C.ck);
  ok(r.status === 200, 'بوابة العميل بترد ٢٠٠', r.status);
  const types = ((r.json || {}).lists || {}).truck_types || [];
  ok(Array.isArray(types) && types.length > 0, 'العميل بياخد قايمة أنواع شاحنات', { count: (types || []).length });
  const leaked = types.filter((t) => HIDDEN.some((h) => String(t).includes(h)));
  ok(leaked.length === 0, 'مفيش ولا نوع ممنوع في القايمة اللي العميل بيشوفها', leaked.slice(0, 8));
  ok(types.some((t) => /نقل ربع|جامبو|ستارة/.test(String(t))), 'الأنواع المسموحة فضلت في القايمة (مفيش حجب زيادة)', types.slice(0, 6));

  // نفس القاعدة على جدول المواصفات لو بيتبعت للعميل
  const specs = ((r.json || {}).truck_specs) || ((r.json || {}).specs) || null;
  if (specs && typeof specs === 'object') {
    const bad = Object.keys(specs).filter((k) => HIDDEN.some((h) => k.includes(h)));
    ok(bad.length === 0, 'جدول المواصفات اللي للعميل مفيهوش نوع ممنوع', bad.slice(0, 6));
  } else {
    ok(true, 'المواصفات مش مبعوتة للعميل في الرد (مفيش تسريب من الباب ده)');
  }

  console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
  F.done();
  process.exit(fail ? 1 : 0);
})();
