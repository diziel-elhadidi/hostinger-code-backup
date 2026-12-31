'use strict';
// error_en (2026-12-15 — قرار محمد): كل رسالة خطأ بترجع للمستخدم لازم معاها نسخة إنجليزية.
// المفتاح = نص الخطأ العربي كما يُولَّد بالحرف. القيمة = نفس المعنى بالإنجليزي.
// إن لم توجد ترجمة، فلا error_en — والعميل يرجع للعربي (لا نص مكسور).
const fs = require('fs'); const path = require('path');
const MAP = {
// 2026-12-31 — ٧٧ رسالة كانت بتطلع «Something went wrong» في الواجهة الإنجليزية (بند ٣٠ ديسمبر)
"اكتب الوقت بصيغة HH:MM":"Enter the time as HH:MM",  // afterhours.js:173
"نوع التعويض مطلوب":"The compensation type is required",  // compapprove.js:39
"اختار مسؤول اعتماد واحد على الأقل":"Select at least one approval officer",  // compapprove.js:41
"دور غير معروف:":"Unknown role:",  // compapprove.js:43
"السقف لازم يكون أكبر من صفر — لو النوع ممنوع يتشال من القايمة":"The cap must be greater than zero — if the type is disallowed, remove it from the list",  // compcaps.js:37
"نص السياسة مطلوب":"The policy text is required",  // comppolicy.js:34
"مفيش مسودة تنشر — اكتب نص السياسة الأول":"There is no draft to publish — write the policy text first",  // comppolicy.js:47
"اسم الموظف مطلوب":"The employee name is required",  // conflicts.js:47
"الطرف المعلن مطلوب (كود المالك/المورد/الشريك)":"The disclosed party is required (owner/supplier/partner code)",  // conflicts.js:49
"نوع العلاقة غير معروفة — المتاح:":"Unknown relationship type — available:",  // conflicts.js:51
"اكتب وصف العلاقة — الإفصاح من غير وصف مش إفصاح":"Describe the relationship — a disclosure without a description is not a disclosure",  // conflicts.js:53
"اكتب سبب رفع الإفصاح":"Enter the reason for raising the disclosure",  // conflicts.js:69
"القايمة للقراءة فقط — التعديل من شاشة العميل":"The list is read only — editing is from the client screen",  // creditlimits.js:66
"مفيش عجز معتمد على النقلة دي، أو مفيش فاتورة صادرة تتخصم منها":"There is no approved shortfall on this trip, or no issued invoice to deduct from",  // creditnotes.js:217
"اكتب رقم الإيصال":"Enter the receipt number",  // ereceipt.js:246
"لا يُسجَّل شحن قبل تأكيد بيانات الحساب البنكي بالهاتف. علّم على التأكيد أولًا — والتواصل بواتساب من صفحة التواصل.":"No top-up is recorded before the bank account details are confirmed by phone. Tick the confirmation first —",  // fuel.js:219
"منح استثناء البوابة بإيد محمد بالاسم وحده — مش بالدور.":"Granting a gate exception is in Mohamed's hands by name alone — not by role.",  // gateoverride.js:51
"سحب استثناء البوابة بإيد محمد بالاسم وحده — مش بالدور.":"Withdrawing a gate exception is in Mohamed's hands by name alone — not by role.",  // gateoverride.js:68
"معلّق بلا منشئ مسجّل — مينفعش يتعتمد قبل ما يبقى منشئه معروف (الأربع عيون).":"Pending with no recorded creator — it cannot be approved before its creator is known (four-eyes).",  // gl.js:251
"تاريخ الاجتماع مطلوب (YYYY-MM-DD)":"The meeting date is required (YYYY-MM-DD)",  // govmeetings.js:42
"عنوان الاجتماع مطلوب":"The meeting title is required",  // govmeetings.js:44
"الاجتماع معتمد ومتقفل — مفيش قرارات جديدة عليه":"The meeting is approved and closed — no new decisions on it",  // govmeetings.js:54
"نص القرار مطلوب":"The decision text is required",  // govmeetings.js:56
"مفيش محضر — الاجتماع مابيتعتمدش من غير محضر":"There are no minutes — the meeting cannot be approved without minutes",  // govmeetings.js:68
"نوع التصريح لازم يكون واحد من:":"The permit type must be one of:",  // heavyhaul.js:173
"مايتديش منحة لنفسك":"Do not grant yourself a permission",  // invaccess.js:37
"فيه منحة سارية للمستخدم":"The user already has an active grant",  // invaccess.js:41
"اكتب سبب إلغاء المنحة":"Enter the reason for cancelling the grant",  // invaccess.js:55
"اسم المستثمر المحتمل مطلوب":"The prospect's name is required",  // invprospects.js:32
"بيانات التواصل مطلوبة — مستثمر من غير تواصل مش سجل":"Contact details are required — a prospect with no contact is not a record",  // invprospects.js:34
"مرحلة غير معروفة — المتاح:":"Unknown stage — available:",  // invprospects.js:36
"الانتقال من «":"Moving from “",  // invprospects.js:55
"» محتاج سبب مكتوب":"” requires a written reason",  // invprospects.js:55
"اكتب التاريخ بصيغة YYYY-MM-DD":"Enter the date as YYYY-MM-DD",  // loadconsolidation.js:172
"من غير شروط دفع — حدد كاش أو آجل قبل قبوله.":"Without payment terms — set cash or credit before accepting it.",  // offers-accept.js:84
"اختار نوع العميل: فرد أو شركة":"Select the client type: individual or company",  // onboard.js:207
"اكتب إيميل صحيح، مثال: name@gmail.com — أو سيبه فاضي.":"Enter a valid email, e.g. name@gmail.com — or leave it empty.",  // onboard.js:217
"المدة بالشهور بين ١ و٦٠":"The duration in months is between 1 and 60",  // opsarchive.js:158
"اكتب حصص الشركاء — مفيش قايمة فاضية":"Enter the partners' shares — no empty list",  // partnershares.js:38
"كل صف لازم يكون له كود شريك":"Every row must have a partner code",  // partnershares.js:42
"متكرر — حصة واحدة لكل شريك":"Duplicate — one share per partner",  // partnershares.js:43
"نسبة الشريك":"Partner share",  // partnershares.js:46
"لازم تكون بين ٠ و١٠٠":"Must be between 0 and 100",  // agenttargets.js:45
"٪ — لازم ١٠٠٪ بالظبط":"% — it must be exactly 100%",  // partnershares.js:51
"اكتب كود العرض":"Enter the offer code",  // paytermsmatch.js:237
"مفيش حصص شركاء مسجّلة — التوزيع محتاج حصص":"No partner shares are recorded — distribution needs shares",  // profitdist.js:29
"٪ — التوزيع محتاج ١٠٠٪":"% — the distribution needs 100%",  // profitdist.js:30
"المبلغ الموزّع لازم يكون أكبر من صفر":"The distributed amount must be greater than zero",  // profitdist.js:32
"الوحدة «":"The unit “",  // server.js:635
"» مالهاش أساس سعر — العرض يتسعّر بوحدة طن أو بالتة أو عربية.":"” has no price basis — the offer is priced per ton, pallet or truck.",  // server.js:635
"النقلة عليها دفعة مسجلة. للتعديل اكتب سبب (٥ أحرف على الأقل) في price_override.":"The trip has a recorded payment. To change it, enter a reason (at least 5 characters) in price_override.",  // server.js:723
"تعديل السعر محتاج سبب مكتوب (٥ أحرف على الأقل) في price_override.":"Changing the price needs a written reason (at least 5 characters) in price_override.",  // server.js:727
"بوابة البوليصة مالهاش وضع «مقفولة» — البوليصة ماتطلعش من غير تأمين الناقل. اختار warn أو block.":"The waybill gate has no “closed” mode — a waybill cannot go out without the carrier's insurance. Choose warn or block.",  // server.js:3791
"dwell_fee_invoice يقبل on أو off بس — ومفيش أي حاجة اتغيرت.":"dwell_fee_invoice accepts on or off only — and nothing was changed.",  // server.js:3813
"سياسة كلمة المرور:":"Password policy:",  // server.js:3937
"رقم من ٦ لـ١٢٨":"A number from 6 to 128",  // server.js:3937
"وحدات السعر: اكتب وحدة واحدة على الأقل":"Price units: enter at least one unit",  // server.js:3938
"وحدات السعر: اسم الوحدة أطول من ٤٠ حرف":"Price units: the unit name is longer than 40 characters",  // server.js:3938
"مفيش فاعل محدد — التفعيل بيتطلب حساب مالك أو مدير مالي.":"No actor is identified — activation requires an owner account or a finance manager.",  // vatgate.js:98
"تفعيل ضريبة القيمة المضافة للمالك أو المدير المالي بس — الدور «":"Enabling VAT is for the owner or the finance manager only — the role “",  // vatgate.js:99
"لازم تأكيد مكتوب بنص مطابق: «":"A written confirmation with the exact text is required: “",  // vatgate.js:103
"» — مفيش تفعيل بالضغط على مفتاح.":"” — no activation by flipping a switch.",  // vatgate.js:103
"مفيش رقم تسجيل ضريبي مؤكد في النظام (company_tax_id + tax_no_confirmed) — ممنوع تفعيل ضريبة من غير تسجيل مسجل.":"There is no confirmed tax registration number in the system (company_tax_id + tax_no_confirmed) — VAT cannot be enabled without a recorded registration.",  // vatgate.js:110
"الرقم الضريبي اللي في الطلب (":"The tax number in the request (",  // vatgate.js:112
") مختلف عن المسجل في النظام (":" ) differs from the one recorded in the system (",  // vatgate.js:112
"تاريخ التسجيل الضريبي مطلوب بصيغة YYYY-MM-DD.":"The tax registration date is required as YYYY-MM-DD.",  // vatgate.js:116
"تاريخ التسجيل في المستقبل (":"The registration date is in the future (",  // vatgate.js:119
") — التسجيل بيتم قبل التفعيل مش بعده.":" ) — registration happens before activation, not after.",  // vatgate.js:119
"إطفاء ضريبة القيمة المضافة للمالك أو المدير المالي بس — الدور «":"Disabling VAT is for the owner or the finance manager only — the role “",  // vatgate.js:140
"سبب الإطفاء مطلوب (٥ حروف على الأقل) — بيتسجل في التدقيق.":"The disabling reason is required (at least 5 characters) — it is recorded in the audit log.",  // vatgate.js:142
"مقدّم العرض مطلوب":"The bidder is required",  // vipumbrella.js:162
"إعدادات المظلة ناقصة:":"The umbrella settings are incomplete:",  // vipumbrella.js:178
"— الميزة مش بتشتغل بأرقام افتراضية":"— the feature does not run on default figures",  // vipumbrella.js:178
"اكتب كود الطلب ومقدّم العرض":"Enter the request code and the bidder",  // vipumbrella.js:189
"— مفيش ترسية بأرقام افتراضية":"— no award on default figures",  // vipumbrella.js:193
"العرض مش صالح للترسية":"The offer is not valid for award",  // vipumbrella.js:196
"نسب الصرف لازم تجمع ١٠٠٪ (المجموع الحالي":"The payout shares must total 100% (the current total",  // vipumbrella.js:199
"الطرف المرتبط بالحساب غير موجود":"The party linked to this account was not found",
"الطرف المرتبط بالحساب غير موجود":"The party linked to this account was not found",
"الرحلة غير موجودة":"Trip not found",
"الرحلة غير موجودة":"Trip not found",
"الطلب غير موجود":"Request not found",
"الطلب غير موجود":"Request not found",
"الطلب أو الرحلة غير موجودة":"Request or trip not found",
"العربية غير موجودة":"Truck not found",
"الشاحنة غير موجودة":"Truck not found",
"المرفق غير موجود":"Attachment not found",
"المرفق غير موجود":"Attachment not found",
"الملف غير موجود على السيرفر":"The file is not on the server",
"رفع ملفات التطبيقات اتوقف — التطبيقات بتتنشر على Google Play.":"App file uploads are closed — apps ship through Google Play only.",

"الصورة غير موجودة":"Image not found",
"التصريح غير موجود":"Permit not found",
"الحساب غير موجود":"Account not found",
"العقد غير موجود":"Contract not found",
"السائق غير موجود":"Driver not found",
"السائق غير موجود":"Driver not found",
"الربط غير موجود":"Link not found",
"المصروف غير موجود":"Expense not found",
"المصروف غير موجود":"Expense not found",
"الجلسة غير موجودة":"Session not found",
"الطرف غير موجود":"Party not found",
"مفيش أي حقل مستندات اتغيّر":"No document field changed",
"ملف معرفة صفحة الطلب غير متاح":"The request page knowledge file is not available",
"الإيصال ده مسجل عندنا بالفعل ومستني مراجعة المالية — مش محتاج ترفعه تاني":"This receipt is already on file and waiting for finance review - you do not need to upload it again",
"الطرف غير نشط":"The party is inactive",
"الطرف ما زال في انتظار موافقة الإدارة":"The party is still awaiting admin approval",
"محاولات كثيرة. انتظر دقيقة وحاول مرة أخرى.":"Too many attempts. Wait a minute and try again.",
"محاولات كثيرة. انتظر دقيقة وحاول مرة أخرى.":"Too many attempts. Wait a minute and try again.",
"حسابك لا يملك صلاحية طلب نقل. تواصل مع الشخص المفوَّض في مؤسستك.":"Your account has no permission to request transport. Contact your organisation's authorised person.",   // DEF-063 (قرار محمد ٣١/١٢): توحيد الترجمة على نسخة ui.9360 — النص العربي ما اتغيّرش
"حسابك لا يملك صلاحية إدارة الأسطول. تواصل مع الشخص المفوَّض في مؤسستك.":"Your account cannot manage the fleet. Contact the authorized person at your company.",
"حسابك لا يملك صلاحية إدارة الأسطول.":"Your account cannot manage the fleet.",
"حسابك لا يملك صلاحية الأسطول.":"Your account cannot access the fleet.",
"حسابك لا يملك صلاحية على الطلبات. تواصل مع الشخص المفوَّض في مؤسستك.":"Your account cannot access requests. Contact the authorized person at your company.",
"حسابك لا يملك صلاحية على الحسابات. تواصل مع الشخص المفوَّض في مؤسستك.":"Your account cannot access accounts. Contact the authorized person at your company.",
"حسابك لا يملك صلاحية الموافقة على السيارات. تواصل مع الشخص المفوَّض في مؤسستك.":"Your account cannot approve trucks. Contact the authorized person at your company.",
"حسابك لا يملك صلاحية الموافقة على التسوية. تواصل مع الشخص المفوَّض في مؤسستك.":"Your account cannot approve settlements. Contact the authorized person at your company.",
"حسابك لا يملك صلاحية إضافة شاحنات أو سائقين. تواصل مع الشخص المفوَّض في مؤسستك.":"Your account cannot add trucks or drivers. Contact the authorized person at your company.",
"حسابك لا يملك صلاحية دعوة سائقين. تواصل مع الشخص المفوَّض في مؤسستك.":"Your account cannot invite drivers. Contact the authorized person at your company.",
"اكتب الاسم كامل":"Enter the full name",
"اكتب مبلغ أكبر من صفر.":"Enter an amount greater than zero.",
"نسبة المقدم يجب أن تكون من ١ إلى ٩٩.":"The advance percentage must be between 1 and 99.",
"حدد التأمين (ins_type): insured (مؤمن) أو uninsured (غير مؤمن).":"Specify insurance (ins_type): insured or uninsured.",
"العنوان غير موجود على حسابك":"That address is not on your account",
"العنوان مطلوب":"Address is required",
"اكتب العنوان":"Enter the address",
"وصلت الحد الأقصى (١٠٠ عنصر). احذف واحد الأول.":"You reached the limit (100 items). Delete one first.",
"وسيلة السداد غير معروفة — اختار من: ":"Unknown payment method — choose from: ",
"السداد الآجل: اكتب عدد الأقساط.":"Credit payment: enter the number of installments.",
"عدد الأقساط لازم يكون من: ":"The number of installments must be between: ",
"حدد: محتاج أوراق من التفريغ؟ (نعم/لا).":"Specify: do you need papers from unloading? (yes/no).",
"لا يوجد أي تعديل في الطلب":"No changes in the request",
"اكتب سبب الرفض":"Enter the rejection reason",
"المقطورة ":"Trailer ",
"إدارة موظفي المؤسسة للشخص المفوَّض فقط":"Company staff management is for the authorized person only",
"العقود للعملاء بس":"Contracts are for clients only",
"طريقة غير مدعومة":"Method not supported",
"وصل هذا الطلب إلى مرحلة الاتفاق، فلا يُلغى من التطبيق. سجّلنا طلبك وأرسلناه إلى التشغيل، وسيتواصل معك بالمستحق قبل الإلغاء.":"This request already reached the agreement stage, so it cannot be cancelled from the app. We logged your request and sent it to operations; they will contact you about the amount due before cancelling.",
"نوع بضاعة غير معروف. اختر من القائمة.":"Unknown cargo type. Choose from the list.",
"اخترت «أخرى» — اكتب نوع البضاعة في الخانة الحرة.":"You chose «Other» — type the cargo type in the free-text field.",
"هاتف السائق غير مسجَّل":"The driver phone is not registered",
"عندك سجل سائق بالفعل (":"You already have a driver record (",
"اكتب رقم هاتف صحيحًا (١١ رقمًا يبدأ بـ 01)":"Enter a valid mobile number (11 digits starting with 01)",
"هذا الرقم مسجَّل لسائق آخر":"This number is registered to another driver",
"اختار نوع المستند: رخصة قيادة أو بطاقة/سجل أو صورة":"Choose the document type: driving licence, ID/record, or photo",
"اكتب رقم موبايل صحيح":"Enter a valid mobile number",
"الإيميل غير صحيح":"Invalid email",
"هذه الجلسة التي أنت عليها. استخدم «خروج» إن أردت إغلاقها.":"This is your current session. Use «Log out» to end it.",
"شهر غير صحيح":"Invalid month",
"نوع إشعار غير معروف":"Unknown notification type",
"للتأكيد اكتب كلمة «حذف» في الخانة.":"To confirm, type the word «delete» in the field.",
"النقلة غير موجودة على حسابك: ":"That trip is not on your account: ",
"أوراق التفريغ: القيم المقبولة «أوراق ورقية» أو «واتساب + توقيع إلكتروني» — و«نعم» تتحول إلى أوراق ورقية، و«لا» إلى واتساب + توقيع إلكتروني.":"Unloading papers: accepted values are «paper documents» or «WhatsApp + e-signature» — «yes» becomes paper documents and «no» becomes WhatsApp + e-signature.",
"وحدة الحساب (calc): القيم المقبولة ":"Calculation unit (calc): accepted values ",
"حقول غير معروفة في الطلب: ":"Unknown fields in the request: ",
"الدفع أونلاين غير مفعَّل على النظام بعد.":"Online payment is not enabled on the system yet.",
"المبلغ أكبر من المتبقي على البوليصة (":"The amount is more than the remaining on the policy (",
"توجد لينكات دفع معلَّقة على هذه البوليصة بكل المتبقي. أكمل عليها أو انتظر انتهاءها.":"There are pending payment links on this policy for the full remaining amount. Continue with them or wait for them to expire.",
"المبلغ أكبر من المتبقي القابل للدفع (":"The amount is more than the payable remaining (",
"اختار طريقة دفع من الطرق المتاحة لحسابك":"Choose a payment method from those available on your account",
"هذه البوليصة ":"This policy ",
"اكتب سبب الاعتراض (١٠ أحرف على الأقل)":"Enter the objection reason (at least 10 characters)",
"اكتب اسم المشروع":"Enter the project name",
"اكتب اسم الموظف":"Enter the employee name",
"بريد الموظف إجباري — يُرسل إليه كود الدخول.":"The employee email is required — the login code is sent to it.",
"هذا البريد مستخدم على حساب آخر.":"This email is used on another account.",
"الحساب ما زال في انتظار موافقة الشركة":"The account is still awaiting company approval",
"رفضت الشركة هذا الحساب. تواصل مع الشركة.":"The company rejected this account. Contact the company.",
"اللينك لازم يبدأ بـ http أو https":"The link must start with http or https",
"لم يُسعَّر العقد بعد — انتظر تسعير التشغيل":"The contract has not been priced yet — wait for operations to price it",
"اكتب المسار: مكان التحميل ومكان التسليم":"Enter the route: loading place and delivery place",
"اكتب مدة العقد (تاريخ البداية والنهاية)":"Enter the contract term (start and end date)",
"اكتب اسم الشركة / الجهة":"Enter the company / entity name",
"اكتب عدد العربيات المطلوبة":"Enter the number of trucks required",
"اكتب تاريخ بداية ونهاية العقد":"Enter the contract start and end dates",
"تاريخ النهاية لازم يكون بعد تاريخ البداية":"The end date must be after the start date",
"السداد الآجل محتاج عدد أيام":"Credit payment needs a number of days",
"حدد ميعاد الدفع (pay_terms): advance (مقدم) أو on_delivery (عند التسليم) أو credit (آجل).":"Specify payment timing (pay_terms): advance, on_delivery or credit.",
"موعد الدفع وطريقة السداد غير متطابقين.":"Payment timing and payment method do not match.",
"اكتب القيمة المعلنة للبضاعة للتأمين":"Enter the declared cargo value for insurance",
"اكتب الاسم القديم والجديد":"Enter the old and the new name",
"اسم نوع البضاعة مطلوب":"Cargo type name is required",
"وصلت الحد الأقصى (٢٠ عنوان). احذف واحد الأول.":"You reached the limit (20 addresses). Delete one first.",
"طريقة الدفع غير موجودة على حسابك":"That payment method is not on your account",
"اختار نوع طريقة الدفع":"Choose the payment method type",
"وصلت الحد الأقصى (١٠ طرق). احذف واحدة الأول.":"You reached the limit (10 methods). Delete one first.",
"العنصر غير موجود على حسابك":"That item is not on your account",
"الاسم مطلوب":"Name is required",
"اكتب اسم المكان أو العنوان":"Enter the place name or address",
"المكان غير موجود على حسابك":"That place is not on your account",
"اسم المكان مطلوب":"Place name is required",
"المكان لازم يكون له اسم":"The place must have a name",
"عندك مسودات كتير مفتوحة. كمّل واحدة منها الأول.":"You have too many open drafts. Finish one first.",
"اكتب مكان التحميل ومكان التسليم":"Enter the loading place and the delivery place",
"اكتب حمولة الطلب بالطن — فالوزن هو الأساس الذي يُحدَّد عليه السعر.":"Enter the request load in tons — weight is the basis for pricing.",
"اختار نوع النقل — إجباري في الطلب.":"Choose the transport type — required on the request.",
"النقل الدولي يتطلب كتابة الدولة.":"International transport requires the country.",
"النقل الدولي يتطلب كتابة المنفذ الجمركي.":"International transport requires the customs port.",
"حدد نقطة التحميل على الخريطة — إجبارية.":"Pick the loading point on the map — required.",
"حدد نقطة التسليم على الخريطة — إجبارية.":"Pick the delivery point on the map — required.",
"وصف الشاحنة طويل (الحد الأقصى ١٦٠ حرفًا).":"Truck description is too long (max 160 characters).",
"اختار نوع البضاعة — إجباري (واحد على الأقل).":"Choose the cargo type — required (at least one).",
"أقصى ٥٠ طرد في الطلب.":"Maximum 50 parcels per request.",
"اختار تاريخ ووقت التحميل — إجباريين في «ميعاد محدد».":"Choose the loading date and time — both required for «specific time».",
"ميعاد التحميل في الماضي — اختر تاريخ اليوم أو ما بعده.":"The loading time is in the past — choose today or later.",
"نافذة التحميل لازم تكون بالشكل HH:MM — من وإلى الاتنين.":"The loading window must be HH:MM — both from and to.",
"نافذة التحميل: «إلى» لازم يكون بعد «من».":"Loading window: «to» must be after «from».",
"مرجع العميل أطول من ٦٠ حرف.":"The client reference is longer than 60 characters.",
"آخر ميعاد تسليم لازم يكون تاريخ YYYY-MM-DD.":"The latest delivery date must be YYYY-MM-DD.",
"آخر ميعاد تسليم في الماضي.":"The latest delivery date is in the past.",
"المُخطر الإضافي: الاسم والتليفون الاتنين مع بعض أو سيبهم فاضيين.":"Extra notifier: give both name and phone, or leave both empty.",
"تليفون المُخطر غير صالح.":"The notifier phone is invalid.",
"اكتب أقصى حمولة لكل شاحنة (الحمولة الكلية ÷ عدد الشاحنات).":"Enter the maximum load per truck (total load ÷ number of trucks).",
"اختار وحدة الحساب (calc). القيم المقبولة: ":"Choose the calculation unit (calc). Accepted values: ",
"رقم الطلب غير معروف.":"Unknown request number.",
"أُرسل هذا الطلب بالفعل.":"This request was already sent.",
"لديك طلبات كثيرة قيد المراجعة. انتظر الرد عليها أولًا.":"You have too many requests still under review. Wait for a reply first.",
"العطلة تتحسب في: التحميل والتعتيق / التحميل فقط / التعتيق فقط.":"Demurrage counts at: loading and unloading / loading only / unloading only.",
"التصريح مطلوب: اكتب نوع التصريح ورقمه وتاريخ صلاحيته.":"Permit required: enter the permit type, number and expiry date.",
"مدة الرحلة (أيام): رقم بين ١ و٣٦٥.":"Trip duration (days): a number between 1 and 365.",
"السعر المقترح: اكتب رقم أكبر من صفر.":"Suggested price: enter a number greater than zero.",
"اكتب القيمة المعلنة للبضاعة للتأمين.":"Enter the declared cargo value for insurance.",
"حدد ميعاد السداد (pay_terms): فوري · بعد التفريغ · آجل بعدد أيام.":"Specify payment timing (pay_terms): immediate · after unloading · credit with days.",
"الآجل غير متاح لحسابك بعد: يجب أن تعتمد الشركة العميل للآجل أولًا. اختر مقدمًا أو عند التسليم.":"Credit is not available on your account yet: the company must approve the client for credit first. Choose advance or on delivery.",
"اكتب عدد أيام الآجل (من ١ إلى ٣٦٥).":"Enter the credit days (1 to 365).",
"نسبة السماح لازم تكون أكبر من صفر وأقل من 10٪ — مثال: 0.003 = ٠٫٣٪":"The tolerance must be greater than zero and less than 10% — for example 0.003 = 0.3%",
"العقد المفتوح «":"Open contract «",
"مرفقات الطلب لازم تكون ليستة":"Request attachments must be a list",
"أقصى ٦ مرفقات للطلب":"Maximum 6 attachments per request",
"يوجد مرفق فارغ. احذفه وأرسل مرة أخرى.":"One attachment is empty. Remove it and send again.",
"المرفق «":"The attachment «",
"مجموع المرفقات أكبر من ٦ ميجا — صغّر الصور وأرسل مرة أخرى.":"Attachments total more than 6 MB — shrink the images and send again.",
"خرج هذا الطلب من مرحلة التعديل (":"This request is past the editable stage (",
"اعتُمد الطلب بالفعل — ويتم التعديل من التشغيل.":"The request is already approved — changes go through operations.",
"فُتحت رحلة على هذا الطلب — ويتم التعديل من التشغيل.":"A trip was opened on this request — changes go through operations.",
"نقطة التحميل ونقطة التسليم لازم يكونوا مختلفين.":"The loading point and the delivery point must differ.",
"الوزن لازم يكون أكبر من صفر.":"Weight must be greater than zero.",
"ارفع صورة أو PDF لإثبات التسليم":"Upload a photo or PDF as delivery proof",
"ارفع إثبات التسليم الأول":"Upload the delivery proof first",
"لا توجد عطلة في انتظار موافقتك على هذه الرحلة":"No demurrage is awaiting your approval on this trip",
"هذه الرحلة لا تحتاج موافقتك على الشاحنة":"This trip does not need your approval of the truck",
"الرحلة بدأت بالفعل":"The trip has already started",
"وافقت على هذه الشاحنة بالفعل":"You already approved this truck",
"اكتب سبب الرفض لنرشّح شاحنة مناسبة":"Enter the reason so we can assign a suitable truck",
"التسوية معتمدة بالفعل — لا يوجد ما يُوافق عليه":"The settlement is already approved — nothing left to approve",
"الموافقة على التسوية تُفتح بعد تسليم الشحنة":"Settlement approval opens after the shipment is delivered",
"اكتب سبب عدم الموافقة":"Enter the reason for not approving",
"هذا الطلب مقفول بالفعل":"This request is already closed",
"اكتب تفاصيل المشكلة":"Enter the problem details",
"عندك بلاغات كتير مفتوحة. فريق ديزل هيرد عليها الأول.":"You have too many open reports. The Dizel team will respond to them first.",
"صور الشكوى لازم تكون ليستة":"Complaint photos must be a list",
"أقصى ٣ صور للشكوى":"Maximum 3 photos per complaint",
"توجد صورة فارغة. احذفها وأرسل مرة أخرى.":"One photo is empty. Remove it and send again.",
"الصورة «":"The photo «",
"مجموع الصور أكبر من ٥ ميجا. قلّل عدد الصور أو صغّرها — البلاغ ماتسجلش.":"Photos total more than 5 MB. Reduce the number or shrink them — the report was not saved.",
"اكتب المبلغ الذي حوّلته":"Enter the amount you transferred",
"اختار طريقة الدفع":"Choose the payment method",
"الدفع بالشيك غير متاح للعميل الفرد":"Payment by cheque is not available to individual clients",
"المبلغ أكبر من المتبقي على حسابك (":"The amount is more than the remaining on your account (",
"اكتب سقفًا شهريًا صحيحًا للشاحنة (اكتب ٠ إن لم ترد سقفًا)":"Enter a valid monthly cap for the truck (enter 0 for no cap)",
"اكتب مبلغ المصروف":"Enter the expense amount",
"المبلغ ":"The amount ",
"لا توجد مقطورة مرتبطة بهذه الشاحنة":"No trailer is linked to this truck",
"اكتب لوحة المقطورة":"Enter the trailer plate",
"اختار نوع المستند":"Choose the document type",
"لديك شاحنات كثيرة قيد المراجعة. انتظر اعتمادها أولًا.":"You have too many trucks still under review. Wait for approval first.",
"لازم تكمل: ":"You must complete: ",
"ذكرت أن هناك مقطورة — اكتب لوحة المقطورة":"You said there is a trailer — enter the trailer plate",
"اختار نوع المقطورة":"Choose the trailer type",
"اكتب كود السائق أو رقم موبايله":"Enter the driver code or mobile number",
"حساب السائق غير نشط أو بانتظار اعتماد الإدارة":"The driver account is inactive or awaiting admin approval",
"توجد دعوة ربط مفتوحة لهذا السائق بالفعل":"This driver already has an open link invitation",
"يوجد طلب فك مفتوح بالفعل على هذا الارتباط":"There is already an open unlink request on this link",
"اكتب سبب الفك":"Enter the unlink reason",
"لا يوجد طلب فك من السائق":"There is no unlink request from the driver",
"تم البتّ في الطلب بالفعل":"The request was already decided",
"السائق مرتبط بشاحنة أخرى الآن. ويجب فك الارتباط أولًا.":"The driver is linked to another truck now. That link must be removed first.",
"الشاحنة مربوطة بسائق آخر بالفعل.":"The truck is already linked to another driver.",
"اكتب سبب الرفض — يراه السائق في تاريخه":"Enter the rejection reason — the driver sees it in their history",
"السائق يسجّل نفسه بنفسه؛ أرسل دعوة ربط بكود السائق أو موبايله.":"Drivers register themselves; send a link invitation with the driver code or mobile number.",
"العقد ليس في مرحلة مراجعة البنود":"The contract is not at the clause review stage",
"حدد موقفك من كل بند: ":"State your position on every clause: ",
"اختيار غير صحيح لبند: ":"Invalid choice for clause: ",
"سبب طلب التعديل إلزامي (١٠ أحرف على الأقل): ":"The change reason is required (at least 10 characters): ",
"بريد العميل إجباري عند إنشاء الحساب — يُرسل إليه كود الدخول.":"The client email is required when creating the account — the login code is sent to it.",
"هذا البريد مستخدم على حساب آخر. اكتب بريدًا آخر.":"This email is used on another account. Enter a different email.",
"الحساب لا ينتظر موافقة":"The account is not awaiting approval",
"الحساب مستني الموافقة. استخدم زر (اعتماد الحساب).":"The account is awaiting approval. Use the (Approve account) button.",
"هذه الصفحة لحسابات الأطراف فقط":"This page is for party accounts only",
"موافقة المالك من حساب المورد أو المالك بس":"Owner approval is only from a supplier or owner account",
"التواصل مع السائق من حساب العميل بس":"Contacting the driver is only from a client account",
"لا توجد صلاحية لرؤية هاتف السائق على حسابك":"Your account cannot see the driver phone",
"التواصل مع السائق يفتح بعد قبول السواق للرحلة":"Contact with the driver opens after the driver accepts the trip",
"وضع السائق لأصحاب الشاحنات بس":"Driver mode is for truck owners only",
"وضع السائق لصاحب المؤسسة أو المفوَّض بصلاحية المالك.":"Driver mode is for the company owner or someone granted the owner permission.",
"وضع السائق لحسابات البوابة بس":"Driver mode is for portal accounts only",
"رفع مستندات السائق محتاج صلاحية المالك أو الأسطول.":"Uploading driver documents needs the owner or fleet permission.",
"وحدة الوقود لحسابات الموردين والملاك.":"The fuel module is for supplier and owner accounts.",
"حذف الحساب لصاحب الحساب بس. كلّم الشخص المفوَّض في مؤسستك.":"Deleting the account is for the account owner only. Contact the authorized person at your company.",
"فتح الطلبات من حساب العميل بس":"Opening requests is only from a client account",
"تصاريح الدخول من حساب العميل بس":"Entry permits are only from a client account",
"إضافة المشاريع للشخص المفوَّض فقط":"Adding projects is for the authorized person only",
"دورة هذه النقلة للشريك أو المالك فقط":"This trip cycle is for the partner or the owner only",
"رفع إيصالات الدفع محتاج صلاحية الحسابات. كلّم الشخص المفوَّض في مؤسستك.":"Uploading payment receipts needs the accounts permission. Contact the authorized person at your company.",
"سقف المصروف يحدده صاحب الشاحنة نفسه. والمورد لا يحدد السقف.":"The expense cap is set by the truck owner. A supplier does not set the cap.",
"تسجيل مصروفات العربيات محتاج صلاحية الأسطول.":"Recording truck expenses needs the fleet permission.",
"ربط المقطورات محتاج صلاحية الأسطول. كلّم الشخص المفوَّض في مؤسستك.":"Linking trailers needs the fleet permission. Contact the authorized person at your company.",
"رفع مستندات العربيات محتاج صلاحية الأسطول. كلّم الشخص المفوَّض في مؤسستك.":"Uploading truck documents needs the fleet permission. Contact the authorized person at your company.",
"طلبات الربط لأصحاب الشاحنات بس":"Link requests are for truck owners only",
"ملف السواق لأصحاب العربيات بس":"The driver file is for truck owners only",
"مستندات السواق لأصحاب العربيات بس":"Driver documents are for truck owners only",
"الواتساب مع السواق من بوابة العميل بس":"WhatsApp with the driver is only from the client portal",
"التواصل يفتح بعد بداية الرحلة":"Contact opens after the trip starts",
"دفتر الأماكن والعناوين للعملاء وأصحاب العربيات بس":"The places and addresses book is for clients and truck owners only",
"أماكني للعملاء وأصحاب العربيات بس":"My places is for clients and truck owners only",
"أنواع البضاعة المحفوظة للعملاء وأصحاب العربيات بس":"Saved cargo types are for clients and truck owners only",
"الكشف والأرقام المالية محتاجة صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.":"The statement and financial figures need the «accounts and prices» permission. Contact the authorized person at your company.",
"التحصيلات محتاجة صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.":"Collections need the «accounts and prices» permission. Contact the authorized person at your company.",
"الجدارة الائتمانية محتاج صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.":"The creditworthiness needs the «accounts and prices» permission. Contact the authorized person at your company.",
"الدفع أونلاين للعملاء بس":"Online payment is for clients only",
"المستحقات محتاجة صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.":"Dues need the «accounts and prices» permission. Contact the authorized person at your company.",
"كشف الحساب محتاج صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.":"The account statement needs the «accounts and prices» permission. Contact the authorized person at your company.",
"غير مسموح":"Not allowed",
"إدارة حسابات الأطراف لمدير النظام والمدير التنفيذي":"Party accounts management is for the system admin and the executive manager",
"لا يوجد سجل سائق مرتبط بحسابك":"No driver record is linked to your account",
"السائق غير مسجّل. السائق يسجّل نفسه أولاً ثم أرسل له دعوة ربط.":"The driver is not registered. The driver registers first, then send a link invitation.",
"رقم الشركة غير مسجَّل في الإعدادات":"The company phone is not set in settings",
"هذا الحساب ليس على هذا التطبيق. افتح تطبيقك الصحيح.":"This account is not on this app. Open the right app.",
"POST فقط":"POST only",
"توقيع غير صحيح":"Invalid signature",
"محاولات كثيرة، انتظر دقيقة":"Too many attempts, wait a minute",
"كود الدعوة غير صحيح أو أُلغي.":"The invitation code is invalid or cancelled.",
"أدخل كود التحقق من تطبيق الأكواد":"Enter the code from your authenticator app",
"محاولات كتير على أكواد الاسترجاع. الحساب مقفول مؤقتًا ١٥ دقيقة.":"Too many recovery-code attempts. The account is locked for 15 minutes.",
"كود التحقق غير صحيح":"Invalid verification code",
"حسابك يحتاج بريد جوجل (Gmail) للدخول. اكتبه هنا وسنرسل عليه كود تأكيد.":"Your account needs a Gmail address to sign in. Enter it here and we will send a confirmation code.",
"اكتب البريد الإلكتروني صحيحًا، مثال: name@gmail.com":"Enter a valid email, e.g. name@gmail.com",
"هذا البريد مسجَّل على حساب آخر. اكتب بريدك أنت.":"This email is registered on another account. Enter your own email.",
"الكود غير صحيح أو منتهي. أرسل كودًا جديدًا وحاول مرة أخرى.":"The code is wrong or expired. Send a new code and try again.",
"الكود غير صحيح أو منتهي. ارجع وابدأ الدخول من جديد.":"The code is wrong or expired. Go back and sign in again.",
"لازم تغيّر كلمة المرور المؤقتة أولاً":"You must change the temporary password first",
"لازم توافق على النصوص القانونية الأول (":"You must accept the legal texts first (",
"لازم تفعّل التحقق بخطوتين أولاً":"You must enable two-step verification first",
"شاشات الستاف محتاجة تسجيل دخول":"Staff screens need a sign-in",
"النسخة التجريبية تحتاج رابط دخول. افتح رابط الدخول (?k=…) مرة واحدة على هذا المتصفح، وبعدها سيفتح كل شيء.":"The demo copy needs a login link. Open the login link (?k=…) once in this browser and everything will open.",
"الملف كبير":"The file is too large",
"ملف غير مدعوم":"Unsupported file",
"الملف فاضي":"The file is empty",
"غير موجود":"Not found",
"غير مصرح":"Not authorized",
"الحمولة المطلوبة ":"The requested load ",
" طن للعربية الواحدة، والحد الأقصى لنوع «":" tons per truck, while the maximum for type «",
" طن — أقصى زيادة مسموحة ":" tons — the maximum allowed increase is ",
" طن). قلّل الحمولة أو زوّد عدد العربيات.":" tons). Reduce the load or add more trucks.",
"الحمولة أعلى من الحد القانوني لنوع «":"The load is above the legal limit for type «",
"» بـ":"» by ",
"% — مسموح لحد ":"% — allowed up to ",
"% بتأكيد صريح. أكّد الزيادة (load_confirm=true) أو قلّل الحمولة.":"% with explicit confirmation. Confirm the increase (load_confirm=true) or reduce the load.",
"هذا الطلب مسجَّل عندنا بالفعل برقم ":"This request is already registered with us as ",
" وما زال قيد المراجعة — لا تحتاج إلى إرساله مرة أخرى، وستجده في «طلباتي». وإن أردت طلبًا مختلفًا فغيّر بياناته، وإن كانت إعادة إرسال للطلب نفسه فأرسل Idempotency-Key نفسه.":" and is still under review — you do not need to send it again, you will find it in «My requests». To make a different request change its details; if this is a retry of the same request, send the same Idempotency-Key.",
". كلّم التشغيل لو محتاج تغيير.":". Contact operations if a change is needed.",
"طلب عقد التشغيل من حساب العميل بس":"Operating contract requests are only from a client account",
"طلبات عقود التشغيل لفريق ديزل بس":"Operating contract requests are for the Dizel team only",
"مراجعة وتحويل طلبات العقود للمبيعات والإدارة والتشغيل بس":"Reviewing and converting contract requests is for sales, admin and operations only",
"الحساب غير مرتبط بطرف":"This account is not linked to a party",
"نوع البضاعة مطلوب":"Cargo type is required",
"مكان التحميل مطلوب":"Loading place is required",
"مكان التفريغ مطلوب":"Delivery place is required",
"عدد النقلات المتوقع شهريًا لازم يكون رقم من ١ لـ٥٠٠":"Expected trips per month must be a number from 1 to 500",
"مدة الإخطار المفضّلة بالأيام لازم تكون من ٠ لـ٣٦٥":"Preferred notice period in days must be from 0 to 365",
"سبب الرفض مطلوب — على العميل أن يعرف السبب":"A rejection reason is required — the client needs to know why",
"الطلب اتحوّل عقد بالفعل: ":"The request was already converted to contract: ",
"الطلب مرفوض — ولا يمكن تحويله إلى عقد":"The request is rejected — it cannot be converted",
"حُوّل الطلب إلى عقد — ولا يمكن رفضه":"The request was converted to a contract — it cannot be rejected",
"حُوّل الطلب إلى عقد بالفعل — ولا يحتاج مراجعة":"The request was already converted — no review needed",
"سعر البند المتفق عليه مطلوب (رقم أكبر من صفر)":"The agreed rate price is required (a number greater than zero)",
"مدة الإخطار بالأيام لازم تكون من ٠ لـ٣٦٥":"The notice period in days must be from 0 to 365",
"تعذّر إنشاء العقد من الطلب":"Could not create the contract from the request",
"المسار غير موجود على طلبات العقود":"That path does not exist on contract requests",
"المسار غير موجود على طلبات عقود التشغيل":"That path does not exist on operating contract requests",
"عندك ":"You have ",
"شاشة العقود المفتوحة لفريق العمل بس":"The open contracts screen is for the staff team only",
"تعديل العقود المفتوحة للمبيعات والإدارة والحسابات والتشغيل بس":"Editing open contracts is for sales, admin, accounts and operations only",
"كود العميل مطلوب":"Client code is required",
"كود العميل غير موجود: ":"Client code not found: ",
"تاريخ البداية لازم يكون YYYY-MM-DD":"The start date must be YYYY-MM-DD",
"مدة الإشعار بالأيام لازم تكون رقم بين ٠ و٣٦٥":"The notice period in days must be a number between 0 and 365",
"كود العقد مستخدم بالفعل: ":"Contract code already in use: ",
"العقد غير موجود":"Contract not found",
"الإغلاق بإخطار بس: ":"Closing is by notice only: ",
"تاريخ سريان السعر لازم يكون YYYY-MM-DD":"The rate effective date must be YYYY-MM-DD",
"السعر لازم يكون رقم أكبر من صفر":"The price must be a number greater than zero",
"البند غير موجود":"Rate line not found",
"كود الطلب مطلوب":"Request code is required",
"الطلب غير موجود: ":"Request not found: ",
"النقلة غير موجودة":"Trip not found",
"كود النقلة مطلوب (?op=OP-2026-...)":"Trip code is required (?op=OP-2026-...)",
"سجّل الدخول":"Please sign in",
"هذا للإدارة والتنفيذي فقط":"This is for admin and executive only",
"كلمة مرور حسابك غير صحيحة":"Your account password is incorrect",
"العملية غير موجودة":"Operation not found",
"محاولات كثيرة، حاول بعد ١٥ دقيقة":"Too many attempts, try again in 15 minutes",
"كلمة المرور ٨ أحرف على الأقل":"The password must be at least 8 characters",
"حملات الدعوة للمالك فقط":"Invitation campaigns are for the owner only",
"شاشة تأكيد الأرقام للتشغيل والإدارة":"The number confirmation screen is for operations and admin",
"هذا البند ليس من خطة قسمك":"This item is not part of your department plan",
"الجدارة الائتمانية: ":"Creditworthiness: ",
"لا يمكن إسناد الرحلة للسائق ":"You cannot assign the trip to the driver ",
"لا يمكن تأكيد التسليم قبل: ":"Delivery cannot be confirmed before: ",
"النقلة معتمدة للصرف وأُقفل حساب المورد. وإن كان هناك تصحيح فألغِ الإدارة اعتماد التسوية أولًا.":"The trip is approved for payment and the supplier account is closed. For a correction, admin must cancel the settlement approval first.",
"إجراء غير معروف":"Unknown action",
"اسم المستخدم: حروف إنجليزية وأرقام فقط (3-30)":"Username: English letters and digits only (3-30)",
"اسم المستخدم موجود":"Username already exists",
"كود الموظف غير موجود":"Employee code not found",
"المحاسب يسجل التواصل مع العملاء فقط":"An accountant can only record contact with clients",
"تعديل التسعير للإدارة فقط":"Changing pricing is for admin only",
"تأكيد الرقم لحسابات السواقين بس":"Number confirmation is for driver accounts only",
"اللينك غير موجود":"Link not found",
"العرض غير موجود":"Quote not found",
"القيد غير موجود":"Entry not found",
"هذا الجهاز محظور من حسابك. تواصل مع الإدارة.":"This device is blocked on your account. Contact admin.",
"هذا الجهاز مستخدم بحساب آخر الآن. سجّل الخروج من الحساب الآخر أو تواصل مع مدير النظام.":"This device is currently used by another account. Sign out of that account or contact the system admin.",
"ممنوع":"Forbidden",
"غير مسموح":"Not allowed",
"الحقل مطلوب":"This field is required",
"تاريخ غير صحيح":"Invalid date",
"رقم غير صحيح":"Invalid number",
"اسم المستخدم أو كلمة المرور غير صحيحة":"Wrong username or password",
"الحساب موقوف. كلّم الإدارة.":"The account is suspended. Contact admin.",
"الحساب موقوف حالياً، فمش هينفع تدخل. لو لسه مسجّل جديد: استنى رسالة التفعيل من الشركة. لو حسابك قديم أو محتاج تفعيل: كلّم الشركة على واتساب أو الإيميل info@diziel.com وقولهم رقم موبايلك المسجّل.":"Your account is suspended, so you cannot sign in right now. If you just registered, wait for the company to activate your account. If your account is older or needs activation, contact the company on WhatsApp or at info@diziel.com and give them the mobile number on your account.",
"الحساب موقوف حالياً فمش هينفع تدخل. لو لسه مسجّل جديد: حسابك مستني تفعيل الشركة — هنتواصل معاك على الرقم اللي سجّلت بيه، ومش محتاج تعمل حاجة. لو حسابك قديم أو مقفول: كلّم الشركة على واتساب أو الإيميل info@diziel.com وقولهم رقم موبايلك المسجّل.":"Your account is suspended, so you cannot sign in right now. If you just registered: your account is waiting for the company to activate it — we will contact you on the number you registered with, and you do not need to do anything. If your account is older or was closed: contact the company on WhatsApp or at info@diziel.com and give them the mobile number on your account.",
"يلزم تسجيل الدخول مرة أخرى":"Please sign in again",
"الجلسة انتهت. سجّل الدخول مرة أخرى.":"The session expired. Please sign in again.",
"هذه الصلاحية غير متاحة لحسابك":"This permission is not available on your account",
"لا توجد بيانات":"No data",
"الملف غير مدعوم":"Unsupported file",
"حساب مراجعة للقراءة فقط — ممنوع أي تعديل":"Review account — read-only. Changes are not allowed",
"طلب غير صالح":"Invalid request",
"مفيش بصمة مسجّلة على الحساب ده. سجّل دخول بكلمة المرور مرة واحدة، وبعدها «فعّل البصمة» من قائمة حسابك.":"No fingerprint is registered on this account. Sign in with your password once, then tap \"Enable fingerprint\" from your account menu.",
"قبل ما تسجّل التحميل: صوّر الشحنة وهي بتتحمل — صورة واحدة كفاية. من زرار «صورة التحميل» في الرحلة، وبعدها اضغط تم التحميل.":"Before you record the loading: photograph the shipment while it is being loaded — one photo is enough. Use the \"Loading photo\" button in the trip, then tap Loaded.",
"غير مسموح لك بهذه العملية":"You are not allowed to do this operation",
"مراجعة الدفعات للمالية والإدارة بس":"Payment review is for finance and management only",
"هذا النص لم يُنشر بعد.":"This text has not been published yet.",
"خطأ داخلي في الخادم":"Internal server error",
"اكتب إيميل صحيح، مثال: name@gmail.com — كود التحقق بيتبعت عليه.":"Enter a valid email, e.g. name@gmail.com — the verification code is sent to it.",
"هذه الصفحة لحسابات الوكلاء فقط — حسابك مربوط بطرف مورد/مالك. لو أنت وكيل فعلاً كلّم الدعم يربطوا سجل الوكيل بحسابك.":"This page is for agent accounts only — your account is linked to a supplier/owner party. If you really are an agent, contact support to link the agent record to your account.",
"مسار غير موجود":"Route not found",
"حسابك يحتاج إيميلاً مسجلاً للدخول. اطلب من الشركة إضافة إيميلك على الحساب، وبعدها سيصلك كود دخول على الإيميل.":"Your account needs a registered email to sign in. Ask the company to add your email to the account; a sign-in code will then be sent to it.",
"بوليصة غير موجودة":"Policy not found",
"حسابك يحتاج إيميل جوجل (Gmail) للدخول. اكتبه هنا وسنرسل عليه كود تأكيد.":"Your account needs a Google (Gmail) email to sign in. Enter it here and we will send a verification code to it.",
"المستندات لحسابات الأطراف والسواقين":"Documents are for party and driver accounts",
"مفيش تذكرة ميزان على النقلة دي لسه. سجّل الوزن الأول من تطبيق السواق، وبعدها اقترح التعديل.":"There is no weighbridge ticket on this trip yet. Record the weight first from the driver app, then propose the change.",
"الكود غير صحيح أو انتهت صلاحيته":"The code is incorrect or has expired",
"البوليصة غير موجودة":"The policy was not found",
"هذه الصفحة لحسابات الوكلاء فقط":"This page is for agent accounts only",
"السجل غير موجود":"The record was not found",
"نوع التقييم غلط":"The rating type is wrong",
"هذا الرقم له حساب بالفعل. سجّل الدخول، ولو نسيت كلمة المرور تواصل معنا.":"This number already has an account. Sign in, and if you forgot your password contact us.",
"حسابك لا يزال بانتظار مراجعة الشركة. سيُفعَّل بمجرد المراجعة.":"Your account is still awaiting the company's review. It will be activated once reviewed.",
"حساب شريك من غير منح. المالك يظبط صلاحياته من شاشة الشركاء.":"A partner account with no grants. The owner sets its permissions from the partners screen.",
"هذا الطلب ليس لك":"This request is not yours",
"لا يوجد نص مطلوب منك الآن.":"No text is required from you right now.",
"يوجد اقتراح بانتظار قرار السائق بالفعل. انتظر ردّه أو كلّم العمليات.":"A suggestion is already waiting for the driver's decision. Wait for their reply or contact operations.",
"القارئ غير معروف":"Unknown reader",
"حسابك موقوف لحد ما تأكد رقم موبايلك. اطلب الكود من الشركة على واتساب.":"Your account is suspended until you verify your mobile number. Request the code from the company on WhatsApp.",
"هذا الدور ليس على حسابك. اختر دوراً من القائمة الراجعة في roles.":"This role is not on your account. Pick a role from the list returned in roles.",
"مسار غير معروف.":"Unknown route.",
"لا يمكن فتح نقلة على عرض حالته «جديد» — العرض لازم يكون «تم الاتفاق» الأول.":"You cannot open a trip on an offer whose status is \"New\" — the offer must be \"Agreed\" first.",
"مفتاح غير صالح":"Invalid key",
"جهاز جديد طلب يدخل حسابك — محتاج موافقة من «أجهزتي».":"A new device asked to sign in to your account — it needs approval from \"My devices\".",
"اكتب اسم الشركة أو اسمك":"Enter the company name or your name",
"توكن التحديث غير صالح":"Invalid refresh token",
"مفتاح النسخ الاحتياطي غير صحيح":"The backup key is incorrect",
"وحدة الحساب: مطلوب":"Calculation unit: required",
"الشاشة الكاملة للموظفين":"The full screen is for staff",
"مفيش تذكرة ميزان على النقلة دي.":"There is no weighbridge ticket on this trip.",
"الصورة كبيرة — الحد 8 ميجا":"The image is too large — the limit is 8 MB",
"مالكش صلاحية على محادثة الرحلة دي":"You have no access to this trip's chat",
"صورة الرخصة لازم تتاخد بالكاميرا. الصورة دي جاية من المعرض/الاستديو ومش مقبولة. صوّر الرخصة نفسها دلوقتي من التطبيق وارفعها تاني.":"The licence photo must be taken with the camera. This image came from the gallery/studio and is not accepted. Take a photo of the licence itself now from the app and upload it again.",
"هذا الوكيل غير مربوط بحسابك. أرسل له دعوة وانتظر القبول أولاً.":"This agent is not linked to your account. Send an invitation and wait for acceptance first.",
"حساب العربية للمالك والوكيل بس":"The truck account is for the owner and the agent only",
"هذه البوليصة ملغاة وغير متاحة على حسابك":"This policy is cancelled and not available on your account",
"اكتب كلمة مرور حسابك لتأكيد الإجراء الحساس":"Enter your account password to confirm the sensitive action",
"هذا البريد مسجل على أكثر من حساب. اتصل بمدير النظام.":"This email is registered on more than one account. Contact the system administrator.",
"المسار غير موجود":"The route was not found",
"مواصفات الشاحنة (قياسي): مطلوب":"Truck specification (standard): required",
"انتهاء ترخيص الرأس: مطلوب":"Tractor licence expiry: required",
"انتهاء التأمين: مطلوب":"Insurance expiry: required",
"تعديل مبلغ بعد الإصدار أو التحصيل محتاج سبب مكتوب — ابعت الهيدر X-Edit-Reason.":"Editing an amount after issue or collection needs a written reason — send the X-Edit-Reason header.",
"مالكش صلاحية على أي قسم في المستودع. كلّم مدير النظام.":"You have no access to any warehouse section. Contact the system administrator.",
"الطلب لا يزال معلقاً — انتظر الموافقة":"The request is still pending — wait for approval",
"المستند غير موجود":"The document was not found",
"وزن الحاوية (container_weight) بالكيلوجرام: رقم بين 1 و45000.":"Container weight must be a number between 1 and 45000 kg.",
"هذه النقلة ليست لهذا السائق":"This trip is not for this driver",
"النقلة انتهت — لا توجد علامات عطلة بعد الإقفال":"The trip is closed — no downtime marks after closing",
"هذه النقلة ليست على حسابك":"This trip is not on your account",
"المرحلة غير معروفة. المقبول: load_arrived · load_started · load_done · unload_arrived · unload_started · unload_done":"Unknown stage. Accepted: load_arrived · load_started · load_done · unload_arrived · unload_started · unload_done",
"الموافقة من مالك الشاحنة أو الوكيل المعيّن له":"Approval comes from the truck owner or the agent assigned to it",
"القيمة مكررة":"Duplicate value",
"الطلب مش مفتوح":"The request is not open",
"الملف فارغ":"The file is empty",
"الصورة مفيهاش بيانات كاميرا (EXIF)، فمش واضح إنها متصوّرة من الموبايل. صوّر الرخصة نفسها دلوقتي من كاميرا التطبيق وارفعها تاني.":"The image has no camera data (EXIF), so it is not clear it was taken from the phone. Take a photo of the licence itself now from the app camera and upload it again.",
"اختار نوع المستند من القائمة":"Choose the document type from the list",
"حجم الملف أو الطلب أكبر من المسموح":"The file or request is larger than allowed",
"اختار وحدة الحساب (calc). القيم المقبولة: بالوزن (طن) · بالعدد · إيجار يومي · إيجار شهري · بالنقلة (مبلغ مقطوع)":"Choose the calculation unit (calc). Accepted values: by weight (ton) · by count · daily rental · monthly rental · per trip (lump sum)",
"الطلب غير معتمد بعد — يلزم موافقة الإدارة قبل تحويله إلى أمر شغل.":"The request is not approved yet — management approval is needed before it becomes a work order.",
"الشاشة لحسابات العملاء":"This screen is for client accounts",
"الطباعة مقفولة":"Printing is locked",
"op_code مطلوب":"op_code is required",
"PRINT_GATE":"PRINT_GATE",
"مش لاقيين \"لا يوجد\" في قائمة الأماكن. اختار أقرب مدينة من القائمة، أو اكتب المسافة بالكيلومتر.":"We could not find \"Not listed\" in the places list. Pick the nearest city from the list, or enter the distance in kilometres.",
"مكان التحميل: مطلوب":"Loading place: required",
"هذه الرحلة ليست على مسار أحداث المراحل — التجاوز للمسار الجديد فقط":"This trip is not on the stage-events path — the override is for the new path only",
"هذه الصفحة للإدارة فقط":"This page is for management only",
"طلب التسجيل غير موجود":"The sign-up request was not found",
"لا توجد شاحنات مملوكة لك ولا تفويض مدفوعات على أي شاحنة":"You have no trucks of your own and no payment authorisation on any truck",
"سجّل الدخول الأول.":"Sign in first.",
"العرض لا يزال بانتظار موافقة الإدارة. بعد الموافقة يتحول إلى أمر شغل.":"The offer is still awaiting management approval. Once approved it becomes a work order.",
"لوحة الرأس (القاطرة): لازم تحتوي على حروف وأرقام (مثال: ن ق ل 4521)":"Headboard (tractor): must contain letters and digits (example: N Q L 4521)",
"لن تبدأ النقلة: رخصة السائق منتهية أو غير مسجلة · الرقم القومي غير مسجل (14 رقماً) · لا توجد صورة وجه معتمدة — على السائق رفع صورته من مستنداته وعلى الأدمن اعتمادها":"The trip cannot start: the driver's licence is expired or not registered · national ID not registered (14 digits) · no approved face photo — the driver uploads their photo from their documents and the admin approves it",
"قناة التحويل لحسابات العملاء":"Transfer channel for client accounts",
"الإيميل المسجل على حسابك لا يستقبل رسائل، فلا يوجد كود سيصلك. كلّم الشركة لنحدّث الإيميل أو نفعّل طريقة دخول أخرى.":"The email registered on your account does not receive mail, so no code will reach you. Contact the company to update the email or enable another sign-in method.",
"عروض أسعار الموردين للإدارة والتشغيل والمبيعات":"Supplier quotes are for management, operations and sales",
"شاشة القرارات والمعلومات للمالك والأدمن":"The decisions and information screen is for the owner and admin",
"الطلب غير موجود":"The request was not found",
"الكود غلط أو منتهي. اطلب كود جديد":"The code is wrong or expired. Request a new code",
"عدد الأقساط المطلوب كبير — الحد 24.":"The requested number of instalments is too high — the limit is 24.",
"أيام الآجل غير محددة على حسابك — كلّم الشركة لتحددها أولًا.":"Credit days are not set on your account — contact the company to set them first.",
"العميل لم يطلب أقساطًا على هذا الطلب":"The client has not requested instalments on this request",
"القرار لازم يكون approve أو reject":"The decision must be approve or reject",
"الطلب سُعِّر بالفعل — التعديل يتم من التشغيل.":"This request is priced — changes go through operations",
"طلب الأقساط حُسم من قبل:":"The instalment request has already been decided:",
};
const IDX = {};
for (const k of Object.keys(MAP)) { const kt = k.trim(); let v = MAP[k]; if (/[\s:]$/.test(k) && !/\s$/.test(v)) v = v + ' '; IDX[kt] = v; }   // 2026-12-15: توحيد المسافات — الرسائل بتتبني بـtemplate literals فالمسافة الأخيرة بتضيع
// 2026-12-15: رسائل الحمولة مركّبة بأرقام — قوالب لا مفاتيح ثابتة
const TPL = [
  [/^الحمولة ([0-9.]+) طن للعربية، والمسموح لنوع «(.+?)» ([0-9.]+) طن \(وزن إجمالي على المحاور ([0-9.]+) − وزن فارغ ([0-9.]+)\) — أقصى تجاوز مدفوع ([0-9.]+)% = ([0-9.]+) طن، وفوق كده ممنوع من الكباري\. قلّل الحمولة أو زوّد عدد العربيات\.$/,
    (m) => 'The load is ' + m[1] + ' tons per truck, while the allowed for type «' + m[2] + '» is ' + m[3] + ' tons (gross on axles ' + m[4] + ' − empty weight ' + m[5] + ') — the maximum paid overage is ' + m[6] + '% = ' + m[7] + ' tons; above that bridges are prohibited. Reduce the load or add more trucks.'],
  [/^الحمولة أعلى من المسموح لنوع «(.+?)» بـ([0-9.]+)% \(([0-9.]+) من ([0-9.]+) طن\)(.*)$/,
    (m) => 'The load is above the allowed for type «' + m[1] + '» by ' + m[2] + '% (' + m[3] + ' of ' + m[4] + ' tons)' + String(m[5] || '').replace(/^\s*—\s*/, ' — ').replace('مسموح لحد', 'allowed up to').replace('بتأكيد صريح', 'with explicit confirmation').replace('وفوق', 'and above').replace('بيتحسب', 'is charged').replace('ج عن كل طن زايد', ' EGP per extra ton').replace('أكّد الزيادة (load_confirm=true) أو قلّل الحمولة', 'Confirm the increase (load_confirm=true) or reduce the load').replace(/\.\s*$/, '.')],
  [new RegExp("^لازم توافق على النصوص القانونية الأول \\((\\d+) نص\\) قبل الشغل\\.$"),
    (m) => "You must accept the legal texts first (" + m[1] + " text(s)) before you start."],
  [new RegExp("^بعتنا كود من 6 أرقام على إيميلك (.+)\\. الكود صالح لمدة 10 دقايق\\. لو الكود مش وصلك خلال دقيقتين، كلّم الشركة\\.$"),
    (m) => "We sent a 6-digit code to your email " + m[1] + ". The code is valid for 10 minutes. If it does not arrive within two minutes, contact the company."],
  [new RegExp("^حسابك مش مربوط بطرف في النظام \\(كود (.+)\\) — كلّم الدعم عشان يظبطوا الحساب\\.$"),
    (m) => "Your account is not linked to a party in the system (code " + m[1] + ") — contact support to fix the account."],
  [new RegExp("^وزن التحميل مسجّل قبل ما التحميل يخلص \\(خلاص التحميل (.+)، الوزن (.+)\\)\\. سجّل خلاص التحميل من شاشة العطلة، وبعدها سجّل الوزن\\.$"),
    (m) => "The loading weight was recorded before loading finished (load completed " + m[1] + ", weight " + m[2] + "). Record the load completion from the downtime screen, then record the weight."],
  [new RegExp("^حقول مش معروفة في الطلب: (.+)\\. الحقول المقبولة هي حقول الطلب المعروفة \\(منها calc, unit, unload_papers, need_waybill, ins_type, pay_terms\\) — شيل الحقل الغريب وابعت تاني\\.$"),
    (m) => "Unknown fields in the request: " + m[1] + ". Accepted fields are the known request fields (including calc, unit, unload_papers, need_waybill, ins_type, pay_terms) — remove the odd field and resend."],
  [new RegExp("^القسم ده \\(«(.+)»\\) مقفول: محتاج منحة من المالك \\(30 يوم\\) من شاشة صلاحيات IT$"),
    (m) => "This section is locked: it needs a 30-day grant from the owner on the IT permissions screen"],
  [new RegExp("^نوع النقطة رقم (\\d+) لازم يكون load \\(تحميل\\) أو unload \\(تسليم\\)\\."),
    (m) => "Stop " + m[1] + " type must be load or unload."],
  [new RegExp("^أقصى عدد نقاط في الرحلة (\\d+) \\(وصلت (\\d+)\\)\\.$"),
    (m) => "The maximum number of stops per trip is " + m[1] + " (you reached " + m[2] + ")."],
  [new RegExp("^المرحلة «(.+)» مسجّلة بالفعل في (.+)$"),
    (m) => "This stage is already recorded at " + m[2]],
  [new RegExp("^أبعاد الصورة (\\d+)×(\\d+) والحد (\\d+) بكسل\\. صغّرها من التطبيق وارفعها تاني\\.$"),
    (m) => "The image is " + m[1] + "x" + m[2] + " and the limit is " + m[3] + " pixels. Resize it in the app and upload it again."],
  [new RegExp("^حجم الصورة ([\\d.]+) ميجا والحد (\\d+) ميجا\\. صغّر الصورة من التطبيق \\(1600 بكسل، حوالي 300 كيلو\\) وارفعها تاني\\.$"),
    (m) => "The image is " + m[1] + " MB and the limit is " + m[2] + " MB. Resize it in the app (1600 px, about 300 KB) and upload it again."],
  [new RegExp("^الطلب ده خرج من مرحلة التعديل \\((.+)\\)\\. كلّم التشغيل لو محتاج تغيير\\.$"),
    (m) => "This request is past the editing stage. Contact operations if you need a change."],
  [new RegExp("^الشاحنة: الكود (.+) غير موجود$"),
    (m) => "Truck: code " + m[1] + " was not found"],
  [new RegExp("^كود العرض: الكود (.+) غير موجود$"),
    (m) => "Offer code: " + m[1] + " was not found"],
  [new RegExp("^الجدارة الائتمانية: حد ائتمان العميل (.+) صفر — البيع بالأجل ممنوع\\. وثّق بياناته وقيّمه وارفع حده الأول، أو خلّي الدفع كاش/عند التسليم\\.$"),
    (m) => "Creditworthiness: this client has a zero creditworthiness — credit sales are not allowed. Document and rate them and raise their limit first, or make the payment cash/on delivery."],
  [new RegExp("^الدفعة ([\\d,.]+) EGP أكبر من المتبقي ([\\d,.]+) EGP\\. سجّل الزيادة كرصيد دائن\\.$"),
    (m) => "The payment of " + m[1] + " EGP is more than the remaining " + m[2] + " EGP. Record the excess as a credit balance."],
  [new RegExp("^نوع الشاحنة: القيمة \\((.+)\\) ليست من القائمة$"),
    (m) => "Truck type: this value is not in the allowed list"],
  [new RegExp("^الماركة: القيمة \\((.+)\\) ليست من القائمة$"),
    (m) => "Brand: this value is not in the allowed list"],
  [new RegExp("^مواصفات الشاحنة \\(قياسي\\): القيمة \\((.+)\\) ليست من القائمة$"),
    (m) => "Truck specification (standard): this value is not in the allowed list"],
];
// 2026-12-15: رسائل العطلة (dwell) ونقاط الرحلة والحاويات — إنجليزي توجيهي (الخطوة القادمة، لا ترجمة حرفية)
const DWELL_LABEL_EN = { 'وصلت للتحميل': 'Arrived for loading', 'بدأت التحميل': 'Started loading', 'خلصت التحميل': 'Finished loading', 'وصلت للتفريغ': 'Arrived for unloading', 'بدأت التفريغ': 'Started unloading', 'خلصت التفريغ': 'Finished unloading' };
Object.assign(IDX, {
  'الوقت غير مقروء — أرسله بصيغة ISO 8601 مثل 2026-12-15T09:30:00Z.': 'The time could not be read — send it as ISO 8601, e.g. 2026-12-15T09:30:00Z.',
  'الوقت في المستقبل. سجّل الوقت الحالي، ولو الحدث حصل بدري ابعته بوقته الفعلي.': 'That time is in the future. Record the current time; if the event happened earlier, send its actual time.',
  'هذه النقلة ليست على حسابك. افتح «رحلاتي» واختر نقلة من القائمة.': 'This trip is not on your account. Open "My trips" and pick a trip from the list.',
  'النقلة خلصت، فمفيش علامات عطلة جديدة. لو محتاج تسجّل وقت فات، كلّم التشغيل يفتح النقلة.': 'The trip is closed, so no new detention marks can be added. If you need to record a past time, ask operations to reopen the trip.',
  'النقلة غير موجودة. راجع كود النقلة من «رحلاتي» وأعد الإرسال.': 'Trip not found. Check the trip code in "My trips" and send it again.',
  'stops يجب أن تكون مصفوفة نقاط. أرسلها كـJSON array مثل [{"type":"load","place":"المخزن"}].': 'stops must be an array of stops. Send it as a JSON array, e.g. [{"type":"load","place":"warehouse"}].',
  'stops يجب أن تكون مصفوفة نقاط مرتّبة. أرسلها كـJSON array من الكائنات.': 'stops must be an ordered array of stops. Send it as a JSON array of objects.',
  'رقم الحاوية (container_no) يجب أن يكون من ٤ إلى ٢٠ حرفًا أو رقمًا إنجليزيًا مثل MSKU1234567. اكتبه وأرسل مرة أخرى.': 'container_no must be 4 to 20 English letters/digits, e.g. MSKU1234567. Correct it and resend.',
  'وزن الحاوية (container_weight) بالكيلوجرام يجب أن يكون بين ١ و٤٥٠٠٠ — اكتب الوزن بالكيلو مثل 28000.': 'container_weight is in kilograms and must be between 1 and 45000 — enter the weight in kg, e.g. 28000.',
  'نوع النقل «حاويات» ويحتاج رقم الحاوية. اكتب container_no، أو غيّر نوع النقل إن لم يكن حاويات.': 'Trip type is "containers" and a container number is required. Send container_no, or change the trip type if it is not containers.'
});
TPL.push(
  [/^اختار مرحلة من الستة: (.+?) — وابعت الحقل stage بالقيمة الإنجليزية\.$/,
    (m) => 'Pick one of the six stages: ' + m[1] + ' — send the stage field with the English value.'],
  [/^المرحلة «(.+?)» مسجّلة بالفعل في (.+?) — سجّل المرحلة اللي بعدها، ولو الوقت غلط كلّم التشغيل يعدّله\.$/,
    (m) => 'Stage «' + (DWELL_LABEL_EN[m[1]] || m[1]) + '» is already recorded at ' + m[2] + ' — record the next stage; if the time is wrong, ask operations to correct it.'],
  [/^مفيش علامة سواق على «(.+?)» لسه\. استنى السواق يسجّلها من تطبيقه، أو سجّلها من شاشة النقلة، وبعدها أكّد\.$/,
    (m) => 'No driver mark on «' + (DWELL_LABEL_EN[m[1]] || m[1]) + '» yet. Wait for the driver to record it in the app, or record it from the trip screen, then confirm.'],
  [/^تأكيدك على «(.+?)» مسجّل بالفعل في (.+?) — أكّد مرحلة تانية، ولو الوقت غلط كلّم التشغيل\.$/,
    (m) => 'Your confirmation of «' + (DWELL_LABEL_EN[m[1]] || m[1]) + '» is already recorded at ' + m[2] + ' — confirm another stage; if the time is wrong, ask operations.'],
  [/^أقصى عدد نقاط في الرحلة 12 وانت بعت ([0-9]+)\. قلّل النقاط لـ12، أو قسّم الرحلة على أكتر من طلب\.$/,
    (m) => 'The maximum is 12 stops per trip and you sent ' + m[1] + '. Reduce to 12, or split the trip across more than one request.'],
  [/^النقطة رقم ([0-9]+) غير صالحة\. كل نقطة لازم تكون أوبجكت فيه type و place\.$/,
    (m) => 'Stop ' + m[1] + ' is invalid. Every stop must be an object with type and place.'],
  [/^نوع النقطة رقم ([0-9]+) لازم يكون load \(تحميل\) أو unload \(تسليم\)\. عدّلها وابعت الطلب تاني\.$/,
    (m) => 'Stop ' + m[1] + ' must have type load or unload. Correct it and resend the request.'],
  [/^نقطة رقم ([0-9]+): اكتب المكان في الحقل place، وبعدها ابعت تاني\.$/,
    (m) => 'Stop ' + m[1] + ': enter the place in the place field, then resend.'],
  [/^نقطة رقم ([0-9]+): التاريخ لازم YYYY-MM-DD زي 2026-12-16 — عدّله وابعت تاني\.$/,
    (m) => 'Stop ' + m[1] + ': the date must be YYYY-MM-DD, e.g. 2026-12-16 — correct it and resend.']
);

// ---- 2026-12-31: الشظايا اللي السيرفر بيلزق فيها قايمة أو اسم (١٨ شظية) ----
// errtext.en() بترفض أي ناتج فيه عربي، فلازم البادئة **وعناصر القايمة** الاتنين إنجليزي.
const REL_KINDS = { 'شريك': 'partner', 'مالك': 'owner', 'مورد': 'supplier', 'عميل': 'client', 'قريب': 'relative', 'أخرى': 'other' };
const PROSPECT_STAGES = { 'تم التعريف': 'Introduced', 'اجتماع أول': 'First meeting', 'العناية الواجبة': 'Due diligence', 'شروط مبدئية': 'Indicative terms', 'اتفاق': 'Agreement', 'مرفوض': 'Rejected' };
const fromT = (cat) => { try { const T = require('./i18n').T[cat] || {}; const o = {}; for (const k of Object.keys(T)) o[k] = T[k][1]; return o; } catch (e) { return {}; } };
const UNITS_EN = fromT('qty_units'), PERMITS_EN = fromT('permit_options');
const trItems = (str, map) => String(str).split(/\s*[·,،]\s*/).map((x) => map[x] || x).join(', ');
const VAT_ROLE_RULE = [/^(تفعيل|إطفاء) ضريبة القيمة المضافة للمالك أو المدير المالي بس — الدور «(.+?)» مش مسموح\. الأدوار المسموحة: (.+)$/,
  (m) => (m[1] === 'تفعيل' ? 'Enabling' : 'Disabling') + ' VAT is for the owner or the finance manager only — the role «' + m[2] + '» is not allowed. Allowed roles: ' + m[3]];
TPL.push(VAT_ROLE_RULE);
TPL.push([/^نوع العلاقة غير معروفة — المتاح: (.+)$/, (m) => 'Unknown relationship type — available: ' + trItems(m[1], REL_KINDS)]);
TPL.push([/^مرحلة غير معروفة — المتاح: (.+)$/, (m) => 'Unknown prospect stage — available: ' + trItems(m[1], PROSPECT_STAGES)]);
TPL.push([/^الانتقال من «(.+?)» لـ«(.+?)» محتاج سبب مكتوب$/, (m) => 'Moving from «' + (PROSPECT_STAGES[m[1]] || m[1]) + '» to «' + (PROSPECT_STAGES[m[2]] || m[2]) + '» needs a written reason']);
TPL.push([/^الوحدة «(.+?)» مالهاش أساس سعر — العرض يتسعّر بوحدة طن أو بالتة أو عربية\.$/, (m) => 'The unit «' + (UNITS_EN[m[1]] || m[1]) + '» has no price basis — the offer is priced by the ton, pallet or truck.']);
TPL.push([/^لازم تأكيد مكتوب بنص مطابق: «.+?» — مفيش تفعيل بالضغط على مفتاح\.$/, () => 'A written confirmation with matching text is required: «I agree to enabling VAT» — no activation by pressing a key.']);
TPL.push([/^نوع التصريح لازم يكون واحد من: (.+)$/, (m) => 'The permit type must be one of: ' + trItems(m[1], PERMITS_EN)]);
TPL.push([/^إعدادات المظلة ناقصة: (.+)$/, (m) => 'The umbrella settings are incomplete: ' + m[1]]);
TPL.push([/^سياسة كلمة المرور: (\w+) رقم من ٦ لـ١٢٨$/, (m) => 'The password policy: ' + m[1] + ' must be a number from 6 to 128.']);
TPL.push([/^دور غير معروف: (.+?) — المتاح: (.+)$/, (m) => 'Unknown role: ' + m[1] + ' — available: ' + m[2]]);
TPL.push([/^الرقم الضريبي اللي في الطلب \((.+?)\) مختلف عن المسجل في النظام \((.+?)\)\.?$/, (m) => 'The tax number in the request (' + m[1] + ') differs from the one recorded in the system (' + m[2] + ').']);
TPL.push([/^تاريخ التسجيل في المستقبل \((.+?)\) — التسجيل بيتم قبل التفعيل مش بعده\.$/, (m) => 'The registration date is in the future (' + m[1] + ') — registration happens before activation, not after.']);

const KEYS = Object.keys(IDX).sort((a, b) => b.length - a.length);
let _miss = 0;
function missLog(msg) {
  _miss++; if (_miss > 500) return;
  try { fs.appendFileSync(path.join(process.env.DATA_DIR || '.', 'error-en-misses.log'), JSON.stringify({ at: new Date().toISOString(), msg: String(msg).slice(0, 300) }) + '\n', { mode: 0o600 }); } catch (e) { }
}
function en(msg) {
  const s = String(msg == null ? '' : msg).trim();
  if (!s) return null;
  if (IDX[s]) return IDX[s];
  for (const k of KEYS) { if (s.length > k.length && s.startsWith(k)) { const v = IDX[k], rest = s.slice(k.length); const out = /\s$/.test(v) ? v + rest.replace(/^\s+/, '') : v + rest; if (!/[\u0600-\u06FF]/.test(out)) return out; } }   // 2026-12-15: لو الباقي عربي، هذه ليست ترجمة
  for (const [re, fn] of TPL) { const m = re.exec(s); if (m) { const v = fn(m); if (!/[\u0600-\u06FF]/.test(String(v || ''))) return v; } }   // 2026-12-15: ترجمة فيها عربي = ليست ترجمة
  missLog(s);
  return null;
}
module.exports = { en, MAP, count: KEYS.length };
