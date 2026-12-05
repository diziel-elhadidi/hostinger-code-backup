# توثيق ميزة صور البوليصة للرحلات

## نظرة عامة
تم إضافة ميزة تصوير البوليصة والصور الإضافية للرحلات. البوليصة إلزامية (policy_before و policy_after) ولا يمكن إتمام الرحلة بدونها.

## المتطلبات المنفذة

### 1. صور البوليصة الإلزامية:
- **policy_before**: صورة البوليصة قبل التحميل (إلزامية)
- **policy_after**: صورة البوليصة بعد التوقيع (إلزامية)

### 2. صور إضافية اختيارية:
- **additional_1** إلى **additional_6**: 6 صور إضافية اختيارية

## التغييرات المنفذة

### 1. قاعدة البيانات (Migration)
**الملف**: `database/migrations/2026_02_10_161155_create_trip_photos_table.php`

تم إنشاء جدول `trip_photos` يحتوي على:
- `id`: المعرف الفريد
- `trip_id`: معرف الرحلة (Foreign Key)
- `photo_type`: نوع الصورة (policy_before, policy_after, additional_1-6)
- `photo_path`: مسار الصورة في التخزين
- `description`: وصف اختياري
- `uploaded_at`: تاريخ الرفع
- `created_at`, `updated_at`: الطوابع الزمنية

### 2. النموذج (Model)
**الملف**: `app/Models/TripPhoto.php`

- تم إنشاء Model `TripPhoto` مع:
  - علاقة `trip()` مع جدول `trips`
  - Constants لأنواع الصور
  - Methods للتحقق من الأنواع الإلزامية

**الملف**: `app/Models/Trip.php`

تم إضافة العلاقات التالية:
- `photos()`: جميع صور الرحلة
- `policyPhotos()`: صور البوليصة فقط
- `additionalPhotos()`: الصور الإضافية فقط
- `hasMandatoryPolicyPhotos()`: التحقق من وجود جميع صور البوليصة الإلزامية

### 3. Controller
**الملف**: `app/Http/Controllers/Trip/TripPhotoController.php`

تم إنشاء Controller يحتوي على:

#### أ) رفع صورة (`store`)
- **Endpoint**: `POST /api/v1/trips/{trip}/photos`
- **Authorization**: فقط السواق المقبول للرحلة
- **Request**: 
  - `photo`: ملف الصورة (required, image, max 10MB)
  - `photo_type`: نوع الصورة (required)
  - `description`: وصف اختياري
- **Response**: بيانات الصورة المرفوعة

#### ب) عرض الصور (`index`)
- **Endpoint**: `GET /api/v1/trips/{trip}/photos`
- **Authorization**: صاحب الرحلة، السواق المقبول، أو Admin
- **Response**: قائمة بجميع صور الرحلة

#### ج) حذف صورة (`destroy`)
- **Endpoint**: `DELETE /api/v1/trips/{trip}/photos/{photo}`
- **Authorization**: فقط السواق المقبول للرحلة
- **Restriction**: لا يمكن حذف صور البوليصة الإلزامية

### 4. التحقق من الصور الإلزامية
**الملف**: `app/Http/Requests/Trip/CompleteTripRequest.php`

تم إضافة validation للتحقق من وجود صور البوليصة الإلزامية قبل إتمام الرحلة.

**الملف**: `app/Services/Trip/TripService.php`

تم تحديث method `complete()` للتحقق من وجود صور البوليصة قبل إتمام الرحلة.

### 5. عرض الصور في API Response
**الملف**: `app/Http/Resources/Trip/TripResource.php`

تم إضافة حقل `photos` في TripResource لعرض جميع صور الرحلة عند طلبها.

### 6. Routes
**الملف**: `routes/api/v1/routes.php`

تم إضافة Routes التالية:
```php
GET    /api/v1/trips/{trip}/photos        - عرض جميع الصور
POST   /api/v1/trips/{trip}/photos        - رفع صورة جديدة
DELETE /api/v1/trips/{trip}/photos/{photo} - حذف صورة
```

## سير العمل (Workflow)

### للسواق (Driver):

1. **قبل التحميل**:
   - السواق يصل لمكان التحميل
   - يستلم بوليصة التحميل
   - يرفع صورة البوليصة (`policy_before`) عبر API
   - الصورة تظهر في Dashboard للمراجعة

2. **بعد الوصول والتوقيع**:
   - السواق يصل للوجهة
   - يتم التوقيع على البوليصة
   - يرفع صورة البوليصة بعد التوقيع (`policy_after`) عبر API

3. **صور إضافية (اختيارية)**:
   - يمكن رفع حتى 6 صور إضافية (`additional_1` إلى `additional_6`)

4. **إتمام الرحلة**:
   - لا يمكن إتمام الرحلة إلا بعد رفع صور البوليصة الإلزامية (`policy_before` و `policy_after`)
   - النظام يتحقق تلقائياً من وجود الصور قبل السماح بإتمام الرحلة

### للعميل (User):
- يمكن للعميل رؤية جميع صور الرحلة في Dashboard
- الصور تظهر في تفاصيل الرحلة

## أمثلة على الاستخدام

### رفع صورة البوليصة قبل التحميل:
```bash
POST /api/v1/trips/1/photos
Content-Type: multipart/form-data

photo: [file]
photo_type: policy_before
description: "صورة البوليصة قبل التحميل"
```

### رفع صورة البوليصة بعد التوقيع:
```bash
POST /api/v1/trips/1/photos
Content-Type: multipart/form-data

photo: [file]
photo_type: policy_after
description: "صورة البوليصة بعد التوقيع"
```

### عرض جميع الصور:
```bash
GET /api/v1/trips/1/photos
```

### حذف صورة إضافية:
```bash
DELETE /api/v1/trips/1/photos/5
```

## ملاحظات للمطورين

### للـ Flutter Developer:
1. استخدم `multipart/form-data` لرفع الصور
2. أنواع الصور المتاحة:
   - `policy_before`: إلزامي قبل التحميل
   - `policy_after`: إلزامي بعد التوقيع
   - `additional_1` إلى `additional_6`: اختياري
3. التحقق من وجود صور البوليصة قبل السماح بإتمام الرحلة
4. عرض الصور في Dashboard للعميل والسواق

### للـ Frontend Developer:
1. عرض الصور في صفحة تفاصيل الرحلة
2. إظهار حالة الصور (مرفوعة/غير مرفوعة) للصور الإلزامية
3. منع إتمام الرحلة إذا لم تكن صور البوليصة مرفوعة
4. عرض الصور في Dashboard

## الأمان والصلاحيات
- فقط السواق المقبول للرحلة يمكنه رفع/حذف الصور
- صاحب الرحلة والسواق المقبول وAdmin يمكنهم عرض الصور
- لا يمكن حذف صور البوليصة الإلزامية

## التخزين
- الصور تُحفظ في: `storage/app/public/trips/{trip_id}/`
- اسم الملف: `{uuid}_{photo_type}.{extension}`
- الحد الأقصى لحجم الصورة: 10MB
- الصيغ المدعومة: JPEG, JPG, PNG

## الخطوات التالية
1. تشغيل Migration: `php artisan migrate`
2. إضافة رسائل الترجمة في ملفات اللغة
3. اختبار الـ APIs
4. تحديث واجهة المستخدم (Flutter/Frontend)
