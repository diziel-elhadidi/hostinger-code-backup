# دفعة «طلبات» ٢

- الفرع: `batch-طلبات-2` · الأساس: `6466f44b`
- المصدر: `public/app.js` على `6466f44b` + التاريخ على السلسلة الأولى (`--first-parent`).

---

## ١) STAFF-ROUTES-REGRESSED — **مفتوح — متقاس** (اتجاهين)

- **التيست:** `test/staff-routes-regressed.route.test.cjs`
- **sha256:** `71935c9cae86be17d831b3ecbae7f9d8b62888540c7daf3f87da55be92fc6d62`
- **الأمر بالحرف:** `DZ_ENVGUARD_CI=1 node test/staff-routes-regressed.route.test.cjs`

التيست بيشغّل التطبيق الحقيقي: نفس `public/app.js` اللي السيرفر بيقدّمه، في DOM حقيقي (jsdom)، وكل نداءات `/api` بتروح لسيرفر الهارنس نفسه — مش فحص نص.

**على `6466f44b`: خروج ١ · ١١ ✓ / ٤ ✗**
- الجزء أ (الستة بتوع البند): `#/pay` · `#/account` · `#/order` · `#/shipment` · `#/pod` · `#/trips` كلهم بيعرضوا «الصفحة غير موجودة» — **٦/٦**، والـcontrol `#/dashboard` بيفتح شاشة عادية.
- الجزء ب (الانحدار): `#/changelog` · `#/price-policy` · `#/mgrdesk` · `#/twofaadmin` بقوا «الصفحة غير موجودة» — ٤ ✗.

**على `73128719` (أول أب للدمج): خروج ٠ · ١٥ ✓ / ٠ ✗** — نفس الستة لسه ٤٠٤، والمفاتيح الأربعة بتوع الجزء ب شغالة.

**الكوميت اللي شال البلوك:** `f9676729` — «دمج instinct/build-431-D-1225» (٢٥ ديسمبر ٢٠٢٦ ١٨:٤٥). الأب الأول `73128719` فيه `/*DZ-STAFF-ROUTES-START*/` + `EXT_SCREENS` + `screenVerdict`، ونتيجة الدمج مفيهاش ولا واحد منهم (`grep -c` = ٠).
طريقة التحديد: `git rev-list --reverse --first-parent c24269e8..6466f44b` (٣٤٣ كوميت) + بحث ثنائي على وجود العلامة في `public/app.js` عند كل نقطة (٩ فحوص).

**ملاحظة لكلود:** الستة اللي في البند مكانوش من ضمن مفاتيح البلوك اللي اتشال (البلوك كان بيغطي `twofaadmin` · `dashapp` · `testsite` · `changelog` · `library` · `price-policy` · `mgrdesk`). يعني الستة ٤٠٤ قبل الدمج وبعده — الانحدار واقع على الأربعة التانية، والستة عايزين بناء.

---

## ٢) MERGE-DROPPED-CODE — جرد

### أ) حالات مؤكدة بالدليل
| الكوميت | التاريخ | الملف | الدليل |
|---|---|---|---|
| `f9676729` | 2026-12-25 | `public/app.js` | بلوك `DZ-STAFF-ROUTES`/`EXT_SCREENS` موجود عند `73128719` ومش موجود في نتيجة الدمج — ومقاس سلوكيًا في البند ١ |

### ب) دمجات مرشّحة: الملف عند الدمج بقى نسخة الأب التاني **بالحرف**
المسح: آخر ٣٠٠ دمج على السلسلة الأولى؛ لكل دمج نقارن بصمة الملف (blob) عند الأب الأول والأب التاني والدمج. الشرط: `blob(الأب الأول) ≠ blob(الدمج) = blob(الأب التاني)` ⇒ الدمج خد نسخة الأب التاني وضيّع تعديلات الأب الأول في الملف ده.
الملفات المفحوصة: `public/app.js` · `server.js` · `quotes.js` · `portal.js` · `operations.js` · `pricing.js`.

| الدمج | التاريخ | الملفات |
|---|---|---|
| `bdd32422` | 2026-12-26 |  server.js |
| `c05e02a8` | 2026-12-25 |  quotes.js |
| `e90acf37` | 2026-12-25 |  server.js |
| `df144659` | 2026-12-25 |  server.js |
| `1965f463` | 2026-12-25 |  portal.js pricing.js |
| `ea660a4c` | 2026-12-25 |  server.js |
| `bc98bb40` | 2026-12-25 |  portal.js |
| `526adffe` | 2026-12-22 |  server.js |
| `82dbb00b` | 2026-12-22 |  public/app.js server.js quotes.js portal.js |
| `8c236aff` | 2026-12-22 |  server.js |
| `83911977` | 2026-12-22 |  portal.js |
| `a43b90d0` | 2026-12-22 |  pricing.js |
| `a5169554` | 2026-12-22 |  public/app.js server.js |
| `07699c02` | 2026-12-22 |  public/app.js quotes.js |
| `ac70ec04` | 2026-12-22 |  quotes.js |
| `4e064c42` | 2026-12-22 |  quotes.js pricing.js |
| `5f80c6b4` | 2026-12-22 |  public/app.js |
| `de379df2` | 2026-12-22 |  public/app.js |
| `0d1101ba` | 2026-12-21 |  server.js |
| `f6a50008` | 2026-12-21 |  public/app.js server.js quotes.js portal.js pricing.js |

**٢٠ دمج** — كل واحد محتاج حكم: تعارض اتحل بقصد، ولا شغل الأب الأول ضاع.

### ج) رموز (دوال/ثوابت) موجودة عند الأب الأول ومش موجودة في `public/app.js` على `6466f44b`
المسح: لكل دمج من قايمة (ب)، استخراج أسماء `function` و`const/let/var` من نسخة الأب الأول ومقارنتها بنسخة `6466f44b`.
    07699c02 2026-12-22 public/app.js missing=25 :: BK_WEAK, TRANSPORT_TYPES, TRUCK_DESCS, apkBtn, apprBadge, bookBox
    5f80c6b4 2026-12-22 public/app.js missing=25 :: BK_WEAK, TRANSPORT_TYPES, TRUCK_DESCS, apkBtn, apprBadge, bookBox
    de379df2 2026-12-22 public/app.js missing=25 :: BK_WEAK, TRANSPORT_TYPES, TRUCK_DESCS, apkBtn, apprBadge, bookBox
    f6a50008 2026-12-21 public/app.js missing=24 :: BK_WEAK, NAV_IC, TRANSPORT_TYPES, TRUCK_DESCS, apkBtn, apprBadge

**تحذير على المنهج:** الفحص بالاسم فيه إيجابيات كاذبة (مثال: `NAV_IC` ظهر في القايمة وهو موجود فعلاً في `6466f44b`). فالليستة **مرشّحين** محتاجين تأكيد واحد واحد، مش حكم إغلاق.

### أوامر الإعادة
```
git rev-list --reverse --first-parent c24269e8..6466f44b   # سلسلة البحث عن بلوك اتشال
git show <sha>:public/app.js | grep -c DZ-STAFF-ROUTES      # فحص وجود العلامة عند نقطة
git rev-list --first-parent --merges -n 300 6466f44b        # دمجات المسح
git rev-parse <M>^1:<file> <M>^2:<file> <M>:<file>          # بصمات الملف عند الأطراف
```

---

## ٣) WB-06 وBRANCH-FORM-VALUES-DIVERGE
زي ما هما في دفعة ١: **مش متقاسين** — الأسباب في `docs/batches/batch-طلبات-1.md`.
