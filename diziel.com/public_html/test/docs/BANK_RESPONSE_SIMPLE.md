# رد مختصر للبنك

---

**الموضوع: payment_id و reference_number للحركات**

مساء الخير،

**تاريخ إتمام التكامل:** 27 أكتوبر 2025

**البيانات المطلوبة (عمودين):**

1. **payment_id:** هو المعرف الفريد اللي QiCard بترجعه في الـ response (حقل `paymentId`) - محفوظ في `transactions.payment_gateway_transaction_id`

2. **reference_number:** هو رقم المعاملة الخاص بنظامنا - محفوظ في `transactions.transaction_number`

**ملاحظة:** `payment_id` هو القيمة اللي QiCard بترجعها في الـ JSON response عند إنشاء الدفع، مثال:
```json
{
  "paymentId": "PAY-123456789",  // هذا هو payment_id
  "formUrl": "...",
  "status": "CREATED"
}
```

**للحصول عليهما:**
- API: `GET /api/v1/payments/gateway-transactions?type=success` (أو refund أو cancel)
- SQL: 
```sql
SELECT 
    payment_gateway_transaction_id AS payment_id,
    transaction_number AS reference_number
FROM transactions 
WHERE payment_gateway = 'qicard';
```

---

**مع تحياتنا**

