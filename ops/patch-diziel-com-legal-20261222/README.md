# UJ-LEGAL-PATCH-DZCOM — باتش صفحات `diziel.com` القانونية (2026-12-22)

محتاج تنفيذ على السيرفر في `~/domains/diziel.com/public_html` — **وكيل النشر** بعد أمر في الشيت و«موافق» من محمد.
الباتش مبني على محتوى الموقع الحالي المقروء في 2026-12-22 07:31 UTC+2، والملفات الأربعة كانت **نظيفة في جيت** (مفيش تعديلات غير مكومتة عليها).

## اللي بيتغيّر — سطر قبل / سطر بعد

### ١) `privacy.html` — `__ADDR__` (٣ مواضع)
قبل:
```html
__ADDR_BLOCK_OPEN__<dt>العنوان</dt><dd>__ADDR__</dd>__ADDR_BLOCK_CLOSE__
<footer>ديزل — شركة الشبكة العنكبوتية للنقل البري. __ADDR__.</footer>
```
بعد:
```html
<dt>العنوان</dt><dd>٦٦ شارع جامعة الدول العربية، الدور العاشر، المهندسين، الجيزة، مصر</dd>
<footer>ديزل — شركة الشبكة العنكبوتية للنقل البري. ٦٦ شارع جامعة الدول العربية، الدور العاشر، المهندسين، الجيزة، مصر.</footer>
```
(العنوان هو نفسه المنشور بالفعل على `diziel.com/account-deletion` — مفيش عنوان جديد مخترع.)

### ٢) `terms.html` — الملاحظة الداخلية في §١٦ + العنوان + بند حذف الحساب
قبل:
```html
<p>...وبعدها بيتعرض على الجهة القضائية المختصة. <b>(معلق على قرار: المحكمة والمكان.)</b></p>
<footer>ديزل — شركة الشبكة العنكبوتية للنقل البري. __ADDR__.</footer>
```
بعد:
```html
<p>...وبعدها بيتعرض على الجهة القضائية المختصة.</p>
<p class="meta">آخر تحديث: ٢٢ ديسمبر ٢٠٢٦</p>          <!-- تحت سطر الإصدار -->
<h2>١٩. حذف الحساب</h2>                                  <!-- قبل قفل </div> -->
<p>تقدر تطلب حذف حسابك والبيانات المرتبطة بيه في أي وقت من <a href="https://diziel.com/account-deletion/">صفحة حذف الحساب</a> أو بمراسلة <a href="mailto:info@diziel.com">info@diziel.com</a>. مدة الاحتفاظ بالبيانات موضحة في <a href="https://diziel.com/privacy/">سياسة الخصوصية</a>.</p>
<footer>ديزل — شركة الشبكة العنكبوتية للنقل البري. ٦٦ شارع ... مصر · <a href="https://diziel.com/account-deletion/">حذف الحساب</a>.</footer>
```

### ٣) `privacy/en/index.html` — الاسم القانوني
قبل: `<footer>Diziel — Privacy Policy · Version 1.0 · 7 December 2026</footer>`
بعد: `<footer>Diziel — Spider Network Transportian (شركة الشبكة العنكبوتية للنقل البري) — Privacy Policy · Version 1.0 · 7 December 2026</footer>`
(«Spider Network Transportian» هي الصيغة الإنجليزية المستخدمة أصلًا في `terms.html` — مفيش ترجمة جديدة.)

### ٤) `en/terms/index.html` — الاسم + تاريخ + بند حذف الحساب
قبل: `<p class="meta">Version 1 · 13 December 2026 · Under legal review</p>`
بعد: `<p class="meta">Diziel — Spider Network Transportian (شركة الشبكة العنكبوتية للنقل البري) · Last updated: 22 December 2026 · Version 1 · Under legal review</p>`
+ قسم `<h2>7. Account deletion</h2>` قبل `</main>` فيه لينك صفحة الحذف الإنجليزية والإيميل.

## التشغيل
```sh
sh apply.sh                       # ~/domains/diziel.com/public_html
sh apply.sh /path/to/public_html  # مجلد تاني (للتيست)
sh apply.sh "" --commit           # يكومت محليًا بعد نجاح التحقق
```

## التحقق اللي الباتش بيعمله بنفسه
- مفيش `__ADDR__` في `privacy.html` ولا `terms.html`
- مفيش «معلق على قرار» في `terms.html`
- `terms.html` و`en/terms/index.html` فيهم لينك `account-deletion`
- النسخة الإنجليزية فيها «الشبكة العنكبوتية للنقل البري» + «Spider Network Transportian»

أي واحدة تفشل → خروج بكود 2، مفيش كوميت، وأمر الرجوع بيطبع في التقرير.

## قرارات لسه عند محمد (مش في الباتش)
1. **رقم إصدار الشروط:** §١٥ بيقول أي تعديل بيطلع إصدار جديد برقم وتاريخ. الباتش بيحط «آخر تحديث» وبيسيب «الإصدار ٢». لو محمد عايز الإصدار يبقى ٣، ده تغيير في سطر واحد: `الإصدار ٢` → `الإصدار ٣` في `terms.html` (سطرين: سطر الإصدار وسطر الهيدر).
2. **التليفون والإيميل على `privacy.html`:** الصفحة فيها رقم محمد الشخصي `+20 100 019 2313` و`diziel.eg@gmail.com`. مش من ضمن الباتش — بس ده رقم شخصي منشور على الإنترنت، ومحتاج قرار: يتحول لرقم الشركة ولا يفضل.
