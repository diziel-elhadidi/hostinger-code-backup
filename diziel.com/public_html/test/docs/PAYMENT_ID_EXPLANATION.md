# شرح payment_id للبنك

## ما هو payment_id؟

`payment_id` هو **المعرف الفريد** اللي QiCard (بوابة الدفع) بترجعه في الـ response عند إنشاء أي عملية دفع.

## من أين يأتي payment_id؟

عندما ننشئ عملية دفع مع QiCard:

1. **نرسل request لـ QiCard API:**
```json
POST /api/v1/payment
{
  "requestId": "TXN-20250127-ABC12345",
  "amount": 10000,
  "currency": "IQD"
}
```

2. **QiCard بترجع response:**
```json
{
  "paymentId": "PAY-QICARD-123456789",  // ← هذا هو payment_id
  "formUrl": "https://...",
  "status": "CREATED",
  "requestId": "TXN-20250127-ABC12345"
}
```

3. **نحفظ `paymentId` في قاعدة البيانات:**
   - في جدول `transactions`
   - في العمود `payment_gateway_transaction_id`
   - هذا هو الـ `payment_id` اللي البنك عايزه

## أين يتم حفظه؟

- **الجدول:** `transactions`
- **العمود:** `payment_gateway_transaction_id`
- **المصدر:** حقل `paymentId` من QiCard API response

## مثال عملي:

```sql
SELECT 
    id,
    transaction_number AS reference_number,
    payment_gateway_transaction_id AS payment_id,
    status,
    type
FROM transactions
WHERE payment_gateway = 'qicard'
  AND status = 'completed';
```

**النتيجة:**
```
id | reference_number      | payment_id              | status    | type
1  | TXN-20250127-ABC12345 | PAY-QICARD-123456789   | completed | payment
```

## ملخص:

- **payment_id** = القيمة من حقل `paymentId` في QiCard API response
- **reference_number** = `transaction_number` (من نظامنا)
- الاثنين محفوظين في جدول `transactions`


