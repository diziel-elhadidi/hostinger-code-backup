# Notification API Usage Guide

## نظرة عامة

تم إنشاء API endpoints لإرسال الإشعارات من Dashboard. يمكنك إرسال إشعارات ل:
- مستخدم واحد
- سائق واحد
- كل المستخدمين
- كل السائقين

---

## API Endpoints

### 1. إرسال إشعار (Send Notification)

**Endpoint:** `POST /api/v1/admin/notifications/send`

**Authorization:** SuperAdmin only

**Request Body:**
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
- `user` - إرسال لمستخدم واحد (يحتاج `user_id`)
- `driver` - إرسال لسائق واحد (يحتاج `driver_id`)
- `all_users` - إرسال لكل المستخدمين
- `all_drivers` - إرسال لكل السائقين

**Response:**
```json
{
  "success": true,
  "message": "Notification sent successfully",
  "data": {
    "sent_count": 5,
    "total_count": 5
  }
}
```

---

### 2. اختبار إشعار (Test Notification)

**Endpoint:** `POST /api/v1/admin/notifications/test`

**Authorization:** Authenticated user (any user)

**Description:** يرسل إشعار تجريبي للمستخدم الحالي (مفيد للاختبار)

**Request Body:**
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

## أمثلة الاستخدام

### مثال 1: إرسال إشعار لمستخدم واحد

```bash
curl -X POST http://127.0.0.1:8002/api/v1/admin/notifications/send \
  -H "Authorization: Bearer {admin_token}" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "إشعار مهم",
    "body": "لديك رسالة جديدة",
    "target_type": "user",
    "user_id": 1,
    "data": {
      "type": "message",
      "message_id": 123
    }
  }'
```

---

### مثال 2: إرسال إشعار لسائق واحد

```bash
curl -X POST http://127.0.0.1:8002/api/v1/admin/notifications/send \
  -H "Authorization: Bearer {admin_token}" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "رحلة جديدة",
    "body": "لديك رحلة جديدة متاحة",
    "target_type": "driver",
    "driver_id": 1
  }'
```

---

### مثال 3: إرسال إشعار لكل المستخدمين

```bash
curl -X POST http://127.0.0.1:8002/api/v1/admin/notifications/send \
  -H "Authorization: Bearer {admin_token}" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "تحديث جديد",
    "body": "تم إطلاق ميزة جديدة في التطبيق",
    "target_type": "all_users"
  }'
```

---

### مثال 4: إرسال إشعار لكل السائقين

```bash
curl -X POST http://127.0.0.1:8002/api/v1/admin/notifications/send \
  -H "Authorization: Bearer {admin_token}" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "إشعار للسائقين",
    "body": "يرجى تحديث معلوماتكم",
    "target_type": "all_drivers"
  }'
```

---

### مثال 5: اختبار إشعار

```bash
curl -X POST http://127.0.0.1:8002/api/v1/admin/notifications/test \
  -H "Authorization: Bearer {your_token}" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Test Notification",
    "body": "This is a test notification"
  }'
```

---

## Data Payload

يمكنك إضافة `data` object في الإشعار لتمرير معلومات إضافية:

```json
{
  "data": {
    "type": "trip_created",
    "trip_id": "123",
    "action": "open_trip_details",
    "screen": "TripDetails",
    "params": {
      "trip_id": 123
    }
  }
}
```

في Flutter، يمكنك معالجة هذه البيانات:

```dart
void handleNotificationData(Map<String, dynamic> data) {
  String type = data['type'];
  String tripId = data['trip_id'];
  
  switch (type) {
    case 'trip_created':
      // Navigate to trip details
      Navigator.pushNamed(context, '/trip-details', arguments: tripId);
      break;
    case 'message':
      // Open message screen
      break;
    // ... other cases
  }
}
```

---

## Error Responses

### 400 Bad Request
```json
{
  "success": false,
  "message": "User does not have an FCM token"
}
```

### 401 Unauthorized
```json
{
  "success": false,
  "message": "Unauthenticated"
}
```

### 403 Forbidden
```json
{
  "success": false,
  "message": "Forbidden - Only super admins can send notifications"
}
```

### 404 Not Found
```json
{
  "success": false,
  "message": "User not found"
}
```

### 422 Validation Error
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

## ملاحظات مهمة

1. **Authorization:** `/admin/notifications/send` يتطلب SuperAdmin فقط
2. **Test Endpoint:** `/admin/notifications/test` متاح لأي مستخدم مسجل دخول
3. **FCM Token:** الإشعارات ترسل فقط للمستخدمين الذين لديهم `fcm_token`
4. **Rate Limiting:** جميع الـ endpoints محمية بـ rate limiting (60 requests/minute)
5. **Logging:** جميع محاولات الإرسال يتم تسجيلها في logs

---

## Testing في Postman

### 1. إعداد Request
- Method: `POST`
- URL: `http://127.0.0.1:8002/api/v1/admin/notifications/send`
- Headers:
  - `Authorization: Bearer {token}`
  - `Content-Type: application/json`
- Body (raw JSON):
```json
{
  "title": "Test",
  "body": "Test notification",
  "target_type": "all_users"
}
```

### 2. اختبار Test Endpoint
- URL: `http://127.0.0.1:8002/api/v1/admin/notifications/test`
- نفس Headers
- Body:
```json
{
  "title": "Test",
  "body": "This is a test"
}
```

---

## Swagger Documentation

جميع الـ endpoints موثقة في Swagger UI:

**URL:** `http://127.0.0.1:8002/api/documentation`

**Tag:** `Notifications`

---

## Flow للاختبار

1. **تأكد من FCM Token:**
   - سجل دخول كمستخدم/سائق
   - أرسل FCM token عبر `/auth/fcm-token` أو `/driver/fcm-token`

2. **اختبار Test Endpoint:**
   - استخدم `/admin/notifications/test`
   - تحقق من وصول الإشعار

3. **اختبار Send Endpoint:**
   - سجل دخول كـ SuperAdmin
   - استخدم `/admin/notifications/send`
   - جرب جميع `target_type` options

---

**Last Updated:** 2026-01-02  
**Status:** ✅ Complete and Ready for Testing





