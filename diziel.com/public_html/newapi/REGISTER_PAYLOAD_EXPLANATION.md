# شرح مفصل لآلية التسجيل (Register) في Web Payload

## 📋 نظرة عامة

نظام التسجيل في API يعمل على **تسجيل سائق جديد** مع إمكانية رفع **مستندات متعددة** في نفس الطلب. العملية تتم في **Transaction واحد** لضمان سلامة البيانات.

---

## 🔄 آلية العمل (How It Works)

### 1. **Endpoint**
```
POST /api/v1/driver/register
```

### 2. **Content-Type**
```
multipart/form-data
```
(لأن الطلب يحتوي على ملفات)

### 3. **الخطوات:**

#### الخطوة 1: إرسال OTP
- المستخدم يرسل رقم الهاتف إلى `/driver/send-otp`
- النظام يرسل كود OTP مكون من 4 أرقام
- يتم إنشاء سجل مؤقت في جدول `users` إذا لم يكن موجوداً

#### الخطوة 2: التسجيل
- المستخدم يرسل البيانات + كود OTP إلى `/driver/register`
- النظام يتحقق من صحة OTP
- يتم إنشاء/تحديث:
  - **سجل في جدول `users`** (معلومات المستخدم الأساسية)
  - **سجل في جدول `drivers`** (معلومات السائق)
  - **رفع المستندات** (إن وجدت)

---

## 📁 عدد الملفات المسموح بها

### **الحد الأقصى: 20 ملف**

```php
'documents' => ['nullable', 'array', 'max:20']
```

### مواصفات كل ملف:
- **الحجم الأقصى:** 10 ميجابايت (10MB)
- **الصيغ المدعومة:** 
  - PDF
  - JPG / JPEG
  - PNG
  - DOC / DOCX

---

## 📦 هيكل الـ Payload

### الحقول المطلوبة (Required):
```javascript
{
  "name": "أحمد محمد",              // اسم السائق
  "phone": "01234567890",           // رقم الهاتف (يجب أن يكون نفس الرقم المستخدم في send-otp)
  "password": "password123",         // كلمة المرور (8 أحرف على الأقل)
  "password_confirmation": "password123", // تأكيد كلمة المرور
  "otp_code": "1234"                // كود OTP المكون من 4 أرقام
}
```

### الحقول الاختيارية (Optional):

#### معلومات المستخدم:
```javascript
{
  "email": "ahmed@example.com",
  "photo_url": "https://example.com/photo.jpg",
  "date_of_birth": "1990-01-01",
  "gender": "male",  // male, female, other
  "address": "العنوان الكامل",
  "city": "القاهرة",
  "state": "القاهرة",
  "postal_code": "12345",
  "country": "مصر"
}
```

#### معلومات السائق:
```javascript
{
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
  "license_issuing_country": "EGY"
}
```
```

### المستندات (Documents) - حتى 20 ملف:

```javascript
// مثال على رفع مستند واحد
{
  "documents[0][file]": File,                    // الملف (مطلوب)
  "documents[0][type]": "drivers_license",      // نوع المستند (مطلوب)
  "documents[0][category]": "license",          // الفئة (اختياري)
  "documents[0][document_number]": "123456",    // رقم المستند (اختياري)
  "documents[0][issue_date]": "2020-01-01",     // تاريخ الإصدار (اختياري)
  "documents[0][expiry_date]": "2025-01-01",    // تاريخ الانتهاء (اختياري)
  "documents[0][issuing_authority]": "وزارة الداخلية", // الجهة المصدرة (اختياري)
  "documents[0][is_required]": true,            // هل مطلوب (اختياري)
  "documents[0][is_sensitive]": false           // هل حساس (اختياري)
}

// مثال على رفع عدة مستندات
{
  "documents[0][file]": File1,
  "documents[0][type]": "drivers_license",
  "documents[1][file]": File2,
  "documents[1][type]": "vehicle_registration",
  "documents[2][file]": File3,
  "documents[2][type]": "insurance_certificate"
  // ... حتى 20 مستند
}
```

### أنواع المستندات المدعومة:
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

## 🔍 الكود المسؤول عن المعالجة

### 1. **RegisterDriverRequest.php** (التحقق من البيانات)
```php
// الحد الأقصى: 20 ملف
'documents' => ['nullable', 'array', 'max:20'],

// مواصفات كل ملف
'documents.*.file' => [
    'required',
    File::types(['pdf', 'jpg', 'jpeg', 'png', 'doc', 'docx'])
        ->max(10240), // 10MB
],
```

### 2. **AuthController.php** (معالجة التسجيل)
```php
public function register(RegisterDriverRequest $request): JsonResponse
{
    // التحقق من OTP
    // التحقق من عدم التسجيل مسبقاً
    
    return DB::transaction(function () use ($user, $data, $request) {
        // استخراج المستندات
        $documents = $data['documents'] ?? [];
        
        // تحديث بيانات المستخدم
        $user->update([...]);
        
        // إنشاء/تحديث ملف السائق
        $driver = $user->driver ?? $this->driverService->create([...]);
        
        // رفع المستندات (إن وجدت)
        if (!empty($documents)) {
            $this->processDriverDocuments($driver, $documents, $this->documentService);
        }
        
        // تسجيل الدخول تلقائياً
        Auth::login($user);
        
        return ApiResponse::created(...);
    });
}
```

### 3. **ProcessesDriverDocuments.php** (معالجة المستندات)
```php
protected function processDriverDocuments(Driver $driver, array $documents, DriverDocumentService $documentService): void
{
    if (empty($documents)) {
        return;
    }
    
    // معالجة كل مستند
    foreach ($documents as $document) {
        if (isset($document['file']) && $document['file'] instanceof UploadedFile) {
            $processedDocuments[] = [
                'file' => $document['file'],
                'type' => $document['type'] ?? 'other',
                // ... باقي البيانات
            ];
        }
    }
    
    // رفع المستندات بشكل مجمع
    if (!empty($processedDocuments)) {
        $documentService->createBulk($driver, $processedDocuments);
    }
}
```

---

## 📊 ملخص الأرقام

| العنصر | القيمة |
|--------|--------|
| **عدد الملفات الأقصى** | **20 ملف** |
| **حجم كل ملف** | حتى 10 ميجابايت |
| **الصيغ المدعومة** | PDF, JPG, JPEG, PNG, DOC, DOCX |
| **أنواع المستندات** | 16 نوع مختلف |
| **Transaction** | نعم (كل شيء أو لا شيء) |

---

## ⚠️ ملاحظات مهمة

1. **Transaction:** العملية كلها تتم في Transaction واحد - إذا فشل رفع أي ملف، يتم التراجع عن كل شيء
2. **OTP:** يجب أن يكون كود OTP صحيح وصالح (ينتهي بعد 10 دقائق)
3. **الهاتف:** يجب أن يكون نفس رقم الهاتف المستخدم في `send-otp`
4. **التسجيل المسبق:** إذا كان السائق مسجل مسبقاً، سيتم رفض الطلب
5. **التسجيل التلقائي:** بعد التسجيل الناجح، يتم تسجيل دخول السائق تلقائياً

---

## 📝 مثال كامل (JavaScript/FormData)

```javascript
const formData = new FormData();

// الحقول المطلوبة
formData.append('name', 'أحمد محمد');
formData.append('phone', '01234567890');
formData.append('password', 'password123');
formData.append('password_confirmation', 'password123');
formData.append('otp_code', '1234');

// الحقول الاختيارية
formData.append('email', 'ahmed@example.com');
formData.append('address', 'القاهرة، مصر');

// المستندات (حتى 20 ملف)
formData.append('documents[0][file]', file1);
formData.append('documents[0][type]', 'drivers_license');
formData.append('documents[0][document_number]', '123456');

formData.append('documents[1][file]', file2);
formData.append('documents[1][type]', 'vehicle_registration');

// ... حتى 20 مستند

// إرسال الطلب
fetch('/api/v1/driver/register', {
    method: 'POST',
    body: formData,
    headers: {
        'Accept-Language': 'ar'
    }
});
```

---

## ✅ الخلاصة

- **عدد الملفات:** حتى **20 ملف** في طلب واحد
- **الحجم:** كل ملف حتى **10 ميجابايت**
- **المعالجة:** تتم في **Transaction واحد** لضمان السلامة
- **الرفع:** يتم رفع المستندات بشكل **مجمع (Bulk)** لتحسين الأداء
