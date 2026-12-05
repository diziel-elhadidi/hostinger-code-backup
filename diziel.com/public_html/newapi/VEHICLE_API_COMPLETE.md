# Vehicle API Documentation - Head + Trailer Format
# توثيق API المركبات - صيغة الراس والديل

---

## 📍 Endpoint

```
POST /api/vehicles
```

**Base URL**: `https://your-domain.com/api/vehicles`

---

## 📤 Headers المطلوبة

```
Content-Type: application/json
Accept: application/json
Accept-Language: ar
Authorization: Bearer {your_token}
```

---

## 📥 Request Payload (البيانات المرسلة)

### البنية الجديدة - الحقول الأساسية على مستوى المركبة

**⚠️ مهم جداً**: الحقول التالية يجب أن تكون على مستوى المركبة (root level) وليس داخل `head` أو `trailer`:
- `driver_id` (مطلوب)
- `color` (اختياري)
- `make` (مطلوب - الشركة المصنعة)
- `vehicle_type_id` (مطلوب - نوع المركبة)

### مثال كامل (Complete Example)

```json
{
  "driver_id": 1,
  "color": "أحمر",
  "make": "Mercedes",
  "vehicle_type_id": 2,
  "head": {
    "model": "Actros",
    "year": 2024,
    "license_plate": "ABC-1234",
    "vin": "1HGBH41JXMN109186",
    "chassis_number": "CH123456789",
    "engine_number": "ENG987654321",
    "number_of_axles": 3,
    "max_load": 25.5,
    "length": 6.5,
    "photos": {
      "license_front": "https://example.com/head-front.jpg",
      "license_back": "https://example.com/head-back.jpg"
    }
  },
  "trailer": {
    "model": "Cargobull",
    "year": 2024,
    "license_plate": "XYZ-5678",
    "chassis_number": "CH987654321",
    "number_of_axles": 3,
    "max_load": 30.0,
    "length": 13.5,
    "photos": {
      "license_front": "https://example.com/trailer-front.jpg",
      "license_back": "https://example.com/trailer-back.jpg"
    }
  }
}
```

---

## ✅ Success Response (200 OK)

```json
{
  "success": true,
  "message": "Vehicles created successfully",
  "data": {
    "head": {
      "id": 123,
      "driver_id": 1,
      "make": "Mercedes",
      "model": "Actros",
      "color": "أحمر",
      "part_type": "head"
    },
    "trailer": {
      "id": 124,
      "driver_id": 1,
      "make": "Mercedes",
      "model": "Cargobull",
      "color": "أحمر",
      "part_type": "trailer",
      "head_id": 123
    }
  }
}
```

---

## ❌ Error Responses

### 422 Validation Error

```json
{
  "success": false,
  "message": "The given data was invalid.",
  "errors": {
    "head.driver_id": [
      "The head.driver_id field is prohibited."
    ],
    "driver_id": [
      "The driver id field is required."
    ]
  }
}
```

---

**آخر تحديث**: 19 يناير 2024
