# نشر النظام على سيرفرك (خطوة بخطوة)

المطلوب: سيرفر لينكس (Ubuntu 22.04 أو 24.04 مناسب) بـ 1 جيجا رام على الأقل، ودومين أو subdomain موجّه لعنوان السيرفر (سجل A) لو عايز HTTPS. الأوامر كلها تتنفذ على السيرفر.

## 1) التجهيز
```bash
ssh root@عنوان-السيرفر
apt update && apt install -y docker.io docker-compose-v2 ufw
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
```
لا تفتح بورت 3000 للخارج. التطبيق يسمع على `127.0.0.1` فقط، والدخول يتم عبر HTTPS.

## 2) رفع التطبيق
من جهازك:
```bash
scp operations-system.zip root@عنوان-السيرفر:/opt/
```
على السيرفر:
```bash
cd /opt && apt install -y unzip && unzip operations-system.zip && cd operations-system
```

## 3) التشغيل
```bash
export ADMIN_PASSWORD='اختر-كلمة-مرور-قوية'   # اختياري، وإلا تتولد وتظهر في السجل
docker compose up -d --build
docker compose logs app | head
```
جرّب من السيرفر: `curl http://127.0.0.1:3000/api/health` لازم يرجع `{"ok":true}`.

## 4) HTTPS على الدومين (Caddy، شهادة تلقائية)
```bash
apt install -y caddy
cat > /etc/caddy/Caddyfile <<'EOF'
ops.example.com {
    reverse_proxy 127.0.0.1:3000
    encode gzip
}
EOF
systemctl reload caddy
```
غيّر `ops.example.com` لدومينك. بعدها افتح `https://ops.example.com` وادخل بـ `admin`.
بدون دومين وللتجربة فقط: غيّر `COOKIE_SECURE` إلى `"0"` في `docker-compose.yml` وغيّر منفذ النشر إلى `"3000:3000"` وادخل بـ `http://عنوان-السيرفر:3000`. لا تستخدم هذا الوضع للتشغيل الحقيقي.

## 5) بعد أول دخول
1. غيّر كلمة مرور `admin` من (تغيير كلمة المرور).
2. أضف المستخدمين من (المستخدمين) بالأدوار المناسبة، وكل موظف بحساب مستقل.
3. من (الإعدادات) اضبط الضريبة وأيام تنبيه التراخيص وأيام اعتبار العميل خاملاً في الـ CRM.
4. استورد البيانات القديمة بالترتيب: الموظفين، الأطراف، الشاحنات، السائقين، العروض، العمليات، الحسابات.

## 6) النسخ الاحتياطي (مهم)
التطبيق ينسخ قاعدة البيانات يومياً داخل `data/backups` (آخر 14). النسخ على نفس السيرفر لا تحميك من تلف القرص، فانسخها خارجه:
```bash
# على جهازك أو سيرفر آخر، يومياً بـ cron
rsync -az root@عنوان-السيرفر:/opt/operations-system/data/backups/ ~/ops-backups/
```
الاسترجاع: `docker compose down`، انسخ ملف النسخة فوق `data/app.db` واحذف `app.db-wal` و`app.db-shm`، ثم `docker compose up -d`.

## 7) التحديث لنسخة جديدة
```bash
cd /opt/operations-system && docker compose down
# استبدل الملفات ما عدا مجلد data
docker compose up -d --build
```
الجداول تتحدّث تلقائياً والبيانات لا تُمسح.

## 8) مراقبة بسيطة
- `docker compose logs -f app` لمتابعة السجل.
- `curl https://ops.example.com/api/health` يمكن وضعه في أي خدمة مراقبة مجانية (مثل UptimeRobot).
- أعد تشغيل التطبيق تلقائياً بعد إعادة تشغيل السيرفر: مفعّل عبر `restart: unless-stopped` في ملف compose.

## قاعدة إلزامية (2026-12-20): الحرّاس بعد الدمج، مش على الفرع

أي فرع جاي من نقطة قديمة (زي 51befe5e) لازم يتشغّل عليه **بعد الدمج** — مش على فرعه لوحده:

- node test/testguard.js
- node test/swallow-write.test.js
- node test/modules-contract.test.js

السبب: الحرّاس بتتقيس على الشجرة كلها. فرع قديم بيعدّي تيستاته لوحده ممكن يكسر testguard (استعلام من غير حارس) أو يعدّي سقف swallow-write (عدّاد البلع في الشجرة). حصل فعلًا في دمج wp-55-tenders على 6a086b01: tenders.js:107 و:250 استعلامات من غير حارس، وعدّاد الشجرة بقى 200 والسقف 198.

**ممنوع تزويد السقف عشان تعدّي.** السقف عدّاد أخطاء مستورة، مش رقم اعتباطي. زوّده = شيل الحارس.

## قاعدة إلزامية (2026-12-20): بعد أي استرجاع من نسخة احتياطية، شغّل إصلاح المشغلات

على قاعدة برود ٤ مشغلات (`trg_del_truck_agent_links` · `trg_del_driver_links` · `trg_del_truck_owner_links` · `trg_del_op_stage_events`) مكتوبة بعلامات تنصيص مزدوجة للنص:

```sql
VALUES ("truck_agent_links",1,…,"trigger")
```

`node:sqlite` بيعتبر التنصيص المزدوج اسم عمود، فالنتيجة إن أي `DELETE` على الجداول الأربعة بيرمي `no such column` — يعني الحذف مقفول. المشغلات دي مش في الريبو (اتعملت على القاعدة مباشرة)، فأي استرجاع لنسخة قديمة بيرجّعها مكسورة تاني.

بعد أي استرجاع (أو على أي قاعدة جاية من نسخة قديمة):

```bash
node ops/fix-dq-triggers.js <path-to-app.db>            # فحص بس — بيوري المشغلات المكسورة
node ops/fix-dq-triggers.js <path-to-app.db> --apply    # إصلاح + نسخة احتياطية متحققة الأول
```

التحقق بعدها: الأربع `DELETE ... WHERE 0` لازم تعدّي، وعدد الصفوف زي ما هو، و`PRAGMA integrity_check` = ok.

## قاعدة إلزامية (2026-12-20): client_credits — إضافة أعمدة بس

الجدول على برود اتعمل من `credits.js` (مخطط ٧ ديسمبر) وفيه `cur`/`amount`/`created_at`. `invoices.js` بيكتب ويقرا بـ`currency`/`remaining`/`refund_state`/`source_ref`/`at`. الهجرة `ops/migrate-credits-addcols.js` بتضيف الأعمدة الجديدة وبس — **مفيش إعادة بناء ومفيش تغيير اسم عمود**، عشان مفيش نافذة يكون فيها الكود القديم مكسور.

```bash
node ops/migrate-credits-addcols.js <path-to-app.db>            # فحص
node ops/migrate-credits-addcols.js <path-to-app.db> --apply    # تنفيذ + نسخة احتياطية متحققة
```

الترتيب الإلزامي: **الهجرة الأول، وبعدها نشر الكود.** نشر الكود قبل الهجرة بيخلي `addCredit` تفشل على أعمدة مش موجودة.
