# العنوان في كل المستندات — الجرد والتغيير

**قرار محمد ٢٨ ديسمبر ٢٠٢٦ (رسالة `285204253`):** العنوان في كل المستندات يبقى **«مصر» / "Egypt"** بس. يتشال «٦٦ شارع جامعة الدول العربية، المهندسين، الجيزة» وكل مقابلاته الإنجليزية. **السجل التجاري والرقم الضريبي ما يتغيّرش.** مكان واحد للعنوان عشان يتغيّر من نقطة واحدة. فرع، مفيش نشر.

---

## ١. نقطة التغيير الواحدة — موجودة أصلًا

العنوان في القوالب القانونية **مش مطبوع**، هو مكان بديل `__ADDR__` بيتحول وقت التقديم:

- القالب فيه `__ADDR_BLOCK_OPEN__ __ADDR__ __ADDR_BLOCK_CLOSE__` (وكذلك `__PHONE_BLOCK_OPEN__/__PHONE__` للتليفون).
- `legaladdr.js` → `fill(html, address, phone)` بيستبدلهم. لو العنوان فاضي، البلوك بيتشال بالكامل والفاصل المعلق بيتشال.
- `server.js` → `addrFill` بيقرا **إعداد واحد: `company_address`** من `D.getSettings()`.

**يعني التغيير الفعلي على الحي = قيمة الإعداد:**

```
settings.company_address = «مصر»
settings.company_phone   = '' (يفضل فاضي — قرار محمد، مفيش رقم شخصي)
```

ودي كمان القيمة اللي التيست الحالي متوقعها: `test/prod-address-phone-data.test.js` بيستخدم `OLD = 'جامعة الدول'` و`NEW = 'مصر'`، وبيتحقق إن العنوان القديم مش موجود في `public/` ولا `templates/`، وإن القوالب بعنوان «مصر» بتطلع صح. **القوالب العربية (خصوصية · شروط · حذف حساب) مش محتاجة أي تعديل ملف.**

## ٢. الجرد الكامل — كل موضع فيه العنوان القديم

| # | الملف | السطر | النص الحالي | النوع | الإجراء |
|---|---|---|---|---|---|
| ١ | `public/en/privacy.html` | ٩٧ | `Data controller: Diziel — 66 Gameat El Dowal El Arabia St, Mohandessin, Giza, Egypt.` | صفحة إنجليزية ثابتة | استبدال بـ `Data controller: Diziel — Egypt.` |
| ٢ | `public/en/privacy.html` | ١٧١ | `<strong>Address:</strong> 66 Gameat El Dowal El Arabia St, Mohandessin, Giza, Egypt` | نفس الصفحة | `Address: Egypt` |
| ٣ | `public/account-deletion-en.html` | ١٩٩ | `<dd>66 Gameat El Dewal El Arabeya St., Mohandessin, Giza, Egypt</dd>` | صفحة إنجليزية ثابتة | `<dd>Egypt</dd>` |
| ٤ | `public/account-deletion-en.html` | ٢٠٤ | الفوتر: `... (شركة الشبكة العنكبوتية للنقل البري). 66 Gameat El Dewal El Arabeya St., Mohandessin, Giza, Egypt.` | نفس الصفحة | العنوان يتشال من الفوتر (يسبق الاسم القانوني بنقطة) |
| ٥ | `public/site-preview/privacy/en/index.html` | ١٢٠ · ٢٥٦ · ٢٥٩ | `66 Gameat Al Dewal Al Arabeya St., Mohandessin, Giza, Egypt` | نسخة مولّدة | نفس الاستبدال أو تتولّد من جديد |
| ٦ | `public/site-preview-v1/privacy/en/index.html` | ١٢٠ · ٢٥٦ · ٢٥٩ | نفس النص | نسخة مولّدة | نفس الاستبدال |
| ٧ | `public/site-preview/account-deletion/en/index.html` | ١٤٩ · ١٥٤ | نفس النص | نسخة مولّدة | نفس الاستبدال |
| ٨ | `public/site-preview-v1/account-deletion/en/index.html` | ١٤٩ · ١٥٤ | نفس النص | نسخة مولّدة | نفس الاستبدال |
| ٩ | `templates/legal/preview/site-preview/privacy/index.html` | ١٩١ · ٢٦٦ | `Data controller: Diziel — 66 Gameat El Dowal El Arabia St, ...` + `Address: ...` | قالب معاينة | نفس الاستبدال |
| ١٠ | `templates/legal/preview/site-preview-v1/privacy/index.html` | ١٩١ · ٢٦٦ | نفس النص | قالب معاينة | نفس الاستبدال |
| ١١ | `docs/contracts/AGR-P-v1.md` | ٢٧ | `العنوان: ٦٦ شارع جامعة الدول العربية، الدور العاشر، المهندسين، الجيزة` | **عقد ملحق الوكيل** | `العنوان: مصر` — **والسجل التجاري ٢٣١٤٥٠ والرقم الضريبي ٧٦٢-٦٩٢-٩٠١ بيفضلوا زي ما هما** |

**ملفات فيها العنوان ومش هتتلمس:**

| الملف | السبب |
|---|---|
| `docs/CHANGELOG.md` | سجل تاريخي — بيتعدّلش؛ بيسجل اللي حصل فعلًا |
| `closed-items-gate.sh` (سطر ٦٠) | ده **فحص** بيتأكد إن العنوان القديم مش موجود في نسخ المعاينة — مش محتوى صفحة. بيفضل، وبعد التغيير هيفضل ينجح |
| `i18n/logic-values-baseline.json` | اللي فيه «الجيزة» كاسم محافظة في قايمة المدن، مش عنوان الشركة. تعديله بيكسر بوابة القيم العربية |
| `diziel-apps/.../fixtures_live_trucks.json` | بيانات تيست لموقع شاحنة، مش عنوان شركة |
| `seed-20-trucks.js` · `geo.js` · `geo-catalog.json` | بيانات مدن ومحافظات |

## ٣. ثغرة في الفحص الحالي

`test/prod-address-phone-data.test.js` بيفحص النص العربي `'جامعة الدول'` في `public/` و`templates/` بس. الصفحات الإنجليزية الثابتة (٨ ملفات فوق) فيها العنوان **بالإنجليزي**، فبتعدي من غير ما الفحص يشوفها — وده السبب إن العنوان لسه ظاهر على `/en/privacy` و`/account-deletion-en`.

**الإصلاح المقترح داخل نفس التيست:** نخلي `OLD` قايمة:

```js
const OLD = ['جامعة الدول', 'المهندسين', 'Gameat El Dowal', 'Gameat El Dewal', 'Gameat Al Dewal', 'Mohandessin'];
```

كده أي عنوان إنجليزي قديم يتلقط تلقائيًا، ومحمد مش هيحتاج يفتكر يعدّل صفحة إنجليزية لوحده تاني.

## ٤. الشا (السكربت)

السكربت في نفس الفولدر: `apply-address-egypt.py`. بيعمل الآتي:

- يستبدل كل نص إنجليزي قديم بـ `Egypt` في ٨ ملفات، وبيفشل بصوت عالي لو أي سطر مش مطابق (عشان ما يعديش بصمت).
- في `AGR-P-v1.md` بيغيّر **سطر العنوان بس**، وبيفحص إن السجل التجاري والرقم الضريبي لسه موجودين بعد التعديل.
- بيطبع تقرير: كام استبدال في كل ملف + الملفات اللي فيها العنوان لسه.

**التشغيل (على فرع، مش على `colloquial-v3` مباشرة):**

```
git checkout -b instinct/legal-address-egypt
python3 docs/legal/apply-address-egypt.py
node test/prod-address-phone-data.test.js
node scripts/check-legal-pages.js --local
git add -A && git commit -m "legal: address is Egypt only (no street/city), single source company_address"
```

**على الحي بعد النشر:** تحديث إعداد واحد `company_address = «مصر»` — ده اللي هيظهر في القوالب العربية الثلاثة ومستندات الطباعة.

## ٥. حاجات محتاجة تأكيد

1. **منطقة Hostinger** — مش جزء من العنوان، بس بتتسجل في تصريح النقل (شوف `breach-cross-border-hosting.md`).
2. **`info@diziel.app`** — النسخة الإنجليزية القديمة للشروط (`docs/drafts/en-terms.md`) فيها `info@diziel.app`، والصفحات الحية بتستخدم `info@diziel.com`. النصوص الجديدة بتستخدم `.com` + `diziel.eg@gmail.com` بس.
