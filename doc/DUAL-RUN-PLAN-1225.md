# خطة الران الكامل — برود مقابل رأس الدفعة (٢٥ ديسمبر ٢٠٢٦)

ملف واحد فيه: الـworkflow، وأوامر التشغيل على التيست، وإيه اللي بيتمسح بالحرف، وقالب التقرير.

## النسختين

| | sha كامل | ملاحظة |
|---|---|---|
| برود (الحي) | `1f53202d1f3360956b983d2c101bf794ce853029` | من `dashboard.diziel.app/api/version` و`/api/health` |
| رأس الدفعة | `ed494fbf8bf5c68f50b823186726603e9a3e4f73` | `origin/release-merge-1225` |
| node | `v22.24.0` | `/opt/alt/alt-nodejs22/root/bin` — نفس نسخة برود |

## المسار (أ) — GitHub Actions (متعطّل مؤقتًا)

`.github/workflows/dual-version-sweep.yml` على الفرع `ci/dual-1225`: workflow واحد، jobين في نفس الران (matrix)، node مثبّت على `22.24.0`، مفيش أي سر ولا SSH ولا نسخة من داتا برود.

**واقف على:** budget الـActions على الحساب = `$0.00 / $0.00` وحالته `Usage blocked`. كل job بيرجع «The job was not started because recent account payments have failed or your spending limit needs to be increased». مش عيب في الـworkflow.

## المسار (ب) — الران الكامل على سيرفر التيست (جاهز، مش متشغّل)

`test/run-all.js` معمول للمسار ده: بيقبل بس الكود اللي تحت `/home/u203575446/domains/test.diziel.app/`، وبياخد قالب قاعدة منضّف مرة واحدة، وبيعمل دريل لكل تيست.

**قبل التشغيل — شرطين لازم يتحققوا:**
1. **مصدر الداتا:** `test/_drillseed.js` بيبني القالب من **أحدث** `app-<UTC>.db` في `/home/u203575446/private-backups-diziel/db`. لو ده باك أب برود، الران بيمشي على نسخة منضّفة (mask للأسماء والتليفونات والإيميلات والرقم القومي) من داتا برود — وده مخالف لقرار «مفيش نسخة من داتا برود». لازم يتأكد بتاع مين الأول.
2. **الـlock:** `test/run-all.js` بيقفل على `$TESTROOT/.run-all.lock`. الرانين **ورا بعض**، مش بالتوازي. لو فيه ران تاني شغّال هيرجع `ANOTHER_RUN_ACTIVE`.

### الأوامر

```bash
NODE=/opt/alt/alt-nodejs22/root/bin
PROD=1f53202d1f3360956b983d2c101bf794ce853029
HEAD=ed494fbf8bf5c68f50b823186726603e9a3e4f73
TESTROOT=/home/u203575446/domains/test.diziel.app
WORK=/home/u203575446/work

# ١) نسختين نضيفتين من كلون وكيل النشر
git -C $WORK/src-publish fetch --all --prune
git -C $WORK/src-publish worktree add --detach $WORK/ci-prod $PROD
git -C $WORK/src-publish worktree add --detach $WORK/ci-head $HEAD
for d in ci-prod ci-head; do (cd $WORK/$d && PATH=$NODE:$PATH npm install --no-audit --no-fund); done

# ٢) نسخة فحص لكل واحدة جوه مسار التيست — الكود الحي والتيست الحي ما بيتلمسوش
RUN_PROD=$TESTROOT/ci-prod-$(date -u +%Y%m%dT%H%M%S)
RUN_HEAD=$TESTROOT/ci-head-$(date -u +%Y%m%dT%H%M%S)
rsync -a --exclude node_modules --exclude .git --exclude 'ops-data' $WORK/ci-prod/ $RUN_PROD/
rsync -a --exclude node_modules --exclude .git --exclude 'ops-data' $WORK/ci-head/ $RUN_HEAD/
ln -sfn $WORK/ci-prod/node_modules $RUN_PROD/node_modules
ln -sfn $WORK/ci-head/node_modules $RUN_HEAD/node_modules

# ٣) الرانين — واحد ورا التاني
SKIP="ops-smoke.test.js,uj-load-23-verify-page.test.cjs,uj-ci-01.test.cjs"   # نفس قايمة test/env-unmeasurable.txt
(cd $RUN_PROD && PATH=$NODE:$PATH NODE_ENV=test TZ=Africa/Cairo RUN_ALL_SKIP="$SKIP" RUN_ALL_DEADLINE_MS=5400000 timeout 5400 node test/run-all.js > run-all.log 2>&1; echo "prod_rc=$?")
(cd $RUN_HEAD && PATH=$NODE:$PATH NODE_ENV=test TZ=Africa/Cairo RUN_ALL_SKIP="$SKIP" RUN_ALL_DEADLINE_MS=5400000 timeout 5400 node test/run-all.js > run-all.log 2>&1; echo "head_rc=$?")

# ٤) المقارنة بالاسم بأداة المشروع نفسها
{ echo "# baseline_sha=$PROD"; grep -E '^FAIL ' $RUN_PROD/run-all.log | awk '{print $2}'; } > /tmp/baseline-prod.txt
(cd $RUN_HEAD && node scripts/gate-baseline.js --baseline /tmp/baseline-prod.txt --log run-all.log --expect-sha $PROD --json)

# ٥) التنضيف — مفيش rm -rf من غير إثبات في نفس التشغيل
for d in "$RUN_PROD" "$RUN_HEAD"; do
  case "$d" in
    "$TESTROOT"/ci-prod-*|"$TESTROOT"/ci-head-*) ;;
    *) echo "REFUSE_RM $d — مش جوه $TESTROOT أو مش بالاسم المتوقع"; exit 3;;
  esac
  [ -d "$d" ] || { echo "REFUSE_RM $d — مش موجود"; exit 3; }
  echo "RM_VERIFIED $d inside=$TESTROOT"; ls -ld "$d"; ls "$d" | head -5
done
rm -rf -- "$RUN_PROD" "$RUN_HEAD"
ls -ld "$RUN_PROD" "$RUN_HEAD" 2>&1 | head -2   # لازم يقول No such file
```

### الوقت

تقدير مش قياس: ٢٠–٦٠ دقيقة للنسخة الواحدة (٧٣٠ ملف، كل ملف بياخد نسخة قاعدة). السقف ٩٠ دقيقة، والـ٤٥ دقيقة الداخلية بترمي الران لو عدّتها — عشان كده `RUN_ALL_DEADLINE_MS=5400000`.

### إيه اللي بيتمسح أو يتغيّر على التيست

- `ci-prod-<UTC>` و`ci-head-<UTC>` جوه `$TESTROOT` — نسخ كود، بتتمسح بالبلوك المتحقَّق فوق.
- `restore-drill-seed-template.db` جوه `$TESTROOT` — الهارنس بيبنيه ويحذفه بنفسه في آخر كل ران.
- `restore-drill-t*` لكل تيست — بتتمسح بعد كل تيست. و`.run-all.lock` بيتمسح عند الخروج.
- **صفر لمس** لملفات النشر الحي، والتيست الحي، وقاعدة التيست الحية: التيستات بتشتغل على دريل، والقالب بيتبني من نسخة قاعدة مش من القاعدة الحية.
- **مش** بيتشغّل `scripts/predeploy-gate.sh`، فمفيش كتابة إثبات بوابة ولا سطر أمر نشر.

### ملاحظة على العدّاد

`test/run-all.js` عند برود (189 سطر) **مفيهوش** `RUN_SUMMARY` — بيطبع `TOTAL … of <N> ran=<M>`. الرأس (210 سطر) بيطبع `RUN_SUMMARY files_ran=<M>/<N>`. التقرير بيقول ده بالحرف، ومبيجمّعش رقم من غير السطر بتاعه.

## قالب التقرير — ٤ قوايم

```
الران: <رابط/معرّف> · برود 1f53202d1f · الرأس ed494fbf8b · node v22.24.0
files_ran: برود <X>/<N> · الرأس <Y>/<N> · نفس قايمة الملفات: نعم/لا (FILESET_SHA)
```

- **أ) فشل جديد (الرأس بس)** — الملف | rc | أول سطر خطأ
- **ب) فشل قديم اتصلح (فشل على برود وعدّى على الرأس)** — أسماء بس
- **ج) فشل قديم لسه (على النسختين)** — الملف | نفس الخطأ؟ | ملاحظة
- **د) فشل بيئة (بيطلع على النسختين وسببه بيئة)** — الملف | السبب (مسار/متغير/قاعدة/اعتمادية) | الدليل

**ملفات ما اشتغلتش** — بالاسم والسبب: `documents.test.js` (قرار ٢١ ديسمبر) · `run-all.js` (مجمّع، وحارس المسار) · `test/_*.js` (مساعدات) · الثلاثة في `test/env-unmeasurable.txt` (قيد بيئة موثّق).
