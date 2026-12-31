# ترتيب تنفيذ الـ٣٤٩ مخالفة

**القاعدة:** بعد كل خطوة شغّل `PF_BASE=… node test/public-facts.test.js` — القواعد اللي في عمود «المفروض تختفي» لازم متظهرش تاني. أي قاعدة تفضل = الخطوة مانفعتش.

**قبل أي حاجة، نفس الكوميت:** شيل `test/prod-personal-phone.test.js` و`test/prod-address-phone-data.test.js` (بقوا بيمنعوا الرقم الرسمي الجديد). لو فضلوا، البوابة هتفضل حمرا.

---

## الخطوة ١ — المستندات القانونية (أخطر حاجة)

**المفروض تختفي:** «العنوان القديم ظاهر» [٨] · وحارس التطابق كله [٧]

| الملف | التغيير |
|---|---|
| `/terms/en/` | استبدل بالكامل بـ `legal/terms.en.html` |
| `/privacy/en/` | استبدل بالكامل بـ `legal/privacy.en.html` |
| `/terms/` (عربي) | الإصدار ٧ → ٨، التاريخ → ٣١ ديسمبر ٢٠٢٦، «وسيط نقل بري» → «وسيط شحن» (٢ مواضع: البند ٢ والبند ١٠ فقرة ١)، والفوتر: العنوان → «مصر» |
| `/privacy/` (عربي) | الإصدار → ٢، التاريخ → ٣١ ديسمبر ٢٠٢٦، القسم ١ والقسم ١٤: العنوان → «مصر» |
| `/en/terms/` | يتحول **301** على `/terms/en/` — ده مستند تالت مختلف عن الاتنين |
| فوتر الموقع | ضيف لينك `/terms` — دلوقتي اللينك مكتوب كنص مش رابط |

**مهم:** النسخة الإنجليزية الجديدة فيها «freight broker» مش «road freight broker» — موحّدة مع قرار «وسيط شحن».

---

## الخطوة ٢ — الفوتر والوصف في المولّد (أكبر عدد، تغيير واحد)

**المفروض تختفي:** «إحدى خدمات الشبكة العنكبوتية» [٥٠] · «licensed freight broker» [٣٩] · «a service of the Spider Web» [٣٩] · «وسيط شحن مرخّص» [٣٥] · «منصة لوجستيات» [١٨] · «logistics technology platform» [١٧]

دي كلها في مولّد الصفحات التسويقية (اللي بينتج `public/site-preview*/prerender/*.html`) وفي `scripts/build-site-pages.js` (`footer()`).

| قبل | بعد |
|---|---|
| «ديزل، شركة الشبكة العنكبوتية للنقل البري، **وسيط شحن مرخّص**، وتتعاقد…» | «ديزل، شركة الشبكة العنكبوتية للنقل البري، **وسيط شحن**، وتتعاقد…» |
| «ديزل، **إحدى خدمات** الشبكة العنكبوتية للنقل البري» | «ديزل، **شركة** الشبكة العنكبوتية للنقل البري» |
| «Diziel (Spider Network Transport) is a **licensed freight broker**…» | «Diziel is a **freight broker**…» |
| «Diziel, **a service of the** Spider Web Land Transport Network» | «Diziel» |
| «ديزل **منصة لوجستيات تقنية** للنقل البري. المنصة هي الأصل…» | «ديزل **وسيط شحن** بري للبضائع…» (نص `claims.description_ar` في الملف) |
| «Diziel is a **logistics technology platform** for road freight…» | نص `claims.description_en` |

**مهم:** «شاحنة مرخّصة» و«رخصة القيادة» و«رخصة المركبة» **متلمسش** — دي عن المركبة والسواق، مش عن ديزل.

---

## الخطوة ٣ — العنوان في JSON-LD

**المفروض تختفي:** «JSON-LD فيه العنوان القديم» [١٠٨]

`streetAddress` و`addressLocality` و`addressRegion` من `address.public_ar` / `public_en` في الملف. القيمة دلوقتي «مصر» / «Egypt» — يعني البلوك بيطلع بالبلد بس، ومفيش شارع.

---

## الخطوة ٤ — الرقم الأرضي

**المفروض تختفي:** «JSON-LD telephone برقم تاني» [٨] · «tel: برقم تاني» [٨]

`+20233367605` في ٤ صفحات: `/ar/freight-egypt/` · `/ar/international/` · `/ar/multi-truck/` · `/ar/refrigerated/` — في الـJSON-LD وفي الفوتر. الرقم مش في `site-facts.json` فبيتشال خالص.

---

## الخطوة ٥ — خانة التليفون اللي فيها إيميل

**المفروض تختفي:** «خانة tel: فيها إيميل» [١٤]

`href="tel:diziel.eg@gmail.com"` → `href="mailto:info@diziel.com"` في ٧ صفحات: `faq` · `prices` · `routes` · `trucks` · `cities` · `become-agent` · `heavy-transport-egypt`.
وصفحتين الخانة فاضية (`ar/faq` · `ar/prices`) — تتشال بالكامل زي ما `legaladdr.js` بيعمل.

---

## الخطوة ٦ — llms.txt

`public/llms.txt` يتولّد من `site-facts.json` بدل ما يكون مكتوب بالإيد. فيه دلوقتي الرقم القديم والعنوان القديم و«٧ أنواع مركبات» — كلهم لازم ييجوا من الملف.

---

## الخطوة ٧ — صفحة التطبيقات

**المفروض تختفي:** «لينك متجر ناقص (partner)» [٢] · «لينك متجر ناقص (staff)» [٢]

`/ar/apps/` و`/en/apps/` فيهم لينك العميل بس. التلاتة لازم يظهروا — نفس اللي في `/download`.

---

## الخطوة ٨ — التحقق النهائي

```
node test/public-facts.test.js     # لازم ٠
node test/legal-parity.test.js     # لازم ٠
```

وضيفهم في `.github/workflows/regression.yml` بعد ما السيرفر يقوم محليًا.
