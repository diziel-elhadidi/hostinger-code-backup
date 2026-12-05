# API للحصول على payment_id - للبنك

## 🔗 الـ Endpoint:

```
GET /api/v1/payments/gateway-transactions
```

---

## 📋 الاستخدام:

### للحصول على payment_id للحركات الناجحة:
```
GET /api/v1/payments/gateway-transactions?type=success
```

### للحصول على payment_id للحركات المسترجعة:
```
GET /api/v1/payments/gateway-transactions?type=refund
```

### للحصول على payment_id للحركات الملغاة:
```
GET /api/v1/payments/gateway-transactions?type=cancel
```

---

## 📥 الـ Response:

```json
{
  "success": true,
  "data": {
    "transactions": [
      {
        "payment_id": "PAY-QICARD-123456789",
        "reference_number": "TXN-20250127-ABC12345"
      }
    ]
  }
}
```

---

## 🔑 الحقول:

- **payment_id:** المعرف الفريد من QiCard
- **reference_number:** رقم المعاملة من نظامنا

---

## 🔐 المصادقة:

```
Authorization: Bearer {token}
```

---

**Base URL:** `https://your-domain.com/api/v1/payments/gateway-transactions`


