# دليل مفصل لـ Payload إضافة مركبة (Head + Trailer)

## 📋 جدول المحتويات
1. [نظرة عامة](#نظرة-عامة)
2. [الهيكل الكامل للـ Payload](#الهيكل-الكامل-للpayload)
3. [شرح مفصل لكل حقل](#شرح-مفصل-لكل-حقل)
4. [أمثلة كاملة](#أمثلة-كاملة)
5. [حالات خاصة](#حالات-خاصة)
6. [التحقق من البيانات](#التحقق-من-البيانات)
7. [الأخطاء الشائعة](#الأخطاء-الشائعة)
8. [الاستجابات](#الاستجابات)

---

## نظرة عامة

عند إضافة مركبة من نوع **Head + Trailer** (رأس + مقطورة)، يجب إرسال البيانات في صيغة **FormData** لأنها تحتوي على ملفات (صور).

### الهيكل العام:
```
Vehicle Level (تطبق على المركبة كلها)
├── driver_id
├── make
├── color
└── vehicle_type_id

Head Vehicle (الرأس)
├── model, year, license_plate
├── chassis_number, engine_number
├── number_of_axles, max_load, length
└── photos
    ├── license_front
    └── license_back

Trailer Vehicle (المقطورة)
├── model, year, license_plate
├── chassis_number
├── number_of_axles, max_load, length
└── photos
    ├── license_front
    └── license_back

Vehicle Level Photos (للمركبة كلها)
└── four_sides[0-3]
```

---

## الهيكل الكامل للـ Payload

### 1. FormData Structure (الصيغة الفعلية للإرسال)

```javascript
const formData = new FormData();

// ============================================
// VEHICLE LEVEL FIELDS
// ============================================
// هذه الحقول تطبق على المركبة كلها (الرأس والمقطورة)

formData.append("driver_id", "1");                    // رقم السائق (مطلوب)
formData.append("make", "Mercedes-Benz");             // الشركة المصنعة (مطلوب)
formData.append("color", "أبيض");                     // اللون (اختياري)
formData.append("vehicle_type_id", "5");              // نوع المركبة (مطلوب)

// ============================================
// HEAD VEHICLE FIELDS (رأس الشاحنة)
// ============================================

// المعلومات الأساسية
formData.append("head[model]", "Actros 1845");                    // الموديل (مطلوب)
formData.append("head[year]", "2024");                            // سنة الصنع (مطلوب)
formData.append("head[license_plate]", "ABC-1234");                // رقم اللوحة (مطلوب، فريد)

// الأرقام التسلسلية
formData.append("head[chassis_number]", "WDB9632131A123456");      // رقم الشاصي (مطلوب)
formData.append("head[engine_number]", "OM471LA.6-123456");        // رقم المحرك (مطلوب للرأس)

// المواصفات الفنية
formData.append("head[number_of_axles]", "3");                     // عدد المحاور (مطلوب، 2-10)
formData.append("head[max_load]", "25.5");                         // الحمولة القصوى بالطن (مطلوب)
formData.append("head[length]", "6.5");                            // الطول بالمتر (مطلوب)

// صور رخصة الرأس
formData.append("head[photos][license_front]", file_head_front);  // رخصة أمام (File object)
formData.append("head[photos][license_back]", file_head_back);    // رخصة خلف (File object)

// ============================================
// TRAILER VEHICLE FIELDS (المقطورة)
// ============================================

// المعلومات الأساسية
formData.append("trailer[model]", "Cargobull 24T");               // الموديل (مطلوب)
formData.append("trailer[year]", "2024");                          // سنة الصنع (مطلوب)
formData.append("trailer[license_plate]", "XYZ-5678");             // رقم اللوحة (مطلوب، فريد)

// الأرقام التسلسلية
formData.append("trailer[chassis_number]", "CB987654321");         // رقم الشاصي (مطلوب)
// ملاحظة: المقطورة لا تحتوي على engine_number

// المواصفات الفنية
formData.append("trailer[number_of_axles]", "3");                  // عدد المحاور (مطلوب، 2-10)
formData.append("trailer[max_load]", "30.0");                      // الحمولة القصوى بالطن (مطلوب)
formData.append("trailer[length]", "13.5");                       // الطول بالمتر (مطلوب)

// صور رخصة المقطورة
formData.append("trailer[photos][license_front]", file_trailer_front); // رخصة أمام (File object)
formData.append("trailer[photos][license_back]", file_trailer_back);   // رخصة خلف (File object)

// ============================================
// VEHICLE LEVEL PHOTOS (الأربع جوانب)
// ============================================
// هذه الصور للمركبة كلها (الرأس + المقطورة معاً)

formData.append("photos[four_sides][0]", file_side_1);  // الجانب 1 (File object)
formData.append("photos[four_sides][1]", file_side_2);  // الجانب 2 (File object)
formData.append("photos[four_sides][2]", file_side_3);  // الجانب 3 (File object)
formData.append("photos[four_sides][3]", file_side_4);  // الجانب 4 (File object)
```

---

## شرح مفصل لكل حقل

### 🔵 Vehicle Level Fields (حقول مستوى المركبة)

#### `driver_id` (مطلوب)
- **النوع:** Integer
- **الوصف:** رقم السائق الذي يمتلك المركبة
- **القيم المقبولة:** رقم صحيح موجود في جدول `drivers`
- **مثال:** `1`, `25`, `100`
- **ملاحظات:** 
  - يجب أن يكون السائق موجود في النظام
  - السائق العادي يمكنه إضافة مركبات لنفسه فقط
  - SuperAdmin يمكنه إضافة مركبات لأي سائق

#### `make` (مطلوب)
- **النوع:** String
- **الوصف:** اسم الشركة المصنعة للمركبة
- **الطول الأقصى:** 100 حرف
- **أمثلة:** `"Mercedes-Benz"`, `"Volvo"`, `"Scania"`, `"MAN"`
- **ملاحظات:** يطبق على المركبة كلها (الرأس والمقطورة)

#### `color` (اختياري)
- **النوع:** String
- **الوصف:** لون المركبة
- **الطول الأقصى:** 50 حرف
- **أمثلة:** `"أبيض"`, `"أسود"`, `"أزرق"`, `"أحمر"`
- **ملاحظات:** يمكن إرسال `null` أو `""` إذا لم يكن محدد

#### `vehicle_type_id` (مطلوب)
- **النوع:** Integer
- **الوصف:** رقم نوع المركبة من جدول `vehicle_types`
- **القيم المقبولة:** رقم صحيح موجود في جدول `vehicle_types` مع `status = 'active'`
- **مثال:** `5` (للنقل الثقيل)
- **ملاحظات:** يجب أن يكون نوع المركبة نشط في النظام

---

### 🟢 Head Vehicle Fields (حقول الرأس)

#### `head[model]` (مطلوب)
- **النوع:** String
- **الوصف:** موديل الرأس
- **الطول الأقصى:** 100 حرف
- **أمثلة:** `"Actros 1845"`, `"FH16 750"`, `"TGX 26.540"`

#### `head[year]` (مطلوب)
- **النوع:** Integer
- **الوصف:** سنة صنع الرأس
- **النطاق:** 1900 إلى (السنة الحالية + 1)
- **أمثلة:** `2020`, `2024`, `2025`
- **ملاحظات:** لا يمكن أن تكون سنة مستقبلية بعيدة

#### `head[license_plate]` (مطلوب، فريد)
- **النوع:** String
- **الوصف:** رقم لوحة الرأس
- **الطول الأقصى:** 20 حرف
- **أمثلة:** `"ABC-1234"`, `"12-345-67"`, `"ABC123"`
- **ملاحظات:** 
  - يجب أن يكون فريد في النظام
  - لا يمكن أن يتكرر مع أي مركبة أخرى

#### `head[chassis_number]` (مطلوب)
- **النوع:** String
- **الوصف:** رقم الشاصي (Chassis Number / VIN)
- **الطول الأقصى:** 50 حرف
- **أمثلة:** `"WDB9632131A123456"`, `"1HGBH41JXMN109186"`
- **ملاحظات:** رقم فريد لكل مركبة

#### `head[engine_number]` (مطلوب للرأس)
- **النوع:** String
- **الوصف:** رقم المحرك
- **الطول الأقصى:** 50 حرف
- **أمثلة:** `"OM471LA.6-123456"`, `"D13C460"`
- **ملاحظات:** 
  - **مطلوب للرأس فقط**
  - **محظور للمقطورة** (لأن المقطورة ليس لها محرك)

#### `head[number_of_axles]` (مطلوب)
- **النوع:** Integer
- **الوصف:** عدد المحاور
- **النطاق:** 2 إلى 10
- **أمثلة:** `2`, `3`, `4`, `5`
- **ملاحظات:** عادة الرأس يكون 2-3 محاور

#### `head[max_load]` (مطلوب)
- **النوع:** Decimal (Float)
- **الوصف:** الحمولة القصوى بالطن
- **النطاق:** 0 إلى 999999.99
- **الدقة:** رقمين عشريين
- **أمثلة:** `25.5`, `30.0`, `40.75`
- **ملاحظات:** القيمة بالطن (tons)

#### `head[length]` (مطلوب)
- **النوع:** Decimal (Float)
- **الوصف:** طول الرأس بالمتر
- **النطاق:** 0 إلى 9999.99
- **الدقة:** رقمين عشريين
- **أمثلة:** `6.5`, `7.0`, `8.25`
- **ملاحظات:** القيمة بالمتر (meters)

#### `head[photos][license_front]` (اختياري)
- **النوع:** File (UploadedFile)
- **الوصف:** صورة رخصة المركبة - الرأس (أمام)
- **الصيغ المقبولة:** PDF, JPG, PNG, DOC, DOCX
- **الحجم الأقصى:** 10 MB
- **ملاحظات:** 
  - يجب أن تكون صورة أو ملف PDF
  - تُحفظ في: `vehicles/{driverId}/head/license_front.{ext}`

#### `head[photos][license_back]` (اختياري)
- **النوع:** File (UploadedFile)
- **الوصف:** صورة رخصة المركبة - الرأس (خلف)
- **الصيغ المقبولة:** PDF, JPG, PNG, DOC, DOCX
- **الحجم الأقصى:** 10 MB
- **ملاحظات:** 
  - يجب أن تكون صورة أو ملف PDF
  - تُحفظ في: `vehicles/{driverId}/head/license_back.{ext}`

---

### 🟡 Trailer Vehicle Fields (حقول المقطورة)

#### `trailer[model]` (مطلوب)
- **النوع:** String
- **الوصف:** موديل المقطورة
- **الطول الأقصى:** 100 حرف
- **أمثلة:** `"Cargobull 24T"`, `"Schmitz S.KO"`, `"Krone Cool Liner"`

#### `trailer[year]` (مطلوب)
- **النوع:** Integer
- **الوصف:** سنة صنع المقطورة
- **النطاق:** 1900 إلى (السنة الحالية + 1)
- **أمثلة:** `2020`, `2024`, `2025`

#### `trailer[license_plate]` (مطلوب، فريد)
- **النوع:** String
- **الوصف:** رقم لوحة المقطورة
- **الطول الأقصى:** 20 حرف
- **أمثلة:** `"XYZ-5678"`, `"98-765-43"`, `"XYZ789"`
- **ملاحظات:** 
  - يجب أن يكون فريد (مختلف عن لوحة الرأس)
  - لا يمكن أن يتكرر مع أي مركبة أخرى

#### `trailer[chassis_number]` (مطلوب)
- **النوع:** String
- **الوصف:** رقم الشاصي للمقطورة
- **الطول الأقصى:** 50 حرف
- **أمثلة:** `"CB987654321"`, `"TR123456789"`
- **ملاحظات:** رقم فريد لكل مقطورة

#### `trailer[engine_number]` (محظور)
- **الوصف:** **المقطورة لا تحتوي على محرك**
- **ملاحظات:** 
  - ❌ **لا ترسل هذا الحقل للمقطورة**
  - إذا تم إرساله، سيتم تجاهله تلقائياً

#### `trailer[number_of_axles]` (مطلوب)
- **النوع:** Integer
- **الوصف:** عدد المحاور
- **النطاق:** 2 إلى 10
- **أمثلة:** `2`, `3`, `4`
- **ملاحظات:** عادة المقطورة يكون 2-4 محاور

#### `trailer[max_load]` (مطلوب)
- **النوع:** Decimal (Float)
- **الوصف:** الحمولة القصوى بالطن
- **النطاق:** 0 إلى 999999.99
- **الدقة:** رقمين عشريين
- **أمثلة:** `30.0`, `40.5`, `50.0`
- **ملاحظات:** القيمة بالطن (tons)

#### `trailer[length]` (مطلوب)
- **النوع:** Decimal (Float)
- **الوصف:** طول المقطورة بالمتر
- **النطاق:** 0 إلى 9999.99
- **الدقة:** رقمين عشريين
- **أمثلة:** `13.5`, `14.0`, `16.5`
- **ملاحظات:** القيمة بالمتر (meters)

#### `trailer[photos][license_front]` (اختياري)
- **النوع:** File (UploadedFile)
- **الوصف:** صورة رخصة المركبة - المقطورة (أمام)
- **الصيغ المقبولة:** PDF, JPG, PNG, DOC, DOCX
- **الحجم الأقصى:** 10 MB
- **ملاحظات:** 
  - تُحفظ في: `vehicles/{driverId}/trailer/license_front.{ext}`

#### `trailer[photos][license_back]` (اختياري)
- **النوع:** File (UploadedFile)
- **الوصف:** صورة رخصة المركبة - المقطورة (خلف)
- **الصيغ المقبولة:** PDF, JPG, PNG, DOC, DOCX
- **الحجم الأقصى:** 10 MB
- **ملاحظات:** 
  - تُحفظ في: `vehicles/{driverId}/trailer/license_back.{ext}`

---

### 🟣 Vehicle Level Photos (صور مستوى المركبة)

#### `photos[four_sides][0]` (اختياري)
- **النوع:** File (UploadedFile)
- **الوصف:** صورة الجانب الأول للمركبة (الرأس + المقطورة معاً)
- **الصيغ المقبولة:** PDF, JPG, PNG, DOC, DOCX
- **الحجم الأقصى:** 10 MB
- **ملاحظات:** 
  - هذه الصور للمركبة كلها (الرأس والمقطورة معاً)
  - تُحفظ في: `vehicles/{driverId}/head/side_0.{ext}` (في head vehicle)

#### `photos[four_sides][1]` (اختياري)
- **النوع:** File (UploadedFile)
- **الوصف:** صورة الجانب الثاني للمركبة
- **ملاحظات:** تُحفظ في: `vehicles/{driverId}/head/side_1.{ext}`

#### `photos[four_sides][2]` (اختياري)
- **النوع:** File (UploadedFile)
- **الوصف:** صورة الجانب الثالث للمركبة
- **ملاحظات:** تُحفظ في: `vehicles/{driverId}/head/side_2.{ext}`

#### `photos[four_sides][3]` (اختياري)
- **النوع:** File (UploadedFile)
- **الوصف:** صورة الجانب الرابع للمركبة
- **ملاحظات:** تُحفظ في: `vehicles/{driverId}/head/side_3.{ext}`

---

## أمثلة كاملة

### مثال 1: مركبة نقل ثقيل كاملة (مع جميع الصور)

```typescript
interface VehiclePayload {
  driver_id: number;
  make: string;
  color: string | null;
  vehicle_type_id: number;
  
  head: {
    model: string;
    year: number;
    license_plate: string;
    chassis_number: string;
    engine_number: string;
    number_of_axles: number;
    max_load: number;
    length: number;
    photos: {
      license_front: File | null;
      license_back: File | null;
    };
  };
  
  trailer: {
    model: string;
    year: number;
    license_plate: string;
    chassis_number: string;
    number_of_axles: number;
    max_load: number;
    length: number;
    photos: {
      license_front: File | null;
      license_back: File | null;
    };
  };
  
  four_sides: (File | null)[];
}

// مثال بيانات
const payload: VehiclePayload = {
  driver_id: 1,
  make: "Mercedes-Benz",
  color: "أبيض",
  vehicle_type_id: 5,
  
  head: {
    model: "Actros 1845",
    year: 2024,
    license_plate: "ABC-1234",
    chassis_number: "WDB9632131A123456",
    engine_number: "OM471LA.6-123456",
    number_of_axles: 3,
    max_load: 25.5,
    length: 6.5,
    photos: {
      license_front: headFrontLicenseFile,  // File object
      license_back: headBackLicenseFile,    // File object
    }
  },
  
  trailer: {
    model: "Cargobull 24T",
    year: 2024,
    license_plate: "XYZ-5678",
    chassis_number: "CB987654321",
    number_of_axles: 3,
    max_load: 30.0,
    length: 13.5,
    photos: {
      license_front: trailerFrontLicenseFile,  // File object
      license_back: trailerBackLicenseFile,    // File object
    }
  },
  
  four_sides: [
    side1File,  // File object
    side2File,  // File object
    side3File,  // File object
    side4File   // File object
  ]
};

// دالة الإرسال
const handleCreateVehicle = async (payload: VehiclePayload) => {
  const formData = new FormData();

  // Vehicle Level
  formData.append("driver_id", String(payload.driver_id));
  formData.append("make", payload.make);
  formData.append("color", payload.color || "");
  formData.append("vehicle_type_id", String(payload.vehicle_type_id));

  // Head Fields
  formData.append("head[model]", payload.head.model);
  formData.append("head[year]", String(payload.head.year));
  formData.append("head[license_plate]", payload.head.license_plate);
  formData.append("head[chassis_number]", payload.head.chassis_number);
  formData.append("head[engine_number]", payload.head.engine_number);
  formData.append("head[number_of_axles]", String(payload.head.number_of_axles));
  formData.append("head[max_load]", String(payload.head.max_load));
  formData.append("head[length]", String(payload.head.length));

  // Head Photos
  if (payload.head.photos.license_front) {
    formData.append("head[photos][license_front]", payload.head.photos.license_front);
  }
  if (payload.head.photos.license_back) {
    formData.append("head[photos][license_back]", payload.head.photos.license_back);
  }

  // Trailer Fields
  formData.append("trailer[model]", payload.trailer.model);
  formData.append("trailer[year]", String(payload.trailer.year));
  formData.append("trailer[license_plate]", payload.trailer.license_plate);
  formData.append("trailer[chassis_number]", payload.trailer.chassis_number);
  formData.append("trailer[number_of_axles]", String(payload.trailer.number_of_axles));
  formData.append("trailer[max_load]", String(payload.trailer.max_load));
  formData.append("trailer[length]", String(payload.trailer.length));

  // Trailer Photos
  if (payload.trailer.photos.license_front) {
    formData.append("trailer[photos][license_front]", payload.trailer.photos.license_front);
  }
  if (payload.trailer.photos.license_back) {
    formData.append("trailer[photos][license_back]", payload.trailer.photos.license_back);
  }

  // Four Sides Photos (Vehicle Level)
  payload.four_sides.forEach((file, idx) => {
    if (file) {
      formData.append(`photos[four_sides][${idx}]`, file);
    }
  });

  // Send Request
  try {
    const response = await vehicleService.create(formData);
    console.log("Vehicle created:", response.data);
    return response;
  } catch (error) {
    console.error("Error creating vehicle:", error);
    throw error;
  }
};
```

### مثال 2: مركبة بدون صور (الحد الأدنى)

```typescript
const minimalPayload: VehiclePayload = {
  driver_id: 1,
  make: "Volvo",
  color: null,
  vehicle_type_id: 5,
  
  head: {
    model: "FH16 750",
    year: 2023,
    license_plate: "VOL-001",
    chassis_number: "YV2E4C123AB123456",
    engine_number: "D13C460-123456",
    number_of_axles: 3,
    max_load: 26.0,
    length: 6.8,
    photos: {
      license_front: null,
      license_back: null,
    }
  },
  
  trailer: {
    model: "Schmitz S.KO",
    year: 2023,
    license_plate: "VOL-002",
    chassis_number: "SM987654321",
    number_of_axles: 3,
    max_load: 35.0,
    length: 14.0,
    photos: {
      license_front: null,
      license_back: null,
    }
  },
  
  four_sides: [null, null, null, null]
};
```

### مثال 3: مركبة مع صور جزئية

```typescript
const partialPhotosPayload: VehiclePayload = {
  driver_id: 1,
  make: "Scania",
  color: "أزرق",
  vehicle_type_id: 5,
  
  head: {
    model: "R 450",
    year: 2024,
    license_plate: "SCA-123",
    chassis_number: "YS2R4X12345678901",
    engine_number: "DC13-123456",
    number_of_axles: 2,
    max_load: 24.0,
    length: 6.2,
    photos: {
      license_front: headFrontFile,  // موجود
      license_back: null,            // غير موجود
    }
  },
  
  trailer: {
    model: "Krone Cool Liner",
    year: 2024,
    license_plate: "SCA-124",
    chassis_number: "KR123456789",
    number_of_axles: 3,
    max_load: 32.0,
    length: 13.8,
    photos: {
      license_front: null,           // غير موجود
      license_back: trailerBackFile, // موجود
    }
  },
  
  four_sides: [
    side1File,  // موجود
    side2File,  // موجود
    null,       // غير موجود
    null        // غير موجود
  ]
};
```

---

## حالات خاصة

### حالة 1: إضافة مركبة بدون صور الأربع جوانب

```typescript
// يمكن إرسال four_sides كـ null أو array فارغ
const withoutFourSides = {
  // ... باقي البيانات
  four_sides: [null, null, null, null]
  // أو
  // four_sides: []
};
```

### حالة 2: إضافة مركبة بدون صور الرخص

```typescript
// يمكن إرسال photos كـ null
const withoutLicensePhotos = {
  head: {
    // ... باقي البيانات
    photos: {
      license_front: null,
      license_back: null,
    }
  },
  trailer: {
    // ... باقي البيانات
    photos: {
      license_front: null,
      license_back: null,
    }
  }
};
```

### حالة 3: إضافة مركبة مع صور جزئية للأربع جوانب

```typescript
// يمكن إرسال بعض الصور فقط
const partialFourSides = {
  // ... باقي البيانات
  four_sides: [
    side1File,  // الجانب 1
    side2File,  // الجانب 2
    null,       // الجانب 3 غير موجود
    side4File   // الجانب 4
  ]
};
```

---

## التحقق من البيانات

### قبل الإرسال، تأكد من:

#### ✅ الحقول المطلوبة موجودة:
```typescript
const validatePayload = (payload: VehiclePayload): string[] => {
  const errors: string[] = [];
  
  // Vehicle Level
  if (!payload.driver_id) errors.push("driver_id is required");
  if (!payload.make) errors.push("make is required");
  if (!payload.vehicle_type_id) errors.push("vehicle_type_id is required");
  
  // Head
  if (!payload.head.model) errors.push("head.model is required");
  if (!payload.head.year) errors.push("head.year is required");
  if (!payload.head.license_plate) errors.push("head.license_plate is required");
  if (!payload.head.chassis_number) errors.push("head.chassis_number is required");
  if (!payload.head.engine_number) errors.push("head.engine_number is required");
  if (!payload.head.number_of_axles) errors.push("head.number_of_axles is required");
  if (!payload.head.max_load) errors.push("head.max_load is required");
  if (!payload.head.length) errors.push("head.length is required");
  
  // Trailer
  if (!payload.trailer.model) errors.push("trailer.model is required");
  if (!payload.trailer.year) errors.push("trailer.year is required");
  if (!payload.trailer.license_plate) errors.push("trailer.license_plate is required");
  if (!payload.trailer.chassis_number) errors.push("trailer.chassis_number is required");
  if (!payload.trailer.number_of_axles) errors.push("trailer.number_of_axles is required");
  if (!payload.trailer.max_load) errors.push("trailer.max_load is required");
  if (!payload.trailer.length) errors.push("trailer.length is required");
  
  // Validation Rules
  if (payload.head.year < 1900 || payload.head.year > new Date().getFullYear() + 1) {
    errors.push("head.year must be between 1900 and " + (new Date().getFullYear() + 1));
  }
  
  if (payload.head.number_of_axles < 2 || payload.head.number_of_axles > 10) {
    errors.push("head.number_of_axles must be between 2 and 10");
  }
  
  if (payload.trailer.number_of_axles < 2 || payload.trailer.number_of_axles > 10) {
    errors.push("trailer.number_of_axles must be between 2 and 10");
  }
  
  if (payload.head.license_plate === payload.trailer.license_plate) {
    errors.push("head and trailer license plates must be different");
  }
  
  return errors;
};
```

#### ✅ التحقق من الصور:
```typescript
const validatePhotos = (file: File | null): string | null => {
  if (!file) return null; // الصور اختيارية
  
  const maxSize = 10 * 1024 * 1024; // 10 MB
  const allowedTypes = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf', 
                        'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  
  if (file.size > maxSize) {
    return `File size exceeds 10MB limit. Current size: ${(file.size / 1024 / 1024).toFixed(2)}MB`;
  }
  
  if (!allowedTypes.includes(file.type)) {
    return `File type not allowed. Allowed types: PDF, JPG, PNG, DOC, DOCX`;
  }
  
  return null;
};
```

---

## الأخطاء الشائعة

### ❌ خطأ 1: إرسال `engine_number` للمقطورة
```javascript
// ❌ خطأ
formData.append("trailer[engine_number]", "ENG123");

// ✅ صحيح
// لا ترسل engine_number للمقطورة
```

### ❌ خطأ 2: إرسال `four_sides` في `head` أو `trailer`
```javascript
// ❌ خطأ
formData.append("head[photos][four_sides][0]", file);

// ✅ صحيح
formData.append("photos[four_sides][0]", file);
```

### ❌ خطأ 3: استخدام نفس `license_plate` للرأس والمقطورة
```javascript
// ❌ خطأ
formData.append("head[license_plate]", "ABC-1234");
formData.append("trailer[license_plate]", "ABC-1234"); // نفس الرقم!

// ✅ صحيح
formData.append("head[license_plate]", "ABC-1234");
formData.append("trailer[license_plate]", "XYZ-5678"); // أرقام مختلفة
```

### ❌ خطأ 4: إرسال `driver_id` في `head` أو `trailer`
```javascript
// ❌ خطأ
formData.append("head[driver_id]", "1");
formData.append("trailer[driver_id]", "1");

// ✅ صحيح
formData.append("driver_id", "1"); // على مستوى vehicle level فقط
```

### ❌ خطأ 5: إرسال `make` في `head` أو `trailer`
```javascript
// ❌ خطأ
formData.append("head[make]", "Mercedes");
formData.append("trailer[make]", "Mercedes");

// ✅ صحيح
formData.append("make", "Mercedes"); // على مستوى vehicle level فقط
```

### ❌ خطأ 6: إرسال `vehicle_type_id` في `head` أو `trailer`
```javascript
// ❌ خطأ
formData.append("head[vehicle_type_id]", "5");

// ✅ صحيح
formData.append("vehicle_type_id", "5"); // على مستوى vehicle level فقط
```

---

## الاستجابات

### ✅ نجاح (201 Created)

```json
{
  "success": true,
  "message": "Vehicles created successfully",
  "data": {
    "head": {
      "id": 123,
      "driver_id": 1,
      "make": "Mercedes-Benz",
      "model": "Actros 1845",
      "year": 2024,
      "license_plate": "ABC-1234",
      "chassis_number": "WDB9632131A123456",
      "engine_number": "OM471LA.6-123456",
      "number_of_axles": 3,
      "max_load": "25.50",
      "length": "6.50",
      "part_type": "head",
      "status": "inactive",
      "verification_status": "pending",
      "photos": {
        "license_front": "https://example.com/storage/vehicles/1/head/uuid_license_front.jpg",
        "license_back": "https://example.com/storage/vehicles/1/head/uuid_license_back.jpg",
        "four_sides": [
          "https://example.com/storage/vehicles/1/head/uuid_side_0.jpg",
          "https://example.com/storage/vehicles/1/head/uuid_side_1.jpg",
          "https://example.com/storage/vehicles/1/head/uuid_side_2.jpg",
          "https://example.com/storage/vehicles/1/head/uuid_side_3.jpg"
        ]
      },
      "created_at": "2024-01-20T10:30:00.000000Z",
      "updated_at": "2024-01-20T10:30:00.000000Z"
    },
    "trailer": {
      "id": 124,
      "driver_id": 1,
      "make": "Mercedes-Benz",
      "model": "Cargobull 24T",
      "year": 2024,
      "license_plate": "XYZ-5678",
      "chassis_number": "CB987654321",
      "engine_number": null,
      "number_of_axles": 3,
      "max_load": "30.00",
      "length": "13.50",
      "part_type": "trailer",
      "head_id": 123,
      "status": "inactive",
      "verification_status": "pending",
      "photos": {
        "license_front": "https://example.com/storage/vehicles/1/trailer/uuid_license_front.jpg",
        "license_back": "https://example.com/storage/vehicles/1/trailer/uuid_license_back.jpg"
      },
      "created_at": "2024-01-20T10:30:00.000000Z",
      "updated_at": "2024-01-20T10:30:00.000000Z"
    }
  }
}
```

### ❌ خطأ التحقق (422 Validation Error)

```json
{
  "success": false,
  "message": "The given data was invalid.",
  "errors": {
    "driver_id": [
      "The driver id field is required."
    ],
    "head.model": [
      "The head.model field is required."
    ],
    "head.license_plate": [
      "The head.license plate has already been taken."
    ],
    "trailer.license_plate": [
      "The trailer.license plate has already been taken."
    ],
    "head.number_of_axles": [
      "The head.number of axles must be between 2 and 10."
    ]
  }
}
```

### ❌ خطأ غير مصرح (403 Forbidden)

```json
{
  "success": false,
  "message": "This action is unauthorized.",
  "error": "Drivers can only create vehicles for themselves."
}
```

### ❌ خطأ غير مصادق (401 Unauthenticated)

```json
{
  "success": false,
  "message": "Unauthenticated."
}
```

---

## Endpoint Details

### Request
- **Method:** `POST`
- **URL:** `/api/v1/vehicles`
- **Content-Type:** `multipart/form-data` (يتم تلقائياً عند استخدام FormData)
- **Headers:**
  ```
  Accept: application/json
  Accept-Language: ar (أو en)
  Cookie: laravel_session=...
  ```

### Response Codes
- `201 Created` - تم إنشاء المركبة بنجاح
- `401 Unauthenticated` - غير مصادق
- `403 Forbidden` - غير مصرح
- `422 Validation Error` - خطأ في التحقق من البيانات
- `500 Internal Server Error` - خطأ في السيرفر

---

## ملخص سريع

### ✅ ما يجب إرساله:
- Vehicle Level: `driver_id`, `make`, `color`, `vehicle_type_id`
- Head: `model`, `year`, `license_plate`, `chassis_number`, `engine_number`, `number_of_axles`, `max_load`, `length`, `photos[license_front]`, `photos[license_back]`
- Trailer: `model`, `year`, `license_plate`, `chassis_number`, `number_of_axles`, `max_load`, `length`, `photos[license_front]`, `photos[license_back]`
- Vehicle Photos: `photos[four_sides][0-3]`

### ❌ ما لا يجب إرساله:
- `trailer[engine_number]` - المقطورة لا تحتوي على محرك
- `head[driver_id]` أو `trailer[driver_id]` - فقط على vehicle level
- `head[make]` أو `trailer[make]` - فقط على vehicle level
- `head[vehicle_type_id]` أو `trailer[vehicle_type_id]` - فقط على vehicle level
- `head[photos][four_sides]` أو `trailer[photos][four_sides]` - فقط على vehicle level

---

**آخر تحديث:** 2024-01-20

