'use strict';
// test/trip-hours-required-1231.test.js — TRIP-HOURS-EMPTY-ON-EDIT (٣١ ديسمبر ٢٠٢٦)
//   ساعات فاضية + مسافة > ٠ ⇒ سعر المعادلة صفر. القرار: رفض الحفظ (400) أو تعبئة تلقائية من وقت التحميل/التفريغ.
//   node test/trip-hours-required-1231.test.js
const path = require('node:path');
const H = require('./_evharness').boot('opshours');
const OH = require(path.join(__dirname, '..', 'opshours'));

// ١) مسافة بدون ساعات ⇒ رفض 400 بكود واضح
let e1 = null;
try { OH.enforce({ distance_km: 195.7, trip_hours: null }); } catch (e) { e1 = e; }
H.ok(!!e1, 'مسافة ١٩٥٫٧ كم بدون ساعات ⇒ رفض', e1 && e1.message);
H.ok(e1 && e1.status === 400, 'الرفض ٤٠٠ مش ٥٠٠', e1 && e1.status);
H.ok(e1 && e1.code === 'TRIP_HOURS_REQUIRED', 'الكود TRIP_HOURS_REQUIRED', e1 && e1.code);
H.ok(e1 && /صفر/.test(e1.message), 'الرسالة بتشرح إن السعر هيطلع صفر', e1 && e1.message);

// ٢) صفر صريح كمان مرفوض (مش بس الفاضي)
let e2 = null;
try { OH.enforce({ distance_km: 100, trip_hours: 0 }); } catch (e) { e2 = e; }
H.ok(!!e2 && e2.code === 'TRIP_HOURS_REQUIRED', 'صفر صريح مرفوض كمان', e2 && e2.code);

// ٣) ساعات > ٠ ⇒ يعدّي
let ok1 = null, e3 = null;
try { ok1 = OH.enforce({ distance_km: 100, trip_hours: 5 }); } catch (e) { e3 = e; }
H.ok(!e3 && ok1 && ok1.hours === 5, '٥ ساعات ⇒ يعدّي بالقيمة', ok1);

// ٤) تعبئة تلقائية من وقت التحميل والتفريغ الفعليين (٢٤ ساعة)
const marks = JSON.stringify({ marks: { load_arrived: { at: '2026-12-20T00:00:00Z' }, unload_done: { at: '2026-12-21T00:00:00Z' } } });
let ok2 = null, e4 = null;
try { ok2 = OH.enforce({ distance_km: 100, trip_hours: null, dwell_json: marks }); } catch (e) { e4 = e; }
H.ok(!e4 && ok2 && ok2.auto === true && ok2.hours === 24, 'فاضي + علامات ⇒ بيتعبّى ٢٤ ساعة تلقائي', ok2);
H.ok(OH.hoursFromMarks({ dwell_json: marks }) === 24, 'hoursFromMarks = ٢٤', OH.hoursFromMarks({ dwell_json: marks }));

// ٥) بدون مسافة ⇒ مش مطلوب (نقلة من غير مسافة مسعّرة مبلغ مقطوع)
let ok3 = null, e5 = null;
try { ok3 = OH.enforce({ distance_km: 0, trip_hours: null }); } catch (e) { e5 = e; }
H.ok(!e5 && ok3 && ok3.hours === null, 'مسافة صفر ⇒ مش مطلوب', ok3);

// ٦) التحديث الجزئي: القيمة القديمة على الصف بتتاخد في الحساب
let ok4 = null, e6 = null;
try { ok4 = OH.enforce({ distance_km: 150 }, { trip_hours: 6 }); } catch (e) { e6 = e; }
H.ok(!e6 && ok4 && ok4.hours === 6, 'تعديل المسافة بس ⇒ الساعات القديمة بتحمي', ok4);
H.done();
