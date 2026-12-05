# Heavy Transport Vehicles API Documentation

## نظرة عامة (Overview)

تم تحديث نظام المركبات لدعم مركبات النقل الثقيل التي تتكون من قطعتين:
- **الرأس (Head)**: الجزء الأمامي الذي يحتوي على المحرك
- **المقطورة (Trailer)**: الجزء الخلفي الذي يُربط بالرأس

This document describes the API for managing heavy transport vehicles that consist of two parts:
- **Head**: The front part containing the engine
- **Trailer**: The rear part attached to the head

## أنواع المركبات (Vehicle Part Types)

هناك ثلاثة أنواع من المركبات:
1. **regular**: مركبة عادية (السلوك الافتراضي)
2. **head**: رأس مركبة النقل الثقيل
3. **trailer**: مقطورة مرتبطة برأس

There are three types of vehicles:
1. **regular**: Regular vehicle (default behavior)
2. **head**: Heavy transport vehicle head
3. **trailer**: Trailer attached to a head

## الحقول المطلوبة (Required Fields)

### الرأس (Head) - الحقول المطلوبة:

```json
{
  "driver_id": 1,
  "make": "Mercedes-Benz",
  "model": "Actros",
  "year": 2023,
  "license_plate": "ABC-1234",
  "vehicle_type_id": 5,
  "part_type": "head",
  "chassis_number": "CH123456789",
  "engine_number": "ENG987654321",
  "number_of_axles": 3,
  "max_load": 25.5,
  "length": 6.5,
  "photos": {
    "license_front": "https://example.com/license-front.jpg",
    "license_back": "https://example.com/license-back.jpg",
    "four_sides": [
      "https://example.com/front.jpg",
      "https://example.com/back.jpg",
      "https://example.com/left.jpg",
      "https://example.com/right.jpg"
    ]
  }
}
```

### المقطورة (Trailer) - الحقول المطلوبة:

```json
{
  "driver_id": 1,
  "make": "Schmitz",
  "model": "Cargobull",
  "year": 2023,
  "license_plate": "XYZ-5678",
  "vehicle_type_id": 5,
  "part_type": "trailer",
  "head_id": 123,
  "chassis_number": "CH987654321",
  "number_of_axles": 3,
  "max_load": 30.0,
  "length": 13.5,
  "photos": {
    "license_front": "https://example.com/trailer-license-front.jpg",
    "license_back": "https://example.com/trailer-license-back.jpg",
    "four_sides": [
      "https://example.com/trailer-front.jpg",
      "https://example.com/trailer-back.jpg",
      "https://example.com/trailer-left.jpg",
      "https://example.com/trailer-right.jpg"
    ]
  }
}
```

**ملاحظة مهمة (Important Notes):**
- المقطورة **لا تحتوي** على `engine_number`
- المقطورة **يجب** أن تحتوي على `head_id` يشير إلى رأس موجود
- الرأس والمقطورة **يجب** أن يكونا لنفس السائق (`driver_id`)
- المقطورة يمكن أن تكون بدون `four_sides` صور (optional)

**Important Notes:**
- Trailers **do not** have `engine_number`
- Trailers **must** have `head_id` pointing to an existing head
- Head and trailer **must** belong to the same driver (`driver_id`)
- Trailers can omit `four_sides` photos (optional)

## API Endpoints

### 1. إنشاء رأس (Create Head)

**POST** `/api/v1/vehicles`

**Request Body:**
```json
{
  "driver_id": 1,
  "make": "Mercedes-Benz",
  "model": "Actros",
  "year": 2023,
  "license_plate": "ABC-1234",
  "vehicle_type_id": 5,
  "part_type": "head",
  "chassis_number": "CH123456789",
  "engine_number": "ENG987654321",
  "number_of_axles": 3,
  "max_load": 25.5,
  "length": 6.5,
  "photos": {
    "license_front": "https://example.com/license-front.jpg",
    "license_back": "https://example.com/license-back.jpg",
    "four_sides": [
      "https://example.com/front.jpg",
      "https://example.com/back.jpg",
      "https://example.com/left.jpg",
      "https://example.com/right.jpg"
    ]
  }
}
```

**Response:**
```json
{
  "success": true,
  "message": "Vehicle created successfully",
  "data": {
    "id": 123,
    "driver_id": 1,
    "make": "Mercedes-Benz",
    "model": "Actros",
    "year": 2023,
    "license_plate": "ABC-1234",
    "part_type": "head",
    "chassis_number": "CH123456789",
    "engine_number": "ENG987654321",
    "number_of_axles": 3,
    "max_load": 25.5,
    "length": 6.5,
    "photos": {
      "license_front": "https://example.com/license-front.jpg",
      "license_back": "https://example.com/license-back.jpg",
      "four_sides": [...]
    },
    "trailers": []
  }
}
```

### 2. إنشاء مقطورة (Create Trailer)

**POST** `/api/v1/vehicles`

**Request Body:**
```json
{
  "driver_id": 1,
  "make": "Schmitz",
  "model": "Cargobull",
  "year": 2023,
  "license_plate": "XYZ-5678",
  "vehicle_type_id": 5,
  "part_type": "trailer",
  "head_id": 123,
  "chassis_number": "CH987654321",
  "number_of_axles": 3,
  "max_load": 30.0,
  "length": 13.5,
  "photos": {
    "license_front": "https://example.com/trailer-license-front.jpg",
    "license_back": "https://example.com/trailer-license-back.jpg"
  }
}
```

**Response:**
```json
{
  "success": true,
  "message": "Vehicle created successfully",
  "data": {
    "id": 124,
    "driver_id": 1,
    "head_id": 123,
    "make": "Schmitz",
    "model": "Cargobull",
    "year": 2023,
    "license_plate": "XYZ-5678",
    "part_type": "trailer",
    "chassis_number": "CH987654321",
    "engine_number": null,
    "number_of_axles": 3,
    "max_load": 30.0,
    "length": 13.5,
    "head": {
      "id": 123,
      "license_plate": "ABC-1234",
      "make": "Mercedes-Benz",
      "model": "Actros"
    },
    "photos": {
      "license_front": "https://example.com/trailer-license-front.jpg",
      "license_back": "https://example.com/trailer-license-back.jpg"
    }
  }
}
```

### 3. الحصول على رأس مع مقطوراتها (Get Head with Trailers)

**GET** `/api/v1/vehicles/{id}`

**Response:**
```json
{
  "success": true,
  "message": "Vehicle retrieved successfully",
  "data": {
    "id": 123,
    "driver_id": 1,
    "part_type": "head",
    "license_plate": "ABC-1234",
    "make": "Mercedes-Benz",
    "model": "Actros",
    "chassis_number": "CH123456789",
    "engine_number": "ENG987654321",
    "number_of_axles": 3,
    "max_load": 25.5,
    "length": 6.5,
    "trailers": [
      {
        "id": 124,
        "license_plate": "XYZ-5678",
        "make": "Schmitz",
        "model": "Cargobull",
        "chassis_number": "CH987654321",
        "number_of_axles": 3,
        "max_load": 30.0,
        "length": 13.5
      }
    ],
    "photos": {...}
  }
}
```

### 4. الحصول على مقطورة مع رأسها (Get Trailer with Head)

**GET** `/api/v1/vehicles/{id}`

**Response:**
```json
{
  "success": true,
  "message": "Vehicle retrieved successfully",
  "data": {
    "id": 124,
    "driver_id": 1,
    "head_id": 123,
    "part_type": "trailer",
    "license_plate": "XYZ-5678",
    "make": "Schmitz",
    "model": "Cargobull",
    "chassis_number": "CH987654321",
    "engine_number": null,
    "number_of_axles": 3,
    "max_load": 30.0,
    "length": 13.5,
    "head": {
      "id": 123,
      "license_plate": "ABC-1234",
      "make": "Mercedes-Benz",
      "model": "Actros"
    },
    "photos": {...}
  }
}
```

### 5. تحديث رأس (Update Head)

**PUT** `/api/v1/vehicles/{id}`

**Request Body:**
```json
{
  "max_load": 26.0,
  "number_of_axles": 4
}
```

### 6. تحديث مقطورة (Update Trailer)

**PUT** `/api/v1/vehicles/{id}`

**Request Body:**
```json
{
  "max_load": 31.0,
  "head_id": 123
}
```

**ملاحظة:** لا يمكن تحديث `engine_number` للمقطورة - سيتم رفضه تلقائياً.

**Note:** Cannot update `engine_number` for trailers - it will be automatically rejected.

### 7. الحصول على جميع المركبات (Get All Vehicles)

**GET** `/api/v1/vehicles`

يمكن تصفية المركبات حسب `part_type`:
- `?part_type=head` - فقط الرؤوس
- `?part_type=trailer` - فقط المقطورات
- `?part_type=regular` - فقط المركبات العادية

You can filter vehicles by `part_type`:
- `?part_type=head` - Only heads
- `?part_type=trailer` - Only trailers
- `?part_type=regular` - Only regular vehicles

## قواعد التحقق (Validation Rules)

### للرأس (Head):
- ✅ `engine_number` مطلوب
- ✅ `chassis_number` مطلوب
- ✅ `number_of_axles` مطلوب (2-10)
- ✅ `max_load` مطلوب (0-999999.99)
- ✅ `length` مطلوب (0-9999.99)
- ✅ `photos.license_front` مطلوب
- ✅ `photos.license_back` مطلوب
- ❌ `head_id` محظور

### For Head:
- ✅ `engine_number` required
- ✅ `chassis_number` required
- ✅ `number_of_axles` required (2-10)
- ✅ `max_load` required (0-999999.99)
- ✅ `length` required (0-9999.99)
- ✅ `photos.license_front` required
- ✅ `photos.license_back` required
- ❌ `head_id` prohibited

### للمقطورة (Trailer):
- ❌ `engine_number` محظور (لا يمكن للمقطورة أن تحتوي على رقم محرك)
- ✅ `chassis_number` مطلوب
- ✅ `number_of_axles` مطلوب (2-10)
- ✅ `max_load` مطلوب (0-999999.99)
- ✅ `length` مطلوب (0-9999.99)
- ✅ `head_id` مطلوب ويجب أن يشير إلى رأس موجود
- ✅ `photos.license_front` مطلوب
- ✅ `photos.license_back` مطلوب
- ⚠️ `photos.four_sides` اختياري

### For Trailer:
- ❌ `engine_number` prohibited (trailers cannot have engine number)
- ✅ `chassis_number` required
- ✅ `number_of_axles` required (2-10)
- ✅ `max_load` required (0-999999.99)
- ✅ `length` required (0-9999.99)
- ✅ `head_id` required and must point to an existing head
- ✅ `photos.license_front` required
- ✅ `photos.license_back` required
- ⚠️ `photos.four_sides` optional

## سيناريوهات الاستخدام (Usage Scenarios)

### السيناريو 1: إنشاء نظام نقل ثقيل كامل (Scenario 1: Create Complete Heavy Transport System)

1. **إنشاء الرأس أولاً:**
```http
POST /api/v1/vehicles
Content-Type: application/json

{
  "driver_id": 1,
  "part_type": "head",
  "make": "Mercedes-Benz",
  "model": "Actros",
  "year": 2023,
  "license_plate": "ABC-1234",
  "vehicle_type_id": 5,
  "chassis_number": "CH123456789",
  "engine_number": "ENG987654321",
  "number_of_axles": 3,
  "max_load": 25.5,
  "length": 6.5,
  "photos": {
    "license_front": "https://example.com/license-front.jpg",
    "license_back": "https://example.com/license-back.jpg"
  }
}
```

**احفظ `id` الرأس من الاستجابة** (Save head `id` from response)

2. **إنشاء المقطورة مرتبطة بالرأس:**
```http
POST /api/v1/vehicles
Content-Type: application/json

{
  "driver_id": 1,
  "part_type": "trailer",
  "head_id": 123,  // استخدام ID الرأس الذي تم إنشاؤه
  "make": "Schmitz",
  "model": "Cargobull",
  "year": 2023,
  "license_plate": "XYZ-5678",
  "vehicle_type_id": 5,
  "chassis_number": "CH987654321",
  "number_of_axles": 3,
  "max_load": 30.0,
  "length": 13.5,
  "photos": {
    "license_front": "https://example.com/trailer-license-front.jpg",
    "license_back": "https://example.com/trailer-license-back.jpg"
  }
}
```

### السيناريو 2: الحصول على معلومات كاملة (Scenario 2: Get Complete Information)

1. **الحصول على الرأس مع جميع مقطوراته:**
```http
GET /api/v1/vehicles/123
```

2. **الحصول على المقطورة مع رأسها:**
```http
GET /api/v1/vehicles/124
```

### السيناريو 3: ربط مقطورة برأس مختلف (Scenario 3: Attach Trailer to Different Head)

```http
PUT /api/v1/vehicles/124
Content-Type: application/json

{
  "head_id": 125  // رأس جديد
}
```

**ملاحظة:** يجب أن يكون الرأس الجديد لنفس السائق.

**Note:** New head must belong to the same driver.

## بنية الصور (Photos Structure)

الحقل `photos` يحتوي على:
- `license_front`: رابط صورة وجه الرخصة (مطلوب)
- `license_back`: رابط صورة ظهر الرخصة (مطلوب)
- `four_sides`: مصفوفة بصور الأربع جوانب (اختياري)
  - يمكن أن تحتوي على 4 صور: أمامية، خلفية، يسار، يمين

The `photos` field contains:
- `license_front`: Front license photo URL (required)
- `license_back`: Back license photo URL (required)
- `four_sides`: Array of four sides photos (optional)
  - Can contain 4 photos: front, back, left, right

```json
{
  "photos": {
    "license_front": "https://example.com/license-front.jpg",
    "license_back": "https://example.com/license-back.jpg",
    "four_sides": [
      "https://example.com/front.jpg",
      "https://example.com/back.jpg",
      "https://example.com/left.jpg",
      "https://example.com/right.jpg"
    ]
  }
}
```

## أخطاء شائعة (Common Errors)

### خطأ 1: محاولة إضافة engine_number للمقطورة
```json
{
  "error": "The engine number field is prohibited when part type is trailer."
}
```

### Error 1: Attempting to add engine_number to trailer
```json
{
  "error": "The engine number field is prohibited when part type is trailer."
}
```

### خطأ 2: head_id غير موجود أو ليس رأس
```json
{
  "error": "The selected head id must reference a head vehicle."
}
```

### Error 2: head_id does not exist or is not a head
```json
{
  "error": "The selected head id must reference a head vehicle."
}
```

### خطأ 3: الرأس والمقطورة لسائقين مختلفين
```json
{
  "error": "Head and trailer must belong to the same driver."
}
```

### Error 3: Head and trailer belong to different drivers
```json
{
  "error": "Head and trailer must belong to the same driver."
}
```

## ملاحظات مهمة للفرونت إند (Important Notes for Frontend)

1. **ترتيب الإنشاء:** يجب إنشاء الرأس أولاً قبل المقطورة
2. **الحقول المشروطة:** اعرض/أخفِ الحقول حسب `part_type`:
   - إذا `part_type === "head"`: اظهر `engine_number`، أخفي `head_id`
   - إذا `part_type === "trailer"`: أخفي `engine_number`، اظهر `head_id`
3. **التحقق:** تحقق من أن `head_id` يشير إلى رأس موجود قبل إرسال الطلب
4. **الصور:** تأكد من رفع صور الرخصة (وجه وظهر) قبل الإرسال

## Important Notes for Frontend

1. **Creation Order:** Must create head first before trailer
2. **Conditional Fields:** Show/hide fields based on `part_type`:
   - If `part_type === "head"`: Show `engine_number`, hide `head_id`
   - If `part_type === "trailer"`: Hide `engine_number`, show `head_id`
3. **Validation:** Verify that `head_id` points to an existing head before sending request
4. **Photos:** Ensure license photos (front and back) are uploaded before submission

## Migration

قبل استخدام النظام، يجب تشغيل migration:

```bash
php artisan migrate
```

Before using the system, you must run the migration:

```bash
php artisan migrate
```

## Summary

هذا النظام يدعم:
- ✅ مركبات عادية (regular)
- ✅ رؤوس النقل الثقيل (head) مع جميع الحقول المطلوبة
- ✅ مقطورات (trailer) مرتبطة برؤوس
- ✅ علاقة كاملة بين الرأس والمقطورة
- ✅ تحقق شامل من البيانات
- ✅ بنية صور منظمة

This system supports:
- ✅ Regular vehicles
- ✅ Heavy transport heads with all required fields
- ✅ Trailers attached to heads
- ✅ Complete relationship between head and trailer
- ✅ Comprehensive data validation
- ✅ Structured photos format

