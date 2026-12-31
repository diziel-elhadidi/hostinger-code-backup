'use strict';
// ============================================================================
// بند ٦٤٩ — فحص الـAPI السيرفري لطلبات مزود الخدمة
//
// الطلب الأصلي: الشاشة نفسها Flutter (مش عندي)، بس المطلوب سيرفريًا: نوع «مزود خدمة»،
// رفع السجل التجاري والبطاقة الضريبية، واعتماد الأوبريشن قبل ما يظهر.
// قرار محمد (عبر AskUserQuestion): نموذج مزود الخدمة يتعمل *داخل* نوع «مورد» الحالي
// (supplier_class='خدمة') — مش نوع جديد منفصل.
//
// اللي كان ناقص فعلاً (بعد فحص onboard.js/meta.js/portal.js/scope.js):
//   ١) لا يوجد تصنيف «خدمة» ولا تخصص لمزود خدمة — meta.js.
//   ٢) /signup و convert() بيرفضوا supplier_class='خدمة' (بيقبلوا بس عام/فرد) — onboard.js.
//   ٣) مستندات المورد الافتراضية (٥ مستندات أسطول) مش مناسبة لمزود خدمة — onboard.js.
//   ٤) مفيش أي نقطة (endpoint) تعرض دليل مزودي الخدمة المعتمدين لصاحب العربية/المورد — portal.js.
// اعتماد الأوبريشن نفسه كان موجود بالفعل بشكل عام (parties.approval + scope.js canApprove
// لدور data على كل مورد غير العميل) — ده اتأكد منه بس من غير ما يتغيّر، مفيش بند جديد له هنا.
//
//   node test/649-service-provider.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const META = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
const ONB = fs.readFileSync(path.join(ROOT, 'onboard.js'), 'utf8');
const PORTAL = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const SCOPE = fs.readFileSync(path.join(ROOT, 'scope.js'), 'utf8');

// ١) meta.js: تصنيف «خدمة» + قائمة التخصصات + حقل provider_specialty التابع له
ok(/supplier_classes:\s*\[\s*'عام'\s*,\s*'فرد'\s*,\s*'خدمة'\s*\]/.test(META), "FIXED.supplier_classes فيها 'خدمة' بجانب عام/فرد");
ok(/provider_specialties:\s*\[[^\]]*'قطع غيار'[^\]]*'سولار'[^\]]*'زيوت'[^\]]*'كروت'[^\]]*'كاوتش'[^\]]*'تأمين'[^\]]*\]/.test(META), 'FIXED.provider_specialties فيها الست تخصصات');
ok(/F\('provider_specialty'.*opts:'provider_specialties'.*dep:\{k:'supplier_class',v:\['خدمة'\]\}/.test(META), "حقل parties.provider_specialty تابع لـ supplier_class='خدمة'");

// ٢) onboard.js: التحقق في /signup العام يقبل 'خدمة' + يطلب التخصص
ok(/scls\s*!==\s*'عام'\s*&&\s*scls\s*!==\s*'فرد'\s*&&\s*scls\s*!==\s*'خدمة'/.test(ONB), "تحقق /signup (scls) بيقبل 'خدمة' زي عام وفرد");
ok(/PROVIDER_SPECIALTIES\.includes\(pspec\)/.test(ONB), '/signup بيتحقق من تخصص مزود الخدمة (provider_specialty) لما التصنيف خدمة');
ok(/provider_specialty\b.*kind\s*===\s*'supplier'\s*&&\s*supplier_class\s*===\s*'خدمة'|kind\s*===\s*'supplier'\s*&&\s*supplier_class\s*===\s*'خدمة'\s*\?\s*\(provider_specialty/.test(ONB), 'createApplicant بيحفظ provider_specialty لمزود الخدمة بس');

// ٣) onboard.js: convert() (اعتماد الإدارة) بيقبل 'خدمة' ويتحقق من التخصص
ok(/CLS\s*=\s*\['عام',\s*'فرد',\s*'خدمة'\]/.test(ONB), "convert(): CLS المحلية بقت فيها 'خدمة'");
ok(/pspecv\s*=\s*pv/.test(ONB), 'convert(): بيتحقق من تخصص مزود الخدمة (pspecv) قبل التفعيل');
ok(/provider_specialty:\s*s\.kind === 'supplier' && type === 'مورد' && sclass === 'خدمة' \? pspecv : undefined/.test(ONB), 'convert(): الطرف الجديد بياخد provider_specialty لمزود الخدمة');

// ٤) onboard.js: مستندات مزود الخدمة أخف (سجل تجاري + بطاقة ضريبية بس) مش الـ٥ مستندات الخاصة بالناقل
ok(/SERVICE_PROVIDER_DOCS\s*=\s*\['السجل التجاري',\s*'البطاقة الضريبية'\]/.test(ONB), 'SERVICE_PROVIDER_DOCS = السجل التجاري + البطاقة الضريبية بس (مفيش رخصة عربية/تأمين/صورة سواق)');
ok(/kind === 'supplier' && supplier_class === 'خدمة'.*for \(const t of SERVICE_PROVIDER_DOCS\)/.test(ONB), 'createApplicant بيستخدم SERVICE_PROVIDER_DOCS لمزود الخدمة بدل DEFAULT_DOCS.supplier');

// ٥) portal.js: دليل مزودي الخدمة المعتمدين — نقطة جديدة لصاحب العربية/المورد بس، على المعتمدين فقط
const spIdx = PORTAL.indexOf("p[1] === 'service-providers'");
ok(spIdx >= 0, "نقطة GET جديدة p[1]==='service-providers' في portal.js");
const spBlock = PORTAL.slice(spIdx, spIdx + 900);
ok(/\['supplier', 'owner'\]\.includes\(xsp\.kind\)/.test(spBlock), "الدليل مقصور على كيان 'supplier' أو 'owner' (نفس قاعدة باقي شاشات صاحب العربية في الملف)");
// ٣١ ديسمبر ٢٠٢٦: الاستعلام بقى parameterized (? + ثوابت statuses) — الفحص القديم كان بيدوّر على نص
// SQL حرفي فبقى بيفشل من غير ما السلوك يتغيّر. الفحص بقى على الشكل + قيم الثوابت نفسها من statuses.js.
const STC = require(path.join(ROOT, 'statuses')).ST;
ok(/FROM parties WHERE type=\? AND supplier_class=\? AND approval=\?/.test(spBlock) && /\.all\(STG\.PARTY_SUPPLIER, STG\.SUPPLIER_SERVICE, STG\.APPROVED\)/.test(spBlock), "الاستعلام بيفلتر على النوع + supplier_class + approval (تلات ثوابت، مفيش نص حر) — مفيش ظهور قبل اعتماد الأوبريشن");
ok(STC.PARTY_SUPPLIER === 'مورد' && STC.SUPPLIER_SERVICE === 'خدمة' && STC.APPROVED === 'معتمد', "الثوابت المستخدمة بتساوي: مورد / خدمة / معتمد (مزود الخدمة داخل نوع مورد زي ما قرر محمد)");

// ٦) اعتماد الأوبريشن: الآلية العامة الموجودة فعلاً (مفيش طبقة اعتماد جديدة لزوم بند ٦٤٩ — الموجود كافي)
ok(/canApprove/.test(SCOPE) && /parties/.test(SCOPE), 'scope.js: آلية اعتماد parties العامة (canApprove) لسه موجودة ومفيش طبقة جديدة اتضافت فوقها لمزود الخدمة — الموجودة كافية لأن السماح بالظهور في الدليل مربوط أصلاً بـ approval=\'معتمد\'');

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK 649 — كل الفحوصات نجحت');
