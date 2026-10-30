# كيفية استخدام Gateway Transactions في Swagger

## 🎯 الـ Endpoint:

**GET /payments/gateway-transactions**

---

## 📍 في Swagger UI:

### 1. افتح Swagger:
```
http://localhost:8000/api/documentation
```

### 2. ابحث عن قسم "Payments":
- ستجد قسم "Payments" في القائمة
- اضغط عليه للتوسيع (إذا كان مطوي)

### 3. ابحث عن الـ Endpoint:
**GET `/payments/gateway-transactions`**
- الوصف: "Get payment gateway transaction IDs"
- 🔒 يتطلب مصادقة (قفل)

### 4. اضغط على السهم ⬇️ للتوسيع:
- ستظهر تفاصيل الـ endpoint

---

## 🔧 الـ Query Parameters:

عند فتح الـ endpoint، ستجد **4 Query Parameters**:

### 1. **type** (اختياري):
- **النوع:** string
- **القيم:** `success`, `refund`, `cancel`
- **الوصف:** Filter by transaction type
- **مثال:** `success`

### 2. **date_from** (اختياري):
- **النوع:** string (date)
- **الوصف:** Filter from date (Y-m-d)
- **مثال:** `2025-01-01`

### 3. **date_to** (اختياري):
- **النوع:** string (date)
- **الوصف:** Filter to date (Y-m-d)
- **مثال:** `2025-01-31`

### 4. **limit** (اختياري):
- **النوع:** integer
- **الوصف:** Limit results
- **مثال:** `100`

---

## 🧪 كيفية الاختبار:

### للحصول على Success:
1. افتح الـ endpoint في Swagger
2. اضغط "Try it out"
3. في حقل `type`، اكتب: `success`
4. اضغط "Execute"

### للحصول على Refund:
1. افتح الـ endpoint في Swagger
2. اضغط "Try it out"
3. في حقل `type`، اكتب: `refund`
4. اضغط "Execute"

### للحصول على Cancel:
1. افتح الـ endpoint في Swagger
2. اضغط "Try it out"
3. في حقل `type`، اكتب: `cancel`
4. اضغط "Execute"

---

## 📥 الـ Response:

```json
{
  "success": true,
  "data": {
    "integration_completed_at": "2025-01-15T10:00:00Z",
    "integration_status": "completed",
    "gateway": "qicard",
    "transactions": [
      {
        "transaction_id": 1,
        "reference_number": "TXN-20250127-ABC12345",
        "payment_id": "935e93e1-c74b-45ac-8e95-e11e817eb48f",
        "type": "payment",
        "status": "completed",
        "amount": 3000,
        "currency": "IQD",
        "qicard_response": {
          "requestId": "20250226-171349-023",
          "paymentId": "935e93e1-c74b-45ac-8e95-e11e817eb48f",
          "status": "SUCCESS"
        }
      }
    ],
    "summary": {
      "total": 1,
      "success": 1,
      "refund": 0,
      "cancel": 0
    }
  }
}
```

---

## 🔐 المصادقة:

قبل الاختبار، يجب:
1. تسجيل الدخول أولاً (Login)
2. الحصول على Session Cookie
3. الـ Swagger هيربط الـ cookie تلقائياً

---

## 📝 ملاحظات:

- ✅ الـ endpoint موجود في Swagger
- ✅ جميع الـ parameters موثقة
- ✅ الـ response schema مفصل
- ✅ يمكنك الاختبار مباشرة من Swagger

---

**آخر تحديث:** 2025-01-27


