# أوامر النشر على السيرفر (Deployment Commands)

## الأوامر المطلوبة بعد رفع الكود على السيرفر

### 1. الانتقال إلى مجلد المشروع
```bash
cd /path/to/jeeteak-Backend
```

### 2. تثبيت/تحديث Dependencies
```bash
composer install --no-dev --optimize-autoloader
```

### 3. تشغيل Migrations الجديدة
```bash
php artisan migrate --force
```

**ملاحظة:** الـ migrations المطلوبة:
- `2026_01_02_204515_create_notifications_table` (إنشاء جداول الإشعارات)
- `2026_01_03_030019_add_read_at_to_notification_recipients_table` (إضافة عمود read_at)

### 4. مسح جميع الـ Cache
```bash
php artisan config:clear
php artisan route:clear
php artisan cache:clear
php artisan view:clear
```

### 5. إعادة بناء الـ Cache (لتحسين الأداء)
```bash
php artisan config:cache
php artisan route:cache
php artisan view:cache
```

### 6. تحديث Swagger Documentation
```bash
php artisan l5-swagger:generate
```

### 7. التأكد من الصلاحيات
```bash
chmod -R 755 storage
chmod -R 755 bootstrap/cache
```

---

## أوامر إضافية (اختيارية)

### إذا كان هناك مشاكل في الـ Queue
```bash
php artisan queue:restart
```

### إذا كان هناك مشاكل في الـ Cache
```bash
php artisan optimize:clear
php artisan optimize
```

### للتحقق من حالة الـ Migrations
```bash
php artisan migrate:status
```

---

## التحقق من أن كل شيء يعمل

### 1. اختبار الـ Route
```bash
php artisan route:list --path=admin/statistics
```

يجب أن يظهر:
```
GET|HEAD  api/v1/admin/statistics  v1.admin.statistics.index
```

### 2. اختبار الـ Route للإشعارات
```bash
php artisan route:list --path=notifications
```

يجب أن يظهر:
```
GET|HEAD  api/v1/notifications  v1.notifications.index
POST      api/v1/notifications/mark-all-as-read
POST      api/v1/notifications/{id}/mark-as-read
```

---

## ملاحظات مهمة

1. **`.env` File**: تأكد من تحديث ملف `.env` على السيرفر:
   - `APP_ENV=production`
   - `APP_DEBUG=false`
   - `FIREBASE_CREDENTIALS` (مسار ملف Firebase credentials)
   - `FIREBASE_PROJECT_ID`

2. **Firebase Credentials**: تأكد من رفع ملف Firebase credentials على السيرفر:
   ```bash
   # مثال: jeeteak-bc8e1-firebase-adminsdk-fbsvc-afde3d1c50.json
   # يجب أن يكون في مجلد storage أو config
   ```

3. **Storage Link**: إذا كنت تستخدم storage links:
   ```bash
   php artisan storage:link
   ```

4. **Queue Workers**: إذا كنت تستخدم Queue:
   ```bash
   php artisan queue:work --daemon
   # أو استخدام Supervisor
   ```

---

## سكريبت شامل (All-in-One Script)

يمكنك إنشاء ملف `deploy.sh` وتشغيله:

```bash
#!/bin/bash

echo "🚀 Starting deployment..."

# Navigate to project directory
cd /path/to/jeeteak-Backend

# Install dependencies
echo "📦 Installing dependencies..."
composer install --no-dev --optimize-autoloader

# Run migrations
echo "🗄️ Running migrations..."
php artisan migrate --force

# Clear all cache
echo "🧹 Clearing cache..."
php artisan config:clear
php artisan route:clear
php artisan cache:clear
php artisan view:clear

# Rebuild cache
echo "⚡ Rebuilding cache..."
php artisan config:cache
php artisan route:cache
php artisan view:cache

# Generate Swagger docs
echo "📚 Generating Swagger documentation..."
php artisan l5-swagger:generate

# Set permissions
echo "🔐 Setting permissions..."
chmod -R 755 storage
chmod -R 755 bootstrap/cache

# Restart queue if needed
echo "🔄 Restarting queue..."
php artisan queue:restart

echo "✅ Deployment completed successfully!"
```

**لتنفيذ السكريبت:**
```bash
chmod +x deploy.sh
./deploy.sh
```

---

## في حالة وجود أخطاء

### خطأ: "Migration table not found"
```bash
php artisan migrate:install
php artisan migrate --force
```

### خطأ: "Class not found"
```bash
composer dump-autoload
php artisan optimize:clear
```

### خطأ: "Route not found"
```bash
php artisan route:clear
php artisan route:cache
```

---

## التحقق النهائي

بعد تنفيذ جميع الأوامر، اختبر الـ endpoint:

```bash
curl -X GET "https://api.jeeteak.com/api/v1/admin/statistics" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Accept: application/json"
```

يجب أن تحصل على response يحتوي على جميع الإحصائيات.





