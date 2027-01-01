'use strict';
// PORTAL-I18N-COMPOSED: جمل portal.js اللي بتتجمّع في السيرفر (نص + قيمة + نص) — بنعيد بناءها زي ما السيرفر بيبنيها
// بالظبط وبنسأل محرك الترجمة الحقيقي: بقت إنجليزي ولا لأ. ده التيست اللي بيثبت إن قوالب {} شغالة على الجمل المجمّعة.
const makeTr = require('./_tri18n');
const AR = /[\u0600-\u06FF]/;
const CASES = [
  ['ACCOUNT_NOT_LINKED', 'حسابك مش مربوط بطرف في النظام (كود C-1042) — كلّم الدعم عشان يظبطوا الحساب.', 'not linked to a party'],
  ['TRIP-LOCKED-CLOSED', 'النقلة مقفولة من ops.ahmed في 2027-01-01 10:22', 'Trip locked by'],
  ['TRIP-LOCKED-PROOF', 'النقلة مقفولة — الإثبات مرفوع من driver.samy في 2027-01-01 10:22', 'proof uploaded by'],
  ['ASSIGN-BEFORE-LICENCE', 'لن تُسند العربية قبل الرخصة: رخصة الشاحنة منتهية', 'will not be assigned before the licence', ['رخصة الشاحنة منتهية']],
  ['TRUCK-STATUS', 'العربية حالتها «في صيانة» — غيّر حالتها الأول', 'change its status first'],
  ['TRUCK-CHANGED', 'اتغيرت عربية النقلة OP-3391: من ABC-123 إلى XYZ-789. السبب: breakdown', 'The trip truck changed'],
  ['TRIP-NOTIFY-BODY', 'النقلة OP-3391. افتح التطبيق للتفاصيل.', 'Open the app for details'],
  ['ACTIVE-ROLE', 'بقى الدور النشط: Nile Co.. الشاشات ستتغير على هذا الدور، وترجع لأي دور آخر من نفس الزرار.', 'The active role is now'],
  ['TRUCK-NOT-YOURS', 'العربية ABC-123 مش على حسابك — المالك ينشئ نقلات على عربيته بس.', 'is not on your account'],
  ['BOL-AMOUNT-OVER', 'المبلغ أكبر من المتبقي على البوليصة (4200.5). عدّل المبلغ.', 'more than what remains on the bill of lading'],
  ['BOL-CANCELLED', 'هذه البوليصة ملغاة، لا يمكن الموافقة أو الاعتراض عليها.', 'cannot be approved or objected to'],
  ['BOL-OLD-VERSION', 'هذه البوليصة نسخة قديمة مستبدلة، لا يمكن الموافقة أو الاعتراض عليها.', 'cannot be approved or objected to'],
  ['CONTRACT-TRUCK-TYPE', 'نوع الشاحنة في العقد «قلاب» غير صالح — عدّل العقد الأول (نوع غير معروف)', 'The truck type in the contract', ['نوع غير معروف']],
  ['LOAD-OVER-CAPACITY', 'الحمولة المطلوبة أعلى من حمولة العربية — الحمولة الكلية 60 طن على 2 شاحنة = 30 طن لكل شاحنة، وأقصى حمولة مسجّلة 25 طن. زوّد عدد الشاحنات أو صحّح أقصى حمولة.', 'Increase the number of trucks'],
  ['DETENTION-VALUES', 'العطلة تتحسب في: التحميل والتعتيق / التحميل فقط / التعتيق فقط.', 'counts at'],
  ['CLIENT-PRICE-NOTE', 'سعر مقترح من العميل: 15000 ج.م — للمراجعة (مش سعر على النقلة)', 'Price suggested by the client'],
  ['ATTACH-TOO-BIG', 'المرفق «bosta.pdf» أكبر من ٢ ميجا.', 'larger than 2 MB'],
  ['PRICE-MISMATCH', 'السعر الذي أرسلته غير مطابق للسعر المرسل من ديزل (15200). حدّث الصفحة وأكّد السعر الظاهر فعليًا.', 'does not match the price sent by Diziel'],
  ['PHOTO-TOO-BIG', 'الصورة «pod.jpg» أكبر من ٢ ميجا. صغّرها وأرسل مرة أخرى — البلاغ لم يُسجل.', 'the report was not recorded'],
  ['STAGE-NOT-REACHED', 'المرحلة «تم التحميل» لسه ما اتسجلتش على الرحلة — اختار مرحلة وصلتلها فعلاً.', 'has not been recorded on the trip yet'],
  ['CLIENT-STAGE-REPORT', 'بلاغ العميل على المرحلة «في الطريق»: the truck was two hours late', 'Client report on the stage'],
  ['PAY-OVER-BALANCE', 'المبلغ أكبر من المتبقي على حسابك (1200). لو كان المبلغ صحيحًا فاكتب سببًا واضحًا (10 حروف على الأقل) — الحسابات ستراجعه قبل أي ترحيل.', 'accounts will review it'],
  ['TRUCK-CAP', 'المبلغ 9000 ج.م أكبر من المتاح على سقف العربية ABC-123 (السقف 20000 ج.م شهريًا، المستخدم 15000 ج.م، المتبقي 5000 ج.م). كلّم صاحب العربية لو محتاج سقف أعلى.', 'Contact the truck owner'],
  ['TRAILER-LINKED', 'المقطورة TRL-456 مربوطة بالقاطرة ABC-123. افكها منها الأول.', 'Unlink it first'],
  ['POA-NAME-MISMATCH', 'مستني توكيل — الاسم في الرخصة (Mohamed Samir) مختلف عن اسم المالك المسجل (Nile Co.)', 'Waiting for a power of attorney'],
  ['WA-SHIPMENT', 'استفسار عن الشحنة OP-3391 — السواق D-77', 'Shipment enquiry'],
  ['TRUCK-LICENCE-ROW', 'ترخيص الشاحنة ينتهي قريباً: ABC-123', 'Truck licence'],
  ['DAYS-LEFT', 'باقي 12 يوم', 'days left'],
  ['EXPIRED-AGO', 'منتهي من 5 يوم', 'Expired'],
  ['MISSING-DATA-TRUCK', 'بيانات ناقصة على الشاحنة ABC-123', 'Missing data on the truck'],
  ['ROAD-LICENCE', 'رخصة النقل البري منتهي', 'Road transport licence'],
  ['DRIVER-INVITE-PENDING', 'دعوة ربط سائق مستنية الرد: samy', 'Driver link invitation'],
  ['STOPS-TOO-MANY', 'أقصى عدد نقاط في الرحلة 12 وانت بعت 15. قلّل النقاط لـ12، أو قسّم الرحلة على أكتر من طلب.', 'at most 12 stops'],
  ['STOP-BAD-OBJECT', 'النقطة رقم 3 غير صالحة. كل نقطة لازم تكون أوبجكت فيه type و place.', 'Stop number 3'],
  ['STOP-BAD-TYPE', 'نوع النقطة رقم 3 يجب أن يكون load (تحميل) أو unload (تسليم). عدّلها وأرسل الطلب مرة أخرى.', 'must be load or unload'],
  ['STOP-NO-PLACE', 'نقطة رقم 3: اكتب المكان في الحقل place، وبعدها أرسل مرة أخرى.', 'write the place in the place field'],
  ['STOP-BAD-DATE', 'نقطة رقم 3: التاريخ يجب أن يكون YYYY-MM-DD مثل 2026-12-16 — عدّله وأرسل مرة أخرى.', 'the date must be YYYY-MM-DD'],
  ['STOPS-NOT-ARRAY', 'stops يجب أن تكون مصفوفة نقاط مرتّبة. أرسلها كـJSON array من الكائنات.', 'ordered array of stops'],
  ['UNKNOWN-FIELDS', 'حقول غير معروفة في الطلب: foo · bar. الحقول المقبولة هي حقول الطلب المعروفة (منها calc, unit, unload_papers, need_waybill, ins_type, pay_terms) — أزل الحقل الغريب وأرسل مرة أخرى.', 'Unknown fields in the request'],
  ['PARTIAL-AGREED', 'اتفق جزئيًا — ناقص 2 شاحنة', 'Partially agreed'],
  ['TASK-INCOMPLETE', 'الطلب ناقص: بيانات السواق. المطلوب: تكميل البيانات قبل ما الرحلة تتسند لسواق.', 'complete the data before the trip is assigned', ['بيانات السواق']],
  ['UNLOAD-PAPERS', 'الطلب OP-3391 محتاج أوراق من التفريغ. العنوان: 6th October warehouse. تكلفة الإرسال على مدير الشاحنة.', 'needs unloading papers'],
  ['PAY-RECEIPT-LINE', 'المبلغ 5000 ج.م • تحويل بنكي • شيك رقم 88123', 'Cheque number'],
  ['LOAD-TOLERANCE', 'الحمولة 32 طن للعربية، والمسموح لنوع «قلاب» 30 طن (وزن إجمالي على المحاور 40 − وزن فارغ 10) — أقصى تجاوز مدفوع 5% = 31.5 طن، وما فوق ذلك ممنوع على الكباري. قلّل الحمولة أو زد عدد العربيات.', 'not allowed on bridges'],
  ['LOAD-CONFIRM-FEE', 'الحمولة أعلى من المسموح لنوع «قلاب» بـ8% (32.4 من 30 طن) — مسموح لحد 5% بتأكيد صريح، وفوق 5% بيتحسب 150 ج عن كل طن زايد. أكّد الزيادة (load_confirm=true) أو قلّل الحمولة.', 'charged for every extra ton'],
  ['LOAD-CONFIRM-PLAIN', 'الحمولة أعلى من المسموح لنوع «قلاب» بـ4% (31.2 من 30 طن) — مسموح لحد 5% بتأكيد صريح. أكّد الزيادة (load_confirm=true) أو قلّل الحمولة.', 'allowed with an explicit confirmation'],
  ['LINK-REQUEST-NOTIFY', 'حساب client.nile عايز يتربط بطرف (C-1042)', 'asked to be linked to a party'],
  ['OPEN-CONTRACT-NOTE', 'من عقد مفتوح #8812 — سعر متفق 15200', 'From contract'],
  ['OPEN-CONTRACT-MISSING', 'العقد المفتوح «OC-99» مش موجود أو مش ساري على حسابك', 'is not active on your account'],
  ['LOAD-AUDIT-DETAIL', 'حمولة أعلى من المسموح بـ8% — اتأكدت من ops.ahmed — إجمالي 32.4 − فارغ 10 = 22.4 طن', 'gross 32.4'],
  ['ADDON-REQUEST-NOTIFY', 'Nile Co. طلب إضافة على OP-3391: زيادة 5 طن', 'requested an addition to', ['زيادة 5 طن']],
  ['ON-BEHALF-OF-CLIENT', 'Ahmed Samir (بدل العميل)', 'on behalf of the client'],
  ['CLIENT-CANCELLED-NO-REASON', 'Nile Co.: القاهرة ← الإسكندرية • من غير سبب — الإلغاء محتاج موافقة الشركة وتحديد المستحق قبل التنفيذ.', 'No reason given'],
];

(async () => {
  const { tr } = await makeTr();
  let pass = 0, fail = [];
  for (const [id, ar, mustHave, vals] of CASES) {
    const en = tr(ar);
    let probe = String(en); for (const v of (vals || [])) probe = probe.split(v).join('«DATA»');
    const left = AR.test(probe);
    const ok = !left && String(en).toLowerCase().includes(mustHave.toLowerCase());
    if (ok) pass++; else fail.push({ id, ar, en, why: left ? 'لسه فيه عربي' : 'مفيش النص الإنجليزي المتوقع: ' + mustHave });
  }
  console.log('PORTAL-I18N-COMPOSED: ' + pass + '/' + CASES.length + ' جملة مجمّعة بقت إنجليزي كامل');
  for (const f of fail) console.log('  ✗ ' + f.id + ' — ' + f.why + '\n      عربي: ' + f.ar + '\n      ناتج: ' + f.en);
  if (fail.length) { console.error('FAIL: ' + fail.length + ' جملة مجمّعة لسه مش إنجليزي (' + fail.map((f) => f.id).join(', ') + ')'); process.exit(1); }
})();
