# دليل الرفع والنشر — إلزامي

> مكتوب من السكربتات الحقيقية على السيرفر. كل أمر هنا موجود فعلًا، ومعه اسم الملف والسطر.
> أي تعديل على الكود يمشي: **commit ← الشجرة ← الرفعة**. ممنوع `cp` أو `patch` على الشجرة الحية.

## ١) البيئات والمسارات

| البيئة | الشجرة الحية | مؤشر النشر | سكربت النشر |
|---|---|---|---|
| برود (داشبورد) | `~/domains/dashboard.diziel.app/hbuilds/current/nodejs` | `hbuilds/.deployed_sha` | `ops-tools/deploy.sh` |
| التيست | `~/domains/test.diziel.app/nodejs` | `nodejs/.deployed_sha` | `ops-tools/deploy-test.sh` |

- **مؤشر «إيه اللي لايف» هو `.deployed_sha`، مش `git HEAD`.** الشجرة الحية عندها تاريخ جيت خاص بيها والـHEAD بيفضل عند كوميت قديم بالتصميم (`ops-tools/deploy.sh:7-11`).
- للتأكد إن الملفات مطابقة للكوميت: `git -C <live> diff --quiet <sha> -- .`
- سجل كل نشر: `~/private-backups-diziel/deploy.log`.

## ٢) النشر على التيست — `ops-tools/deploy-test.sh`

```
cd ~/domains/test.diziel.app/nodejs
DZ_BRANCH=release/20261218 bash ops-tools/deploy-test.sh        # أو --dry
```

الترتيب الفعلي والبوابات (كل واحدة بتوقف قبل أي لمس):

| # | البوابة | رسالة الخطأ | السطر |
|---|---|---|---|
| 1 | الشجرة موجودة | `TEST_NO_TREE` | `deploy-test.sh:20` |
| 2 | قفل نشر واحد بس | `TEST_DEPLOY_BUSY` | `:22` |
| 3 | fetch + وجود الهدف | `TEST_FETCH_FAILED` · `TEST_NO_TARGET` | `:24-25` |
| 4 | فيه تغيير فعلًا | `TEST_ALREADY_DEPLOYED` · `TEST_NO_FILE_DIFF` | `:34,39` |
| 5 | **فحص صيغة كل .js من الجيت** | `TEST_SYNTAX_FAIL` · `TEST_ABORT_SYNTAX` | `:45-50` |
| 6 | حفظ أي تعديل محلي قبل الـcheckout | `TEST_DIRTY_SAVED` | `:59` |
| 7 | إيقاف العامل | `TEST_WORKER_STOPPED` | `:68` |
| 8 | checkout | `TEST_CHECKOUT_FAILED` | `:98` |
| 9 | ريسارت متحقق + صحة | `TEST_RESTART_FAILED` | `:184` |
| 10 | إثبات التبعيات | `DEPS_PROOF` · `DEPS_PROOF_FAIL` | `:176-178` |
| 11 | نجاح | `TEST_DEPLOY_OK` | `:180` |

**الرجوع التلقائي:** لو الريسارت فشل، السكربت بيرجّع الملفات لـ`PREV` (`:185`) وبيرجّع التعديلات المحفوظة (`TEST_DIRTY_REAPPLIED`).

## ٣) النشر على برود — `ops-tools/deploy.sh`

```
bash ops-tools/deploy.sh <sha>            # كوميت محدد
bash ops-tools/deploy.sh --force "السبب"  # تجاوز فاصل الساعة (للعطل اللايف بس)
```

| البوابة | رسالة الخطأ | السطر |
|---|---|---|
| قفل نشر | `DEPLOY_BUSY` | `:30` |
| fetch / هدف | `GIT_FETCH_FAILED` · `NO_TARGET` · `NO_TARGET_OVERRIDE` | `:32-38` |
| فاصل ساعة بين النشرات | `DEPLOY_TOO_SOON` | `:57` |
| مفيش جديد | `NOTHING_NEW` · `NO_FILE_DIFF` | `:64,67` |
| **صيغة .js** | `SYNTAX_FAIL` · `ABORT_SYNTAX` | `:76` |
| **require موجود في الكوميت** | `ABORT_REQUIRE_MISSING` | `:85` |
| كومنت في آخر سطر كود | `PREFLIGHT_FAIL` | `:92` |
| **نسخة قاعدة قبل اللمس (بند 343)** | `BACKUP_OK` · `BACKUP_FAILED` · `BACKUP_PERM_BAD` | `:120-129` |
| **`DZ_TEST_MODE` على برود** | `TEST_MODE_ON_PROD` | `:139` |
| **`node_modules` متتبّع** | `NODE_MODULES_TRACKED` | `:142` |
| **تبعيات ناقصة** | `DEPS_MISSING` (وبيعمل rollback للـcheckout) | `:172` |
| require على القرص | `ABORT_DISK_REQUIRE` | `:186` |
| نجاح/فشل | `DEPLOY_OK` · `DEPLOY_FAIL` · `RESTART_FAILED` | `:221,223` |

**شرط واحد بيمنع فعلًا كمثال محدد:** `NODE_MODULES_TRACKED` (`deploy.sh:142`) — لو `node_modules` متتبّع في الجيت، السكربت بيقف **قبل** `checkout` لأن الـcheckout هيمسح الشجرة. ولو عدّى، `DEPS_MISSING` (`:172`) بيعمل `checkout` رجوع لـ`PREV` قبل أي ريسارت.

## ٤) الريسارت المتحقق — `~/private-backups-diziel/tools/restart-verified.sh`

```
bash ~/private-backups-diziel/tools/restart-verified.sh <test|dashboard|ops> [--force "السبب"]
```
- بيعتبر النشر ناجح بس لو: العملية اتغيّرت (`PID1 != PID0`) + الصحة `200` (`:77`)، وإلا `RESTART_FAILED` (`:79`).
- **التيست محمي بـBasic Auth:** الرد `401` بيتقبل كنجاح **بشرط إن العملية الجديدة عايشة** — الحماية على الخارج ما اتلمستش.

## ٥) الرجوع (rollback)

- برود: `bash ~/private-backups-diziel/tools/rollback.sh` — بينادى من `deploy.sh:223` تلقائيًا لو الريسارت فشل.
- التيست: السكربت بيرجّع لـ`PREV` أوتوماتيك (`deploy-test.sh:185`).
- نسخ القاعدة قبل النشر: `~/private-backups-diziel/db-pre-deploy/` (مجلد 700، ملفات 600، آخر 5 نسخ).

## ٦) ممنوع على برود

- أي نشر من غير كلام محمد الصبح / موافقة صريحة.
- `cp` أو `patch` على الشجرة الحية — التعديل يمشي من الجيت.
- تشغيل `DZ_TEST_MODE` — التطبيق بيرفض الإقلاع، والنشر بيقف (`TEST_MODE_ON_PROD`).
- رفع `node_modules` أو تتبيعه في الجيت.
- أي محاولة باسوردات على برود — محاولة واحدة وبعدها وقوف وتبليغ.
- إرسال روابط الفولت في الشات.

## ٧) ملاحظات معروفة

- **`public/app` (≈127MB) مخرجات بناء مولّدة ومتتبّعة في git.** متعدّلش فيها بإيد. بند منفصل: نقل بناء التطبيقات لمخرجات إصدار بدل git، يتنفّذ بعد الطابور.
- **شجرة التيست فيها عادةً عشرات/مئات الملفات المتسجلة مقابل HEAD** — أثر `checkout -f` من النشرات (ملفات مولّدة و`.orig`/`.wasm`/`.apk` وفروق مسافات)، مش شغل بشري. السكربت بيحفظها كـpatch قبل أي checkout (`TEST_DIRTY_SAVED`) فمفيش ضياع.
- **بوابة البنود** `closed-items-gate.sh` بتقف على بنود مفتوحة ناقصة الكود؛ نجاحها شرط قبل أي دفعة.

## ٨) نافذة QA (Basic Auth) — القفل بيثبت نفسه

`ops-tools/qa-window.sh open <دقائق>` · `ops-tools/qa-window.sh close`

- القالب المعتمد: `ops/htaccess-protected.conf` · بصمته في `ops/htaccess-protected.md5` (الحالية `2204c7dcc160d558b3dce2e6b971fba2`).
- **`close` بيتحقق من القالب نفسه قبل أي كتابة** — لو بصمة القالب مش مطابقة، بيرفض ويكتب `QA_RESTORE_BAD template_mismatch` بدون لمس الملف.
- **بعد الكتابة بيقرا ويقارن ويعيد لحد ٣ مرات**: `QA_RESTORE_RETRY try=N …`، ولو لسه مش مطابق: `QA_RESTORE_BAD … tries=3` وخروج بفشل. مفيش «افتراض نجاح».
- `open` برضه بيعيد لحد ٣ مرات لحد ما الصحة ترجع `200`، وإلا `QA_OPEN_BAD tries=3`.
- النجاح بيتسجل `QA_WINDOW_CLOSED md5=<البصمة> code=401 try=<n>` في `~/private-backups-diziel/qa-window.log`.
- **قاعدة:** ممنوع تسيب تايمر `sleep` شغال بعد ما تخلص. اقفله أو اقتله وتأكد بـ`pgrep`.

## ٩) القراءة من الشجرة الحية

- `hbuilds/current` **symlink بيتغيّر في نص النشر**. أي سكربت بيقرا منه وقت النشر بيشوف نسخة نص-منشورة (ملفات من إصدارين).
- الصح: `readlink -f hbuilds/current` مرة واحدة في أول السكربت وتثبيت المسار، أو القراءة من `hbuilds/versions/<build>` مباشرة.
- «إيه اللي لايف» يُقرأ من `hbuilds/.deployed_sha` فقط — مش من محتوى الشجرة ولا من `git HEAD`.

## ١٠) سجل النشر

كل نشرة بتكتب سطر في `~/private-backups-diziel/deploy.log`:
```
DEPLOY_OK <sha>            # برود
TEST_DEPLOY_OK target=<sha> prev=<sha>   # التيست
DEPLOY_RECORD env=<prod|test> sha=<sha> prev=<sha> at=<time> …
```
