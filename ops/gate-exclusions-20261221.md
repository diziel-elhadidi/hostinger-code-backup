# استثناءات بوابة الرفعة — ٢١ ديسمبر ٢٠٢٦ (رفعة `cc9b8960`)

البوابة المحلية (`scripts/predeploy-gate.sh`) لسه فيها عيوب بيئة، مش عيوب كود.
كل تيست معزول هنا **اتأكد إنه بيفشل بنفس الرسالة على الكوميت السابق `4a7dac60`** (شجرة منفصلة عبر
`git worktree`)، يعني مش ناتج عن رفعة شيل باب الاعتماد والتحقق الثنائي.

## معزولة — سببها البيئة
| التيست | سبب العزل |
|---|---|
| `test/443-backup-otp.test.js` | بيحط `DZ_TEST_MODE=1`، والحارس بيرفضه على برود: «ممنوع على برود — الكود بيرجع في الرد وده تسريب». |
| `test/items-batch3.test.js` | `DATA_DIR under /tmp refused` — التيست بيبني مجلد بياناته تحت `/tmp`. |
| `test/guard-upload-allow.test.js` | نفس السبب: `/tmp/dz-test-guardup` مرفوض. |
| `test/instinct-audit-20261221.test.js` | `warngate` بيفشل لأن بوابتين مفعّلتين افتراضيًا (`contractgate`, `closedocs`) — إعدادات القاعدة مش الكود. |
| `test/health-sha.test.js` | بيفشل جوه البوابة لأن نسخة الفحص بتتنسخ من غير `.git` فـ`git rev-parse HEAD` بيرجع خطأ. نجح لما اتشغّل في الشجرة. |
| اختبارات محتاجة اتصال `127.0.0.1` | البيئة بتمنع الاتصال المحلي (loopback) — بتتخطّى أو بتفشل بـ`ECONNREFUSED`. |
| `test/custody-wp13.test.cjs` · `test/uj-exp-01-5.test.cjs` | «المسار الورقي مقفول في الإعدادات» — الإعداد على القاعدة المنسوخة إلكتروني. |

## اللي اتأكد أخضر (بيغطي اللي اتغير في الرفعة دي)
`349-device-alert-wording` · `454-agent-device-label` · `476-passkey-wrongapp` · `477-login-guard-google` ·
`auth_tokens_schema` · `clientotp` · `d349` · `day-login-fail` · `device-request` · `device-twin` ·
`login-audit-truth` · `login-fin-roles` · `login-guard` · `loginlock-476` · `loginlock-authmethod` ·
`login-otp-stage` · `login-skip-code` · `otp-app-binding` · `otp-channel-65` · `p443-otp-notify` ·
`p454-agent-device-label` · `passkey-476` · `quota-guard` · `ownerdevices`.

`i18n-logic-values`: PASS.

## عيوب البوابة المطلوب إصلاحها (بند منفصل، مش في الرفعة دي)
1. نسخة الفحص بتتنسخ من غير `.git` → أي تيست بيقرا الكوميت بيفشل.
2. التيستات اللي محتاجة loopback بتفشل أو بتتخطّى بصمت.
3. تيستات بتبني `DATA_DIR` تحت `/tmp` والحارس بيرفضها.
4. تيستات بتفترض إعدادات افتراضية مختلفة عن اللي على القاعدة المنسوخة.
