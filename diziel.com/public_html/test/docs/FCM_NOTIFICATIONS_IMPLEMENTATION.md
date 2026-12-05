# FCM Notifications Implementation

## نظرة عامة

تم تنفيذ نظام الإشعارات (Notifications) بالكامل باستخدام Firebase Cloud Messaging (FCM) للمستخدمين والسائقين. النظام يتبع نفس الـ structure الموجود في التطبيق.

---

## المكونات الرئيسية

### 1. FCM Service
**الموقع:** `app/Services/Notification/FcmService.php`

**الوظائف:**
- `sendToUser(User $user, string $title, string $body, array $data)`: إرسال إشعار لمستخدم واحد
- `sendToUsers(array $users, string $title, string $body, array $data)`: إرسال إشعار لعدة مستخدمين
- `sendToToken(string $token, string $title, string $body, array $data)`: إرسال إشعار لـ token محدد

**المميزات:**
- معالجة الأخطاء تلقائياً
- حذف الـ tokens غير صالحة تلقائياً
- Logging للأخطاء

---

### 2. Database Migration
**الملف:** `database/migrations/2026_01_02_194153_add_fcm_token_to_users_table.php`

**التغييرات:**
- إضافة عمود `fcm_token` (nullable, text) في جدول `users`

---

### 3. SendTripNotifications Listener
**الموقع:** `app/Listeners/Trip/SendTripNotifications.php`

**الأحداث المدعومة:**
- `TripCreated`: إشعار السائقين المتاحين + صاحب الرحلة
- `TripAccepted`: إشعار صاحب الرحلة + السائق
- `TripStarted`: إشعار صاحب الرحلة + السائق
- `TripCompleted`: إشعار صاحب الرحلة + السائق
- `TripCancelled`: إشعار صاحب الرحلة + السائق (إن وجد)
- `TripOfferCreated`: إشعار صاحب الرحلة

**المميزات:**
- Queued (يعمل في الخلفية)
- دعم الترجمة (ar/en)
- إرسال إشعارات مخصصة حسب نوع المستخدم

---

### 4. API Endpoints

#### Update FCM Token (User)
**Endpoint:** `POST /api/v1/auth/fcm-token`

**Headers:**
```
Authorization: Bearer {token}
Content-Type: application/json
```

**Request:**
```json
{
  "fcm_token": "dXJhX2V4YW1wbGU6QWJjZGVmZ2hpams..."
}
```

**Response:**
```json
{
  "success": true,
  "message": "FCM token updated successfully"
}
```

#### Update FCM Token (Driver)
**Endpoint:** `POST /api/v1/driver/fcm-token`

**Headers:**
```
Authorization: Bearer {token}
Content-Type: application/json
```

**Request:**
```json
{
  "fcm_token": "dXJhX2V4YW1wbGU6QWJjZGVmZ2hpams..."
}
```

**Response:**
```json
{
  "success": true,
  "message": "FCM token updated successfully"
}
```

---

## الإعدادات المطلوبة

### 1. Firebase Configuration

في ملف `.env`:
```env
FIREBASE_PROJECT_ID=your-project-id
FIREBASE_CREDENTIALS=/path/to/firebase-credentials.json
```

أو:
```env
GOOGLE_APPLICATION_CREDENTIALS=/path/to/firebase-credentials.json
```

### 2. Firebase Credentials File

1. اذهب إلى [Firebase Console](https://console.firebase.google.com/)
2. اختر مشروعك
3. اذهب إلى Project Settings > Service Accounts
4. اضغط "Generate new private key"
5. احفظ الملف في مكان آمن في السيرفر
6. أضف المسار في `.env`

---

## أنواع الإشعارات

### 1. Trip Created
**المستلمون:** السائقون المتاحون + صاحب الرحلة

**للسائقين:**
- Title (ar): "رحلة جديدة متاحة"
- Title (en): "New Trip Available"
- Body: تفاصيل الرحلة (من - إلى)

**للمستخدم:**
- Title (ar): "تم إنشاء الرحلة بنجاح"
- Title (en): "Trip Created Successfully"
- Body: تأكيد إنشاء الرحلة

**Data Payload:**
```json
{
  "type": "trip_created",
  "trip_id": "123",
  "status": "pending",
  "pickup_address": "...",
  "destination_address": "..."
}
```

---

### 2. Trip Accepted
**المستلمون:** صاحب الرحلة + السائق

**للمستخدم:**
- Title (ar): "تم قبول رحلتك"
- Title (en): "Your Trip Was Accepted"
- Body: اسم السائق

**Data Payload:**
```json
{
  "type": "trip_accepted",
  "trip_id": "123",
  "offer_id": "456",
  "status": "accepted",
  "driver_id": "789"
}
```

---

### 3. Trip Started
**المستلمون:** صاحب الرحلة + السائق

**Title (ar):** "تم بدء الرحلة"
**Title (en):** "Trip Started"

**Data Payload:**
```json
{
  "type": "trip_started",
  "trip_id": "123",
  "status": "started",
  "pickup_address": "..."
}
```

---

### 4. Trip Completed
**المستلمون:** صاحب الرحلة + السائق

**Title (ar):** "تم إكمال الرحلة"
**Title (en):** "Trip Completed"

**Data Payload:**
```json
{
  "type": "trip_completed",
  "trip_id": "123",
  "status": "completed",
  "destination_address": "..."
}
```

---

### 5. Trip Cancelled
**المستلمون:** صاحب الرحلة + السائق (إن وجد)

**Title (ar):** "تم إلغاء الرحلة"
**Title (en):** "Trip Cancelled"

**Data Payload:**
```json
{
  "type": "trip_cancelled",
  "trip_id": "123",
  "status": "cancelled",
  "reason": "..."
}
```

---

### 6. Trip Offer Created
**المستلمون:** صاحب الرحلة

**Title (ar):** "عرض جديد على رحلتك"
**Title (en):** "New Offer on Your Trip"

**Data Payload:**
```json
{
  "type": "trip_offer_created",
  "trip_id": "123",
  "offer_id": "456",
  "driver_id": "789",
  "offered_price": "150.00"
}
```

---

## Flow للمبرمج Flutter

### 1. الحصول على FCM Token
```dart
import 'package:firebase_messaging/firebase_messaging.dart';

final FirebaseMessaging _firebaseMessaging = FirebaseMessaging.instance;

// Get token
String? token = await _firebaseMessaging.getToken();
```

### 2. إرسال Token للـ Backend
```dart
// After login/registration
await http.post(
  Uri.parse('http://127.0.0.1:8002/api/v1/auth/fcm-token'),
  headers: {
    'Authorization': 'Bearer $token',
    'Content-Type': 'application/json',
  },
  body: jsonEncode({
    'fcm_token': fcmToken,
  }),
);
```

### 3. معالجة الإشعارات
```dart
// Foreground notifications
FirebaseMessaging.onMessage.listen((RemoteMessage message) {
  print('Got a message whilst in the foreground!');
  print('Message data: ${message.data}');
  
  if (message.notification != null) {
    print('Message also contained a notification: ${message.notification}');
  }
});

// Background notifications
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  print("Handling a background message: ${message.messageId}");
}
```

### 4. معالجة Data Payload
```dart
void handleNotificationData(Map<String, dynamic> data) {
  String type = data['type'];
  String tripId = data['trip_id'];
  
  switch (type) {
    case 'trip_created':
      // Navigate to trip details
      break;
    case 'trip_accepted':
      // Update trip status
      break;
    // ... other cases
  }
}
```

---

## Testing

### 1. Test FCM Token Update
```bash
curl -X POST http://127.0.0.1:8002/api/v1/auth/fcm-token \
  -H "Authorization: Bearer {token}" \
  -H "Content-Type: application/json" \
  -d '{"fcm_token": "test-token"}'
```

### 2. Test Notification Sending
يمكنك استخدام Firebase Console لإرسال إشعار تجريبي:
1. اذهب إلى Firebase Console > Cloud Messaging
2. اضغط "Send test message"
3. أدخل FCM token
4. أرسل الإشعار

---

## Troubleshooting

### 1. الإشعارات لا تصل
- تحقق من FCM token في قاعدة البيانات
- تحقق من Firebase credentials
- تحقق من logs: `storage/logs/laravel.log`

### 2. Token غير صالح
- النظام يحذف الـ tokens غير صالحة تلقائياً
- يجب على المستخدم إعادة إرسال token جديد

### 3. الإشعارات لا تعمل في الخلفية
- تأكد من إعداد Firebase Messaging في Flutter
- تأكد من إعداد Background Handler

---

## ملاحظات مهمة

1. **Queue:** جميع الإشعارات تعمل في الخلفية (queued)
2. **Localization:** الإشعارات تدعم العربية والإنجليزية تلقائياً
3. **Error Handling:** الأخطاء يتم تسجيلها في logs
4. **Token Management:** الـ tokens غير صالحة يتم حذفها تلقائياً
5. **Rate Limiting:** Endpoints محمية بـ rate limiting

---

## الملفات المعدلة/المضافة

### ملفات جديدة:
- `app/Services/Notification/FcmService.php`
- `app/Notifications/Trip/*.php` (6 ملفات)
- `app/Http/Requests/Auth/UpdateFcmTokenRequest.php`
- `database/migrations/2026_01_02_194153_add_fcm_token_to_users_table.php`
- `config/firebase.php` (من Firebase package)

### ملفات معدلة:
- `app/Models/User.php` - إضافة `fcm_token` في `$fillable`
- `app/Listeners/Trip/SendTripNotifications.php` - تنفيذ كامل
- `app/Http/Controllers/Auth/AuthController.php` - إضافة `updateFcmToken`
- `app/Http/Controllers/Driver/AuthController.php` - إضافة `updateFcmToken`
- `routes/api/v1/routes.php` - إضافة routes جديدة

---

## الخطوات التالية

1. **إعداد Firebase:**
   - إنشاء Firebase project
   - تحميل credentials file
   - إضافة في `.env`

2. **اختبار النظام:**
   - تحديث FCM token
   - إنشاء رحلة ومراقبة الإشعارات
   - اختبار جميع الأحداث

3. **تحسينات مستقبلية:**
   - إضافة إشعارات للأحداث الأخرى (payments, ratings, etc.)
   - إضافة إشعارات مجمعة (batch notifications)
   - إضافة إشعارات مجدولة (scheduled notifications)

---

**Last Updated:** 2026-01-02  
**Status:** ✅ Complete and Ready for Testing





