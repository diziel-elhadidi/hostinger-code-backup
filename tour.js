'use strict';
// الجولات التفاعلية — امتداد لـ«دليل الخطوات»: نفس مراحل كل دور، بس خطوة خطوة على العناصر الحقيقية في الشاشة.
// التخزين في نفس جداول الدليل (user_guide_state + guide_events) حتى لا جدول جديد ولا ترحيل بيانات.
const D = require('./db');
const G = require('./guide');

// رحلة العميل: إنشاء طلب نقل — العناصر دي موجودة فعلاً في /client/ (app.js: portalHome + portalForm)
const ORDER_STEPS = [
  { title: 'هذه شاشتك', body: 'أهلاً بيك. من هنا بتشوف كل شحنة جارية أو خلصت، وأي عروض أسعار جديدة توصلك.', route: '#/home', target: { sel: '.dz-hello' } },
  { title: 'اطلب نقلًا', body: 'اضغط «طلب نقل جديد» لفتح فورم الطلب. وسنمشي عليه خطوة خطوة.', target: { sel: 'a.card.go[href="#/request"]' }, advance: { click: { sel: 'a.card.go[href="#/request"]' }, wait: '.modal .field' } },
  { title: 'مكان التحميل', body: 'اكتب المكان الذي سنحمّل منه البضاعة. المدينة والمنطقة كافيتان، وإن وُجد عنوان بالتفصيل فاكتبه.', target: { label: 'مكان التحميل' } },
  { title: 'مكان التسليم', body: 'والمكان الذي تذهب إليه الشحنة. وهو الذي يُحسب عليه المسار والسعر.', target: { label: 'مكان التسليم' } },
  { title: 'نوع البضاعة', body: 'اكتب نوع البضاعة (مواد بناء، أجهزة، أغذية…) ليعرف المورد ما يشحنه ويجهّز العربية الصحيحة.', target: { label: 'نوع البضاعة' } },
  { title: 'الحمولة', body: 'الوزن بالطن. هذا الرقم أهم شيء في التسعير، فاكتبه صحيحًا.', target: { label: 'الحمولة' } },
  { title: 'عدد الشاحنات', body: 'لو البضاعة كبيرة على شاحنة واحدة، زوّد العدد. سيبها فاضية لو شاحنة واحدة.', target: { label: 'عدد الشاحنات' } },
  { title: 'ملاحظات', body: 'ميعاد التحميل، أي اشتراطات، ورقم تواصل. أي تفاصيل تفيد المورد اكتبها هنا.', target: { label: 'ملاحظات' } },
  { title: 'إرسال للمراجعة', body: 'دوس هنا وخلاص. الطلب بيروح للشركة تراجعه، وبعدها بيتوزّع على الموردين.', target: { text: 'إرسال للمراجعة' }, advance: { click: { text: 'إغلاق' }, wait: '#pmain .p-list' } },
  { title: 'تابع طلبك', body: 'من «طلباتي» بتتابع حالة الطلب. أول ما العروض توصل هتلاقي زرار تختار منه العرض المناسب.', target: { sel: ['#pmain .p-list .ship', '#pmain .p-list'] } }
];


// ---------- المراحل التي بعد الطلب (العميل) ----------
// ملاحظة: العناصر دي مأخوذة من كود الشاشات نفسه (portalRequests / portalShipment / portalAccount)،
// ومحتاجة تمريرة واحدة على التطبيق الحقيقي قبل ما تتفتح للمستخدمين.
const OFFERS_STEPS = [
  { title: 'العروض بتوصل هنا', body: 'أول ما الموردين يبعتوا أسعارهم، هتلاقيها تحت طلبك في «طلباتي».', route: '#/requests', target: { sel: ['.c-offers', '#pmain .p-list'] } },
  { title: 'السعر', body: 'هذا سعر الشاحنة الواحدة. وإن طلبت أكثر من شاحنة يُضرب السعر في العدد.', target: { sel: '.c-offer .c-offer-p' } },
  { title: 'تفاصيل العرض', body: 'كام شاحنة متاحة، من إمتى، وده مورد جديد ولا نفّذ معانا قبل كده، ونسبة التزامه بالميعاد.', target: { sel: '.c-offer .c-offer-b' } },
  { title: 'اقبل', body: 'لو العرض مناسب، دوس «اقبل». هيطلب منك تأكيد السعر قبل ما يتسجل.', target: { sel: '.c-offer .q-acts .btn.gold' } },
  { title: 'أو ارفض', body: 'غير مناسب؟ اضغط «ارفض» واكتب السبب. لست ملزمًا بقبول أول عرض — انتظر أفضل منه.', target: { sel: '.c-offer .q-acts .btn.ghost' } },
  { title: 'بعد ما تختار', body: 'الاختيار بيتسجل، والمورد قدامه وقت محدود يأكد. لو اعتذر هيوصلك تنبيه تختار غيره.', target: { sel: ['.c-offer.on', '.c-offers'] } }
];

const TRUCK_STEPS = [
  { title: 'الرحلات التي تنتظر موافقتك', body: 'الرحلات التي تحتاج قرارًا منك تظهر أعلى القائمة.', route: '#/home', target: { sel: '#pmain .p-list a.ship' }, advance: { click: { sel: '#pmain .p-list a.ship' }, wait: '.truck-ok' } },
  { title: 'بيانات السيارة والسائق', body: 'راجع لوحة الشاحنة ونوعها والسائق قبل ما توافق.', target: { sel: '.truck-ok .info' } },
  { title: 'موافق على السيارة', body: 'اضغط هنا لتبدأ الرحلة. وبدون موافقتك لن تتحرك الرحلة.', target: { sel: '.truck-ok .dz-acts .btn.gold' } },
  { title: 'أو ارفض', body: 'إن كانت السيارة غير مناسبة فارفض واكتب السبب، وسنرشّح لك غيرها.', target: { sel: '.truck-ok .dz-acts .btn.ghost' } }
];

const TRACK_STEPS = [
  { title: 'رحلاتك', body: 'كل رحلة بتظهر بكودها وحالتها، والسعر والمتبقي عليك. دوس عليها تفتح تفاصيلها.', route: '#/home', target: { sel: '#pmain .p-list a.ship' }, advance: { click: { sel: '#pmain .p-list a.ship' }, wait: '#pmain .dz-back' } },
  { title: 'مراحل التنفيذ', body: 'والمراحل الأربع التي تهمك للمتابعة: جاري التنفيذ ← تم التحميل ← في الطريق ← تم التسليم.', target: { sel: '#pmain .steps' } },
  { title: 'الخريطة', body: 'إن كانت الشاحنة ترسل موقعها فتراها هنا لحظة بلحظة مع سرعتها وآخر تحديث. وإن لم تكن ترسله فلا تظهر هذه الشاشة.', target: { sel: '.map.small' } },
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
  { title: 'إضافة شاحنة', body: 'من هنا تسجّل لوحة الرأس والمقطورة ونوع الشاحنة والحمولة، وترفع صور التراخيص والتأمين.', target: { text: 'إضافة شاحنة' } },
  { title: 'حالة الاعتماد', body: 'عمود «الموافقة» بيقول الشاحنة معتمدة ولا لسه، وخانة التراخيص بتوريك أقرب تاريخ انتهاء وكام يوم باقي.', target: { sel: '#pmain .tbl table' } }
];

const SUP_QUOTES = [
  { title: 'طلبات عروض الأسعار', body: 'الشركة بتطلب سعرك على نقلات جدّ. كل طلب جديد بيوصلك هنا، ولو فعّلت الإشعارات يوصلك على الموبايل.', route: '#/quotes', target: { sel: '#pmain .dz-hello' } },
  { title: 'تفاصيل الطلب', body: 'كل كارت فيه كود الطلب وتاريخه ونوع البضاعة والحمولة وعدد الشاحنات المطلوبة.', target: { sel: '#pmain .p-list .q-card .muted' } },
  { title: 'الطلب كامل', body: 'الكارت بيوريك المسافة، سعرك الحالي، ومتاح من إمتى، وزرارين: تعديل السعر أو رفض الطلب.', target: { sel: '#pmain .p-list .q-card' } }
];

const SUP_PRICE = [
  { title: 'سعرك الحالي', body: 'هذا السعر الذي وضعته على الطلب. فإن رأته الشركة مناسبًا اختارتك ووصلتك رحلة مسندة.', route: '#/quotes', target: { sel: '#pmain .q-card .ship-m' } },
  { title: 'عدّل السعر', body: 'اضغط «تعديل السعر» لفتح خانة السعر والتفاصيل. وإن كان الطلب غير مناسب تمامًا فارفضه واكتب السبب.', target: { text: 'تعديل السعر' }, advance: { click: { text: 'تعديل السعر' }, wait: '.overlay .modal' } },
  { title: 'السعر', body: 'اكتب سعرك بالجنيه. وهو الذي ستُحاسب عليه، فاجعله شاملًا كل شيء.', target: { label: 'السعر (جنيه) *' } },
  { title: 'طريقة الحساب', body: 'اختر طريقة حساب السعر: للنقلة كلها، أو بالطن، أو بالكيلو. وهذا يحدد شكل التسوية بعد ذلك.', target: { label: 'السعر محسوب' } },
  { title: 'عدد الشاحنات', body: 'كام شاحنة تقدر توفرها على الطلب ده، ومتاح من إمتى.', target: { label: 'عدد الشاحنات التي تقدر على توفيرها' } },
  { title: 'احفظ', body: 'لما تخلص دوس «حفظ السعر الجديد»، وعرضك بيروح للشركة على طول.', target: { text: 'حفظ السعر الجديد' } }
];

const SUP_ASSIGN = [
  { title: 'رحلاتي', body: 'أهلاً بيك. من هنا بتشوف رحلاتك: الجارية والمنتهية، والمستحق لك على الشركة.', route: '#/home', target: { sel: '#pmain .dz-hello' } },
  { title: 'الكروت', body: 'نظرة سريعة: كام رحلة جارية، وكام خلصت، وإجمالي المستحق والمتأخر.', target: { sel: '#pmain .cards' } },
  { title: 'الرحلة', body: 'كل رحلة بكودها ومسارها وحالتها. دوس عليها تفتح تفاصيلها وتنفّذ مرحلتها.', target: { sel: '#pmain .p-list .ship' } },
  { title: 'الفلاتر', body: 'فلتر الرحلات بالحالة أو بالمسار للوصول سريعًا إلى ما تبحث عنه.', target: { sel: '#pmain .dz-grid .bar' } }
];

const SUP_DRIVERS = [
  { title: 'السائقين', body: 'سجّل سائقينك هنا واربطهم بشاحناتك. الشركة لازم تعتمد السائق قبل ما يسوق.', route: '#/drivers', target: { sel: '#pmain .dz-h1' } },
  { title: 'إضافة سائق', body: 'اكتب الاسم والتليفون والرقم القومي ورقم الرخصة ودرجتها وتاريخ انتهائها.', target: { text: 'إضافة سائق' } },
  { title: 'الحالة والموافقة', body: 'عمود الموافقة بيقول السائق معتمد ولا لسه، وخانة الرخصة بتوريك تاريخ الانتهاء.', target: { sel: '#pmain .tbl table' } },
  { title: 'أنا سايق', body: 'إن كنت أنت من سيقود بنفسك فسجّل نفسك سائقًا على الحساب نفسه من هنا.', target: { text: 'أنا سايق' } }
];

const SUP_TRACK = [
  { title: 'رحلاتك', body: 'اختر الرحلة الجارية لمتابعتها مرحلة بمرحلة.', route: '#/home', target: { sel: '#pmain .p-list .ship' }, advance: { click: { sel: '#pmain .p-list .ship' }, wait: '#pmain .dz-back' } },
  { title: 'المرحلة من ١٢', body: 'هذا الشريط يبين المرحلة التي وصلت إليها الرحلة من ١٢، وما هي المرحلة التالية.', target: { sel: '#pmain .dz-stages12' } },
  { title: 'مراحل التنفيذ', body: 'والمراحل الأربع التي تهمك: جاري التنفيذ ← تم التحميل ← في الطريق ← تم التسليم.', target: { sel: '#pmain .steps' } },
  { title: 'موقع الشاحنة', body: 'إن كانت الشاحنة ترسل موقعها فتراها هنا لحظة بلحظة. وإن لم تكن ترسله فلا تظهر هذه الشاشة.', target: { sel: '#pmain .map.small' } },
  { title: 'بيانات الرحلة', body: 'البضاعة والحمولة ولوحة الشاحنة والسائق وتليفونه.', target: { sel: '#pmain .panel .info' } },
  { title: 'حساب الرحلة', body: 'النولون والإجمالي والمتبقي، وحالة السداد (تحت التسوية لحد ما التسليم يتأكد).', target: { sel: '#pmain table.mini' } }
];

// s7: «تابع التسليم» — إثبات التسليم (صور + توقيع POD) يُعمل من تطبيق السائق، والمورد يرى الحالة هنا.
// طلب مؤجل (05/12): شاشة مستندات للمورد داخل البوابة — غير موجودة الآن، ولا نضيفها في الجولة.
const SUP_DELIVERY = [
  { title: 'افتح الرحلة', body: 'من رحلاتك اضغط الرحلة التي في مرحلة التسليم لمتابعة حالتها.', route: '#/home', target: { sel: '#pmain .p-list .ship' }, advance: { click: { sel: '#pmain .p-list .ship' }, wait: '#pmain .dz-back' } },
  { title: 'مرحلة التسليم', body: 'شريط المراحل بيوريك الرحلة وصلت فين، وإمتى مرحلة التسليم تكون خلصت.', target: { sel: '#pmain .dz-stages12' } },
  { title: 'نفّذ المرحلة', body: 'لما تكون مرحلة التسليم دورك، من هنا بتنفّذها. صور التسليم وتوقيع العميل (POD) بيترفعوا من تطبيق السائق، والشركة بتشوفهم على الرحلة.', target: { text: 'تنفيذ المرحلة' } }
];

const SUP_ACCOUNT = [
  { title: 'كشف حسابك', body: 'من «كشف الحساب» بتشوف المستحق لك على الشركة، والدفعات، واللي تحت التسوية.', route: '#/account', target: { sel: '#pmain .cards' } },
  { title: 'الحركات', body: 'كل رحلة ببنودها: النولون والعهدة والعجز والدفعة والقيمة النهائية والرصيد.', target: { sel: '#pmain .tbl.stmt table' } },
  { title: 'طباعة / PDF', body: 'تقدر تطبع الكشف أو تحمّله PDF وتبعته للمحاسب عندك.', target: { text: 'طباعة / PDF' } },
  { title: 'تحت التسوية', body: 'الرحلات التي ما زالت تحت التسوية غير مستحقة بعد حتى يتأكد التسليم.', target: { sel: '#pmain .stmt-note' } }
];


// ---------- الموظفين: العمليات (بوابة /staff/) ----------
// العناصر مأخوذة من شاشات لوحة الإدارة الحقيقية (main.main): #/offers #/quotes #/operations #/tracking #/shortages
const OPS_REVIEW = [
  { title: 'الطلبات والعروض', body: 'كل طلب جديد من العملاء يصل هنا. ومن هذه الشاشة تدير الرحلة من أول تسعير حتى أمر الشغل.', route: '#/offers', target: { sel: 'main.main .head' } },
  { title: 'الملخص', body: 'الكروت فوق بتقول كام عرض مفتوح وقيمته، وكام مستني رد العميل، وكام محتاج متابعة.', target: { sel: 'main.main .cards.ins-row' } },
  { title: 'أعمدة المراحل', body: 'الأعمدة هي مراحل العرض: جديد ← قيد التسعير ← مرسل للعميل ← تفاوض ← تم الاتفاق. اسحب الكارت من عمود لعمود.', target: { sel: 'main.main .kboard' } },
  { title: 'بطاقة الطلب', body: 'الكارت فيه كود الطلب والعميل والمسار والبضاعة وعدد الشاحنات. دوس عليه تفتح تفاصيله وتسعّره.', target: { sel: '.kcol .kcard' } }
];

const OPS_QUOTES = [
  { title: 'عروض الموردين', body: 'من هنا بتطلب سعر من الموردين وتتابع ردودهم على كل طلب.', route: '#/quotes', target: { sel: 'main.main .head' } },
  { title: 'الكروت', body: 'نظرة سريعة: طلبات عليها عروض مفتوحة، وطلبات عند العميل يختار، وردود تحتاج قرارًا، وموردون لم يردوا بعد، ومن فات موعد ردهم.', target: { sel: 'main.main .cards' } },
  { title: 'جدول الطلبات', body: 'الطلب وخط السير والحالة وآخر موعد للرد وعدد الموردين الذين أُرسل إليهم — وتحته جدول متابعة الموردين واحدًا واحدًا.', target: { sel: 'main.main .panel .tblin' } }
];

const OPS_SEND = [
  { title: 'من التسعير للإرسال', body: 'عند تحديد السعر ينتقل الكارت من «قيد التسعير» إلى «مرسل للعميل» ليختار العميل.', route: '#/offers', target: { sel: 'main.main .head' } },
  { title: 'أعمدة العرض', body: 'تابع كل عرض في أنهي عمود: مرسل للعميل، تفاوض، تم الاتفاق، أو مرفوض.', target: { sel: 'main.main .kboard' } },
  { title: 'بطاقة العرض', body: 'من الكارت تفتح العرض وترى السعر الذي ذهب إلى العميل وحالة رده.', target: { sel: '.kcol .kcard' } },
  { title: 'مستنية رد العميل', body: 'هذا الكارت يعد العروض التي تنتظر رد العميل — وهي التي تحتاج متابعة منك.', target: { sel: 'main.main .cards.ins-row' } }
];

const OPS_ASSIGN = [
  { title: 'العمليات المنفذة', body: 'كل نقلة اتفق عليها العميل بتتحول لعملية هنا، ومنها بتسند العربية والسائق.', route: '#/operations', target: { sel: 'main.main .head' } },
  { title: 'الفلاتر', body: 'فلتر بالحالة: تم التسليم، جاري التنفيذ، مقطوعة... للوصول إلى العمليات التي تحتاج تدخلًا.', target: { sel: 'main.main .bar' } },
  { title: 'الجدول', body: 'كود العملية والعميل والمسار والتاريخ والحالة والسعر.', target: { sel: 'main.main .tbl' } },
  { title: 'صف العملية', body: 'دوس على العملية تفتح تفاصيلها وتختار المالك أو الوكيل والعربية والسائق.', target: { sel: 'main.main .tbl tbody tr' } }
];

const OPS_TRACK = [
  { title: 'خريطة التتبع', body: 'الرحلات الجارية بتظهر على الخريطة، وموقعها بييجي من موبايل السائق.', route: '#/tracking', target: { sel: 'main.main .head' } },
  { title: 'الرحلات الجارية', body: 'قائمة الرحلات الجارية وحالتها، وكم واحدًا منها يرسل موقعًا مباشرًا الآن.', target: { sel: '.trk-side' } },
  { title: 'الخريطة', body: 'إن كان السائق قد أغلق التطبيق أو انقطعت الشبكة فلن تظهر العربية مباشرة — وتتحدث الحالة عندما يعود للإرسال.', target: { sel: '.trk-main' } }
];

const OPS_SHORT = [
  { title: 'العجز', body: 'بلاغات العجز: بضاعة ناقصة أو تالفة. من هنا بتقرر الخصم أو التعويض قبل التسوية.', route: '#/shortages', target: { sel: 'main.main .head' } },
  { title: 'الفلاتر', body: 'فلتر بالحالة — معتمد أو ملغى — لترى ما زال يحتاج قرارًا.', target: { sel: 'main.main .bar' } },
  { title: 'الجدول', body: 'رقم البلاغ والتاريخ والحالة والنقلة والمبلغ. من التفاصيل بتعتمد أو تلغي.', target: { sel: 'main.main .tbl' } }
];

// ---------- بوابة الموظفين: المحاسب (ac1..ac4) ----------
// العناصر هذه متأكدة من الـ DOM الحقيقي على بوابة الموظفين 05/12 — لكنها لا تزال محتاجة تمريرة بعيني على حساب محاسب.
const AC_SETTLE = [
  { title: 'العمليات المنفذة', body: 'هذه شاشة المحاسب الأساسية: كل النقلات التي نُفذت وحالتها المالية. ومن هنا تبدأ مراجعة التسوية.', route: '#/operations', target: { sel: 'main.main .head' } },
  { title: 'فلتر الحالة المالية', body: 'الفلاتر تقسم العمل: تم التسليم، جاري التنفيذ، مقفلة ماليًا، ملغاة. ابدأ بـ«تم التسليم» لمراجعة حسابه.', target: { sel: 'main.main .chips' } },
  { title: 'افتح النقلة', body: 'دوس على كود النقلة يفتح تفاصيلها. جوه التفاصيل فيه تاب «الحسابات» وتاب «التسوية».', target: { sel: 'main.main .tbl' } }
];

const AC_APPROVE = [
  { title: 'التسوية تتم داخل النقلة', body: 'لا شاشة تسوية منفصلة — التسوية جزء من تفاصيل النقلة نفسها. اضغط كود النقلة من الجدول.', route: '#/operations', target: { sel: 'main.main .tbl' } },
  { title: 'شروط استحقاق المورد', body: 'المورد لا يستحق الصرف إلا بعد ثلاثة أمور: تسليم الرحلة، ورفع إثبات التسليم، واعتماد التسوية من الحسابات. وإن نقص واحد تقول التسوية «غير مستحق بعد».', target: { sel: 'main.main .head' } }
];

const AC_PAY = [
  { title: 'الحسابات', body: 'كل حركة مالية بتتسجل هنا: فواتير، تحصيل من عميل، سداد لمورد.', route: '#/ledger', target: { sel: 'main.main .head' } },
  { title: 'أنواع الحركات', body: 'التابات تفصل الحركات عن العُهد عن فواتير الإيجار. اختر النوع الذي تسجله.', target: { sel: 'main.main .acc-tabs' } },
  { title: 'جدول الحركات', body: 'رقم الحركة والتاريخ والنوع والطرف والمبلغ. من «+ جديد» تسجل سدادًا أو تحصيلًا، ومن هنا تتابع ما سُجل.', target: { sel: 'main.main .tbl' } }
];

const AC_CLOSE = [
  { title: 'المقفل ماليًا', body: 'من فلتر «مقفلة ماليًا» ترى النقلات التي انتهى حسابها وأُقفل — وهي التي لن تُعدل مرة أخرى.', route: '#/operations', target: { sel: 'main.main .chips' } },
  { title: 'كشف الحساب', body: 'من كشف الحساب بتختار طرف (عميل أو مورد) وتشوف كل حركاته، وتطبعه PDF لو محتاج.', route: '#/statement', target: { sel: 'main.main .head' } }
];

// ---------- بوابة الموظفين: الإداري (ad1..ad4) ----------
const AD_USERS = [
  { title: 'المستخدمين', body: 'من هنا بتضيف مستخدم جديد وتشوف كل مستخدمي النظام ودور كل واحد.', route: '#/users', target: { sel: 'main.main .head' } },
  { title: 'إضافة مستخدم', body: 'اضغط «+ مستخدم» واكتب الاسم والدور وكلمة المرور. والدور هو الذي يحدد كل ما يراه المستخدم.', target: { sel: 'main.main .head button.btn' } },
  { title: 'الجدول', body: 'المستخدم والاسم والدور والموظف المرتبط. من هنا بتراجع الحسابات وتعدّل أدوارها.', target: { sel: 'main.main .tbl' } }
];

const AD_PRICING = [
  { title: 'التسعير', body: 'شاشة التسعير هي التي تحكم سعر كل نقلة في النظام كله.', route: '#/pricing', target: { sel: 'main.main .head' } },
  { title: 'الحاسبة', body: 'من هنا بتجرّب السعر قبل ما تحفظه: تغيّر المسافة والحمولة وتشوف الناتج على طول.', target: { sel: 'main.main .ed-side' } },
  { title: 'شرائح المسافة', body: 'لكل شريحة سعر أساسي وسعر لكل كيلومتر. وهذه الشرائح أساس تسعير أي طلب جديد.', target: { sel: 'main.main .ed-main' } },
  { title: 'احفظ', body: 'بعد أي تعديل اضغط «حفظ التسعير». وبدون الحفظ لا يُطبق التغيير على الطلبات الجديدة.', target: { sel: 'main.main .head button.btn:not(.ghost)' } }
];

const AD_ALERTS = [
  { title: 'لوحة التنبيهات', body: 'بمجرد الدخول ترى أرقام اليوم: الإيراد المحقق والمؤجل وعدد النقلات. وهذه الأرقام تتحدث مع كل حركة.', route: '#/dashboard', target: { sel: 'main.main .dz-kpis' } },
  { title: 'محتاج تدخلك', body: 'الأمور التي تنتظر قرارًا منك تتجمع هنا: موافقات، أو بيانات ناقصة، أو حساب يحتاج تفعيلًا.', target: { sel: 'main.main .dz-two' } },
  { title: 'أرقام الفترة', body: 'من هنا بتغيّر الفترة (الشهر الحالي أو فترة تانية) وتشوف نفس الأرقام عليها.', target: { sel: 'main.main .dash-period' } }
];

const AD_AUDIT = [
  { title: 'سجل التغييرات', body: 'سجل النشاط مقفول للجميع، حتى الأدمن الكامل. ومن يفتحه يحصل على منحة ٣٠ يومًا من المالك من شاشة صلاحيات IT. وهذا القفل مقصود وليس عطلًا، ويعرض من فعل ماذا ومتى في النظام.', route: '#/audit', target: { sel: 'main.main' } }
];


// ---------- السائق (d1..d6) ----------
// الشاشة دي شاشة واحدة (الرئيسية) فيها كارت الرحلة وكل أزرار المراحل، ومستندات في #/docs
const DRV_TRIP = [
  { title: 'رحلتك الحالية', body: 'بمجرد أن تسند الشركة لك رحلة تظهر هنا: من أين إلى أين، والشاحنة، والبضاعة، وكود الرحلة.', route: '#/home', target: { sel: 'main.p-main .drv-trip' } },
  { title: 'مراحل الرحلة', body: 'أربع مراحل: جاري التنفيذ ← تم التحميل ← في الطريق ← تم التسليم. والمرحلة التي أنت فيها تظهر ملونة.', target: { sel: 'main.p-main .drv-trip .steps' } },
  { title: 'إن لم تكن مربوطًا بشاحنة بعد', body: 'إن لم توجد رحلة فاطلب من هنا ربط شاحنة من صاحبها، وهو من يوافق.', target: { sel: 'main.p-main .dz-link' } }
];

const DRV_CUSTODY = [
  { title: 'عهدة الرحلة', body: 'إن كانت الرحلة فيها عهدة فيجب أن تؤكد استلامها قبل التحرك. وبدون التأكيد لن تقدر على تحديث المرحلة.', route: '#/home', target: { sel: 'main.p-main .drv-trip' } },
  { title: 'أكدت استلام العهدة', body: 'دوس هنا بعد ما تستلم العهدة بيدك. التأكيد بيتسجل باسمك ووقته.', target: { sel: 'main.p-main .drv-trip .btn.big' } }
];

const DRV_LOAD = [
  { title: 'تم التحميل', body: 'بعد تحميل الشاحنة اضغط هنا لتتحدث المرحلة للشركة والعميل.', route: '#/home', target: { sel: 'main.p-main .drv-trip .btn.big.gold' } },
  { title: 'الوزن والمستند', body: 'يُسجل وزن التحميل وصورة مستند الاستلام في مستندات الرحلة، ومستحق الرحلة لا يُصرف بدونها.', target: { sel: 'main.p-main .drv-trip' } }
];

const DRV_ROAD = [
  { title: 'شارك موقعك', body: 'اضغط هنا لكي تتابع الشركة والعميل مكان الشاحنة. واترك الشاشة مفتوحة طوال الطريق.', route: '#/home', target: { sel: 'main.p-main .drv-share' } },
  { title: 'تحركت بالحمولة', body: 'لما تتحرك، دوس هنا والمرحلة تبقى «في الطريق».', target: { sel: 'main.p-main .drv-trip .btn.big.gold' } }
];

const DRV_DELIVER = [
  { title: 'وصلت وسلّمت', body: 'آخر مرحلة: دوس هنا بعد التسليم. الرحلة بتتقفل ومشاركة الموقع بتقف لوحدها.', route: '#/home', target: { sel: 'main.p-main .drv-trip .btn.big.gold' } },
  { title: 'إثبات التسليم', body: 'ارفع صورة الإيصال الموقّع من العميل. وبدونه لا يُصرف مستحق الرحلة.', target: { sel: 'main.p-main .p-list' } }
];

const DRV_EXP = [
  { title: 'مستندات الرحلة', body: 'من هنا بترفع إيصالات مصروفات الطريق (بنزين، كارتة، تصاريح) على الرحلة.', route: '#/docs', target: { sel: 'main.p-main' } }
];

// ---------- الوكيل (a1..a5) ----------
const AG_RECRUIT = [
  { title: 'سجّل باسمك', body: 'من هنا تأخذ رابط التسجيل الخاص بك. وأي سائق أو صاحب عربية يسجل من هذا الرابط يُحسب لك.', route: '#/home', target: { sel: 'main.p-main .panel .doc' } },
  { title: 'رابط الموردين', body: 'وفيه رابط تاني لأصحاب السيارات والموردين. ابعت كل رابط للناس الصح.', target: { sel: 'main.p-main .panel .doc:nth-of-type(2)' } }
];

const AG_LINK = [
  { title: 'الربط', body: 'لما حد يسجل من رابطك، بيتضاف تحت اسمك. الربط النهائي بيتم بموافقة صاحب الشاحنة.', route: '#/home', target: { sel: 'main.p-main .panel:nth-of-type(4)' } }
];

const AG_APPROVE = [
  { title: 'السائقون والملاك التابعون لك', body: 'كل من سجل من رابطك يظهر هنا بالكود والاسم والنوع وحالة الاعتماد.', route: '#/home', target: { sel: 'main.p-main .panel:nth-of-type(4)' } }
];

const AG_TRIPS = [
  { title: 'نقلاتهم المتسلّمة', body: 'كل نقلة سُلمت لسائق أو صاحب عربية ممن سجلوا باسمك، وقيمتها وعمولتك منها.', route: '#/home', target: { sel: 'main.p-main .panel:nth-of-type(5)' } }
];

const AG_EARN = [
  { title: 'عمولتك', body: 'الكروت أعلى الشاشة تذكر المستحق الذي لم يُصرف بعد وإجمالي عمولتك وعدد العاملين ممن سجلوا باسمك.', route: '#/home', target: { sel: 'main.p-main .cards' } },
  { title: 'المدفوع لك', body: 'وكل دفعة اتصرفت لك بتتسجل هنا بالتاريخ والمبلغ.', target: { sel: 'main.p-main .panel:nth-of-type(6)' } }
];

// ---------- المدير التنفيذي (e1..e3) ----------
const EX_APPROVE = [
  { title: 'الموافقات', body: 'كل ما ينتظر قرارًا منك يتجمع هنا: حسابات جديدة، وسجلات تحتاج موافقة.', route: '#/approvals', target: { sel: 'main.main .head' } },
  { title: 'طلبات إنشاء الحسابات', body: 'كل حساب جديد بيفتح هنا. دوس على الطلب تشوف بياناته وتوافق أو ترفض.', target: { sel: 'main.main .sg-list' } },
  { title: 'بيانات مكررة', body: 'النظام يمنع تسجيل الرخصة أو المستند نفسه مرتين، والمكرر يُسجل هنا لمراجعته.', target: { sel: 'main.main .panel.dupes' } }
];

const EX_REPORTS = [
  { title: 'الأرقام', body: 'الإيراد المحقق والمؤجل والمستحق على العملاء ومستحق الملاك. وهذه الأرقام تتحدث مع كل حركة.', route: '#/dashboard', target: { sel: 'main.main .dz-kpis' } },
  { title: 'محتاج تدخلك', body: 'الأمور التي تنتظر قرارًا إداريًا تظهر هنا.', target: { sel: 'main.main .dz-two' } },
  { title: 'الفترة', body: 'غيّر الفترة من هنا وكل الأرقام بتتحسب عليها.', target: { sel: 'main.main .dash-period' } }
];

const EX_PERF = [
  { title: 'تقييم الأطراف', body: 'درجة من ١٠٠ لكل عميل ومورد وسائق، على الالتزام والمواعيد والمستندات.', route: '#/ratings', target: { sel: 'main.main .head' } },
  { title: 'الفلترة', body: 'اختر العملاء أو الموردين أو السائقين لترى تقييم كل نوع وحده.', target: { sel: 'main.main .chips' } },
  { title: 'المتوسط والتوزيع', body: 'متوسط التقييم، وكم القوي وكم الضعيف، وكم ما زال بلا تقييم.', target: { sel: 'main.main .cards' } },
  { title: 'التفاصيل', body: 'كل طرف ودرجته وتفاصيل ما حُسبت عليه الدرجة.', target: { sel: 'main.main .wo-list' } }
];


// ---------- العميل: الموافقة على العرض (c4) ----------
const ACCEPT_STEPS = [
  { title: 'عروضك', body: 'عندما يرسل الموردون أسعارهم على طلبك تظهر هنا تحت الطلب. اختر ما يناسبك.', route: '#/requests', target: { sel: ['.c-offers', '#pmain .p-list'] } },
  { title: 'السعر والتفاصيل', body: 'سعر الشاحنة الواحدة، وكام شاحنة متاحة، ومن إمتى، ونسبة التزام المورد بالمواعيد.', target: { sel: '.c-offer .c-offer-p' } },
  { title: 'وافق', body: 'لو العرض مناسب، دوس «اقبل». هيطلب منك تأكيد السعر قبل ما يتسجل الاتفاق.', target: { sel: '.c-offer .q-acts .btn.gold' } },
  { title: 'أو ارفض', body: 'غير مناسب؟ اضغط «ارفض» واكتب السبب، وسنرشّح لك غيره. لست ملزمًا بقبول أول عرض.', target: { sel: '.c-offer .q-acts .btn.ghost' } }
];

// ---------- الشركة: أضف موظفين وصلاحيات (co2) ----------
const TEAM_STEPS = [
  { title: 'فريقك', body: 'من هنا بتضيف موظفي الشركة، وكل موظف بياخد اسم مستخدم وكلمة مرور مؤقتة تغيّرها أول دخول.', route: '#/me',   target: { sel: '#pmain .panel.team' } },
  { title: 'الصلاحيات', body: 'لكل موظف تحدد ما يراه وما يعمله: طلب نقل، متابعة، فواتير، أو موافقة على السيارة.', target: { sel: '#pmain .panel.team .chk' } },
  { title: 'الموافقة', body: 'الحساب لا يعمل فورًا: ينتظر موافقة الشركة، وبعدها يقدر على الدخول.', target: { sel: '#pmain .panel.team' } }
];

// مفتاح الجولة = كود خطوة الدليل (co3 للشركة، c2 للفرد) حتى تكون الجولة نفس المرحلة بالظبط
const TOURS = {
  company: {
    co3: { title: 'اعمل طلب نقل', steps: ORDER_STEPS },
    co4: { title: 'اختر عرض السعر', steps: OFFERS_STEPS, manual: true },
    co5: { title: 'وافق على السيارة', steps: TRUCK_STEPS, manual: true },
    co6: { title: 'تابع شحنتك', steps: TRACK_STEPS, manual: true },
    // co7 «راجع كشف الحساب» متشال مؤقتاً (05/12): بوابة الشركة مفيهاش شاشة كشف حساب
    //     ولا راوت #/account — الراوت يرجع للرئيسية. بند ناقص في خطة العمل، لا جولة.
    co2: { title: 'إضافة مستخدمين', steps: TEAM_STEPS, manual: true }
  },
  client: {
    c2: { title: 'اعمل طلب نقل', steps: ORDER_STEPS },
    c3: { title: 'اختر عرض السعر', steps: OFFERS_STEPS, manual: true },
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
  // المحاسب — ac1..ac4. كلها manual: تأكدت العناصر من الشاشة الحقيقية، لكنها لا تزال محتاجة تمريرة بعيني على حساب محاسب.
  accountant: {
    ac1: { title: 'راجع التسوية', steps: AC_SETTLE, },
    ac2: { title: 'اعتمد التسوية', steps: AC_APPROVE, },
    ac3: { title: 'سجّل السداد', steps: AC_PAY, },
    ac4: { title: 'أغلق ماليًا', steps: AC_CLOSE, }
  },
  // الإداري — ad1..ad4. ad4 (سجل التغييرات) الشاشة مقفولة على حساب الأدمن الحالي، فبتفضل manual.
  admin: {
    ad1: { title: 'إضافة المستخدمين', steps: AD_USERS, },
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
function videoForTour(stepKey) { try { return require('./guide').videoFor('tour:' + stepKey); } catch (e) { return null; } }
function payload(u, role, t) {
  const done = doneMap(u, role);
  const steps = t.tour.steps.map((s, i) => ({
    id: t.id + '#' + i, ord: i + 1, title: s.title, body: s.body,
    route: s.route || null, target: s.target || null, advance: s.advance || null,
    video: videoForTour(t.id + '#' + i),   // GUIDE-VIDEO (بند 14): فيديو الشرح للخطوة، لو محدد في الإعدادات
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
    if (!t) throw bad('هذه الجولة غير موجودة');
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
    const ALLOWED = ['tour_started', 'tour_step_viewed', 'tour_step_done', 'tour_closed', 'tour_completed', 'tour_skipped', 'video_played'];   // video_played: مشاهدة فيديو الشرح (بند 14)
    if (!ALLOWED.includes(b.event)) throw bad('حدث الجولة غير صحيح');
    const t = resolve(b.tour, role);
    if (!t) throw bad('هذه الجولة غير موجودة');
    const closing = ['tour_closed', 'tour_skipped', 'tour_completed'].includes(b.event);
    // قفل الجولة من غير خطوة يجب أن يُسجل بالجولة نفسها، وإلا closedBefore لن يجده والجولة ترجع على جهاز آخر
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
