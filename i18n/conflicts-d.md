# تعارضات الحزمة د + دفعة ١٦ (i18n-deploy-418-d + i18n-batch-16)

**القرار (محمد، ١٨ ديسمبر ٢٠٢٦ — عن طريق main):**
- `ui.10542` «سُجلت الشاحنة» → **اتغيّر للجديد** `The truck was registered` (جملة كاملة وأصح من `Truck registered`).
- `ui.10418` «ما ليس موجوداً عند غيرنا» → **فضل على القديم** `What others do not have`؛ الجديد `What is not available at others` إنجليزي مكسور.

المجموع في الحزمتين: **567** مدخل (396 + 171) · فريد بالعربي: **550** · جديد: **541** · مكرر بنفس الإنجليزي: **7** · متعارض: **2**

## المتعارضين — المفتاح · العربي · المعتمد حاليًا (اتساب) · الجديد (مرفوض لحد القرار)

| المفتاح | العربي | المعتمد حاليًا (اتساب) | الجديد (مرفوض مؤقتًا) | مصدر الجديد |
|---|---|---|---|---|
| `ui.10542` | سُجلت الشاحنة | ~~Truck registered~~ → **The truck was registered** (قرار محمد) | The truck was registered | `i18n-batch-16-46d754a7.json` سطر 515 · `i18n/catalog.json` سطر 63764 |
| `ui.10418` | ما ليس موجوداً عند غيرنا | **What others do not have** (قرار محمد — فضل زي ما هو) | ~~What is not available at others~~ (مرفوض) | `i18n-batch-16-46d754a7.json` سطر 663 · `i18n/catalog.json` سطر 63144 |

**ليه الفرق مهم:** `ui.10542` «سُجلت الشاحنة» — القديم `Truck registered` (اسم المفعول قصير)، الجديد `The truck was registered` (جملة كاملة). `ui.10418` — القديم `What others do not have`، الجديد `What is not available at others`.

