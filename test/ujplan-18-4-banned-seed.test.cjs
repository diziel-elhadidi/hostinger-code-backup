'use strict';
// UJ-PLAN-18.3 (متابعة) — زرع قايمة المواد الممنوعة: مقفول بمفتاح لحد موافقة محمد
const { boot, ok, finish } = require('./ujplan-harness.cjs');

// ١) المفتاح مقفول افتراضيًا → مفيش أي كتابة
const a = boot();
const r1 = a.p.seedBanned('النظام');
ok(r1.ok === false && /مقفول/.test(r1.reason), 'من غير المفتاح مفيش زرع');
ok(a.settings.banned_materials === undefined, 'الإعدادات ماتلمستش');
ok(a.p.bannedList().length === 7, 'القايمة الافتراضية بتُستخدم للفحص بس (مش محفوظة)');

// ٢) المفتاح مفتوح → يزرع مرة واحدة ويقفل نفسه
const b = boot();
b.settings.plan_banned_seed = true;
const r2 = b.p.seedBanned('محمد');
ok(r2.ok === true && r2.seeded.length === 7, 'بعد فتح المفتاح القايمة اتزرعت (٧ مواد)');
ok(Array.isArray(b.settings.banned_materials) && b.settings.banned_materials.length === 7, 'القايمة محفوظة في الإعدادات');
ok(b.settings.plan_banned_seed === false, 'المفتاح اتقفل بعد الزرع');
const r3 = b.p.seedBanned('محمد');
ok(r3.ok === false, 'تشغيل تاني مبيعدلش القايمة من غير فتح المفتاح تاني');
finish();
