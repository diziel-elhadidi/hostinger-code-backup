# تحقق دفعة G4 — واجهة · رادار · تتبع (بنود العميل)

**الفرع:** `instinct/verify-g4` مبني على `21fcb1c5` · **آخر كوميت مقيس:** `66ef03d`
**تاريخ القياس:** ٢٨ ديسمبر ٢٠٢٦ · **مفيش دمج · مفيش نشر · مفيش كتابة في الشيت.**

## طريقة القياس
كل بند ليه تيست باسمه في `test/g4-<الكود>.test.js` (+ `test/_g4.js` مساعد: عدّاد `ok` وبيئة قاعدة معزولة في مجلد مؤقت).
كل تيست اتشغّل مرتين: على **الأب** (`21fcb1c5` في worktree نضيف) وعلى **الفرع**، بنفس ملف التيست بالحرف.
الرقم = (نجح/فشل) جوه الملف.

- **مثبت** = ناجح على الاتنين.
- **إصلاح** = فاشل على الأب، ناجح على الفرع.
- **مش موجود** = فاشل على الاتنين، وبيتسجل العيب بالملف والسطر.
- **موقوف** = محتاج مصدر بره الريبو (تطبيق diziel-apps)، ومعدّيش كمتحقق.

## الجدول

| # | الكود | الحكم | الأب | الفرع |
|---|-------|-------|-----|-------|
| 1 | UI-010 | مثبت | 5/0 | 5/0 |
| 2 | UI-140 | مثبت | 3/0 | 3/0 |
| 3 | UI-172 | مثبت | 5/0 | 5/0 |
| 4 | UI-199 | مثبت | 7/0 | 7/0 |
| 5 | UI-201 | مثبت | 3/0 | 3/0 |
| 6 | UI-302 | مثبت | 6/0 | 6/0 |
| 7 | UJ-PORTAL-FIELDS-02 | مثبت | 8/0 | 8/0 |
| 8 | RADAR-CLIENT-SCREEN | مثبت | 11/0 | 11/0 |
| 9 | RADAR-PLATE-HIDDEN-UNTIL-AGREED | مثبت | 7/0 | 7/0 |
| 10 | RADAR-FOOTER-FOLLOWS-SOURCE | مثبت | 6/0 | 6/0 |
| 11 | UJ-CS-SCORECARD | مثبت | 5/0 | 5/0 |
| 12 | RATING-FINAL-NO-EDIT | مثبت | 6/0 | 6/0 |
| 13 | TRACK-TIMELINE-API-PLATE | إصلاح | 2/2 | 4/0 |
| 14 | TRACK-LINK-NO-REVOKE | إصلاح | 2/3 | 5/0 |
| 15 | UI-013 | إصلاح | انهيار (`share.startSession` مش موجود) | 11/0 |
| 16 | UI-051 | إصلاح | 3/1 | 4/0 |
| 17 | UI-198 | إصلاح | 5/1 | 6/0 |
| 18 | UI-289 | إصلاح | 2/3 | 5/0 |
| 19 | UI-290 | إصلاح | 2/4 | 6/0 |
| 20 | UI-127 | إصلاح | 32/32 | 64/0 |
| 21 | TRACK-CLIENT-HIDDEN-FIELDS | إصلاح | 7/2 | 9/0 |
| 22 | UI-145 | مش موجود | 7/1 | 7/1 |
| 23 | UJ-GAP-05 | مش موجود | 1/2 | 1/2 |
| 24 | UJ-GAP-07 | مش موجود | 2/2 | 2/2 |
| 25 | CLIENT-TRUCK-TYPES-APP-CACHE | موقوف (مصدر diziel-apps) | — | — |
| 26 | UI-144 | موقوف (مصدر diziel-apps) | — | — |

**الحصيلة:** ١٢ مثبت · ٩ إصلاح · ٣ مش موجود · ٢ موقوف.

## بنود جديدة اتنفّذت في نفس الفرع

| الكود | الحكم | الأب | الفرع |
|-------|-------|-----|-------|
| TRACKDATA-DEAD-MODULE | إصلاح (الموديول الميت وتيسته اتشالوا) | 0/3 | 3/0 |
| UJ-CLOSE-09 | إصلاح (العميل يقفل نقلته من البوابة) | 5/2 | 7/0 |
| UJ-PRV-2 | إصلاح (إقرار السرية نوع خامس في `legal.js`) | 3 فشل + انهيار | 6/0 |
| UJ-NOTIF-11 / 11.3 / 11.5 | إصلاح (تنبيه طقس Open-Meteo) | الملف مش موجود | 30/0 |

## مقارنة تطبيق العميل (شاشة بشاشة)

المرجع: الويب = بوابة العميل ٢٩ راوت في `public/app.js`. التطبيق = `diziel-apps` @ `3748b43` (`apps/client_app/lib/main.dart` دروار بـ١٠ عناصر + كروت رئيسية، و`packages/diziel_core/lib/src/portal/*`).

| البند | الحكم في تطبيق العميل | الدليل |
|---|---|---|
| طلباتي · طلب جديد · اختيار عرض · تفاصيل طلب | موجود | `main.dart:206,115` · `portal_screens.dart:562,176` |
| نقلة (تفاصيل/تتبع) | موجود | `main.dart:389` (`ShipmentScreen`) |
| عقود · مشاريع · مدفوعات · حسابي · فريق · مستندات | موجود | `main.dart:216,222,228,265,253,240` |
| بوالص + طباعة | موجود | `portal_service.dart:2809,2695` |
| أسطول (عربيات/سواقين) | موجود | `portal_screens.dart:1005` |
| **truckexp** — مصاريف العربية | **موجود** | `portal_screens.dart:1327` → `fleet/truck_expenses_screen.dart:77` · النداء `portal/trucks/<truck>/expenses` (`portal_service.dart:2354`) |
| **car-entries** — حساب العربية | **مش موجود في تطبيق العميل** (موجود في تطبيق الوكيل) | `agent/agent_screens.dart:922` + الهَب `:651`؛ صفر ذكر في `apps/client_app` أو `lib/src/portal` |
| **fuel** — الوقود | **مش موجود في تطبيق العميل** (موجود في تطبيق المورد) | `fuel/fuel_screen.dart:26` · `apps/provider_app/lib/main.dart:264` · `fleet/truck_expenses_screen.dart:185` |
| **plans** — خطط الأقساط | **مش موجود** | صفر ذكر في `apps/client_app/lib/main.dart` و`lib/src/portal`؛ كارت القسط `main.dart:337` بيفتح النقلة مش خطة |
| **credit-ack** — إقرار الائتمان | **مش موجود** | صفر ذكر لـ`credit-ack`/`creditAck`/`credit_ack` في ٣٠٨ ملف Dart |

**فجوات مؤكدة (UI-145):** `bols/:no/decision` · `pay/start` · `dues` · `diversion` — صفر ذكر في التطبيق.

**أسئلة مفتوحة لمحمد (مش قرار فني):** هل الوقود وحساب العربية وخطط الأقساط وإقرار الائتمان مطلوبين في تطبيق العميل، ولا مكانهم الويب/تطبيق المورد؟

## العيوب المتبقية (مش موجود)

- **UI-145** — السيرفر جاهز بالسبعة مسارات (`portal.js`: `bols/:no/decision` · `pay/start` · `dues` · `diversion` · `reports` · `projects` · `contracts`)، والناقص شاشات في تطبيق العميل. الحزمة المنشورة `public/app/client/main.dart.js` بتنده `portal/bols/<no>/print` بس.
- **UJ-GAP-05** — `client_pay_enabled` مقفول (`portal.js:417`) والمسار بيرمي «الدفع أونلاين غير مفعّل» (`portal.js:1641`). محتاج تفعيل المفتاح + مزوّد دفع ومفاتيحه.
- **UJ-GAP-07** — مفيش مسار تأمين في بوابة العميل (لا قسط ولا مزوّد). `insure.js` موجود ومش موصول. محتاج مزوّد تأمين مرخّص وسعره.

## مقيس على تطبيق العميل (`diziel-apps` @ `3748b43`، قراءة بس)

- **CLIENT-TRUCK-TYPES-APP-CACHE — مقفول بدليل.** مفيش كاش لأنواع الشاحنات على الجهاز:
  كاش التطبيق عنده مفتاحين بس `diziel_cache_driver_home` و `diziel_cache_portal_home`
  (`packages/diziel_core/lib/src/api/api_client.dart:188-191`)، وأنواع الشاحنات مش منهم.
  القايمة بتيجي من `lists.truck_types` من السيرفر (`packages/diziel_core/lib/src/orders/order_options.dart:180,302,327`)
  والسيرفر بينقّيها بـ`clienttrucktypes.js` قبل ما تطلع (`portal.js:905-907`). التيست: `test/g4-CLIENT-TRUCK-TYPES-APP-CACHE.test.js`.
- **UI-145 — فجوة مثبتة، ٤ مسارات ناقصة في التطبيق:** `bols/:no/decision` · `pay/start` · `dues` · `diversion`.
  الموجود فعلًا في `portal_service.dart`: `portal/bols` (2809) · `portal/bols/<no>/print` (2695) · `portal/reports` (2450) ·
  `portal/projects` (2301) · `portal/contracts` (2307) · `portal/statement` (2266) · `portal/payments` (2464) · `portal/collections` (2270).
- **UI-144 — مقارنة شاشة بشاشة:** الويب ٢٩ راوت في بوابة العميل، والتطبيق دروار بـ١٠ عناصر + كروت في الرئيسية
  (`apps/client_app/lib/main.dart:200-265`). الموجود مؤكد: طلبات · طلب جديد · اختيار عرض · تفاصيل طلب · عروض موردين · نقلة ·
  عقود · مشاريع · مدفوعات · حسابي · فريق · مستندات · بوالص+طباعة · أسطول. الخدمة موجودة والشاشة مش مؤكدة:
  car-entries · fuel · truckexp · plans · credit-ack. مش لاقي: agents · guide · medrive · pay · dues · diversion · قرار البوليصة.

## بند تشغيل — مراحل السواق (`BUILD-FLAG-DRIVER-STAGES`)

فلاج البناء `DIZIEL_DRIVER_STAGE_EVENTS` اتفتح في بناء المتجر (قرار محمد ٢٨ ديسمبر ٢٠٢٦ — «افتح الفلاج»)، بس الفلاج لوحده مش بيطلّع المراحل:

- **شرطان مع بعض:** `trip.stageEventsActive` من السيرفر + `driverStageEventsEnabled` من البناء (`packages/diziel_core/lib/src/driver/driver_trip_tab.dart:241-247`). الفلاج مفتوح والنقلة مش مفعّلة ⇒ **صفر مراحل**. الفلاج مقفول والنقلة مفعّلة ⇒ رسالة «حدّث التطبيق».
- **التشغيل مطلوب منه:** تفعيل `operations.stage_events_on` لكل نقلة عبر `POST /api/stage-events/activate { code, on }` (أدمن أو مدير تنفيذي — `driver-stage-events.js:429-459`). الافتراضي مقفول (`stage_events_default`).
- **ده بند تشغيل مش كود:** مفيش تغيير مطلوب في الريبو الخلفي. أي نقلة جديدة لازم تتفعّل قبل ما السواق يشوف المراحل.

### حالة البند (BUILD-FLAG-DRIVER-STAGES)

**مفتوح — السبب الوحيد: مستني نتيجة CI من البناء الجاي.**

- الفلاج متغطّي على مسار المتجر الحقيقي: Codemagic وركفلو `client-release-test` (الوحيد اللي فيه `publishing: google_play`، `codemagic.yaml:472-476`) بيبني الـAAB بالفلاج (`codemagic.yaml:445`) — وكل أوامر البناء الـ١٤ و٩ خطوات `flutter test` مغطّاة.
- `build-aab.yml` (GitHub Actions) **مؤجّل**: `workflow_dispatch` يدوي، مالوش نشر على Play، وتعديله محتاج توكن بـ`workflow` scope — مش مطلوب دلوقتي.
- **أول حاجة تتشاف لما البناء الجاي يطلع:** نتيجة تيست «مراحل السواق» في `packages/diziel_core/test/driver_screens_test.dart` (الفرع: البانل لما الفلاج مفتوح). لو عدّى + البيلد طلع ⇒ البند يتقفل.
- مفيش تشغيل مخصوص اتعمل عشان البند: صفر draft على Play بسبب الفلاج.

## ملاحظات تنفيذ

- **UI-127** (فورم طلب العميل): خرج منه خمسة حقول تشغيل (عهدة · التصفية عند التفريغ · رقم وصلاحية التصريح · أسطر المصروف) + `trip_days`، وبقت في فورم التشغيل `quoteHere` بنفس المفاتيح. `permit_req` · `unload_papers` · `pay_method` · `pay_notes` فضلوا في فورم العميل بقرار محمد (العميل هو اللي بيصدر التصريح وبيطلب أوراق التفريغ وبيختار السداد). حقول التسعير (`calc` · `unit` · `unit_price` · `qty_plan` · `pay_terms`) ما اتلمستش.
- **TRACK-CLIENT-HIDDEN-FIELDS**: رقم السواق مابقاش بيوصل للعميل من أي رد (قرار محمد 282149726)، واللوحة لسه مخفية لحد «تم الاتفاق» (قرار 282016341).
- **تكرار معروف**: كوميت `28a49a7` (حجب لوحة العربية في `pubtrack.js`) هو نفس إصلاح `0302b951` من batch-5-1227 — سايب على الفرع للقياس، والدمج ياخد واحد منهم.
- **UJ-NOTIF-11**: المزوّد Open-Meteo بلا مفتاح، المقاييس حرارة/أمطار/رياح بس، والمستلمين أطراف النقلة، وإشعار فقط بلا مكالمة أو SMS، وفشل المزوّد مايكسرش النقلة.

- **CUSTODY-PAYER** (قرار محمد ٢٨ ديسمبر — رسالة 282502810): قيمة العهدة تظهر للعميل **بس** لما يكون هو اللي دافعها؛ غير كده المرحلة متظهرش خالص. الدافع مش عمود جديد: العهدة سجلات في جدول `custody` بـ`side`، و`compute.js:282` بيجمع `c_custody` من كل سجل `side <> 'المورد فقط'` ⇒ `c_custody > 0` = العميل دافع. الحجب على السيرفر في `portal.js` (`custodyView`) — الرقم مش بيتبعت أصلاً لو العميل مش دافع، والـpayload بقى فيه `custody_payer`. المورد والمالك زي ما كانوا (شرط `perms.accounts`). تست `test/12-custody-payer-client.test.js`: **11/11 على الفرع · 0/11 على `21fcb1c5`** (الكميت `cca35dd`). لسه فاضل في التطبيق: شاشة العميل تقرا `custody_payer` وتخفي المرحلة لما تكون `null`.

- **DRV-WEIGHT-PENDING** (قرار محمد ٢٨ ديسمبر — قرار «ب»): الوزن اللي يكتبه السواق يتسجل على `weigh_tickets` بأربعة أعمدة مستقلة (`drv_weight` كيلوجرام · `drv_weight_at` · `drv_weight_by` · `drv_weight_state` = `pending|confirmed|rejected`)، ومش في `payload_json`. **الوزن المعتمد = مجموع `weigh_parts`**، فقبل تأكيد التشغيل مفيش صف جزء أصلاً ⇒ `totals()` و`weight_diff` مايتغيّروش. التأكيد (`weigh.decideDriverWeight`، أدوار التشغيل بس) بيحوّل وزن السواق لصف جزء `mode='driver_confirmed'` فالأرقام تتغيّر من نفس مسار تذكرة الميزان. الراوترات: `POST /api/driver/ops/:code/weigh/weight` (السواق) · `POST /api/stage-events/driver-weight` (التشغيل — `driver-stage-events.js`). تست `test/14-drv-weight-pending.test.js`: **29/29 على الفرع · 11/18 على `21fcb1c5`** (الدالتين مش موجودين هناك أصلاً، والفشل هو اللي بيهم).

- **PARTY-DOCS** (قرار محمد ٢٨ ديسمبر — «عاوز المالك يرفع مستند ويعرفه والسائق أيضا»): راوتر `POST /api/party-docs` في `extras.js` والمنطق في `partydocs.js`. الملكية **من الحساب**: سواق ⇒ `drivers` بكوده · مالك/مورد ⇒ عربيته من `trucks.owner1/owner2/supplier`؛ أكتر من عربية ⇒ بيرجع `needs_choice` بالاختيارات (مفيش تخمين)، وعربية مش بتاعته 403. النوع **اقتراح مش اعتماد**: OCR (`dococr.read`) ثم `docextract.detectType`، والملف بيتحفظ بحالة «مستني اعتماد»؛ مفيش اقتراح ⇒ «غير معروف» والمستخدم يختار من القايمة (`POST /api/party-docs/:id/kind`). الاعتماد للتشغيل بس (`POST /api/party-docs/:id/decide`)، والرفض **بسبب إجباري** (٥ حروف) والسبب بيتخزن في `attachments.review_note` فالمرفوض يفضل ظاهر لصاحبه بسببه. المقترح والمختار بيتسجلوا في التدقيق بنفس attachment id. تست `test/16-party-docs.test.js`: **43/43 على الفرع · 1/42 على `21fcb1c5`**. سقف المستند **٨ ميجا** (رسالة واضحة + `FILE_TOO_BIG`) وأنواع محددة (JPG/PNG/WEBP/HEIC/PDF). تاريخ الانتهاء بيتخزن (من المستخدم أو من قراءة المستند)، والمنتهي بيبان **«منتهية»** في القايمة ومستحيل يتعمد (`EXPIRED`). طابور التشغيل `GET /api/party-docs/queue` (للتشغيل بس) وبانل في `public/driverdocs.js`. لسه فاضل: واجهة المالك في `provider_app`، وتوسيع `public/driverdocs.js` للمالك، وربط شاشة السواق بالمسار.
- **PARTY-DOCS-TYPE** (نفس البند): `docextract.detectType` اتضاف له **بطاقة الرقم القومي**، وبقى يطبّع مدخله بنفسه (كانت «رخصة سيارة» ميتة لأن القايمة مطبَّعة والمدخل مش)، وبيطابق مع/بدون «ال» في أول الكلمات («السجل التجاري»)، **وأكتر من نوع في نفس النص ⇒ null** مش تخمين. تست `test/15-party-docs-type.test.js`: **23/23 على الفرع · 9/14 على `21fcb1c5`**.
- **CUSTODYACK-TEXT-DROPPED** (٢٨ ديسمبر): راوتر `/api/driver/ops/:code/custody-ack` كان بينادي `driverAck` من غير `text_version`/`text_hash` اللي الدالة بتطلبهم ⇒ **المسار كان بيرد ٤٠٠ لكل حد** (مش التست بس). اتصلح بتمرير `ack_text_version`/`ack_text_hash`، والتست القديم بقى يبعتهم زي عميل حقيقي: **2/2** (كان 1/1). لسه فاضل: مفيش عميل بينادي المسار أصلًا — شاشة الإقرار لازم تتبعت من `ack_text` في بَيْلود النقلة (`driver.js:58`).
- **DRV-WEIGHT-PENDING** (قرار «ب»): تفاصيله فوق في البند الأول.

- **RADAR-INSIDE-REQUEST** (قرار محمد ٢٨ ديسمبر ٢٠٢٦ — رسالة 282580503: «إما يفتح طلب فقط»): `portal/trucks/nearby` بقى يشتغل **جوه إنشاء الطلب بس** — من غير طلب مفتوح/مسودة على حساب العميل ⇒ **٤٠٣ `RADAR_NEEDS_REQUEST`** (الطلب المفتوح = صف `offers` حالته مش `تم الاتفاق/مرفوض/ملغي/منتهي/مقفول`). والرد بقى **نقط للسياق**: `{id, lat, lng, minutes_ago, distance_km}` + `has_points` + `request`، **واتشال** `plate` · `code` · `type` · `tons` · `last_seen` · `rating` · `count` (كلها كانت بتتسرب للعميل). ده **استثناء محدود على قرار ١٩ ديسمبر** (جوه الطلب بس) — بره الطلب الرادار مقفول زي ما هو. تست `test/g4-RADAR-INSIDE-REQUEST.test.js`: **14/0 على الفرع · 3/11 على `21fcb1c5`**.
  **التست القديم `test/portal-radar-nearby.test.cjs` بقى فاشل (3/8) عن قصد**: بيقيس الشكل القديم (`trucks` بـ`plate`/`count`) ومش عارف البوابة الجديدة. **محتاج قرار:** يتشال (اتغطى بالتست الجديد) ولا يتحدّث للشكل الجديد. **متعدّلش عشان يعدّي** — تعديله بيخفي إن الشكل اتغير.

## إعادة القياس

```bash
git worktree add /tmp/base 21fcb1c5
cp test/_g4.js test/g4-*.test.js /tmp/base/test/
cd /tmp/base && for f in test/g4-*.test.js; do node "$f" | tail -1; done
cd - && for f in test/g4-*.test.js; do node "$f" | tail -1; done
```
