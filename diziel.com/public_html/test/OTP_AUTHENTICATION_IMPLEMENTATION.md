# OTP Authentication Implementation

## نظرة عامة

تم تحويل نظام المصادقة بالكامل من استخدام **Email/Password** إلى استخدام **OTP (One-Time Password)** عبر رقم الهاتف.

---

## التغييرات المنفذة

### 1. Database Migration

**ملف:** `database/migrations/2026_01_01_233050_add_otp_fields_to_users_table.php`

**التغييرات:**
- إضافة حقل `otp_code` (string, 4 characters, nullable)
- إضافة حقل `otp_expires_at` (timestamp, nullable)
- جعل `phone` unique
- جعل `password` nullable (للتوافق مع البيانات القديمة)

**لتطبيق Migration:**
```bash
php artisan migrate
```

---

### 2. OTP Service

**ملف:** `app/Services/Otp/OtpService.php`

**الوظائف:**
- `generateOtp()`: يولد OTP (حالياً ثابت "1234" - سيتم تغييره عند إعداد SMS service)
- `sendOtp(User $user)`: يرسل OTP ويحفظه في قاعدة البيانات
- `verifyOtp(User $user, string $otpCode)`: يتحقق من OTP
- `hasValidOtp(User $user)`: يتحقق من وجود OTP صالح
- `clearOtp(User $user)`: يمسح OTP

**ملاحظة:** OTP ينتهي بعد 10 دقائق.

---

### 3. User Model

**ملف:** `app/Models/User.php`

**التغييرات:**
- إضافة `otp_code` و `otp_expires_at` إلى `$fillable`
- إضافة `otp_code` و `otp_expires_at` إلى `$hidden`
- إضافة cast لـ `otp_expires_at` كـ datetime

---

### 4. Form Requests

#### SendOtpRequest
**ملف:** `app/Http/Requests/Auth/SendOtpRequest.php`
- `phone`: required, string, regex validation

#### VerifyOtpRequest
**ملف:** `app/Http/Requests/Auth/VerifyOtpRequest.php`
- `phone`: required, string, regex validation
- `otp_code`: required, string, size:4, regex: /^[0-9]{4}$/

#### RegisterWithOtpRequest
**ملف:** `app/Http/Requests/Auth/RegisterWithOtpRequest.php`
- `name`: required, string, max:255
- `phone`: required, string, unique, regex validation
- `email`: nullable, string, email, unique
- `otp_code`: required, string, size:4

---

### 5. Controllers

#### AuthController (Users)
**ملف:** `app/Http/Controllers/Auth/AuthController.php`

**Endpoints الجديدة:**
- `POST /api/v1/auth/send-otp` - إرسال OTP
- `POST /api/v1/auth/verify-otp` - التحقق من OTP وتسجيل الدخول
- `POST /api/v1/auth/register` - التسجيل باستخدام OTP

**Endpoints المحذوفة:**
- `POST /api/v1/auth/login` (تم استبداله بـ verify-otp)
- `POST /api/v1/auth/forgot-password`
- `POST /api/v1/auth/reset-password`

#### DriverAuthController
**ملف:** `app/Http/Controllers/Driver/AuthController.php`

**Endpoints الجديدة:**
- `POST /api/v1/driver/send-otp` - إرسال OTP للسائق
- `POST /api/v1/driver/verify-otp` - التحقق من OTP وتسجيل الدخول
- `POST /api/v1/driver/register` - تسجيل سائق باستخدام OTP

**Endpoints المحذوفة:**
- `POST /api/v1/driver/login`
- `POST /api/v1/driver/forgot-password`
- `POST /api/v1/driver/reset-password`

---

### 6. Routes

**ملف:** `routes/api/v1/routes.php`

تم تحديث Routes لإضافة endpoints الجديدة وإزالة القديمة.

---

### 7. Fortify Configuration

**ملف:** `config/fortify.php`

تم تعطيل:
- `Features::registration()` - استخدام OTP registration بدلاً منه
- `Features::resetPasswords()` - استخدام OTP authentication بدلاً منه

---

## API Endpoints والـ Payloads

### User Authentication

#### 1. Send OTP
```http
POST /api/v1/auth/send-otp
Content-Type: application/json

{
  "phone": "+201234567890"
}
```

**Response:**
```json
{
  "success": true,
  "message": "OTP sent successfully",
  "data": {
    "phone": "+201234567890",
    "otp_code": "1234"  // للاختبار فقط - سيتم إزالته عند إعداد SMS
  }
}
```

---

#### 2. Verify OTP (Login)
```http
POST /api/v1/auth/verify-otp
Content-Type: application/json

{
  "phone": "+201234567890",
  "otp_code": "1234"
}
```

**Response (User Registered):**
```json
{
  "success": true,
  "message": "OTP verified successfully",
  "data": {
    "user": {
      "id": 1,
      "name": "John Doe",
      "email": "john@example.com",
      "phone": "+201234567890",
      "type": "user"
    },
    "is_registered": true
  }
}
```

**Response (User Not Registered):**
```json
{
  "success": true,
  "message": "OTP verified. Please complete registration.",
  "data": {
    "user": null,
    "is_registered": false
  }
}
```

---

#### 3. Register with OTP
```http
POST /api/v1/auth/register
Content-Type: application/json

{
  "name": "John Doe",
  "phone": "+201234567890",
  "otp_code": "1234",
  "email": "john@example.com"  // optional
}
```

**Response:**
```json
{
  "success": true,
  "message": "Registration successful",
  "data": {
    "id": 1,
    "name": "John Doe",
    "email": "john@example.com",
    "phone": "+201234567890",
    "type": "user"
  }
}
```

---

#### 4. Logout
```http
POST /api/v1/auth/logout
Cookie: laravel_session=...
```

**Response:**
```json
{
  "success": true,
  "message": "Logout successful"
}
```

---

#### 5. Get Current User
```http
GET /api/v1/auth/me
Cookie: laravel_session=...
```

**Response:**
```json
{
  "success": true,
  "message": "User profile retrieved successfully",
  "data": {
    "id": 1,
    "name": "John Doe",
    "email": "john@example.com",
    "phone": "+201234567890",
    "type": "user"
  }
}
```

---

### Driver Authentication

#### 1. Send OTP (Driver)
```http
POST /api/v1/driver/send-otp
Content-Type: application/json

{
  "phone": "+201234567890"
}
```

**Response:** (نفس response المستخدم)

---

#### 2. Verify OTP (Driver Login)
```http
POST /api/v1/driver/verify-otp
Content-Type: application/json

{
  "phone": "+201234567890",
  "otp_code": "1234"
}
```

**Response (Driver Registered):**
```json
{
  "success": true,
  "message": "OTP verified successfully",
  "data": {
    "driver": {
      "id": 1,
      "user": {
        "id": 1,
        "name": "Driver Name",
        "phone": "+201234567890"
      },
      "status": "verified"
    },
    "is_registered": true
  }
}
```

---

#### 3. Register Driver with OTP
```http
POST /api/v1/driver/register
Content-Type: multipart/form-data

name: Driver Name
phone: +201234567890
otp_code: 1234
email: driver@example.com  // optional
// ... other driver fields
// documents[]: files (optional)
```

**Response:**
```json
{
  "success": true,
  "message": "Driver registration successful",
  "data": {
    "id": 1,
    "user": {
      "id": 1,
      "name": "Driver Name",
      "phone": "+201234567890"
    },
    "status": "pending"
  }
}
```

---

## Flow Diagram

### User Registration Flow
```
1. User sends phone → POST /auth/send-otp
2. System generates OTP (1234) and saves it
3. User receives OTP (currently in response, will be SMS later)
4. User sends phone + OTP → POST /auth/verify-otp
5. If not registered → User sends name + phone + OTP → POST /auth/register
6. User is logged in automatically
```

### User Login Flow
```
1. User sends phone → POST /auth/send-otp
2. System generates OTP and saves it
3. User receives OTP
4. User sends phone + OTP → POST /auth/verify-otp
5. If registered → User is logged in automatically
```

---

## ملاحظات مهمة

1. **OTP Code**: حالياً OTP ثابت "1234" للاختبار. سيتم تغييره إلى عشوائي عند إعداد SMS service.

2. **Phone Validation**: Phone يجب أن يكون unique في النظام.

3. **OTP Expiration**: OTP ينتهي بعد 10 دقائق.

4. **Password Field**: تم جعل password nullable للتوافق مع البيانات القديمة، لكن لن يُستخدم في المصادقة.

5. **Session Authentication**: النظام لا يزال يستخدم session-based authentication بعد التحقق من OTP.

---

## الخطوات التالية

1. **إعداد SMS Service**: 
   - دمج خدمة SMS (مثل Twilio, Nexmo, أو خدمة محلية)
   - تحديث `OtpService::sendOtp()` لإرسال OTP فعلياً
   - إزالة OTP من response

2. **Random OTP Generation**:
   - تغيير `generateOtp()` لاستخدام `rand(1000, 9999)`

3. **Testing**:
   - كتابة tests للـ OTP authentication
   - اختبار جميع الـ endpoints

---

## Error Messages

جميع رسائل الخطأ موجودة في ملفات اللغة:
- `lang/en/messages.php`
- `lang/ar/messages.php`

رسائل الخطأ الرئيسية:
- `messages.otp_sent_successfully`
- `messages.invalid_otp`
- `messages.otp_verified_successfully`
- `messages.otp_verified_please_register`
- `messages.user_not_found`
- `messages.user_already_registered`

---

## Rate Limiting

- `send-otp`: 5 requests per minute
- `verify-otp`: 5 requests per minute
- `register`: 5 requests per minute (users), 3 requests per minute (drivers)

---

## Security Considerations

1. OTP يتم مسحه تلقائياً بعد التحقق الناجح
2. OTP ينتهي بعد 10 دقائق
3. Rate limiting على جميع endpoints
4. Phone number validation
5. Session regeneration بعد login

---

## Migration Notes

قبل تشغيل Migration، تأكد من:
1. عمل backup للقاعدة البيانات
2. التحقق من عدم وجود users بدون phone numbers (إذا كان phone مطلوب)
3. تشغيل `php artisan migrate` في بيئة التطوير أولاً

---

## Support

لأي استفسارات أو مشاكل، راجع:
- `app/Services/Otp/OtpService.php` - منطق OTP
- `app/Http/Controllers/Auth/AuthController.php` - User authentication
- `app/Http/Controllers/Driver/AuthController.php` - Driver authentication






