# 📋 الـ Payload الكامل لتسجيل السائق (Register Driver)

## 🔗 Endpoint
```
POST /api/v1/driver/register
```

## 📦 Content-Type
```
multipart/form-data
```
(لأن الطلب يحتوي على ملفات)

---

## ✅ الحقول المطلوبة (Required)

| الحقل | النوع | الوصف | مثال |
|------|------|------|------|
| `name` | string | اسم السائق | "أحمد محمد علي" |
| `phone` | string | رقم الهاتف (10-20 حرف) | "01234567890" |
| `password` | string | كلمة المرور (8 أحرف على الأقل) | "password123" |
| `password_confirmation` | string | تأكيد كلمة المرور | "password123" |
| `otp_code` | string | كود OTP (4 أرقام) | "1234" |

---

## 📝 الحقول الاختيارية (Optional)

### معلومات المستخدم (User Information)

| الحقل | النوع | الوصف | مثال |
|------|------|------|------|
| `email` | string | البريد الإلكتروني | "ahmed@example.com" |
| `photo_url` | string (URL) | رابط الصورة الشخصية | "https://example.com/photo.jpg" |
| `date_of_birth` | date | تاريخ الميلاد | "1990-01-01" |
| `gender` | string | الجنس (male/female/other) | "male" |
| `city` | string | المدينة | "القاهرة" |
| `state` | string | المحافظة/الولاية | "القاهرة" |
| `postal_code` | string | الرمز البريدي | "12345" |
| `country` | string | الدولة | "مصر" |

### معلومات السائق (Driver Information)

| الحقل | النوع | الوصف | مثال |
|------|------|------|------|
| `address` | string (text) | عنوان السائق الكامل | "123 شارع التحرير، القاهرة" |
| `governorate_id` | integer | معرف المحافظة (من جدول governorates) | 1 |
| `driver_type` | string | نوع السائق (محلي/دولي) | "محلي" |
| `national_id` | string | الرقم القومي | "12345678901234" |
| `emergency_contact_name` | string | اسم جهة الاتصال للطوارئ | "محمد أحمد" |
| `emergency_contact_phone` | string | رقم هاتف جهة الاتصال للطوارئ | "01234567891" |
| `license_number` | string | رقم رخصة القيادة | "123456789" |
| `license_class` | string | فئة الرخصة | "B" |
| `license_type` | string | نوع الرخصة | "commercial" |
| `license_degree` | string | درجة الرخصة | "أولى" |
| `license_issue_date` | date | تاريخ إصدار الرخصة | "2020-01-01" |
| `license_expiry_date` | date | تاريخ انتهاء الرخصة | "2025-01-01" |
| `license_issuing_state` | string | ولاية/محافظة إصدار الرخصة | "القاهرة" |
| `license_issuing_country` | string | دولة إصدار الرخصة (3 أحرف) | "EGY" |

---

## 📄 المستندات (Documents)

يمكن رفع **حتى 20 مستند** في طلب واحد.

### مواصفات المستندات:
- **عدد الملفات:** حتى 20 ملف
- **حجم كل ملف:** حتى 10 ميجابايت (10MB)
- **الصيغ المدعومة:** PDF, JPG, JPEG, PNG, DOC, DOCX

### هيكل المستند:

```json
{
  "documents[0][file]": "FILE_OBJECT",
  "documents[0][type]": "drivers_license",
  "documents[0][category]": "license",
  "documents[0][document_number]": "123456",
  "documents[0][issue_date]": "2020-01-01",
  "documents[0][expiry_date]": "2025-01-01",
  "documents[0][issuing_authority]": "وزارة الداخلية",
  "documents[0][is_required]": true,
  "documents[0][is_sensitive]": false,
  "documents[0][metadata]": {
    "notes": "ملاحظات إضافية"
  }
}
```

### الحقول المطلوبة في المستند:
- `documents[N][file]` - الملف (مطلوب)
- `documents[N][type]` - نوع المستند (مطلوب)

### الحقول الاختيارية في المستند:
- `documents[N][category]` - الفئة
- `documents[N][document_number]` - رقم المستند
- `documents[N][issue_date]` - تاريخ الإصدار
- `documents[N][expiry_date]` - تاريخ الانتهاء
- `documents[N][issuing_authority]` - الجهة المصدرة
- `documents[N][is_required]` - هل مطلوب (boolean)
- `documents[N][is_sensitive]` - هل حساس (boolean)
- `documents[N][metadata]` - بيانات إضافية (object)

### أنواع المستندات المدعومة (Document Types):
- `drivers_license` - رخصة القيادة
- `vehicle_registration` - رخصة المركبة
- `insurance_certificate` - شهادة التأمين
- `background_check` - الفحص الجنائي
- `drug_test` - فحص المخدرات
- `vehicle_inspection` - فحص المركبة
- `profile_photo` - صورة الملف الشخصي
- `vehicle_photo` - صورة المركبة
- `bank_statement` - كشف حساب بنكي
- `tax_document` - مستند ضريبي
- `identity_proof` - إثبات الهوية
- `address_proof` - إثبات العنوان
- `medical_certificate` - شهادة طبية
- `commercial_license` - رخصة تجارية
- `vehicle_permit` - تصريح المركبة
- `other` - أخرى

---

## 📋 مثال JSON كامل

```json
{
  "name": "أحمد محمد علي",
  "phone": "01234567890",
  "password": "password123",
  "password_confirmation": "password123",
  "otp_code": "1234",
  
  "email": "ahmed@example.com",
  "photo_url": "https://example.com/photo.jpg",
  "date_of_birth": "1990-01-01",
  "gender": "male",
  "city": "القاهرة",
  "state": "القاهرة",
  "postal_code": "12345",
  "country": "مصر",
  
  "address": "123 شارع التحرير، القاهرة",
  "governorate_id": 1,
  "driver_type": "محلي",
  "national_id": "12345678901234",
  "emergency_contact_name": "محمد أحمد",
  "emergency_contact_phone": "01234567891",
  "license_number": "123456789",
  "license_class": "B",
  "license_type": "commercial",
  "license_degree": "أولى",
  "license_issue_date": "2020-01-01",
  "license_expiry_date": "2025-01-01",
  "license_issuing_state": "القاهرة",
  "license_issuing_country": "EGY",
  
  "documents": [
    {
      "file": "FILE_OBJECT_1",
      "type": "drivers_license",
      "category": "license",
      "document_number": "123456",
      "issue_date": "2020-01-01",
      "expiry_date": "2025-01-01",
      "issuing_authority": "وزارة الداخلية",
      "is_required": true,
      "is_sensitive": false,
      "metadata": {
        "notes": "رخصة قيادة سارية"
      }
    }
  ]
}
```

---

## 🔧 مثال باستخدام JavaScript (FormData)

```javascript
const formData = new FormData();

// ========== الحقول المطلوبة ==========
formData.append('name', 'أحمد محمد علي');
formData.append('phone', '01234567890');
formData.append('password', 'password123');
formData.append('password_confirmation', 'password123');
formData.append('otp_code', '1234');

// ========== معلومات المستخدم (اختياري) ==========
formData.append('email', 'ahmed@example.com');
formData.append('photo_url', 'https://example.com/photo.jpg');
formData.append('date_of_birth', '1990-01-01');
formData.append('gender', 'male');
formData.append('city', 'القاهرة');
formData.append('state', 'القاهرة');
formData.append('postal_code', '12345');
formData.append('country', 'مصر');

// ========== معلومات السائق (اختياري) ==========
formData.append('address', '123 شارع التحرير، القاهرة');
formData.append('governorate_id', '1');
formData.append('driver_type', 'محلي');
formData.append('national_id', '12345678901234');
formData.append('emergency_contact_name', 'محمد أحمد');
formData.append('emergency_contact_phone', '01234567891');
formData.append('license_number', '123456789');
formData.append('license_class', 'B');
formData.append('license_type', 'commercial');
formData.append('license_degree', 'أولى');
formData.append('license_issue_date', '2020-01-01');
formData.append('license_expiry_date', '2025-01-01');
formData.append('license_issuing_state', 'القاهرة');
formData.append('license_issuing_country', 'EGY');

// ========== المستندات (حتى 20 ملف) ==========
formData.append('documents[0][file]', file1);
formData.append('documents[0][type]', 'drivers_license');
formData.append('documents[0][category]', 'license');
formData.append('documents[0][document_number]', '123456');
formData.append('documents[0][issue_date]', '2020-01-01');
formData.append('documents[0][expiry_date]', '2025-01-01');
formData.append('documents[0][issuing_authority]', 'وزارة الداخلية');
formData.append('documents[0][is_required]', 'true');
formData.append('documents[0][is_sensitive]', 'false');

// يمكن إضافة مستندات أخرى حتى documents[19]
formData.append('documents[1][file]', file2);
formData.append('documents[1][type]', 'vehicle_registration');

// ========== إرسال الطلب ==========
fetch('/api/v1/driver/register', {
    method: 'POST',
    body: formData,
    headers: {
        'Accept-Language': 'ar'
    }
})
.then(response => response.json())
.then(data => console.log(data))
.catch(error => console.error('Error:', error));
```

---

## 📝 مثال باستخدام cURL

```bash
curl -X POST "https://your-domain.com/api/v1/driver/register" \
  -H "Accept-Language: ar" \
  -F "name=أحمد محمد علي" \
  -F "phone=01234567890" \
  -F "password=password123" \
  -F "password_confirmation=password123" \
  -F "otp_code=1234" \
  -F "email=ahmed@example.com" \
  -F "date_of_birth=1990-01-01" \
  -F "gender=male" \
  -F "city=القاهرة" \
  -F "state=القاهرة" \
  -F "country=مصر" \
  -F "address=123 شارع التحرير، القاهرة" \
  -F "governorate_id=1" \
  -F "driver_type=محلي" \
  -F "national_id=12345678901234" \
  -F "emergency_contact_name=محمد أحمد" \
  -F "emergency_contact_phone=01234567891" \
  -F "license_number=123456789" \
  -F "license_class=B" \
  -F "license_type=commercial" \
  -F "license_degree=أولى" \
  -F "license_issue_date=2020-01-01" \
  -F "license_expiry_date=2025-01-01" \
  -F "license_issuing_state=القاهرة" \
  -F "license_issuing_country=EGY" \
  -F "documents[0][file]=@/path/to/drivers_license.pdf" \
  -F "documents[0][type]=drivers_license" \
  -F "documents[0][category]=license" \
  -F "documents[0][document_number]=123456" \
  -F "documents[0][issue_date]=2020-01-01" \
  -F "documents[0][expiry_date]=2025-01-01" \
  -F "documents[0][issuing_authority]=وزارة الداخلية" \
  -F "documents[0][is_required]=true"
```

---

## ⚠️ ملاحظات مهمة

1. **OTP:** يجب إرسال OTP أولاً من `/api/v1/driver/send-otp` قبل استخدام هذا الـ endpoint
2. **Content-Type:** يجب أن يكون `multipart/form-data` (يتم تلقائياً مع FormData)
3. **عدد الملفات:** حتى 20 ملف في طلب واحد
4. **حجم الملف:** كل ملف حتى 10 ميجابايت
5. **الصيغ المدعومة:** PDF, JPG, JPEG, PNG, DOC, DOCX
6. **Transaction:** العملية كلها تتم في Transaction واحد - إذا فشل رفع أي ملف، يتم التراجع عن كل شيء
7. **التسجيل التلقائي:** بعد التسجيل الناجح، يتم تسجيل دخول السائق تلقائياً

---

## 📊 ملخص الأرقام

| العنصر | القيمة |
|--------|--------|
| **عدد الملفات الأقصى** | **20 ملف** |
| **حجم كل ملف** | حتى 10 ميجابايت |
| **الصيغ المدعومة** | PDF, JPG, JPEG, PNG, DOC, DOCX |
| **أنواع المستندات** | 16 نوع مختلف |
| **Rate Limit** | 3 طلبات في الدقيقة |
| **Transaction** | نعم (كل شيء أو لا شيء) |

---

## ✅ الحقول الجديدة المضافة

تم إضافة الحقول التالية حديثاً:
- ✅ `governorate_id` - المحافظة
- ✅ `driver_type` - نوع السائق (محلي/دولي)
- ✅ `national_id` - الرقم القومي
- ✅ `license_degree` - درجة الرخصة
- ✅ `address` - العنوان (نُقل من user إلى driver)


