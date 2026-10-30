# مثال كامل لـ Payload إضافة مركبة (Head + Trailer)

## الهيكل الكامل للـ Payload

### 1. FormData Structure (للإرسال من الفرونت إند)

```javascript
const formData = new FormData();

// ========== Vehicle Level Fields (تطبق على المركبة كلها) ==========
formData.append("driver_id", "1");
formData.append("make", "Mercedes");
formData.append("color", "أبيض");
formData.append("vehicle_type_id", "5");

// ========== Head Vehicle Fields ==========
formData.append("head[model]", "Actros 1845");
formData.append("head[year]", "2024");
formData.append("head[license_plate]", "ABC-1234");
formData.append("head[chassis_number]", "WDB9632131A123456");
formData.append("head[engine_number]", "OM471LA.6-123456");
formData.append("head[number_of_axles]", "3");
formData.append("head[max_load]", "25.5");
formData.append("head[length]", "6.5");

// Head Photos (رخصة المركبة - الرأس)
formData.append("head[photos][license_front]", file_head_front); // File object
formData.append("head[photos][license_back]", file_head_back); // File object

// ========== Trailer Vehicle Fields ==========
formData.append("trailer[model]", "Cargobull 24T");
formData.append("trailer[year]", "2024");
formData.append("trailer[license_plate]", "XYZ-5678");
formData.append("trailer[chassis_number]", "CB987654321");
formData.append("trailer[number_of_axles]", "3");
formData.append("trailer[max_load]", "30.0");
formData.append("trailer[length]", "13.5");

// Trailer Photos (رخصة المركبة - المقطورة)
formData.append("trailer[photos][license_front]", file_trailer_front); // File object
formData.append("trailer[photos][license_back]", file_trailer_back); // File object

// ========== Vehicle Level Photos (الأربع جوانب - للمركبة كلها) ==========
formData.append("photos[four_sides][0]", file_side_1); // File object - الجانب 1
formData.append("photos[four_sides][1]", file_side_2); // File object - الجانب 2
formData.append("photos[four_sides][2]", file_side_3); // File object - الجانب 3
formData.append("photos[four_sides][3]", file_side_4); // File object - الجانب 4
```

---

## 2. JSON Structure (للفهم - الباك إند يستقبل FormData)

```json
{
  "driver_id": 1,
  "make": "Mercedes",
  "color": "أبيض",
  "vehicle_type_id": 5,
  
  "head": {
    "model": "Actros 1845",
    "year": 2024,
    "license_plate": "ABC-1234",
    "chassis_number": "WDB9632131A123456",
    "engine_number": "OM471LA.6-123456",
    "number_of_axles": 3,
    "max_load": 25.5,
    "length": 6.5,
    "photos": {
      "license_front": "file_object",
      "license_back": "file_object"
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
      "license_front": "file_object",
      "license_back": "file_object"
    }
  },
  
  "photos": {
    "four_sides": [
      "file_object_side_1",
      "file_object_side_2",
      "file_object_side_3",
      "file_object_side_4"
    ]
  }
}
```

---

## 3. مثال كامل في JavaScript/TypeScript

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

const handleCreateVehicle = async (payload: VehiclePayload) => {
  const formData = new FormData();

  // ========== Vehicle Level Fields ==========
  formData.append("driver_id", String(payload.driver_id));
  formData.append("make", payload.make);
  formData.append("color", payload.color || "");
  formData.append("vehicle_type_id", String(payload.vehicle_type_id));

  // ========== Head Fields ==========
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

  // ========== Trailer Fields ==========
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

  // ========== Vehicle Level Photos (Four Sides) ==========
  payload.four_sides.forEach((file, idx) => {
    if (file) {
      formData.append(`photos[four_sides][${idx}]`, file);
    }
  });

  // Send to API
  const response = await vehicleService.create(formData);
  return response;
};
```

---

## 4. مثال بيانات حقيقية (Real Data Example)

```javascript
const examplePayload = {
  driver_id: 1,
  make: "Mercedes-Benz",
  color: "أبيض",
  vehicle_type_id: 5, // Heavy Transport
  
  head: {
    model: "Actros 1845",
    year: 2024,
    license_plate: "ABC-1234",
    chassis_number: "WDB9632131A123456",
    engine_number: "OM471LA.6-123456",
    number_of_axles: 3,
    max_load: 25.5, // طن
    length: 6.5, // متر
    photos: {
      license_front: file_head_front_license, // File object
      license_back: file_head_back_license     // File object
    }
  },
  
  trailer: {
    model: "Cargobull 24T",
    year: 2024,
    license_plate: "XYZ-5678",
    chassis_number: "CB987654321",
    number_of_axles: 3,
    max_load: 30.0, // طن
    length: 13.5, // متر
    photos: {
      license_front: file_trailer_front_license, // File object
      license_back: file_trailer_back_license   // File object
    }
  },
  
  four_sides: [
    file_side_1, // الجانب 1
    file_side_2, // الجانب 2
    file_side_3, // الجانب 3
    file_side_4  // الجانب 4
  ]
};
```

---

## 5. ملاحظات مهمة

### الحقول المطلوبة (Required):
- ✅ `driver_id` - رقم السائق
- ✅ `make` - الشركة المصنعة
- ✅ `vehicle_type_id` - نوع المركبة
- ✅ `head.model` - موديل الرأس
- ✅ `head.year` - سنة صنع الرأس
- ✅ `head.license_plate` - رقم لوحة الرأس
- ✅ `head.chassis_number` - رقم الشاصي للرأس
- ✅ `head.engine_number` - رقم المحرك للرأس
- ✅ `head.number_of_axles` - عدد المحاور للرأس
- ✅ `head.max_load` - الحمولة القصوى للرأس
- ✅ `head.length` - الطول للرأس
- ✅ `trailer.model` - موديل المقطورة
- ✅ `trailer.year` - سنة صنع المقطورة
- ✅ `trailer.license_plate` - رقم لوحة المقطورة
- ✅ `trailer.chassis_number` - رقم الشاصي للمقطورة
- ✅ `trailer.number_of_axles` - عدد المحاور للمقطورة
- ✅ `trailer.max_load` - الحمولة القصوى للمقطورة
- ✅ `trailer.length` - الطول للمقطورة

### الحقول الاختيارية (Optional):
- ⚪ `color` - اللون
- ⚪ `head.photos.license_front` - رخصة الرأس (أمام)
- ⚪ `head.photos.license_back` - رخصة الرأس (خلف)
- ⚪ `trailer.photos.license_front` - رخصة المقطورة (أمام)
- ⚪ `trailer.photos.license_back` - رخصة المقطورة (خلف)
- ⚪ `photos.four_sides[0-3]` - الأربع جوانب (اختياري)

### ملاحظات:
1. **المقطورة لا تحتوي على `engine_number`** - لأن المقطورة ليس لها محرك
2. **الأربع جوانب على مستوى المركبة** - وليس للرأس أو المقطورة منفصلة
3. **الصور تُحفظ في مسارات منفصلة:**
   - `vehicles/{driverId}/head/` للرأس
   - `vehicles/{driverId}/trailer/` للمقطورة
   - `vehicles/{driverId}/head/` للأربع جوانب (في head vehicle)
4. **جميع الصور يجب أن تكون من نوع:** PDF, JPG, PNG, DOC, DOCX (max 10MB)

---

## 6. Response Example (الاستجابة من الباك إند)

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
      "part_type": "head",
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
      // ... باقي الحقول
    },
    "trailer": {
      "id": 124,
      "driver_id": 1,
      "make": "Mercedes-Benz",
      "model": "Cargobull 24T",
      "year": 2024,
      "license_plate": "XYZ-5678",
      "part_type": "trailer",
      "head_id": 123,
      "photos": {
        "license_front": "https://example.com/storage/vehicles/1/trailer/uuid_license_front.jpg",
        "license_back": "https://example.com/storage/vehicles/1/trailer/uuid_license_back.jpg"
      },
      // ... باقي الحقول
    }
  }
}
```

---

## 7. Endpoint

**POST** `/api/v1/vehicles`

**Headers:**
```
Content-Type: multipart/form-data
Accept: application/json
Accept-Language: ar (أو en)
Cookie: laravel_session=...
```

**Content-Type:** يجب أن يكون `multipart/form-data` عند إرسال FormData (يتم تلقائياً من المتصفح)
