'use strict';
// 2026-12-14 (طلب محمد عبر Main): كل قائمة في /api/public ترجع أيضًا <name>_i18n بنفس الترتيب — {code, ar, en}.
// الكود ثابت إنجليزي، والـen ترجمة مهنية. القائمة الأصلية تبقى كما هي (إضافة لا استبدال) من أجل التطبيقات القديمة.
const T = {
  // 2026-12-30 (UJ-NEW-23): أدوار نقاط المسار في حزمة الخرائط الأوفلاين
  offline_maps: {
    'تحميل': ['FROM', 'Pickup'],
    'وقفة': ['STOP', 'Stop'],
    'تنزيل': ['TO', 'Delivery'],
  },
  // 2026-12-30 (UJ-NEW-20): أدوار نقاط المسار وحالات الوصول
  route_plan: {
    'تحميل': ['FROM', 'Pickup'],
    'وقفة': ['STOP', 'Stop'],
    'تنزيل': ['TO', 'Delivery'],
    'وصل': ['HIT', 'Reached'],
    'ما وصلش': ['MISSED', 'Not reached'],
    'مكان من غير إحداثيات': ['NO_COORDS', 'Place has no coordinates'],
  },
  // 2026-12-30 (GEOFENCE-ENTRY-EXIT-ALERT): أنواع المناطق وأحداث الدخول والخروج
  geofence: {
    'دخول': ['ENTRY', 'Entry'],
    'خروج': ['EXIT', 'Exit'],
    'ميناء': ['PORT', 'Port'],
    'مصنع': ['FACTORY', 'Factory'],
    'محطة': ['STATION', 'Station'],
    'مخزن': ['WAREHOUSE', 'Warehouse'],
    'أخرى': ['OTHER', 'Other'],
  },
  // 2026-12-30 (UJ-NEW-15): طرق دفع الإيصال الإلكتروني وحالاته
  e_receipt: {
    'نقدي': ['CASH', 'Cash'],
    'تحويل بنكي': ['BANK', 'Bank transfer'],
    'إنستاباي': ['INSTAPAY', 'InstaPay'],
    'شيك': ['CHEQUE', 'Cheque'],
    'محفظة إلكترونية': ['WALLET', 'E-wallet'],
    'بطاقة': ['CARD', 'Card'],
    'صادر': ['ISSUED', 'Issued'],
    'ملغي': ['VOID', 'Void'],
  },
  // 2026-12-30 (UJ-NEW-10): حالات وأسباب مظلة ديزل (VIP) وبنود خطة الصرف
  vip_umbrella: {
    'منشور': ['OPEN', 'Open'],
    'مرسّى': ['AWARDED', 'Awarded'],
    'مقفول': ['CLOSED', 'Closed'],
    'شروط دفعه أطول من شروط العميل': ['TERMS_MISMATCH', 'Payout terms longer than the client terms'],
    'تقييمه أقل من الحد': ['BELOW_RATING', 'Rating below the minimum'],
    'مفيش سعر': ['NO_PRICE', 'No price'],
    'مستنداته ناقصة': ['MISSING_DOCS', 'Documents are incomplete'],
    'عربون': ['DEPOSIT', 'Deposit'],
    'بعد التحميل': ['AFTER_LOAD', 'After loading'],
    'قبل التفريغ': ['BEFORE_UNLOAD', 'Before unloading'],
  },
  // 2026-12-30 (UJ-NEW-29): حركة البالتات بالكميات — الوحدات والحالات
  pallet_units: {
    'خروج': ['OUT', 'Out'],
    'رجوع': ['IN', 'Return'],
    'مع الطرف': ['OPEN', 'With the party'],
    'متأخر': ['OVERDUE', 'Overdue'],
    'مسدّد': ['CLOSED', 'Settled'],
  },
  // 2026-12-30 (HEAVY-HAUL-OVERSIZE): تصنيف النقل الثقيل وأنواع تصاريحه وحالاتها
  heavy_haul: {
    'عادي': ['NORMAL', 'Normal'],
    'ثقيل': ['HEAVY', 'Heavy'],
    'خارج المقاسات': ['OVERSIZE', 'Oversize'],
    'ثقيل جدًا': ['SUPER', 'Super heavy'],
    'تصريح نقل ثقيل': ['HEAVY_PERMIT', 'Heavy transport permit'],
    'تصريح مرور': ['PASS_PERMIT', 'Pass permit'],
    'مرافقة (دورية)': ['ESCORT', 'Escort'],
    'موافقة إدارة المرور': ['TRAFFIC_APPROVAL', 'Traffic authority approval'],
    'ناقص': ['MISSING', 'Missing'],
    'منتهي': ['EXPIRED', 'Expired'],
    'ساري': ['VALID', 'Valid'],
  },
  // 2026-12-30 (LOAD-CONSOLIDATION): أسباب وحالات تجميع الحمولات
  load_consolidation_reasons: {
    'مجموع الطن أكبر من سعة العربية': ['NO_CAPACITY', 'Total tons exceed the truck capacity'],
    'خط مختلف عن باقي الشحنة': ['DIFFERENT_LANE', 'Different lane from the rest of the load'],
    'نوع بضاعة مختلف — مينفعش يتخلط': ['DIFFERENT_CARGO', 'Different cargo kind - cannot be mixed'],
    'المواعيد مش متقاطعة': ['TIME_WINDOW', 'Time windows do not overlap'],
    'بيانات الشحنة ناقصة': ['BAD_DATA', 'Shipment data is incomplete'],
    'متجمّعة': ['GROUPED', 'Grouped'],
    'لوحدها': ['ALONE', 'Alone'],
  },
  // 2026-12-29 (UJ-CORE-02): أسباب إن النقلة ما تدخلش الأرشيف + أعمدة التصدير
  ops_archive_reasons: {
    'النقلة مش مقفولة مالياً': ['NOT_CLOSED', 'Trip is not financially closed'],
    'أحدث من المدة المحددة': ['TOO_NEW', 'Newer than the retention period'],
    'مؤرشفة بالفعل': ['ARCHIVED', 'Already archived'],
    'عليها نزاع أو عجز مفتوح': ['OPEN_DISPUTE', 'Open incident or shortage'],
    'مفيش تاريخ للنقلة': ['NO_DATE', 'Trip has no date'],
  },
  // 2026-12-29 (AFTER-HOURS-MONITOR-1229): أنواع التنبيهات ودرجة خطورتها
  after_hours_kinds: {
    'حركة عربية خارج الوقت': ['MOVE', 'Truck movement outside hours'],
    'تغيير حالة خارج الوقت': ['STATUS', 'Status change outside hours'],
    'إشارة تتبع خارج الوقت': ['PING', 'Tracking ping outside hours'],
    'عالي': ['HIGH', 'High'],
    'متوسط': ['MEDIUM', 'Medium'],
    'منخفض': ['LOW', 'Low'],
  },
  // 2026-12-29 (SCALE-INTEGRATION-1229): أسباب قبول أو رفض قراءة الميزان
  scale_reading_reasons: {
    'مقبولة': ['OK', 'Accepted'],
    'القراءة مش مستقرة': ['UNSTABLE', 'Reading is not stable'],
    'الفارغ أكبر من القائم': ['TARE_OVER_GROSS', 'Tare is greater than gross'],
    'وحدة الوزن غير معروفة': ['BAD_UNIT', 'Unknown weight unit'],
    'التذكرة مسجلة قبل كده': ['DUPLICATE', 'Ticket already recorded'],
    'الفرق عن الوزن المتوقع أكبر من السماح': ['DEVIATION', 'Deviation from expected weight exceeds tolerance'],
  },
  // 2026-12-29 (UNLOAD-PLAN-1229): أسباب وحالات تخطيط التفريغ
  unload_plan_reasons: {
    'مفيش سعة عند المستقبل': ['NO_CAPACITY', 'No capacity at the receiver'],
    'المستقبل مش متسجل بمواعيد': ['NO_RECEIVER', 'Receiver has no schedule'],
    'مفيش وقت وصول': ['UNKNOWN_ETA', 'No ETA'],
    'متأخرة': ['LATE', 'Late'],
    'في الميعاد': ['ON_TIME', 'On time'],
  },
  // 2026-12-29 (LOAD-PLAN-1229): أسباب النقلة اللي مش لاقية موعد تحميل
  load_plan_reasons: {
    'مفيش سعة': ['NO_CAPACITY', 'No free capacity'],
    'جاهزة بعد آخر ميعاد': ['AFTER_WINDOW', 'Ready after the last slot'],
    'مفيش بوابة متاحة': ['NO_DOCKS', 'No dock available'],
    'بيانات النقلة ناقصة': ['BAD_TRIP', 'Trip data is incomplete'],
  },
  // 2026-12-29 (CARRIER-SPECIALTY-1229): أنواع تخصص الناقل
  carrier_specialty_kinds: {
    'جديد': ['NEW', 'New'],
    'متخصص خط': ['LANE', 'Lane specialist'],
    'متخصص بضاعة': ['CARGO', 'Cargo specialist'],
    'متنوع': ['MIXED', 'Mixed'],
  },
  // 2026-12-29 (MATCH-PAY-TERMS-1229): أحكام مطابقة شروط الدفع — الكود إنجليزي ثابت والعربي للعرض
  pay_term_verdicts: {
    'مطابق': ['OK', 'Match'],
    'محتاج موافقة': ['NEEDS_APPROVAL', 'Needs approval'],
    'مرفوض': ['BLOCKED', 'Blocked'],
  },
  // 2026-12-29 (AFTER-HOURS-MONITOR-1229): أنواع التنبيهات ودرجة خطورتها
  after_hours_kinds: {
    'حركة عربية خارج الوقت': ['MOVE', 'Truck movement outside hours'],
    'تغيير حالة خارج الوقت': ['STATUS', 'Status change outside hours'],
    'إشارة تتبع خارج الوقت': ['PING', 'Tracking ping outside hours'],
    'عالي': ['HIGH', 'High'],
    'متوسط': ['MEDIUM', 'Medium'],
    'منخفض': ['LOW', 'Low'],
  },
  // 2026-12-29 (SCALE-INTEGRATION-1229): أسباب قبول أو رفض قراءة الميزان
  scale_reading_reasons: {
    'مقبولة': ['OK', 'Accepted'],
    'القراءة مش مستقرة': ['UNSTABLE', 'Reading is not stable'],
    'الفارغ أكبر من القائم': ['TARE_OVER_GROSS', 'Tare is greater than gross'],
    'وحدة الوزن غير معروفة': ['BAD_UNIT', 'Unknown weight unit'],
    'التذكرة مسجلة قبل كده': ['DUPLICATE', 'Ticket already recorded'],
    'الفرق عن الوزن المتوقع أكبر من السماح': ['DEVIATION', 'Deviation from expected weight exceeds tolerance'],
  },
  // 2026-12-29 (UNLOAD-PLAN-1229): أسباب وحالات تخطيط التفريغ
  unload_plan_reasons: {
    'مفيش سعة عند المستقبل': ['NO_CAPACITY', 'No capacity at the receiver'],
    'المستقبل مش متسجل بمواعيد': ['NO_RECEIVER', 'Receiver has no schedule'],
    'مفيش وقت وصول': ['UNKNOWN_ETA', 'No ETA'],
    'متأخرة': ['LATE', 'Late'],
    'في الميعاد': ['ON_TIME', 'On time'],
  },
  // 2026-12-29 (LOAD-PLAN-1229): أسباب النقلة اللي مش لاقية موعد تحميل
  load_plan_reasons: {
    'مفيش سعة': ['NO_CAPACITY', 'No free capacity'],
    'جاهزة بعد آخر ميعاد': ['AFTER_WINDOW', 'Ready after the last slot'],
    'مفيش بوابة متاحة': ['NO_DOCKS', 'No dock available'],
    'بيانات النقلة ناقصة': ['BAD_TRIP', 'Trip data is incomplete'],
  },
  // 2026-12-29 (CARRIER-SPECIALTY-1229): أنواع تخصص الناقل
  carrier_specialty_kinds: {
    'جديد': ['NEW', 'New'],
    'متخصص خط': ['LANE', 'Lane specialist'],
    'متخصص بضاعة': ['CARGO', 'Cargo specialist'],
    'متنوع': ['MIXED', 'Mixed'],
  },
  // 2026-12-29 (MATCH-PAY-TERMS-1229): أحكام مطابقة شروط الدفع — الكود إنجليزي ثابت والعربي للعرض
  pay_term_verdicts: {
    'مطابق': ['OK', 'Match'],
    'محتاج موافقة': ['NEEDS_APPROVAL', 'Needs approval'],
    'مرفوض': ['BLOCKED', 'Blocked'],
  },
  trip_types: {
    'نقل محلي': ['LOCAL', 'Local haul'],
    'نقل دولي': ['INTL', 'International haul'],
    'نقل متعدد': ['MULTI', 'Multi-stop haul'],
    'نقل حاويات': ['CONTAINERS', 'Container haul'],
  },
  cargo_kinds: {
    'جاف': ['DRY', 'Dry'],
    'مبرد': ['CHILLED', 'Chilled'],
    'مجمد': ['FROZEN', 'Frozen'],
    // 2026-12-19 (قرار محمد): الحاويات والمعدات بقوا نوع بضاعة تحت محلي/دولي
    'حاويات': ['CONTAINERS', 'Containers'],
    'معدات': ['EQUIPMENT', 'Heavy equipment'],
  },
  cargo_types: require('./cargotypes').i18nMap(),   // بند ٤٨٤ (١٨ ديسمبر ٢٠٢٦): من المصدر الوحيد cargotypes.js

  // 2026-12-24 (أمر محمد عبر main): قوايم كبار العملاء — كل قيمة ليها كود إنجليزي ثابت وترجمة،
  // زي باقي القوايم. كانت ناقصة وujmisc-i18n5 كان بيوقع عليها.
  tier_modes: {
    'آلي': ['AUTO', 'Automatic'],
    'يدوي': ['MANUAL', 'Manual'],
  },
  ka_scopes: {
    'الحساب كامل': ['FULL_ACCOUNT', 'Full account'],
    'المبيعات والتحصيل': ['SALES_COLLECTION', 'Sales and collection'],
    'التشغيل': ['OPERATIONS', 'Operations'],
  },
  // 2026-12-24 (أمر محمد عبر main): القوايم اللي كانت من غير ترجمة — كل قيمة بكود إنجليزي ثابت وترجمة.
  guarantee_kinds: {
    'لا شيء': ['NONE', 'None'],
    'ضمان بنكي': ['BANK_GUARANTEE', 'Bank guarantee'],
    'وديعة نقدية': ['CASH_DEPOSIT', 'Cash deposit'],
    'كفيل': ['GUARANTOR', 'Guarantor'],
  },
  attach_kinds: {
    'توكيل': ['POA', 'Power of attorney'],
    'التوكيل': ['POA_SIGNED', 'Power of attorney'],
    'إثبات ملكية': ['OWNERSHIP_PROOF', 'Proof of ownership'],
    'صورة العربية — أمامي': ['TRUCK_FRONT_PHOTO', 'Truck photo - front'],
    'صورة العربية': ['TRUCK_PHOTO', 'Truck photo'],
    'المؤهل الدراسي': ['EDUCATION_CERT', 'Education certificate'],
    'عقد العمل': ['EMPLOYMENT_CONTRACT', 'Employment contract'],
    'إقرار سرية': ['NDA', 'Confidentiality undertaking'],
    'إقرار استخدام النظام': ['SYSTEM_USE_ACK', 'System use acknowledgement'],
    'بيانات التأمينات': ['SOCIAL_INSURANCE', 'Social insurance record'],
    'صورة شخصية': ['PERSONAL_PHOTO', 'Personal photo'],
    'عقد خدمة موقّع': ['SERVICE_CONTRACT_SIGNED', 'Signed service contract'],
    'إقرار حد ائتماني': ['CREDIT_LIMIT_ACK', 'Credit limit acknowledgement'],
    'عقد وكالة موقّع': ['AGENCY_CONTRACT_SIGNED', 'Signed agency contract'],
    'ملكية العربية / عقد الشراء': ['TRUCK_OWNERSHIP_OR_PURCHASE', 'Truck ownership / purchase contract'],
    'فحص فني': ['TECH_INSPECTION', 'Technical inspection'],
    'تصريح ميناء': ['PORT_PERMIT', 'Port permit'],
    'تصريح معبر': ['CROSSING_PERMIT', 'Crossing permit'],
    'شهادة تحليل مخدرات': ['DRUG_TEST', 'Drug test certificate'],
    'فيش جنائي': ['CRIMINAL_RECORD', 'Criminal record certificate'],
  },
  incident_types: {
    'حادث مروري': ['TRAFFIC_ACCIDENT', 'Traffic accident'],
  },
  client_report_types: {
    'حادث مروري': ['TRAFFIC_ACCIDENT', 'Traffic accident'],
  },
  permit_options: {
    'لا توجد تصاريح': ['NONE', 'No permits required'],
    'مطلوب تصريح نقل': ['TRANSPORT', 'Transport permit required'],
    'مطلوب تصريح ميناء': ['PORT', 'Port permit required'],
    'مطلوب تصريح مصنع': ['FACTORY', 'Factory permit required'],
  },
  qty_units: {
    'طن': ['TON', 'Ton'],
    'متر مكعب': ['CBM', 'Cubic metre'],
    'متر طولي': ['LNM', 'Linear metre'],
    'عدد': ['PCS', 'Piece'],
    'كيلو': ['KG', 'Kilogram'],
    // 2026-12-19 (قرار محمد): وحدة الحساب في شاشة الطلب يوم/شهر
    'يوم': ['DAY', 'Day'],
    'شهر': ['MONTH', 'Month'],
  },
  pay_methods: {
    'كاش': ['CASH', 'Cash'],
    'تحويل بنكي': ['BANK', 'Bank transfer'],
    'إنستاباي': ['INSTAPAY', 'InstaPay'],
    'محفظة إيزي كاش': ['EASYCASH', 'EasyCash wallet'],
    'شيك': ['CHEQUE', 'Cheque'],
    'نقدي': ['CASH', 'Cash'],
    'محفظة إلكترونية': ['EWALLET', 'E-wallet'],
    'فودافون كاش': ['VODAFONE_CASH', 'Vodafone Cash'],
    'مقاصة': ['OFFSET', 'Offset'],
  },
  pay_terms: {
    'فوري': ['IMMEDIATE', 'Due immediately'],
    'بعد التفريغ': ['ON_DELIVERY', 'Due on delivery'],
    'آجل بعدد أيام': ['CREDIT', 'Credit terms'],
  },
  truck_types: {
    'تريلا ستارة': ['CURTAIN', 'Curtain-side trailer'],
    'تريلا جوانب (صندوق)': ['BOX', 'Box trailer'],
    'تريلا فرش (سطحة)': ['FLATBED', 'Flatbed trailer'],
    'تريلا قلاب': ['DUMP', 'Tipper trailer'],
    'تريلا مبردة': ['REEFER', 'Refrigerated trailer'],
    'تريلا حاويات': ['CONTAINER', 'Container trailer'],
    'تريلا لوبد (معدات ثقيلة)': ['LOWBED', 'Lowbed (heavy equipment)'],
    'تريلا صهريج': ['TANKER', 'Tanker trailer'],
    'تريلا سيارات (ناقلة)': ['CAR_CARRIER', 'Car carrier'],
    'دينا': ['DINA', 'Dina light truck'],
    'نقل ربع': ['QUARTER', 'Quarter truck'],
    'جامبو': ['JUMBO', 'Jumbo truck'],
    'ونش / رافعة': ['CRANE', 'Crane'],
    'أخرى': ['OTHER', 'Other'],
  },
  countries: {
    'مصر': ['EG', 'Egypt'], 'ليبيا': ['LY', 'Libya'], 'السودان': ['SD', 'Sudan'], 'جنوب السودان': ['SS', 'South Sudan'],
    'الأردن': ['JO', 'Jordan'], 'فلسطين': ['PS', 'Palestine'], 'لبنان': ['LB', 'Lebanon'], 'سوريا': ['SY', 'Syria'],
    'العراق': ['IQ', 'Iraq'], 'السعودية': ['SA', 'Saudi Arabia'], 'الكويت': ['KW', 'Kuwait'], 'البحرين': ['BH', 'Bahrain'],
    'قطر': ['QA', 'Qatar'], 'الإمارات': ['AE', 'United Arab Emirates'], 'عُمان': ['OM', 'Oman'], 'اليمن': ['YE', 'Yemen'],
    'المغرب': ['MA', 'Morocco'], 'الجزائر': ['DZ', 'Algeria'], 'تونس': ['TN', 'Tunisia'], 'موريتانيا': ['MR', 'Mauritania'],
    'تركيا': ['TR', 'Türkiye'], 'قبرص': ['CY', 'Cyprus'], 'اليونان': ['GR', 'Greece'], 'إريتريا': ['ER', 'Eritrea'],
    'جيبوتي': ['DJ', 'Djibouti'], 'الصومال': ['SO', 'Somalia'], 'إثيوبيا': ['ET', 'Ethiopia'], 'تشاد': ['TD', 'Chad'],
  },
  crossings: {
    'رفح': ['RAFAH', 'Rafah crossing'],
    'السلوم': ['SALLUM', 'Sallum crossing'],
    'طابا': ['TABA', 'Taba crossing'],
    'أرقين': ['ARQEEN', 'Arqeen crossing'],
  },
  weight_ranges: {
    'لحد 5 طن': ['UP_TO_5', 'Up to 5 t'],
    'من 5 لـ 10 طن': ['FROM_5_TO_10', '5–10 t'],
    'من 10 لـ 15 طن': ['FROM_10_TO_15', '10–15 t'],
    'من 15 لـ 20 طن': ['FROM_15_TO_20', '15–20 t'],
    'من 20 لـ 25 طن': ['FROM_20_TO_25', '20–25 t'],
    'من 25 لـ 30 طن': ['FROM_25_TO_30', '25–30 t'],
    'أكتر من 30 طن': ['OVER_30', 'Over 30 t'],
  },
};

// حالات الطلب/النقلة التي يحسبها السيرفر
const STATES = {
  'مسودة': ['DRAFT', 'Draft'],
  'ناقص بيانات': ['INCOMPLETE', 'Missing details'],
  'جاري التسعير': ['PRICING', 'Being priced'],
  'تم إرسال عرض السعر': ['QUOTED', 'Quote sent'],
  'تم الاتفاق': ['AGREED', 'Agreed'],
  'بانتظار موافقة الشركة': ['PENDING_APPROVAL', 'Awaiting company approval'],
  'مرفوض': ['REJECTED', 'Rejected'],
  'ملغي': ['CANCELLED', 'Cancelled'],
  'جديد': ['NEW', 'New'],
  'جاري التنفيذ': ['IN_PROGRESS', 'In progress'],
  'تم التسليم': ['DELIVERED', 'Delivered'],
  'منتهية': ['CLOSED', 'Closed'],
  'ملغاة': ['CANCELLED', 'Cancelled'],
  //   مراحل الرحلة (١٥) والمراحل التي يراها العميل (١٠)
  'طلب': ['STAGE_REQUEST', 'Request'],
  'مراجعة الطلب': ['STAGE_REVIEW', 'Request review'],
  'قبول': ['STAGE_ACCEPT', 'Acceptance'],
  'إسناد العربية والسواق': ['STAGE_ASSIGN', 'Truck & driver assignment'],
  'تحرك للتحميل': ['STAGE_HEADING_LOAD', 'Heading to pickup'],
  'في الطريق للتحميل': ['STAGE_ENROUTE_LOAD', 'En route to pickup'],
  'وصول للتحميل': ['STAGE_AT_LOAD', 'Arrived at pickup'],
  'تم التحميل': ['STAGE_LOADED', 'Loaded'],
  'عهدة': ['STAGE_CUSTODY', 'Custody'],
  'تحرك للتسليم': ['STAGE_HEADING_DELIVER', 'Heading to delivery'],
  'في الطريق': ['STAGE_IN_TRANSIT', 'In transit'],
  'وصول للتسليم': ['STAGE_AT_DELIVER', 'Arrived at delivery'],
  'تم التسليم': ['STAGE_DELIVERED', 'Delivered'],
  'تحصيل': ['STAGE_COLLECTION', 'Collection'],
  'انتهاء': ['STAGE_CLOSED', 'Closed'],
};

// صلاحيات الموظفين
const PERMS = {
  owner: ['OWNER', 'Authorised person: adds the company staff and sets their permissions'],
  accounts: ['ACCOUNTS', 'See accounts and prices'],
  driver_phone: ['DRIVER_PHONE', 'See the driver phone during the trip'],
  map: ['MAP', 'See the truck location on the map during the trip'],
  request: ['REQUEST', 'Create a transport request'],
  approve_truck: ['APPROVE_TRUCK', 'Approve or reject the proposed truck'],
  fleet: ['FLEET', 'Add trucks and drivers'],
  quote: ['QUOTE', 'Respond to quote requests'],
  offers: ['OFFERS', 'Choose the price offer on a request (accept or reject)'],
  trusted: ['TRUSTED', 'Trusted client: may request credit or instalments'],
  fuel_wallet: ['FUEL_WALLET', 'Fuel wallet: top up and see the balance'],
};

function pair(map, value) {
  const v = String(value == null ? '' : value).trim();
  const hit = map[v];
  if (hit) return { code: hit[0], ar: v, en: hit[1] };
  return { code: v, ar: v, en: v };
}
function pairs(key, arr) {
  const map = T[key] || {};
  return (Array.isArray(arr) ? arr : []).map((v) => pair(map, v));
}
const DUE_SOURCE = { manual: ['MANUAL', 'Manual date'], auto: ['AUTO', 'Auto from delivery + grace'], none: ['NONE', 'Not set'] };
function dueSourcePair(v) { const p = pair(DUE_SOURCE, v); return p; }
function statePair(v) { const p = pair(STATES, v); return p; }
function permsI18n() { const o = {}; for (const k of Object.keys(PERMS)) o[k] = { code: PERMS[k][0], ar: null, en: PERMS[k][1] }; return o; }

// القوائم التي يبعثها /api/public — نضيف لكل واحدة <name>_i18n بنفس الترتيب
function i18nFor(lists) {
  const L = lists || {};
  const arr = (k) => (Array.isArray(L[k]) ? L[k].map((x) => String((x && x.label) || x || '').trim()).filter(Boolean) : []);
  const out = {};
  for (const k of ['truck_types', 'cargo_kinds', 'qty_units', 'cargo_types', 'permit_options', 'trip_types', 'pay_methods', 'pay_terms', 'installment_plans', 'countries', 'weight_ranges', 'transport_types', 'payment_methods', 'trailer_types', 'price_units']) {
    if (!Array.isArray(L[k])) continue;
    if (k === 'installment_plans') {
      out[k + '_i18n'] = arr(k).map((n) => ({ code: n, ar: n + ' أقساط', en: n + ' instalments' }));
    } else if (k === 'weight_ranges') {
      out[k + '_i18n'] = (L.weight_ranges || []).map((w) => Object.assign(pair(T.weight_ranges, (w && w.label) || w), { tons: w && w.tons != null ? w.tons : null }));
    } else {
      out[k + '_i18n'] = pairs(k, arr(k));
    }
  }
  return out;
}

module.exports = { pairs, pair, statePair, dueSourcePair, permsI18n, i18nFor, T, STATES, PERMS, DUE_SOURCE };
