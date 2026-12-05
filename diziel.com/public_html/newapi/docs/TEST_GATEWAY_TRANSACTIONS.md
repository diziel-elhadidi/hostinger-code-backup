# كيفية اختبار Gateway Transactions Endpoint

## 🧪 الاختبارات البرمجية (Automated Tests)

### تشغيل الاختبارات:

```bash
# تشغيل جميع اختبارات Gateway Transactions
php artisan test tests/Feature/Payment/GatewayTransactionsTest.php

# تشغيل اختبار محدد
php artisan test --filter="returns gateway transactions with payment_id"
```

---

## 🔧 الاختبار اليدوي (Manual Testing)

### 1️⃣ إعداد البيانات:

#### أ) إنشاء معاملة ناجحة:
```sql
INSERT INTO transactions (
    user_id, 
    payment_gateway, 
    payment_gateway_transaction_id, 
    transaction_number,
    type, 
    status, 
    final_amount, 
    currency,
    created_at,
    processed_at
) VALUES (
    1,
    'qicard',
    'PAY-QICARD-123456789',
    'TXN-20250127-ABC12345',
    'payment',
    'completed',
    10000,
    'IQD',
    NOW(),
    NOW()
);
```

#### ب) إنشاء معاملة مسترجعة:
```sql
INSERT INTO transactions (
    user_id, 
    payment_gateway, 
    payment_gateway_transaction_id, 
    transaction_number,
    type, 
    status, 
    final_amount, 
    currency,
    created_at,
    processed_at
) VALUES (
    1,
    'qicard',
    'PAY-QICARD-REFUND-123',
    'TXN-20250127-REFUND-001',
    'refund',
    'completed',
    5000,
    'IQD',
    NOW(),
    NOW()
);
```

#### ج) إنشاء معاملة ملغاة:
```sql
INSERT INTO transactions (
    user_id, 
    payment_gateway, 
    payment_gateway_transaction_id, 
    transaction_number,
    type, 
    status, 
    final_amount, 
    currency,
    created_at
) VALUES (
    1,
    'qicard',
    'PAY-QICARD-CANCEL-456',
    'TXN-20250127-CANCEL-001',
    'payment',
    'failed',
    8000,
    'IQD',
    NOW()
);
```

---

### 2️⃣ اختبار الـ Endpoint:

#### أ) باستخدام cURL:

```bash
# الحصول على جميع المعاملات
curl -X GET "http://localhost:8000/api/v1/payments/gateway-transactions" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Accept: application/json"

# الحصول على المعاملات الناجحة
curl -X GET "http://localhost:8000/api/v1/payments/gateway-transactions?type=success" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Accept: application/json"

# الحصول على المعاملات المسترجعة
curl -X GET "http://localhost:8000/api/v1/payments/gateway-transactions?type=refund" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Accept: application/json"

# الحصول على المعاملات الملغاة
curl -X GET "http://localhost:8000/api/v1/payments/gateway-transactions?type=cancel" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Accept: application/json"

# الحصول على معاملات في فترة زمنية
curl -X GET "http://localhost:8000/api/v1/payments/gateway-transactions?date_from=2025-01-01&date_to=2025-01-31" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Accept: application/json"
```

#### ب) باستخدام Postman:

1. **إنشاء Request جديد:**
   - Method: `GET`
   - URL: `http://localhost:8000/api/v1/payments/gateway-transactions`

2. **إضافة Headers:**
   ```
   Authorization: Bearer YOUR_TOKEN
   Accept: application/json
   ```

3. **إضافة Query Parameters (اختياري):**
   - `type`: `success` أو `refund` أو `cancel`
   - `date_from`: `2025-01-01`
   - `date_to`: `2025-01-31`
   - `limit`: `100`

4. **إرسال الطلب والتحقق من الـ Response**

---

### 3️⃣ التحقق من النتائج:

#### Response المتوقع:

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
        "payment_id": "PAY-QICARD-123456789",
        "type": "payment",
        "status": "completed",
        "amount": 10000,
        "currency": "IQD",
        "created_at": "2025-01-27T10:00:00Z",
        "processed_at": "2025-01-27T10:05:00Z"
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

#### التحقق من:
- ✅ `payment_id` موجود وليس `null`
- ✅ `reference_number` موجود
- ✅ `type` صحيح (success/refund/cancel)
- ✅ `summary` يعرض الأرقام الصحيحة

---

### 4️⃣ اختبار السيناريوهات المختلفة:

#### السيناريو 1: لا توجد معاملات
```bash
# حذف جميع المعاملات أولاً
DELETE FROM transactions WHERE payment_gateway = 'qicard';

# ثم اختبار الـ endpoint
curl -X GET "http://localhost:8000/api/v1/payments/gateway-transactions" \
  -H "Authorization: Bearer YOUR_TOKEN"
```

**النتيجة المتوقعة:**
```json
{
  "success": true,
  "data": {
    "transactions": [],
    "summary": {
      "total": 0,
      "success": 0,
      "refund": 0,
      "cancel": 0
    }
  }
}
```

#### السيناريو 2: معاملات بدون payment_id
```sql
-- معاملة بدون payment_id (لن تظهر في النتائج)
INSERT INTO transactions (
    payment_gateway, 
    payment_gateway_transaction_id
) VALUES (
    'qicard',
    NULL
);
```

**النتيجة:** هذه المعاملة لن تظهر في النتائج لأن الـ endpoint يفلتر فقط المعاملات التي لديها `payment_gateway_transaction_id`.

#### السيناريو 3: معاملات من gateways أخرى
```sql
-- معاملة من gateway آخر (لن تظهر في النتائج)
INSERT INTO transactions (
    payment_gateway, 
    payment_gateway_transaction_id
) VALUES (
    'stripe',
    'PAY-STRIPE-123'
);
```

**النتيجة:** هذه المعاملة لن تظهر لأن الـ endpoint يفلتر فقط معاملات `qicard`.

---

### 5️⃣ اختبار الأخطاء:

#### أ) بدون مصادقة:
```bash
curl -X GET "http://localhost:8000/api/v1/payments/gateway-transactions"
```

**النتيجة المتوقعة:** `401 Unauthorized`

#### ب) معاملات غير صحيحة:
```bash
curl -X GET "http://localhost:8000/api/v1/payments/gateway-transactions?type=invalid"
```

**النتيجة:** سيعيد جميع المعاملات (لأن `type=invalid` غير معروف)

---

## 📝 ملاحظات مهمة:

1. **المصادقة مطلوبة:** يجب إرسال Bearer Token في Header
2. **payment_id فقط:** الـ endpoint يرجع فقط المعاملات التي لديها `payment_gateway_transaction_id`
3. **qicard فقط:** الـ endpoint يرجع فقط معاملات `qicard`
4. **الفلترة:** يمكنك استخدام `type`, `date_from`, `date_to`, `limit`

---

## 🎯 Checklist للاختبار:

- [ ] اختبار الحصول على جميع المعاملات
- [ ] اختبار الفلترة حسب `type=success`
- [ ] اختبار الفلترة حسب `type=refund`
- [ ] اختبار الفلترة حسب `type=cancel`
- [ ] اختبار الفلترة حسب التاريخ
- [ ] اختبار `limit` parameter
- [ ] اختبار بدون مصادقة (يجب أن يفشل)
- [ ] التحقق من وجود `payment_id` و `reference_number` في كل معاملة
- [ ] التحقق من صحة `summary` counts

---

**آخر تحديث:** 2025-01-27


