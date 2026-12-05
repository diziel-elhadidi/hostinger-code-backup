# Driver API Payload Documentation

## إنشاء سائق جديد (Create Driver)

### Endpoint
```
POST /api/v1/drivers
```

### Headers
```
Content-Type: multipart/form-data
Authorization: Bearer {token}
Accept-Language: ar|en
```

### Payload الكامل

#### الحقول المطلوبة (Required)
- `name` (string, required_if:user_id,null) - اسم السائق
- `email` (string, required_if:user_id,null, unique:users) - البريد الإلكتروني
- `password` (string, required_if:user_id,null, min:8) - كلمة المرور
- `password_confirmation` (string, required_if:password) - تأكيد كلمة المرور

#### الحقول الاختيارية (Optional)

##### معلومات المستخدم (User Information)
- `user_id` (integer, nullable) - ID المستخدم الموجود (إذا كان موجوداً)
- `phone` (string, nullable, max:20) - رقم الهاتف
- `photo` (file, nullable, image, max:5MB) - صورة السائق
- `photo_url` (string, nullable, url) - رابط الصورة
- `date_of_birth` (date, nullable, before:today) - تاريخ الميلاد
- `gender` (string, nullable, in:male,female,other) - الجنس
- `city` (string, nullable) - المدينة
- `state` (string, nullable) - المحافظة/الولاية
- `postal_code` (string, nullable, max:20) - الرمز البريدي
- `country` (string, nullable, max:50) - الدولة

##### معلومات السائق الجديدة (New Driver Fields) ⭐
- `address` (text, nullable) - **العنوان** (text field)
- `governorate_id` (integer, nullable, exists:governorates,id) - **المحافظة** (dropdown - اختر من قائمة المحافظات)
- `driver_type` (string, nullable, max:50) - **نوع السائق** (text field)
- `license_degree` (string, nullable, max:50) - **درجة الرخصة** (text field)
- `national_id` (string, nullable, max:20, unique:drivers) - **الرقم القومي** (text field)
- `criminal_record_file` (file, nullable, pdf|jpg|jpeg|png|doc|docx, max:10MB) - **ملف الصحيفة الجنائية** (file upload)
- `drug_test_file` (file, nullable, pdf|jpg|jpeg|png|doc|docx, max:10MB) - **ملف فحص المخدرات** (file upload)

##### معلومات الاتصال الطارئ (Emergency Contact)
- `emergency_contact_name` (string, nullable, max:255) - اسم جهة الاتصال الطارئ
- `emergency_contact_phone` (string, nullable, max:20) - رقم هاتف جهة الاتصال الطارئ

##### معلومات الرخصة (License Information)
- `license_number` (string, nullable, max:50) - رقم الرخصة
- `license_class` (string, nullable, max:20) - فئة الرخصة
- `license_type` (string, nullable, max:20) - نوع الرخصة
- `license_issue_date` (date, nullable) - تاريخ إصدار الرخصة
- `license_expiry_date` (date, nullable, after:today) - تاريخ انتهاء الرخصة
- `license_issuing_state` (string, nullable, max:50) - ولاية إصدار الرخصة
- `license_issuing_country` (string, nullable, max:3, default:US) - دولة إصدار الرخصة

##### الحالة (Status)
- `status` (string, nullable, in:pending,verified,rejected,suspended) - حالة السائق
- `availability_status` (string, nullable, in:available,busy,offline) - حالة التوفر

##### الفحص الجنائي والفحص المخدرات (Background & Drug Test)
- `background_check_status` (string, nullable, in:pending,passed,failed) - حالة الفحص الجنائي
- `background_check_date` (date, nullable) - تاريخ الفحص الجنائي
- `drug_test_status` (string, nullable, in:pending,passed,failed) - حالة فحص المخدرات
- `drug_test_date` (date, nullable) - تاريخ فحص المخدرات

##### التأمين (Insurance)
- `insurance_provider` (string, nullable, max:100) - مزود التأمين
- `insurance_policy_number` (string, nullable, max:50) - رقم بوليصة التأمين
- `insurance_expiry_date` (date, nullable, after:today) - تاريخ انتهاء التأمين

##### الحساب البنكي (Bank Account)
- `bank_name` (string, nullable, max:100) - اسم البنك
- `bank_account_holder` (string, nullable, max:255) - حامل الحساب
- `bank_account_number_encrypted` (string, nullable, max:255) - رقم الحساب (مشفر)
- `bank_routing_number` (string, nullable, max:20) - رقم التوجيه

##### المستندات (Documents)
- `documents` (array, nullable, max:20) - مصفوفة المستندات
  - `documents[].file` (file, required) - ملف المستند
  - `documents[].type` (string, required) - نوع المستند
  - `documents[].category` (string, nullable) - فئة المستند
  - `documents[].document_number` (string, nullable) - رقم المستند
  - `documents[].issue_date` (date, nullable) - تاريخ الإصدار
  - `documents[].expiry_date` (date, nullable, after:issue_date) - تاريخ الانتهاء
  - `documents[].issuing_authority` (string, nullable) - الجهة المصدرة
  - `documents[].is_required` (boolean, nullable) - هل المستند مطلوب
  - `documents[].is_sensitive` (boolean, nullable) - هل المستند حساس

### مثال Payload (JSON for reference - but use multipart/form-data)

```json
{
  "name": "أحمد محمد",
  "email": "ahmed@example.com",
  "password": "password123",
  "password_confirmation": "password123",
  "phone": "+201234567890",
  "date_of_birth": "1990-01-15",
  "gender": "male",
  "address": "123 شارع التحرير، المنيل",
  "governorate_id": 1,
  "driver_type": "خاص",
  "license_degree": "درجة أولى",
  "national_id": "29001150123456",
  "emergency_contact_name": "محمد أحمد",
  "emergency_contact_phone": "+201234567891",
  "license_number": "DL123456",
  "license_class": "B",
  "license_type": "رخصة قيادة خاصة",
  "license_degree": "درجة أولى",
  "license_issue_date": "2020-01-15",
  "license_expiry_date": "2025-01-15",
  "license_issuing_state": "القاهرة",
  "license_issuing_country": "EG",
  "background_check_status": "pending",
  "background_check_date": "2024-01-01",
  "drug_test_status": "pending",
  "drug_test_date": "2024-01-01",
  "insurance_provider": "شركة التأمين",
  "insurance_policy_number": "POL123456",
  "insurance_expiry_date": "2025-12-31",
  "bank_name": "البنك الأهلي",
  "bank_account_holder": "أحمد محمد",
  "bank_account_number_encrypted": "****1234",
  "bank_routing_number": "123456"
}
```

### مثال Payload باستخدام FormData (multipart/form-data)

```javascript
const formData = new FormData();

// User fields
formData.append('name', 'أحمد محمد');
formData.append('email', 'ahmed@example.com');
formData.append('password', 'password123');
formData.append('password_confirmation', 'password123');
formData.append('phone', '+201234567890');
formData.append('date_of_birth', '1990-01-15');
formData.append('gender', 'male');

// New Driver fields ⭐
formData.append('address', '123 شارع التحرير، المنيل');
formData.append('governorate_id', '1'); // ID من قائمة المحافظات
formData.append('driver_type', 'خاص');
formData.append('license_degree', 'درجة أولى');
formData.append('national_id', '29001150123456');

// Files ⭐
const criminalRecordFile = document.querySelector('#criminal_record_file').files[0];
const drugTestFile = document.querySelector('#drug_test_file').files[0];
formData.append('criminal_record_file', criminalRecordFile);
formData.append('drug_test_file', drugTestFile);

// License fields
formData.append('license_number', 'DL123456');
formData.append('license_class', 'B');
formData.append('license_type', 'رخصة قيادة خاصة');
formData.append('license_issue_date', '2020-01-15');
formData.append('license_expiry_date', '2025-01-15');

// Photo
const photo = document.querySelector('#photo').files[0];
if (photo) {
  formData.append('photo', photo);
}
```

---

## تحديث سائق (Update Driver)

### Endpoint
```
PUT /api/v1/drivers/{driver}
PATCH /api/v1/drivers/{driver}
```

### Headers
```
Content-Type: multipart/form-data
Authorization: Bearer {token}
Accept-Language: ar|en
```

### Payload

جميع الحقول اختيارية (nullable) في التحديث.

**ملاحظة مهمة:** عند تحديث `national_id`، يجب استخدام القاعدة:
```
national_id (unique:drivers,national_id,{driver_id})
```

### مثال Update Payload

```javascript
const formData = new FormData();

// Update address
formData.append('address', '456 شارع الجيزة، المهندسين');

// Update governorate
formData.append('governorate_id', '2'); // تغيير المحافظة

// Update driver type
formData.append('driver_type', 'عمومي');

// Update files (سيتم حذف الملفات القديمة تلقائياً)
const newCriminalRecordFile = document.querySelector('#criminal_record_file').files[0];
const newDrugTestFile = document.querySelector('#drug_test_file').files[0];
if (newCriminalRecordFile) {
  formData.append('criminal_record_file', newCriminalRecordFile);
}
if (newDrugTestFile) {
  formData.append('drug_test_file', newDrugTestFile);
}
```

---

## الحصول على قائمة المحافظات

### Endpoint
```
GET /api/v1/governorates
```

### Response Example
```json
{
  "success": true,
  "message": "Governorates retrieved successfully",
  "data": [
    {
      "id": 1,
      "name_ar": "القاهرة",
      "name_en": "Cairo",
      "code": "CA",
      "is_active": true,
      "sort_order": 1
    },
    {
      "id": 2,
      "name_ar": "الجيزة",
      "name_en": "Giza",
      "code": "GZ",
      "is_active": true,
      "sort_order": 2
    }
  ]
}
```

---

## ملاحظات مهمة

1. **نوع المحتوى:** استخدم `multipart/form-data` عند رفع الملفات
2. **حجم الملفات:** الحد الأقصى لكل ملف هو 10MB
3. **صيغ الملفات المقبولة:** PDF, JPG, JPEG, PNG, DOC, DOCX
4. **حقول فريدة:** `national_id` يجب أن يكون فريداً لكل سائق
5. **المحافظات:** استخدم `governorate_id` من قائمة المحافظات المتاحة
6. **حذف الملفات:** عند رفع ملفات جديدة في التحديث، سيتم حذف الملفات القديمة تلقائياً

---

## Response Examples

### Success Response (201 Created)
```json
{
  "success": true,
  "message": "Driver created successfully",
  "data": {
    "id": 1,
    "user_id": 1,
    "address": "123 شارع التحرير، المنيل",
    "governorate_id": 1,
    "governorate": {
      "id": 1,
      "name_ar": "القاهرة",
      "name_en": "Cairo",
      "code": "CA"
    },
    "driver_type": "خاص",
    "license_degree": "درجة أولى",
    "national_id": "29001150123456",
    "criminal_record_file": "drivers/criminal_records/abc123.pdf",
    "drug_test_file": "drivers/drug_tests/xyz789.pdf",
    "status": "pending",
    "created_at": "2026-01-19T20:00:00.000000Z",
    "updated_at": "2026-01-19T20:00:00.000000Z"
  }
}
```

### Error Response (422 Validation Error)
```json
{
  "success": false,
  "message": "The given data was invalid.",
  "errors": {
    "national_id": [
      "The national id has already been taken."
    ],
    "governorate_id": [
      "The selected governorate id is invalid."
    ]
  }
}
```

