'use strict';
// تعريف الكيانات والحقول والصلاحيات. كل شيء في الواجهة والـ API يتولد من هنا.
const BASE_ROLES = { privacy_officer:'مسؤول الخصوصية', admin:'مدير النظام', executive:'مدير تنفيذي', sales:'المبيعات', operations:'العمليات', accountant:'محاسب', fin_mgr:'المدير المالي', data:'مسؤول بيانات الأسطول', followup:'مسؤول المتابعة', reports:'مسؤول التقارير', office:'مساعدة المكتب', infosec:'مديرة أمن المعلومات',   // 253/254/255/256
};
// مدير القسم: نفس صلاحيات موظف قسمه + يشوف شغل القسم كله + يعتمد شغل قسمه (scope.js)
const LEAD = { sales_mgr:'sales', ops_mgr:'operations', acc_mgr:'accountant', fleet_mgr:'data' };
const ROLES = Object.assign({}, BASE_ROLES, { seed:'زرع بيانات (اختبار)', sales_mgr:'مدير مبيعات', ops_mgr:'مدير تشغيل', acc_mgr:'مدير حسابات', fleet_mgr:'مدير الموردين والأسطول', partner_owner:'شريك الشركة', reviewer:'مراجع مستقل', hr:'شؤون الموظفين', it:'IT', marketing:'تسويق' });   // 2026-12-09: أدوار الأقسام الأربعة (كانت من غير اسم)   // reviewer: قراءة فقط
const DEPTS = { sales:'المبيعات', operations:'العمليات', accountant:'الحسابات', data:'الموردين والأسطول' };
const ALL = Object.keys(BASE_ROLES);   // الأدوار الأساسية (دور مدير القسم بيتحوّل لدور قسمه وقت الدخول)
const MR = require('./moneyroles');
// يرون كل الماليات — المصدر moneyroles.js
const FINANCE = MR.FINANCE;
const MONEY = ['admin','fin_mgr'];
const WRITE_FIN = ['admin','executive','accountant','fin_mgr'];   // 2026-12-07: سلطة التسعير والخصومات بقت للمدير المالي، والمحاسب ما بقاش بيسعّر
const PRICING = ['admin','executive','fin_mgr','sales'];   // سلطة الفلوس: التسعير على النقلة، الخصومات، القيود، التسوية (مدير النظام والحسابات فقط)
const PARTY_TYPES = { 'عميل مباشر':'CD', 'عميل باطن':'CS', 'مورد':'SP', 'بروكر':'BR', 'مالك فرد':'OW' };
// بند 32: تعريف واحد للمراحل المقفولة — قبل أي استخدام (كان معرّف تحت وبيرمي TDZ)
const CLOSED_STAGES = ['تم الفوز','مفقودة'];
const FIXED = {
  roles: Object.values(ROLES),
  party_types: Object.keys(PARTY_TYPES),
  client_classes: ['فرد','شركة'],   // PARTY-CLIENT-CLASS (٢٥ ديسمبر): نوع العميل — reqquote بيقرا parties.client_class ويحدد بيه المستندات المطلوبة
  supplier_classes: ['عام','فرد','خدمة'],   // تقسيم الموردين (م٢): NULL = غير مصنّف — بند ٦٤٩ (٢٠٢٦-١٢-١٨): «خدمة» = مزود خدمة (قطع غيار/سولار/زيوت.. مش ناقل)
  provider_specialties: ['قطع غيار','سولار','زيوت','كروت','كاوتش','تأمين'],   // بند ٦٤٩: تخصص مزود الخدمة — ظاهر لما supplier_class = «خدمة»
  party_status: ['نشط','غير نشط'],
  truck_status: ['متاحة','في عملية','في صيانة','خارج الخدمة'],
  driver_status: ['نشط','إجازة','موقوف','غير نشط'],
  employee_roles: ['سيلز','أوبريشن','مدير تنفيذي','محاسب','مسؤول بيانات','إدارة'],
  gap_reasons: ['خصم عميل دائم','منافسة','تحميل جزئي','خطأ تسعير','تاني'],
  // CLIENT-PRICE-BEARERS (قرار محمد 282143390): «على مين» لكل مكوّن — العميل يدفعه في سعره · المالك يتخصم من نصيبه · ديزل تتحمله
  component_bearers: ['العميل','المالك','ديزل'],
  offer_status: ['مسودة','جديد','قيد التسعير','مرسل للعميل','تفاوض','تم الاتفاق','مرفوض','ملغي'],
  op_status: ['جاري التنفيذ','تم التحميل','في الطريق','تم التسليم','مقفلة مالياً','ملغاة','مرفوضة من المورد'],
  // GATES-KEYED-ON-FREE-TEXT (٢٠٢٦-١٢-٢٥): قيمتين كانوا نص حر مخزّن بلا قايمة — القيم نفسها زي ما هي،
  // بس بقت مسمّاة في مكان واحد بدل ما تتكتب بالإيد في ٥ ملفات.
  poa_state: ['مستني توكيل','توكيل مرفوع'],
  client_decision: ['بانتظار موافقة العميل','موافق','مرفوض'],
  yes_no: ['نعم','لا'],
  ledger_types: ['فاتورة عميل','تحصيل من عميل','فاتورة مورد','سداد لمورد','خصم ضريبي من عميل','خصم ضريبي على مورد'],
  tax_kinds: ['قيمة مضافة','خصم وتحصيل (موردين)','تسوية خصم العملاء'],
  req_status: ['مسودة','قيد المراجعة','موافق عليه','مرفوض'],
  lead_stages: ['جديدة','تم التواصل','اجتماع ومعاينة','تم إرسال العرض','قيد التفاوض','تم الفوز','مفقودة'],
  closed_stages: CLOSED_STAGES,   // بند 32: الواجهة تاخد المراحل المقفولة من نفس المصدر بدل ما تكررها
  contact_types: ['مكالمة','واتساب','زيارة','اجتماع','بريد إلكتروني','أخرى'],
  contact_topics: ['مبيعات','تحصيل','تشغيل','شكوى','متابعة عامة'],
  contact_outcomes: ['إيجابي','محايد','سلبي','لم يرد'],
  tiers: ['A','B','C'],
  tier_modes: ['آلي','يدوي'],
  ka_scopes: ['الحساب كامل','المبيعات والتحصيل','التشغيل'],
  guarantee_kinds: ['لا شيء','شيك','ضمان بنكي','وديعة نقدية','كفيل'],
  tax_classes: ['شركة','فرد','مقاول','مكتب'],
  price_modes: ['سعر مسند','بانتظار موافقة المورد على السعر'],   // EX-102: وضع السعر على النقلة
  task_priority: ['منخفضة','متوسطة','عالية','عاجلة'],
  task_kinds: ['مخرج','وظيفة دور'],
  task_scopes: ['شغل','فريق AI'],
  task_status: ['جديدة','قيد التنفيذ','بانتظار الاعتماد','منفذ','مكتملة','ملغاة'],   // 2026-12-23: «منفذ» هي المفردة اللي الكود بيكتبها (قرار main) — «مكتملة» فضلت للصفوف القديمة
  task_depts: ['الكود','الأمن والـIT','التسويق','المبيعات والعملاء','الشئون القانونية','الأسطول','الموارد البشرية','المالية والتحصيل','التشغيل','البيانات والتقارير','السلامة','حماية البيانات','حوكمة','غير مصنّف','الجودة والامتثال','استقطاب الناقلين','مزودين الخدمات الخارجيين'],   // 2026-12-19 (قاعدة المالك + قرار التوحيد): كل مهمة ليها قسم من أول لحظة. ١٧ قسم بعد توحيد «الأمن/الأمان والصلاحيات» في «الأمن والـIT»، و«السلامة والحوادث» في «السلامة»، و«الضرايب والتأمينات» في «المالية والتحصيل»، و«التطوير/النشر/الواجهة/الاختبار» في «الكود»
  project_status: ['نشط','متوقف','منتهي'],
  // WP-06 (2026-12-20): أدوار فريق المشروع — الأدوار المطلوبة على مشروع العميل والأدوار اللي بتتسند للموظف عليه
  project_roles: ['مدير مشروع','مشرف موقع','مشتريات','حسابات','تشغيل','مخزن','جودة','سلامة','إدارة'],
  project_member_perms: ['trips','money','tasks','requests','bols'],
  expense_status: ['بانتظار الاعتماد','معتمد','مرفوض','ملغى'],
  approval_status: ['بانتظار الموافقة','معتمد','مرفوض'],
  attach_kinds: ['ترخيص','رخصة قيادة','رخصة القيادة','رخصة عربية','رخصة العربية','رخصة مقطورة','رخصة المقطورة','التأمين','بطاقة الرقم القومي','صورة الرقم القومي','الرقم القومي','بطاقة / سجل تجاري','عقد','بوليصة شحن','إثبات تسليم (POD)','إيصال / فاتورة','مصروفات طريق','صورة','كراسة الشروط','مواصفات فنية','تأمين ابتدائي','سجل تجاري','رخصة نقل','عرض فني','عرض مالي','محضر فتح المظاريف','خطاب ترسية','توكيل','التوكيل','إثبات ملكية','صورة العربية — أمامي','صورة العربية','أخرى'].concat(require('./docreq').ALL),
  price_sides: ['عرض ديزل','رد العميل'],
  custody_sides: ['العميل والمورد','المورد فقط','العميل فقط'],
  shortage_status: ['بانتظار القرار','معتمد','مرفوض','ملغى'],
  incident_severity: ['بسيط','متوسط','جسيم'],
  incident_status: ['مفتوح','تحت المعالجة','تم الحل','مغلق بدون حل'],
  ins_claim_status: ['لا مطالبة','مطالبة مقدمة','قيد التسوية','مسددة','مرفوضة'],   // UJ-DISP-07-1: حالات مطالبة التأمين على سجل النزاع
  advisor_deadline_status: ['محتاج مراجعة','نشط','تم التنبيه','منتهي'],
  // WP-55: قوايم المناقصات — القناة والسبب قابلين للزيادة من إعدادات القوائم (lists) من غير كود
  tender_status: ['جديدة','قيد التسعير','قيد المراجعة','جاهزة للتقديم','تم التقديم','فايزة','خاسرة','ملغاة','مسحوبة'],
  tender_channels: ['إعلان حكومي','بوابة مناقصات','دعوة مباشرة','توصية عميل','موقع الشركة','أخرى'],
  tender_lose_reasons: ['السعر أعلى','مواصفات فنية','نقص مستندات','خبرة أو سابقة أعمال','التأمين الابتدائي','شرط غير مطابق','أخرى'],
  tender_bond_status: ['غير مطلوب','مطلوب - لم يُسدد','مسدد','مسترد'],
  tender_submit_methods: ['يدوي (مظروف)','بوابة إلكترونية','بريد','أخرى'],
  tender_review_states: ['لسه','مطلوب مراجعة','تمت المراجعة'],
  tender_doc_kinds: ['كراسة الشروط','مواصفات فنية','تأمين ابتدائي','سجل تجاري','رخصة نقل','عرض فني','عرض مالي','محضر فتح المظاريف','خطاب ترسية','أخرى'],
  plan_frequency: ['مرة واحدة','كل أسبوع','كل أسبوعين','كل شهر'],   // UJ-PLAN-3: تكرار خطة النقل
  plan_status: ['مسودة','متسعّرة','مستخدمة','مقفلة','ملغاة'],   // UJ-PLAN: حالات خطة النقل
  // WP-27: حوكمة الشركاء — قوايم الشراكة والحصص والاجتماعات والتوزيع
  partner_kinds: ['شريك حصص','شريك تجاري','شريك تشغيلي'],
  partner_status: ['نشط','موقوف','منسحب'],
  share_move_kinds: ['إصدار','نقل','تخفيض','استرداد'],
  meeting_kinds: ['عادي','طارئ','جمعية عمومية'],
  meeting_status: ['مسودة','معتمد','ملغي'],
  distribution_status: ['محسوب','معتمد','مدفوع','ملغى'],
  withdrawal_status: ['مسودة','بانتظار الاعتماد','معتمد','مصروف','ملغى'],
};
const DEFAULT_LISTS = {
  // CLIENT-PRICE-BEARERS (قرار محمد 282143390): «على مين» — قايمة الشاشة
  component_bearers: ['العميل', 'المالك', 'ديزل'],
  // 2026-12-17: نطاق الرحلة الخارجية — external.js:34 يقرأ القائمة هذه، ومن غيرها إضافة رحلة خارجية ترد 500.
  trip_scopes: ['داخلي', 'دولي', 'رفح'],
  //   2026-12-14: قوائم شاشة الطلب في التطبيقات — نفس القيم الافتراضية الموجودة في order_options.dart
  // 2026-12-19 (قرار محمد عبر main): نوع البضاعة بعد ما تختار محلي/دولي — مبرد/مجمد/جاف/حاويات/معدات (نفس القايمة للمحلي والدولي)
  cargo_kinds: ['مبرد','مجمد','جاف','حاويات','معدات'],
  // 2026-12-19 (قرار محمد): الكمية للشاحنة الواحدة ووحدة الحساب يوم/شهر
  qty_units: ['يوم','شهر'],   // 2026-12-14: وحدات الكمية في شاشة الطلب   // 2026-12-14: أنواع البضاعة الفرعية (شاشة الطلب)
  cargo_types: require('./cargotypes').arList(),   // بند ٤٨٤ (١٨ ديسمبر ٢٠٢٦): من المصدر الوحيد cargotypes.js — مش قايمة مكتوبة هنا
  permit_options: ['لا تصاريح','مطلوب تصريح نقل','مطلوب تصريح ميناء','مطلوب تصريح مصنع'],

  // 2026-12-24 (أمر-١٢١٩، كوميت 019b5efe في 2026-12-19): نوع النقلة محلي/دولي بس.
  // كان ٤ أنواع من 2026-12-14 والقرار عمره ما اتطبّق هنا.
  trip_types: ['نقل محلي', 'نقل دولي'],   // ٢٤ ديسمبر (قرار محمد، رسالة 237072418): النطاق بس — المتعدد والحاويات مستوى تحت المحلي/الدولي مش معاهم

  pay_methods: ['كاش', 'تحويل بنكي', 'إنستاباي', 'محفظة إيزي كاش', 'شيك'],
  countries: ['مصر', 'ليبيا', 'السودان', 'جنوب السودان', 'الأردن', 'فلسطين', 'لبنان', 'سوريا', 'العراق', 'السعودية', 'الكويت', 'البحرين', 'قطر', 'الإمارات', 'عُمان', 'اليمن', 'المغرب', 'الجزائر', 'تونس', 'موريتانيا', 'تركيا', 'قبرص', 'اليونان', 'إريتريا', 'جيبوتي', 'الصومال', 'إثيوبيا', 'تشاد'],   // 2026-12-14: الدول التي تظهر في منسدلة النقل الدولي — مصر والجيران والعرب، لا ٢٠٠ دولة   // 2026-12-14 (قرار محمد): وسيلة السداد
  // قرار محمد ٢٥ ديسمبر (PAY-TERMS-CODES): الخيارات أكواد. credit30 هو كود برود (١٣٠ صف)،
  // وcredit لسه مكتوب من شاشة الشروط (app.js:12804) فالاتنين مقبولين — مفيش migration.
  pay_terms: ['immediate', 'advance', 'on_delivery', 'credit', 'credit30'],
  installment_plans: ['2', '3', '4', '6', '12'],   // 2026-12-14: عدد الأقساط المتاح للآجل   // 2026-12-14 (قرار محمد): قائمة نصوص بسيطة — لا sub داخل النوع
  weight_ranges: [{ label: 'لحد 5 طن', tons: 5 },{ label: 'من 5 لـ 10 طن', tons: 10 },{ label: 'من 10 لـ 15 طن', tons: 15 },{ label: 'من 15 لـ 20 طن', tons: 20 },{ label: 'من 20 لـ 25 طن', tons: 25 },{ label: 'من 25 لـ 30 طن', tons: 30 },{ label: 'أكتر من 30 طن', tons: 35 }],
  transport_types: ['نقل ثقيل','نقل خفيف','جابو','نقل مواي','مقطورة','ظلط ونقل مواد','نقل دولي'],   // 2026-12-07 (محمد): نوع النقل = تصنيف النقل (الذي يُخزن في truck_type)
  truck_types: ['تريلا ستارة','تريلا جوانب (صندوق)','تريلا فرش (سطحة)','تريلا قلاب','تريلا مبردة','تريلا حاويات','تريلا لوبد (معدات ثقيلة)','تريلا صهريج','تريلا سيارات (ناقلة)','نقل ربع','جامبو','فرداني','رأس','ديل','ونش / رافعة','أخرى'],
  // 2026-12-15: الأرقام القانونية — قرار وزير النقل 440 لسنة 2019 (الوقائع المصرية 193، 1 سبتمبر 2019) + جدول هيئة الطرق والكباري.
  // المسودة (13 ديسمبر 2026) ليست نافذة ولا متطبقة. max_gross_ton = وزن إجمالي على المحاور (عربية + بضاعة)، لا وزن بضاعة.
  // tare_ton_default = وزن فارغ تقديري للنوع لحد ما الوزن الفارغ الحقيقي يتسجل على الشاحنة نفسها (عمود empty_weight_ton في trucks).
  //   needs_confirm: اسم النوع وحده لا يحدد عدد محاور الشاسيه — الرقم يحتاج تأكيد محمد/بحث.
  truck_type_specs: {
    'تريلا ستارة': { axles: 5, gross_kg: 47000, empty_kg: 16000, needs_confirm: true , is_boxed: null },
    'تريلا جوانب (صندوق)': { axles: 5, gross_kg: 47000, empty_kg: 16000, needs_confirm: true , is_boxed: true },
    'تريلا فرش (سطحة)': { axles: 5, gross_kg: 47000, empty_kg: 16000, needs_confirm: true , is_boxed: false },
    'تريلا قلاب': { axles: 5, gross_kg: 47000, empty_kg: 16000, needs_confirm: true , is_boxed: false },
    'تريلا مبردة': { axles: 5, gross_kg: 47000, empty_kg: 16000, needs_confirm: true , is_boxed: true },
    'تريلا حاويات': { axles: 5, gross_kg: 47000, empty_kg: 16000, needs_confirm: true , is_boxed: true },
    'تريلا لوبد (معدات ثقيلة)': { axles: null, gross_max_ton: null, empty_ton: null, max_load_kg: 30000, needs_confirm: true , is_boxed: false },
    'تريلا صهريج': { axles: 5, gross_kg: 47000, empty_kg: 16000, needs_confirm: true , is_boxed: false },
    'تريلا سيارات (ناقلة)': { axles: 5, gross_kg: 47000, empty_kg: 16000, needs_confirm: true , is_boxed: false },
    'نقل ربع': { axles: null, gross_max_ton: null, empty_ton: null, max_load_kg: 6000, needs_confirm: true , is_boxed: false },
    'جامبو': { axles: 2, gross_kg: 7000, empty_kg: 3000, needs_confirm: false , is_boxed: true },   // 2026-12-15 (قرار محمد): التلات موديلات اتلموا في مفتاح واحد — GVW 7000، فارغ 3000، صافي 4000
    'دينا': { axles: null, gross_max_ton: null, empty_ton: null, max_load_kg: null, needs_confirm: true , is_boxed: true },   // 2026-12-15: النوع هذا كان في القائمة من غير مواصفة — الحد غير مسجل
    'فرداني': { axles: 2, gross_kg: 20000, empty_kg: 7000, needs_confirm: true , is_boxed: false },
    'رأس': { axles: 2, gross_max_ton: null, empty_ton: null, max_load_kg: null, needs_confirm: true , is_boxed: false },
    'ديل': { axles: null, gross_max_ton: null, empty_ton: null, max_load_kg: 5000, needs_confirm: true , is_boxed: false },
    'ونش / رافعة': { axles: null, gross_max_ton: null, empty_ton: null, max_load_kg: 0, needs_confirm: true , is_boxed: false },
    'أخرى': { axles: null, gross_max_ton: null, empty_ton: null, max_load_kg: null, needs_confirm: true , is_boxed: null }
  },   // 2026-12-15 (قرار محمد): فرداني ورأس وديل على نفس القائمة — لا قائمة أنواع موازية
  brands: ['مرسيدس','فولفو','سكانيا','مان','إيفيكو','داف','رينو','إيسوزو','هينو','ميتسوبيشي','فورد','ماك','أخرى'],
  license_classes: ['خاصة','مهنية ثالثة','مهنية ثانية','مهنية أولى'],
  payment_methods: ['نقدي','تحويل بنكي','إنستاباي','محفظة إلكترونية','فودافون كاش','شيك','مقاصة'],
  currencies: ['EGP','USD','EUR','SAR','AED'],   // أول عنصر (جنيه) عملة الأساس وما يتشالش. كل عملة رصيدها لوحدها من غير تحويل
  lead_sources: ['ترشيح من عميل','اتصال وارد','معرض / فعالية','وسائل التواصل','زيارة ميدانية','بروكر','الموقع','حملة إيميل','أخرى'],
  lead_tags: ['نقل دولي','عاجل','عميل كبير','لينكدإن'],
  price_units: ['طن','كيلو','متر','م3','لتر','عربية','بالتة'],   // 2026-12-13 (محمد): وحدة القياس لكل بند سعر — قايمة ثابتة وقابلة للزيادة من الإعدادات
  trailer_types: ['ستارة','جوانب (صندوق)','فرش (سطحة)','قلاب','مبردة','حاويات','لوبد (معدات ثقيلة)','صهريج','ناقلة سيارات','أخرى'],
  // UJ-DISP-11-4/5/6/10/11 (٢١ ديسمبر): سيناريوهات التشغيل الخمسة بقت أنواع قابلة للتسجيل — وفاة · سرقة بضاعة · سرقة العربية أو الوقود · غش في الوزن أو المستندات · حجز العربية (مرور أو جمارك). كل نوع ليه إجراء في disputeguide ومسار دليل في incidentscen.
  incident_types: ['حادث مروري','عطل','تلف بضاعة','تأخير','نزاع مالي','شكوى عميل','شكوى مورد','مخالفة / غرامة','تقييم سلبي','وفاة','سرقة بضاعة','سرقة العربية أو الوقود','غش في الوزن أو المستندات','حجز العربية (مرور أو جمارك)','أخرى','طوارئ سائق'],   // UJ-DISP-11-3 (٢١ ديسمبر): «عطل» نوع مستقل — العربية بتتعطل من غير حادث، وليه إجراء استجابة (disputeguide: عطل)   // twoway-rating-v1: التقييم السالب بيدخل هنا كحالة تشغيل
  client_report_types: ['تأخير','تلف بضاعة','حادث مروري','نزاع مالي','شكوى عميل','أخرى'],   // client-report-types: اللي بيتعرض في تطبيق العميل (ترشيح من incident_types — شكوى مورد ومخالفة/غرامة مش للعميل)
  // 2026-12-20: بنود مصاريف الطريق (كارتة/بوابات/موازين) والنثريات — UJ-EXP-03 وUJ-EXP-06
  expense_categories: ['إيجار','مرتبات وأجور','صيانة','وقود','كارتة الطريق','بوابات','موازين','نثريات','كهرباء ومياه واتصالات','تراخيص ورسوم حكومية','تأمين','مصروفات إدارية','ضيافة وانتقالات','أخرى'],
  expense_bearers: ['على العميل','على الشركة','على المورد'],
};
const LOAD_CATS = [['خفيفة (أقل من 3 طن)',0],['متوسطة (3 إلى أقل من 10)',3],['ثقيلة (10 إلى أقل من 40)',10],['ثقيلة جداً (40 إلى أقل من 60)',40],['حمولات خاصة (60 طن فأكثر)',60]];
const DEFAULT_SETTINGS = {
  // CREDIT-GATE-REMOVED-UNLOGGED (٢٥ ديسمبر ٢٠٢٦، أمر main): تعطيل بوابة الائتمان بقى إعداد صريح.
  //   'off' (الافتراضي) = البوابة شغالة. 'on' = البوابة مطفية، وكل تخطي بيتسجل في audit باسم اللي عمله وسببه
  //   (credit-gate.js: gateOff/skipAudit). التعطيل من شاشة الإعدادات بصلاحية owner/admin بس.
  credit_gate_off: 'off',
  // DWELL-FEE-NOT-INVOICED (٢٥ ديسمبر ٢٠٢٦ — قرار محمد): العطلة تدخل الفاتورة ولا لأ.
  //   'off' (افتراضي) = صفر سطور عطلة (لا القديم ولا الجديد) · 'on' = سطر واحد من عطلة السواق بسعر يوم العقد.
  dwell_fee_invoice: 'off',
  // LOAD-PAY-GATE-SWITCH (٢٢ ديسمبر ٢٠٢٦، أمر main): وضع بوابة «مفيش تحميل قبل الدفع» (مرحلة ٨).
  //   كانت في paygate.js بـDEF_MODE='warn' ومفيش مفتاح في إعدادات النظام ولا في الشاشة — يعني على برود
  //   البضاعة بتتحمل قبل التحصيل والبوابة بتسجّل بس. الافتراضي warn (قرار محمد 224344404، ٢٣ ديسمبر ٢٠٢٦):
  //   المفتاح مش موجود هنا عن قصد — الغياب = warn زي 6b4d42c0. block/off تحويل صريح من شاشة الإعدادات
  //   ومسجّل في التدقيق. البوابة نفسها في paygate.js:13-26 (mode) بتقرا المفتاح ده.
  // H12 (٢٢ ديسمبر ٢٠٢٦): صلاحيات مدير القسم من الدور الأصلي (role_full) بدل الدور المحوَّل. مقفول افتراضيًا —
  // تفعيله بيقلّل وصول مديري الأقسام لحد ما تتحط لهم منح، فالقرار لمحمد قبل أي تفعيل.
  perm_by_role_full: false,
  // 2026-12-18 (أمر محمد): دور المبيعات مقفول افتراضيًا — الفتح من الإعدادات، أدمن بس، ومسجّل في التدقيق.
  sales_enabled: 0,
  // 2026-12-20: سقف النثريات اليومي لكل شخص (ج) — فوق السقف محتاج موافقة مسبقة من مدير الحسابات
  petty_cash_daily_cap: 300,
  petty_cash_category: 'نثريات',
  // WP-13 — قرار محمد ٢٦ ديسمبر (268427289): الاتنين شغالين (إلكتروني ونقدي)، والافتراضي إلكتروني بتأكيد العميل.
  // النقدي لما الدفع نقدي. القرار اتاخد: custody_client_ack_decided=true (مفيش مؤقت تاني).
  custody_client_ack_mode: 'electronic',   // electronic | paper | both
  custody_client_ack_signer: 'either',     // client | delegate | either
  custody_client_ack_gate: true,           // الشرط الخامس في بوابة التحرك من التحميل
  custody_client_ack_decided: true,
  // قرار main 2026-12-20: الشركة بتستحمل مخاطرة العميل — حق صاحب العربية يتثبت عند التحميل ويُصرف عنده التسليم/الإقفال، مش عند التحميل.
  owner_pay_before_client_pays: false,       // false = الافتراضي مؤقت (معلّم في الشاشة)
  // 2026-12-15 (قرار main): بوابة مستندات الرخصة — false = تحذير والنقلة تعدي، true = منع صريح
  docs_gate_enforce: false,
  // 2026-12-15 (قاعدة محمد): منع تسجيل عربية على مالك من غير تليفون + بطاقة رقم قومي + تطابق اسم الرخصة — false = تسجيل بس بدون منع
  owner_gate_enforce: false,
  // 2026-12-15 (قرار محمد): سياسة الصور والاحتفاظ في مكان واحد — ممنوع أرقام مبعوتة في الكود
  evidence_max_mb: 2,            // 2026-12-15 (محمد): صورة دليل أكبر من ٢ ميجا تترفض
  evidence_max_px: 2000,         // أطول ضلع في صورة الدليل
  chat_photo_max_mb: 2,
  chat_photo_max_px: 2000,
  img_retention_mode: 'dry-run', //   img_retention_mode: 'dry-run', // dry-run | on — الحذف لا يعمل إلا بعد موافقة صريحة
  chat_photo_keep_days: 30,      // نسخة السيرفر المؤقتة لصور المحادثة (تتشال تلقائي)
  chat_photo_device_days: 90,    // نسخة الجهاز (سياسة للتطبيق)
  chat_photo_retention_days: 90, // مدة الاحتفاظ الكاملة لصور المحادثة
  evidence_retention_years: 5,   // مدة الاحتفاظ بالدليل (مستندات/رخص/إيصالات/بوالص/POD)
  load_tolerance_pct: 30,   //   load_tolerance_pct: 30,   // 2026-12-15: سقف التجاوز المدفوع في قرار 440 (نافذ) — إعداد لا ثابت
  free_load_hours: 6,
  free_unload_hours: 6,
  dwell_hour_fee_egp: 500,   //   dwell_hour_fee_egp: 500,   // اسم داخلي قديم (يُحسب لكل ساعة في الكود الحالي) — الاسم الواضح تحت
  dwell_block_hours: 6,   // 2026-12-15 (تصحيح محمد): السعر بلوك 6 ساعات
  dwell_block_fee_egp: 500,   // 500 ج لكل بلوك 6 ساعات
  dwell_fee_scope: 'per_truck',
  load_free_pct: 5,   // إعفاء من تكاليف الدراسة الفنية لحد 5%
  load_over_fee_egp: 35,   // 35 ج عن كل طن زايد شامل الضريبة (قرار 440)
  leave_days_default: 21,   // رصيد الإجازات السنوية العام (قرار المالك عبر Main)   // p54h46: مزوّد الخرايط إعداد على السيرفر (سياسة OSM) — الافتراضي OSM
  tile_url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', tile_attribution: '© OpenStreetMap', tile_max_zoom: 19,
  wht_client_rate: 0, wht_supplier_rate: 0, vat_rate: 0.14, driver_pct: 0.15, alert_days: 30, credit_warn: 0.7, idle_days: 30, require_2fa: true, emergency_whatsapp: '', sos_phone: '', company_name: 'الشبكة العنكبوتية للنقل البري', company_legal_form: 'وتعمل باسم ديزل', brand_name: 'ديزل',
  // بيانات المستندات المطبوعة (بوليصة النقل والاتفاقية). الشروط صياغة مبدئية تُراجَع قانونياً وتتعدل من الإعدادات.
  // 2026-12-17 (بند 489 — الموانع): دول احتياطي بس. المصدر الفعلي وقت الطباعة هو إعداد waybill_terms/agreement_terms
  // (bol.js:688-690 للبوليصة، public/app.js:5210/5468/5522 للعرض/الاتفاق) — تعديلهم من الإعدادات بيغيّر المطبوع فعليًا.
  // بندين 510/511 (دليل ملف:سطر، توثيق بس): نص waybill_terms الافتراضي تحت ده بالعربي، وترجمته الإنجليزية
  // في public/i18n-en.js:1643، الاتنين بيقولوا صراحةً «ديزل وسيط شحن... وليست ناقلًا» والمسؤولية على
  // «الجهة المشغّلة وهي الناقل» — مفيش وصف لديزل كناقل في أي نص افتراضي مطبوع. لو محمد غيّر النص من شاشة
  // الإعدادات بنص تاني بيقول «الناقل مسؤول» بصيغة بتوصف ديزل، ده تعديله هو مش عيب كود.
  insurance_premium: 'off',   // قرار محمد ٢٨ ديسمبر: قسط التأمين مقفول افتراضيًا — صفر في سعر العميل والإداري والضريبة ونصيب ديزل · المفتاح بيفضل موجود (on) ليوم ما يترجع
  company_address: '', company_phone: '', company_tax_id: '', company_cr: '', quote_commission_pct: 0.1, dzl_comm_pct: 0.07, admin_fee_pct: 0.03, quote_cancel_minutes: 15, paper_bol_fee: 250, commission_pct: null, commission_base: 'client',   // COMMISSION-SETTINGS (قرار محمد 281954815 · ٢٨ ديسمبر ٢٠٢٦): العمولة إعدادين — نسبة افتراضية (null = مش متسجلة، فالسلوك القديم) وأساس ('client' | 'client_minus_insurance' | 'supplier'). الافتراضي 'client' — قاعدة محمد ٨٠/٢/١٨ بتحسب النسب من سعر العميل (٢٨ ديسمبر ٢٠٢٦).   // قرار محمد ٢٢ ديسمبر: رسم البوليصة الورقية ٢٥٠ جنيه بيعدّي على العميل زي ما هو، ومن غير عمولة عليه company_hours: 'مفتوح 24 ساعة طوال أيام الأسبوع',
  waybill_terms: 'المسؤولية عن البضاعة\n\n١. ديزل وسيط شحن بين الشاحن والجهة المشغّلة وهي الناقل، وليست ناقلًا. النقل تنفّذه الجهة المشغّلة المذكورة في هذه البوليصة.\n٢. الجهة المشغّلة مسؤولة عن البضاعة من وقت استلامها من الشاحن حتى تسليمها للمرسل إليه بنفس الحالة والعدد أو الوزن المثبت في هذه البوليصة.\n٣. مسؤولية ديزل مقصورة على التحقق من مستندات الناقل والسائق والمركبة، ومتابعة الرحلة، وتوثيق حالة البضاعة بالصور عند التحميل والتسليم، وتعاون العميل في المطالبة لدى الناقل أو جهة التأمين، وتوقف مستحقات الناقل عن النقلة إلى أن تُحسم المطالبة. وتُسأل ديزل عن خطئها هي فقط، كالتقصير في التحقق أو تقديم بيانات غير صحيحة. وتتحدد مسؤوليتها وفقًا للقانون.\n٤. أي عجز أو تلف أو ضياع يُثبت كتابةً على هذه البوليصة وقت الاستلام مع الكمية والسبب والصور، ويُخطر به ديزل كتابةً خلال ٧ أيام من التسليم، وتُوجّه المطالبة إلى الجهة المشغّلة وتأمينها. ولا يُعتد بأي مطالبة لم تُثبت وقت الاستلام أو لم تُخطر في الميعاد.\n٥. التأمين على البضاعة اختيار الشاحن، وإن وُجد يُكتب رقم وثيقته على البوليصة. ديزل تتعاون في استكمال مستندات المطالبة، وليست طرفًا فيها ولا مسؤولة عن قرار شركة التأمين.\n٦. لا شيء في هذه البوليصة يعفي من المسؤولية المترتبة على الغش أو الخطأ الجسيم.',
  agreement_terms: 'السعر للشاحنة الواحدة، ويشمل النقل من مكان التحميل إلى مكان التسليم المذكورين فقط.\nتُضاف ضريبة القيمة المضافة حسب القانون.\nالبياتات ورسوم الطرق والموازين تُحاسب حسب الفعلي ما لم يُذكر غير ذلك.\nالسداد خلال مدة الائتمان المتفق عليها من تاريخ التسليم واستلام إثبات التسليم.\nالعرض سارٍ لمدة 7 أيام من تاريخه، والسعر قابل للمراجعة عند تغيّر سعر السولار.\nأي عجز أو تلف يُثبت على بوليصة النقل وقت الاستلام ويُسوّى حسب إجراء العجز لدى الشركة.',
  quote_valid_days: 15, unit_rate_max: 5000000, trip_total_max: 50000000, pay_sched_deposit: 10, pay_sched_contract: 10, pay_sched_after_load: 50, pay_sched_before_unload: 40, unit_rate_max_factor: 10,
  // 1718 FM-12 / INSURANCE-DECLARATION-REQUIRED-FM12: إقرار التأمين إجباري على الإفصاح (مش على الشراء).
  //   محمد لو طلب تخفيفه: المفتاح ده بيتحوّل false — والمنطق كله في reqsteps.js (مكان واحد).
  req_insurance_required: true,
};   // 2026-12-11 (EX-000048): حدود حارس «الإجمالي في خانة الوحدة»

const F = (k,l,t,o={}) => Object.assign({k,l,t}, o);
const C = (k,l,t,o={}) => Object.assign({k,l,t,computed:true}, o);
const badge = (map) => ({ badge: map });
const G = { ok:'#C6EFCE', warn:'#FFE699', bad:'#F8CBAD', info:'#BDD7EE', grey:'#D9D9D9' };
const FOLLOW_BADGE = { 'متأخرة':G.bad,'اليوم':G.warn,'هذا الأسبوع':G.info,'قادمة':G.ok,'خامل':'#F4B183','لم يتم التواصل':G.grey,'بدون موعد':'#EDEDED' };
const isOpenLead = (l) => !!l && !CLOSED_STAGES.includes(l.stage);   // 2026-12-17 (بند 32): تعريف واحد للفرصة المفتوحة
const MANAGERS = ['admin','executive'];                       // يعتمدون المهام والمصروفات ويرون الكل
const FIN_ATTACH_KINDS = ['إيصال / فاتورة','عقد'];              // مرفقات فيها أرقام: لمن يرى الماليات فقط (ومن رفعها)
const ATTACH_ENTITIES = ['trailers','trucks','drivers','parties','operations','offers','leads','employees','ledger','expenses','tasks','custody','shortages','incidents','rent_bills','tenders'];
// الموافقة: أي عميل / مورد / شاحنة / سائق يضيفه غير الإدارة يبقى معلّقاً حتى توافق الإدارة، ولا يدخل في عروض أو عمليات أو حسابات قبلها
const APPROVAL_BADGE = { 'بانتظار الموافقة':'#FFE699', 'معتمد':'#C6EFCE', 'مرفوض':'#F8CBAD' };
const approvalFields = (group) => [ F('approval','حالة الموافقة','select',Object.assign({opts:'approval_status',noform:true,filter:'select'},{badge:APPROVAL_BADGE})), F('approval_by','قرار الموافقة من','text',{noform:true,nosheet:true,group}), F('approval_at','تاريخ القرار','date',{noform:true,nosheet:true,group}), F('approval_note','سبب الرفض','text',{noform:true,nosheet:true,group}), F('source','مصدر التسجيل','text',{noform:true,nosheet:true,group}) ];
const CL = {fin:true,group:'cl',edit:MONEY}, SP = {fin:true,group:'sp',edit:MONEY};
const SPV = Object.assign({}, SP, {see:['operations']});
// بند العطلات (أيام تعطيل السيارة): يُحسب في التحميل أو التعتيق أو الاثنين، بعد أيام السماح، بسعر يوم للعميل وسعر يوم للمورد
const DET_PLACES = ['التحميل والتعتيق','التحميل فقط','التعتيق فقط'];
// نوع الشغلانة: مباشر = الشركة بتموّل (بتدفع للمورد قبل ما تحصّل من العميل، فمحتاجة رأس مال تشغيلي). باطن = العميل بيموّل واحنا بنوصّلهم ببعض ولينا عمولة فقط
const DEALS = ['مباشر (تمويل الشركة)','باطن (عمولة فقط)'];
const POWER_BADGE = { 'قوي':G.ok, 'جيد':'#DDEBC8', 'متوسط':G.warn, 'ضعيف':G.bad };   // تقييم القوة والالتزام للعملاء والموردين والسائقين
const DET_WAIT = 'بانتظار الاعتماد', DET_OK = 'معتمدة', DET_NO = 'مرفوضة';
// العطلة بالساعات (قرار المالك 3 ديسمبر 2026). تُسجل في كل مكان وحده (التحميل أو التعتيق) وتُحسب للعربية كذا:
//   أول free_hours ساعات سماح • لحد band1_end بسعر الساعة • من band1_end لحد band2_end بنفس سعر الساعة بحد أقصى cap للشريحة دي
//   • بعد band2_end بيات بسعر night لكل 24 ساعة بدأت. عطلة العميل = عطلة العربية × (1 + الإدارية) ÷ (1 − العمولة) زي النقلة.
// القيم الافتراضية هنا، وتتغير من الإعدادات (det_hourly). نظام الأيام القديم يعمل كما هو لو سُجلت أيام لا ساعات.
const TRUCK_MIN_TONS_DEFAULT = { 'ترلة': 30, 'جامبو': 0 };   // 2026-12-07 (محمد): الحد الأدنى للفوترة لكل نوع عربية — ترلة 30 طن
function truckMinTons(truckType, S) {
  let map = TRUCK_MIN_TONS_DEFAULT;
  try { const v = S && S.truck_type_min_tons; if (v && typeof v === 'object') map = v; } catch (e) {}
  const t = String(truckType || ''); let best = 0;
  for (const k of Object.keys(map || {})) if (k && t.indexOf(k) >= 0) { const n = +map[k]; if (Number.isFinite(n) && n > best) best = n; }
  return best;
}
// الكمية المحتسبة في السعر: بالوزن، لو الحمولة أقل من الحد الأدنى لنوع العربية تُحاسب على الحد الأدنى
// 2026-12-13 (محمد): الكمية بالوحدة المختارة — طن يرجع لنفس الحساب القديم بالحرف، والباقي يدور على مصدره
function qtyInUnit(f, unit, S) {
  const u = String(unit == null ? '' : unit).trim();
  const tons = +((f && (f.qty_plan != null && f.qty_plan !== '' ? f.qty_plan : f.tons)) || 0);
  if (!u || u === 'طن' || u === 'ton') return billableQty(f, S);
  if (u === 'عربية' || u === 'trip') return 1;
  if (u === 'بالتة' || u === 'pallet') { const p = +(f && f.pallets) || 0; return p > 0 ? p : (tons > 0 ? tons : null); }
  if (u === 'كيلو') return tons > 0 ? Math.round(tons * 1000 * 1000) / 1000 : null;
  if (u === 'م3') { const l = +(f && f.cargo_l) || 0; if (l > 0) return l; const w = +(f && f.cargo_w) || 0, h = +(f && f.cargo_h) || 0; if (l > 0 && w > 0 && h > 0) return Math.round(l * w * h * 1000) / 1000; return null; }
  if (u === 'متر' || u === 'لتر') { const q = +(f && (f.qty_plan != null ? f.qty_plan : f.tons)) || 0; return q > 0 ? q : null; }
  return billableQty(f, S);
}
function billableQty(f, S) {
  const qp = +((f && (f.qty_plan != null && f.qty_plan !== '' ? f.qty_plan : f.tons)) || 0);
  if (!(qp > 0)) return qp;
  if (!f || String(f.calc || '') !== String(CALCS[0])) return qp;
  const min = truckMinTons(f.truck_type, S);
  return min > qp ? min : qp;
}
// عطلة بالبلوك: أي جزء من البلوك يُحسب بلوك كامل (سقف للأعلى)
function detBlockCharge(hours, S) {
  const c = S || {}; const block = +String(c.det_block_hours || 6) || 6; const amount = +(c.det_rate_amount != null && String(c.det_rate_amount).trim() !== '' ? c.det_rate_amount : 500);
  const h = +hours || 0; if (!(h > 0)) return { blocks: 0, amount: 0, block, rate: amount };
  const blocks = Math.ceil(h / block);
  return { blocks, amount: Math.round(blocks * amount * 100) / 100, block, rate: amount };
}
const DET_KINDS = ['جامبو', 'تريلا'];
// العطلة بالساعات استرشادية: بعد اعتماد التشغيل بتستنى موافقة العميل قبل ما تدخل الحساب
const DET_CWAIT = 'بانتظار موافقة العميل', DET_CNO = 'رفضها العميل', DETC_WAIT = 'بانتظار العميل', DETC_OK = 'وافق', DETC_NO = 'رفض';
// نوع العربية في العطلة من نوع الشاحنة في سجلها. أي نوع ليس تريلا ولا جامبو (دينا، ربع، ونش…) = null (ناقص، لا نخمّن)
const detKindOf = (t) => { t = String(t || '').trim(); return t.startsWith('تريلا') ? 'تريلا' : t.includes('جامبو') ? 'جامبو' : null; };
const DET_HOURLY = { free_hours: 4, band1_end: 6, band2_end: 12, rate: { 'جامبو': 320, 'تريلا': 330 }, cap: { 'جامبو': 640, 'تريلا': 1320 }, night: 2000 };
function detHourly(S) { const c = Object.assign({}, DET_HOURLY, (S && typeof S.det_hourly === 'object' && S.det_hourly) || {}); c.rate = Object.assign({}, DET_HOURLY.rate, c.rate || {}); c.cap = Object.assign({}, DET_HOURLY.cap, c.cap || {}); return c; }
// التحقق من إعداد العطلة بالساعات قبل حفظه. بيرجّع رسالة الخطأ أو null
function detHourlyError(c) { if (!c || typeof c !== 'object') return 'إعداد العطلة بالساعات يجب أن يكون كائنًا'; const n = (v) => typeof v === 'number' && Number.isFinite(v);
  if (![c.free_hours, c.band1_end, c.band2_end, c.night].every(n)) return 'اكتب ساعات السماح ونهاية الشريحتين وسعر البيات أرقام';
  if (!(c.free_hours >= 0 && c.free_hours < c.band1_end && c.band1_end < c.band2_end && c.band2_end <= 72)) return 'الترتيب يجب أن يكون: السماح أقل من نهاية الشريحة الأولى، وهي أقل من نهاية الشريحة الثانية (72 ساعة كحد أقصى)';
  if (!(c.night >= 0)) return 'سعر البيات يجب أن يكون صفرًا أو أكثر';
  for (const k of DET_KINDS) { if (!c.rate || !n(c.rate[k]) || c.rate[k] < 0) return `سعر الساعة لـ${k} يجب أن يكون رقمًا صفرًا أو أكثر`; if (!c.cap || !n(c.cap[k]) || c.cap[k] < 0) return `سقف الشريحة الثانية لـ${k} يجب أن يكون رقمًا صفرًا أو أكثر`; }
  return null; }
// بروفايل عطلة لمكان أو لعميل: نفس شروط الإعداد + العملة (من قايمة العملات) + محلي/دولي + نص بنود اختياري
function detProfileError(p, currencies) { const e = detHourlyError(p); if (e) return e; if (p.currency != null && !(currencies || []).includes(p.currency)) return 'العملة لازم تبقى من قايمة العملات'; if (p.intl && !p.currency) return 'المكان الدولي لازم تتحدد عملته'; if (p.terms != null && (typeof p.terms !== 'string' || p.terms.length > 300)) return 'البنود نص لحد 300 حرف'; return null; }
const detProfileClean = (p) => ({ free_hours: p.free_hours, band1_end: p.band1_end, band2_end: p.band2_end, night: p.night, rate: Object.fromEntries(DET_KINDS.map(k => [k, p.rate[k]])), cap: Object.fromEntries(DET_KINDS.map(k => [k, p.cap[k]])), currency: p.currency || BASE_CUR, intl: !!p.intl, terms: p.terms ? String(p.terms) : '' });
// عطلة العربية لساعات انتظار في مكان واحد. kind فاضي أو غلط = null (ناقص، ما بنخمّنش)
function detHoursAmount(hours, kind, cfg) { const c = cfg || DET_HOURLY, h = Number(hours) || 0; if (h <= 0) return { amount: 0, nights: 0 }; const rate = Number(c.rate[kind]), cap = Number(c.cap[kind]); if (!(rate >= 0) || !(cap >= 0)) return null;
  if (h <= c.free_hours) return { amount: 0, nights: 0 };
  const b1 = (Math.min(h, c.band1_end) - c.free_hours) * rate, b2 = h > c.band1_end ? Math.min((Math.min(h, c.band2_end) - c.band1_end) * rate, cap) : 0, nights = h > c.band2_end ? Math.ceil((h - c.band2_end) / 24 - 1e-9) : 0;
  return { amount: Math.round((b1 + b2 + nights * c.night) * 100) / 100, nights }; }
// طريقة حساب عرض العميل: بتتحدد في العرض قبل التحميل (ومعاها الكمية المتفق عليها)، والكمية الفعلية بتتسجل بعد التحميل وما تدخلش الفاتورة إلا بعد اعتمادها.
// العروض والنقلات القديمة التي من غير طريقة حساب تبقى على حسابها القديم (الوزن × النولون لو الوزن مكتوب، وإلا مبلغ مقطوع)
const CALC_LUMP = 'بالنقلة (مبلغ مقطوع)';
const CALCS = ['بالوزن (طن)','بالعدد','إيجار يومي','إيجار شهري',CALC_LUMP];
const CALC_UNIT = { 'بالوزن (طن)':'طن', 'بالعدد':'وحدة', 'إيجار يومي':'يوم', 'إيجار شهري':'شهر' };
const QTY_NONE = 'لم تُسجَّل', QTY_WAIT = 'بانتظار الاعتماد', QTY_OK = 'معتمدة', QTY_NO = 'مرفوضة';
// الإيجار الطويل: فاتورة كل شهر للعميل والمورد. كل فترة سجل في (فواتير الإيجار)، ولا تدخل الحساب إلا بعد اعتماد الحسابات. الإيجار الشهري فوترته شهرية دائمًا إلا لو حُدد غير ذلك
const CYCLE_MONTH = 'فاتورة كل شهر', CYCLE_ONCE = 'فاتورة واحدة بعد انتهاء الإيجار'; const BILL_CYCLES = [CYCLE_MONTH, CYCLE_ONCE]; const RENT_CALCS = ['إيجار يومي','إيجار شهري'];
const RB_WAIT = 'بانتظار الاعتماد', RB_OK = 'معتمدة', RB_NO = 'مرفوضة', RB_VOID = 'ملغاة';
// ضريبة القيمة المضافة: الأسعار دائماً قبل الضريبة لكل العملاء. الضريبة اختيارية على كل فاتورة، ولا تدخل الحسابات إلا بتأكيد الحسابات بعد الفاتورة النهائية، وتُحسب على إجمالي الفاتورة. المؤكَّد يُجمع في (حساب الضريبة) وسداده للمصلحة يُسجل هناك
const VAT_YES = 'مؤكدة', VAT_NO = 'بدون ضريبة', VAT_OPEN = 'لم تتأكد';
// العملات: عملة الأساس الجنيه. كل عرض ونقلة لهم عملة لحساب العميل وعملة لحساب المورد وعملة للعمولة (الفاضي = جنيه). كل عملة رصيدها وكشفها لوحدها من غير تحويل
const BASE_CUR = 'EGP'; const CUR_HINT = 'سيبها فاضية لو الحساب بالجنيه. كل عملة رصيدها وكشف حسابها لوحدها من غير تحويل.';
// ضريبة الخصم والتحصيل (تحت حساب الضريبة): قيد غير نقدي في الحسابات. العميل خصم من فاتورتنا = رصيد لنا عند المصلحة. خصمنا من المورد = مستحق علينا نورّده للمصلحة
const WHT_C = 'خصم ضريبي من عميل', WHT_S = 'خصم ضريبي على مورد'; const WHT_TYPES = [WHT_C, WHT_S];
const PAY_C = ['تحصيل من عميل', WHT_C], PAY_S = ['سداد لمورد', WHT_S];   // كل ما ينقص رصيد العميل / رصيد المورد
const TAX_VAT = 'قيمة مضافة', TAX_WHT = 'خصم وتحصيل (موردين)', TAX_SETTLE = 'تسوية خصم العملاء';
const RENT_DUE = 'فاتورة مستحقة', RENT_WAIT = 'فاتورة بانتظار الاعتماد', RENT_OK = 'مفوتر', RENT_NONE = 'لم تبدأ الفوترة';
const DET_TERMS = ['admin','executive','accountant'];   // شروط العطلة على النقلة بتتاخد من العرض، والتصحيح للإدارة والحسابات   // أسعار المورد على النقلة: الأوبريشن يشوفها (من غير تعديل)، وباقي حساب المورد للماليات فقط
const HEALTH_BADGE = { 'ممتاز':G.ok,'جيد':'#E2EFDA','معرّض للخطر':G.warn,'حرج':G.bad };

const entities = {
  employees: { title:'الموظفين', prefix:'EM', read:ALL.filter((r) => r !== 'operations')   /* 2026-12-07 (إجابة محمد): دور العمليات مش بيشوف الموظفين */, create:['admin','executive'], update:['admin','executive'], del:['admin'],
    fields:[ F('code','الكود','text',{auto:true,w:90}), F('name','الاسم','text',{req:true,w:180}), F('role','الوظيفة','select',{opts:'employee_roles',req:true}), F('phone','التليفون','text'), F('status','الحالة','select',{opts:'party_status',def:'نشط'}),
      F('scope','النطاق','select',{opts:['كل الأقسام','قسم واحد','مشاريع محددة'],req:true,hint:'إجباري لكل موظف — كل الأقسام أو قسمه أو مشاريع محددة. UJ-ORG-5.2'}),
      C('ops_stage_counts','توزيع النقلات الجارية','text',{hint:'عدد النقلات الجارية حالياً المسندة لموظف الأوبريشن ده، مقسّمة حسب حالة النقلة. بيظهر لموظفي الأوبريشن بس.'}),   // REQ-1161: عدادات المراحل في قايمة الموظفين — بتتحسب في compute.js
      F('notes','ملاحظات','textarea') ] },

  parties: { title:'الأطراف (عملاء / موردين / بروكر / ملاك)', approvable:true, read:[...ALL,'reviewer'], create:['admin','executive','data','sales'], update:['admin','executive','data','sales','fin_mgr'], editDefault:['admin','executive','data','sales','fin_mgr'], del:[], defaultSort:'code',
    fields:[
      F('code','الكود','text',{auto:true,w:90}), F('name','الاسم','text',{req:true,w:200}), F('name_ar','الاسم (عربي)','text',{w:180}), F('name_en','الاسم (إنجليزي)','text',{w:180}), F('type','النوع','select',{opts:'party_types',req:true,imm:true,filter:'select'}), F('trusted','عميل موثوق (آجل / قسط)','select',{opts:['نعم','لا'],hint:'لما تبقى «نعم» العميل يقدر يطلب آجل أو قسط. القرار للستاف بس، ومش بيظهر للعميل في أي شاشة.'}),
      F('email','الإيميل','text',{w:200,group:'more',hint:'بريد الطرف — بيتستخدم في حساب البوابة وإرسال بيانات الدخول.'}), F('client_class','نوع العميل','select',{opts:'client_classes',filter:'select',dep:{k:'type',v:['عميل مباشر','عميل باطن']},hint:'«فرد» = شخص طبيعي (بطاقة الرقم القومي بس). «شركة» = سجل تجاري وبطاقة ضريبية. بيحدد المستندات المطلوبة قبل أي طلب نقل (reqquote).'}), F('supplier_class','تصنيف المورد','select',{opts:'supplier_classes',filter:'select',dep:{k:'type',v:['مورد']},hint:'«عام» = شركة نقل مرخّصة (سجل تجاري + رخصة نقل بري). «فرد» = مالك عربية بصفته الشخصية (رقم قومي). «خدمة» = مزود خدمة (قطع غيار/سولار/زيوت..) مش ناقل. إجباري عند إنشاء مورد جديد.'}),
      F('tax_no','الرقم الضريبي','text',{group:'more',hint:'الرقم الضريبي للمورد/العميل — لازم لفاتورة ضريبية صحيحة ولحساب ضريبة المدخلات.'}),
      F('transport_license','رخصة النقل البري','text',{group:'more',dep:{k:'supplier_class',v:['عام']}}),
      F('transport_license_exp','انتهاء رخصة النقل البري','date',{group:'more',dep:{k:'supplier_class',v:['عام']},hint:'بند ٢: بمجرد تجاوز التاريخ لا يُسند هذا الناقل لأي نقلة (لا مهلة سماح). وإشعارات ٣٠/١٥/٧/يوم قبل التاريخ.'}),
      F('commercial_reg','السجل التجاري','text',{group:'more',dep:{k:'supplier_class',v:['عام','خدمة']}}),
      F('provider_specialty','تخصص مزود الخدمة','select',{opts:'provider_specialties',filter:'select',group:'more',dep:{k:'supplier_class',v:['خدمة']},hint:'بند ٦٤٩: نوع الخدمة اللي بيقدّمها مزود الخدمة (قطع غيار/سولار/زيوت/كروت/كاوتش/تأمين). إجباري لما تصنيف المورد «خدمة».'}),
      F('det_profile_c','بروفايل عطلة خاص بالعميل','text',{noform:true,nosheet:true}),
      F('phone','التليفون','text'), F('phone2','تليفون آخر','text',{group:'more'}), F('address','العنوان / المنطقة','text',{group:'more'}), F('national_id','الرقم القومي / السجل التجاري','text',{group:'more'}), F('tax_no','رقم التسجيل الضريبي','text',{group:'more'}), F('contact','الشخص المسؤول','text',{group:'more'}), F('acquired_by','مين جابه (المستقطب)','text',{group:'more'}), F('acquired_source','مصدر التسجيل','select',{group:'more',opts:['مباشر','كود حملة','ترشيح','تليفون','معرض'],def:'مباشر',filter:'select'}), F('acquired_at','تاريخ الاستقطاب','date',{group:'more',def:'today'}), F('acquired_by_user','سجّله (حساب)','text',{group:'more',noform:true,hidden:true}),
      F('reg_date','تاريخ التسجيل','date',{group:'more'}), F('status','الحالة','select',{opts:'party_status',def:'نشط'}),
      F('sales_emp','موظف السيلز (اختياري)','ref',{ref:'employees',refRoles:['سيلز'],group:'credit'}), C('sales_name','اسم موظف السيلز','text',{group:'credit'}),
      F('tax_class','نوع العميل (شركة / فرد / مقاول)','select',{opts:'tax_classes',group:'credit',fin:true,edit:MONEY,hint:'التصنيف بيحدد طريقة العمولة. الشركة: العمولة من ضمن النولون. الفرد: العمولة جوه النولون أو منفصلة. المقاول والمكتب: العمولة بتتكتب لوحدها (مبلغ أو نسبة من النولون). الضريبة اختيارية لكل العملاء وبتتأكد من الحسابات على كل فاتورة. التغيير يسري على النقلات الجديدة فقط.'}), F('credit_limit','حد الائتمان (جنيه)','money',{group:'credit',fin:true,edit:MONEY}), F('credit_days','مدة السداد المتفق عليها (أيام)','int',{group:'credit',fin:true,edit:MONEY}),
      F('patience','تقييم التحمل والصبر (1-5) للموردين','rating',{group:'credit',edit:[...FINANCE,'sales','operations']}),
      F('credit_limit','حد الائتمان (ج.م)','money',{group:'credit',edit:['admin'],hint:'الرقم يُكتب يدويًا من مدير النظام أو المدير المالي — لا حساب آلي. وأي تغيير يُسجل بمن ومتى والقيمة القديمة والجديدة.'}), F('credit_days','أيام السماح للسداد','number',{group:'credit',edit:['admin'],hint:'يتحدد من مدير النظام فقط.'}),
      C('invoiced','إجمالي الفواتير','money',{fin:true,group:'fin'}), C('paid','إجمالي المدفوع','money',{fin:true,group:'fin'}), C('balance','الرصيد المستحق','money',{fin:true,group:'fin'}), C('overdue','المتأخر عن الاستحقاق','money',{fin:true,group:'fin'}), C('pending','تحت التسوية (للمورد، غير مستحق بعد)','money',{fin:true,group:'fin'}), C('fx_balance','أرصدة بعملات أخرى','text',{fin:true,group:'fin'}),
      C('usage','نسبة استخدام الائتمان','pct',{fin:true,group:'fin'}), C('credit_status','حالة الائتمان','text',Object.assign({fin:true,group:'fin',filter:'select'},badge({'آمن':G.ok,'تحذير':G.warn,'تجاوز الحد':G.bad,'غير محدد':G.grey}))),
      C('ops_finished','عمليات منتهية','int',{group:'commit'}), C('ops_ontime','منها في الميعاد','int',{group:'commit'}), C('commit_pct','نسبة الالتزام التشغيلي','pct',{group:'commit'}),
      C('commit_label','تقييم الالتزام','text',Object.assign({group:'commit',filter:'select'},badge({'ممتاز':G.ok,'جيد':'#E2EFDA','متوسط':G.warn,'ضعيف':G.bad}))),
      F('tier','تصنيف العميل (A/B/C)','select',{opts:'tiers',group:'crm',filter:'select',edit:['admin','executive','sales']}),
      // WP-34 «كبار العملاء» (2026-12-20): التصنيف وطريقته، مدير الحساب وبديله وحد مسؤوليته، والضمانات مقابل السقف.
      F('tier_mode','طريقة التصنيف','select',{opts:'tier_modes',def:'آلي',group:'ka',filter:'select',hint:'آلي = بيتحسب من معايير التصنيف في شاشة «كبار العملاء». يدوي = مثبت بقرار وسبب وبيتسجل في سجل التصنيف.'}),
      F('account_manager','مدير الحساب','ref',{ref:'employees',group:'ka',filter:'select',hint:'الموظف المسؤول عن العميل: طلباته، متابعته، وتحصيله. البديل بيتولى تلقائيًا وقت إجازته المعتمدة.'}),
      F('account_manager_backup','بديل مدير الحساب','ref',{ref:'employees',group:'ka',hint:'بيتولى الحساب تلقائيًا وقت غياب المدير (إجازة معتمدة) — ومن غير ما يتغيّر أي سجل.'}),
      F('manager_scope','حد مسؤولية المدير','select',{opts:'ka_scopes',group:'ka',hint:'إيه اللي مدير الحساب مسؤول عنه بالظبط.'}),
      F('guarantee_kind','نوع الضمان','select',{opts:'guarantee_kinds',def:'لا شيء',group:'ka',hint:'الضمان بيغطي الالتزام فوق حد الائتمان لحد قيمته. ضمان منتهي الصلاحية = صفر.'}),
      F('guarantee_amount','قيمة الضمان (ج.م)','money',{group:'ka',fin:true}),
      F('guarantee_exp','انتهاء الضمان','date',{group:'ka'}),
      F('guarantee_ref','مرجع الضمان','text',{group:'ka',hint:'رقم الشيك / خطاب الضمان البنكي / اسم الكفيل.'}),
      C('last_contact','آخر تواصل','date',{group:'crm'}), C('days_idle','أيام منذ آخر تواصل','int',{group:'crm'}), C('contacts_count','عدد التواصلات','int',{group:'crm'}),
      C('next_followup','موعد المتابعة القادم','date',{group:'crm'}), C('next_action','الإجراء القادم','text',{group:'crm'}),
      C('followup_status','حالة المتابعة','text',Object.assign({group:'crm',filter:'select'},badge(FOLLOW_BADGE))),
      C('power','تقييم القوة والالتزام (من 100)','int',{group:'rate'}), C('power_label','التقييم','text',Object.assign({group:'rate',filter:'select'},badge(POWER_BADGE))), C('health','مؤشر صحة العميل (من 100)','int',{group:'crm',fin:true}), C('health_label','حالة العميل','text',Object.assign({group:'crm',fin:true,filter:'select'},badge(HEALTH_BADGE))),
      F('notes','ملاحظات','textarea',{group:'more'}), F('agent','وكيل ديزل الذي سجّله','text',{noform:true,hidden:true}),
      ...approvalFields('more') ],
    groups:{ credit:'الائتمان والمسؤول', fin:'الماليات', commit:'الالتزام التشغيلي', rate:'التقييم', crm:'متابعة العملاء (CRM)', ka:'برنامج كبار العملاء', more:'بيانات إضافية' }, hiddenGroups:['more','crm'] },

  leads: { title:'العملاء المحتملون (CRM)', prefix:'LD', read:['admin','executive','sales'], create:['admin','executive','sales'], update:['admin','executive','sales'], del:['admin'], defaultSort:'-id',
    fields:[
      F('code','الكود','text',{auto:true,w:90}), F('name','اسم الشركة / العميل المحتمل','text',{req:true,w:200}), F('contact','الشخص المسؤول','text'), F('phone','التليفون','text'), F('email','الإيميل','text',{w:200}),
      F('stage','المرحلة','select',{opts:'lead_stages',def:'جديدة',req:true,filter:'select'}), C('sales_name','المسؤول عن المتابعة','text',{filter:'select'}),
      F('source','مصدر العميل المحتمل','select',{opts:'lead_sources',filter:'select'}), C('next_reminder','التذكير القادم','text',{w:130}), C('data_quality','جودة البيانات','text',Object.assign({filter:'select'},badge({ 'محتاجة تصحيح':G.bad,'ناقصة':G.warn,'سليمة':G.ok }))), C('issues','مشاكل البيانات','text',{w:280}), F('tag','الوسم','select',{opts:'lead_tags',free:true,filter:'select',badge:{'نقل دولي':'#BDD7EE','عاجل':'#F8CBAD','عميل كبير':'#C6EFCE','لينكدإن':'#CFE0F3'}}), F('expected_trucks','عدد الشاحنات المتوقع شهرياً','int'), F('expected_value','القيمة المتوقعة (جنيه / شهر)','money',{fin:true}), F('sales_emp','المسؤول عن المتابعة','ref',{ref:'employees',refRoles:['سيلز']}),
      F('address','العنوان / المنطقة','text',{group:'more'}), F('reason','سبب الخسارة','text',{group:'more'}), F('client','تم تحويله إلى العميل','ref',{ref:'parties',refTypes:['عميل مباشر','عميل باطن'],noform:true}),
      C('last_contact','آخر تواصل','date'), C('days_idle','أيام الخمول','int'), C('contacts_count','عدد التواصلات','int'), C('next_followup','موعد المتابعة القادم','date'), C('next_action','الإجراء القادم','text'),
      C('followup_status','حالة المتابعة','text',Object.assign({filter:'select'},badge(FOLLOW_BADGE))), C('due_at','أقرب موعد (تذكير أو متابعة)','text',{group:'more'}), F('notes','ملاحظات','textarea',{group:'more'}) ],
    groups:{ more:'بيانات إضافية' }, hiddenGroups:['more'],
    badge_status:{ 'جديدة':G.grey,'تم التواصل':G.info,'اجتماع ومعاينة':'#9DC3E6','تم إرسال العرض':G.warn,'قيد التفاوض':'#F4B183','تم الفوز':G.ok,'مفقودة':'#BFBFBF' } },

  interactions: { title:'سجل التواصل مع العملاء', prefix:'IN', read:['admin','executive','sales'], create:['admin','executive','sales'], update:['admin','executive','sales'], del:['admin']   /* 7 ديسمبر: المحاسب اتشال */, defaultSort:'-date',
    fields:[
      F('code','الكود','text',{auto:true,w:90}), F('date','التاريخ','date',{req:true,def:'today'}),
      F('party','العميل','ref',{ref:'parties',refTypes:['عميل مباشر','عميل باطن'],hint:'اختر عميلاً أو عميلاً محتملاً (واحد فقط)'}), F('lead','العميل المحتمل','ref',{ref:'leads',edit:['admin','executive','sales']}), C('target_name','الاسم','text'), C('target_kind','النوع','text',{filter:'select'}), C('sales_name','موظف السيلز','text',{filter:'select'}),
      F('type','طريقة التواصل','select',{opts:'contact_types',req:true,filter:'select',def:'مكالمة'}), F('topic','الموضوع','select',{opts:'contact_topics',filter:'select',def:'متابعة عامة'}), F('outcome','النتيجة','select',{opts:'contact_outcomes',filter:'select'}),
      F('summary','ملخص التواصل','textarea',{req:true}), F('next_action','الإجراء القادم','text'), F('next_date','موعد المتابعة القادم','date'), F('by','سجّله','text',{noform:true}) ],
    badge_status:{} },


  // ---- المناقصات (WP-55): كيان مستقل عن العميل المحتمل. مناقصة بتتسجل برقمها ومواعيدها، تتسعّر ببنود، تتقدّم، ونتيجتها
  //      بتتحول لعقد مفتوح وطلبات (نقلات) أو لخسارة بسبب مسجّل. القرار المعلّق عند محمد: قنوات المناقصات ومين يقدّم فيها —
  //      الحقول هنا مرنة (قناة + مين قدّم + طريقة التقديم) فمفيش سياسة متحجرة.
  tenders: { title:'المناقصات والعقود الكبيرة', prefix:'TN', read:['admin','executive','sales','operations','reviewer'], create:['admin','executive','sales'], update:['admin','executive','sales'], del:['admin'], defaultSort:'-id',
    fields:[
      F('code','كود المناقصة','text',{auto:true,w:100}), F('ref_no','رقم المناقصة عند الجهة','text',{w:150}), F('title','موضوع المناقصة','text',{req:true,w:260}),
      F('issuer','الجهة الطالبة','text',{req:true,w:200}), F('issuer_party','الجهة كعميل مسجّل','ref',{ref:'parties',refTypes:['عميل مباشر','عميل باطن'],hint:'لو الجهة عميل مسجّل عندنا. بلازمتها عشان التحويل لعقد وطلبات بعد الفوز.'}),
      F('channel','قناة وصول المناقصة','select',{opts:'tender_channels',filter:'select',hint:'القرار لسه عند محمد: المناقصات بتيجي منين. القايمة قابلة للزيادة من الإعدادات.'}), F('source_ref','مرجع الإعلان / اللينك','text'),
      F('owner','مسؤول المتابعة','text',{w:160}),
      F('announced_at','تاريخ الإعلان','date'), F('deadline','آخر ميعاد تقديم','date',{req:true,filter:'select'}), F('deadline_time','ساعة آخر ميعاد','text',{w:110,hint:'HH:MM — للتنبيه قبل الموعد.'}), F('opening_at','موعد فتح المظاريف','date'),
      F('bond_value','التأمين الابتدائي (قيمة)','money',{fin:true}), F('bond_status','حالة التأمين الابتدائي','select',{opts:'tender_bond_status',def:'غير مطلوب'}),
      F('estimated_value','القيمة التقديرية للمناقصة','money',{fin:true}), F('currency','العملة','select',{opts:'currencies',fin:true,group:'pricing'}),
      F('scope_desc','نطاق العمل / المسارات المطلوبة','textarea',{hint:'المسارات والكميات والأيام زي ما هي مكتوبة في كراسة الشروط — البنود بتتسعّر تحتها.'}),
      F('status','الحالة','select',{opts:'tender_status',def:'جديدة',req:true,filter:'select'}),
      F('price_total','إجمالي عرضنا (من البنود)','money',{fin:true,noform:true}), F('cost_total','إجمالي التكلفة المتوقعة (من البنود)','money',{fin:true,noform:true}), F('margin_value','الهامش المتوقع','money',{fin:true,noform:true}),
      F('review_state','مراجعة التسعير','select',{opts:'tender_review_states',def:'لسه',filter:'select',noform:true}), F('reviewed_by','راجع التسعير','text',{noform:true}), F('reviewed_at','تاريخ المراجعة','text',{noform:true}), F('review_note','ملاحظة المراجعة','text',{noform:true}),
      F('submitted_by','قدّمها (اسم)','text',{group:'submit'}), F('submitted_at','تاريخ التقديم','date',{group:'submit'}), F('submission_ref','رقم إيصال التقديم','text',{group:'submit'}), F('submission_method','طريقة التقديم','select',{opts:'tender_submit_methods',group:'submit'}),
      F('result_at','تاريخ النتيجة','date',{group:'result',noform:true}), F('award_value','قيمة الترسية (الفايزة)','money',{fin:true,group:'result',noform:true}), F('award_note','ملاحظة الترسية','text',{group:'result',noform:true}),
      F('lost_to','المنافس الفايز','text',{group:'result'}), F('lose_reason','سبب الخسارة','select',{opts:'tender_lose_reasons',group:'result'}), F('lose_note','تفصيل سبب الخسارة','text',{group:'result'}),
      F('contract','العقد المفتوح الناتج','text',{noform:true,hint:'بيتحدد أوتوماتيك عند التحويل لعقد وطلبات.'}), F('offers_count','عدد الطلبات (النقلات) الناتجة','int',{noform:true}),
      F('notes','ملاحظات','textarea',{group:'more'}) ],
    groups:{ pricing:'التسعير والماليات', submit:'التقديم', result:'النتيجة', more:'ملاحظات' }, hiddenGroups:['more'],
    badge_status:{ 'جديدة':G.grey,'قيد التسعير':G.warn,'قيد المراجعة':'#F4B183','جاهزة للتقديم':G.info,'تم التقديم':'#9DC3E6','فايزة':G.ok,'خاسرة':'#E7A6A6','ملغاة':'#BFBFBF','مسحوبة':'#D9D2E9' } },

  // ---- المقطورات: سجل مستقل. المقطورة بتتربط بقاطرة واحدة في الوقت، ورقمها ممكن يشبه رقم قاطرة (مرة واحدة) لكن ما يتكررش بين مقطورتين ----
  trailers: { title:'المقطورات', prefix:'TL', approvable:true, read:['admin','executive','data','operations','reviewer'], create:['admin','executive','data'], update:['admin','executive','data','operations'], editDefault:['admin','executive','data'], del:['admin'], defaultSort:'code',
    fields:[
      F('code','كود المقطورة','text',{auto:true,w:90}), F('plate','لوحة المقطورة','text',{req:true,hint:'اكتب الحروف والأرقام. النظام يثبّتها بصيغة واحدة، ولن يقبل مقطورة مسجلة من قبل.'}), F('type','نوع المقطورة','select',{opts:'trailer_types',filter:'select'}),
      F('status','الحالة','select',{opts:'truck_status',def:'متاحة',filter:'select',edit:['admin','executive','data','operations']}), C('truck','مربوطة بالقاطرة','text'), C('truck_plate','لوحة القاطرة','text'),
      F('supplier','المورد','ref',{ref:'parties',refTypes:['مورد','مالك فرد'],req:false,hint:'اختياري — عربية المالك الفرد لها مالك وليس موردًا. والمورد يفيد عندما تشتري ديزل عربية أو تستلمها من جهة.'}), C('supplier_name','اسم المورد','text',{filter:'select'}), F('owner','المالك (اختياري)','ref',{ref:'parties',refTypes:['مالك فرد','ورثة','قاصر','جهة'],hint:'كل مركبة لها مورد ومالك. إن كان المالك هو المورد نفسه فاتركها فارغة.'}), C('owner_name','اسم المالك','text'),
      F('tons','الحمولة (طن)','number'), F('axles','عدد المحاور','int'), F('chassis','رقم الشاسيه','text'), F('year','سنة الصنع','int'),
      F('len_m','طول التحميل (متر)','number',{group:'dims',edit:['admin','executive','data','operations']}), F('width_m','العرض (متر)','number',{group:'dims',edit:['admin','executive','data','operations']}), F('height_m','الارتفاع (متر)','number',{group:'dims',edit:['admin','executive','data','operations'],hint:'أبعاد مساحة التحميل بالمتر، للتشغيل: لمعرفة ما إذا كانت البضاعة تدخل أم لا.'}), C('dims','الأبعاد (طول × عرض × ارتفاع)','text',{group:'dims'}),
      F('license_exp','انتهاء الترخيص','date'), F('insurance_exp','انتهاء التأمين','date'), C('license_status','حالة التراخيص','text',Object.assign({filter:'select'},badge({'ساري':G.ok,'ينتهي قريباً':G.warn,'منتهي':G.bad,'غير مسجل':G.grey}))), C('days_left','الأيام المتبقية','int'),
      F('notes','ملاحظات','textarea'), ...approvalFields(null) ],
    groups:{ dims:'أبعاد التحميل (للتشغيل)' }, hiddenGroups:['dims'] },

  trucks: { title:'الشاحنات', prefix:'TR', approvable:true, read:['admin','executive','data','operations','reviewer'], create:['admin','executive','data'], update:['admin','executive','data','operations'], editDefault:['admin','executive','data'], del:['admin'],
    fields:[
      F('code','كود الشاحنة','text',{auto:true,w:90}), F('head_plate','لوحة الرأس (القاطرة)','text',{req:true,hint:'اكتب الحروف والأرقام. النظام يثبّتها بصيغة واحدة (ا أ إ آ حرف واحد) ولن يقبل لوحة مسجلة من قبل.'}), F('trailer','المقطورة المربوطة','ref',{ref:'trailers',hint:'اكتب كود المقطورة أو رقم لوحتها. المقطورة سجل مستقل (الأسطول ← المقطورات)، ولو مربوطة بقاطرة تانية فاضية هتتنقل لهنا. مقطورة جديدة؟ استخدم زر (إضافة مقطورة).'}), C('trailer_plate','لوحة المقطورة','text'), F('type','نوع الشاحنة','select',{opts:'truck_types',req:true,filter:'select'}), F('empty_kg','وزن العربية الفارغ (كجم)','number',{hint:'من الرخصة — الأساس في حساب الحمولة المسموحة (2026-12-15).'}), F('gross_kg','الوزن الإجمالي المسموح (كجم)','number',{hint:'GVW من الرخصة — الحمولة المسموحة = الإجمالي − الفارغ.'}),
      F('body_type','مواصفات الشاحنة (قياسي)','select',{opts:'std_body',reqNew:true,filter:'select',hint:'اختر مواصفات الشاحنة من القائمة القياسية (قائمة أنواع المقطورات نفسها). والترشيح يطابق هذا النوع مع نوع البضاعة. وإن لم يوجد النوع فأضفه من أنواع البضاعة.'}), C('body_std','مطابقة مواصفات الشاحنة','text',Object.assign({filter:'select'},badge({'معياري':G.ok,'غير معياري':G.bad}))),
      F('status','الحالة','select',{opts:'truck_status',def:'متاحة',filter:'select',edit:['admin','executive','data','operations']}), C('license_status','حالة التراخيص','text',Object.assign({filter:'select'},badge({'ساري':G.ok,'ينتهي قريباً':G.warn,'منتهي':G.bad,'غير مسجل':G.grey}))), C('completeness','اكتمال البيانات','text',badge({'مكتمل':G.ok})), C('docs_state','حالة المستندات','text',Object.assign({filter:'select'},badge({'لا مستند':G.bad,'مستند موجود والبيانات ناقصة':G.warn,'المستند والبيانات مكتملة':G.ok}))), C('docs_missing','الناقص في الرخصة','text'),
      F('plate_needs_review','مراجعة اللوحة','text',{filter:'select',group:'spec'}), F('brand','الماركة','select',{opts:'brands',group:'spec'}), F('model','الموديل','text',{group:'spec'}), F('year','سنة الصنع','int',{group:'spec'}), F('color','اللون','text',{group:'spec'}), F('chassis','رقم الشاسيه','text',{group:'spec'}), F('motor','رقم الموتور','text',{group:'spec'}),
      F('tons','الحمولة (طن)','number',{group:'spec'}), C('load_cat','فئة الحمولة','text',{group:'spec',filter:'select'}), F('axles','عدد المحاور','int',{group:'spec'}), F('axle_config','تكوين المحاور (حدود الوزن)','select',{opts:'axle_cfg',group:'spec',hint:'من قائمة تكوينات المحاور المعتمدة — الحد القانوني يُحسب من الوزن المطبوع للتكوين، ولا رقم يُكتب يدويًا.'}), C('axle_desc','تكوين المحاور — الوصف','text',{group:'spec'}), F('body_other','الجسم — نوع تاني (اكتبه)','text',{group:'spec',hint:'املأها فقط إن لم يكن الجسم في القائمة (الجسم = أخرى).'}), C('legal_tons','الحد القانوني (طن)','number',{group:'spec'}), C('payload_allowed','الحمولة المسموحة (طن)','number',{group:'spec'}), C('data_missing','بيانات ناقصة','text',{group:'spec'}), F('tare_tons','الوزن الفارغ (طن)','number',{group:'spec',edit:['admin','executive'],hint:'من الرخصة — الوزن المطبوع. ممنوع التقدير. لو فاضي يفضل شرطة.'}), F('payload_tons','الحمولة المسموحة (طن) من الرخصة','number',{group:'spec',edit:['admin','executive'],hint:'الرقم المطبوع في الرخصة. وإن وُجد فهو الحمولة المسموحة بالضبط — وليس فرقًا نحسبه.'}), C('tare_src','مصدر الوزن','text',{group:'spec',noform:true}), C('payload_src','مصدر الحمولة','text',{group:'spec',noform:true}), C('tare_at','تاريخ إدخال الوزن','text',{group:'spec',noform:true}), C('payload_at','تاريخ إدخال الحمولة','text',{group:'spec',noform:true}),
      F('len_m','طول التحميل (متر)','number',{group:'dims',edit:['admin','executive','data','operations']}), F('eq_salab','عدد السَّلب (حبال/أحزمة التثبيت)','int',{group:'dims',min:0,edit:['admin','executive','data','operations'],hint:'اختياري'}), F('eq_tarp','عدد المشمّعات','int',{group:'dims',min:0,edit:['admin','executive','data','operations'],hint:'اختياري'}), F('eq_chains','عدد الجنازير','int',{group:'dims',min:0,edit:['admin','executive','data','operations'],hint:'اختياري'}), F('width_m','العرض (متر)','number',{group:'dims',edit:['admin','executive','data','operations']}), F('height_m','الارتفاع (متر)','number',{group:'dims',edit:['admin','executive','data','operations'],hint:'أبعاد مساحة التحميل بالمتر، للتشغيل: لمعرفة ما إذا كانت البضاعة تدخل أم لا.'}), C('dims','الأبعاد (طول × عرض × ارتفاع)','text',{group:'dims'}),
      F('owner1','المالك (اختياري)','ref',{ref:'parties',refTypes:['مالك فرد','ورثة','قاصر','جهة'],group:'own',hint:'كل مركبة لها مورد ومالك. لو المالك هو المورد نفسه سيبها فاضية. المورد هو المسؤول عن إجمالي حساب الشاحنة، والنظام لا يسجّل نسب ملكية.'}), C('owner1_name','اسم المالك 1','text',{group:'own'}),
      F('owner2','مالك ثانٍ (اختياري)','ref',{ref:'parties',refTypes:['مالك فرد','ورثة','قاصر','جهة'],group:'own'}), C('owner2_name','اسم المالك 2','text',{group:'own'}),
      F('supplier','المورد','ref',{ref:'parties',refTypes:['مورد','مالك فرد'],req:false,group:'own',lockAfterCreate:true,hint:'لا يتغير بعد الإنشاء إلا بطلب موافقة من الإدارة'}), C('supplier_name','اسم المورد','text',{group:'own'}),
      F('base_place','المقر / الفرع (من الأماكن)','text',{noform:true,hidden:true,nosheet:true}), F('ops_emp','موظف الأوبريشن','ref',{ref:'employees',refRoles:['أوبريشن'],group:'own'}), C('ops_name','اسم موظف الأوبريشن','text',{group:'own'}), C('owner_name','اسم المالك (من تطبيق الوكيل)','text',{group:'own'}), F('agent','وكيل ديزل الذي سجّل العربية','text',{group:'own',noform:true}),
      C('own_check','فحص المورد والمالك','text',Object.assign({group:'own'},badge({'سليم':G.ok}),{badBad:true})),
      F('license_unit','جهة الترخيص (وحدة المرور)','text',{group:'lic'}), F('traffic_dept','إدارة المرور','text',{group:'lic'}), F('license_start','بداية الترخيص','date',{group:'lic'}), F('license_owner_name','اسم المالك في الرخصة','text',{group:'lic'}), F('poa_state','حالة التوكيل','text',{group:'lic',filter:'select'}), F('cool_brand','ماركة ماكينة التبريد','text',{group:'spec'}), F('cool_no','رقم ماكينة التبريد','text',{group:'spec'}), F('work_areas','مناطق التشغيل','text',{group:'other'}), F('safety','مهمات الأمان','text',{group:'other'}), F('head_exp','انتهاء ترخيص الرأس','date',{group:'lic',req:true,hint:'إجباري لفتح نقلة — الترخيص الفاضي = غير مرخص'}), C('trailer_exp','انتهاء ترخيص المقطورة','date',{group:'lic'}), F('insurance_exp','انتهاء التأمين','date',{group:'lic',req:true,hint:'إجباري لفتح نقلة — التأمين الفاضي = غير مرخص'}),
      C('nearest_exp','أقرب تاريخ انتهاء','date',{group:'lic'}), C('days_left','الأيام المتبقية','int',{group:'lic'}),
      F('gps','تتبع GPS','select',{opts:'yes_no',group:'other'}), F('gps_no','رقم جهاز التتبع','text',{group:'other'}), F('join_date','تاريخ الانضمام','date',{group:'other'}), F('notes','ملاحظات','textarea',{group:'other'}), C('missing','عدد النواقص','int',{group:'other'}), ...approvalFields('other') ],
    groups:{ spec:'المواصفات', dims:'أبعاد التحميل (للتشغيل)', own:'المورد والمالك', lic:'التراخيص', other:'أخرى' }, hiddenGroups:['spec','dims','other'] },

  // السائق سجل مستقل: ليس تابعًا لمورد (الوكيل). المركبات فقط هي التي لها مورد. خانة supplier القديمة تبقى محفوظة داخليًا (من سجّله من تطبيق المورد) ولا تقيّد أي رحلة
  drivers: { title:'السائقين', prefix:'DR', approvable:true, read:['admin','executive','data','operations','reviewer'], create:['admin','executive','data'], update:['admin','executive','data','operations'], editDefault:['admin','executive','data'], del:['admin'],
    fields:[
      F('code','كود السائق','text',{auto:true,w:90}), F('name','الاسم الرباعي','text',{req:true,w:200}), F('name_ar','الاسم (عربي)','text',{w:180}), F('name_en','الاسم (إنجليزي)','text',{w:180}), F('national_id','الرقم القومي','text',{len:14}), F('phone','التليفون','text'), F('phone2','تليفون آخر / طوارئ','text',{group:'more'}),
      F('license_no','رقم رخصة القيادة','text'), F('license_class','درجة الرخصة','select',{opts:'license_classes'}), F('license_exp','انتهاء رخصة القيادة','date'), F('face_ref_doc','رقم مستند صورة الوجه المرجعية','text',{group:'more',edit:['admin'],update:['admin'],hint:'رقم المستند في مستودع المستندات — البوابة بتقراه وقت بدء النقلة.'}), F('face_ref_approved','اعتماد صورة الوجه','text',{group:'more',edit:['admin'],update:['admin'],hint:'مين اعتمد الصورة المرجعية وامتى — بيتملي من شاشة اعتماد الصور.'}),
      C('license_status','حالة الرخصة','text',Object.assign({filter:'select'},badge({'سارية':G.ok,'تنتهي قريباً':G.warn,'منتهية':G.bad,'غير مسجل':G.grey}))),
      F('supplier','المورد (اختياري)','ref',{ref:'parties',refTypes:['مورد','مالك فرد'],hint:'لو السائق تابع لمورد أو مالك، اختاره هنا. اختياري.'}), C('supplier_name','اسم المورد','text',{filter:'select'}), F('agent','وكيل ديزل الذي سجّله','text',{noform:true,hidden:true}), C('last_plate','آخر شاحنة اشتغل عليها','text'), C('last_supplier_name','آخر مورد اشتغل معاه','text'), C('trips','عدد الرحلات','int'), F('status','حالة السائق','select',{opts:'driver_status',def:'نشط',filter:'select',edit:['admin','executive','data','operations']}),
      F('acquired_by','مين جابه (المستقطب)','text',{group:'more'}), F('acquired_source','مصدر التسجيل','select',{group:'more',opts:['مباشر','كود حملة','ترشيح','تليفون','معرض'],def:'مباشر',filter:'select'}), F('acquired_at','تاريخ الاستقطاب','date',{group:'more',def:'today'}), F('acquired_by_user','سجّله (حساب)','text',{group:'more',noform:true,hidden:true}), 
F('join_date','تاريخ الانضمام','date',{group:'more'}), F('address','العنوان','text',{group:'more'}), F('notes','ملاحظات','textarea',{group:'more'}),
      C('power','تقييم القوة والالتزام (من 100)','int',{group:'rate'}), C('power_label','التقييم','text',Object.assign({group:'rate',filter:'select'},badge(POWER_BADGE))),
      C('missing','عدد النواقص','int',{group:'more'}), C('completeness','اكتمال البيانات','text',badge({'مكتمل':G.ok})), ...approvalFields('more') ],
    groups:{ rate:'التقييم', more:'بيانات إضافية' }, hiddenGroups:['more'] },

  offers: { title:'الطلبات والعروض (قبل التشغيل)', prefix:null, approvable:true, read:['admin','executive','sales','operations','reviewer'], create:['admin','executive','sales'], editDefault:['admin','executive','sales'], update:['admin','executive','sales'], accept:['admin','executive','operations'], del:[], defaultSort:'-date',   // PH-OPSACCEPT: قبول/رفض الطلب من الأوبريشن — نقل حالة فقط، لا تعديل كامل
    fields:[
      F('code','كود العرض','text',{auto:true,w:130}), F('date','تاريخ العرض','date',{req:true,def:'today'}), F('created_at','لحظة إنشاء صف العرض','text',{noform:true}), F('client','العميل','ref',{ref:'parties',refTypes:['عميل مباشر','عميل باطن'],hint:'اختر العميل، أو اتركه فارغًا واختر العميل المحتمل إن كان العرض لفرصة لم تتحول إلى عميل بعد.'}), F('lead','العميل المحتمل (فرصة)','ref',{ref:'leads',lockAfterCreate:true,not:['operations'],hint:'عرض لفرصة من الـ CRM: الفرصة بتروح (تم إرسال العرض)، والتحويل لعميل بزر (تحويل إلى عميل) في كارتها وقت ما تحب. العرض بيتنقل للعميل الجديد تلقائي.'}), C('client_name','اسم العميل','text'), C('client_type','نوع العميل','text',{filter:'select'}), C('client_appr','اعتماد العميل','text',{filter:'select',hint:'العميل الجديد بيتعتمد بعد الموافقة على عرض السعر وقبل التشغيل، بعد ما بياناته الكاملة تتسجل.'}),

      F('channel','قناة استلام الطلب','select',{opts:['موظف','الموقع','أخرى'],filter:'select',hint:'من أين دخل الطلب: موظف أو الموقع أو غير ذلك.'}), C('sales_name','موظف السيلز','text',{filter:'select'}), F('from_place','مكان التحميل','text'), F('to_place','مكان التفريغ','text'), F('track_no','رقم التتبع','text',{noform:true,hint:'بيتولد تلقائي YYMM-0001 (2026-12-15).'}), F('trip_type','نوع النقلة','select',{opts:'trip_types',hint:'نقل محلي / نقل دولي — منفصل عن نوع العربية (أمر-١٢١٩).'}), F('truck_type','نوع الشاحنة','text',{hint:'بييجي من عرض السعر لما يتحوّل للعمليات، أو بيتكتب بإيدك.'}), F('pickup_mode','ميعاد التحميل','text'), F('pickup_at','وقت التحميل المحدد','text'), F('max_load','أقصى حمولة لكل شاحنة (طن)','number'), F('project','المشروع','text'), F('open_contract','العقد المفتوح','text',{hidden:true,nosheet:true,hint:'العقد الإطاري اللي الطلب تحته — بيتحدد من شاشة العقود المفتوحة أو من طلب العميل (2026-12-15).'}), F('load_gross_ton','الحد الإجمالي على المحاور (طن)','number',{hidden:true,nosheet:true}), F('load_tare_ton','الوزن الفارغ المستخدم (طن)','number',{hidden:true,nosheet:true}), F('load_limit_ton','الحمولة الصافية المسموحة (طن)','number',{hidden:true,nosheet:true,hint:'الإجمالي − الوزن الفارغ (2026-12-15).'}), F('load_over_pct','نسبة الزيادة فوق الحد (٪)','number',{hidden:true,nosheet:true}), F('load_confirm_by','مين أكّد الزيادة','text',{hidden:true,nosheet:true}), F('load_confirm_at','وقت تأكيد الزيادة','text',{hidden:true,nosheet:true}), F('from_lat','خط عرض التحميل','number'), F('from_lng','خط طول التحميل','number'), F('to_lat','خط عرض التسليم','number'), F('to_lng','خط طول التسليم','number'), F('from_desc','وصف مكان التحميل','text'), F('to_desc','وصف مكان التسليم','text'), F('distance_km','المسافة بين النقطتين (كم)','number'), F('distance_kind','نوع المسافة','text'), F('truck_desc','وصف الشاحنة (فرش/براد/…)','text'), F('temp_req','درجة الحرارة المطلوبة (النقل المبرد)','text'), F('ins_type','التأمين (insured / uninsured)','text'), F('installment_count','عدد الأقساط','int',{hint:'بيتطلب لما ميعاد السداد «آجل» — صفر أو فاضي غير كده.'}), F('installment_request','عدد الأقساط المطلوب من العميل (طلب مش قيمة نافذة)','number',{hidden:true,nosheet:true,hint:'بيتسجل من طلب العميل، والقيمة النافذة بتتحدد بعد موافقة الستاف.'}), F('installment_request_at','وقت طلب الأقساط','text',{hidden:true,nosheet:true}), F('pay_method','وسيلة السداد','text',{hint:'كاش / تحويل بنكي / إنستاباي / محفظة إيزي كاش / شيك — من قايمة الإعدادات.'}), F('pay_terms','ميعاد الدفع','text'), F('custody_amount','قيمة عهدة عند التحميل (ج.م)','money',{hint:'UI-127: بتتحدد من فورم التشغيل، مش من فورم العميل.'}), F('settle_amount','المبلغ المدفوع عند التفريغ (ج.م)','money',{hint:'UI-127: بتتحدد من فورم التشغيل، مش من فورم العميل.'}), F('pay_notes','ملاحظات الدفع','text',{hint:'UI-127: بتتحدد من فورم التشغيل، مش من فورم العميل.'}), F('advance_pct','نسبة المقدم (٪)','number'), F('credit_days','أيام الآجل','number'), F('credit_kind','نوع السداد للعميل (آجل / قسط)','select',{opts:['آجل','قسط'],hint:'بيتحدد من الستاف بس. مش بيظهر للعميل.'}), F('pay_due_date','ميعاد الصرف','date',{hint:'تاريخ الصرف المتفق عليه للآجل أو القسط.'}), F('cargo_value','القيمة المعلنة للبضاعة','number'), F('trailer_len','طول المقطورة (متر)','number'), F('pickup_from','نافذة التحميل — من (ساعة)','text',{hint:'HH:MM — مع «إلى» بيعملوا نافذة بدل لحظة واحدة.'}), F('pickup_to','نافذة التحميل — إلى (ساعة)','text',{hint:'HH:MM — لازم بعد «من».'}), F('client_ref','مرجع العميل / أمر الشراء','text',{hint:'≤60 حرف — مرجع العميل اللي بيربط الطلب بأنظمتهم.'}), F('deliver_by','آخر ميعاد تسليم','date',{reqNew:true,hint:'الميعاد المتفق عليه مع العميل — عليه بيتحسب مؤشر «تمت في الميعاد». إلزامي على أي عرض جديد، والعروض القديمة بتفضل زي ما هي.'}), F('notify_name','مُخطر إضافي — الاسم','text'), F('notify_phone','مُخطر إضافي — التليفون','text'), F('receiver_name','اسم المستلم','text',{group:'recv'}), F('receiver_phone','تليفون المستلم','text',{group:'recv'}), F('receiver_note','ملاحظة للمستلم','text',{group:'recv'}), F('weight_kg','وزن الطلب (كجم)','number'), F('pieces','عدد الطرود','number'), F('pallets','عدد الطبليات','number'), F('parcels','قايمة الطرود (تفصيل)','text',{hint:'JSON: [{desc,len,wid,hgt,qty,weight,price}] — بتيجي من التطبيق.'}), F('return_leg','الراجعة','text',{hint:'JSON: {from,to,cargo,tons,price} — بتيجي من التطبيق.'}), F('cargo_type_other','نوع البضاعة — «أخرى»','text',{hint:'بيتخزن بس لما النوع المختار «أخرى»، وبيتمسح لو النوع اتغيّر.'}), F('cargo_codes','أنواع البضاعة (أكواد)','text'), F('cargo_safety','متطلبات أمان البضاعة','text'), F('safety_tools','أدوات الأمان المطلوبة','text'), F('permit_req','تصريح الشاحنة مطلوب؟','text'), F('permit_type','نوع التصريح','text'), F('permit_no','رقم التصريح','text'), F('permit_exp','صلاحية التصريح','text'), F('permit_cargo_auth','تفويض الحمولة (تصريح)','text'), F('trip_days','مدة الرحلة المتوقعة (أيام)','number'), F('pricing_state','رد العميل على السعر','text'), F('counter_price','السعر اللي اقترحه العميل','money'), F('price_hint','سعر متوقع من العميل','money',{hint:'السعر اللي العميل كتبه وقت الطلب — يتحول لعرض أولي قابل للتعديل'}), F('country','الدولة (النقل الدولي)','text'), F('customs_port','المنفذ الجمركي (النقل الدولي)','text'), F('customs_bearer','مين يتحمل التخليص','select',{opts:['العميل','ديزل','حسب الاتفاق'],filter:'select',hint:'UJ-ORDER-04: يتحمل رسوم التخليص والتخزين في المنفذ. فاضي = حسب الاتفاق.'}), F('stops','نقاط الرحلة (متعدد)','text',{hidden:true,nosheet:true,hint:'JSON: [{seq,type:load|unload,place,date,notes}] — بحد أقصى 12 نقطة (2026-12-15)'}), F('container_no','رقم الحاوية','text',{hint:'MSKU1234567 — للنقل بالحاويات (2026-12-15)'}), F('container_type','نوع الحاوية','text',{hint:'20 قدم / 40 قدم / 40 HQ'}), F('container_weight','وزن الحاوية (كجم)','number',{hint:'بالكيلوجرام — بحد أقصى 45000'}), F('sales_quote','عرض السعر','text',{noform:true,nosheet:true}), F('cargo','نوع البضاعة','text'), F('tons','الحمولة المطلوبة (طن)','number'),
      F('trucks_needed','عدد الشاحنات المطلوبة','int',{def:1}), F('ops_owner','ماسك الطلب (أوبريشن)','text',{noform:true}),   // PH-OPSACCEPT
      F('weigh_tol','نسبة السماح في مطابقة كمية التحميل والتفريغ (كسر)','number',{reqNew:true,hint:'إجبارية على كل طلب: 0.003 = ٠٫٣٪ = ٩٠ كيلو على ٣٠ طن. العميل يعدّلها لحد ما النقلة تبدأ، وبعدها التعديل للتشغيل أو الإدارة بسبب مسجل.'}),
      F('calc','طريقة الحساب','select',{opts:CALCS,filter:'select',hint:'بالوزن أو بالعدد أو إيجار يومي أو شهري أو مبلغ مقطوع للنقلة. بتتحدد قبل التحميل، والكمية الفعلية بتتسجل وتتعتمد بعد التحميل.'}), F('exec_code','كود التنفيذ','text',{noform:true}), F('unit','وحدة الحساب','select',{opts:DEFAULT_LISTS.price_units,reqNew:true,hint:'مطلوب ومفيش قيمة افتراضية — لازم تختاره بنفسك.'}), F('cargo_l','حجم الشحنة (م3)','number',{hint:'مطلوب لما وحدة الحساب تكون م3 — الحجم بالمتر المكعب للشحنة الواحدة.'})   /* 2026-12-07: اتشال noform — كان بيخلي prepare يتجاهل الحقل، فالشروط الخاصة ما كانتش بتتحفظ من فورم العميل */, F('qty_plan','الكمية المتفق عليها للشاحنة (طن / عدد / أيام / شهور)','number',{hint:'الكمية المتوقعة قبل التحميل للشاحنة الواحدة. في الحساب بالوزن هي نفس الحمولة المطلوبة.'}), F('unit_price','سعر الوحدة للعميل (للطن / للعدد / لليوم / للشهر)','money',{fin:true,hint:'سعر العميل للشاحنة = سعر الوحدة × الكمية المتفق عليها. الفاتورة النهائية على الكمية الفعلية المعتمدة بعد التحميل.'}), C('calc_terms','بند طريقة الحساب','text'), F('bill_cycle','فوترة الإيجار','select',{opts:BILL_CYCLES,hint:'للإيجار اليومي والشهري فقط. (فاتورة كل شهر): كل شهر بيتفوتر لوحده للعميل والمورد من صفحة النقلة. الإيجار الشهري بيتفوتر كل شهر لو سيبتها فاضية.'}),
      F('price','سعر العميل للشاحنة','money',{fin:true}), F('price_reason','سبب تعديل السعر','text',{fin:true,nosheet:true,hint:'مطلوب مع كل تغيير في السعر. كل سعر بيتسجل في سجل التفاوض ولا يُمسح.'}), F('price_channel','وسيلة التواصل مع العميل','select',{opts:'contact_types',fin:true,nosheet:true}), C('total','إجمالي العرض','money',{fin:true}), C('price_rounds','جولات التفاوض','int',{fin:true}),
      F('quote_commission','عمولة ديزل على عروض الموردين %','pct',{fin:true,edit:MANAGERS,nosheet:true,hint:'اتركها فارغة لتُؤخذ النسبة العامة من الإعدادات. سعر العميل = سعر المورد + هذه العمولة.'}), F('market','منشور للموردين','text',{noform:true,nosheet:true,filter:'select'}), F('market_at','تاريخ النشر','text',{noform:true,nosheet:true,hidden:true}),
      F('currency','عملة حساب العميل','select',{opts:'currencies',fin:true,group:'cur',filter:'select',hint:CUR_HINT}), F('s_currency','عملة حساب المورد','select',{opts:'currencies',fin:true,group:'cur',see:['operations'],not:['sales'],hint:'اتركها فارغة إن كان المورد يُحاسب بالجنيه. وقد تختلف عن عملة العميل، وحينها لا تُحسب ربحية النقلة (لا تحويل بين العملات).'}), F('comm_currency','عملة العمولة','select',{opts:'currencies',fin:true,group:'cur',hint:'اتركها فارغة إن كانت العمولة بعملة حساب العميل نفسها. وإن اختلفت: تُكتب العمولة مبلغًا (وليس نسبة) ولها حساب بعملتها.'}),
      F('deal','نوع الشغلانة','select',{opts:DEALS,filter:'select',hint:'مباشر: الشركة بتموّل النقلة وتحتاج رأس مال تشغيلي. باطن: العميل بيموّل ولينا عمولة فقط. لو سيبتها فاضية بتتاخد من نوع العميل.'}),
      C('exp_cost','تكلفة المورد المتوقعة للشاحنة','money',{fin:true,not:['sales'],group:'exp'}), C('exp_src','مصدر التكلفة المتوقعة','text',{fin:true,not:['sales'],group:'exp'}), C('exp_profit','الربح المتوقع للشاحنة','money',{fin:true,not:['sales'],group:'exp'}), C('exp_pct','نسبة الربح المتوقعة','pct',{fin:true,not:['sales'],group:'exp'}), C('exp_capital','رأس المال التشغيلي المطلوب','money',{fin:true,not:['sales'],group:'exp'}),
      F('det_on','العطلة تتحسب في','select',{opts:DET_PLACES,group:'det',hint:'سيبها فاضية لو العرض من غير بند عطلات.'}), F('det_free_load','أيام السماح في التحميل','number',{group:'det'}), F('det_free_unload','أيام السماح في التعتيق','number',{group:'det'}),
      F('special_terms','شروط خاصة على الطلب','textarea',{group:'more'}), F('price_basis','أساس السعر (شامل / غير شامل)','select',{opts:['شامل','غير شامل'],group:'more',hint:'بيتطبع على عرض السعر.'}), F('excl_items','بنود غير شاملة','text',{group:'more',hint:'البنود اللي مش داخلة في السعر لما «أساس السعر» غير شامل — مصاريف الطريق · رسوم المحروقات · تحميل · تفريغ · تصاريح · غرامات.'}), F('unload_papers','أوراق التفريغ (ورق / واتساب وتوقيع إلكتروني)','select',{opts:require('./poldeliv').VALUES,group:'more'})   /* UJ-POLDELIV-VOCAB: القايمة من poldeliv نفسه — كانت المفردات القديمة فالفاليديتور كان بيرفض القيمة اللي canon بيكتبها */, F('unload_papers_addr','عنوان إرسال أوراق التفريغ','text',{group:'more',noform:true}), F('unload_papers_cost','تكلفة إرسال أوراق التفريغ (على مدير الشاحنة)','money',{fin:true,group:'more',noform:true}),       F('det_rate','سعر يوم العطلة للعميل','money',{fin:true,group:'det',hint:'للشاحنة الواحدة عن كل يوم بعد أيام السماح.'}), F('det_bearer','مين يتحمل العطلة','select',{opts:['العميل','الشركة'],group:'det',hint:'تُطبع على عرض السعر. واتركها فارغة إن لم تُحدد بعد.'}), F('det_rate_s','سعر يوم العطلة للمورد','money',{fin:true,group:'det',edit:MANAGERS,see:['operations'],not:['sales'],hint:'بيتاخد على النقلة أول ما تتفتح، وبيظهر للمورد في طلب عرض السعر.'}), C('det_terms','بند العطلات','text',{group:'det'}),
      F('det_free_load_s','سماح المورد في التحميل (أيام)','number',{group:'det',edit:MANAGERS,not:['sales'],hint:'سيبها فاضية لو نفس سماح العميل.'}), F('det_free_unload_s','سماح المورد في التعتيق (أيام)','number',{group:'det',edit:MANAGERS,not:['sales'],hint:'سيبها فاضية لو نفس سماح العميل.'}), C('det_terms_s','بند العطلات للمورد','text',{group:'det',not:['sales']}),
      F('has_custody','هل توجد عهدة قبل التحرك؟','select',{opts:'yes_no',def:'لا'}), F('custody_hint','قيمة العهدة المعلنة','money',{fin:true}), F('need_waybill','هل يحتاج العميل استلام البوليصة؟','select',{opts:'yes_no',def:'لا'}),
      F('status','حالة العرض','select',{opts:'offer_status',def:'جديد',filter:'select',req:true}), F('reason','سبب الرفض / الإلغاء','text'), C('ops_count','عمليات منفذة','int'), C('idle_days','أيام بلا حركة','int'), C('flag','تنبيه','text',{badBad:true}), F('notes','ملاحظات','textarea'), ...approvalFields(null) ],
    groups:{ exp:'الربح المتوقع', det:'العطلات', cur:'العملة (لو الحساب بغير الجنيه)' }, hiddenGroups:['det','cur'],
    badge_status:{ 'جديد':G.grey,'قيد التسعير':G.warn,'مرسل للعميل':G.info,'تفاوض':G.bad,'تم الاتفاق':G.ok,'مرفوض':'#E7A6A6','ملغي':'#BFBFBF' } },

  operations: { title:'العمليات المنفذة', prefix:null, approvable:true, read:['admin','executive','sales','operations','accountant','reviewer'], create:['admin','executive','operations'], update:['admin','executive','sales','operations','accountant'], editDefault:['admin','executive','sales','operations'], del:[], defaultSort:'-start_date',
    fields:[
      F('from_place_id','مكان التحميل','ref',{ref:'places',reqNew:true,edit:['admin','executive','operations','sales','ops_mgr'],hint:'مطلوب على النقلة الجديدة — المكان يحدد المسافة والسعر. والنقلات القديمة لن تتوقف.'}), F('to_place_id','مكان التنزيل','ref',{ref:'places',reqNew:true,edit:['admin','executive','operations','sales','ops_mgr'],hint:'مطلوب على النقلة الجديدة — المكان بيحدد المسافة والسعر.'}),   // h49
      
      F('project','المشروع','ref',{ref:'projects',hint:'اختياري — يربط النقلة بمشروع. النقلات القديمة بتفضل من غير مشروع.'}),       F('code','كود العملية','text',{auto:true,w:130}), F('offer','كود العرض','ref',{ref:'offers',lockAfterCreate:true,edit:['admin','executive','sales','operations'],hint:'اختياري: النقلة المستوردة أو اليدوية ممكن تبقى من غير عرض.'}), C('client','كود العميل','text'), C('client_name','اسم العميل','text',{filter:'select'}), C('client_type','نوع العميل','text'),
      C('sales_emp_name','موظف السيلز','text',{filter:'select'}), C('from_place','مكان التحميل','text'), C('to_place','مكان التفريغ','text'),
      F('start_date','تاريخ بدء التشغيل','date',{req:true,def:'today',edit:['admin','executive','sales','operations']}),
      F('cancel_fee','رسوم الإلغاء (تُحددها الإدارة)','money',{edit:['admin','executive'],hint:'تتحدد بعد تحرك الشاحنة بس. سيبها فاضية لحد ما القيمة تتحدد.'}), C('cancel_fee_basis','أساس رسوم الإلغاء','text',{nosheet:true}), C('cancel_fee_state','حالة رسوم الإلغاء','text'),
      F('distance_km','المسافة (كم)','number',{edit:['admin','executive','operations','sales'],hint:'مسافة الرحلة بالكيلومتر — بتدخل في معادلة السعر.'}), F('trip_hours','مدة الرحلة (ساعة)','number',{edit:['admin','executive','operations','sales'],hint:'الوقت الفعلي بالساعات — بتدخل في معادلة السعر.'}),
      C('calc_price','السعر بالمعادلة (مسافة × وقت × نوع × معامل)','money',{fin:true}), C('calc_price_formula','تفصيل المعادلة','text',{nosheet:true}),
      F('driver','السائق','ref',{ref:'drivers',reqNew:true,edit:['admin','executive','operations'],hint:'السائق سجل مستقل ومش تابع لمورد: يطلع مع أي شاحنة.'}),
      F('price_mode','وضع السعر على النقلة','select',{opts:'price_modes',def:'سعر مسند',hint:'سعر مسند: التشغيل كتب السعر المسند للمورد والنقلة تبدأ فورًا (الافتراضي). بانتظار موافقة المورد على السعر: النقلة واقفة لحد ما المورد يوافق على السعر.'}), C('driver_name','اسم السائق','text'),
      F('truck','الشاحنة','ref',{ref:'trucks',reqNew:true,edit:['admin','executive','operations'],hint:'المقطورة المربوطة بالقاطرة بتنزل على النقلة لوحدها.'}), F('km_loaded','كيلومترات محمّلة','number',{group:'more',hint:'اختياري: المسافة بالكيلومتر والعربية محمّلة. بتدخل في نسبة الكيلومتر الفاضي وتكلفة الطن-كيلومتر.'}), F('km_empty','كيلومترات فاضية','number',{group:'more',hint:'اختياري: المسافة التي قطعتها العربية فارغة قبل التحميل.'}), C('assigned_at','وقت إسناد العربية','text',{noform:true,hidden:true}), C('assigned_by','مين أسند العربية','text',{noform:true,hidden:true}), C('plate','لوحة الرأس','text'), C('supplier','كود المورد','text'), C('supplier_name','اسم المورد','text',{filter:'select'}),
      C('ops_emp_name','موظف الأوبريشن','text',{filter:'select'}),
      F('broker','البروكر (إن وجد)','ref',{ref:'parties',refTypes:['بروكر'],edit:['admin','executive','operations','sales']}), F('calc','طريقة حساب العميل','select',{opts:CALCS,filter:'select',edit:DET_TERMS,hint:'بتتاخد من العرض وقت فتح النقلة. التصحيح للإدارة والحسابات.'}), F('qty_plan','الكمية المتفق عليها قبل التحميل','number',{edit:DET_TERMS,hint:'بتتاخد من العرض. الحساب تقديري بيها لحد ما الكمية الفعلية تتعتمد.'}),
      F('tons','الوزن / العدد الفعلي بعد التحميل','number',{edit:['admin','executive','operations','sales','accountant'],hint:'الكمية الفعلية بعد التحميل (طن / عدد / أيام / شهور حسب طريقة الحساب). بتتسجل وتتعتمد قبل ما تدخل الفاتورة. في النقلات القديمة من غير طريقة حساب: النولون يُضرب في الوزن أو العدد، واتركه فارغاً لو النولون مبلغ مقطوع.'}),
      C('qty','الكمية المحتسبة في الحساب','number'), C('qty_status','حالة الكمية الفعلية','text',Object.assign({filter:'select'},badge({[QTY_NONE]:G.grey,[QTY_WAIT]:G.warn,[QTY_OK]:G.ok,[QTY_NO]:G.bad}))), C('calc_terms','بند طريقة الحساب','text'),
      F('bill_cycle','فوترة الإيجار','select',{opts:BILL_CYCLES,edit:DET_TERMS,hint:'بتتاخد من العرض وقت فتح النقلة. (فاتورة كل شهر): حساب النقلة = مجموع فواتير الإيجار المعتمدة.'}), C('rent_billed','المفوتر من الإيجار (شهور / أيام)','number'), C('rent_status','فواتير الإيجار','text',Object.assign({filter:'select'},badge({[RENT_DUE]:G.bad,[RENT_WAIT]:G.warn,[RENT_OK]:G.ok,[RENT_NONE]:G.grey}))), C('rent_until','مفوتر حتى','date'),
      F('s_calc','طريقة حساب المورد','select',{opts:[CALC_LUMP],edit:DET_TERMS,hint:'سيبها فاضية لو المورد بيتحاسب بنفس طريقة العميل (نولونه × نفس الكمية). اختار (بالنقلة) لو المورد واخد مبلغ مقطوع والعميل بيتحاسب بالكمية.'}),
      F('qty_review','مراجعة الكمية','text',{noform:true,hidden:true}), F('qty_by','سجّل الكمية الفعلية','text',{noform:true,nosheet:true}), F('qty_at','تاريخ تسجيل الكمية','text',{noform:true,hidden:true}), F('qty_review_by','قرار الكمية من','text',{noform:true,nosheet:true}), F('qty_review_at','تاريخ قرار الكمية','text',{noform:true,hidden:true}), F('qty_review_note','سبب رفض الكمية','text',{noform:true,nosheet:true}),
      C('weigh_state','مطابقة كمية التحميل والتفريغ','text',{filter:'select'}), F('weigh_tol','نسبة السماح في مطابقة الكميات (كسر)','number',{group:'docs',edit:['operations','accountant','admin','executive'],hint:'0.003 = ٠٫٣٪ = ٩٠ كيلو على ٣٠ طن. بتتنسخ من طلب العميل، وتعديلها بعد بدء النقلة للتشغيل أو الإدارة بسبب مسجل.'}), C('weigh_client','تأكيد العميل على الكميات','text',{filter:'select'}), F('weigh_client_at','وقت تأكيد العميل','text',{noform:true,hidden:true}), F('weigh_client_by','أكّد الكميات','text',{noform:true,nosheet:true}), F('weigh_client_note','ملاحظة العميل على الكميات','text',{noform:true,nosheet:true}), C('weigh_ops','قرار التشغيل على فرق الكميات','text',{filter:'select'}), F('weigh_ops_at','وقت قرار التشغيل','text',{noform:true,hidden:true}), F('weigh_ops_by','قرر فرق الكميات','text',{noform:true,nosheet:true}), F('weigh_ops_note','سبب قرار التشغيل','text',{noform:true,nosheet:true}), F('weigh_requested_at','وقت طلب تأكيد العميل','text',{noform:true}), F('weigh_auto_at','وقت القفل التلقائي','text',{noform:true,hidden:true}), F('weigh_skip','استثناء من مطابقة الميزان (السبب)','text',{noform:true,nosheet:true}), F('weigh_skip_at','وقت الاستثناء','text',{noform:true,hidden:true}), F('weigh_skip_by','علّم الاستثناء','text',{noform:true,nosheet:true}), F('weigh_verify_open','طلب تحقق من الوزن مفتوح','number',{noform:true,hidden:true}), F('weigh_on','مطابقة الميزان مفعّلة على النقلة','number',{noform:true,hidden:true}), F('weigh_on_at','وقت تفعيل المطابقة','text',{noform:true,hidden:true}), F('weigh_on_by','فعّل المطابقة','text',{noform:true,nosheet:true}), F('weigh_on_note','سبب تفعيل/إلغاء المطابقة','text',{noform:true,nosheet:true}),
      F('client_bol_no','رقم بوليصة العميل (اختياري)','text',{group:'docs',edit:['admin','executive','operations','ops_mgr'],hint:'اختياري — مبيوقفش الإصدار ولا الطباعة. يتكتب لما العميل يكون عنده بوليصة بتاعته، وبيطلع مطبوع على البوليصة.'}), F('cargo','الصنف','text',{edit:['admin','executive','operations','sales']}), F('trailer_code','المقطورة','ref',{ref:'trailers',group:'docs',edit:['admin','executive','operations'],hint:'بتتاخد من القاطرة وقت إنشاء الرحلة. غيّرها لو الرحلة اشتغلت بمقطورة تانية.'}), C('trailer','رقم المقطورة','text',{group:'docs'}), F('company_permit','رقم إذن الشركة','text',{group:'docs',edit:['admin','executive','operations','sales','accountant']}), F('contractor_permit','رقم إذن المقاول','text',{group:'docs',edit:['admin','executive','operations','sales','accountant']}),
      // ---- حساب العميل: الإجمالي = الوزن × النولون + بياتات + رسوم طريق + عمولة (للمقاول والمكتب فقط: مبلغ أو نسبة من النولون. الشركة عمولتها داخل النولون)، والقيمة النهائية = الإجمالي + الضريبة − (عهدة + خصم مكتب + عجز) ----
      F('c_cur','عملة حساب العميل','select',Object.assign({},CL,{opts:'currencies',filter:'select',hint:'بتتاخد من العرض وقت فتح النقلة. ما بتتغيرش بعد ما يتسجل على النقلة دفعات.'})), F('k_cur','عملة العمولة','select',Object.assign({},CL,{opts:'currencies',hint:'اتركها فارغة إن كانت العمولة بعملة حساب العميل نفسها. وإن اختلفت: العمولة مبلغ (وليس نسبة) ولها حساب بعملتها.'})),
      F('c_rate','نولون العميل للوحدة','money',Object.assign({},CL,{not:['executive'],hint:'الريت النهائي للعميل. لو على النقلة قسط تأمين بضاعة، القسط بيتخصم من الريت قبل التوزيع — يعني الوعاء اللي بتاخده العربية والوكيل أقل من الرقم اللي بتكتبه هنا.'})), F('assigned_at','تاريخ إسناد العربية','text',{noform:true}), F('assigned_by','الذي أسند العربية','text',{noform:true}), F('assigned_source','مصدر تاريخ الإسناد','text',{noform:true}), F('is_test','صف اختبار','text',{noform:true}), F('agreed_price','السعر المتفق عليه','money',CL), F('agreed_reason','سبب فرق السعر','select',{opts:'gap_reasons'}), F('agreed_note','ملاحظة على الفرق','text'), F('c_overnight','بياتات العميل','money',CL), F('c_det_rate','سعر يوم العطلة للعميل','money',CL), C('c_det','عطلات العميل (المعتمدة)','money',{fin:true,group:'cl'}), F('c_road','رسوم طريق للعميل','money',CL),
        // CLIENT-PRICE-COMPONENTS (٢٨ ديسمبر ٢٠٢٦): أربع مكوّنات بمتحمّل — القيمة والمتحمّل جنبها
F('loading_fee','مصاريف تحميل','money',Object.assign({},CL,{cur:'c_cur'})), F('loading_fee_bearer','على مين — مصاريف التحميل','select',{opts:'component_bearers'}),
        F('unloading_fee','مصاريف تفريغ','money',Object.assign({},CL,{cur:'c_cur'})), F('unloading_fee_bearer','على مين — مصاريف التفريغ','select',{opts:'component_bearers'}),
        F('loading_detention','عطلة تحميل','money',Object.assign({},CL,{cur:'c_cur'})), F('loading_detention_bearer','على مين — عطلة التحميل','select',{opts:'component_bearers'}),
        F('unloading_detention','عطلة تفريغ','money',Object.assign({},CL,{cur:'c_cur'})), F('unloading_detention_bearer','على مين — عطلة التفريغ','select',{opts:'component_bearers'}), F('c_div','فرق التحويلة للعميل (WP-09)','money',CL), F('c_div_approved','موافقة العميل على فرق التحويلة','select',Object.assign({},CL,{opts:'yes_no',hint:'قرار محمد ٢٨ ديسمبر: فرق التحويلة مايدخلش سعر العميل غير لما العميل يوافق على السعر الجديد.'})), F('commission','عمولة ديزل — مبلغ (للمقاول والمكتب والفرد)','money',Object.assign({},CL,{hint:'للعميل المقاول أو المكتب أو الفرد. وعمولة الشركة من ضمن النولون. اكتب مبلغًا هنا أو نسبة في الخانة التالية، وليس الاثنين.'})), F('commission_pct','عمولة ديزل — نسبة من النولون % (للمقاول والمكتب والفرد)','pct',Object.assign({},CL,{hint:'النسبة بتتحسب على (الوزن × نولون العميل).'})), C('commission_amt','قيمة العمولة','money',{fin:true,group:'cl'}),
F('driver_wage','أجرة السواق (يكتبها المالك)','money',Object.assign({},CL,{hint:'المالك بيكتب أجرة السواق بنفسه. لو فاضية بتتحسب ١٥٪ من نولون المالك. ديزل مش طرف في الفلوس دي — مابتغيّرش سعر العميل ولا نصيب ديزل.'})), F('loading_fee','مصاريف تحميل','money',CL), F('loading_fee_bearer','على مين — مصاريف التحميل','select',{opts:'component_bearers'}),
      C('client_price','الإجمالي للعميل','money',{fin:true}), F('c_class','تصنيف العميل في النقلة','select',{opts:'tax_classes',fin:true,group:'cl',edit:MONEY,hint:'يُؤخذ من تصنيف العميل وقت إنشاء النقلة، وتغيير تصنيف العميل بعد ذلك لا يغيّره. والحسابات تقدر تصحّحه هنا.'}), F('c_vat_rate','نسبة الضريبة للنقلة %','pct',{fin:true,group:'cl',edit:MONEY,hint:'تُؤخذ من الإعدادات وقت إنشاء النقلة، وتغيير الإعدادات بعد ذلك لا يغيّرها.'}), F('c_vat','ضريبة القيمة المضافة على الفاتورة (بتأكيد الحسابات)','select',{opts:'yes_no',fin:true,group:'cl',edit:MONEY,hint:'الأسعار دائمًا قبل الضريبة. والضريبة اختيارية لكل العملاء: (نعم) = الحسابات أكدت إضافتها بعد الفاتورة النهائية، وتُحسب على إجمالي الفاتورة وتدخل كشف العميل وحساب الضريبة. والفارغ = لم تتأكد بعد وليست داخلة في أي حساب.'}), C('c_vat_amt','قيمة الضريبة','money',{fin:true,group:'cl'}), C('vat_status','حالة الضريبة','text',Object.assign({fin:true,filter:'select'},badge({[VAT_YES]:G.ok,[VAT_NO]:G.grey,[VAT_OPEN]:G.warn}))), F('c_vat_by','أكّد الضريبة','text',{noform:true,nosheet:true,fin:true,group:'cl'}), F('c_vat_at','تاريخ تأكيد الضريبة','date',{noform:true,fin:true,group:'cl'}),
      C('c_custody','عهدة العميل (من سجل العُهد)','money',{fin:true,group:'cl'}), F('c_office','خصم مكتب للعميل','money',CL), C('c_short','عجز العميل (المعتمد)','money',{fin:true,group:'cl'}),
      F('s_vat','ضريبة فاتورة المورد (بتأكيد الحسابات)','select',{opts:'yes_no',fin:true,group:'sp',edit:MONEY,hint:'فاتورة المورد (نصيب العربية + الوكيل) بضريبة؟ (نعم) = تُحسب ضريبة مدخلات وتُخصم من المستحق للمصلحة. الفارغ = لم تتأكد بعد ولا تدخل الحساب.'}), C('s_vat_amt','ضريبة فاتورة المورد','money',{fin:true,group:'sp'}), F('ins_company','شركة التأمين (تأمين بضاعة)','text',{fin:true,group:'cl',edit:MONEY}), F('ins_price','تأمين بضاعة: مُحاسب على العميل (سعر البيع)','money',CL), F('ins_cost','تأمين بضاعة: مستحق لشركة التأمين (تكلفة الشراء)','money',CL), C('ins_margin','ربح خدمة التأمين (البيع - الشراء)','money',{fin:true,group:'cl'}),
      // ---- حساب المورد: الإجمالي = الوزن × النولون + بياتات + رسوم طريق + إكرامية، والقيمة النهائية = الإجمالي − (عهدة + خصم مكتب + عجز) ----
      F('s_cur','عملة حساب المورد','select',Object.assign({},SPV,{opts:'currencies',filter:'select',hint:'تُؤخذ من العرض وقت فتح النقلة. وإن اختلفت عن عملة العميل: لا تُحسب ربحية النقلة (لا تحويل بين العملات).'})),
      F('s_rate','نولون المورد للوحدة','money',Object.assign({}, SPV, { hint: 'بيحدده المدير المالي' })), F('s_overnight','بياتات المورد','money',SPV), F('s_det_rate','سعر يوم العطلة للمورد','money',SPV), C('s_det','عطلات المورد (المعتمدة)','money',{fin:true,group:'sp',see:['operations']}), F('s_road','رسوم طريق للمورد','money',SPV), F('s_div','فرق التحويلة للمورد (WP-09)','money',Object.assign({},SPV)), F('s_tip','إكرامية السواق (محصّلة من العميل)','money',SPV),
      C('supplier_price','الإجمالي للمورد','money',{fin:true,see:['operations']}), C('s_custody','عهدة المورد (من سجل العُهد)','money',{fin:true,group:'sp'}), F('s_office','خصم مكتب للمورد','money',SP), C('s_short','عجز المورد (المعتمد)','money',{fin:true,group:'sp'}),
      // ---- العطلات: الشروط من العرض، والأيام يسجلها الأوبريشن ويعتمدها مدير التشغيل (POST operations/<code>/detention) ----
      F('det_on','العطلة تتحسب في','select',{opts:DET_PLACES,group:'det',edit:DET_TERMS}), F('det_kind','نوع العربية للعطلة (تعديل يدوي)','select',{opts:DET_KINDS,group:'det',edit:DET_TERMS,hint:'سيبها فاضية: النوع بيتاخد من سجل الشاحنة. التعديل اليدوي محتاج سبب.'}), F('det_kind_reason','سبب تعديل نوع العربية يدوي','text',{group:'det',edit:DET_TERMS,nosheet:true}), C('det_kind_eff','نوع العربية المحتسب في العطلة','text',{group:'det'}), C('det_kind_src','مصدر نوع العربية','text',{group:'det'}), C('det_missing','ناقص في العطلة','text',{group:'det'}), F('det_free_load','أيام السماح في التحميل','number',{group:'det',edit:DET_TERMS,hint:'للعطلة بالأيام بس. العطلة بالساعات سماحها من إعدادات العطلة بالساعات.'}), F('det_free_unload','أيام السماح في التعتيق','number',{group:'det',edit:DET_TERMS,hint:'للعطلة بالأيام بس. العطلة بالساعات سماحها من إعدادات العطلة بالساعات.'}), F('det_free_load_s','سماح المورد في التحميل (أيام)','number',{group:'det',edit:DET_TERMS}), F('det_free_unload_s','سماح المورد في التعتيق (أيام)','number',{group:'det',edit:DET_TERMS}),
      F('det_load_days','أيام الانتظار في التحميل','number',{noform:true,group:'det'}), F('det_unload_days','أيام الانتظار في التعتيق','number',{noform:true,group:'det'}), F('det_load_hours','ساعات الانتظار في التحميل','number',{noform:true,group:'det'}), F('det_unload_hours','ساعات الانتظار في التعتيق','number',{noform:true,group:'det'}), C('det_nights','بياتات العطلة المحتسبة','number',{group:'det'}), F('det_hours_amt','عطلة العربية بالساعات وقت الاعتماد','money',{noform:true,group:'det'}), F('det_hours_c_amt','عطلة العميل بالساعات وقت الاعتماد','money',{noform:true,group:'det'}), F('det_hours_nights','بياتات العطلة وقت الاعتماد','number',{noform:true,group:'det'}), F('det_hours_cfg','أسعار العطلة بالساعات وقت الاعتماد','text',{noform:true,nosheet:true,group:'det'}), F('det_hours_s_cur','عملة عطلة العربية وقت الاعتماد','text',{noform:true,group:'det'}), F('det_hours_c_cur','عملة عطلة العميل وقت الاعتماد','text',{noform:true,group:'det'}), C('det_amount_c','عطلة العميل المقترحة','money',{group:'det'}), C('det_amount_s','عطلة العربية المقترحة','money',{group:'det'}), F('det_client','موافقة العميل على العطلة','text',{noform:true,group:'det'}), F('det_client_by','وافق/رفض من طرف العميل','text',{noform:true,group:'det'}), F('det_client_at','وقت قرار العميل','text',{noform:true,group:'det'}), F('det_client_note','سبب رفض العميل','text',{noform:true,nosheet:true,group:'det'}), C('det_terms','بند العطلات','text',{group:'det'}), C('det_terms_s','بند العطلات للمورد','text',{group:'det'}), C('det_days','أيام العطلة المحتسبة للعميل','number',{group:'det'}), C('det_days_s','أيام العطلة المحتسبة للمورد','number',{group:'det'}),
      C('det_status','حالة العطلة','text',Object.assign({group:'det',filter:'select'},badge({[DET_WAIT]:G.warn,[DET_OK]:G.ok,[DET_NO]:G.bad}))), F('det_note','ملاحظات العطلة','text',{noform:true,nosheet:true,group:'det'}),
      F('det_review','مراجعة العطلة','text',{noform:true,hidden:true}), F('det_by','سجّل العطلة','text',{noform:true,nosheet:true,group:'det'}), F('det_at','تاريخ تسجيل العطلة','text',{noform:true,hidden:true}), F('det_review_by','قرار العطلة من','text',{noform:true,nosheet:true,group:'det'}), F('det_review_at','تاريخ قرار العطلة','text',{noform:true,hidden:true}), F('det_review_note','سبب رفض العطلة','text',{noform:true,nosheet:true,group:'det'}),
      F('other_costs','مصاريف أخرى على الشركة','money',{fin:true,edit:MONEY}),
      C('deal','نوع الشغلانة','text',{filter:'select'}), C('capital','رأس المال التشغيلي للنقلة','money',{fin:true}), C('margin','ربحية النقلة','money',{fin:true}), C('margin_pct','نسبة الربحية (من إجمالي المورد)','pct',{fin:true}),
      F('status','حالة العملية','select',{opts:'op_status',def:'جاري التنفيذ',filter:'select',edit:['admin','executive','operations','accountant'],hint:'بدء الرحلة: السائق من تطبيقه أو مدير النظام. التسليم والقفل: السائق أو الحسابات. الإلغاء: الإدارة.'}), F('delivery_date','تاريخ التسليم','date',{edit:['admin','accountant']}),
      F('client_ok','موافقة العميل على السيارة','select',{opts:['بانتظار موافقة العميل','موافق','مرفوض'],noform:true,filter:'select',badge:{'بانتظار موافقة العميل':'#FFE699','موافق':'#C6EFCE','مرفوض':'#F8CBAD'}}), F('client_ok_at','تاريخ رد العميل','text',{noform:true,nosheet:true}), F('client_ok_note','سبب رفض العميل','text',{noform:true,nosheet:true}), C('client_ok_by','رد العميل سجّله','text',{noform:true,nosheet:true}), C('owner_ok','موافقة المالك على السعر','text',{noform:true,filter:'select',badge:{'نعم':G.ok,'لا':G.bad}}), C('driver_ok','قبول السائق للرحلة','text',{noform:true,filter:'select',badge:{'نعم':G.ok,'لا':G.bad}}), F('settle_client_ok','موافقة العميل على التسوية','select',{opts:['موافق','مرفوض'],noform:true,filter:'select',badge:{'موافق':'#C6EFCE','مرفوض':'#F8CBAD'}}), F('settle_client_at','تاريخ موافقة التسوية','text',{noform:true,nosheet:true}), F('settle_client_by','سجلها','text',{noform:true,nosheet:true}),
      F('on_time','تمت في الميعاد؟','select',{opts:'yes_no',edit:['admin','executive','operations','accountant']}), F('issue','مشكلة تشغيلية','text',{edit:['admin','executive','operations','accountant']}), F('cancel_reason','سبب الإلغاء','text',{edit:['admin','executive'],hint:'مطلوب عند تغيير الحالة إلى ملغاة. العملية لا تُحذف.'}),
      C('kinv','العمولة بعملتها (حساب منفصل)','money',{fin:true,group:'cl'}), C('kamt','المدفوع من العمولة','money',{fin:true,group:'cl'}), C('krem','المتبقي من العمولة','money',{fin:true,group:'cl'}),
      C('cinv','القيمة النهائية للعميل','money',{fin:true}), C('camt','دفعات العميل','money',{fin:true}), C('crem','المتبقي على العميل','money',{fin:true}), C('cst','حالة التحصيل','text',Object.assign({fin:true,filter:'select'},badge({'لم يُسعَّر':G.grey,'غير مستحق':G.grey,'لم يُحصّل':G.bad,'محصّل جزئياً':G.warn,'محصّل بالكامل':G.ok}))),
      C('sinv','القيمة النهائية للمورد','money',{fin:true}), C('s_payable','المعتمد للصرف للمورد','money',{fin:true}), C('samt','دفعات المورد','money',{fin:true}), C('srem','المتبقي للمورد','money',{fin:true}), C('sst','حالة سداد المورد','text',Object.assign({fin:true,filter:'select'},badge({'لم يُسعَّر':G.grey,'غير مستحق':G.grey,'تحت التسوية':G.info,'دفعة مقدمة (تحت التسوية)':G.warn,'لم يُسدد':G.bad,'مسدد جزئياً':G.warn,'مسدد بالكامل':G.ok}))),
      // استحقاق المورد: بعد التسليم + إثبات التسليم + اعتماد التسوية من الحسابات
      C('pod','إثبات التسليم','text'), C('settle_status','استحقاق المورد','text',Object.assign({filter:'select'},badge({'غير مستحق بعد':G.grey,'ناقص نولون المورد':G.warn,'ناقص إثبات التسليم':G.bad,'ناقص اعتماد الكمية':G.bad,'ناقص البوليصة':G.bad,'ناقص حساب مالك معتمد':G.bad,'ناقص موافقة العميل':G.bad,'جاهز للتسوية':G.warn,'معتمد للصرف':G.ok,'فواتير إيجار دورية':G.info}))),
      F('settled','معتمد للصرف','text',{noform:true,hidden:true}), F('settled_by','اعتمد التسوية','text',{noform:true,nosheet:true}), F('settled_at','تاريخ اعتماد التسوية','date',{noform:true,nosheet:true}),
      // الاعتماد الآجل للتحصيل (PH-07-F10): يسمح بالقفل المالي قبل تحصيل كامل، بسبب وتاريخ ومعتمد، وكل اعتماد يُسجل في التدقيق
      F('defer_reason','سبب الاعتماد الآجل للتحصيل','text',{fin:true,edit:['admin'],hint:'الاعتماد الآجل بإيد مدير النظام فقط. مطلوب مع تاريخ الاعتماد الآجل لو القفل المالي قبل تحصيل كامل من العميل.'}),
      F('defer_at','تاريخ الاعتماد الآجل','date',{fin:true,edit:['admin']}),
      F('defer_by','اعتمد الاعتماد الآجل','text',{fin:true,noform:true,nosheet:true}),
      // الأجل على تسوية المورد (PH-07-F10): التسوية ممكن تكون بأجل عادي، فيسمح بالقفل المالي قبل اعتمادها بسبب وتاريخ ومعتمد
      F('spay_defer_reason','سبب الأجل على تسوية المورد','text',{fin:true,edit:['admin'],hint:'التسوية ممكن تكون بأجل عادي. لو القفل المالي قبل اعتماد تسوية المورد، يسجّل مدير النظام الأجل (سبب + تاريخ) هنا.'}),
      F('spay_defer_at','تاريخ الأجل على تسوية المورد','date',{fin:true,edit:['admin']}),
      F('spay_defer_by','اعتمد الأجل على التسوية','text',{fin:true,noform:true,nosheet:true}),
      F('has_custody','هل توجد عهدة قبل التحرك؟','select',{opts:'yes_no',def:'لا',group:'docs'}), F('custody_hint','قيمة العهدة المعلنة','money',{fin:true,group:'docs'}), F('custody_confirms','تأكيدات السائق للعهدة','textarea',{noform:true,nosheet:true,group:'docs'}),
      F('need_waybill','هل يحتاج العميل استلام البوليصة؟','select',{opts:'yes_no',def:'لا',group:'docs'}), F('paper_waybill_status','حالة البوليصة الورقية للعميل','select',{opts:['غير مطلوبة','مطلوبة','مع السائق','تم تسليمها للعميل'],def:'غير مطلوبة',filter:'select',group:'docs',edit:['admin','executive','operations','sales']}), C('waybill_status','حالة البوليصة الإلكترونية','text',Object.assign({filter:'select'},badge({'صادرة وسارية':G.ok,'مش صادرة':G.bad,'ملغاة':G.grey}))),
      F('load_weight','وزن التحميل (طن)','number',{group:'docs',edit:['admin','executive','operations','accountant']}), F('unload_weight','وزن التفريغ (طن)','number',{group:'docs',edit:['admin','executive','operations','accountant']}), C('weight_diff','فرق الوزن (العجز)','number',{group:'docs'}),
      C('cash','الربح النقدي (محصّل − مسدد − مصاريف)','money',{fin:true}), C('flag','تنبيه','text',{badBad:true}), F('notes','ملاحظات','textarea'),
      // لقطة لمورد وملاك الشاحنة وقت فتح العملية (داخلية): تغيير مورد الشاحنة لاحقاً لا ينقل العمليات القديمة للمورد الجديد
      F('supplier_snap','مورد الشاحنة وقت التنفيذ','text',{noform:true,hidden:true}), F('owner1_snap','المالك 1 وقت التنفيذ','text',{noform:true,hidden:true}), F('owner2_snap','المالك 2 وقت التنفيذ','text',{noform:true,hidden:true}), ...approvalFields(null) ],
    groups:{ cl:'تفاصيل حساب العميل', sp:'تفاصيل حساب المورد', det:'العطلات', docs:'الأذون والمقطورة' }, hiddenGroups:['cl','sp','det','docs'],
    badge_status:{ 'جاري التنفيذ':G.info,'تم التحميل':G.warn,'في الطريق':G.bad,'تم التسليم':G.ok,'مقفلة مالياً':'#A9D08E','ملغاة':'#BFBFBF' } },

  //   قرار 2026-12-07: دفتر الحسابات لدور المحاسب فقط (كان المدير التنفيذي يراه أيضًا)
  ledger: { title:'الحسابات (تحصيل / سداد / مستحقات يدوية)', prefix:null, read:['admin','executive','accountant','fin_mgr'], create:['admin','accountant','fin_mgr'], update:['admin','accountant','fin_mgr'], del:[], defaultSort:'-date',
    fields:[
      F('code','رقم الحركة','text',{auto:true,w:100}), F('date','التاريخ','date',{req:true,def:'today',imm:true}), F('type','نوع الحركة','select',{opts:'ledger_types',req:true,filter:'select',imm:true}), C('state','حالة القيد','text',Object.assign({filter:'select'},badge({'سارٍ':G.ok,'ملغى':'#BFBFBF','بانتظار الاعتماد':G.warn,'مرفوض':G.bad}))),
      F('party','الطرف','ref',{ref:'parties',req:true,imm:true}), C('party_name','اسم الطرف','text'), C('party_type','نوع الطرف','text',{filter:'select'}),
      F('operation','العملية','ref',{ref:'operations',imm:true}), F('offer','أمر الشغل','ref',{ref:'offers',imm:true,hint:'دفعة على أمر الشغل كله (تحصيل مقدم من العميل، أو دفعة للمورد). لو اخترت نقلة، أمر الشغل بيتملى لوحده.'}), F('doc_no','رقم المستند / الفاتورة','text'), F('net','المبلغ','money',{req:true,imm:true}), F('currency','العملة','select',{opts:'currencies',imm:true,filter:'select',hint:'سيبها فاضية للجنيه. الحركة المربوطة بنقلة لازم تكون بعملة حساب الطرف على النقلة.'}), F('vat_rate','ضريبة % (للمستحقات اليدوية فقط)','pct',{imm:true}), F('wht_base','المبلغ الخاضع للخصم (لقيود الخصم الضريبي فقط)','money',{imm:true,hint:'قيمة الفاتورة التي خُصم منها. اختياري: يظهر في كشف الخصم الذي يُقدم للمصلحة.'}), F('wht_rate','نسبة الخصم الضريبي %','pct',{imm:true}),
      C('vat','قيمة الضريبة','money'), C('total','الإجمالي','money'), C('invoice','فاتورة (مستحق)','money'), C('payment','دفعة (مدفوع)','money'),
      F('method','طريقة الدفع','select',{opts:'payment_methods',filter:'select'}), F('ref_no','مرجع الدفع / رقم الشيك','text'), C('due','تاريخ الاستحقاق','date'), C('check','فحص','text',{badBad:true}), F('merged','مدمجة في حساب النقلة','text',{noform:true}), F('notes','ملاحظات','textarea'),
      F('pay_proof','إثبات الدفع','text',Object.assign({noform:true,filter:'select'},badge({'مرجع':G.ok,'إيصال':G.ok,'تحقق محاسب':G.warn}))), F('pay_by','تحقق منه','text',{noform:true}), F('pay_at','تاريخ التحقق','date',{noform:true}),
      F('review','اعتماد القيد','text',{noform:true,hidden:true}), F('review_by','اعتمده / رفضه','text',{noform:true}), F('review_at','تاريخ الاعتماد','date',{noform:true}), F('review_note','سبب الرفض','text',{noform:true}),
      F('void','ملغى','text',{noform:true,hidden:true}), F('void_reason','سبب إلغاء القيد','text',{noform:true}), F('void_by','ألغاه','text',{noform:true}), F('void_at','تاريخ الإلغاء','date',{noform:true}) ],
    badge_status:{ 'فاتورة عميل':G.info,'تحصيل من عميل':G.ok,'فاتورة مورد':G.warn,'سداد لمورد':'#E2EFDA','خصم ضريبي من عميل':'#E4DFEC','خصم ضريبي على مورد':'#E4DFEC' } },

  supplier_change_requests: { title:'طلبات تغيير مورد الشاحنة', prefix:'SC', read:['admin','executive','data'], create:['admin','executive','data'], update:[], del:[], custom:true, defaultSort:'-id',
    fields:[ F('code','رقم الطلب','text',{auto:true}), F('truck','الشاحنة','ref',{ref:'trucks',req:true}), C('plate','لوحة الرأس','text'), C('old_name','المورد السابق','text'), F('new_supplier','المورد الجديد','ref',{ref:'parties',refTypes:['مورد'],req:true}), C('new_name','اسم المورد الجديد','text'),
      F('reason','سبب التغيير','textarea',{req:true}), F('old_supplier','المورد السابق (كود)','text',{noform:true}), F('status','حالة الطلب','select',{opts:'req_status',def:'قيد المراجعة',filter:'select',noform:true}), F('decided_by','وافق/رفض (الإدارة)','text',{noform:true}), F('decided_at','تاريخ القرار','text',{noform:true}), F('requested_by','طلبه','text',{noform:true}) ],
    badge_status:{ 'قيد المراجعة':G.warn,'موافق عليه':G.ok,'مرفوض':G.bad } },

  // المهام: تتغير حالتها بالأزرار (بدء / إنهاء / اعتماد / رفض) وليس من النموذج
  // المشاريع: كل مشروع يجمع مهاماً فرعية. المشروع ظاهر لكل الموظفين، والمهام داخله تتبع صلاحيات المهام (المكلَّف، من كلّف، الإدارة)
  projects: { title:'المشاريع', prefix:'PJ', read:ALL, create:ALL, update:ALL, del:['admin'], defaultSort:'-id',
    fields:[ F('code','كود المشروع','text',{auto:true,w:90}), F('name','اسم المشروع','text',{req:true,w:240}),
      // WP-06 (2026-12-20): المشروع بيتبع عميل واحد — العمود ده هو أساس عزل بيانات المشروع في بوابة العميل
      F('client','العميل','ref',{ref:'parties',refTypes:['عميل مباشر','عميل باطن'],filter:'select',hint:'المشروع بيتبع عميل واحد. بيانات المشروع (نقلاته وفلوسه) بتتعزل في بوابة العميل على العميل ده.'}), C('client_name','اسم العميل','text',{filter:'select'}),
      F('manager','مسؤول المشروع','ref',{ref:'employees'}), C('manager_name','اسم المسؤول','text'),
      // WP-06: المكان والأدوار المطلوبة على المشروع (UJ-PROJ-01 / UJ-PROJ-01-2)
      // قرار main 2026-12-20: مشروع داخلي (مقر/إداري) — يتستثنى من شاشات العملاء والتقارير بالكود مش بالاسم
      F('internal','مشروع داخلي','select',{opts:'yes_no',def:'لا'}),
      F('place','مكان المشروع','text',{hint:'المدينة أو الموقع اللي المشروع شغال فيه.'}), F('place_id','المكان (من الأماكن)','text',{noform:true,hidden:true,nosheet:true}),
      F('roles_required','الأدوار المطلوبة','text',{hint:'أدوار فريق العميل المطلوبة على المشروع، مفصولة بفاصلة (من قايمة أدوار المشروع).'}),
      F('status','الحالة','select',{opts:'project_status',def:'نشط',filter:'select'}), F('due','موعد الانتهاء','date'), F('details','الوصف','textarea'), F('created_by_name','أنشأه','text',{noform:true}) ],
    badge_status:{ 'نشط':G.info,'متوقف':G.warn,'منتهي':G.ok } },

  // WP-06 (2026-12-20): ربط الموظف بصلاحية على مشروع معين (UJ-PROJ-04-1 / UJ-PROJ-05).
  // الموظف (موظف ديزل أو موظف العميل في البوابة) بيتسند لمشروع بدور وحدود صلاحيات،
  // ووجود صف له على مشروع معناه إن شغله يتقفل على المشروع ده (scope.js للستاف و portal.js لبوابة العميل).
  project_members: { title:'فريق المشروع (صلاحية على مشروع)', prefix:'PM', read:ALL, create:[...ALL,'reviewer'], update:ALL, del:['admin'], defaultSort:'-id',
    fields:[ F('code','الكود','text',{auto:true,w:90}), F('project','المشروع','ref',{ref:'projects',req:true,filter:'select'}), C('project_name','اسم المشروع','text',{filter:'select'}),
      F('username','حساب الموظف','text',{req:true,w:160,hint:'اسم الدخول بالظبط (موظف ديزل أو موظف العميل في البوابة).'}), F('member_name','اسم الموظف','text'),
      F('role','الدور على المشروع','select',{opts:'project_roles',def:'مدير مشروع',filter:'select'}),
      F('perms','الصلاحيات','text',{hint:'trips, money, tasks, requests, bols — مفصولة بفاصلة. فاضية = كل اللي دوره يسمح بيه.'}),
      F('active','مفعّل','select',{opts:'yes_no',def:'نعم',filter:'select'}), F('added_by','أضافه','text',{noform:true}) ],
    badge_status:{ 'نعم':G.ok,'لا':'#BFBFBF' } },

  tasks: { title:'المهام', prefix:'TK', read:[...ALL,'reviewer'], create:ALL, update:ALL, del:[], defaultSort:'-id', rowScoped:true,
    fields:[
      F('code','رقم المهمة','text',{auto:true,w:90}), F('title','المهمة','text',{req:true,w:240}), F('project','المشروع','ref',{ref:'projects'}), C('project_name','اسم المشروع','text',{filter:'select'}), F('assignee','المكلّف','ref',{ref:'employees',reqNew:true}), C('assignee_name','اسم المكلّف','text',{filter:'select'}),
      F('due','الموعد','date'), C('next_reminder','التذكير القادم','text',{w:130}), C('due_status','حالة الموعد','text',Object.assign({filter:'select'},badge({'متأخرة':G.bad,'اليوم':G.warn,'قادمة':G.ok,'بدون موعد':'#EDEDED'}))),
      F('priority','الأولوية','select',{opts:'task_priority',def:'متوسطة',filter:'select'}), F('status','الحالة','select',{opts:'task_status',filter:'select',noform:true}), F('kind','نوع المهمة','select',{opts:'task_kinds',def:'مخرج',filter:'select'}), F('dept','القسم','select',{opts:'task_depts',req:true,filter:'select',hint:'قاعدة المالك: مفيش مهمة من غير قسم. اختار القسم المسؤول عن تنفيذ المهمة من القايمة — لو مش عارف قسمها بثقة اختار «غير مصنّف».'}), F('plan_label','بند الخطة','text',{w:230}), F('plan_item','أرقام البنود','text',{w:110,filter:'select'}), F('link_state','حالة الربط','text',{filter:'select'}), F('scope','النطاق','select',{opts:'task_scopes',noform:true,filter:'select'}),
      F('needs_approval','تحتاج اعتماد بعد الإنهاء؟','select',{opts:'yes_no',def:'لا'}), F('related','كود مرتبط (عميل / شاحنة / عملية)','text'), F('operation','الرحلة / العملية','ref',{ref:'operations'}), F('party','العميل / المورد','ref',{ref:'parties'}), F('place_id','المكان (من الأماكن)','text',{noform:true,hidden:true,nosheet:true}),
      F('audience','ظاهرة للشريك؟','select',{opts:['داخلي','شريك'],def:'داخلي',filter:'select',hint:'بند ٦٤٣ (٢٠٢٦-١٢-١٨): «شريك» = المهمة تظهر في بوابة صاحب العربية/المورد المرتبط بعمود party. «داخلي» (الافتراضي) يبقيها بين الستاف بس. اختَر «شريك» فقط لمهمة مالها علاقة بطرف واحد وتفاصيلها آمن تتشاف برّه الشركة.'}),
      F('details','التفاصيل','textarea'), F('result','ما تم تنفيذه','textarea',{noform:true}),
      F('req_text','المتطلبات المكتوبة','text',{hint:'ما المطلوب بالضبط — حقول واضحة وليست نصًا حرًا.'}), F('sec_audience','مين يشوف المهمة','text',{hint:'الأدوار أو الأشخاص الذين يرون المهمة.'}), F('sec_sensitive','فيها بيانات حساسة؟','select',{opts:['نعم','لا']}), F('sec_level','مستوى الحساسية','select',{opts:['عادي','حساس','سري']}), F('close_criteria','معيار الإقفال','text',{hint:'إمتى المهمة تعتبر خلصت؟'}), F('origin_source','جاي منين — مصدر الطلب','text'), F('origin_ref','جاي منين — الكيان المرتبط','text',{hint:'رحلة / بوليصة / مستند / رقم عميل'}), F('target_output','إلى أين — الناتج المطلوب','text'), F('target_receiver','إلى أين — من يستلمه','text'), F('proof_kind','نوع الإثبات','select',{opts:['لينك','صورة','فيديو']}), F('proof_url','الإثبات (رابط لقطة أو ملف أو مرجع)','text',{w:220}), F('proof_at','تاريخ الإثبات','text',{noform:true}), F('reject_reason','سبب الرفض','text',{noform:true}),
      F('requested_by','كلّف بها','text',{noform:true}), F('done_at','تاريخ الإنهاء','text',{noform:true}), F('approved_by','اعتمدها / رفضها','text',{noform:true}), F('approved_at','تاريخ القرار','text',{noform:true}), F('approval_note','ملاحظة الاعتماد','text',{noform:true}), F('reviewer_name','المراجع','text',{w:150,filter:'select'}), F('reviewed_at','تاريخ المراجعة','text',{noform:true}), F('checklist_result','نتيجة قائمة الفحص','select',{opts:['مطابق','مخالف','جزئي'],filter:'select'}), F('review_note','ملاحظة المراجعة','text'), F('review_state','حالة المراجعة','select',{opts:['لم تُراجع','اتمراجعت','مفتوح — مقفول من غير دليل'],filter:'select',noform:true}) ],
    badge_status:{ 'جديدة':G.grey,'قيد التنفيذ':G.info,'بانتظار الاعتماد':G.warn,'مكتملة':G.ok,'ملغاة':'#BFBFBF' } },

  // المصروفات العامة: أي موظف يطلب، والإدارة تعتمد. المعتمد فقط يدخل في حساب الربح
  // مواعيد ومتابعات شخصية (المستشار الشخصي على تليجرام): محمد يبعت ملاحظة أو صورة أو رسالة صوتية، والبوت يسجّلها هنا
  // بحالة "محتاج مراجعة" (نص مستخرج حرفي بدون تفسير)، ومحمد يراجعها ويغيّر حالتها وتاريخها من هنا إن احتاج
  advisor_deadlines: { title:'مواعيد ومتابعات شخصية (المستشار)', prefix:'DL', read:['admin','executive'], create:['admin','executive'], update:['admin','executive'], del:['admin'], defaultSort:'-id',
    fields:[
      F('code','الكود','text',{auto:true,w:90}), F('item_name','العنصر','text',{req:true,w:220}), F('category','الفئة','text'),
      F('due_date','تاريخ الاستحقاق','date'), F('notes','ملاحظات / النص المستخرج','textarea'),
      F('status','الحالة','select',{opts:'advisor_deadline_status',def:'محتاج مراجعة',filter:'select'}),
      F('notified_at','آخر تنبيه','text',{noform:true}) ],
    badge_status:{ 'محتاج مراجعة':G.warn,'نشط':G.info,'تم التنبيه':G.grey,'منتهي':'#BFBFBF' } },

  expenses: { title:'المصروفات العامة', prefix:'EX', read:ALL, create:WRITE_FIN, update:WRITE_FIN, del:[], defaultSort:'-date', rowScoped:true,
    fields:[
      F('code','رقم المصروف','text',{auto:true,w:90}), F('date','التاريخ','date',{req:true,def:'today'}), F('category','البند','select',{opts:'expense_categories',req:true,filter:'select'}),
      F('amount','المبلغ','money',{req:true}), F('method','طريقة الدفع','select',{opts:'payment_methods',filter:'select'}), F('ref_no','مرجع الدفع / رقم الإيصال','text'), F('pay_proof','إثبات الدفع','text',Object.assign({noform:true,filter:'select'},badge({'مرجع':G.ok,'إيصال':G.ok,'تحقق محاسب':G.warn}))), F('pay_by','تحقق منه','text',{noform:true}), F('pay_at','تاريخ التحقق','date',{noform:true}), F('payee','المدفوع له','text'),
      F('truck','شاحنة مرتبطة (للصيانة)','ref',{ref:'trucks'}),
      // 2026-12-20: ربط المصروف بالنقلة (كشف النقلة يطلع كامل) + مين يتحمل البند
      F('operation','النقلة المرتبطة','ref',{ref:'operations',hint:'بند مصروف طريق أو حمولة أو تفريغ يتسجل على النقلة عشان يظهر في كشفها.'}),
      F('bearer','مين يتحمل البند','select',{opts:'expense_bearers',def:'',filter:'select',hint:'مصاريف الطريق الافتراضي «على العميل» إلا لو الشركة قالت غير كده. سيبها «—» والنظام هياخد المسؤول الافتراضي لنوع المصروف (expbearer).'}),
      F('details','البيان','textarea',{req:true}),
      F('status','الحالة','select',{opts:'expense_status',filter:'select',noform:true}), F('requested_by','طلبه','text',{noform:true}),
      F('decided_by','اعتمده / رفضه','text',{noform:true}), F('decided_at','تاريخ القرار','text',{noform:true}), F('decision_note','ملاحظة القرار','text',{noform:true}) ],
    badge_status:{ 'بانتظار الاعتماد':G.warn,'معتمد':G.ok,'مرفوض':G.bad,'ملغى':'#BFBFBF' } },

  // ---- سجل العُهد: كل عهدة سجل مستقل مربوط بكود النقلة. مجموع العُهد السارية هو الذي يُخصم في حساب النقلة. لا حذف: إلغاء بسبب. ----
  custody: { title:'سجل العُهد', prefix:'CU', read:[...FINANCE,'operations'], create:WRITE_FIN, update:WRITE_FIN, del:[], defaultSort:'-date',
    fields:[
      F('code','رقم العهدة','text',{auto:true,w:100}), F('date','التاريخ','date',{req:true,def:'today',imm:true}), C('state','الحالة','text',Object.assign({filter:'select'},badge({'سارية':G.ok,'بانتظار الاعتماد':G.warn,'مرفوضة':G.bad,'ملغاة':'#BFBFBF'}))),
      F('operation','النقلة','ref',{ref:'operations',req:true,imm:true}), C('route','خط السير','text'), C('client_name','العميل','text',{filter:'select'}), C('supplier_name','المورد','text',{filter:'select'}), C('plate','الشاحنة','text'), C('driver_name','السائق','text'),
      F('side','تُخصم من','select',{opts:'custody_sides',req:true,imm:true,filter:'select',hint:'العميل والمورد: العميل سلّم السائق نقدية (تتخصم من مستحقنا عند العميل ومن مستحق المورد). المورد فقط: سلفة من الشركة للمورد أو السائق. العميل فقط: مبلغ استلمته الشركة مقدماً من العميل على النقلة.'}),
      F('amount','المبلغ','money',{req:true,imm:true}), F('method','طريقة الدفع','select',{opts:'payment_methods'}), F('received_by','المستلم','text'), F('doc_no','رقم الإيصال','text'),
      // WP-13: مكان العهدة ووقتها (يتعبّآن من مرحلة الوصول للتحميل) + تفويض بالنيابة
      F('custody_place','مكان العهدة','text',{hint:'بيتعبى تلقائياً من مرحلة «الوصول للتحميل»، ويتعدل لو المكان اتسجل غلط.'}), F('custody_at','وقت العهدة','text',{hint:'بيتعبى تلقائياً من وقت الوصول للتحميل (ISO).'}), F('custody_place_source','مصدر المكان والوقت','text',{noform:true,hidden:true,nosheet:true}),
      F('delegate_name','المفوَّض بالنيابة','text',{hint:'لو اللي استلم أو أقر مش العميل نفسه.'}), F('delegate_role','صفة المفوَّض','text'), F('delegate_at','وقت التفويض','text'), F('delegate_doc','مستند التفويض','text'), F('delegate_by','سجّل التفويض','text',{noform:true,nosheet:true}),
      F('amount','المبلغ','money',{req:true,imm:true}), F('method','طريقة الدفع','select',{opts:'payment_methods'}), F('received_by','المستلم','text'), F('doc_no','رقم الإيصال','text'), F('notes','ملاحظات','textarea'),
      // الأوبريشن يسجّل العهدة التي استلمها السائق من العميل، ولا تدخل حساب النقلة إلا بعد اعتماد الحسابات
      F('review','مراجعة الحسابات','text',{noform:true,hidden:true}), F('reported_by','سجّلها','text',{noform:true}), F('review_by','قرار الحسابات من','text',{noform:true}), F('review_at','تاريخ القرار','date',{noform:true}), F('review_note','سبب الرفض','text',{noform:true}),
      F('void','ملغاة','text',{noform:true,hidden:true}), F('void_reason','سبب الإلغاء','text',{noform:true}), F('void_by','ألغاها','text',{noform:true}), F('void_at','تاريخ الإلغاء','date',{noform:true}) ] },

  // ---- فواتير الإيجار الدورية: كل فترة (شهر) من إيجار طويل سجل مستقل مربوط بالنقلة. بعد اعتماد الحسابات تدخل كشف العميل ومستحق المورد. لا حذف: إلغاء بسبب. ----
  rent_bills: { title:'فواتير الإيجار', prefix:'RB', read:[...FINANCE,'operations'], create:['admin','executive','accountant','operations'], update:MONEY, del:[], defaultSort:'-date',
    fields:[
      F('code','رقم الفاتورة','text',{auto:true,w:100}), F('date','تاريخ الفاتورة','date',{req:true,def:'today',imm:true}), C('state','الحالة','text',Object.assign({filter:'select'},badge({[RB_OK]:G.ok,[RB_WAIT]:G.warn,[RB_NO]:G.bad,[RB_VOID]:'#BFBFBF'}))),
      F('operation','النقلة (الإيجار)','ref',{ref:'operations',req:true,imm:true}), C('route','خط السير','text'), C('client_name','العميل','text',{filter:'select'}), C('supplier_name','المورد','text',{filter:'select'}), C('plate','الشاحنة','text'), C('driver_name','السائق','text'),
      F('from_date','من تاريخ','date',{req:true,imm:true}), F('to_date','إلى تاريخ','date',{req:true,imm:true}), F('qty','الكمية (شهور / أيام)','number',{req:true,imm:true,hint:'شهر كامل = 1. جزء من شهر: الأيام ÷ 30. في الإيجار اليومي: عدد الأيام.'}), C('unit','الوحدة','text'),
      F('c_rate','سعر العميل للوحدة','money',{fin:true,noform:true}), C('c_total','فاتورة العميل قبل الضريبة','money',{fin:true}), F('vat_base_mode','وعاء ضريبة القيمة المضافة','select',{opts:['قيمة النقلة (شاملة العمولة)','العمولة فقط'],fin:true,edit:MONEY,hint:'وعاءان فقط: قيمة النقلة (كما اليوم — ١٤٪ على الإجمالي) أو العمولة فقط. وإن اخترت العمولة والنقلة ليس فيها عمولة مسجلة، تُحظر البوليصة بسبب مسمّى ولا تصدر بصفر.'}), F('vat','ضريبة القيمة المضافة على الفاتورة (بتأكيد الحسابات)','select',{opts:'yes_no',fin:true,edit:MONEY,hint:'اختيارية. (نعم) = الحسابات أكدت إضافتها على هذه الفاتورة بعد اعتمادها، وتُحسب على إجماليها.'}), C('c_vat','قيمة الضريبة','money',{fin:true}), F('vat_by','أكّد الضريبة','text',{noform:true,nosheet:true,fin:true}), F('vat_at','تاريخ تأكيد الضريبة','date',{noform:true,fin:true}), C('c_inv','إجمالي فاتورة العميل','money',{fin:true}), C('c_due','استحقاق العميل','date',{fin:true}),
      F('s_rate','سعر المورد للوحدة','money',{fin:true,see:['operations'],not:['sales'],noform:true}), C('s_total','مستحق المورد عن الفترة','money',{fin:true,see:['operations'],not:['sales']}),
      F('doc_no','رقم الفاتورة الضريبية / المستند','text'), F('notes','ملاحظات','textarea'),
      F('review','مراجعة الحسابات','text',{noform:true,hidden:true}), F('reported_by','سجّلها','text',{noform:true}), F('review_by','قرار الحسابات من','text',{noform:true}), F('review_at','تاريخ القرار','date',{noform:true}), F('review_note','سبب الرفض','text',{noform:true}),
      F('void','ملغاة','text',{noform:true,hidden:true}), F('void_reason','سبب الإلغاء','text',{noform:true}), F('void_by','ألغاها','text',{noform:true}), F('void_at','تاريخ الإلغاء','date',{noform:true}) ] },

  // ---- سداد الضرائب للمصلحة: القيمة المضافة (شهري)، الخصم والتحصيل الذي خصمناه من الموردين (ربع سنوي)، وتسوية ما خصمه العملاء علينا (سنوي). لا حذف: إلغاء بسبب. ----
  tax_payments: { title:'سداد الضرايب', prefix:'TP', read:FINANCE, create:MONEY, update:MONEY, del:[], defaultSort:'-date',
    fields:[
      F('code','رقم السداد','text',{auto:true,w:100}), F('date','تاريخ السداد','date',{req:true,def:'today',imm:true}), C('state','الحالة','text',Object.assign({filter:'select'},badge({'ساري':G.ok,'ملغى':'#BFBFBF','بانتظار الاعتماد':'#D98C00','مرفوض':'#C62828'}))),
      F('kind','نوع الضريبة','select',{opts:'tax_kinds',def:'قيمة مضافة',imm:true,filter:'select'}), F('period','الفترة (شهر 2026-10 / ربع 2026-Q4 / سنة 2026)','text',{req:true,imm:true,hint:'القيمة المضافة: سنة-شهر (2026-10). الخصم والتحصيل: سنة-ربع (2026-Q4). تسوية خصم العملاء: السنة (2026).'}), F('amount','المبلغ','money',{req:true,imm:true}), F('currency','العملة','select',{opts:'currencies',imm:true,hint:'سيبها فاضية للجنيه.'}), F('method','طريقة الدفع','select',{opts:'payment_methods',filter:'select'}),
      F('ref_no','رقم الإيصال / الإقرار','text'), F('notes','ملاحظات','textarea'),
      F('review','اعتماد السداد','text',{noform:true,hidden:true}), F('review_by','اعتمده / رفضه','text',{noform:true}), F('review_at','تاريخ الاعتماد','date',{noform:true}), F('review_note','سبب الرفض','text',{noform:true}), F('void','ملغى','text',{noform:true,hidden:true}), F('void_reason','سبب الإلغاء','text',{noform:true}), F('void_by','ألغاه','text',{noform:true}), F('void_at','تاريخ الإلغاء','date',{noform:true}) ] },

  // ---- العجز إجراء: يتسجل بلاغ، والحسابات أو مدير النظام يقرروا المبلغ. الخصم لا يدخل حساب النقلة إلا بعد الاعتماد. ----
  shortages: { title:'العجز', prefix:'SH', read:['admin','executive','accountant','operations','sales'], create:['admin','executive','accountant','operations','sales'], update:['admin','executive','accountant','operations','sales'], del:[], defaultSort:'-date',
    fields:[
      F('code','رقم البلاغ','text',{auto:true,w:100}), F('date','التاريخ','date',{req:true,def:'today'}), F('status','الحالة','select',{opts:'shortage_status',filter:'select',noform:true}),
      F('operation','النقلة','ref',{ref:'operations',req:true,imm:true}), C('route','خط السير','text'), C('client_name','العميل','text',{filter:'select'}), C('supplier_name','المورد','text',{filter:'select'}), C('plate','الشاحنة','text'), C('driver_name','السائق','text'),
      F('qty','الكمية الناقصة (طن / عدد)','number'), F('details','وصف العجز','textarea',{req:true}), F('claim','قيمة مطالبة العميل','money',{fin:true,decideRead:true}),
      F('c_amount','المعتمد خصمه للعميل','money',{fin:true,noform:true,decideRead:true}), F('s_amount','المعتمد خصمه على المورد','money',{fin:true,noform:true,decideRead:true}),
      F('requested_by','سجّله','text',{noform:true}), F('decided_by','صاحب القرار','text',{noform:true}), F('decided_at','تاريخ القرار','text',{noform:true}), F('decision_note','ملاحظة القرار','text',{noform:true}) ],
    badge_status:{ 'بانتظار القرار':G.warn,'معتمد':G.ok,'مرفوض':G.bad,'ملغى':'#BFBFBF' } },

  // ---- سجل النزاعات والحوادث: كل واقعة لها سجل ومسؤول متابعة وحل. الإغلاق للإدارة وبسبب. لا حذف. ----
  incidents: { title:'النزاعات والحوادث', prefix:'IC', read:['admin','executive','accountant','operations','sales'], create:['admin','executive','accountant','operations','sales'], update:['admin','executive','accountant','operations','sales'], del:[], defaultSort:'-date',
    fields:[
      F('code','رقم السجل','text',{auto:true,w:100}), F('date','تاريخ الواقعة','date',{req:true,def:'today'}), F('type','النوع','select',{opts:'incident_types',req:true,filter:'select'}), F('severity','الدرجة','select',{opts:'incident_severity',filter:'select',badge:{'بسيط':G.ok,'متوسط':G.warn,'جسيم':G.bad}}),
      F('status','الحالة','select',{opts:'incident_status',def:'مفتوح',filter:'select',hint:'الإغلاق (تم الحل / مغلق بدون حل) للإدارة فقط، ولازم يتكتب الحل أو القرار.'}), F('title','العنوان','text',{req:true,w:220}),
      F('operation','النقلة (إن وجدت)','ref',{ref:'operations'}), F('op_stage','المرحلة اللي عليها البلاغ (WP-09)','number',{hint:'رقم مرحلة الرحلة اللي العميل بلّغ عليها — بيتسجل من بلاغ العميل.'}), C('route','خط السير','text'), C('plate','الشاحنة','text'), C('driver_name','السائق','text'),
      F('party','الطرف المعني','ref',{ref:'parties'}), C('party_name','اسم الطرف','text',{filter:'select'}), F('details','التفاصيل','textarea',{req:true}), F('claim','قيمة المطالبة / الخسارة','money',{fin:true}),
      // UJ-DISP-07-1 (٢٠٢٦-١٢-٢٠): مطالبة التأمين على تلف البضاعة — حقول إضافة فقط، والصفوف القديمة NULL (مفيش تعبئة تقديرية)
      F('ins_company','شركة التأمين','text',{w:150,hint:'شركة تأمين الشحنة. لو فاضية يبقى مفيش مطالبة مسجلة.'}), F('ins_policy_no','رقم الوثيقة','text',{w:120}),
      F('ins_declared_value','القيمة المعلنة للبضاعة','money',{fin:true,hint:'بتتاخد من النقلة لو مش متسجلة هنا. مطالبة التأمين ما تزيدش عنها.'}),
      F('ins_claim_no','رقم المطالبة عند شركة التأمين','text',{w:120}), F('ins_claim_status','حالة المطالبة','select',{opts:'ins_claim_status',filter:'select',badge:{'لا مطالبة':'#BFBFBF','مطالبة مقدمة':G.warn,'قيد التسوية':G.warn,'مسددة':G.ok,'مرفوضة':G.bad}}),
      F('ins_claim_amount','مبلغ المطالبة','money',{fin:true}), F('ins_recovered_amount','المسترد من التأمين','money',{fin:true,hint:'التحصيل الفعلي بيتسجل في دفتر الحسابات بإيد محاسب — الرقم هنا توثيق للمطالبة.'}),
      F('owner','مسؤول المتابعة','ref',{ref:'employees'}), C('owner_name','اسم المسؤول','text',{filter:'select'}), C('age','مفتوح منذ (يوم)','int'), F('resolution','الحل / القرار','textarea'),
      F('reported_by','سجّله','text',{noform:true}), F('closed_by','أغلقه','text',{noform:true}), F('closed_at','تاريخ الإغلاق','text',{noform:true}), F('lat','خط العرض','text',{noform:true}), F('lng','خط الطول','text',{noform:true}) ],
    badge_status:{ 'مفتوح':G.bad,'تحت المعالجة':G.warn,'تم الحل':G.ok,'مغلق بدون حل':'#BFBFBF' } },

  // UJ-PLAN-1..18.3 (2026-12-20): كيان «خطة النقل» — الخطة بتتعمل من بوابة العميل (transportplans.js)
  // وتظهر هنا للإدارة والمبيعات للقراءة والمتابعة. الجدول بيتعمل في transportplans.ensure().
  transport_plans: { title:'خطط النقل', prefix:'TP', read:ALL, create:['admin','executive','sales'], update:['admin','executive','sales'], del:['admin'], defaultSort:'-id',
    fields:[ F('code','#','text',{auto:true,w:70}), F('party_code','العميل','ref',{ref:'parties',refTypes:['عميل مباشر','عميل باطن'],filter:'select',req:true}), C('party_name','اسم العميل','text',{filter:'select'}),
      F('name','اسم الخطة','text',{w:200}), F('from_place','من','text',{w:160}), F('to_place','إلى','text',{w:160}),
      F('cargo_type','نوع البضاعة','select',{opts:'cargo_types',filter:'select'}), F('cargo','البضاعة','text'),
      F('truck_type','نوع العربية','select',{opts:'truck_types',filter:'select'}), F('tons','الحمولة (طن)','number'), F('pallets','عدد البالتات','number'), F('trucks_count','عدد العربيات','number'),
      F('frequency','التكرار','select',{opts:'plan_frequency',def:'مرة واحدة',filter:'select'}), F('next_date','الموعد القادم','date'), F('end_date','آخر موعد','date'),
      F('permit_req','التصاريح','select',{opts:'permit_options',def:'لا تصاريح',filter:'select'}), F('permit_exp','صلاحية التصريح','date'),
      F('notes','ملاحظات','textarea'),
      F('status','الحالة','select',{opts:'plan_status',filter:'select'}),
      F('est_price','السعر التقديري','money',{fin:true}), F('est_per_ton','سعر الطن','money',{fin:true}), F('est_km','المسافة (كم)','number'), F('est_cur','العملة','text',{noform:true}), F('est_at','آخر تسعير','text',{noform:true}), F('est_note','ملاحظة التسعير','text',{noform:true}),
      C('locked','مقفلة','text',{filter:'select'}), F('share_token','توكن المشاركة','text',{noform:true,hidden:true,nosheet:true}), C('uses','مرات الاستخدام','number'),
      F('created_by','أنشأها','text',{noform:true}), F('created_at','تاريخ الإنشاء','text',{noform:true}) ],
    badge_status:{ 'مسودة':'#EDEDED','متسعّرة':G.info,'مستخدمة':G.ok,'مقفلة':G.warn,'ملغاة':G.bad } },

  driver_moves: { title:'سجل نقل السائقين بين الموردين', prefix:null, read:['admin','executive','data'], create:[], update:[], del:[], system:true, defaultSort:'-id',
    fields:[ F('code','#','text'), F('date','التاريخ','date'), F('driver','السائق','text'), C('driver_name','اسم السائق','text'), F('from_supplier','من مورد','text'), F('to_supplier','إلى مورد','text'), F('by','بواسطة','text') ] },

  // ================= WP-27: حوكمة الشركاء والقرارات =================
  // سجل الشركاء: الحصة الافتتاحية في share_pct، والحصة الحالية = الافتتاحية + حركة الحصص (partner_shares).
  // مصدر واحد للحصة الحالية = سجل الحركة، عشان مايبقاش فيه رقمين متضاربين.
  partners: { title:'الشركاء', prefix:'PT', read:['admin','executive','fin_mgr','acc_mgr','accountant'], create:['admin','executive','fin_mgr'], update:['admin','executive','fin_mgr'], del:['admin'], defaultSort:'code',
    fields:[
      F('code','كود الشريك','text',{auto:true,w:90}), F('name','اسم الشريك','text',{req:true,w:200}), F('name_en','الاسم (إنجليزي)','text',{w:180}),
      F('kind','نوع الشراكة','select',{opts:'partner_kinds',req:true,def:'شريك حصص',filter:'select',hint:'شريك حصص: له نسبة في الشركة. شريك تجاري: بيجيب عملاء وله عمولة. شريك تشغيلي: بيدير جزء من التشغيل.'}),
      F('party','الطرف المرتبط','ref',{ref:'parties',hint:'لو الشريك مسجل كطرف (عميل/مورد/بروكر) اربطه هنا — منه بيتحسب أداء الشريك وتبادل البيانات.'}),
      F('username','حساب الدخول','text',{hint:'اسم مستخدم حساب الشريك (دور «شريك الشركة») — الشريك بيشوف حصته ومستحقاته من حسابه بس.'}),
      F('share_pct','الحصة الافتتاحية %','pct',{fin:true,hint:'نسبة التأسيس وقت دخول الشريك. الحصة الحالية = الافتتاحية + حركة الحصص.'}),
      C('share_moved','صافي حركة الحصص %','pct',{fin:true}), C('share_now','الحصة الحالية %','pct',{fin:true,filter:'select'}),
      F('capital','رأس المال المدفوع','money',{fin:true,group:'fin'}),
      F('commission_pct','نسبة العمولة %','pct',{fin:true,group:'fin',hint:'للشريك التجاري: عمولته على الأعمال اللي جابها.'}),
      F('join_date','تاريخ بدء الشراكة','date',{req:true,def:'today',imm:true}), F('status','الحالة','select',{opts:'partner_status',def:'نشط',filter:'select'}),
      F('agreement_no','رقم اتفاقية الشريك','text',{hint:'رقم/مرجع الاتفاقية المرفوعة في مستندات الشركة — شرط لأي شريك نشط.'}),
      F('agreement_at','تاريخ الاتفاقية','date',{group:'more'}),
      F('notice_days','مهلة الإخطار للانسحاب (يوم)','int',{def:90,group:'exit'}),
      F('exit_date','تاريخ الانسحاب','date',{group:'exit'}),
      F('exit_valuation','طريقة تقييم الحصة عند الخروج','text',{group:'exit',hint:'مثال: صافي قيمة الأصول × النسبة، أو مضاعف ربح آخر ١٢ شهر.'}),
      F('notes','ملاحظات','textarea',{group:'more'}) ],
    groups:{ fin:'الماليات', exit:'الانسحاب', more:'بيانات إضافية' }, hiddenGroups:['more'],
    badge_status:{ 'نشط':G.ok,'موقوف':G.warn,'منسحب':'#BFBFBF' } },

  // حركة الحصص: كل إصدار/نقل/تخفيض/استرداد بيتسجل هنا، ومنه بتتحسب الحصة الحالية لكل شريك.
  partner_shares: { title:'حركة الحصص', prefix:'PS', read:['admin','executive','fin_mgr','acc_mgr','accountant'], create:['admin','executive','fin_mgr'], update:['admin','executive','fin_mgr'], del:[], defaultSort:'-date',
    fields:[
      F('code','رقم الحركة','text',{auto:true,w:100}), F('date','التاريخ','date',{req:true,def:'today',imm:true}),
      F('partner','الشريك','ref',{ref:'partners',req:true,imm:true}), C('partner_name','اسم الشريك','text'), F('kind','نوع الحركة','select',{opts:'share_move_kinds',req:true,def:'إصدار',filter:'select'}),
      F('pct','النسبة %','pct',{req:true,fin:true,hint:'النسبة المنقولة أو المصدرة أو المخفّضة.'}),
      F('from_partner','من شريك (للنقل)','ref',{ref:'partners',dep:{k:'kind',v:['نقل']}}), C('from_partner_name','اسم الشريك المنقول منه','text'),
      F('consent_pct','موافقة الشركاء %','pct',{fin:true,dep:{k:'kind',v:['نقل','إصدار']},hint:'WP-27: نقل الحصة لطرف خارجي أو إصدار حصة جديدة لازم موافقة ٧٥٪ من الحصص (اتفاقية الشريك §٦).'}),
      F('consent_ref','مرجع الموافقة (محضر/توقيعات)','text',{dep:{k:'kind',v:['نقل','إصدار']},hint:'رقم المحضر أو مستند التوقيعات اللي فيه الموافقة.'}),
      F('value','قيمة الحركة','money',{fin:true,group:'fin'}), F('doc_no','مستند / محضر','text'), F('meeting','الاجتماع','ref',{ref:'partner_meetings',group:'more'}),
      F('notes','ملاحظات','textarea',{group:'more'}) ],
    groups:{ fin:'الماليات', more:'بيانات إضافية' }, hiddenGroups:['more'] },

  // اجتماعات الشركاء وقراراتها: المحضر والقرارات وسجل التصويت. الاعتماد للإدارة، والتعديل بعد الاعتماد ممنوع.
  partner_meetings: { title:'اجتماعات الشركاء وقراراتها', prefix:'PM', read:['admin','executive','fin_mgr','acc_mgr','accountant'], create:['admin','executive','fin_mgr'], update:['admin','executive','fin_mgr'], del:['admin'], defaultSort:'-date',
    fields:[
      F('code','رقم الاجتماع','text',{auto:true,w:100}), F('date','تاريخ الاجتماع','date',{req:true,def:'today'}),
      F('kind','نوع الاجتماع','select',{opts:'meeting_kinds',req:true,def:'عادي',filter:'select'}),
      F('title','موضوع الاجتماع','text',{req:true,w:220}), F('attendees','الحاضرون','textarea',{hint:'اسم كل حاضر في سطر — والمحتجز عن الحضور كمان.'}),
      F('quorum_pct','نسبة الحصص الحاضرة %','pct',{fin:true,hint:'مجموع حصص الحاضرين. النظام بيحسب النصاب من الحصص الحالية وقت الحفظ.'}),
      F('quorum_ok','النصاب مكتمل','select',{opts:'yes_no',filter:'select'}),
      F('agenda','جدول الأعمال','textarea'), F('decisions','القرارات','textarea',{hint:'كل قرار في سطر: القرار — الأغلبية — المعترضون.'}),
      F('votes','نتيجة التصويت','text',{group:'more'}), F('doc_no','محضر الاجتماع في المستندات','text'),
      F('status','الحالة','select',{opts:'meeting_status',def:'مسودة',filter:'select',edit:['admin','executive','fin_mgr']}),
      F('approved_by','اعتمده','text',{noform:true,hidden:true}), F('approved_at','تاريخ الاعتماد','date',{noform:true,hidden:true}) ],
    groups:{ more:'بيانات إضافية' }, hiddenGroups:['more'],
    badge_status:{ 'مسودة':G.grey,'معتمد':G.ok,'ملغي':'#BFBFBF' } },

  // توزيع أرباح الشركاء: صف لكل شريك في كل شهر وعملة. الحساب من قائمة الدخل (statements.js) مش رقم مكتوب بالإيد.
  partner_distributions: { title:'توزيع أرباح الشركاء', prefix:'PD', read:['admin','executive','fin_mgr','acc_mgr','accountant'], create:[], update:[], del:[], defaultSort:'-id',
    fields:[
      F('code','رقم السطر','text',{auto:true,w:100}), F('period','الشهر','text',{req:true,w:90,hint:'بالشكل 2026-12 — التوزيع بيتحسب من قائمة دخل الشهر ده.'}),
      F('partner','الشريك','ref',{ref:'partners',req:true}), C('partner_name','اسم الشريك','text'),
      F('cur','العملة','select',{opts:'currencies',def:'EGP',filter:'select'}),
      F('share_pct','النسبة المستخدمة %','pct',{fin:true}), F('net_profit','صافي ربح الفترة','money',{fin:true}),
      F('amount','نصيب الشريك','money',{fin:true}), F('commission','العمولة المستحقة','money',{fin:true,group:'fin'}),
      F('status','الحالة','select',{opts:'distribution_status',def:'محسوب',filter:'select'}),
      F('approved_by','اعتمده','text',{noform:true,hidden:true}), F('approved_at','تاريخ الاعتماد','text',{noform:true,hidden:true}),
      F('paid_at','تاريخ الصرف','date',{group:'pay'}), F('pay_ref','مرجع الصرف','text',{group:'pay'}),
      F('note','ملاحظة','text',{group:'more'}) ],
    groups:{ fin:'الماليات', pay:'الصرف', more:'بيانات إضافية' }, hiddenGroups:['more'],
    badge_status:{ 'محسوب':G.info,'معتمد':G.warn,'مدفوع':G.ok,'ملغى':'#BFBFBF' } },

  // سحب أرباح الشركاء: طلب سحب من الرصيد المستحق، اعتماد، وبعدين صرف بمرجع وإيصال.
  // ده سجل تنفيذ مش حركة بنكية: الفلوس بتتحرك من مسار السداد العادي، وهنا بيتسجل مين اعتمد ومتى وبأي طريقة.
  partner_withdrawals: { title:'سحب أرباح الشركاء', prefix:'PW', read:['admin','executive','fin_mgr','acc_mgr','accountant'], create:['admin','executive','fin_mgr'], update:['admin','executive','fin_mgr'], del:['admin'], defaultSort:'-date',
    fields:[
      F('code','رقم السحب','text',{auto:true,w:100}), F('date','التاريخ','date',{req:true,def:'today',imm:true}),
      F('partner','الشريك','ref',{ref:'partners',req:true,imm:true}), C('partner_name','اسم الشريك','text'),
      F('period','عن فترة','text',{w:90,hint:'الشهر اللي السحب منه (2026-11). سيبه فاضي لو السحب من رصيد متراكم.'}),
      F('amount','المبلغ','money',{req:true,fin:true}), F('cur','العملة','select',{opts:'currencies',def:'EGP',filter:'select'}),
      F('method','طريقة الصرف','select',{opts:'payment_methods',filter:'select'}),
      F('ref_no','مرجع التحويل / رقم الشيك','text'), F('receipt_doc','الإيصال / المستند','text',{hint:'رقم المستند في مستودع المستندات — شرط لما السحب يبقى «مصروف».'}),
      F('status','الحالة','select',{opts:'withdrawal_status',def:'مسودة',filter:'select'}),
      F('approved_by','اعتمده','text',{noform:true,hidden:true}), F('approved_at','تاريخ الاعتماد','text',{noform:true,hidden:true}),
      F('paid_by','صرفه','text',{noform:true,hidden:true}), F('paid_at','تاريخ الصرف','text',{noform:true,hidden:true}),
      F('note','ملاحظة','textarea',{group:'more'}) ],
    groups:{ more:'بيانات إضافية' }, hiddenGroups:['more'],
    badge_status:{ 'مسودة':G.grey,'بانتظار الاعتماد':G.warn,'معتمد':G.info,'مصروف':G.ok,'ملغى':'#BFBFBF' } },
};
// فصل الأقسام: المبيعات تشوف حالة نقلات عملائها من غير بيانات المورد وتكلفته وهامش الربح
const SUPPLIER_SIDE = ['supplier', 'supplier_name', 'broker', 'capital', 's_calc', 's_rate', 's_overnight', 's_det_rate', 's_det', 'det_free_load_s', 'det_free_unload_s', 'det_terms_s', 'det_days_s', 's_road', 's_tip', 'supplier_price', 's_custody', 's_office', 's_short', 'other_costs', 'margin', 'margin_pct', 'sinv', 's_payable', 'samt', 'srem', 'sst', 'settle_status', 'settled_by', 'settled_at', 'cash'];
for (const f of entities.operations.fields) if (SUPPLIER_SIDE.includes(f.k)) f.not = ['sales'];
// العملات: كل خانة مبلغ تقول عملتها في أي خانة من نفس السطر (f.cur)، فالواجهة تكتب العملة جنب المبلغ لو ليس جنيهًا، والمجاميع تبقى بالجنيه فقط
{ const ins = (e, after, ...fs) => { const a = entities[e].fields; a.splice(a.findIndex(f => f.k === after) + 1, 0, ...fs); };
  ins('rent_bills', 's_total', C('c_cur','عملة حساب العميل','text',{fin:true,group:'cur'}), C('s_cur','عملة حساب المورد','text',{fin:true,group:'cur',see:['operations'],not:['sales']}));
  ins('custody', 'amount', C('cur','العملة','text',{group:'cur'}));
  ins('shortages', 's_amount', C('c_cur','عملة حساب العميل','text',{fin:true,group:'cur',decideRead:true}), C('s_cur','عملة حساب المورد','text',{fin:true,group:'cur',not:['sales'],decideRead:true}));
  const CURF = {
    operations: { c_cur: ['c_rate','c_overnight','c_det_rate','c_det','c_road','c_div','client_price','c_vat_amt','c_custody','c_office','c_short','ins_price','ins_cost','ins_margin','cinv','camt','crem','margin','cash'], k_cur: ['commission','commission_amt','kinv','kamt','krem'], s_cur: ['s_rate','s_overnight','s_det_rate','s_det','s_road','s_div','s_tip','supplier_price','s_custody','s_office','s_short','sinv','s_payable','samt','srem','other_costs','capital'] },
    offers: { currency: ['price','unit_price','total','det_rate','exp_profit'], s_currency: ['det_rate_s','exp_cost','exp_capital'] },
    ledger: { currency: ['net','vat','total','invoice','payment','wht_base'] }, tax_payments: { currency: ['amount'] },
    rent_bills: { c_cur: ['c_rate','c_total','c_vat','c_inv'], s_cur: ['s_rate','s_total'] }, custody: { cur: ['amount'] }, shortages: { c_cur: ['claim','c_amount'], s_cur: ['s_amount'] } };
  for (const [e, m] of Object.entries(CURF)) for (const [ck, ks] of Object.entries(m)) for (const f of entities[e].fields) if (ks.includes(f.k)) f.cur = ck;
  for (const [e, k] of [['ledger', 'currency'], ['tax_payments', 'currency']]) entities[e].fields.find(f => f.k === k).group = 'cur';
  for (const e of ['ledger', 'tax_payments', 'rent_bills', 'custody', 'shortages']) { const d = entities[e]; d.groups = Object.assign({}, d.groups, { cur: 'العملة' }); d.hiddenGroups = [...(d.hiddenGroups || []), 'cur']; } }
// عمولة ديزل (قرار المالك 27 نوفمبر 2026): السعر المتفق عليه C. العربية بتاخد C × (1 − عمولة ديزل)،
// والعميل يدفع C + مصاريف إدارية (نسبة من C) + الضريبة. أي سعر العميل قبل الضريبة = سعر العربية × (1 + الإدارية) ÷ (1 − العمولة).
// بالنسب الحالية (7% و 3%): سعر العميل = سعر العربية × 1.03 ÷ 0.93.
function quoteMarkup(S) {
  // قرار main 2026-12-20: أي نسبة فلوس من مكان واحد — pricelayer.ratesFor. الإعدادين القديمين
  // COMMISSION-SETTINGS (٢٨ ديسمبر ٢٠٢٦): العمولة بقت ليها إعدادين بيحكموا الحساب — settings.commission_pct (النسبة)
  // و settings.commission_base (الأساس)، والاتنين من شاشة الإعدادات بصلاحية المالك. الإعدادين القدام
  // (dzl_comm_pct/admin_fee_pct) مابقوش مصدر حساب؛ وجودهم في الإعدادات مايغيّرش الرقم.
  const r = require('./pricelayer').ratesFor('single');
  const kk = r.comm_pct, aa = r.admin_pct;
  return (1 + aa) / (1 - kk) - 1;
}

// 2026-12-15 (قرار محمد): الشكل الذي يُعرض للعميل — gross_max_ton وempty_ton وmax_load_ton (بضاعة) محسوبة
function truckSpecs(lists) {
  const src = (lists && lists.truck_type_specs) || DEFAULT_LISTS.truck_type_specs || {};
  const out = {};
  for (const k of Object.keys(src)) {
    const v = src[k] || {};
    const g = Number(v.gross_kg) > 0 ? Number(v.gross_kg) : (Number(v.gross_max_ton) > 0 ? Math.round(Number(v.gross_max_ton) * 1000) : null);
    const e = Number(v.empty_kg) > 0 ? Number(v.empty_kg) : (Number(v.empty_ton) > 0 ? Math.round(Number(v.empty_ton) * 1000) : null);
    const ml = (g && e) ? (g - e) : (v.max_load_kg != null ? v.max_load_kg : (v.max_load_ton != null ? Math.round(Number(v.max_load_ton) * 1000) : null));
    out[k] = { axles: v.axles == null ? null : Number(v.axles), gross_kg: g, empty_kg: e, max_load_kg: ml, needs_confirm: v.needs_confirm !== false, is_boxed: v.is_boxed === true ? true : (v.is_boxed === false ? false : null) };
  }
  return out;
}
// 2026-12-17: نطاق النقلة — من الإعدادات لو المستخدم زوّد نطاق، والقايمة الافتراضية هي الاحتياطي
function tripScopes(lists) {
  const src = (lists && Array.isArray(lists.trip_scopes) && lists.trip_scopes.length) ? lists.trip_scopes : DEFAULT_LISTS.trip_scopes;
  return Array.isArray(src) ? src.slice() : [];
}


// 2026-12-17: أسماء أنواع الشاحنات بالإنجليزي — القايمة محفوظة عربي في الإعدادات، والواجهة الإنجليزية كانت بتعرضها عربي
const TRUCK_TYPES_EN = {"تريلا ستارة": "Curtain-side trailer", "تريلا جوانب (صندوق)": "Box-body trailer", "تريلا فرش (سطحة)": "Flatbed trailer", "تريلا قلاب": "Tipper trailer", "تريلا مبردة": "Refrigerated trailer", "تريلا حاويات": "Container trailer", "تريلا لوبد (معدات ثقيلة)": "Low-bed trailer", "تريلا صهريج": "Tanker trailer", "تريلا سيارات (ناقلة)": "Car carrier", "دينا": "Dyna light truck", "جامبو": "Jumbo truck", "ونش / رافعة": "Crane / recovery truck", "أخرى": "Other", "رأس": "Tractor unit", "فرداني": "Single-unit truck"};
const truckTypesI18n = (list) => (Array.isArray(list) ? list : []).map((n) => ({ name_ar: n, name_en: TRUCK_TYPES_EN[String(n || '').trim()] || String(n || '') }));

// دور seed (طلب وكيل الأمان عبر main، 2026-12-20): بيزرع بيانات اختبار على الكيانات التشغيلية بس.
// مش في BASE_ROLES عن قصد، فمش بيدخل في ALL — يعني مالوش قراءة تلقائية على users/settings/itperms.
// وممنوع عليه del على أي كيان، وممنوع عليه أي مسار اعتماد/تسوية/ترحيل (محروسة بدورها).
const SEED_ENTITIES = ['parties','operations','trucks','trailers','drivers','offers','tasks','ledger','expenses','shortages','custody','tax_payments','rent_bills'];
for (const _k of SEED_ENTITIES) {
  const _e = entities[_k]; if (!_e) continue;
  for (const _act of ['read', 'create', 'update']) {
    if (Array.isArray(_e[_act]) && !_e[_act].includes('seed')) _e[_act] = _e[_act].concat(['seed']);
  }
  if (Array.isArray(_e.del)) _e.del = _e.del.filter((r) => r !== 'seed');
}

module.exports = { isOpenLead, CLOSED_STAGES, tripScopes, truckSpecs, truckMinTons, billableQty, qtyInUnit, detBlockCharge, TRUCK_MIN_TONS_DEFAULT, quoteMarkup, DET_KINDS, DET_HOURLY, DET_CWAIT, DET_CNO, DETC_WAIT, DETC_OK, DETC_NO, detKindOf, detProfileError, detProfileClean, detHourly, detHoursAmount, detHourlyError, BASE_CUR, WHT_C, WHT_S, WHT_TYPES, PAY_C, PAY_S, TAX_VAT, TAX_WHT, TAX_SETTLE, VAT_YES, VAT_NO, VAT_OPEN, CYCLE_MONTH, CYCLE_ONCE, BILL_CYCLES, RENT_CALCS, RB_WAIT, RB_OK, RB_NO, RB_VOID, RENT_DUE, RENT_WAIT, RENT_OK, RENT_NONE, CALCS, CALC_LUMP, CALC_UNIT, QTY_NONE, QTY_WAIT, QTY_OK, QTY_NO, DEALS, DET_PLACES, DET_WAIT, DET_OK, DET_NO, LEAD, BASE_ROLES, DEPTS, MONEY, PRICING, FIN_ATTACH_KINDS, APPROVAL_BADGE, FOLLOW_BADGE, CLOSED_STAGES, MANAGERS, ATTACH_ENTITIES, ROLES, ALL, FINANCE, PARTY_TYPES, FIXED, DEFAULT_LISTS, DEFAULT_SETTINGS, LOAD_CATS, entities, truckTypesI18n };
