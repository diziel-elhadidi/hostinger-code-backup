# دليل APIs المركبات الكامل لمبرمج Flutter
# Complete Vehicle APIs Guide for Flutter Developer

## 📋 جدول المحتويات / Table of Contents
- [نظرة عامة / Overview](#نظرة-عامة--overview)
- [APIs المتاحة / Available APIs](#apis-المتاحة--available-apis)
- [Payloads والبنية / Payloads Structure](#payloads-والبنية--payloads-structure)
- [أمثلة كاملة / Complete Examples](#أمثلة-كاملة--complete-examples)

---

## نظرة عامة / Overview

جميع المركبات في النظام هي من نوع **Head + Trailer** (رأس + مقطورة). لا يوجد مركبات عادية (regular).

All vehicles in the system are of type **Head + Trailer**. There are no regular vehicles.

### البنية الأساسية / Basic Structure:
```
Vehicle = Basic Info + Head + Trailer
```

---

## APIs المتاحة / Available APIs

### 1. تسجيل مركبة جديدة / Register New Vehicle
**Endpoint:** `POST /api/v1/vehicles`  
**Method:** POST  
**Content-Type:** `multipart/form-data` (لأنها تحتوي على صور / because it contains images)

### 2. عرض مركبات سائق / Get Driver Vehicles
**Endpoint:** `GET /api/v1/drivers/{driver_id}/vehicles`  
**Method:** GET

### 3. عرض مركبة واحدة / Get Single Vehicle
**Endpoint:** `GET /api/v1/vehicles/{vehicle_id}`  
**Method:** GET

### 4. تحديث مركبة / Update Vehicle
**Endpoint:** `PUT /api/v1/vehicles/composite/{vehicle_id}`  
**Method:** PUT  
**Content-Type:** `multipart/form-data`

### 5. حذف مركبة / Delete Vehicle
**Endpoint:** `DELETE /api/v1/vehicles/composite/{vehicle_id}`  
**Method:** DELETE

### 6. تعيين مركبة كأساسية / Set Primary Vehicle
**Endpoint:** `POST /api/v1/vehicles/{vehicle_id}/set-primary`  
**Method:** POST

---

## Payloads والبنية / Payloads Structure

### 📤 1. تسجيل مركبة جديدة / Register New Vehicle

#### Request Headers:
```
Authorization: Bearer {token}
Content-Type: multipart/form-data
Accept: application/json
```

#### FormData Structure:

```dart
// Vehicle Level Fields (تطبق على المركبة كلها)
driver_id: int                    // مطلوب / Required
make: String                       // مطلوب / Required (مثال: "Mercedes-Benz")
color: String?                     // اختياري / Optional (مثال: "أبيض")
vehicle_type_id: int               // مطلوب / Required

// Head Vehicle Fields (معلومات الرأس)
head[model]: String                // مطلوب / Required
head[year]: int                    // مطلوب / Required (1900-2100)
head[license_plate]: String       // مطلوب / Required (فريد / unique)
head[chassis_number]: String       // مطلوب / Required
head[engine_number]: String        // مطلوب / Required (للرأس فقط / for head only)
head[number_of_axles]: int        // مطلوب / Required (2-10)
head[max_load]: double             // مطلوب / Required (الحمولة بالطن / load in tons)
head[length]: double               // مطلوب / Required (الطول بالمتر / length in meters)
head[photos][license_front]: File  // مطلوب / Required (صورة رخصة أمام / front license photo)
head[photos][license_back]: File   // مطلوب / Required (صورة رخصة خلف / back license photo)

// Trailer Vehicle Fields (معلومات المقطورة)
trailer[model]: String             // مطلوب / Required
trailer[year]: int                 // مطلوب / Required (1900-2100)
trailer[license_plate]: String     // مطلوب / Required (فريد / unique)
trailer[chassis_number]: String    // مطلوب / Required
trailer[number_of_axles]: int      // مطلوب / Required (2-10)
trailer[max_load]: double          // مطلوب / Required (الحمولة بالطن / load in tons)
trailer[length]: double            // مطلوب / Required (الطول بالمتر / length in meters)
trailer[photos][license_front]: File  // مطلوب / Required
trailer[photos][license_back]: File   // مطلوب / Required

// Vehicle Level Photos (صور الأربع جوانب للمركبة كلها)
photos[four_sides][0]: File        // اختياري / Optional
photos[four_sides][1]: File        // اختياري / Optional
photos[four_sides][2]: File        // اختياري / Optional
photos[four_sides][3]: File        // اختياري / Optional

// Optional Fields (حقول اختيارية)
is_primary: bool?                  // افتراضي: false / default: false
status: String?                    // افتراضي: "active" / default: "active"
```

#### Flutter Example Code:

```dart
import 'package:http/http.dart' as http;
import 'dart:io';

Future<Map<String, dynamic>> registerVehicle({
  required String token,
  required int driverId,
  required String make,
  required String color,
  required int vehicleTypeId,
  // Head data
  required String headModel,
  required int headYear,
  required String headLicensePlate,
  required String headChassisNumber,
  required String headEngineNumber,
  required int headAxles,
  required double headMaxLoad,
  required double headLength,
  required File headLicenseFront,
  required File headLicenseBack,
  // Trailer data
  required String trailerModel,
  required int trailerYear,
  required String trailerLicensePlate,
  required String trailerChassisNumber,
  required int trailerAxles,
  required double trailerMaxLoad,
  required double trailerLength,
  required File trailerLicenseFront,
  required File trailerLicenseBack,
  // Optional
  List<File>? fourSidesPhotos,
  bool isPrimary = false,
}) async {
  var request = http.MultipartRequest(
    'POST',
    Uri.parse('https://your-domain.com/api/v1/vehicles'),
  );

  // Headers
  request.headers['Authorization'] = 'Bearer $token';
  request.headers['Accept'] = 'application/json';

  // Vehicle Level Fields
  request.fields['driver_id'] = driverId.toString();
  request.fields['make'] = make;
  request.fields['color'] = color;
  request.fields['vehicle_type_id'] = vehicleTypeId.toString();
  request.fields['is_primary'] = isPrimary.toString();

  // Head Fields
  request.fields['head[model]'] = headModel;
  request.fields['head[year]'] = headYear.toString();
  request.fields['head[license_plate]'] = headLicensePlate;
  request.fields['head[chassis_number]'] = headChassisNumber;
  request.fields['head[engine_number]'] = headEngineNumber;
  request.fields['head[number_of_axles]'] = headAxles.toString();
  request.fields['head[max_load]'] = headMaxLoad.toString();
  request.fields['head[length]'] = headLength.toString();

  // Head Photos
  request.files.add(await http.MultipartFile.fromPath(
    'head[photos][license_front]',
    headLicenseFront.path,
  ));
  request.files.add(await http.MultipartFile.fromPath(
    'head[photos][license_back]',
    headLicenseBack.path,
  ));

  // Trailer Fields
  request.fields['trailer[model]'] = trailerModel;
  request.fields['trailer[year]'] = trailerYear.toString();
  request.fields['trailer[license_plate]'] = trailerLicensePlate;
  request.fields['trailer[chassis_number]'] = trailerChassisNumber;
  request.fields['trailer[number_of_axles]'] = trailerAxles.toString();
  request.fields['trailer[max_load]'] = trailerMaxLoad.toString();
  request.fields['trailer[length]'] = trailerLength.toString();

  // Trailer Photos
  request.files.add(await http.MultipartFile.fromPath(
    'trailer[photos][license_front]',
    trailerLicenseFront.path,
  ));
  request.files.add(await http.MultipartFile.fromPath(
    'trailer[photos][license_back]',
    trailerLicenseBack.path,
  ));

  // Four Sides Photos (Optional)
  if (fourSidesPhotos != null && fourSidesPhotos.isNotEmpty) {
    for (int i = 0; i < fourSidesPhotos.length && i < 4; i++) {
      request.files.add(await http.MultipartFile.fromPath(
        'photos[four_sides][$i]',
        fourSidesPhotos[i].path,
      ));
    }
  }

  var response = await request.send();
  var responseBody = await response.stream.bytesToString();
  
  if (response.statusCode == 201) {
    return jsonDecode(responseBody);
  } else {
    throw Exception('Failed to register vehicle: $responseBody');
  }
}
```

#### Response (201 Created):

```json
{
  "success": true,
  "message": "Vehicle created successfully",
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
    "verification_status": "pending",
    "head": {
      "id": 47,
      "model": "Actros 1845",
      "year": 2024,
      "license_plate": "ABC-1234",
      "vin": null,
      "chassis_number": "CH123456789",
      "engine_number": "OM471LA.6-123456",
      "part_type": "head",
      "number_of_axles": 3,
      "max_load": 25.5,
      "length": 6.5,
      "fuel_type": null,
      "transmission": null,
      "photos": {
        "license_front": "https://example.com/photos/head-license-front.jpg",
        "license_back": "https://example.com/photos/head-license-back.jpg"
      },
      "features": null,
      "notes": null,
      "created_at": "2024-01-15T10:30:00Z",
      "updated_at": "2024-01-15T10:30:00Z"
    },
    "trailer": {
      "id": 48,
      "model": "Cargobull 24T",
      "year": 2024,
      "license_plate": "XYZ-5678",
      "vin": null,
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
      "features": null,
      "notes": null,
      "created_at": "2024-01-15T10:30:00Z",
      "updated_at": "2024-01-15T10:30:00Z"
    }
  }
}
```

---

### 📥 2. عرض مركبات سائق / Get Driver Vehicles

#### Request:
```dart
Future<List<Map<String, dynamic>>> getDriverVehicles({
  required String token,
  required int driverId,
}) async {
  final response = await http.get(
    Uri.parse('https://your-domain.com/api/v1/drivers/$driverId/vehicles'),
    headers: {
      'Authorization': 'Bearer $token',
      'Accept': 'application/json',
    },
  );

  if (response.statusCode == 200) {
    final data = jsonDecode(response.body);
    return List<Map<String, dynamic>>.from(data['data']);
  } else {
    throw Exception('Failed to load vehicles');
  }
}
```

#### Response (200 OK):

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
        "chassis_number": "CH123456789",
        "engine_number": "OM471LA.6-123456",
        "part_type": "head",
        "number_of_axles": 3,
        "max_load": 25.5,
        "length": 6.5,
        "photos": {
          "license_front": "https://example.com/photos/head-license-front.jpg",
          "license_back": "https://example.com/photos/head-license-back.jpg"
        },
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
        "created_at": "2024-01-15T10:30:00Z",
        "updated_at": "2024-01-20T14:20:00Z"
      }
    }
  ]
}
```

---

### 📥 3. عرض مركبة واحدة / Get Single Vehicle

#### Request:
```dart
Future<Map<String, dynamic>> getVehicle({
  required String token,
  required int vehicleId,
}) async {
  final response = await http.get(
    Uri.parse('https://your-domain.com/api/v1/vehicles/$vehicleId'),
    headers: {
      'Authorization': 'Bearer $token',
      'Accept': 'application/json',
    },
  );

  if (response.statusCode == 200) {
    final data = jsonDecode(response.body);
    return data['data'];
  } else {
    throw Exception('Failed to load vehicle');
  }
}
```

#### Response (200 OK):
نفس تنسيق الاستجابة السابقة (نفس تنسيق مركبة واحدة من القائمة)

---

### 🔄 4. تحديث مركبة / Update Vehicle

#### Request:
```dart
Future<Map<String, dynamic>> updateVehicle({
  required String token,
  required int vehicleId,
  String? make,
  String? color,
  int? vehicleTypeId,
  // Head updates
  String? headModel,
  int? headYear,
  String? headLicensePlate,
  File? headLicenseFront,
  File? headLicenseBack,
  // Trailer updates
  String? trailerModel,
  int? trailerYear,
  String? trailerLicensePlate,
  File? trailerLicenseFront,
  File? trailerLicenseBack,
}) async {
  var request = http.MultipartRequest(
    'PUT',
    Uri.parse('https://your-domain.com/api/v1/vehicles/composite/$vehicleId'),
  );

  request.headers['Authorization'] = 'Bearer $token';
  request.headers['Accept'] = 'application/json';

  // Add only fields that are provided
  if (make != null) request.fields['make'] = make;
  if (color != null) request.fields['color'] = color;
  if (vehicleTypeId != null) request.fields['vehicle_type_id'] = vehicleTypeId.toString();

  if (headModel != null) request.fields['head[model]'] = headModel;
  if (headYear != null) request.fields['head[year]'] = headYear.toString();
  if (headLicensePlate != null) request.fields['head[license_plate]'] = headLicensePlate;

  if (headLicenseFront != null) {
    request.files.add(await http.MultipartFile.fromPath(
      'head[photos][license_front]',
      headLicenseFront.path,
    ));
  }

  if (headLicenseBack != null) {
    request.files.add(await http.MultipartFile.fromPath(
      'head[photos][license_back]',
      headLicenseBack.path,
    ));
  }

  if (trailerModel != null) request.fields['trailer[model]'] = trailerModel;
  if (trailerYear != null) request.fields['trailer[year]'] = trailerYear.toString();
  if (trailerLicensePlate != null) request.fields['trailer[license_plate]'] = trailerLicensePlate;

  if (trailerLicenseFront != null) {
    request.files.add(await http.MultipartFile.fromPath(
      'trailer[photos][license_front]',
      trailerLicenseFront.path,
    ));
  }

  if (trailerLicenseBack != null) {
    request.files.add(await http.MultipartFile.fromPath(
      'trailer[photos][license_back]',
      trailerLicenseBack.path,
    ));
  }

  var response = await request.send();
  var responseBody = await response.stream.bytesToString();

  if (response.statusCode == 200) {
    return jsonDecode(responseBody);
  } else {
    throw Exception('Failed to update vehicle: $responseBody');
  }
}
```

#### Response (200 OK):
نفس تنسيق الاستجابة عند التسجيل

---

### 🗑️ 5. حذف مركبة / Delete Vehicle

#### Request:
```dart
Future<void> deleteVehicle({
  required String token,
  required int vehicleId,
}) async {
  final response = await http.delete(
    Uri.parse('https://your-domain.com/api/v1/vehicles/composite/$vehicleId'),
    headers: {
      'Authorization': 'Bearer $token',
      'Accept': 'application/json',
    },
  );

  if (response.statusCode != 200 && response.statusCode != 204) {
    throw Exception('Failed to delete vehicle');
  }
}
```

#### Response (200 OK):
```json
{
  "success": true,
  "message": "Vehicle deleted successfully"
}
```

---

### ⭐ 6. تعيين مركبة كأساسية / Set Primary Vehicle

#### Request:
```dart
Future<Map<String, dynamic>> setPrimaryVehicle({
  required String token,
  required int vehicleId,
}) async {
  final response = await http.post(
    Uri.parse('https://your-domain.com/api/v1/vehicles/$vehicleId/set-primary'),
    headers: {
      'Authorization': 'Bearer $token',
      'Accept': 'application/json',
    },
  );

  if (response.statusCode == 200) {
    return jsonDecode(response.body);
  } else {
    throw Exception('Failed to set primary vehicle');
  }
}
```

#### Response (200 OK):
نفس تنسيق الاستجابة عند عرض مركبة واحدة

---

## 📝 ملاحظات مهمة / Important Notes

### 1. الصلاحيات / Authorization
- جميع APIs تتطلب تسجيل دخول (Bearer Token)
- السائق يمكنه فقط إدارة مركباته الخاصة
- `driver_id` في الطلب يجب أن يكون رقم السائق المسجل دخوله

### 2. الصور / Images
- جميع الصور تُرسل كـ `multipart/form-data`
- الصور المطلوبة:
  - رخصة الرأس (أمام + خلف)
  - رخصة المقطورة (أمام + خلف)
  - صور الأربع جوانب (اختياري)

### 3. الأخطاء / Errors

#### 400 Bad Request:
```json
{
  "success": false,
  "message": "Vehicle is not a head or has no trailer"
}
```

#### 401 Unauthorized:
```json
{
  "message": "Unauthenticated"
}
```

#### 403 Forbidden:
```json
{
  "success": false,
  "message": "You can only manage your own vehicles"
}
```

#### 404 Not Found:
```json
{
  "success": false,
  "message": "Vehicle not found"
}
```

#### 422 Validation Error:
```json
{
  "success": false,
  "message": "The given data was invalid.",
  "errors": {
    "head[license_plate": ["The head license plate has already been taken."],
    "trailer[chassis_number": ["The trailer chassis number field is required."]
  }
}
```

---

## 🎯 نموذج بيانات كامل / Complete Data Model

```dart
class Vehicle {
  final int driverId;
  final String make;
  final String? color;
  final int vehicleTypeId;
  final VehicleType? vehicleType;
  final bool isPrimary;
  final String status;
  final String verificationStatus;
  final VehicleHead head;
  final VehicleTrailer trailer;

  Vehicle({
    required this.driverId,
    required this.make,
    this.color,
    required this.vehicleTypeId,
    this.vehicleType,
    required this.isPrimary,
    required this.status,
    required this.verificationStatus,
    required this.head,
    required this.trailer,
  });

  factory Vehicle.fromJson(Map<String, dynamic> json) {
    return Vehicle(
      driverId: json['driver_id'],
      make: json['make'],
      color: json['color'],
      vehicleTypeId: json['vehicle_type_id'],
      vehicleType: json['vehicle_type'] != null
          ? VehicleType.fromJson(json['vehicle_type'])
          : null,
      isPrimary: json['is_primary'] ?? false,
      status: json['status'],
      verificationStatus: json['verification_status'],
      head: VehicleHead.fromJson(json['head']),
      trailer: VehicleTrailer.fromJson(json['trailer']),
    );
  }
}

class VehicleHead {
  final int id;
  final String model;
  final int year;
  final String licensePlate;
  final String chassisNumber;
  final String engineNumber;
  final int numberOfAxles;
  final double maxLoad;
  final double length;
  final Map<String, String>? photos;

  VehicleHead({
    required this.id,
    required this.model,
    required this.year,
    required this.licensePlate,
    required this.chassisNumber,
    required this.engineNumber,
    required this.numberOfAxles,
    required this.maxLoad,
    required this.length,
    this.photos,
  });

  factory VehicleHead.fromJson(Map<String, dynamic> json) {
    return VehicleHead(
      id: json['id'],
      model: json['model'],
      year: json['year'],
      licensePlate: json['license_plate'],
      chassisNumber: json['chassis_number'],
      engineNumber: json['engine_number'],
      numberOfAxles: json['number_of_axles'],
      maxLoad: (json['max_load'] as num).toDouble(),
      length: (json['length'] as num).toDouble(),
      photos: json['photos'] != null
          ? Map<String, String>.from(json['photos'])
          : null,
    );
  }
}

class VehicleTrailer {
  final int id;
  final String model;
  final int year;
  final String licensePlate;
  final String chassisNumber;
  final int numberOfAxles;
  final double maxLoad;
  final double length;
  final Map<String, String>? photos;

  VehicleTrailer({
    required this.id,
    required this.model,
    required this.year,
    required this.licensePlate,
    required this.chassisNumber,
    required this.numberOfAxles,
    required this.maxLoad,
    required this.length,
    this.photos,
  });

  factory VehicleTrailer.fromJson(Map<String, dynamic> json) {
    return VehicleTrailer(
      id: json['id'],
      model: json['model'],
      year: json['year'],
      licensePlate: json['license_plate'],
      chassisNumber: json['chassis_number'],
      numberOfAxles: json['number_of_axles'],
      maxLoad: (json['max_load'] as num).toDouble(),
      length: (json['length'] as num).toDouble(),
      photos: json['photos'] != null
          ? Map<String, String>.from(json['photos'])
          : null,
    );
  }
}

class VehicleType {
  final int id;
  final String name;
  final String nameAr;

  VehicleType({
    required this.id,
    required this.name,
    required this.nameAr,
  });

  factory VehicleType.fromJson(Map<String, dynamic> json) {
    return VehicleType(
      id: json['id'],
      name: json['name'],
      nameAr: json['name_ar'],
    );
  }
}
```

---

## ✅ Checklist للمبرمج / Developer Checklist

- [ ] إعداد HTTP Client مع Bearer Token Authentication
- [ ] إعداد MultipartRequest للصور
- [ ] إنشاء Models للبيانات (Vehicle, VehicleHead, VehicleTrailer)
- [ ] معالجة الأخطاء (401, 403, 404, 422)
- [ ] اختبار جميع APIs
- [ ] معالجة الصور (اختيار من المعرض، ضغط، رفع)
- [ ] عرض البيانات في UI
- [ ] إضافة Loading States
- [ ] إضافة Error Handling

---

## 📞 للاستفسارات / For Questions

إذا كان لديك أي استفسار، يرجى التواصل مع فريق Backend.

If you have any questions, please contact the Backend team.
