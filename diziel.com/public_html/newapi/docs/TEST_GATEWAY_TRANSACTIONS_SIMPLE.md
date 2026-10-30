# كيفية اختبار Gateway Transactions Endpoint - دليل بسيط

## 🔗 الـ Endpoint:

```
GET /api/v1/payments/gateway-transactions
```

---

## 🧪 الاختبار اليدوي (Manual Testing)

### 1️⃣ إعداد البيانات في قاعدة البيانات:

#### أ) إنشاء معاملة ناجحة:
```sql
INSERT INTO transactions (
    user_id, 
    payment_gateway, 
    payment_gateway_transaction_id, 
    transaction_number,
    type, 
    status, 
    amount,
    final_amount, 
    currency,
    platform_fee,
    platform_fee_amount,
    driver_earnings,
    payment_method,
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
    10000,
    'IQD',
    15,
    1500,
    8500,
    'credit_card',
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
    amount,
    final_amount, 
    currency,
    platform_fee,
    platform_fee_amount,
    driver_earnings,
    payment_method,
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
    5000,
    'IQD',
    15,
    750,
    4250,
    'credit_card',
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
    amount,
    final_amount, 
    currency,
    platform_fee,
    platform_fee_amount,
    driver_earnings,
    payment_method,
    created_at
) VALUES (
    1,
    'qicard',
    'PAY-QICARD-CANCEL-456',
    'TXN-20250127-CANCEL-001',
    'payment',
    'failed',
    8000,
    8000,
    'IQD',
    15,
    1200,
    6800,
    'credit_card',
    NOW()
);
```

---

### 2️⃣ اختبار الـ Endpoint:

#### أ) باستخدام Postman:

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

4. **إرسال الطلب**

#### ب) باستخدام cURL:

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
```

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

### 4️⃣ الحصول على Token للمصادقة:

```bash
# تسجيل الدخول أولاً
curl -X POST "http://localhost:8000/api/v1/login" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com",
    "password": "password"
  }'

# استخدم الـ token من الـ response في الـ Authorization header
```

---

## 📝 ملاحظات:

1. **المصادقة مطلوبة:** يجب إرسال Bearer Token
2. **payment_id فقط:** الـ endpoint يرجع فقط المعاملات التي لديها `payment_gateway_transaction_id`
3. **qicard فقط:** الـ endpoint يرجع فقط معاملات `qicard`

---

**آخر تحديث:** 2025-01-27


