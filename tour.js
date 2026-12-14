'use strict';
// الجولات التفاعلية — امتداد لـ«دليل الخطوات»: نفس مراحل كل دور، بس خطوة خطوة على العناصر الحقيقية في الشاشة.
// التخزين في نفس جداول الدليل (user_guide_state + guide_events) عشان مفيش جدول جديد ومفيش ترحيل بيانات.
const D = require('./db');
const G = require('./guide');

// رحلة العميل: إنشاء طلب نقل — العناصر دي موجودة فعلاً في /client/ (app.js: portalHome + portalForm)
const ORDER_STEPS = [
  { title: 'دي شاشتك', body: 'أهلاً بيك. من هنا بتشوف كل شحنة جارية أو خلصت، وأي عروض أسعار جديدة توصلك.', route: '#/home', target: { sel: '.dz-hello' } },
  { title: 'اطلب نقل', body: 'دوس على «طلب نقل جديد» عشان تفتح فورم الطلب. هنمشي عليه خطوة خطوة.', target: { sel: 'a.card.go[href="#/request"]' }, advance: { click: { sel: 'a.card.go[href="#/request"]' }, wait: '.modal .field' } },
  { title: 'مكان التحميل', body: 'اكتب المكان اللي هنحمّل منه البضاعة. المدينة والمنطقة كفاية، ولو فيه عنوان بالتفصيل اكتبه.', target: { label: 'مكان التحميل' } },
  { title: 'مكان التسليم', body: 'والمكان اللي رايح له الشحنة. ده اللي بيتحسب عليه المسار والسعر.', target: { label: 'مكان التسليم' } },
  { title: 'نوع البضاعة', body: 'اكتب نوع البضاعة (مواد بناء، أجهزة، أغذية…) عشان المورد يعرف يشحن إيه ويجهّز العربية الصح.', target: { label: 'نوع البضاعة' } },
  { title: 'الحمولة', body: 'الوزن بالطن. الرقم ده أهم حاجة في التسعير، فاكتبه صح.', target: { label: 'الحمولة' } },
  { title: 'عدد الشاحنات', body: 'لو البضاعة كبيرة على شاحنة واحدة، زوّد العدد. سيبها فاضية لو شاحنة واحدة.', target: { label: 'عدد الشاحنات' } },
  { title: 'ملاحظات', body: 'ميعاد التحميل، أي اشتراطات، ورقم تواصل. أي تفاصيل تفيد المورد اكتبها هنا.', target: { label: 'ملاحظات' } },
  { title: 'إرسال للمراجعة', body: 'دوس هنا وخلاص. الطلب بيروح للشركة تراجعه، وبعدها بيتوزّع على الموردين.', target: { text: 'إرسال للمراجعة' }, advance: { click: { text: 'إغلاق' }, wait: '#pmain .p-list' } },
  { title: 'تابع طلبك', body: 'من «طلباتي» بتتابع حالة الطلب. أول ما العروض توصل هتلاقي زرار تختار منه العرض المناسب.', target: { sel: ['#pmain .p-list .ship', '#pmain .p-list'] } }
];


// ---------- المراحل اللي بعد الطلب (العميل) ----------
// ملاحظة: العناصر دي مأخوذة من كود الشاشات نفسه (portalRequests / portalShipment / portalAccount)،
// ومحتاجة تمريرة واحدة على التطبيق الحقيقي قبل ما تتفتح للمستخدمين.
const OFFERS_STEPS = [
  { title: 'العروض بتوصل هنا', body: 'أول ما الموردين يبعتوا أسعارهم، هتلاقيها تحت طلبك في «طلباتي».', route: '#/requests', target: { sel: ['.c-offers', '#pmain .p-list'] } },
  { title: 'السعر', body: 'ده سعر الشاحنة الواحدة. لو طلبت أكتر من شاحنة، السعر بيتضرب في العدد.', target: { sel: '.c-offer .c-offer-p' } },
  { title: 'تفاصيل العرض', body: 'كام شاحنة متاحة، من إمتى، وده مورد جديد ولا نفّذ معانا قبل كده، ونسبة التزامه بالميعاد.', target: { sel: '.c-offer .c-offer-b' } },
  { title: 'اقبل', body: 'لو العرض مناسب، دوس «اقبل». هيطلب منك تأكيد السعر قبل ما يتسجل.', target: { sel: '.c-offer .q-acts .btn.gold' } },
  { title: 'أو ارفض', body: 'مش مناسب؟ «ارفض» واكتب السبب. مش لازم تقبل أول عرض — استنى أحسن منهم.', target: { sel: '.c-offer .q-acts .btn.ghost' } },
  { title: 'بعد ما تختار', body: 'الاختيار بيتسجل، والمورد قدامه وقت محدود يأكد. لو اعتذر هيوصلك تنبيه تختار غيره.', target: { sel: ['.c-offer.on', '.c-offers'] } }
];

const TRUCK_STEPS = [
  { title: 'الرحلات اللي مستنية موافقتك', body: 'الرحلات اللي محتاجة قرار منك بتطلع فوق في القائمة.', route: '#/home', target: { sel: '#pmain .p-list a.ship' }, advance: { click: { sel: '#pmain .p-list a.ship' }, wait: '.truck-ok' } },
  { title: 'بيانات السيارة والسائق', body: 'راجع لوحة الشاحنة ونوعها والسائق قبل ما توافق.', target: { sel: '.truck-ok .info' } },
  { title: 'موافق على السيارة', body: 'دوس هنا عشان الرحلة تبدأ. من غير موافقتك الرحلة مش هتتحرك.', target: { sel: '.truck-ok .dz-acts .btn.gold' } },
  { title: 'أو ارفض', body: 'لو السيارة مش مناسبة، ارفض واكتب السبب، وهنرشّح لك غيرها.', target: { sel: '.truck-ok .dz-acts .btn.ghost' } }
];

const TRACK_STEPS = [
  { title: 'رحلاتك', body: 'كل رحلة بتظهر بكودها وحالتها، والسعر والمتبقي عليك. دوس عليها تفتح تفاصيلها.', route: '#/home', target: { sel: '#pmain .p-list a.ship' }, advance: { click: { sel: '#pmain .p-list a.ship' }, wait: '#pmain .dz-back' } },
  { title: 'مراحل التنفيذ', body: 'والأربع مراحل اللي بتهمك كمتابعة: جاري التنفيذ ← تم التحميل ← في الطريق ← تم التسليم.', target: { sel: '#pmain .steps' } },
  { title: 'الخريطة', body: 'لو الشاحنة بتبعت موقعها، بتشوفها هنا لحظة بلحظة مع سرعتها وآخر تحديث. لو مش بتبعت، الشاشة دي مش بتظهر.', target: { sel: '.map.small' } },
  { title: 'بيانات الرحلة', body: 'البضاعة والحمولة ولوحة الشاحنة والسائق وتليفونه — تقدر تتصل بيه أو تكلّمه واتساب من هنا.', target: { sel: '#pmain .panel .info' } },
  { title: 'حساب الرحلة', body: 'تفصيل السعر: النقلة والعمولة والإضافات، والمتبقي عليك، وحالة السداد.', target: { sel: '#pmain table.mini' } }
];

const ACCOUNT_STEPS = [
  { title: 'كشف حسابك', body: 'من «حسابي» تفتح كشف الحساب: المستحق، والمتأخر، واللي تحت التسوية بعد إثبات التسليم.', route: '#/account', target: { sel: '#pmain .cards' } },
  { title: 'الحركات', body: 'كل فاتورة ودفعة بتظهر بالتاريخ. تقدر تطبع الكشف من هنا.', target: { sel: '#pmain table' } }
];

// ---------- الشريك: مالك شاحنة / مورد (بوابة /supplier/) ----------
// العناصر مأخوذة من شاشات البوابة الحقيقية (portalRoute في app.js: #/trucks #/quotes #/drivers #/account #/shipment/<code>)
const SUP_TRUCKS = [
  { title: 'شاحناتك', body: 'كل شاحنة سجّلتها بتظهر هنا بكودها ولوحاتها. الشركة لازم تعتمدها قبل ما تشتغل عليها.', route: '#/trucks', target: { sel: '#pmain .dz-h1' } },
  { title: 'أضف شاحنة', body: 'من هنا تسجّل لوحة الرأس والمقطورة ونوع الشاحنة والحمولة، وترفع صور التراخيص والتأمين.', target: { text: 'إضافة شاحنة' } },
  { title: 'حالة الاعتماد', body: 'عمود «الموافقة» بيقول الشاحنة معتمدة ولا لسه، وخانة التراخيص بتوريك أقرب تاريخ انتهاء وكام يوم باقي.', target: { sel: '#pmain .tbl table' } }
];

const SUP_QUOTES = [
  { title: 'طلبات عروض الأسعار', body: 'الشركة بتطلب سعرك على نقلات جدّ. كل طلب جديد بيوصلك هنا، ولو فعّلت الإشعارات يوصلك على الموبايل.', route: '#/quotes', target: { sel: '#pmain .dz-hello' } },
  { title: 'تفاصيل الطلب', body: 'كل كارت فيه كود الطلب وتاريخه ونوع البضاعة والحمولة وعدد الشاحنات المطلوبة.', target: { sel: '#pmain .p-list .q-card .muted' } },
  { title: 'الطلب كامل', body: 'الكارت بيوريك المسافة، سعرك الحالي، ومتاح من إمتى، وزرارين: تعديل السعر أو رفض الطلب.', target: { sel: '#pmain .p-list .q-card' } }
];

const SUP_PRICE = [
  { title: 'سعرك الحالي', body: 'ده السعر اللي انت حاطه على الطلب. لو الشركة شافته مناسب هتختارك وتوصلك رحلة مسندة.', route: '#/quotes', target: { sel: '#pmain .q-card .ship-m' } },
  { title: 'عدّل السعر', body: 'دوس «تعديل السعر» تفتح خانة السعر والتفاصيل. لو الطلب مش مناسب خالص، ارفضه وكتب السبب.', target: { text: 'تعديل السعر' }, advance: { click: { text: 'تعديل السعر' }, wait: '.overlay .modal' } },
  { title: 'السعر', body: 'اكتب سعرك بالجنيه. ده اللي هيتحاسب عليه، فخليه شامل كل حاجة.', target: { label: 'السعر (جنيه) *' } },
  { title: 'طريقة الحساب', body: 'اختار السعر محسوب إزاي: للنقلة كلها، ولا بالطن، ولا بالكيلو. ده بيحدد شكل التسوية بعد كده.', target: { label: 'السعر محسوب' } },
  { title: 'عدد الشاحنات', body: 'كام شاحنة تقدر توفرها على الطلب ده، ومتاح من إمتى.', target: { label: 'عدد الشاحنات اللي تقدر توفرها' } },
  { title: 'احفظ', body: 'لما تخلص دوس «حفظ السعر الجديد»، وعرضك بيروح للشركة على طول.', target: { text: 'حفظ السعر الجديد' } }
];

const SUP_ASSIGN = [
  { title: 'رحلاتي', body: 'أهلاً بيك. من هنا بتشوف رحلاتك: الجارية والمنتهية، والمستحق لك على الشركة.', route: '#/home', target: { sel: '#pmain .dz-hello' } },
  { title: 'الكروت', body: 'نظرة سريعة: كام رحلة جارية، وكام خلصت، وإجمالي المستحق والمتأخر.', target: { sel: '#pmain .cards' } },
  { title: 'الرحلة', body: 'كل رحلة بكودها ومسارها وحالتها. دوس عليها تفتح تفاصيلها وتنفّذ مرحلتها.', target: { sel: '#pmain .p-list .ship' } },
  { title: 'الفلاتر', body: 'فلتر الرحلات بالحالة أو بالمسار عشان توصل للي بتدور عليه بسرعة.', target: { sel: '#pmain .dz-grid .bar' } }
];

const SUP_DRIVERS = [
  { title: 'السائقين', body: 'سجّل سائقينك هنا واربطهم بشاحناتك. الشركة لازم تعتمد السائق قبل ما يسوق.', route: '#/drivers', target: { sel: '#pmain .dz-h1' } },
  { title: 'أضف سائق', body: 'اكتب الاسم والتليفون والرقم القومي ورقم الرخصة ودرجتها وتاريخ انتهائها.', target: { text: 'إضافة سائق' } },
  { title: 'الحالة والموافقة', body: 'عمود الموافقة بيقول السائق معتمد ولا لسه، وخانة الرخصة بتوريك تاريخ الانتهاء.', target: { sel: '#pmain .tbl table' } },
  { title: 'أنا سايق', body: 'لو انت اللي هتسوق بنفسك، من هنا تسجّل نفسك كسائق على نفس الحساب.', target: { text: 'أنا سايق' } }
];

const SUP_TRACK = [
  { title: 'رحلاتك', body: 'اختار الرحلة الجارية عشان تتابعها مرحلة بمرحلة.', route: '#/home', target: { sel: '#pmain .p-list .ship' }, advance: { click: { sel: '#pmain .p-list .ship' }, wait: '#pmain .dz-back' } },
  { title: 'المرحلة من ١٢', body: 'الشريط ده بيقول الرحلة وصلت في أنهي مرحلة من ١٢، وإيه المرحلة الجاية.', target: { sel: '#pmain .dz-stages12' } },
  { title: 'مراحل التنفيذ', body: 'والأربع مراحل اللي بتهمك: جاري التنفيذ ← تم التحميل ← في الطريق ← تم التسليم.', target: { sel: '#pmain .steps' } },
  { title: 'موقع الشاحنة', body: 'لو الشاحنة بتبعت موقعها بتشوفها هنا لحظة بلحظة. لو مش بتبعت، الشاشة دي مش بتظهر.', target: { sel: '#pmain .map.small' } },
  { title: 'بيانات الرحلة', body: 'البضاعة والحمولة ولوحة الشاحنة والسائق وتليفونه.', target: { sel: '#pmain .panel .info' } },
  { title: 'حساب الرحلة', body: 'النولون والإجمالي والمتبقي، وحالة السداد (تحت التسوية لحد ما التسليم يتأكد).', target: { sel: '#pmain table.mini' } }
];

// s7: «تابع التسليم» — إثبات التسليم (صور + توقيع POD) بيتعمل من تطبيق السائق، والمورد بيشوف الحالة هنا.
// طلب مؤجل (05/12): شاشة مستندات للمورد جوه البوابة — مش موجودة دلوقتي، مش بنضيفها في الجولة.
const SUP_DELIVERY = [
  { title: 'افتح الرحلة', body: 'من رحلاتك، دوس على الرحلة اللي في مرحلة التسليم عشان تتابع حالتها.', route: '#/home', target: { sel: '#pmain .p-list .ship' }, advance: { click: { sel: '#pmain .p-list .ship' }, wait: '#pmain .dz-back' } },
  { title: 'مرحلة التسليم', body: 'شريط المراحل بيوريك الرحلة وصلت فين، وإمتى مرحلة التسليم تكون خلصت.', target: { sel: '#pmain .dz-stages12' } },
  { title: 'نفّذ المرحلة', body: 'لما تكون مرحلة التسليم دورك، من هنا بتنفّذها. صور التسليم وتوقيع العميل (POD) بيترفعوا من تطبيق السائق، والشركة بتشوفهم على الرحلة.', target: { text: 'تنفيذ المرحلة' } }
];

const SUP_ACCOUNT = [
  { title: 'كشف حسابك', body: 'من «كشف الحساب» بتشوف المستحق لك على الشركة، والدفعات، واللي تحت التسوية.', route: '#/account', target: { sel: '#pmain .cards' } },
  { title: 'الحركات', body: 'كل رحلة ببنودها: النولون والعهدة والعجز والدفعة والقيمة النهائية والرصيد.', target: { sel: '#pmain .tbl.stmt table' } },
  { title: 'طباعة / PDF', body: 'تقدر تطبع الكشف أو تحمّله PDF وتبعته للمحاسب عندك.', target: { text: 'طباعة / PDF' } },
  { title: 'تحت التسوية', body: 'الرحلات اللي لسه تحت التسوية مش مستحقة بعد لحد ما التسليم يتأكد.', target: { sel: '#pmain .stmt-note' } }
];


// ---------- الموظفين: العمليات (بوابة /staff/) ----------
// العناصر مأخوذة من شاشات لوحة الإدارة الحقيقية (main.main): #/offers #/quotes #/operations #/tracking #/shortages
const OPS_REVIEW = [
  { title: 'الطلبات والعروض', body: 'كل طلب جديد من العملاء بيوصل هنا. من الشاشة دي بتدير الرحلة من أول تسعير لحد أمر الشغل.', route: '#/offers', target: { sel: 'main.main .head' } },
  { title: 'الملخص', body: 'الكروت فوق بتقول كام عرض مفتوح وقيمته، وكام مستني رد العميل، وكام محتاج متابعة.', target: { sel: 'main.main .cards.ins-row' } },
  { title: 'أعمدة المراحل', body: 'الأعمدة هي مراحل العرض: جديد ← قيد التسعير ← مرسل للعميل ← تفاوض ← تم الاتفاق. اسحب الكارت من عمود لعمود.', target: { sel: 'main.main .kboard' } },
  { title: 'كارت الطلب', body: 'الكارت فيه كود الطلب والعميل والمسار والبضاعة وعدد الشاحنات. دوس عليه تفتح تفاصيله وتسعّره.', target: { sel: '.kcol .kcard' } }
];

const OPS_QUOTES = [
  { title: 'عروض الموردين', body: 'من هنا بتطلب سعر من الموردين وتتابع ردودهم على كل طلب.', route: '#/quotes', target: { sel: 'main.main .head' } },
  { title: 'الكروت', body: 'نظرة سريعة: طلبات عليها عروض مفتوحة، طلبات عند العميل يختار، ردود محتاجة قرار، وموردين لسه ما ردوش، وفايت ميعاد ردهم.', target: { sel: 'main.main .cards' } },
  { title: 'جدول الطلبات', body: 'الطلب وخط السير والحالة وآخر ميعاد للرد وعدد الموردين اللي اتبعتلهم — وتحت جدول متابعة الموردين واحد واحد.', target: { sel: 'main.main .panel .tblin' } }
];

const OPS_SEND = [
  { title: 'من التسعير للإرسال', body: 'لما تحدد السعر، الكارت بيتنقل من «قيد التسعير» لـ«مرسل للعميل» عشان العميل يختار.', route: '#/offers', target: { sel: 'main.main .head' } },
  { title: 'أعمدة العرض', body: 'تابع كل عرض في أنهي عمود: مرسل للعميل، تفاوض، تم الاتفاق، أو مرفوض.', target: { sel: 'main.main .kboard' } },
  { title: 'كارت العرض', body: 'من الكارت بتفتح العرض وتشوف السعر اللي راح للعميل وحالة ردّه.', target: { sel: '.kcol .kcard' } },
  { title: 'مستنية رد العميل', body: 'الكارت ده بيعدّ العروض اللي مستنية رد العميل — دي اللي محتاجة متابعة منك.', target: { sel: 'main.main .cards.ins-row' } }
];

const OPS_ASSIGN = [
  { title: 'العمليات المنفذة', body: 'كل نقلة اتفق عليها العميل بتتحول لعملية هنا، ومنها بتسند العربية والسائق.', route: '#/operations', target: { sel: 'main.main .head' } },
  { title: 'الفلاتر', body: 'فلتر بالحالة: تم التسليم، جاري التنفيذ، مقطوعة... عشان توصل للعمليات اللي محتاجة تدخل.', target: { sel: 'main.main .bar' } },
  { title: 'الجدول', body: 'كود العملية والعميل والمسار والتاريخ والحالة والسعر.', target: { sel: 'main.main .tbl' } },
  { title: 'صف العملية', body: 'دوس على العملية تفتح تفاصيلها وتختار المالك أو الوكيل والعربية والسائق.', target: { sel: 'main.main .tbl tbody tr' } }
];

const OPS_TRACK = [
  { title: 'خريطة التتبع', body: 'الرحلات الجارية بتظهر على الخريطة، وموقعها بييجي من موبايل السائق.', route: '#/tracking', target: { sel: 'main.main .head' } },
  { title: 'الرحلات الجارية', body: 'قائمة الرحلات الجارية وحالتها، وكام واحد منهم بيبعت موقع مباشر دلوقتي.', target: { sel: '.trk-side' } },
  { title: 'الخريطة', body: 'لو السائق قافل التطبيق أو الشبكة قطعت، العربية مش هتظهر مباشر — الحالة بتتحدث لما يرجع يبعت.', target: { sel: '.trk-main' } }
];

const OPS_SHORT = [
  { title: 'العجز', body: 'بلاغات العجز: بضاعة ناقصة أو تالفة. من هنا بتقرر الخصم أو التعويض قبل التسوية.', route: '#/shortages', target: { sel: 'main.main .head' } },
  { title: 'الفلاتر', body: 'فلتر بالحالة — معتمد أو ملغى — عشان تشوف اللي لسه محتاج قرار.', target: { sel: 'main.main .bar' } },
  { title: 'الجدول', body: 'رقم البلاغ والتاريخ والحالة والنقلة والمبلغ. من التفاصيل بتعتمد أو تلغي.', target: { sel: 'main.main .tbl' } }
];

// ---------- بوابة الموظفين: المحاسب (ac1..ac4) ----------
// العناصر دي متأكدة من الـ DOM الحقيقي على بوابة الموظفين 05/12 — بس لسه محتاجة تمريرة بعيني على حساب محاسب.
const AC_SETTLE = [
  { title: 'العمليات المنفذة', body: 'دي شاشة المحاسب الأساسية: كل النقلات اللي اتنفذت وحالتها المالية. من هنا بتبدأ مراجعة التسوية.', route: '#/operations', target: { sel: 'main.main .head' } },
  { title: 'فلتر الحالة المالية', body: 'الفلاتر بتقسم الشغل: تم التسليم، جاري التنفيذ، مقفلة مالياً، ملغاة. ابدأ باللي «تم التسليم» عشان تراجع حسابه.', target: { sel: 'main.main .chips' } },
  { title: 'افتح النقلة', body: 'دوس على كود النقلة يفتح تفاصيلها. جوه التفاصيل فيه تاب «الحسابات» وتاب «التسوية».', target: { sel: 'main.main .tbl' } }
];

const AC_APPROVE = [
  { title: 'التسوية بتتعمل جوه النقلة', body: 'مفيش شاشة تسوية لوحدها — التسوية جزء من تفاصيل النقلة نفسها. دوس على كود النقلة من الجدول.', route: '#/operations', target: { sel: 'main.main .tbl' } },
  { title: 'شروط استحقاق المورد', body: 'المورد مش بيستحق الصرف إلا بعد ٣ حاجات: تسليم الرحلة، رفع إثبات التسليم، واعتماد التسوية من الحسابات. لو واحدة ناقصة، التسوية بتقول «غير مستحق بعد».', target: { sel: 'main.main .head' } }
];

const AC_PAY = [
  { title: 'الحسابات', body: 'كل حركة مالية بتتسجل هنا: فواتير، تحصيل من عميل، سداد لمورد.', route: '#/ledger', target: { sel: 'main.main .head' } },
  { title: 'أنواع الحركات', body: 'التابات بتفصل الحركات عن العُهد عن فواتير الإيجار. اختار النوع اللي بتسجله.', target: { sel: 'main.main .acc-tabs' } },
  { title: 'جدول الحركات', body: 'رقم الحركة والتاريخ والنوع والطرف والمبلغ. من «+ جديد» بتسجّل سداد أو تحصيل، ومن هنا بتتابع اللي اتسجل.', target: { sel: 'main.main .tbl' } }
];

const AC_CLOSE = [
  { title: 'اللي اتقفل مالياً', body: 'من فلتر «مقفلة مالياً» بتشوف النقلات اللي حسابها خلص واتقفل — دي اللي مش هتتعدل تاني.', route: '#/operations', target: { sel: 'main.main .chips' } },
  { title: 'كشف الحساب', body: 'من كشف الحساب بتختار طرف (عميل أو مورد) وتشوف كل حركاته، وتطبعه PDF لو محتاج.', route: '#/statement', target: { sel: 'main.main .head' } }
];

// ---------- بوابة الموظفين: الإداري (ad1..ad4) ----------
const AD_USERS = [
  { title: 'المستخدمين', body: 'من هنا بتضيف مستخدم جديد وتشوف كل مستخدمي النظام ودور كل واحد.', route: '#/users', target: { sel: 'main.main .head' } },
  { title: 'أضف مستخدم', body: 'دوس «+ مستخدم» واكتب الاسم والدور وكلمة المرور. الدور هو اللي بيحدد كل حاجة المستخدم يشوفها.', target: { sel: 'main.main .head button.btn' } },
  { title: 'الجدول', body: 'المستخدم والاسم والدور والموظف المرتبط. من هنا بتراجع الحسابات وتعدّل أدوارها.', target: { sel: 'main.main .tbl' } }
];

const AD_PRICING = [
  { title: 'التسعير', body: 'شاشة التسعير هي اللي بتحكم سعر كل نقلة في النظام كله.', route: '#/pricing', target: { sel: 'main.main .head' } },
  { title: 'الحاسبة', body: 'من هنا بتجرّب السعر قبل ما تحفظه: تغيّر المسافة والحمولة وتشوف الناتج على طول.', target: { sel: 'main.main .ed-side' } },
  { title: 'شرائح المسافة', body: 'كل شريحة لها سعر أساسي وسعر لكل كيلومتر. الشرائح دي هي أساس تسعير أي طلب جديد.', target: { sel: 'main.main .ed-main' } },
  { title: 'احفظ', body: 'بعد أي تعديل دوس «حفظ التسعير». من غير الحفظ التغيير مش بيتطبق على الطلبات الجديدة.', target: { sel: 'main.main .head button.btn:not(.ghost)' } }
];

const AD_ALERTS = [
  { title: 'لوحة التنبيهات', body: 'أول ما تدخل بتشوف أرقام اليوم: الإيراد المحقق والمؤجل وعدد النقلات. الأرقام دي بتتحدث مع كل حركة.', route: '#/dashboard', target: { sel: 'main.main .dz-kpis' } },
  { title: 'محتاج تدخلك', body: 'الحاجات اللي مستنية قرار منك بتتجمع هنا: موافقات، بيانات ناقصة، أو حساب محتاج تفعيل.', target: { sel: 'main.main .dz-two' } },
  { title: 'أرقام الفترة', body: 'من هنا بتغيّر الفترة (الشهر الحالي أو فترة تانية) وتشوف نفس الأرقام عليها.', target: { sel: 'main.main .dash-period' } }
];

const AD_AUDIT = [
  { title: 'سجل التغييرات', body: 'سجل النشاط مقفول على الكل، حتى الأدمن الكامل. اللي بيفتحه منحة ٣٠ يوم من المالك من شاشة صلاحيات IT. القفل ده مقصود مش عطل، وبيتعرض مين عمل إيه وامتى في النظام.', route: '#/audit', target: { sel: 'main.main' } }
];


// ---------- السائق (d1..d6) ----------
// الشاشة دي شاشة واحدة (الرئيسية) فيها كارت الرحلة وكل أزرار المراحل، ومستندات في #/docs
const DRV_TRIP = [
  { title: 'رحلتك الحالية', body: 'أول ما الشركة تسند لك رحلة بتظهر هنا: من فين لفين، والشاحنة، والبضاعة، وكود الرحلة.', route: '#/home', target: { sel: 'main.p-main .drv-trip' } },
  { title: 'مراحل الرحلة', body: 'أربع مراحل: جاري التنفيذ ← تم التحميل ← في الطريق ← تم التسليم. المرحلة اللي إنت فيها بتظهر ملوّنة.', target: { sel: 'main.p-main .drv-trip .steps' } },
  { title: 'لو لسه مش مربوط بشاحنة', body: 'لو مفيش رحلة، من هنا بتطلب ربط شاحنة من صاحبها، وهو اللي يوافق.', target: { sel: 'main.p-main .dz-link' } }
];

const DRV_CUSTODY = [
  { title: 'عهدة الرحلة', body: 'لو الرحلة فيها عهدة، لازم تأكد إنك استلمتها قبل ما تتحرك. من غير التأكيد مش هتقدر تحدّث المرحلة.', route: '#/home', target: { sel: 'main.p-main .drv-trip' } },
  { title: 'أكدت استلام العهدة', body: 'دوس هنا بعد ما تستلم العهدة بيدك. التأكيد بيتسجل باسمك ووقته.', target: { sel: 'main.p-main .drv-trip .btn.big' } }
];

const DRV_LOAD = [
  { title: 'تم التحميل', body: 'بعد ما الشاحنة تتحمّل، دوس هنا عشان المرحلة تتحدث للشركة والعميل.', route: '#/home', target: { sel: 'main.p-main .drv-trip .btn.big.gold' } },
  { title: 'الوزن والمستند', body: 'وزن التحميل وصورة مستند الاستلام بيتسجلوا في مستندات الرحلة، ومستحق الرحلة مش بيتصرف من غيرهم.', target: { sel: 'main.p-main .drv-trip' } }
];

const DRV_ROAD = [
  { title: 'شارك موقعك', body: 'دوس هنا عشان الشركة والعميل يتابعوا مكان الشاحنة. سيب الشاشة مفتوحة طول الطريق.', route: '#/home', target: { sel: 'main.p-main .drv-share' } },
  { title: 'اتحركت بالحمولة', body: 'لما تتحرك، دوس هنا والمرحلة تبقى «في الطريق».', target: { sel: 'main.p-main .drv-trip .btn.big.gold' } }
];

const DRV_DELIVER = [
  { title: 'وصلت وسلّمت', body: 'آخر مرحلة: دوس هنا بعد التسليم. الرحلة بتتقفل ومشاركة الموقع بتقف لوحدها.', route: '#/home', target: { sel: 'main.p-main .drv-trip .btn.big.gold' } },
  { title: 'إثبات التسليم', body: 'ارفع صورة الإيصال الموقّع من العميل. من غيره مستحق الرحلة مش بيتصرف.', target: { sel: 'main.p-main .p-list' } }
];

const DRV_EXP = [
  { title: 'مستندات الرحلة', body: 'من هنا بترفع إيصالات مصروفات الطريق (بنزين، كارتة، تصاريح) على الرحلة.', route: '#/docs', target: { sel: 'main.p-main' } }
];

// ---------- الوكيل (a1..a5) ----------
const AG_RECRUIT = [
  { title: 'سجّل باسمك', body: 'من هنا بتاخد رابط التسجيل بتاعك. أي سائق أو صاحب عربية يسجل من الرابط ده بيتحسب لك.', route: '#/home', target: { sel: 'main.p-main .panel .doc' } },
  { title: 'رابط الموردين', body: 'وفيه رابط تاني لأصحاب السيارات والموردين. ابعت كل رابط للناس الصح.', target: { sel: 'main.p-main .panel .doc:nth-of-type(2)' } }
];

const AG_LINK = [
  { title: 'الربط', body: 'لما حد يسجل من رابطك، بيتضاف تحت اسمك. الربط النهائي بيتم بموافقة صاحب الشاحنة.', route: '#/home', target: { sel: 'main.p-main .panel:nth-of-type(4)' } }
];

const AG_APPROVE = [
  { title: 'السائقين والملاك بتوعك', body: 'كل اللي سجلوا من رابطك بيظهروا هنا بالكود والاسم والنوع وحالة الاعتماد.', route: '#/home', target: { sel: 'main.p-main .panel:nth-of-type(4)' } }
];

const AG_TRIPS = [
  { title: 'نقلاتهم المتسلّمة', body: 'كل نقلة اتسلّمت لسائق أو صاحب عربية من اللي سجلوا باسمك، وقيمتها وعمولتك منها.', route: '#/home', target: { sel: 'main.p-main .panel:nth-of-type(5)' } }
];

const AG_EARN = [
  { title: 'عمولتك', body: 'الكروت فوق بتقول المستحق اللي لسه ما اتصرفش وإجمالي عمولتك وعدد الشغالين من اللي سجلوا باسمك.', route: '#/home', target: { sel: 'main.p-main .cards' } },
  { title: 'المدفوع لك', body: 'وكل دفعة اتصرفت لك بتتسجل هنا بالتاريخ والمبلغ.', target: { sel: 'main.p-main .panel:nth-of-type(6)' } }
];

// ---------- المدير التنفيذي (e1..e3) ----------
const EX_APPROVE = [
  { title: 'الموافقات', body: 'كل حاجة مستنية قرار منك بتتجمع هنا: حسابات جديدة، وسجلات محتاجة موافقة.', route: '#/approvals', target: { sel: 'main.main .head' } },
  { title: 'طلبات إنشاء الحسابات', body: 'كل حساب جديد بيفتح هنا. دوس على الطلب تشوف بياناته وتوافق أو ترفض.', target: { sel: 'main.main .sg-list' } },
  { title: 'بيانات متكررة', body: 'النظام بيمنع تسجيل نفس الرخصة أو المستند مرتين، والمكرر بيتسجل هنا عشان تراجعه.', target: { sel: 'main.main .panel.dupes' } }
];

const EX_REPORTS = [
  { title: 'الأرقام', body: 'الإيراد المحقق والمؤجل والمستحق على العملاء ومستحق الملاك. الأرقام دي بتتحدث مع كل حركة.', route: '#/dashboard', target: { sel: 'main.main .dz-kpis' } },
  { title: 'محتاج تدخلك', body: 'الحاجات اللي مستنية قرار إداري بتظهر هنا.', target: { sel: 'main.main .dz-two' } },
  { title: 'الفترة', body: 'غيّر الفترة من هنا وكل الأرقام بتتحسب عليها.', target: { sel: 'main.main .dash-period' } }
];

const EX_PERF = [
  { title: 'تقييم الأطراف', body: 'درجة من ١٠٠ لكل عميل ومورد وسائق، على الالتزام والمواعيد والمستندات.', route: '#/ratings', target: { sel: 'main.main .head' } },
  { title: 'الفلترة', body: 'اختار العملاء أو الموردين أو السائقين عشان تشوف تقييم كل نوع لوحده.', target: { sel: 'main.main .chips' } },
  { title: 'المتوسط والتوزيع', body: 'متوسط التقييم، وكام قوي وكام ضعيف، وكام لسه من غير تقييم.', target: { sel: 'main.main .cards' } },
  { title: 'التفاصيل', body: 'كل طرف ودرجته وتفاصيل اللي حسبت عليه الدرجة.', target: { sel: 'main.main .wo-list' } }
];


// ---------- العميل: الموافقة على العرض (c4) ----------
const ACCEPT_STEPS = [
  { title: 'عروضك', body: 'لما الموردين يبعتوا أسعارهم على طلبك، بتظهر هنا تحت الطلب. اختار اللي يناسبك.', route: '#/requests', target: { sel: ['.c-offers', '#pmain .p-list'] } },
  { title: 'السعر والتفاصيل', body: 'سعر الشاحنة الواحدة، وكام شاحنة متاحة، ومن إمتى، ونسبة التزام المورد بالمواعيد.', target: { sel: '.c-offer .c-offer-p' } },
  { title: 'وافق', body: 'لو العرض مناسب، دوس «اقبل». هيطلب منك تأكيد السعر قبل ما يتسجل الاتفاق.', target: { sel: '.c-offer .q-acts .btn.gold' } },
  { title: 'أو ارفض', body: 'مش مناسب؟ «ارفض» واكتب السبب، وهنرشّح لك غيره. مش لازم تقبل أول عرض.', target: { sel: '.c-offer .q-acts .btn.ghost' } }
];

// ---------- الشركة: أضف موظفين وصلاحيات (co2) ----------
const TEAM_STEPS = [
  { title: 'فريقك', body: 'من هنا بتضيف موظفي الشركة، وكل موظف بياخد اسم مستخدم وكلمة مرور مؤقتة تغيّرها أول دخول.', route: '#/me',   target: { sel: '#pmain .panel.team' } },
  { title: 'الصلاحيات', body: 'لكل موظف بتحدد إيه اللي يشوفه ويعمله: طلب نقل، متابعة، فواتير، أو موافقة على السيارة.', target: { sel: '#pmain .panel.team .chk' } },
  { title: 'الموافقة', body: 'الحساب مش بيشتغل على طول: بيستنى موافقة الشركة، وبعدها بيقدر يدخل.', target: { sel: '#pmain .panel.team' } }
];

// مفتاح الجولة = كود خطوة الدليل (co3 للشركة، c2 للفرد) عشان الجولة تبقى نفس المرحلة بالظبط
const TOURS = {
  company: {
    co3: { title: 'اعمل طلب نقل', steps: ORDER_STEPS },
    co4: { title: 'اختار عرض السعر', steps: OFFERS_STEPS, manual: true },
    co5: { title: 'وافق على السيارة', steps: TRUCK_STEPS, manual: true },
    co6: { title: 'تابع شحنتك', steps: TRACK_STEPS, manual: true },
    // co7 «راجع كشف الحساب» متشال مؤقتاً (05/12): بوابة الشركة مفيهاش شاشة كشف حساب
    // ولا راوت #/account — الراوت بيرجع للرئيسية. بند ناقص في خطة العمل، مش جولة.
    co2: { title: 'أضف مستخدمين', steps: TEAM_STEPS, manual: true }
  },
  client: {
    c2: { title: 'اعمل طلب نقل', steps: ORDER_STEPS },
    c3: { title: 'اختار عرض السعر', steps: OFFERS_STEPS, manual: true },
    c5: { title: 'وافق على السيارة', steps: TRUCK_STEPS, manual: true },
    c6: { title: 'تابع شحنتك', steps: TRACK_STEPS, manual: true },
    c7: { title: 'راجع كشف الحساب', steps: ACCOUNT_STEPS, manual: true },
    c4: { title: 'وافق أو تفاوض', steps: ACCEPT_STEPS, manual: true }
  },
  // الشريك (مالك شاحنة / مورد) — خطوات الدليل s1..s8
  supplier: {
    // s1 بتفتح لوحدها (اتأكدت 3/3 بعيني 05/12)، والباقي manual لحد ما يتأكد
    s1: { title: 'سجّل الشاحنة والمقطورة والمستندات', steps: SUP_TRUCKS },
    s2: { title: 'استلم الطلبات المتاحة', steps: SUP_QUOTES, },
    s3: { title: 'قدّم عرض سعر', steps: SUP_PRICE, },
    s4: { title: 'استلم الإسناد', steps: SUP_ASSIGN, },
    s5: { title: 'ادعُ أو اربط سائق', steps: SUP_DRIVERS, },
    s6: { title: 'تابع الرحلة', steps: SUP_TRACK, },
    s7: { title: 'تابع التسليم', steps: SUP_DELIVERY, },
    s8: { title: 'استلم التسوية', steps: SUP_ACCOUNT, }
  },
  // الموظفين — العمليات (o1..o6). كلها manual لحد ما تتأكد بعيني على شاشة فيها بيانات.
  operations: {
    o1: { title: 'راجع الطلب', steps: OPS_REVIEW },
    o2: { title: 'سعّر واطلب عروض', steps: OPS_QUOTES, },
    o3: { title: 'أرسل العرض للعميل', steps: OPS_SEND, },
    o4: { title: 'أسند لمالك أو وكيل', steps: OPS_ASSIGN, },
    o5: { title: 'تابع المراحل', steps: OPS_TRACK, },
    o6: { title: 'عالج العجز والنزاع', steps: OPS_SHORT, }
  },
  // المحاسب — ac1..ac4. كلها manual: اتأكدت العناصر من الشاشة الحقيقية، بس لسه محتاجة تمريرة بعيني على حساب محاسب.
  accountant: {
    ac1: { title: 'راجع التسوية', steps: AC_SETTLE, },
    ac2: { title: 'اعتمد التسوية', steps: AC_APPROVE, },
    ac3: { title: 'سجّل السداد', steps: AC_PAY, },
    ac4: { title: 'اقفل مالياً', steps: AC_CLOSE, }
  },
  // الإداري — ad1..ad4. ad4 (سجل التغييرات) الشاشة مقفولة على حساب الأدمن الحالي، فبتفضل manual.
  admin: {
    ad1: { title: 'أضف المستخدمين', steps: AD_USERS, },
    ad2: { title: 'اضبط المركبات والتسعير', steps: AD_PRICING, },
    ad3: { title: 'راجع التنبيهات', steps: AD_ALERTS, },
    ad4: { title: 'راجع سجل التغييرات', steps: AD_AUDIT, manual: true }
  },
  // السائق — d1..d6. كلها manual لحد ما تتأكد على رحلة جارية بحساب سائق حقيقي.
  driver: {
    d1: { title: 'اقبل الرحلة', steps: DRV_TRIP, manual: true },
    d2: { title: 'في الطريق للتحميل', steps: DRV_CUSTODY, manual: true },
    d3: { title: 'التحميل (صور ومستند)', steps: DRV_LOAD, manual: true },
    d4: { title: 'في الطريق للتسليم', steps: DRV_ROAD, manual: true },
    d5: { title: 'التسليم (صور وتوقيع POD)', steps: DRV_DELIVER, manual: true },
    d6: { title: 'ارفع مصاريف الرحلة', steps: DRV_EXP, manual: true }
  },
  // الوكيل — a1..a5
  agent: {
    a1: { title: 'استقطب السائقين والملاك', steps: AG_RECRUIT, manual: true },
    a2: { title: 'اربط السائقين والملاك', steps: AG_LINK, manual: true },
    a3: { title: 'تابع الموافقة', steps: AG_APPROVE, manual: true },
    a4: { title: 'تابع التنفيذ', steps: AG_TRIPS, manual: true },
    a5: { title: 'راجع عمولتك', steps: AG_EARN, manual: true }
  },
  // المدير التنفيذي — e1..e3
  executive: {
    e1: { title: 'اعتمد التسويات والاستثناءات', steps: EX_APPROVE, manual: true },
    e2: { title: 'راجع التقارير', steps: EX_REPORTS, manual: true },
    e3: { title: 'راجع أداء الأدوار', steps: EX_PERF, manual: true }
  }
};

const ROLE_CACHE = new Map();
function roleOf(u) {
  const k = u.id + ':' + u.role;
  if (ROLE_CACHE.has(k)) return ROLE_CACHE.get(k);
  let role = 'client';
  try { const g = G.getGuide(u); if (g && g.role) role = g.role; } catch (e) {}
  if (ROLE_CACHE.size > 500) ROLE_CACHE.clear();
  ROLE_CACHE.set(k, role);
  return role;
}
function has(role, key) { return !!(TOURS[role] && TOURS[role][key]); }
function resolve(id, role) {
  const s = String(id || '');
  const parts = s.indexOf('.') > 0 ? s.split('.') : [role, s];
  const r = parts[0], key = parts.slice(1).join('.');
  return has(r, key) ? { role: r, key: key, tour: TOURS[r][key], id: r + '.' + key } : null;
}
function doneMap(u, role) {
  const out = {};
  try { D.db.prepare('SELECT step_id FROM user_guide_state WHERE user_id=? AND role=? AND status=?').all(u.id, role, 'done').forEach(r => { out[r.step_id] = 1; }); } catch (e) {}
  return out;
}
function closedBefore(u, role, tourId) {
  try { return !!D.db.prepare("SELECT 1 FROM guide_events WHERE user_id=? AND role=? AND event IN ('tour_closed','tour_skipped','tour_completed') AND step_id LIKE ? LIMIT 1").get(u.id, role, tourId + '#%'); } catch (e) { return false; }
}
function payload(u, role, t) {
  const done = doneMap(u, role);
  const steps = t.tour.steps.map((s, i) => ({
    id: t.id + '#' + i, ord: i + 1, title: s.title, body: s.body,
    route: s.route || null, target: s.target || null, advance: s.advance || null,
    done: !!done[t.id + '#' + i]
  }));
  const doneCount = steps.filter(s => s.done).length;
  const first = steps.findIndex(s => !s.done);
  return {
    id: t.id, key: t.key, title: t.tour.title, steps: steps,
    done_count: doneCount, total: steps.length,
    pct: steps.length ? Math.round((doneCount / steps.length) * 100) : 0,
    resume: first < 0 ? 0 : first
  };
}

async function route({ req, res, url, p, method, u, send, readBody, bad }) {
  if (p[0] !== 'tour') return false;
  if (!u) throw bad("سجّل الدخول الأول");   // من غير جلسة: 400 واضح بدل 500
  const role = roleOf(u);

  if (method === 'GET' && !p[1]) {
    const t = resolve(url.searchParams.get('tour'), role);
    if (!t) throw bad('الجولة دي مش موجودة');
    return send(res, 200, payload(u, t.role, t)), true;
  }

  if (method === 'GET' && p[1] === 'next') {
    const list = Object.keys(TOURS[role] || {});
    for (const key of list) {
      const t = resolve(key, role);
      const pl = payload(u, t.role, t);
      if (pl.done_count >= pl.total) continue;
      const auto = !TOURS[role][key].manual && !closedBefore(u, role, pl.id);
      return send(res, 200, { tour: { id: pl.id, title: pl.title }, auto_start: auto }), true;
    }
    return send(res, 200, { tour: null }), true;
  }

  if (method === 'POST' && p[1] === 'event') {
    const b = await readBody(req);
    const ALLOWED = ['tour_started', 'tour_step_viewed', 'tour_step_done', 'tour_closed', 'tour_completed', 'tour_skipped'];
    if (!ALLOWED.includes(b.event)) throw bad('حدث الجولة غير صحيح');
    const t = resolve(b.tour, role);
    if (!t) throw bad('الجولة دي مش موجودة');
    const closing = ['tour_closed', 'tour_skipped', 'tour_completed'].includes(b.event);
    // قفل الجولة من غير خطوة لازم يتسجل بالجولة نفسها، وإلا closedBefore مش هيلاقيه والجولة ترجع على جهاز تاني
    const stepId = b.step ? String(b.step).slice(0, 60) : (closing ? t.id + '#' : null);
    D.db.prepare('INSERT INTO guide_events(user_id,event,step_id,role,ts) VALUES(?,?,?,?,?)').run(u.id, b.event, stepId, t.role, D.now());
    if (b.event === 'tour_step_done' && stepId) {
      D.db.prepare('INSERT INTO user_guide_state(user_id,role,step_id,status,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(user_id,role,step_id) DO UPDATE SET status=excluded.status, updated_at=excluded.updated_at').run(u.id, t.role, stepId, 'done', D.now());
    }
    return send(res, 200, { ok: true }), true;
  }

  return false;
}

module.exports = { route, has, TOURS, ORDER_STEPS };
