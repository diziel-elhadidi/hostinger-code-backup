# مثال كامل لـ Payload التسجيل (FormData)

## 📋 ملاحظة مهمة
هذا الـ payload يستخدم `multipart/form-data` لأن الطلب يحتوي على ملفات.

---

## 🔧 مثال باستخدام JavaScript (FormData)

```javascript
const formData = new FormData();

// ========== الحقول المطلوبة (Required) ==========
formData.append('name', 'أحمد محمد علي');
formData.append('phone', '01234567890');
formData.append('password', 'password123');
formData.append('password_confirmation', 'password123');
formData.append('otp_code', '1234');

// ========== معلومات المستخدم (اختياري) ==========
formData.append('email', 'ahmed@example.com');
formData.append('photo_url', 'https://example.com/photo.jpg');
formData.append('date_of_birth', '1990-01-01');
formData.append('gender', 'male'); // male, female, other
formData.append('address', '123 شارع التحرير، القاهرة');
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

// ========== المستندات (Documents) - حتى 20 ملف ==========

// مستند 1: رخصة القيادة
formData.append('documents[0][file]', file1); // File object
formData.append('documents[0][type]', 'drivers_license');
formData.append('documents[0][category]', 'license');
formData.append('documents[0][document_number]', '123456');
formData.append('documents[0][issue_date]', '2020-01-01');
formData.append('documents[0][expiry_date]', '2025-01-01');
formData.append('documents[0][issuing_authority]', 'وزارة الداخلية');
formData.append('documents[0][is_required]', 'true');
formData.append('documents[0][is_sensitive]', 'false');

// مستند 2: رخصة المركبة
formData.append('documents[1][file]', file2); // File object
formData.append('documents[1][type]', 'vehicle_registration');
formData.append('documents[1][category]', 'vehicle');
formData.append('documents[1][document_number]', 'VH-789');
formData.append('documents[1][issue_date]', '2021-01-01');
formData.append('documents[1][expiry_date]', '2026-01-01');
formData.append('documents[1][issuing_authority]', 'إدارة المرور');
formData.append('documents[1][is_required]', 'true');

// مستند 3: شهادة التأمين
formData.append('documents[2][file]', file3); // File object
formData.append('documents[2][type]', 'insurance_certificate');
formData.append('documents[2][category]', 'insurance');
formData.append('documents[2][document_number]', 'INS-456');
formData.append('documents[2][issue_date]', '2023-01-01');
formData.append('documents[2][expiry_date]', '2024-01-01');
formData.append('documents[2][issuing_authority]', 'شركة التأمين');
formData.append('documents[2][is_required]', 'true');

// ... يمكن إضافة حتى 20 مستند (documents[0] إلى documents[19])

// ========== إرسال الطلب ==========
fetch('/api/v1/driver/register', {
    method: 'POST',
    body: formData,
    headers: {
        'Accept-Language': 'ar',
        // لا تضيف Content-Type header - المتصفح سيفعل ذلك تلقائياً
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
  -F "address=123 شارع التحرير، القاهرة" \
  -F "city=القاهرة" \
  -F "state=القاهرة" \
  -F "country=مصر" \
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
  -F "documents[0][issuing_authority=وزارة الداخلية" \
  -F "documents[0][is_required]=true" \
  -F "documents[1][file]=@/path/to/vehicle_registration.pdf" \
  -F "documents[1][type]=vehicle_registration" \
  -F "documents[1][category]=vehicle" \
  -F "documents[2][file]=@/path/to/insurance.pdf" \
  -F "documents[2][type]=insurance_certificate"
```

---

## 📋 أنواع المستندات المدعومة (Document Types)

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

## ⚠️ ملاحظات مهمة

1. **Content-Type**: يجب أن يكون `multipart/form-data` (يتم تلقائياً مع FormData)
2. **عدد الملفات**: حتى 20 ملف في طلب واحد
3. **حجم الملف**: كل ملف حتى 10 ميجابايت
4. **الصيغ المدعومة**: PDF, JPG, JPEG, PNG, DOC, DOCX
5. **OTP**: يجب أن يكون كود OTP صحيح وصالح (يتم إرساله من `/driver/send-otp` أولاً)
6. **الهاتف**: يجب أن يكون نفس رقم الهاتف المستخدم في `send-otp`

---

## 📊 مثال مبسط (الحد الأدنى)

```javascript
const formData = new FormData();

// الحقول المطلوبة فقط
formData.append('name', 'أحمد محمد');
formData.append('phone', '01234567890');
formData.append('password', 'password123');
formData.append('password_confirmation', 'password123');
formData.append('otp_code', '1234');

// مستند واحد (اختياري)
formData.append('documents[0][file]', file);
formData.append('documents[0][type]', 'drivers_license');

fetch('/api/v1/driver/register', {
    method: 'POST',
    body: formData,
    headers: {
        'Accept-Language': 'ar'
    }
});
```
