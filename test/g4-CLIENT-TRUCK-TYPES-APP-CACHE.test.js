'use strict';
// test/g4-CLIENT-TRUCK-TYPES-APP-CACHE.test.js — CLIENT-TRUCK-TYPES-APP-CACHE
// السؤال اللي البند بيقوله: هل التطبيق بيحفظ أنواع الشاحنات على الجهاز، فتقدر الأنواع الممنوعة الستة
// (صهريج · قلاب · سيارات · حاويات · فرداني · رأس) تظهر للعميل من نسخة قديمة؟
// الإجابة المقيسة: لأ — مفيش كاش لأنواع الشاحنات على الجهاز (كاش التطبيق مفتاحين بس:
// diziel_cache_driver_home و diziel_cache_portal_home — diziel-apps@3748b43،
// packages/diziel_core/lib/src/api/api_client.dart:188-191)، والقايمة بتنقّيها السيرفر قبل ما تطلع.
// التيست ده بيقيس الجزء اللي في الريبو ده (التنقية والحراسة) وبيتأكد إن قياس التطبيق متوثّق.
const fs = require('node:fs'), path = require('node:path');
const { src, ok, done } = require('./_g4');
const ROOT = path.join(__dirname, '..');
const P = src('portal.js');
const DOC = (() => { try { return fs.readFileSync(path.join(ROOT, 'docs', 'g4-verification-2026-12-28.md'), 'utf8'); } catch (e) { return ''; } })();
let G;
try { G = require('../clienttrucktypes'); } catch (e) { G = null; }

const HIDDEN = ['صهريج', 'قلاب', 'سيارات', 'حاويات', 'فرداني', 'رأس'];
const ALLOWED = ['تريلا فرش', 'تريلا جوانب', 'جامبو', 'نقل ربع', 'لوبد', 'مبردة'];
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const attempt = (v) => { try { G.assertClientTruckType(v, bad); return null; } catch (e) { return e; } };

// ١) الموديول موجود وبيمسك الستة
ok(!!G, 'CLIENT-TRUCK-TYPES-APP-CACHE · clienttrucktypes.js موجود');
ok(!!G && Array.isArray(G.HIDDEN) && G.HIDDEN.length === 6, 'CLIENT-TRUCK-TYPES-APP-CACHE · الحارس بيعرف ٦ أنواع بالظبط', G && G.HIDDEN);
for (const w of HIDDEN) ok(!!G && G.HIDDEN.indexOf(w) >= 0, 'CLIENT-TRUCK-TYPES-APP-CACHE · مغطّى «' + w + '»');

// ٢) التنقية الفعلية: قايمة فيها ممنوع ومتاح ⇒ الممنوع بيطلع منها
const mixed = ['تريلا فرش', 'قلاب', 'جامبو', 'صهريج', 'تريلا جوانب', 'حاويات', 'فرداني', 'رأس', 'سيارات', 'لوبد'];
const clean = G ? G.clientTruckTypes(mixed) : mixed;
ok(clean.every((t) => HIDDEN.every((h) => t.indexOf(h) < 0)), 'CLIENT-TRUCK-TYPES-APP-CACHE · التنقية شالت الستة كلهم', clean);
ok(clean.length === 4 && ALLOWED.filter((a) => clean.indexOf(a) >= 0).length === 4, 'CLIENT-TRUCK-TYPES-APP-CACHE · المتاح فضل زي ما هو (٤ من ١٠)', clean);

// ٣) الحراسة على الإنشاء/التعديل: ٤٠٠ لكل ممنوع، وصفر على المتاح
for (const w of HIDDEN) { const e = attempt('تريلا ' + w); ok(!!e && e.status === 400, 'CLIENT-TRUCK-TYPES-APP-CACHE · «تريلا ' + w + '» بترجع ٤٠٠'); }
for (const a of ALLOWED) ok(attempt(a) === null, 'CLIENT-TRUCK-TYPES-APP-CACHE · «' + a + '» بتعدّي');

// ٤) المصدر اللي العميل بياخده فعلاً منقّي (مش الواجهة بس)
// 2026-12-29 (إقفال البند): السطر اتغيّر بعد CLIENT-TT-FALLBACK — التنقية نفسها موجودة
// (clientTruckTypes على S.lists.truck_types مع fallback للقايمة الافتراضية). الفحص بقى يقيس
// إن البوابة بتستدعي فلتر العميل على قايمة المصدر، مش شكل السطر بالحرف.
ok(/const _clientTT = _CTT\.clientTruckTypes\([^\n]*S\.lists && S\.lists\.truck_types[^\n]*\)/.test(P), 'CLIENT-TRUCK-TYPES-APP-CACHE · البوابة بتنقّي القايمة عند المصدر');
ok(/if \(kind === 'client'\) out\.lists = \{ truck_types_i18n: truckTypesI18n\(_clientTT\), truck_types: _clientTT/.test(P), 'CLIENT-TRUCK-TYPES-APP-CACHE · رد العميل بياخد القايمة المنقّاة');
ok(/truck_type_specs: _CTT\.clientTruckSpecs\(/.test(P), 'CLIENT-TRUCK-TYPES-APP-CACHE · جدول المواصفات منقّي كمان');
ok(/assertClientTruckType\(b\.truck_type, bad\)/.test(P) && /assertClientTruckType\(patch\.truck_type, bad\)/.test(P), 'CLIENT-TRUCK-TYPES-APP-CACHE · الحراسة على الإنشاء والتعديل الاتنين');

// ٥) قياس التطبيق متوثّق (الريبو التاني مش هنا — الدليل لازم يفضل في التوثيق)
ok(/diziel-apps/.test(DOC) && /3748b43/.test(DOC), 'CLIENT-TRUCK-TYPES-APP-CACHE · التوثيق فيه إصدار التطبيق اللي اتقاس');
ok(/api_client\.dart:188-191/.test(DOC), 'CLIENT-TRUCK-TYPES-APP-CACHE · التوثيق فيه مكان كاش التطبيق بالسطر');
ok(/diziel_cache_driver_home/.test(DOC) && /diziel_cache_portal_home/.test(DOC), 'CLIENT-TRUCK-TYPES-APP-CACHE · التوثيق بيسمّي مفتاحي الكاش الوحيدين');

done('CLIENT-TRUCK-TYPES-APP-CACHE');
