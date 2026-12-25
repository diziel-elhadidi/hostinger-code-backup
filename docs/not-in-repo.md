# بنود «لوحة الموقف» اللي هدفها مش في الريكو ده

الريكو ده = سيرفر/ويب ديزل (Node خام + `public/`). بنود «لوحة الموقف» فيها بند بيشاور على
**تطبيق الفلاتر (Dart) أو وثائق بناء مش موجودة هنا**. البند مش «مقفول» ومش «كذب» — هدفه في مكان تاني.

| البند | المطلوب في البند | اللي لقيناه |
|---|---|---|
| `BUILD-DOC-SAYS-ACTIONS` | `BUILD.md` سطر ٩٩ بيقول google-services.json بيتحقن من سيكرت في GitHub Actions والبناء على Codemagic | **مفيش `BUILD.md`** في الريكو (بحث بالاسم في الجذر وأي عمق ≤٢). الموجود `.github/workflows/` (backup · i18n-gate · regression · sheet-guard) — مفيش workflow بناء تطبيق |
| `BUILD-FLAG-DRIVER-STAGES` | `DIZIEL_DRIVER_STAGE_EVENTS` فلاج `bool.fromEnvironment` في Dart + `tool/build.sh` مش بيمرّره | **مفيش أي `.dart`** ولا `pubspec.yaml` ولا `tool/build.sh` في الريكو |
| `BUILD-FLAG-DRIVER-STAGES-MISSING` | نفس الفلاج «مش في أي ملف JS ولا Dart» | أكيد مش في JS (بحث شامل)، ومفيش Dart في الريكو — البند بيتأكد من الريكو التاني |
| `BUILD-STAMP-PRAYER-TWOFA` | `prayer.js` + `twofa.js` — بصمة بناء في اللينك `?v=<build>` | **مفيش `prayer.js`** (فيه `adhan.js`)، و`twofa.js` مفيهوش أي لينكات أصول (`src=`/`href=`) |
| `CLIENT-GOOGLE-CONTINUE-NO-CLIENT-ID` | «Continue with Google» في **تطبيق العميل** مكسور (Client ID ناقص) + نص مخلوط | الويب محمي فعلًا: `public/app.js:711` و`:13939` بيضيفوا زر جوجل **بس لو** `google_client_id` موجود. الناقص في التطبيق (Dart) مش في الويب |

**القرار المطلوب:** لو فيه ريكو تاني للتطبيق/البناء، دول يتحوّلوا له. لو مفيش، يتسجلوا «خارج الريكو» ويتعدّوا.
