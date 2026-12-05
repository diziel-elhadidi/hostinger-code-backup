# رد في جملة واحدة

---

**الموضوع: payment_id و reference_number للحركات**

مساء الخير،

**تاريخ إتمام التكامل:** 27 أكتوبر 2025

**البيانات المطلوبة:**

1. **payment_id:** هو المعرف الفريد اللي QiCard بترجعه في الـ response (حقل `paymentId`) - محفوظ في `transactions.payment_gateway_transaction_id`

2. **reference_number:** هو رقم المعاملة الخاص بنظامنا (مثل: TXN-20250127-ABC12345) - محفوظ في `transactions.transaction_number`
   - **لزمة:** البنك عايزه عشان يربط بين المعاملات في نظامنا والمعاملات في نظامهم + مرجع للعميل

**للحصول عليهما:**
- API: `GET /api/v1/payments/gateway-transactions?type=success` (أو refund أو cancel)
- SQL: `SELECT payment_gateway_transaction_id AS payment_id, transaction_number AS reference_number FROM transactions WHERE payment_gateway = 'qicard'`

**ملاحظة:** `payment_id` هو القيمة اللي QiCard بترجعها في الـ response عند إنشاء الدفع (حقل `paymentId` في JSON response).

---

**مع تحياتنا**

