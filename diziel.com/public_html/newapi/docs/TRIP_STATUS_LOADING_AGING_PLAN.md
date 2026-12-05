# خطة تغيير حالة الرحلات: started → Loading → Aging → completed

## 1. المسار الجديد للحالات

```
الحالي:  pending → accepted → started → completed
الجديد:  pending → accepted → started → loading → aging → completed
```

| الحالة | الوصف | الصور المطلوبة |
|--------|-------|----------------|
| **started** | السائق بدأ الرحلة (وصل موقع التحميل) | - |
| **loading** | مرحلة التحميل | `policy_before` (قبل التحميل) |
| **aging** | مرحلة النقل/التسليم | `policy_after` (بعد التوقيع) |
| **completed** | انتهت الرحلة | يتطلب وجود `policy_after` |

---

## 2. منطق الصور

| الحالة | الصور المسموح رفعها | الانتقال للتالية |
|--------|---------------------|-------------------|
| **loading** | `policy_before` (إجباري) | عند رفع `policy_before` → aging |
| **aging** | `policy_after` (إجباري) | عند رفع `policy_after` → يمكن complete |
| **completed** | - | لا يمكن complete بدون `policy_after` |

**الضوابط:**
- `policy_before`: يُرفع فقط عندما تكون الحالة **loading**
- `policy_after`: يُرفع فقط عندما تكون الحالة **aging**
- لا يمكن **complete** إلا بعد رفع `policy_after`

---

## 3. التعديلات المطلوبة

### 3.1 Trip Status Enum
- إضافة: `Loading = 'loading'`, `Aging = 'aging'`

### 3.2 TripSegment Status Enum (للشحن المقسم)
- إضافة: `Loading = 'loading'`, `Aging = 'aging'`

### 3.3 Trip Model
- `isLoading()`, `isAging()` methods
- `canMoveToLoading()`, `canMoveToAging()` 
- `moveToLoading()`, `moveToAging()`
- `hasPolicyBefore()`, `hasPolicyAfter()` (أو استخدام `hasMandatoryPolicyPhotos` بعد التعديل)
- `canBeCompleted()`: يتطلب `status = aging` + وجود `policy_after`
- تعديل `canBeCancelled()` ليشمل loading و aging

### 3.4 TripPhotoController / Store Request
- **policy_before**: يُرفع فقط إذا `status = loading` (للـ single) أو segment.status = loading (للـ split)
- **policy_after**: يُرفع فقط إذا `status = aging` (للـ single) أو segment.status = aging (للـ split)

### 3.5 TripService
- تعديل `start()`: accepted → started
- إضافة `moveToLoading()`: started → loading
- إضافة `moveToAging()`: loading → aging (يتطلب وجود policy_before)
- تعديل `complete()`: aging → completed (يتطلب وجود policy_after)

### 3.6 Endpoints جديدة
| Method | Endpoint | الوصف |
|--------|----------|-------|
| POST | `/trips/{trip}/move-to-loading` | started → loading |
| POST | `/trips/{trip}/move-to-aging` | loading → aging (يتطلب policy_before) |
| POST | `/trips/{trip}/complete` | aging → completed (يتطلب policy_after) |

### 3.7 Split Trips (Segments)
- نفس المسار: segment started → loading → aging → completed
- endpoints: `/trips/{trip}/segments/{segment}/move-to-loading`, `move-to-aging`, `complete`
- كل segment له صوره: policy_before و policy_after (قد نحتاج `trip_photo.segment_id` أو ربط الصور بالـ segment)

---

## 4. سؤال للتحديد: ربط الصور بالـ Segment

للشحن المقسم: كل segment له سائق مختلف. هل:
- **أ)** الصور تُربط بالـ Trip ككل (مثلاً أول سائق يرفع policy_before للرحلة)؟
- **ب)** كل segment له صوره (policy_before, policy_after) من سائقه؟

إذا كان (ب) فنحتاج إضافة `segment_id` لجدول `trip_photos` أو جدول منفصل لصور الـ segments.

---

## 5. الملفات المتأثرة

| الملف | التعديل |
|-------|---------|
| `app/Enums/Trip/Status.php` | إضافة Loading, Aging |
| `app/Enums/TripSegment/Status.php` | إضافة Loading, Aging |
| `app/Models/Trip.php` | methods جديدة، تعديل complete/cancel |
| `app/Models/TripSegment.php` | methods للـ loading/aging |
| `app/Services/Trip/TripService.php` | moveToLoading, moveToAging، تعديل complete |
| `app/Http/Controllers/Trip/TripController.php` | endpoints جديدة |
| `app/Http/Controllers/Trip/TripPhotoController.php` | التحقق من الحالة قبل رفع الصور |
| `app/Http/Controllers/Trip/SegmentController.php` | moveToLoading, moveToAging للـ segments |
| `routes/api/v1/routes.php` | routes جديدة |
| `database/` | migration إذا أضفنا segment_id للصور |
