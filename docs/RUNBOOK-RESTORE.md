# استرجاع قاعدة البيانات قبل إعادة الخدمة

## النطاق

الخطوة دي تتنفذ بعد استعادة ملف `app.db` وقبل رجوع التطبيق للخدمة. خليك موقّف التطبيق لحد ما الإصلاح والفحوص ينجحوا. `DB` لازم يشير لملف القاعدة المسترجعة المقصود فقط.

نسخ `DZBK2` تتفك خارج السيرفر بمفتاح المالك الخاص. ما تنقلش المفتاح الخاص للسيرفر. أداة الفك الحالية هي `restore-nightly-dzbk2.js`، وبعد وضع ملف القاعدة المسترجع في مكانه استخدم الخطوات أدناه.

## ليه الإصلاح خطوة مستقلة

الإصلاح لا يعمل تلقائيًا عند الإقلاع. `server.js:36` يستورد `db.js`، و`db.js:475` يشغّل `migrate()` عند تحميله. داخلها `db.js:290-302` يشغّل `dqtrig.bootCheck()`، وهو فحص وتنبيه فقط. `dqtrig.repair()` لا يُستدعى من مسار الإقلاع. لذلك لا تعِد الخدمة قبل خطوة الإصلاح والفحص هنا.

## الإصلاح بعد الاستعادة

اسم الخطوة في الاسترجاع: إصلاح مشغلات الحذف (`dqtrig`). لا تستدعِ `dqtrig.repair()` مباشرة، لأنها لا تنشئ نسخة احتياطية. استخدم أداة `ops/fix-dq-triggers.js`، فهي تستعمل `dqtrig.scan` و`fixedSql`، وتعمل نسخة كاملة قبل التعديل، ثم تطبّق الإصلاح داخل transaction.

من مجلد التطبيق الذي يحتوي `ops/fix-dq-triggers.js` و`dqtrig.js`، عيّن مسار ملف القاعدة المسترجعة:

```bash
cd /home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs
DB=/absolute/path/to/restored/app.db
```

ابدأ بفحص بلا كتابة:

```bash
node ops/fix-dq-triggers.js "$DB" --dry-run
```

لو ظهر أي trigger تالف، نفّذ الإصلاح على القاعدة المسترجعة فقط:

```bash
node ops/fix-dq-triggers.js "$DB" --apply
```

السكربت يفحص نمط `VALUES ("...`، ويأخذ نسخة `VACUUM INTO` باسم `$DB.pre-dqfix-<timestamp>.db` ويتأكد أنها أكبر من 4096 بايت قبل أي تغيير. بعد ذلك يعيد إنشاء المشغلات المطابقة داخل transaction، ويختبر `DELETE ... WHERE 0` ويفحص عدم بقاء النمط التالف. لو لم يجد شيئًا يصلحه، يخرج بلا كتابة. احتفظ باسم ومسار النسخة الاحتياطية الذي يطبعه السكربت.

## التحقق قبل تشغيل التطبيق

أعد الفحص بوضع القراءة فقط، ثم اعرض تعريفات المشغلات الأربعة من `sqlite_master` وشغّل فحص السلامة:

```bash
node ops/fix-dq-triggers.js "$DB"
sqlite3 -readonly "$DB" <<'SQL'
SELECT name, tbl_name, sql
FROM sqlite_master
WHERE type='trigger'
  AND name IN (
    'trg_del_truck_agent_links',
    'trg_del_driver_links',
    'trg_del_truck_owner_links',
    'trg_del_op_stage_events'
  )
ORDER BY name;
PRAGMA integrity_check;
SQL
```

النجاح يعني:

- الفحص الأول يقول إن عدد المشغلات بنمط التنصيص المزدوج هو `0` أو إن مفيش مشغلات تحتاج إصلاح.
- استعلام `sqlite_master` يرجع الأربعة كلهم، وكل `VALUES` فيها قيم نصية بعلامة اقتباس مفردة، مثل `VALUES ('driver_links',...)`، وليس `VALUES ("driver_links",...)`.
- `PRAGMA integrity_check` يرجع `ok`.

لو أي شرط فشل، لا تشغّل التطبيق. استخدم النسخة التي طبع السكربت مسارها للرجوع. الخدمة تظل متوقفة:

```bash
DB=/absolute/path/to/restored/app.db
BACKUP=/absolute/path/to/the-printed-pre-dqfix-backup.db
cp -- "$BACKUP" "$DB"
rm -f -- "$DB-wal" "$DB-shm"
sqlite3 -readonly "$DB" 'PRAGMA integrity_check;'
```

لا ترجع الخدمة إلا بعد ظهور `ok` وفحص تعريفات المشغلات من جديد. احتفظ بنسخة `.pre-dqfix-<timestamp>.db` إلى أن تتأكد من سلامة القاعدة المسترجعة.
