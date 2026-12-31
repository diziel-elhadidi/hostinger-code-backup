'use strict';
// test/uj-vr-09-twofa.test.cjs — بند UJ-VR-09 «٢FA» (التسجيل والتحقق من الهوية).
// المطلوب: مفتاح التحقق إلزامي للإعدادات، ومطلوب للموظفين.
const H = require('./_ujops');
H.boot('vr009');
const t = H.harness();
const TW = require('../twofa');
const S2 = require('../sec2fa');

t.ok(TW.sensitiveWrite('admin') === true, 'حساب الإدارة (يعدّل الإعدادات والمستخدمين) إجباري عليه التحقق');
t.ok(TW.sensitiveWrite('accountant') === true, 'حساب بيمسك فلوس إجباري عليه التحقق');
t.ok(TW.sensitiveWrite('driver') === false, 'السواق مش حساب إعدادات/فلوس');
t.ok(TW.SENSITIVE_ROLES().includes('admin') && TW.SENSITIVE_ROLES().includes('accountant'), 'قائمة الحسابات الحساسة متولدة من الصلاحيات نفسها');
t.ok(TW.MONEY_ENTITIES.includes('ledger') && TW.MONEY_ENTITIES.includes('custody'), 'الكيانات المالية معرّفة (دفتر/عهد/مصروفات/عجز)');
t.ok(TW.classOf('operations') === 'mandatory', 'الموظف: التحقق إجباري', String(TW.classOf('operations')));
t.ok(TW.classOf('sales') === 'mandatory', 'المبيعات: إجباري', String(TW.classOf('sales')));
t.ok(TW.classOf('driver') === 'optional', 'السواق: اختياري', String(TW.classOf('driver')));
t.ok(S2.isSensitive('admin') === true && S2.isSensitive('driver') === false, 'التصنيف الحساس متسق بين الموديولين');
t.ok(S2.enforcedNow('admin') === true, 'الحساب الحساس مفروض عليه التحقق فورًا (مفيش مهلة)');
t.ok(/twofa-admin\/policy/.test(H.read('twofa.js')), 'تعديل سياسة التحقق من مسار إداري مسجّل');
t.done();
