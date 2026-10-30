# مواقع Payment Endpoints في Documentation

## 📍 جميع الـ Endpoints موجودة في:

**الملف:** `app/Http/Controllers/Payment/PaymentController.php`

---

## 🔗 الـ Endpoints:

### 1. **POST /payments/initiate**
**الموقع:** `app/Http/Controllers/Payment/PaymentController.php`
- **السطر:** 25-139
- **Method:** `initiate()`
- **الوصف:** Initiate payment for trip
- **Swagger:** موجود ✅

---

### 2. **GET /payments/{id}/status**
**الموقع:** `app/Http/Controllers/Payment/PaymentController.php`
- **السطر:** 141-182
- **Method:** `status()`
- **الوصف:** Get payment status
- **Swagger:** موجود ✅

---

### 3. **POST /payments/webhook/{gateway}**
**الموقع:** `app/Http/Controllers/Payment/PaymentController.php`
- **السطر:** 184-350
- **Method:** `webhook()`
- **الوصف:** Payment webhook endpoint
- **Swagger:** موجود ✅ (محدث بالكامل مع QiCard payload)

---

### 4. **GET /payments/callback/{transaction}**
**الموقع:** `app/Http/Controllers/Payment/PaymentController.php`
- **السطر:** 352-462
- **Method:** `callback()`
- **الوصف:** Payment callback endpoint
- **Swagger:** موجود ✅

---

### 5. **GET /payments/gateway-transactions** ⭐
**الموقع:** `app/Http/Controllers/Payment/PaymentController.php`
- **السطر:** 464-598
- **Method:** `gatewayTransactions()`
- **الوصف:** Get payment gateway transaction IDs
- **Swagger:** موجود ✅ (محدث بالكامل مع payment_id و reference_number)

---

## 📚 Swagger Documentation:

### كيفية الوصول:

1. **تشغيل الـ Server:**
   ```bash
   php artisan serve
   ```

2. **فتح Swagger UI:**
   ```
   http://localhost:8000/api/documentation
   ```
   أو
   ```
   http://your-domain.com/api/documentation
   ```

3. **البحث عن "Payments":**
   - ستجد جميع الـ 5 endpoints في قسم "Payments"
   - كل endpoint قابل للتوسيع (Expand) لرؤية التفاصيل

---

## 🔍 البحث في الكود:

### باستخدام VS Code / Cursor:
1. اضغط `Ctrl+Shift+F` (أو `Cmd+Shift+F` على Mac)
2. ابحث عن: `path: '/payments/`
3. ستجد جميع الـ endpoints

### باستخدام grep:
```bash
grep -n "path: '/payments" app/Http/Controllers/Payment/PaymentController.php
```

---

## 📝 ملاحظات:

- ✅ جميع الـ endpoints موثقة في Swagger
- ✅ جميع الـ endpoints تستخدم OpenAPI Attributes (`#[OA\...]`)
- ✅ الـ documentation موجودة مباشرة فوق كل method
- ✅ يمكنك رؤية الـ documentation في Swagger UI

---

## 🎯 الـ Endpoint المهم للبنك:

**GET /payments/gateway-transactions**
- **الموقع:** السطر 464-598 في `PaymentController.php`
- **الوصف:** للحصول على `payment_id` و `reference_number`
- **Query Parameters:** `type` (success/refund/cancel), `date_from`, `date_to`, `limit`

---

**آخر تحديث:** 2025-01-27


