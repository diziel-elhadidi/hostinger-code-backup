# OTP Authentication API Documentation

## نظرة عامة

تم تحويل نظام المصادقة بالكامل من Email/Password إلى **OTP (One-Time Password)** عبر رقم الهاتف. جميع الـ endpoints موثقة في Swagger UI.

**Swagger UI:** `http://127.0.0.1:8002/api/documentation`

---

## User Authentication Endpoints

### 1. Send OTP
**Endpoint:** `POST /api/v1/auth/send-otp`

**Description:** إرسال OTP مكون من 4 أرقام إلى رقم الهاتف. هذه هي الخطوة الأولى في عملية المصادقة.

**Request:**
```json
{
  "phone": "01027721337"
}
```

**Response:**
```json
{
  "success": true,
  "message": "OTP sent successfully",
  "data": {
    "phone": "01027721337",
    "otp_code": "1234"  // للاختبار فقط - سيتم إزالته عند إعداد SMS
  }
}
```

**Rate Limit:** 5 requests per minute

---

### 2. Verify OTP (Optional)
**Endpoint:** `POST /api/v1/auth/verify-otp`

**Description:** التحقق من OTP. خطوة اختيارية - يمكن تخطيها والذهاب مباشرة إلى register.

**Request:**
```json
{
  "phone": "01027721337",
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
      "phone": "01027721337",
      "email": "john@example.com",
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

**Rate Limit:** 5 requests per minute

---

### 3. Register User
**Endpoint:** `POST /api/v1/auth/register`

**Description:** إكمال تسجيل المستخدم باستخدام OTP. الخطوة الأخيرة في عملية التسجيل.

**Request:**
```json
{
  "name": "John Doe",
  "phone": "01027721337",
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
    "phone": "01027721337",
    "type": "user"
  }
}
```

**Rate Limit:** 5 requests per minute

---

### 4. Logout
**Endpoint:** `POST /api/v1/auth/logout`

**Description:** تسجيل خروج المستخدم. يتطلب authentication.

**Headers:**
```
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

### 5. Get Current User
**Endpoint:** `GET /api/v1/auth/me`

**Description:** الحصول على بيانات المستخدم الحالي. يتطلب authentication.

**Headers:**
```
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
    "phone": "01027721337",
    "type": "user"
  }
}
```

---

## Driver Authentication Endpoints

### 1. Send OTP (Driver)
**Endpoint:** `POST /api/v1/driver/send-otp`

**Description:** إرسال OTP للسائق. الخطوة الأولى في عملية تسجيل/دخول السائق.

**Request:**
```json
{
  "phone": "01027721337"
}
```

**Response:**
```json
{
  "success": true,
  "message": "OTP sent successfully",
  "data": {
    "phone": "01027721337",
    "otp_code": "1234"  // للاختبار فقط
  }
}
```

**Rate Limit:** 5 requests per minute

---

### 2. Verify OTP (Driver) - Optional
**Endpoint:** `POST /api/v1/driver/verify-otp`

**Description:** التحقق من OTP للسائق. خطوة اختيارية.

**Request:**
```json
{
  "phone": "01027721337",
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
        "phone": "01027721337"
      },
      "status": "verified"
    },
    "is_registered": true
  }
}
```

**Response (Driver Not Registered):**
```json
{
  "success": true,
  "message": "OTP verified. Please complete registration.",
  "data": {
    "driver": null,
    "is_registered": false
  }
}
```

**Rate Limit:** 5 requests per minute

---

### 3. Register Driver
**Endpoint:** `POST /api/v1/driver/register`

**Description:** إكمال تسجيل السائق باستخدام OTP. الخطوة الأخيرة في عملية التسجيل.

**Content-Type:** `multipart/form-data`

**Request:**
```
name: "أحمد السائق"
phone: "01027721337"
otp_code: "1234"
email: "driver@example.com"  // optional

// Driver specific fields (optional)
emergency_contact_name: "محمد"
emergency_contact_phone: "01012345678"
license_number: "DL123456"
license_class: "C"
license_type: "Commercial"
license_issue_date: "2020-01-15"
license_expiry_date: "2025-01-15"
license_issuing_state: "Cairo"
license_issuing_country: "EGY"

// Documents (optional - can upload later)
documents[0][file]: [file upload]
documents[0][type]: "drivers_license"
documents[0][category]: "license"
documents[0][document_number]: "DL123456"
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
      "name": "أحمد السائق",
      "phone": "01027721337",
      "email": "driver@example.com",
      "type": "driver"
    },
    "status": "pending",
    "license_number": "DL123456",
    "documents": [
      {
        "id": 1,
        "type": "drivers_license",
        "verification_status": "pending"
      }
    ]
  }
}
```

**Rate Limit:** 3 requests per minute

---

### 4. Logout Driver
**Endpoint:** `POST /api/v1/driver/logout`

**Description:** تسجيل خروج السائق. يتطلب authentication.

**Headers:**
```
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

### 5. Get Current Driver
**Endpoint:** `GET /api/v1/driver/me`

**Description:** الحصول على بيانات السائق الحالي. يتطلب authentication.

**Headers:**
```
Cookie: laravel_session=...
```

**Response:**
```json
{
  "success": true,
  "message": "Driver profile retrieved successfully",
  "data": {
    "id": 1,
    "user": {
      "id": 1,
      "name": "أحمد السائق",
      "phone": "01027721337"
    },
    "status": "pending",
    "license_number": "DL123456",
    "rating": 0,
    "total_rides": 0
  }
}
```

---

## Authentication Flow Diagrams

### User Registration Flow
```
┌─────────────────┐
│ 1. Send OTP     │
│ POST /auth/     │
│ send-otp        │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 2. Verify OTP    │
│ (Optional)       │
│ POST /auth/     │
│ verify-otp      │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 3. Register      │
│ POST /auth/     │
│ register        │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ ✅ Logged In    │
└─────────────────┘
```

### Driver Registration Flow
```
┌─────────────────┐
│ 1. Send OTP     │
│ POST /driver/   │
│ send-otp        │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 2. Verify OTP   │
│ (Optional)       │
│ POST /driver/   │
│ verify-otp      │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ 3. Register     │
│ POST /driver/   │
│ register        │
│ (multipart)     │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ ✅ Logged In    │
│ Status: pending │
└─────────────────┘
```

---

## Error Responses

### Common Error Codes

| Status Code | Description |
|-------------|-------------|
| 200 | Success |
| 201 | Created (Registration successful) |
| 401 | Unauthenticated (No session cookie) |
| 422 | Validation error |
| 429 | Rate limit exceeded |

### Error Response Format
```json
{
  "success": false,
  "message": "Validation failed",
  "errors": {
    "phone": ["The phone has already been taken."],
    "otp_code": ["messages.invalid_otp"]
  },
  "request_id": "uuid-here"
}
```

---

## Rate Limiting

| Endpoint | Rate Limit |
|----------|------------|
| `/auth/send-otp` | 5 requests/minute |
| `/auth/verify-otp` | 5 requests/minute |
| `/auth/register` | 5 requests/minute |
| `/driver/send-otp` | 5 requests/minute |
| `/driver/verify-otp` | 5 requests/minute |
| `/driver/register` | 3 requests/minute |

---

## OTP Details

- **Length:** 4 digits
- **Expiration:** 10 minutes
- **Current Code:** "1234" (fixed for testing)
- **Future:** Random 4-digit code via SMS

---

## Session Authentication

بعد تسجيل الدخول الناجح:
- يتم إنشاء session cookie تلقائياً
- Cookie name: `laravel_session`
- يجب إرسال Cookie في جميع الـ requests المطلوبة للـ authentication

---

## Localization

جميع الـ endpoints تدعم الترجمة:
- **Header:** `Accept-Language: ar` أو `Accept-Language: en`
- **Query Parameter:** `?locale=ar` أو `?locale=en`

---

## Swagger Documentation

جميع الـ endpoints موثقة بالكامل في Swagger UI:

**URL:** `http://127.0.0.1:8002/api/documentation`

**Tags:**
- `Authentication` - User authentication endpoints
- `Drivers` - Driver authentication endpoints

---

## Testing

### Current OTP Code
```
1234
```

### Test Flow
1. Send OTP → Get "1234" in response
2. Verify/Register → Use "1234"
3. Login → Use "1234"

---

## Notes for Flutter Developer

1. **Content-Type:**
   - User endpoints: `application/json`
   - Driver register: `multipart/form-data`

2. **Session Management:**
   - بعد login، احفظ `laravel_session` cookie
   - أرسل Cookie في جميع الـ authenticated requests

3. **OTP Flow:**
   - يمكن تخطي `verify-otp` والذهاب مباشرة إلى `register`
   - OTP صالح لمدة 10 دقائق

4. **Error Handling:**
   - تحقق من `success` field
   - اقرأ `errors` object للـ validation errors
   - Rate limit: انتظر قبل إعادة المحاولة

5. **Driver Documents:**
   - يمكن رفع المستندات أثناء التسجيل أو لاحقاً
   - Format: `documents[0][file]`, `documents[0][type]`, etc.

---

## API Base URL

```
http://127.0.0.1:8002/api/v1
```

---

## Complete Example (Flutter/Dart)

```dart
// 1. Send OTP
final response = await http.post(
  Uri.parse('http://127.0.0.1:8002/api/v1/auth/send-otp'),
  headers: {'Content-Type': 'application/json'},
  body: jsonEncode({'phone': '01027721337'}),
);

// 2. Register
final registerResponse = await http.post(
  Uri.parse('http://127.0.0.1:8002/api/v1/auth/register'),
  headers: {'Content-Type': 'application/json'},
  body: jsonEncode({
    'name': 'John Doe',
    'phone': '01027721337',
    'otp_code': '1234',
    'email': 'john@example.com',
  }),
);

// Save session cookie for authenticated requests
final sessionCookie = registerResponse.headers['set-cookie'];
```

---

**Last Updated:** 2026-01-01  
**Status:** ✅ Complete and Documented





