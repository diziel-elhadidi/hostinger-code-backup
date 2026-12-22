# إثباتات بنود محتاجة السيرفر — أوامر جاهزة (٢٢ ديسمبر ٢٠٢٦)

البنود دي **مش كود**، إثباتها تشغيلي على برود/تيست. كل بند: الأمر، والنتيجة اللي بتقفله.
مين ينفّذ: وكيل النشر (عنده SSH)، مش وكيل البناء.

## TG-08 — إثبات وصول كل نوع تنبيه على برود
```bash
# ١) بوت المراقبة المضبوط فعلًا على برود
grep -E '^MONITOR_(TELEGRAM_TOKEN|CHAT_ID)=' <env> | sed 's/=.*/=<set>/'
# ٢) رسالة تجربة من نفس البوت
node -e "require('./monitor/tg').send('تجربة TG-08 — تنبيه غرفة التحكم').then(r=>console.log(r))"
# ٣) كل نوع: عطل صحة (TG-02/03) · 5xx (TG-03) · استغاثة سواق (TG-04) · موافقات (TG-06) · نسخة (TG-07) · طلب جديد (TG-05)
sqlite3 <DATA_DIR>/app.db "SELECT id,at,key,title,sent,via FROM ops_alerts ORDER BY id DESC LIMIT 20;"
```
يقفل لما: كل نوع ليه صف في `ops_alerts` بـ`sent=1` و`via=telegram`.

## INFRA-GIT-TESTTREE — شجرة التيست نضيفة قبل النشر
```bash
cd /home/u203575446/domains/test.diziel.app/nodejs && git status --porcelain | head
```
يقفل لما: المخرجات فاضية، والنشر بيتنادى من البوابة بس (`scripts/predeploy-gate.sh`).

## INFRA-MAIN-DIVERGED — main مش متشعّب
```bash
git fetch origin && git rev-list --left-right --count origin/main...origin/release
```
يقفل لما: الصفر في العمودين، أو الفرق موثّق ومقصود.

## INFRA-QA-LEFTOVER — صفوف QA قديمة على برود
```bash
sqlite3 <PROD_DATA>/app.db "SELECT 'trucks',count(*) FROM trucks WHERE is_test=1 UNION ALL SELECT 'parties',count(*) FROM parties WHERE is_test=1 UNION ALL SELECT 'drivers',count(*) FROM drivers WHERE is_test=1 UNION ALL SELECT 'operations',count(*) FROM operations WHERE is_test=1;"
```
يقفل لما: الأربعة أصفار بعد التصفير (وقبل التشغيل الحقيقي).

## INFRA-SWEEP-20 / INFRA-SWEEP-CLASS — الـ٢٠ فاشل
```bash
cd /home/u203575446/domains/test.diziel.app/nodejs && node test/run-all.js | tail -40
```
يقفل لما: `FAIL` = ٠، أو كل فاشل متسجّل بسبب مصنّف في `test/regression/regression-report.json`.
