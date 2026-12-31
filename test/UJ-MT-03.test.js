'use strict';
// UJ-MT-03 «أمر صيانة» — المطلوب: تسجيل أمر صيانة على العربية بيتحفظ بالكيلومترات والتكلفة
// وبيظهر في سجل العربية (مش مجرد شاشة بدون تخزين).
const N = require('./_named')('UJ-MT-03');
const H = require('./_evharness').boot('mt03');
const MT = require('../truckmaint');
(() => {
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'MT-03', type: 'تريلا', status: 'متاحة', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', is_test: 0 }, 'test'));
  const kinds = Object.keys(MT.intervals() || {});
  const kind = kinds[0];
  N.ok(!!kind, 'فيه أنواع صيانة معرّفة في النظام', kinds.join(' · ').slice(0, 80));
  let err = null, row = null;
  try { row = MT.log({ truck, kind, cost: 1500, at_km: 120500, note: 'تغيير زيت وفلاتر' }, 'qa-ops-mt'); } catch (e) { err = String(e.message); }
  N.ok(!err && !!row, 'أمر الصيانة بيتسجل من غير خطأ', err || JSON.stringify(row).slice(0, 120));
  const cnt = H.D.db.prepare('SELECT COUNT(*) n FROM truck_maint WHERE truck=?').get(truck);
  N.ok(Number((cnt || {}).n || 0) > 0, 'الأمر محفوظ في جدول الصيانة على العربية', JSON.stringify(cnt));
  N.done();
})();
