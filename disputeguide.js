'use strict';
// ============================================================================
// disputeguide.js — UJ-DISP-13 «الاستجابة السريعة لكل نوع» (وUJ-DISP-13-2…13-11)
//
// المشكلة اللي بيحلها: النظام بيسجّل النزاع/الحادث بنوعه ودرجته، لكن مفيش **إجراء مكتوب**
// لكل نوع. النتيجة إن أول ٣٠ دقيقة بتتحرك بالذاكرة والواتساب، وكل واقعة بتتعامل غير التانية.
//
// اللي هنا:
//   ١) كتالوج إجراءات (playbook) لكل نوع — خطوات مرتّبة بالتوقيت، مين بيعملها، والدليل المطلوب،
//      ونقطة التصعيد. الأنواع بتتقرا من إعدادات `incident_types` نفسها، فالأنواع الخمسة الجديدة
//      (غش · حجز · وفاة · سرقة بضاعة · سرقة عربية أو وقود) بتشتغل أول ما تتضاف في الإعدادات.
//   ٢) تشغيل الإجراء على الحادث: بدء · تعليم خطوة كتمّت (مين وامتى وبملاحظة) · تراجع · إقفال.
//   ٣) لوحة: كام حادث مفتوح من غير إجراء، وكام إجراء جاري، وكام خطوة «أول ٣٠ دقيقة» متأخرة.
//
// حدود متعمّدة:
//   - مفيش أي حكم على المسؤولية (خطأ/تعويض) — ده ملف المطالبة والحسابات، مش دليل الاستجابة.
//   - مفيش أرقام طوارئ مكتوبة في الكود: الرقم بيتقرا من إعدادات النظام (`dispute_emergency_phone`)
//     أو بيظهر كسطر «سجّل الرقم في الإعدادات» — رقم غلط على الشاشة أسوأ من مفيش رقم.
//   - مفيش تعديل على `meta.js` ولا على `portal.js`: الحادث بيفضل زي ما هو، والدليل طبقة فوقه.
// ============================================================================
const D = require('./db');

const READ = ['admin', 'executive', 'accountant', 'operations', 'sales'];
// 2026-12-21 (أمر main): قايمة قراءة فقط منفصلة — حساب إثبات يقرا من غير ما ياخد فعل.
const READONLY = ['data'];   // GET بس — الأفعال بتفضل على can() وREAD
const OPEN = 'جارية', CLOSED = 'مقفولة';
const PHASES = ['أول ٥ دقائق', '٥–١٥ دقيقة', '١٥–٣٠ دقيقة', 'بعد ٣٠ دقيقة'];

const norm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\/\\]/g, ' ').replace(/\s+/g, ' ');
const bare = (n) => String(n || '').replace(/[()]/g, ' ').replace(/(^|\s)ال/g, '$1').replace(/\s+/g, ' ').trim();   // «ال» التعريف والأقواس مش بتفرق في اسم النوع

// اسم النوع زي ما هو في الإعدادات ← اسم الإجراء في الكتالوج
const ALIASES = {
  'حادث مروري': 'حادث', 'حادث خبط': 'حادث', 'خبط': 'حادث',   // UJ-DISP-11-2: اسم النوع في الإعدادات بقى «حادث مروري» (meta.js) — والكتالوج لسه بمفتاح «حادث» عشان السجلات القديمة
  'عطل العربية': 'عطل', 'عطل عربية': 'عطل', 'اتعطلت': 'عطل', 'عطل': 'عطل',
  'حجز': 'حجز العربية (مرور أو جمارك)', 'حجز العربية': 'حجز العربية (مرور أو جمارك)', 'حجز مرور': 'حجز العربية (مرور أو جمارك)', 'حجز جمارك': 'حجز العربية (مرور أو جمارك)',
  'سرقة': 'سرقة بضاعة', 'سرقة بضاعة': 'سرقة بضاعة',
  'سرقة عربية': 'سرقة العربية أو وقود', 'سرقة وقود': 'سرقة العربية أو وقود', 'سرقة العربية أو وقود': 'سرقة العربية أو وقود', 'سرقة العربية أو الوقود': 'سرقة العربية أو وقود',
  'غش': 'غش في الوزن أو المستندات', 'غش وزن': 'غش في الوزن أو المستندات',
  // UJ-DISP-13-6 (DEF-230، ٣١ ديسمبر ٢٠٢٦): العجز له إجراء باسمه — كان بيقع على «أخرى» العام.
  'عجز': 'عجز كمية', 'عجز كمية': 'عجز كمية', 'نقص كمية': 'عجز كمية', 'عجز وزن': 'عجز كمية',
  'شكوى وكيل': 'شكوى مورد',   // UJ-DISP-01: شكوى الوكيل بتمشي على إجراء شكوى المورد (نفس المسار: تتسجل وتتقفل برد أو سبب)
  'وفاة': 'وفاة', 'وفاة سواق': 'وفاة'
};

// خطوات مشتركة بتتضاف لآخر كل إجراء (لو الإجراء نفسه معندهوش خطوة بنفس المفتاح)
const TAIL = [
  { k: 'ins_notice', ph: 3, t: 'إخطار شركة التأمين في المهلة', d: 'سجّل إخطار الشركة بتاريخه. مهلة الإخطار الداخلية ٢٤ ساعة من تاريخ الواقعة — بعدها المطالبة بتبقى أضعف. لو مفيش وثيقة على العربية أو الحمولة، سجّل السبب.', who: 'التشغيل', ev: 'تاريخ الإخطار + قناة الإخطار (تليفون/إيميل) ورقم المرجع', esc: 'الوثيقة منتهية أو مش موجودة → الإدارة فورًا' },
  { k: 'claim_file', ph: 3, t: 'ملف مطالبة ومستنداته', d: 'افتح مطالبة على الواقعة، واربط: تقرير الحادث · وثيقة التأمين · البوليصة · إثبات التسليم · صور الواقعة. المطالبة ما تتقدّمش ناقصة.', who: 'التشغيل + الحسابات', ev: 'رقم المطالبة وحالتها', esc: 'مستند ناقص بعد ٤٨ ساعة → الإدارة' },
  { k: 'parties_update', ph: 3, t: 'تحديث الأطراف مكتوب', d: 'رسالة واحدة لكل طرف معني (العميل · المالك/الوكيل · السواق) فيها: اللي حصل، اللي اتعمل، اللي جاي، ووقت التحديث الجاي. كل تحديث بيتسجل على الحادث.', who: 'التشغيل', ev: 'نص الرسالة ووقتها', esc: 'طرف مش راضي → مدير التشغيل' }
];

const P = (label, hint, steps) => ({ label, hint, steps });

const PLAYBOOKS = {
  'حادث': P('حادث مروري', 'خطر على الأرواح أولًا، وبعدها تثبيت الوقائع — ممنوع تحريك العربية قبل التصوير إلا لو فيه خطر.', [
    { k: 'safe_place', ph: 0, t: 'أمّن المكان', d: 'العربية في مكان آمن، مثلث عاكس، وابعد الناس عن الحمولة لو فيها خطر. ممنوع تحريك العربية قبل تصوير المكان إلا لو فيه خطر على الأرواح.', who: 'السواق', ev: 'صور المكان من ٤ اتجاهات', esc: 'خطر على الأرواح → الإسعاف فورًا' },
    { k: 'ambulance', ph: 0, t: 'الإسعاف والنجدة', d: 'أي إصابة: الإسعاف قبل أي حاجة. أي وفاة أو إصابة أو خلاف مع طرف تالت: النجدة/المرور. أرقام الطوارئ من إعدادات النظام.', who: 'السواق', ev: 'وقت الاتصال ومين رد', esc: 'مفيش رد → التشغيل يتصل بنفسه' },
    { k: 'ops_alert', ph: 0, t: 'إخطار التشغيل', d: 'زرار الطوارئ من تطبيق السواق بيفتح حادث وتنبيه فوري للتشغيل ومالك العربية. لو التطبيق مش شغال: اتصال على رقم طوارئ التشغيل.', who: 'السواق → التشغيل', ev: 'رقم التنبيه/الحادث', esc: 'مفيش رد في ٥ دقايق → مدير التشغيل' },
    { k: 'capture', ph: 1, t: 'صوّر وثبّت', d: 'صور العربية والتلف والحمولة ولوحات الأرقام، وسجّل أسماء الشهود وأرقامهم. التصوير قبل أي تحميل أو سحب.', who: 'السواق', ev: 'صور مرفوعة على الحادث', esc: 'مفيش تصوير → سبب مكتوب' },
    { k: 'record', ph: 1, t: 'افتح السجل بالنوع والدرجة', d: 'اتأكد إن الحادث مسجّل بالنوع والدرجة والموقع ومرتبط بالنقلة والعربية والسواق.', who: 'التشغيل', ev: 'كود الحادث (IC-…)', esc: 'حادث مش مسجّل → تسجيل فوري' },
    { k: 'trip_decision', ph: 1, t: 'قرار النقلة', d: 'استكمال بمركبة بديلة، أو تحويل الحمولة، أو إيقاف مؤقت. القرار يتكتب بسببه على النقلة.', who: 'مدير التشغيل', ev: 'القرار وسببه ووقته', esc: 'قرار مالوش سبب → مرفوض' },
    { k: 'police', ph: 2, t: 'محضر شرطة', d: 'أي تلف أو إصابة أو طرف تالت: محضر برقم. من غير محضر المطالبة بتتوقف.', who: 'التشغيل + السواق', ev: 'رقم المحضر والقسم', esc: 'رفض تحرير محضر → الإدارة' },
    { k: 'notify_parties', ph: 2, t: 'أبلغ العميل والمالك', d: 'العميل صاحب البضاعة والمالك/الوكيل: اللي حصل، الإجراء، ووقت التحديث الجاي.', who: 'التشغيل', ev: 'نص الرسالة ووقتها', esc: 'العميل كبير → مدير الحساب' }
  ]),

  'عطل': P('عطل العربية', 'العطل مش نزاع مالي — بس كل ساعة وقوف بتتحول لخسارة وتأخير.', [
    { k: 'safe_stop', ph: 0, t: 'وقف آمن', d: 'العربية على جنب الطريق بمكان آمن، مثلث عاكس، وإضاءة لو ليل.', who: 'السواق', ev: 'صورة المكان', esc: 'طريق سريع → إبلاغ المرور' },
    { k: 'ops_alert', ph: 0, t: 'إخطار التشغيل', d: 'اتصل بالتشغيل وابعت زرار الطوارئ لو العربية واقفة في مكان خطر أو محمّلة.', who: 'السواق', ev: 'رقم التنبيه', esc: 'مفيش رد في ٥ دقايق → مدير التشغيل' },
    { k: 'diagnose', ph: 1, t: 'تشخيص سريع', d: 'إيه العطل؟ ينفع يتصلح على الطريق ولا محتاج ورشة؟ التكلفة التقديرية والوقت التقديري.', who: 'السواق + التشغيل', ev: 'وصف العطل + تقدير الوقت والتكلفة', esc: 'تكلفة فوق سقف الصرف → اعتماد' },
    { k: 'options', ph: 1, t: 'بدائل', d: 'ورشة/ونش قريب من دليل التجهيزات، أو عربية بديلة تنقل الحمولة. الحمولة القابلة للتلف بتاخد أولوية.', who: 'التشغيل', ev: 'البديل المختار وسببه', esc: 'مفيش بديل → مدير التشغيل' },
    { k: 'customer', ph: 2, t: 'إبلاغ العميل بالتأخير', d: 'لو العطل هيأخر التسليم: العميل يتعرف بالوقت الجديد المتوقع قبل ما يسأل.', who: 'التشغيل', ev: 'نص الرسالة ووقتها', esc: 'تأخير فوق ٦ ساعات → الإدارة' },
    { k: 'log_cost', ph: 3, t: 'سجّل التكلفة على العربية', d: 'الونش والورشة وقطع الغيار على حساب العربية/المالك حسب الاتفاق — بمستند.', who: 'التشغيل + الحسابات', ev: 'فاتورة/إيصال', esc: 'مصروف بلا مستند → مرفوض' }
  ]),

  'تلف بضاعة': P('تلف البضاعة', 'التلف بيتحدد لحظته: قبل التحميل، أثناء النقل، ولا عند التسليم — وكل لحظة ليها مسؤول مختلف.', [
    { k: 'stop_unload', ph: 0, t: 'أوقف التفريغ', d: 'لو التلف ظهر عند التسليم: وقّف التفريغ فورًا وسجّل حالة البضاعة على النقلة قبل أي حاجة تتحرك.', who: 'السواق', ev: 'حالة البضاعة عند التسليم + وقتها', esc: 'المستلم بيرفض التسجيل → التشغيل' },
    { k: 'photos', ph: 0, t: 'صور التلف', d: 'صور قريبة وبعيدة، عدد الطرود/الطبليات التالفة، ووزن التالف لو ممكن.', who: 'السواق', ev: 'صور + عدد + وزن', esc: 'تلف كبير → معاينة' },
    { k: 'compare', ph: 1, t: 'قارن بحالة التحميل', d: 'افتح إقرار حالة البضاعة عند الشحن. لو سليمة وقت التحميل، التلف حدث في النقل. لو كانت تالفة، المسألة بدأت قبل كده.', who: 'التشغيل', ev: 'إقرار التحميل مقابل إقرار التسليم', esc: 'إقرار التحميل ناقص → التشغيل يوثّق السبب' },
    { k: 'survey', ph: 1, t: 'معاينة', d: 'تلف فوق حد المعاينة: مندوب معاينة تأمين قبل ما البضاعة تتحرك من مكانها.', who: 'التشغيل', ev: 'تقرير المعاينة', esc: 'مندوب مش متاح → صور + محضر' },
    { k: 'value', ph: 2, t: 'حدد القيمة المتنازع عليها', d: 'قيمة البضاعة المعلنة في الطلب والفاتورة، والقيمة المطلوبة. الرقم بيتسجل في خانة المطالبة على الحادث.', who: 'الحسابات', ev: 'فاتورة/قيمة معلنة + المبلغ المطلوب', esc: 'قيمة غير معلنة → الإدارة' },
    { k: 'police', ph: 2, t: 'محضر', d: 'تلف جسيم أو خلاف مع المستلم: محضر برقم.', who: 'التشغيل', ev: 'رقم المحضر', esc: 'رفض → الإدارة' }
  ]),

  'تأخير': P('تأخير', 'التأخير بيتقاس بميعاد التسليم المتفق عليه، والسبب لازم يتكتب قبل ما الميعاد يعدّي مش بعده.', [
    { k: 'eta', ph: 0, t: 'وقت الوصول الجديد', d: 'موقع العربية + الوقت المتوقع للوصول، من السواق مباشرة.', who: 'التشغيل', ev: 'الموقع ووقت الوصول المتوقع', esc: 'مفيش رد من السواق → مالك العربية' },
    { k: 'cause', ph: 0, t: 'سبب التأخير', d: 'تحميل متأخر · طريق · عطل · جمارك · مستلم مش جاهز · جو. السبب يتكتب على النقلة.', who: 'التشغيل', ev: 'السبب المكتوب', esc: 'سبب غير واضح → تصعيد' },
    { k: 'notify', ph: 1, t: 'إبلاغ العميل قبل الميعاد', d: 'العميل يعرف بالتأخير والوقت الجديد قبل ما ميعاد التسليم يعدّي.', who: 'التشغيل', ev: 'نص الرسالة ووقتها', esc: 'عميل كبير → مدير الحساب' },
    { k: 'detention', ph: 1, t: 'عطلة/انتظار', d: 'لو التأخير من المستلم: سجّل وقت الوصول ووقت بدء التفريغ لحساب العطلة على القواعد المتعارف عليها.', who: 'التشغيل', ev: 'وقت الوصول وبدء التفريغ', esc: 'عطلة فوق اليوم → الحسابات' },
    { k: 'exempt', ph: 2, t: 'إعفاء من غرامة التأخير', d: 'لو السبب خارج السيطرة (حجز، جمارك، جو): سجّل الإعفاء بسببه على النقلة قبل الإقفال.', who: 'مدير التشغيل', ev: 'سبب الإعفاء', esc: 'غرامة اتخصمت بالغلط → الحسابات' }
  ]),

  'نزاع مالي': P('نزاع مالي مع العميل أو الوكيل', 'الفلوس المتنازع عليها بتتحجز — مفيش خصم أو صرف قبل قرار مكتوب.', [
    { k: 'freeze', ph: 0, t: 'حدد المبلغ المتنازع عليه', d: 'الرقم بالظبط: فاتورة · بند · خصم · عطلة · غرامة. الرقم بيتسجل في خانة المطالبة على الحادث.', who: 'الحسابات', ev: 'المبلغ + المستند اللي عليه الخلاف', esc: 'مبلغ كبير → الإدارة' },
    { k: 'hold', ph: 0, t: 'احجز المبلغ', d: 'المبلغ المتنازع عليه بيتحجز من مستحق الطرف التاني لحد القرار. النقلة بتتقفل ماليًا عادي — الحجز بيمنع الصرف مش الإقفال.', who: 'الحسابات', ev: 'المبلغ المحتجز على النقلة', esc: 'صرف اتم قبل الحجز → وقف فوري' },
    { k: 'evidence', ph: 1, t: 'لمّ المستندات', d: 'العقد/الاتفاق · عرض السعر · البوليصة · الفواتير · إثبات التسليم · مراسلات الاتفاق على الرقم.', who: 'الحسابات', ev: 'قايمة المستندات', esc: 'اتفاق شفهي بس → مكتوب من الطرفين' },
    { k: 'position', ph: 1, t: 'موقف ديزل مكتوب', d: 'سطرين: إحنا بنطلب إيه وبالدليل إيه. من غير لغة تهديد.', who: 'الحسابات + الإدارة', ev: 'نص الموقف', esc: 'الطرف رافض → تصعيد للإدارة' },
    { k: 'settle', ph: 2, t: 'قرار التسوية', d: 'سداد كامل · خصم جزئي · رفض. القرار باسم صاحبه ووقته، والحجز بيتفك بالرقم النهائي.', who: 'الإدارة', ev: 'قرار التسوية والرقم', esc: '—' },
    { k: 'legal', ph: 3, t: 'اللجوء للقانون', d: 'لو التسوية فشلت: الملف يتحوّل للمحامي بكل المستندات. مفيش خطوة قانونية من غير موافقة الإدارة.', who: 'الإدارة', ev: 'قرار التحويل ومستنداته', esc: '—' }
  ]),

  'شكوى عميل': P('شكوى عميل', 'الشكوى بتتقفل برضا العميل أو بسبب مكتوب — مش بالسكوت.', [
    { k: 'ack', ph: 0, t: 'استلام الشكوى', d: 'سجّل الشكوى على النقلة/العميل بنصها ووقتها، وابعت للعميل «وصلت وهنرد خلال …».', who: 'خدمة العملاء/التشغيل', ev: 'نص الشكوى + وقت الاستلام', esc: 'شكوى عميل كبير → مدير الحساب' },
    { k: 'owner', ph: 0, t: 'مسؤول واحد', d: 'حدد مسؤول واحد للشكوى. الشكوى اللي ليها مسؤولين بتتوه.', who: 'مدير التشغيل', ev: 'اسم المسؤول', esc: 'مفيش مسؤول → المدير' },
    { k: 'facts', ph: 1, t: 'الوقائع', d: 'افتح النقلة والسجل: المراحل والتوقيتات والصور والمراسلات. الشكوى بتتحاكم على الوقائع مش على الانطباع.', who: 'المسؤول', ev: 'ملخص الوقائع', esc: 'وقائع ناقصة → استكمال' },
    { k: 'answer', ph: 1, t: 'رد مكتوب للعميل', d: 'رد واحد واضح: إحنا عملنا إيه، هنعمل إيه، وامتى. من غير وعود مالية من غير اعتماد.', who: 'المسؤول', ev: 'نص الرد', esc: 'تعويض مطلوب → الإدارة' },
    { k: 'close', ph: 2, t: 'إقفال الشكوى', d: 'رضا العميل أو سبب عدم الرضا مكتوب، والحادث بيتقفل بالحل.', who: 'المسؤول', ev: 'الحل/القرار', esc: 'العميل لسه غاضب → الإدارة' }
  ]),

  'شكوى مورد': P('شكوى مورد (مالك/وكيل/سواق)', 'المورد جزء من الشغل — شكوته بتتسجل وتتقفل زي شكوى العميل بالظبط.', [
    { k: 'ack', ph: 0, t: 'استلام الشكوى', d: 'سجّل الشكوى بنصها ووقتها واربطها بالنقلة/العربية.', who: 'التشغيل', ev: 'نص الشكوى', esc: 'شكوى عن فلوس → الحسابات' },
    { k: 'money_check', ph: 0, t: 'مراجعة المستحقات', d: 'لو الشكوى مالية: راجع مستحقاته على النقلة والتسوية والدفعات قبل أي رد.', who: 'الحسابات', ev: 'كشف المستحقات', esc: 'فرق غير مبرر → الإدارة' },
    { k: 'answer', ph: 1, t: 'رد مكتوب', d: 'رد واحد واضح بالموقف والخطوة الجاية والوقت.', who: 'التشغيل/الحسابات', ev: 'نص الرد', esc: 'مورد مهم → الإدارة' },
    { k: 'close', ph: 2, t: 'الإقفال', d: 'الحل مكتوب، أو سبب عدم الحل. لو السبب في ديزل: يتصلح ويتسجل.', who: 'التشغيل', ev: 'الحل/القرار', esc: '—' }
  ]),

  'مخالفة / غرامة': P('مخالفة أو غرامة', 'الغرامة بند مالي على النقلة — لازم مستند وسبب وقرار مين يتحملها.', [
    { k: 'doc', ph: 0, t: 'المستند', d: 'إيصال المخالفة/الغرامة: الجهة، الرقم، التاريخ، المبلغ، وسببها.', who: 'السواق/التشغيل', ev: 'صورة الإيصال', esc: 'مفيش إيصال → مرفوضة' },
    { k: 'who', ph: 1, t: 'مين يتحملها', d: 'السواق · المالك · ديزل · العميل — حسب السبب والاتفاق. القرار يتكتب.', who: 'مدير التشغيل', ev: 'القرار وسببه', esc: 'مبلغ كبير → الإدارة' },
    { k: 'charge', ph: 2, t: 'تحميلها على الحساب', d: 'تتسجل على النقلة/العربية في مكانها الصح، وتظهر في التسوية.', who: 'الحسابات', ev: 'القيد', esc: '—' },
    { k: 'appeal', ph: 2, t: 'الاعتراض', d: 'لو الغرامة ظلم: الاعتراض بيبدأ قبل انتهاء مدة الاعتراض المكتوبة على الإيصال.', who: 'التشغيل', ev: 'رقم الاعتراض', esc: '—' }
  ]),

  'تقييم سلبي': P('تقييم سلبي', 'التقييم السلبي بلاغ تشغيلي مش رأي — بيتقرا ويتحول لإجراء.', [
    { k: 'read', ph: 0, t: 'اقرا التقييم', d: 'مين قيّم، على أي نقلة، والنص بالكامل. التقييمات بتتقرا كلها مش اللي واخدة نجمة واحدة بس.', who: 'التشغيل', ev: 'نص التقييم', esc: 'تقييم من عميل كبير → مدير الحساب' },
    { k: 'verify', ph: 1, t: 'اتأكد من الواقعة', d: 'راجع النقلة والسجل. فيه سبب حقيقي ولا سوء فهم؟', who: 'التشغيل', ev: 'ملخص', esc: '—' },
    { k: 'act', ph: 1, t: 'إجراء', d: 'تصحيح للعميل، أو تدريب/تنبيه للسواق، أو تعديل إجراء. الإجراء يتسجل.', who: 'مدير التشغيل', ev: 'الإجراء', esc: 'تكرار من نفس السواق → ملفه' },
    { k: 'close', ph: 2, t: 'الإقفال', d: 'اتقفلت بالإجراء، والحادث بيتقفل بالحل.', who: 'التشغيل', ev: 'الحل', esc: '—' }
  ]),

  'غش في الوزن أو المستندات': P('غش في الوزن أو المستندات', 'الغش بيفسد التسعير والتسوية — التثبيت قبل أي اتهام، والاتهام مش من شغل التشغيل.', [
    { k: 'hold', ph: 0, t: 'وقّف التسوية', d: 'أوقف تسوية النقلة والفاتورة المرتبطة قبل أي صرف أو خصم.', who: 'الحسابات', ev: 'حالة التسوية موقوفة', esc: 'صرف اتم → الإدارة فورًا' },
    { k: 'weigh', ph: 0, t: 'الوزن التاني', d: 'وزن على ميزان تاني (ميزان محايد أو ميزان العميل) بنفس الحمولة، وسجّل قراءة الميزانين والصور.', who: 'التشغيل', ev: 'قراءتين موثقتين + صور', esc: 'ميزان تاني مش متاح → التشغيل يوثّق' },
    { k: 'docs', ph: 1, t: 'فحص المستندات', d: 'البوليصة · تصريح الحمولة · رخصة العربية · إذن التحميل: مطابقة ولا فيه تعديل أو توقيع ناقص؟', who: 'التشغيل', ev: 'قايمة الفروق', esc: 'تزوير واضح → الإدارة والمحامي' },
    { k: 'compare', ph: 1, t: 'مقارنة الأرقام', d: 'وزن التحميل مقابل وزن التسليم مقابل المعلن في الطلب — الفرق ونسبته.', who: 'الحسابات', ev: 'جدول الفرق', esc: 'فرق فوق الحد المسموح → الإدارة' },
    { k: 'decision', ph: 2, t: 'قرار', d: 'تصحيح الرقم وتسوية الفرق، أو رفض البضاعة/الفاتورة. القرار مكتوب بسببه. مفيش اتهام شخصي في أي مستند.', who: 'الإدارة', ev: 'القرار', esc: 'خلاف مع العميل → نزاع مالي' }
  ]),

  'حجز العربية (مرور أو جمارك)': P('حجز العربية (مرور أو جمارك)', 'الحجز بيوقف العربية والحمولة — العدّاد بيتوقف والنقلة بتتعلم معفي من التأخير.', [
    { k: 'papers', ph: 0, t: 'اعرف سبب الحجز', d: 'مرور ولا جمارك؟ إيه المستند المطلوب؟ رقم المحضر/الإيصال واسم الجهة والمسؤول.', who: 'السواق', ev: 'صورة المحضر/الإيصال', esc: 'حجز بضاعة → التشغيل فورًا' },
    { k: 'ops', ph: 0, t: 'إخطار التشغيل', d: 'التشغيل يعرف المكان والجهة ورقم المسؤول — عشان يتحرك بالورق بدل ما يتحرك بالسؤال.', who: 'السواق → التشغيل', ev: 'بيانات الجهة', esc: 'مفيش رد → مدير التشغيل' },
    { k: 'legal_docs', ph: 1, t: 'لمّ الورق', d: 'رخصة العربية والسواق · البوليصة · تصريح الحمولة · إذن التحميل — نسخ واضحة.', who: 'التشغيل', ev: 'الملف', esc: 'ورق ناقص → إدارة' },
    { k: 'customer', ph: 1, t: 'إبلاغ العميل', d: 'العميل يعرف بالحجز وأثره على موعد التسليم قبل ما يسأل.', who: 'التشغيل', ev: 'نص الرسالة', esc: 'بضاعة قابلة للتلف → أولوية' },
    { k: 'release', ph: 2, t: 'فك الحجز', d: 'سجّل تاريخ الفك وعدد أيام الحجز. الأيام بتتمدد على ميعاد التسليم والنقلة بتتعلم معفي من التأخير.', who: 'التشغيل', ev: 'تاريخ الفك + عدد الأيام', esc: 'حجز فوق ٣ أيام → الإدارة' },
    { k: 'cost', ph: 3, t: 'تكلفة الحجز', d: 'أرضية/غرامة/مصاريف فك — على مين؟ قرار مكتوب قبل ما تتحمل على الحساب.', who: 'الحسابات + الإدارة', ev: 'القرار والمبلغ', esc: '—' }
  ]),

  'وفاة': P('وفاة (سواق أو حد في الطريق أو الحمولة)', 'أخطر نوع. الترتيب: الأرواح والكرامة أولًا، وبعدها الإبلاغ الرسمي، وبعدها الشغل.', [
    { k: 'emergency', ph: 0, t: 'الإسعاف والنجدة', d: 'اتصل بالإسعاف والنجدة فورًا. ممنوع أي تصوير للجثة أو للضحايا، وممنوع أي تصريح للصحافة.', who: 'السواق/أقرب شخص', ev: 'وقت الاتصال', esc: '—' },
    { k: 'ops_chain', ph: 0, t: 'سلسلة الإبلاغ', d: 'التشغيل → الإدارة → المالك/الوكيل → السواق ومسؤولو ديزل. سلسلة واحدة، ومفيش إبلاغ منفرد من أي حد تاني.', who: 'مدير التشغيل', ev: 'سجل الإبلاغ بالوقت والأسماء', esc: '—' },
    { k: 'hold', ph: 0, t: 'وقف النقلة', d: 'النقلة بتتوقف فورًا وتتعلم «متوقفة — وفاة». مفيش تحميل ولا تفريغ ولا تحريك للعربية إلا بقرار رسمي.', who: 'التشغيل', ev: 'حالة النقلة', esc: '—' },
    { k: 'authority', ph: 1, t: 'الجهات', d: 'محضر الشرطة والطب الشرعي ونيابة/جهة العمل حسب الحالة. ديزل بتتعاون بالورق، ومفيش أي إقرار مسؤولية.', who: 'الإدارة + المحامي', ev: 'رقم المحضر والجهة', esc: 'أي طلب تعويض فوري → المحامي' },
    { k: 'family', ph: 1, t: 'التواصل مع الأهل', d: 'مسؤول واحد من ديزل بيتواصل مع أهل المتوفي، بأسلوب محترم، ومن غير أي وعد مالي من غير اعتماد.', who: 'الإدارة', ev: 'اسم المسؤول وسجل التواصل', esc: '—' },
    { k: 'reassign', ph: 2, t: 'إعادة الإسناد', d: 'لو الحمولة لسه في الطريق: قرار إعادة إسناد مستحق خلال ٢٤ ساعة مع عربية وسواق بديل.', who: 'مدير التشغيل', ev: 'قرار إعادة الإسناد', esc: 'حمولة قابلة للتلف → أولوية' },
    { k: 'audit', ph: 3, t: 'مراجعة وتوثيق', d: 'ملف كامل: المحضر، المراسلات، قرارات النقلة، والمطالبات. التدقيق قبل أي كلام مالي.', who: 'الإدارة', ev: 'ملف الحادث', esc: '—' }
  ]),

  'سرقة بضاعة': P('سرقة البضاعة', 'أول ٣٠ دقيقة هي اللي بتحدد لو البضاعة هترجع — التبليغ السريع أهم من التصوير.', [
    { k: 'police', ph: 0, t: 'بلّغ الشرطة فورًا', d: 'اتصل بالنجدة واتحرك لأقرب قسم. رقم المحضر هو أساس أي مطالبة.', who: 'السواق', ev: 'رقم المحضر والقسم', esc: 'مفيش محضر → المطالبة بتتوقف' },
    { k: 'ops', ph: 0, t: 'إخطار التشغيل', d: 'التشغيل يعرف المكان والوقت وآخر موقع معروف للعربية، ويبلّغ مالك العربية.', who: 'السواق → التشغيل', ev: 'آخر موقع + وقت', esc: '—' },
    { k: 'scene', ph: 1, t: 'المكان زي ما هو', d: 'ممنوع ترتيب أو تحريك أي حاجة في مكان السرقة قبل معاينة الشرطة/التأمين.', who: 'السواق', ev: 'صور المكان', esc: '—' },
    { k: 'customer', ph: 1, t: 'إبلاغ العميل', d: 'صاحب البضاعة يعرف فورًا: الكمية المسروقة، المحضر، والخطوة الجاية.', who: 'التشغيل', ev: 'نص الرسالة', esc: 'عميل كبير → الإدارة' },
    { k: 'value', ph: 2, t: 'قيمة المسروق', d: 'قيمة البضاعة المعلنة والكمية المسروقة من البوليصة والفاتورة، وتسجيلها في خانة المطالبة.', who: 'الحسابات', ev: 'الفاتورة + الكمية', esc: 'قيمة غير معلنة → الإدارة' },
    { k: 'followup', ph: 3, t: 'متابعة المحضر', d: 'متابعة أسبوعية مع القسم/النيابة لحد نتيجة، وكل متابعة بتتسجل على الحادث.', who: 'التشغيل', ev: 'سجل المتابعة', esc: '—' }
  ]),

  'سرقة العربية أو وقود': P('سرقة العربية أو الوقود', 'العربية أو السولار — نفس المسار: بلاغ فوري، مكان زي ما هو، ومطالبة موثقة.', [
    { k: 'police', ph: 0, t: 'بلّغ الشرطة', d: 'النجدة فورًا ورقم المحضر. سرقة العربية أو السولار جريمة مش خلاف تشغيلي.', who: 'السواق/المالك', ev: 'رقم المحضر', esc: '—' },
    { k: 'ops', ph: 0, t: 'إخطار التشغيل والمالك', d: 'التشغيل بيعرف، والمالك بيعرف من التشغيل مش من السواق.', who: 'التشغيل', ev: 'سجل الإبلاغ', esc: '—' },
    { k: 'gps', ph: 1, t: 'آخر موقع', d: 'آخر إحداثيات من النظام/التطبيق، وأي أثر (كاميرات، شهود).', who: 'التشغيل', ev: 'آخر موقع + وقت', esc: '—' },
    { k: 'fuel_check', ph: 1, t: 'لو سرقة سولار', d: 'قراءة السولار قبل وبعد، الكمية، وسجل التعبئة الأخير — عشان الفرق يبقى رقم مش كلام.', who: 'التشغيل', ev: 'قراءتين + سجل التعبئة', esc: 'فرق كبير → الحسابات' },
    { k: 'claim', ph: 2, t: 'المطالبة', d: 'التأمين (لو التغطية شاملة) والمطالبة بالكمية/القيمة — بالمستندات.', who: 'الحسابات', ev: 'ملف المطالبة', esc: '—' },
    { k: 'replace', ph: 2, t: 'بديل للنقلة', d: 'لو العربية اتسرقت وهي محمّلة: قرار بديل للحمولة قبل ما تبوظ.', who: 'مدير التشغيل', ev: 'القرار', esc: '—' }
  ]),

  'أخرى': P('إجراء عام (أي نوع تاني)', 'لو النوع مالوش إجراء مخصوص: سجّل، ثبّت، عيّن مسؤول، وأبلغ — وبعدها اقترح إجراء للنوع ده.', [
    { k: 'record', ph: 0, t: 'سجّل الواقعة', d: 'نوعها، مكانها، وقتها، والنقلة والعربية والسواق لو ليها علاقة.', who: 'التشغيل', ev: 'كود الحادث', esc: 'خطر على الأرواح → إسعاف/نجدة' },
    { k: 'owner', ph: 0, t: 'مسؤول واحد', d: 'حدد مسؤول واحد للمتابعة.', who: 'مدير التشغيل', ev: 'الاسم', esc: '—' },
    { k: 'facts', ph: 1, t: 'ثبّت الوقائع', d: 'صور ومستندات وأقوال — قبل ما الذاكرة تتغير.', who: 'المسؤول', ev: 'ملف المستندات', esc: '—' },
    { k: 'parties', ph: 1, t: 'أبلغ الأطراف', d: 'كل طرف معني يعرف اللي حصل والخطوة الجاية.', who: 'المسؤول', ev: 'نص الرسالة', esc: '—' },
    { k: 'close', ph: 2, t: 'الإقفال بحل مكتوب', d: 'الحل أو القرار مكتوب باسم صاحبه.', who: 'المسؤول', ev: 'الحل', esc: '—' }
  ]),
  // UJ-DISP-13-6 (DEF-230، ٣١ ديسمبر ٢٠٢٦): عجز الكمية — أخطر حالة مالية في التسليم،
  // وكانت بتقع على إجراء «أخرى» العام. البضاعة الناقصة بتتحول لمطالبة عميل وخصم مورد،
  // فالإجراء بيقفل لحظة الإثبات: الوزن/العدّ قبل التوقيع، والرصاص، والصور.
  'عجز كمية': P('عجز كمية', 'البضاعة الناقصة بتتحول لمطالبة على العميل وخصم على المورد — الإثبات بيتقفل في أول ٣٠ دقيقة.', [
    { k: 'no_sign', ph: 0, t: 'ممنوع التوقيع على «استلمت سليم»', d: 'أي فرق في الكمية أو الوزن: وقّف التوقيع على إيصال التسليم. توقيع «سليم» بيقفل المطالبة قبل ما تتفتح.', who: 'السواق + المستلم', ev: 'صورة إيصال التسليم قبل التوقيع', esc: 'المستلم بيرفض يوقّف → التشغيل فورًا' },
    { k: 'weigh_count', ph: 0, t: 'وزن/عدّ فوري', d: 'وزن أو عدّ على ميزان المستلم، وسجّل الرقم الظاهر والرقم المتفق عليه والفرق.', who: 'السواق + المستلم', ev: 'صورة الميزان + الرقمين', esc: 'مفيش ميزان → ميزان أقرب نقطة قبل تحريك البضاعة' },
    { k: 'ops_alert', ph: 0, t: 'إخطار التشغيل وفتح بلاغ العجز', d: 'بلاغ عجز بالنوع والدرجة، مربوط بالنقلة والعربية والسواق. من غير بلاغ مفيش خصم على حد.', who: 'السواق', ev: 'كود البلاغ', esc: 'التطبيق واقف → التشغيل يسجّله فورًا' },
    { k: 'seals', ph: 1, t: 'افحص الرصاص والأختام', d: 'رصاص/أختام سليمة وقت التحميل ووقت التسليم؟ صوّرهم. الرصاص المكسور بيغيّر المسؤولية.', who: 'السواق', ev: 'صور الرصاص قبل وبعد', esc: 'رصاص مكسور → إخطار التشغيل والإدارة' },
    { k: 'photos', ph: 1, t: 'صوّر الحمولة والفرق', d: 'صور للحمولة كاملة وللمكان اللي ناقص فيه، وعدد الطرود/الطبليات.', who: 'السواق', ev: 'صور + عدد', esc: '—' },
    { k: 'tolerance', ph: 2, t: 'قرار: عجز حقيقي ولا فرق مسموح؟', d: 'قارن الفرق بنسبة السماح في مطابقة الكميات المسجلة على النقلة. الفرق اللي في السماح مش عجز.', who: 'التشغيل', ev: 'الفرق ونسبة السماح على النقلة', esc: 'الفرق كبير → مدير التشغيل' },
    { k: 'record', ph: 3, t: 'سجّل العجز على النقلة', d: 'مطالبة العميل والخصم على المورد بيتسجلوا على البلاغ، وبيتحسبوا في التسوية. صفر تسجيل = صفر استرداد.', who: 'التشغيل + الحسابات', ev: 'كود العجز على النقلة', esc: 'رفض الطرف → نزاع مسجّل' }
  ]),

};

// ---------------- التخزين ----------------
let _ok = false;
function ensure() {
  if (_ok) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS dispute_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    incident TEXT NOT NULL UNIQUE,
    type TEXT, type_norm TEXT, playbook TEXT,
    started_by TEXT, started_at TEXT,
    status TEXT NOT NULL DEFAULT '${OPEN}',
    closed_by TEXT, closed_at TEXT, close_note TEXT,
    is_test INTEGER NOT NULL DEFAULT 0)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS dispute_run_steps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER NOT NULL,
    step_key TEXT NOT NULL,
    done_at TEXT, done_by TEXT, note TEXT,
    UNIQUE(run_id, step_key))`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS dispute_runs_status ON dispute_runs(status)'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'disputeguide.js:198' }); } catch (x) {} }
  _ok = true;
}

// ---------------- الأنواع ----------------
function settingsTypes() {
  let ls = {};
  try { ls = (D.getSettings() || {}).lists || {}; } catch (e) { ls = {}; }
  let t = ls.incident_types;
  if (!Array.isArray(t) || !t.length) {
    try { t = require('./meta').DEFAULT_LISTS.incident_types; } catch (e) { t = []; }
  }
  return Array.isArray(t) ? t.filter(Boolean) : [];
}

function canonical(type) {
  const raw = String(type || '').trim();
  if (!raw) return 'أخرى';
  if (PLAYBOOKS[raw]) return raw;
  const n = norm(raw), n2 = bare(n);
  for (const k of Object.keys(PLAYBOOKS)) if (norm(k) === n || bare(norm(k)) === n2) return k;
  for (const [a, k] of Object.entries(ALIASES)) if (norm(a) === n || bare(norm(a)) === n2) return k;
  // مطابقة جزئية: «حادث مروري على الطريق» → حادث
  for (const k of Object.keys(PLAYBOOKS)) { if (k === 'أخرى') continue; const kn = norm(k), kb = bare(kn); if (kn && (n.includes(kn) || kn.includes(n) || (kb && (n2.includes(kb) || kb.includes(n2))))) return k; }
  for (const [a, k] of Object.entries(ALIASES)) { const an = norm(a); if (an && n.includes(an)) return k; }
  return 'أخرى';
}

function playbookFor(type) {
  const key = canonical(type);
  const pb = PLAYBOOKS[key] || PLAYBOOKS['أخرى'];
  const have = new Set(pb.steps.map((s) => s.k));
  const steps = pb.steps.concat(TAIL.filter((s) => !have.has(s.k)));
  return { key, label: pb.label, hint: pb.hint, steps: steps.map((s, i) => Object.assign({ n: i + 1, phase: PHASES[s.ph] || PHASES[3] }, s)) };
}

function catalog() {
  const types = settingsTypes();
  return types.map((t) => {
    const pb = playbookFor(t);
    return { type: t, playbook: pb.key, label: pb.label, steps: pb.steps.length, custom: pb.key !== 'أخرى' };
  });
}

// ---------------- التشغيل ----------------
const row = (code) => { try { return D.getRow('incidents', String(code || '')); } catch (e) { return null; } };

function runOf(code) {
  ensure();
  try { return D.db.prepare('SELECT * FROM dispute_runs WHERE incident=?').get(String(code)) || null; } catch (e) { return null; }
}

function stepsOf(runId) {
  ensure();
  try { return D.db.prepare('SELECT step_key, done_at, done_by, note FROM dispute_run_steps WHERE run_id=?').all(runId); } catch (e) { return []; }
}

function state(code) {
  const inc = row(code);
  if (!inc) return { ok: false, code: 'INCIDENT_MISSING', message: 'الحادث غير موجود' };
  const pb = playbookFor(inc.type);
  const run = runOf(code);
  const done = run ? stepsOf(run.id) : [];
  const map = new Map(done.map((d) => [String(d.step_key), d]));
  const first = pb.steps.filter((s) => s.ph === 0);
  const doneFirst = first.filter((s) => map.has(s.k)).length;
  return {
    ok: true,
    incident: { code: inc.code, type: inc.type || '', severity: inc.severity || '', status: inc.status || '', date: inc.date || '', title: inc.title || '', operation: inc.operation || '' },
    playbook: { key: pb.key, label: pb.label, hint: pb.hint },
    steps: pb.steps.map((s) => {
      const d = map.get(s.k);
      return { k: s.k, n: s.n, ph: s.ph, phase: s.phase, t: s.t, d: s.d, who: s.who, ev: s.ev, esc: s.esc, done: !!d, done_at: d ? d.done_at : null, done_by: d ? d.done_by : null, note: d ? d.note : null };
    }),
    run: run ? { id: run.id, status: run.status, started_by: run.started_by, started_at: run.started_at, closed_by: run.closed_by, closed_at: run.closed_at, close_note: run.close_note } : null,
    progress: { total: pb.steps.length, done: done.length, first30: first.length, first30_done: doneFirst }
  };
}

function start(code, u) {
  const inc = row(code);
  if (!inc) throw Object.assign(new Error('الحادث غير موجود'), { status: 404 });
  ensure();
  const pb = playbookFor(inc.type);
  const ex = runOf(code);
  if (ex && ex.status === OPEN) return Object.assign(state(code), { started: false, note: 'الإجراء جاري بالفعل' });
  const now = D.now(), who = (u && (u.name || u.username)) || 'system';
  D.db.prepare('INSERT INTO dispute_runs(incident,type,type_norm,playbook,started_by,started_at,status) VALUES(?,?,?,?,?,?,?) ON CONFLICT(incident) DO UPDATE SET type=excluded.type, type_norm=excluded.type_norm, playbook=excluded.playbook, started_by=excluded.started_by, started_at=excluded.started_at, status=excluded.status, closed_by=NULL, closed_at=NULL, close_note=NULL')
    .run(String(code), String(inc.type || ''), norm(inc.type), pb.key, who, now, OPEN);
  try { D.audit(who, 'dispute_guide_start', 'incidents', String(code), { playbook: pb.key }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'disputeguide.js:287' }); } catch (x) {} }
  D.bump();
  return Object.assign(state(code), { started: true });
}

function tick(code, stepKey, u, note) {
  const inc = row(code);
  if (!inc) throw Object.assign(new Error('الحادث غير موجود'), { status: 404 });
  const pb = playbookFor(inc.type);
  if (!pb.steps.some((s) => s.k === String(stepKey))) throw Object.assign(new Error('خطوة غير معروفة في إجراء هذا النوع'), { status: 400 });
  let run = runOf(code);
  if (!run || run.status !== OPEN) throw Object.assign(new Error('ابدأ الإجراء الأول'), { status: 409 });
  const now = D.now(), who = (u && (u.name || u.username)) || 'system';
  D.db.prepare('INSERT INTO dispute_run_steps(run_id,step_key,done_at,done_by,note) VALUES(?,?,?,?,?) ON CONFLICT(run_id,step_key) DO UPDATE SET done_at=excluded.done_at, done_by=excluded.done_by, note=excluded.note')
    .run(run.id, String(stepKey), now, who, note ? String(note).slice(0, 500) : null);
  try { D.audit(who, 'dispute_guide_step', 'incidents', String(code), { step: String(stepKey) }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'disputeguide.js:302' }); } catch (x) {} }
  D.bump();
  return state(code);
}

function undo(code, stepKey, u) {
  const run = runOf(code);
  if (!run) throw Object.assign(new Error('مفيش إجراء على الحادث'), { status: 404 });
  if (run.status !== OPEN) throw Object.assign(new Error('الإجراء مقفول'), { status: 409 });
  D.db.prepare('DELETE FROM dispute_run_steps WHERE run_id=? AND step_key=?').run(run.id, String(stepKey));
  try { D.audit((u && (u.name || u.username)) || 'system', 'dispute_guide_undo', 'incidents', String(code), { step: String(stepKey) }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'disputeguide.js:312' }); } catch (x) {} }
  D.bump();
  return state(code);
}

function close(code, u, note) {
  const run = runOf(code);
  if (!run) throw Object.assign(new Error('مفيش إجراء على الحادث'), { status: 404 });
  const st = state(code);
  const openFirst = st.steps.filter((s) => s.ph === 0 && !s.done);
  if (openFirst.length) throw Object.assign(new Error('لسه فيه ' + openFirst.length + ' خطوة من أول ٣٠ دقيقة مفتوحة: ' + openFirst.map((s) => s.t).join(' · ')), { status: 409 });
  const now = D.now(), who = (u && (u.name || u.username)) || 'system';
  D.db.prepare('UPDATE dispute_runs SET status=?, closed_by=?, closed_at=?, close_note=? WHERE id=?').run(CLOSED, who, now, note ? String(note).slice(0, 600) : null, run.id);
  try { D.audit(who, 'dispute_guide_close', 'incidents', String(code), { note: note ? String(note).slice(0, 200) : null }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'disputeguide.js:325' }); } catch (x) {} }
  D.bump();
  return state(code);
}

// ---------------- اللوحة ----------------
function board() {
  ensure();
  let incs = [];
  try { incs = D.allRows('incidents') || []; } catch (e) { incs = []; }
  const openInc = incs.filter((i) => !['تم الحل', 'مغلق بدون حل'].includes(String(i.status || '')));
  const runs = new Map();
  try { for (const r of D.db.prepare('SELECT * FROM dispute_runs').all()) runs.set(String(r.incident), r); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'disputeguide.js:337' }); } catch (x) {} }
  const doneCount = new Map();
  try { for (const r of D.db.prepare('SELECT run_id, COUNT(*) n FROM dispute_run_steps GROUP BY run_id').all()) doneCount.set(+r.run_id, +r.n); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'disputeguide.js:339' }); } catch (x) {} }
  const byType = new Map();
  let noRun = 0, running = 0, firstDone = 0, firstTotal = 0;
  for (const i of openInc) {
    const r = runs.get(String(i.code));
    const pb = playbookFor(i.type);
    const t = String(i.type || '—');
    const cell = byType.get(t) || { type: t, open: 0, running: 0, no_run: 0 };
    cell.open++;
    if (!r) { cell.no_run++; noRun++; }
    else if (r.status === OPEN) { cell.running++; running++; }
    const first = pb.steps.filter((s) => s.ph === 0).length;
    firstTotal += first;
    firstDone += Math.min(first, r ? (doneCount.get(+r.id) || 0) : 0);
    byType.set(t, cell);
  }
  return {
    open_incidents: openInc.length,
    no_run: noRun,
    running,
    first30: { done: firstDone, total: firstTotal },
    by_type: Array.from(byType.values()).sort((a, b) => b.open - a.open),
    playbooks: catalog()
  };
}

// ---------------- المسارات ----------------
const can = (u, role) => !!u && (READ.includes(u.role) || (u.role === role));

async function route({ req, res, p, method, u, send, readBody, bad, forbid }) {
  if (p[0] !== 'disputes' || p[1] !== 'guide') return false;
  const _ro = !!u && READONLY.includes(u.role) && method === 'GET';   // قراءة فقط: مفيش فعل
  if (!u || !(READ.includes(u.role) || _ro)) throw forbid('شاشة النزاعات للموظفين');

  if (!p[2] && method === 'GET') { return send(res, 200, Object.assign({ ok: true }, board())), true; }

  if (p[2] && method === 'GET') {
    const st = state(decodeURIComponent(p[2]));
    if (!st.ok) throw bad(st.message);
    return send(res, 200, Object.assign({ ok: true }, st)), true;
  }

  const code = p[2] ? decodeURIComponent(p[2]) : '';
  if (method === 'POST' && p[3] === 'start') { const b = await readBody(req) || {}; return send(res, 200, Object.assign({ ok: true }, start(code, u))), true; }
  if (method === 'POST' && p[3] === 'step') { const b = (await readBody(req)) || {}; if (!b.key) throw bad('حدد الخطوة'); return send(res, 200, Object.assign({ ok: true }, tick(code, b.key, u, b.note))), true; }
  if (method === 'POST' && p[3] === 'undo') { const b = (await readBody(req)) || {}; if (!b.key) throw bad('حدد الخطوة'); return send(res, 200, Object.assign({ ok: true }, undo(code, b.key, u))), true; }
  if (method === 'POST' && p[3] === 'close') { const b = (await readBody(req)) || {}; return send(res, 200, Object.assign({ ok: true }, close(code, u, b.note))), true; }
  return false;
}


// ============================================================================
// UJ-DISP-13-13 (DEF-232، ٣١ ديسمبر ٢٠٢٦): «اللي النظام بيعمله أوتوماتيك» في أول ٣٠ دقيقة.
// كل حاجة بيعملها النظام من نفسه مكتوبة: امتى (المرحلة) · بيعمل إيه · مصدره في الكود.
// مفيش سطر بيقول إن النظام بيحكم على المسؤولية — القرار بشري ومكتوب.
// ============================================================================
const AUTOMATIC = [
  { k: 'incident_record', ph: 0, what: 'تسجيل الواقعة بكود ونوع ودرجة، وربطها بالنقلة والعربية والسواق', src: 'meta.js incidents' },
  { k: 'age', ph: 0, what: 'حساب «مفتوح منذ كام يوم» تلقائيًا لكل واقعة مفتوحة', src: 'compute.js incidents.age' },
  { k: 'notify', ph: 0, what: 'إشعار التشغيل والإدارة لحظة تسجيل الواقعة', src: 'incidentscen.js' },
  { k: 'badge', ph: 0, what: 'شارة «مشاكل الرحلات» في لوحة التحكم (نزاعات + عجوزات)', src: 'server.js ops_problems' },
  { k: 'step_stamp', ph: 1, what: 'توقيت كل خطوة إجراء ومين علّمها، أول ما تتعلم', src: 'disputeguide.tick' },
  { k: 'overdue', ph: 2, what: 'رصد خطوات «أول ٣٠ دقيقة» المتأخرة في لوحة الإجراءات', src: 'disputeguide.board' },
  { k: 'no_auto_verdict', ph: 3, what: 'مفيش حكم أوتوماتيك على المسؤولية ولا مبلغ — القرار بشري ومكتوب', src: 'disputeguide.js حدود متعمّدة' }
];

function automatic(type) {
  const pb = type ? playbookFor(type) : null;
  return { type: type || null, playbook: pb ? pb.key : null, actions: AUTOMATIC.slice() };
}

async function routeAuto({ res, p, method, u, send, forbid }) {
  if (p[0] !== 'disputes' || p[1] !== 'auto-actions' || method !== 'GET') return false;
  if (!u || !(READ.includes(u.role) || READONLY.includes(u.role))) throw forbid('كتالوج إجراءات النظام للموظفين');
  return send(res, 200, Object.assign({ ok: true }, automatic(p[2] ? decodeURIComponent(p[2]) : null))), true;
}

module.exports = { PLAYBOOKS, PHASES, TAIL, AUTOMATIC, automatic, routeAuto, canonical, playbookFor, catalog, settingsTypes, ensure, state, start, tick, undo, close, board, route, OPEN, CLOSED, READ };
