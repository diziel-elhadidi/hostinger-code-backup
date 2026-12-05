# توثيق APIs المركبات للسائقين بعد التحديث

## نظرة عامة

تم تحديث جميع APIs المركبات الخاصة بالسائقين لتدعم البنية الجديدة للمركبات التي تتكون من:
- **معلومات أساسية** (Basic Vehicle Information): تطبق على المركبة كلها
  - `driver_id`: رقم السائق
  - `make`: الشركة المصنعة
  - `color`: اللون
  - `vehicle_type_id`: نوع المركبة
  - `is_primary`: هل هي المركبة الأساسية
  - `status`: حالة المركبة
  - `verification_status`: حالة التحقق

- **رأس المركبة (Head)**: معلومات الرأس
- **مقطورة (Trailer)**: معلومات المقطورة (إن وجدت)

---

## 📋 APIs المحدثة

### 1. `POST /api/v1/vehicles` - تسجيل/إضافة مركبة جديدة (للسائقين)

**الوصف:** يسمح للسائقين بتسجيل مركبة جديدة. يدعم إضافة مركبة عادية أو مركبة مركبة (Head + Trailer).

**المعاملات:**
- يجب أن يكون المستخدم مسجل دخول (authenticated)
- السائقون يمكنهم فقط إضافة مركبات لأنفسهم
- SuperAdmin يمكنه إضافة مركبات لأي سائق

**الطلب (Request Body):**

#### للمركبات المركبة (Head + Trailer):
```json
{
  "driver_id": 1,
  "make": "Mercedes-Benz",
  "color": "أبيض",
  "vehicle_type_id": 5,
  "head": {
    "model": "Actros 1845",
    "year": 2024,
    "license_plate": "ABC-1234",
    "chassis_number": "CH123456789",
    "engine_number": "OM471LA.6-123456",
    "number_of_axles": 3,
    "max_load": 25.5,
    "length": 6.5,
    "photos": {
      "license_front": "file",
      "license_back": "file"
    }
  },
  "trailer": {
    "model": "Cargobull 24T",
    "year": 2024,
    "license_plate": "XYZ-5678",
    "chassis_number": "CB987654321",
    "number_of_axles": 3,
    "max_load": 30.0,
    "length": 13.5,
    "photos": {
      "license_front": "file",
      "license_back": "file"
    }
  },
  "photos": {
    "four_sides": ["file1", "file2", "file3", "file4"]
  }
}
```

**ملاحظة:** يجب إرسال الصور كـ FormData (multipart/form-data) وليس JSON.

**الاستجابة:**
```json
{
  "success": true,
  "message": "Vehicle created successfully",
  "data": {
    "head": {
      "id": 47,
      "model": "Actros 1845",
      ...
    },
    "trailer": {
      "id": 48,
      "model": "Cargobull 24T",
      ...
    }
  }
}
```

**أخطاء محتملة:**
- `401`: غير مسجل دخول
- `403`: السائق يحاول إضافة مركبة لسائق آخر
- `422`: خطأ في التحقق من البيانات (validation error)

---

### 2. `GET /api/v1/drivers/{driver}/vehicles` - عرض مركبات سائق معين

**الوصف:** يعرض جميع مركبات سائق معين. المركبات من نوع Head+Trailer تُعرض كوحدة واحدة (composite).

**المعاملات:**
- `driver` (path): رقم السائق (مطلوب)

**الاستجابة:**

#### للمركبات المركبة (Head + Trailer):
```json
{
  "success": true,
  "message": "Vehicles retrieved successfully",
  "data": [
    {
      "driver_id": 1,
      "make": "Mercedes-Benz",
      "color": "أبيض",
      "vehicle_type_id": 5,
      "vehicle_type": {
        "id": 5,
        "name": "Heavy Transport",
        "name_ar": "نقل ثقيل"
      },
      "is_primary": true,
      "status": "active",
      "verification_status": "verified",
      "head": {
        "id": 47,
        "model": "Actros 1845",
        "year": 2024,
        "license_plate": "ABC-1234",
        "vin": "WDB9632131A123456",
        "chassis_number": "CH123456789",
        "engine_number": "OM471LA.6-123456",
        "part_type": "head",
        "number_of_axles": 3,
        "max_load": 25.5,
        "length": 6.5,
        "fuel_type": "Diesel",
        "transmission": "automatic",
        "photos": {
          "license_front": "https://example.com/photos/head-license-front.jpg",
          "license_back": "https://example.com/photos/head-license-back.jpg"
        },
        "features": ["GPS", "Bluetooth"],
        "notes": "Head vehicle in excellent condition",
        "created_at": "2024-01-15T10:30:00Z",
        "updated_at": "2024-01-20T14:20:00Z"
      },
      "trailer": {
        "id": 48,
        "model": "Cargobull 24T",
        "year": 2024,
        "license_plate": "XYZ-5678",
        "chassis_number": "CB987654321",
        "engine_number": null,
        "part_type": "trailer",
        "number_of_axles": 3,
        "max_load": 30.0,
        "length": 13.5,
        "photos": {
          "license_front": "https://example.com/photos/trailer-license-front.jpg",
          "license_back": "https://example.com/photos/trailer-license-back.jpg"
        },
        "features": ["GPS Tracker"],
        "notes": "Trailer vehicle in excellent condition",
        "created_at": "2024-01-15T10:30:00Z",
        "updated_at": "2024-01-20T14:20:00Z"
      }
    }
  ]
}
```

#### للمركبات العادية (Regular):
```json
{
  "success": true,
  "message": "Vehicles retrieved successfully",
  "data": [
    {
      "id": 50,
      "driver_id": 1,
      "make": "Toyota",
      "model": "Camry",
      "year": 2020,
      "color": "أزرق",
      "license_plate": "DEF-9012",
      "part_type": "regular",
      "vehicle_type_id": 1,
      "is_primary": false,
      "status": "active",
      "verification_status": "verified",
      "photos": {...},
      "created_at": "2024-01-10T08:00:00Z",
      "updated_at": "2024-01-15T12:00:00Z"
    }
  ]
}
```

**ملاحظات:**
- المركبات من نوع Head+Trailer تُعرض كوحدة واحدة مع معلومات الرأس والمقطورة
- المركبات العادية تُعرض بشكل طبيعي
- المقطورات (Trailers) لا تظهر منفصلة، بل فقط مع رأسها

---

### 3. `GET /api/v1/vehicles/{vehicle}` - عرض مركبة واحدة

**الوصف:** يعرض معلومات مركبة واحدة. إذا كانت المركبة من نوع Head ولها مقطورة، تُعرض بالتنسيق المركب.

**المعاملات:**
- `vehicle` (path): رقم المركبة (مطلوب)

**الاستجابة:**

#### إذا كانت المركبة Head مع Trailer:
```json
{
  "success": true,
  "message": "Vehicle retrieved successfully",
  "data": {
    "driver_id": 1,
    "make": "Mercedes-Benz",
    "color": "أبيض",
    "vehicle_type_id": 5,
    "vehicle_type": {
      "id": 5,
      "name": "Heavy Transport",
      "name_ar": "نقل ثقيل"
    },
    "is_primary": true,
    "status": "active",
    "verification_status": "verified",
    "head": {
      "id": 47,
      "model": "Actros 1845",
      "year": 2024,
      "license_plate": "ABC-1234",
      "chassis_number": "CH123456789",
      "engine_number": "OM471LA.6-123456",
      "part_type": "head",
      "number_of_axles": 3,
      "max_load": 25.5,
      "length": 6.5,
      "photos": {...},
      "features": [...],
      "notes": "...",
      "created_at": "2024-01-15T10:30:00Z",
      "updated_at": "2024-01-20T14:20:00Z"
    },
    "trailer": {
      "id": 48,
      "model": "Cargobull 24T",
      "year": 2024,
      "license_plate": "XYZ-5678",
      "chassis_number": "CB987654321",
      "engine_number": null,
      "part_type": "trailer",
      "number_of_axles": 3,
      "max_load": 30.0,
      "length": 13.5,
      "photos": {...},
      "features": [...],
      "notes": "...",
      "created_at": "2024-01-15T10:30:00Z",
      "updated_at": "2024-01-20T14:20:00Z"
    }
  }
}
```

#### إذا كانت المركبة عادية أو Head بدون Trailer:
```json
{
  "success": true,
  "message": "Vehicle retrieved successfully",
  "data": {
    "id": 50,
    "driver_id": 1,
    "make": "Toyota",
    "model": "Camry",
    "year": 2020,
    "color": "أزرق",
    "license_plate": "DEF-9012",
    "part_type": "regular",
    "vehicle_type_id": 1,
    "is_primary": false,
    "status": "active",
    "verification_status": "verified",
    "photos": {...},
    "created_at": "2024-01-10T08:00:00Z",
    "updated_at": "2024-01-15T12:00:00Z"
  }
}
```

**ملاحظات:**
- إذا كانت المركبة Head ولها Trailer، تُعرض بالتنسيق المركب
- إذا كانت المركبة عادية أو Head بدون Trailer، تُعرض بالتنسيق العادي

---

### 4. `GET /api/v1/vehicles` - عرض جميع المركبات

**الوصف:** يعرض جميع المركبات في النظام مع دعم التصفية.

**المعاملات (Query Parameters):**
- `page`: رقم الصفحة (افتراضي: 1)
- `per_page`: عدد العناصر في الصفحة (افتراضي: 15)
- `driver_id`: تصفية حسب رقم السائق
- `status`: تصفية حسب الحالة (active, inactive, maintenance, suspended)
- `verification_status`: تصفية حسب حالة التحقق (pending, verified, rejected)
- `vehicle_type_id`: تصفية حسب نوع المركبة
- `part_type`: تصفية حسب نوع الجزء (regular, head, trailer)
- `make`: تصفية حسب الشركة المصنعة (بحث جزئي)
- `model`: تصفية حسب الموديل (بحث جزئي)
- `license_plate`: تصفية حسب رقم اللوحة (بحث جزئي)

**الاستجابة:**
تُرجع المركبات بالتنسيق العادي (VehicleResource) مع إمكانية تحميل العلاقات (head, trailers).

**مثال:**
```json
{
  "success": true,
  "message": "Vehicles retrieved successfully",
  "data": {
    "data": [
      {
        "id": 47,
        "driver_id": 1,
        "make": "Mercedes-Benz",
        "model": "Actros 1845",
        "part_type": "head",
        "head_id": null,
        "trailers": [
          {
            "id": 48,
            "license_plate": "XYZ-5678",
            "make": "Schmitz",
            "model": "Cargobull",
            "part_type": "trailer"
          }
        ],
        ...
      }
    ],
    "current_page": 1,
    "per_page": 15,
    "total": 50,
    "last_page": 4
  }
}
```

---

### 5. `GET /api/v1/vehicles/composite` - عرض المركبات المركبة

**الوصف:** يعرض المركبات كوحدات مركبة (Head+Trailer كوحدة واحدة). يعرض فقط الرؤوس والمركبات العادية، مع تحميل المقطورات كعلاقات.

**المعاملات:**
- `page`: رقم الصفحة
- `per_page`: عدد العناصر في الصفحة

**الاستجابة:**
تُرجع المركبات مع المقطورات كعلاقات محملة.

---

### 6. `GET /api/v1/vehicles/composite/{vehicle}` - عرض مركبة مركبة واحدة

**الوصف:** يعرض مركبة واحدة بالتنسيق المركب (Head + Trailer). يعمل فقط مع المركبات من نوع Head التي لها Trailer.

**المعاملات:**
- `vehicle` (path): رقم المركبة Head (مطلوب)

**الاستجابة:**
```json
{
  "success": true,
  "message": "Vehicle retrieved successfully",
  "data": {
    "head": {
      "id": 47,
      "model": "Actros 1845",
      ...
    },
    "trailer": {
      "id": 48,
      "model": "Cargobull 24T",
      ...
    }
  }
}
```

**أخطاء محتملة:**
- `400`: المركبة ليست Head أو ليس لها Trailer
- `404`: المركبة غير موجودة

---

## 🔄 التغييرات الرئيسية

### قبل التحديث:
- كانت المركبات تُعرض بشكل منفصل (Head و Trailer كسجلات منفصلة)
- APIs السائقين كانت تعرض جميع المركبات بدون تجميع

### بعد التحديث:
- المركبات المركبة (Head+Trailer) تُعرض كوحدة واحدة
- المعلومات الأساسية (driver_id, make, color, vehicle_type_id) في المستوى العلوي
- معلومات Head و Trailer في كائنات منفصلة داخل الاستجابة
- المركبات العادية تُعرض بشكل طبيعي

---

## 📝 ملاحظات مهمة

1. **التنسيق المركب:** يُستخدم فقط للمركبات من نوع Head التي لها Trailer
2. **المركبات العادية:** تُعرض بالتنسيق العادي (VehicleResource)
3. **المقطورات:** لا تظهر منفصلة في قوائم المركبات، بل فقط مع رأسها
4. **الصلاحيات:** السائقون يمكنهم فقط عرض مركباتهم الخاصة (يتم التحقق في FormRequest)

---

## 🔍 أمثلة الاستخدام

### مثال 1: تسجيل مركبة جديدة (Head + Trailer)
```bash
POST /api/v1/vehicles
Authorization: Bearer {token}
Content-Type: multipart/form-data

FormData:
- driver_id: 1
- make: Mercedes-Benz
- color: أبيض
- vehicle_type_id: 5
- head[model]: Actros 1845
- head[year]: 2024
- head[license_plate]: ABC-1234
- head[chassis_number]: CH123456789
- head[engine_number]: OM471LA.6-123456
- head[number_of_axles]: 3
- head[max_load]: 25.5
- head[length]: 6.5
- head[photos][license_front]: [file]
- head[photos][license_back]: [file]
- trailer[model]: Cargobull 24T
- trailer[year]: 2024
- trailer[license_plate]: XYZ-5678
- trailer[chassis_number]: CB987654321
- trailer[number_of_axles]: 3
- trailer[max_load]: 30.0
- trailer[length]: 13.5
- trailer[photos][license_front]: [file]
- trailer[photos][license_back]: [file]
- photos[four_sides][0]: [file]
- photos[four_sides][1]: [file]
- photos[four_sides][2]: [file]
- photos[four_sides][3]: [file]
```

### مثال 2: عرض مركبات سائق
```bash
GET /api/v1/drivers/1/vehicles
Authorization: Bearer {token}
```

### مثال 3: عرض مركبة واحدة (Head مع Trailer)
```bash
GET /api/v1/vehicles/47
Authorization: Bearer {token}
```

### مثال 4: عرض مركبة واحدة (عادية)
```bash
GET /api/v1/vehicles/50
Authorization: Bearer {token}
```

---

## ✅ الخلاصة

تم تحديث جميع APIs المركبات الخاصة بالسائقين لدعم البنية الجديدة:
- ✅ `POST /api/v1/vehicles` - يسمح للسائقين بتسجيل مركبات جديدة (عادية أو مركبة)
- ✅ `GET /api/v1/drivers/{driver}/vehicles` - يعرض المركبات بالتنسيق المركب
- ✅ `GET /api/v1/vehicles/{vehicle}` - يعرض المركبة بالتنسيق المركب إذا كانت Head+Trailer
- ✅ جميع APIs الأخرى تعمل بشكل طبيعي مع البنية الجديدة

البنية الجديدة تجعل من السهل على التطبيق التعامل مع المركبات المركبة كوحدة واحدة مع الحفاظ على المعلومات التفصيلية للرأس والمقطورة.
