# نظام الإشعارات الكامل - Dashboard

## نظرة عامة

تم إنشاء نظام إشعارات كامل للداشبورد يتضمن:
- جدول `notifications` لحفظ جميع الإشعارات المرسلة
- جدول `notification_recipients` لتتبع المستلمين وحالة الإرسال
- API endpoints كاملة لإرسال وعرض الإشعارات
- Swagger documentation كامل

---

## Database Schema

### جدول `notifications`
```sql
- id (bigint, primary key)
- title (string) - عنوان الإشعار
- body (text) - نص الإشعار
- target_type (enum: user, driver, all_users, all_drivers)
- target_user_id (bigint, nullable, foreign key -> users.id)
- target_driver_id (bigint, nullable, foreign key -> drivers.id)
- sent_count (integer) - عدد الإشعارات المرسلة بنجاح
- total_count (integer) - إجمالي عدد المستهدفين
- data (json, nullable) - بيانات إضافية
- sent_by (bigint, foreign key -> users.id) - من أرسل الإشعار
- sent_at (timestamp, nullable) - وقت الإرسال
- created_at (timestamp)
- updated_at (timestamp)
```

### جدول `notification_recipients`
```sql
- id (bigint, primary key)
- notification_id (bigint, foreign key -> notifications.id)
- user_id (bigint, foreign key -> users.id)
- sent_successfully (boolean) - هل تم الإرسال بنجاح
- error_message (text, nullable) - رسالة الخطأ إن وجدت
- sent_at (timestamp, nullable) - وقت الإرسال
- created_at (timestamp)
- updated_at (timestamp)
```

---

## API Endpoints

### 1. إرسال إشعار (Send Notification)

**Endpoint:** `POST /api/v1/admin/notifications/send`

**Authorization:** SuperAdmin only

**Request:**
```json
{
  "title": "عنوان الإشعار",
  "body": "نص الإشعار",
  "target_type": "user",
  "user_id": 1,
  "data": {
    "type": "custom",
    "action": "open_screen"
  }
}
```

**target_type Options:**
- `user` - مستخدم واحد (يحتاج `user_id`)
- `driver` - سائق واحد (يحتاج `driver_id`)
- `all_users` - كل المستخدمين
- `all_drivers` - كل السائقين

**Response:**
```json
{
  "success": true,
  "message": "Notification sent successfully",
  "data": {
    "id": 1,
    "title": "عنوان الإشعار",
    "body": "نص الإشعار",
    "target_type": "user",
    "sent_count": 1,
    "total_count": 1,
    "sent_at": "2026-01-02T20:45:00Z",
    "sender": {
      "id": 1,
      "name": "Admin",
      "email": "admin@example.com"
    },
    "recipients": [
      {
        "id": 1,
        "user": {
          "id": 1,
          "name": "User Name",
          "email": "user@example.com"
        },
        "sent_successfully": true,
        "sent_at": "2026-01-02T20:45:00Z"
      }
    ]
  }
}
```

---

### 2. عرض جميع الإشعارات (List Notifications)

**Endpoint:** `GET /api/v1/admin/notifications`

**Authorization:** SuperAdmin only

**Query Parameters:**
- `page` (integer, optional) - رقم الصفحة
- `limit` (integer, optional, default: 15) - عدد النتائج في الصفحة
- `target_type` (string, optional) - تصفية حسب نوع الهدف
- `date_from` (date, optional) - تاريخ البداية
- `date_to` (date, optional) - تاريخ النهاية

**Example:**
```
GET /api/v1/admin/notifications?limit=20&target_type=all_users&date_from=2026-01-01&date_to=2026-01-31
```

**Response:**
```json
{
  "success": true,
  "message": "Notifications retrieved successfully",
  "data": {
    "data": [
      {
        "id": 1,
        "title": "عنوان الإشعار",
        "body": "نص الإشعار",
        "target_type": "all_users",
        "sent_count": 50,
        "total_count": 50,
        "sent_at": "2026-01-02T20:45:00Z",
        "sender": {
          "id": 1,
          "name": "Admin",
          "email": "admin@example.com"
        }
      }
    ],
    "current_page": 1,
    "per_page": 15,
    "total": 100,
    "last_page": 7
  }
}
```

---

### 3. عرض تفاصيل إشعار (Show Notification)

**Endpoint:** `GET /api/v1/admin/notifications/{id}`

**Authorization:** SuperAdmin only

**Response:**
```json
{
  "success": true,
  "message": "Notification retrieved successfully",
  "data": {
    "id": 1,
    "title": "عنوان الإشعار",
    "body": "نص الإشعار",
    "target_type": "all_users",
    "sent_count": 50,
    "total_count": 50,
    "data": {
      "type": "custom"
    },
    "sender": {
      "id": 1,
      "name": "Admin",
      "email": "admin@example.com"
    },
    "recipients": [
      {
        "id": 1,
        "user": {
          "id": 1,
          "name": "User 1",
          "email": "user1@example.com"
        },
        "sent_successfully": true,
        "sent_at": "2026-01-02T20:45:00Z"
      },
      {
        "id": 2,
        "user": {
          "id": 2,
          "name": "User 2",
          "email": "user2@example.com"
        },
        "sent_successfully": false,
        "error_message": "Invalid FCM token",
        "sent_at": null
      }
    ],
    "sent_at": "2026-01-02T20:45:00Z",
    "created_at": "2026-01-02T20:45:00Z",
    "updated_at": "2026-01-02T20:45:00Z"
  }
}
```

---

### 4. اختبار إشعار (Test Notification)

**Endpoint:** `POST /api/v1/admin/notifications/test`

**Authorization:** أي مستخدم مسجل دخول

**Request:**
```json
{
  "title": "Test Notification",
  "body": "This is a test notification",
  "data": {
    "type": "test"
  }
}
```

**Response:**
```json
{
  "success": true,
  "message": "Test notification sent successfully"
}
```

---

## Flow الكامل

### 1. إرسال إشعار
```
1. Admin يختار target_type (user/driver/all_users/all_drivers)
2. Admin يملأ title و body
3. Admin يضغط Send
4. النظام:
   - يجمع recipients بناءً على target_type
   - ينشئ notification record
   - يرسل FCM notification لكل recipient
   - يحفظ recipient records مع حالة الإرسال
   - يعيد notification مع recipients
```

### 2. عرض الإشعارات
```
1. Admin يفتح صفحة Notifications
2. النظام يعرض قائمة paginated من الإشعارات
3. يمكن Filtering حسب:
   - target_type
   - date range
4. يمكن عرض تفاصيل إشعار مع recipients
```

---

## Models

### Notification Model
**Location:** `app/Models/Notification.php`

**Relationships:**
- `sender()` - BelongsTo User (من أرسل)
- `targetUser()` - BelongsTo User (المستخدم المستهدف)
- `targetDriver()` - BelongsTo Driver (السائق المستهدف)
- `recipients()` - HasMany NotificationRecipient

### NotificationRecipient Model
**Location:** `app/Models/NotificationRecipient.php`

**Relationships:**
- `notification()` - BelongsTo Notification
- `user()` - BelongsTo User (المستلم)

---

## Features

### 1. تتبع حالة الإرسال
- كل recipient له `sent_successfully` flag
- حفظ `error_message` في حالة الفشل
- حفظ `sent_at` timestamp

### 2. Filtering & Pagination
- Filtering حسب `target_type`
- Filtering حسب date range
- Pagination مع `limit` parameter

### 3. Data Payload
- يمكن إضافة `data` object للإشعار
- يتم حفظه في JSON format
- يمكن استخدامه في Flutter app

### 4. Transaction Safety
- جميع العمليات في database transaction
- في حالة فشل، يتم rollback

---

## أمثلة الاستخدام

### مثال 1: إرسال إشعار لمستخدم واحد
```bash
POST /api/v1/admin/notifications/send
{
  "title": "رسالة خاصة",
  "body": "لديك رسالة جديدة من الإدارة",
  "target_type": "user",
  "user_id": 5
}
```

### مثال 2: إرسال إشعار لكل المستخدمين
```bash
POST /api/v1/admin/notifications/send
{
  "title": "تحديث جديد",
  "body": "تم إطلاق ميزة جديدة في التطبيق",
  "target_type": "all_users",
  "data": {
    "type": "update",
    "version": "2.0.0"
  }
}
```

### مثال 3: عرض الإشعارات مع Filtering
```bash
GET /api/v1/admin/notifications?target_type=all_users&date_from=2026-01-01&limit=20
```

### مثال 4: عرض تفاصيل إشعار
```bash
GET /api/v1/admin/notifications/1
```

---

## Swagger Documentation

جميع الـ endpoints موثقة في Swagger UI:

**URL:** `http://127.0.0.1:8002/api/documentation`

**Tag:** `Notifications`

**Schemas:**
- `Notification` - Schema definition كامل

---

## Database Queries

### عرض إشعارات مع sender
```php
Notification::with('sender')->latest()->paginate(15);
```

### عرض إشعار مع recipients
```php
Notification::with(['sender', 'recipients.user'])->find($id);
```

### Filtering حسب target_type
```php
Notification::where('target_type', 'all_users')->get();
```

### Filtering حسب date range
```php
Notification::whereDate('created_at', '>=', $dateFrom)
    ->whereDate('created_at', '<=', $dateTo)
    ->get();
```

---

## Statistics

يمكنك الحصول على إحصائيات من جدول `notifications`:

```sql
-- إجمالي الإشعارات المرسلة
SELECT COUNT(*) FROM notifications;

-- عدد الإشعارات الناجحة
SELECT SUM(sent_count) FROM notifications;

-- عدد الإشعارات الفاشلة
SELECT SUM(total_count - sent_count) FROM notifications;

-- إشعارات حسب target_type
SELECT target_type, COUNT(*) as count 
FROM notifications 
GROUP BY target_type;
```

---

## Error Handling

### 1. User/Driver Not Found
```json
{
  "success": false,
  "message": "User not found"
}
```

### 2. No FCM Token
```json
{
  "success": false,
  "message": "User does not have an FCM token"
}
```

### 3. Validation Error
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": {
    "title": ["The title field is required."],
    "target_type": ["The target type must be one of: user, driver, all_users, all_drivers."]
  }
}
```

---

## Testing

### 1. Test Send Notification
```bash
curl -X POST http://127.0.0.1:8002/api/v1/admin/notifications/send \
  -H "Authorization: Bearer {admin_token}" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Test",
    "body": "Test notification",
    "target_type": "all_users"
  }'
```

### 2. Test List Notifications
```bash
curl -X GET http://127.0.0.1:8002/api/v1/admin/notifications \
  -H "Authorization: Bearer {admin_token}"
```

### 3. Test Show Notification
```bash
curl -X GET http://127.0.0.1:8002/api/v1/admin/notifications/1 \
  -H "Authorization: Bearer {admin_token}"
```

---

## الملفات المهمة

### Controllers
- `app/Http/Controllers/Notification/NotificationController.php`

### Models
- `app/Models/Notification.php`
- `app/Models/NotificationRecipient.php`

### Resources
- `app/Http/Resources/Notification/NotificationResource.php`
- `app/Http/Resources/Notification/NotificationCollection.php`

### Requests
- `app/Http/Requests/Notification/SendNotificationRequest.php`

### Migrations
- `database/migrations/2026_01_02_204515_create_notifications_table.php`

### Services
- `app/Services/Notification/FcmService.php`

---

## ملاحظات مهمة

1. **Authorization:** جميع endpoints (ما عدا test) تتطلب SuperAdmin
2. **Rate Limiting:** جميع endpoints محمية بـ rate limiting (60 requests/minute)
3. **Transaction Safety:** جميع العمليات في database transaction
4. **Error Tracking:** يتم حفظ أخطاء الإرسال في `notification_recipients`
5. **FCM Token:** الإشعارات ترسل فقط للمستخدمين الذين لديهم `fcm_token`

---

## Dashboard Integration

### 1. صفحة Notifications List
- عرض قائمة paginated من الإشعارات
- Filtering حسب target_type و date range
- عرض sent_count و total_count
- رابط لعرض التفاصيل

### 2. صفحة Send Notification
- Form لإرسال إشعار جديد
- اختيار target_type
- اختيار user/driver (عند الحاجة)
- إدخال title و body
- إضافة data payload (اختياري)

### 3. صفحة Notification Details
- عرض تفاصيل الإشعار
- عرض قائمة recipients
- عرض حالة الإرسال لكل recipient
- عرض error messages إن وجدت

---

**Last Updated:** 2026-01-02  
**Status:** ✅ Complete and Ready for Dashboard Integration





