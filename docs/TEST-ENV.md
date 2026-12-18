# بيئة التيست — مسارات وأوامر (2026-12-18)

| الحاجة | القيمة |
|---|---|
| شجرة التيست | `~/domains/test.diziel.app/nodejs` (مفيش `hbuilds/current`) |
| مؤشر النشر | `nodejs/.deployed_sha` — بتكتبه `ops-tools/deploy-test.sh` بس |
| قاعدة البيانات | `~/domains/test.diziel.app/ops-data/app.db` |
| فرع الرفع | `bk/test-live-20261218` |

## أوامر

```bash
# فحص قبل الرفع (من شجرة الداشبورد اللي فيها البوابة)
DZ_BRANCH=test-live-20261218 \
DZ_LIVE=$HOME/domains/test.diziel.app/nodejs \
DZ_TEST_DEPLOY=$HOME/domains/test.diziel.app/nodejs/ops-tools/deploy-test.sh \
bash scripts/release.sh preflight test <sha>

# رفعة تيست كاملة: بوابة + رفع + تحقق + اختبارات + ختم
bash scripts/release.sh deploy test <sha>
```

الختم بيتكتب في `~/private-backups-diziel/release/test-ok-<sha>` وصالح ٦ ساعات، وبوابة الداشبورد (C12) بتقراه.
