# Trip Flow with Payment Integration

**Date:** 2025-01-27  
**Version:** 1.0

---

## 📋 Overview

This document describes the complete trip lifecycle from creation to completion, including payment processing, coupon application, and driver wallet management.

---

## 🔄 Complete Trip Flow

### Phase 1: Trip Creation

```
1. User creates trip
   POST /api/v1/trips
   
   Request:
   {
     "pickup_address": "123 Main St",
     "destination_address": "456 Oak Ave",
     "vehicle_type": "sedan",
     "base_price": 25.50,
     "scheduled_at": "2025-01-28 10:00:00"
   }
   
   Response:
   {
     "success": true,
     "data": {
       "id": 1,
       "status": "pending",
       "payment_status": "unpaid",
       "base_price": 25.50,
       "final_price": 25.50,
       "coupon_id": null,
       "transaction_id": null
     }
   }
   
   State:
   - trip.status = "pending"
   - trip.payment_status = "unpaid"
   - trip.base_price = 25.50
   - trip.final_price = 25.50 (no discount yet)
   - trip.coupon_id = null
   - trip.transaction_id = null
```

**Key Points:**
- Trip is created with `pending` status
- Payment status is `unpaid`
- No transaction exists yet
- Final price equals base price (no coupon applied)

---

### Phase 2: Coupon Application (Optional)

```
2a. User validates coupon (optional)
   POST /api/v1/coupons/validate
   
   Request:
   {
     "code": "SAVE20",
     "trip_id": 1
   }
   
   Response:
   {
     "success": true,
     "data": {
       "coupon": {...},
       "discount_amount": 5.10,
       "final_price": 20.40
     }
   }

2b. User applies coupon to trip
   POST /api/v1/trips/1/apply-coupon
   
   Request:
   {
     "code": "SAVE20"
   }
   
   Response:
   {
     "success": true,
     "data": {
       "coupon": {...},
       "discount_amount": 5.10,
       "final_price": 20.40,
       "trip": {
         "id": 1,
         "final_price": 20.40,
         "coupon_id": 5
       }
     }
   }
   
   State:
   - trip.final_price = 20.40 (base_price - discount)
   - trip.discount_amount = 5.10
   - trip.coupon_id = 5
```

**Coupon Validation Checks:**
- ✅ Coupon exists and is active
- ✅ Coupon not expired
- ✅ Usage limit not exceeded (total and per-user)
- ✅ Trip amount meets minimum requirement
- ✅ Vehicle type matches (if applicable)

**Key Points:**
- Coupon can be validated before applying
- Discount is calculated and applied
- Final price is updated on trip
- Coupon ID is linked to trip

---

### Phase 3: Driver Offers

```
3. Drivers see available trips and make offers
   GET /api/v1/trips/available (driver endpoint)
   
   Drivers with matching vehicle types see the trip.
   Driver makes an offer:
   
   POST /api/v1/trips/1/offers
   
   Request:
   {
     "price": 20.40,
     "estimated_arrival_time": "2025-01-28 09:45:00",
     "notes": "I can arrive early"
   }
   
   State:
   - Trip has offers
   - trip.status = "pending" (still pending acceptance)
```

**Key Points:**
- Only drivers with matching vehicle types see trips
- Multiple drivers can make offers
- Trip remains pending until offer accepted

---

### Phase 4: Offer Acceptance & Transaction Creation

```
4. User accepts an offer
   POST /api/v1/trips/1/offers/{offer_id}/accept
   
   What happens:
   1. Trip status changes to "accepted"
   2. accepted_driver_id is set
   3. accepted_vehicle_id is set
   4. Transaction is automatically created
   
   State After Acceptance:
   - trip.status = "accepted"
   - trip.accepted_driver_id = 10
   - trip.accepted_vehicle_id = 5
   - trip.transaction_id = 100
   - trip.payment_status = "pending"
   
   Transaction Created:
   {
     "id": 100,
     "transaction_number": "TXN-20250127-001",
     "trip_id": 1,
     "user_id": 1,
     "driver_id": 10,
     "type": "payment",
     "status": "pending",
     "amount": 25.50,              // base_price
     "final_amount": 20.40,         // final_price (after coupon)
     "discount_amount": 5.10,       // coupon discount
     "coupon_id": 5,                // if coupon applied
     "platform_fee_percentage": 15,
     "platform_fee_amount": 3.83,   // 15% of base_price (before discount)
     "driver_earnings": 21.67,      // base_price - platform_fee_amount
     "currency": "USD",
     "payment_status": "pending"
   }
```

**Transaction Calculation:**
```
base_price = 25.50
discount_amount = 5.10 (from coupon)
final_amount = base_price - discount = 20.40

platform_fee_percentage = 15%
platform_fee_amount = base_price * 0.15 = 3.83 (calculated from base_price, before discount)

driver_earnings = base_price - platform_fee_amount = 21.67 (calculated from base_price, before discount)
```

**Key Points:**
- Transaction is created automatically on offer acceptance
- Payment status is set to "pending"
- Platform fee is calculated
- Driver earnings are calculated
- Coupon is linked if applied

---

### Phase 5: Payment Initiation

```
5. User initiates payment
   POST /api/v1/payments/initiate
   
   Request:
   {
     "trip_id": 1,
     "payment_method": "credit_card",
     "payment_gateway": "qicard"
   }
   
   What happens:
   1. Transaction is retrieved or created
   2. Payment is created with QiCard gateway
   3. Gateway returns form_url
   
   Response:
   {
     "success": true,
     "data": {
       "transaction": {
         "id": 100,
         "status": "processing",
         "payment_gateway_transaction_id": "PAY-12345"
       },
       "form_url": "https://payment-gateway.com/form/PAY-12345",
       "redirect_url": "https://payment-gateway.com/form/PAY-12345"
     }
   }
   
   State:
   - transaction.status = "processing"
   - transaction.payment_gateway = "qicard"
   - transaction.payment_gateway_transaction_id = "PAY-12345"
   - trip.payment_status = "pending" (still pending until confirmed)
```

**Key Points:**
- Payment gateway payment is created
- User receives form_url for redirect
- Transaction status becomes "processing"
- Gateway transaction ID is stored

---

### Phase 6: User Payment Processing

```
6. User is redirected to payment gateway
   
   Frontend redirects user to form_url
   User enters card details on QiCard secure form
   User completes payment
   
   Payment Gateway:
   - Processes payment
   - Sends webhook to backend
   - Redirects user to callback URL
```

**Payment Gateway Flow:**
1. User redirected to `form_url`
2. User enters card details
3. Payment processed by QiCard
4. 3DS authentication if required
5. Payment succeeds or fails

---

### Phase 7: Webhook Processing

```
7. Payment gateway sends webhook
   POST /api/v1/payments/webhook/qicard
   
   Webhook Payload:
   {
     "paymentId": "PAY-12345",
     "requestId": "TXN-20250127-001",
     "status": "SUCCESS",
     "amount": 20.40
   }
   
   What happens:
   1. Transaction is found by requestId or paymentId
   2. Status is mapped: "SUCCESS" → "completed"
   3. Transaction is completed
   4. Driver wallet is credited
   5. Coupon usage is recorded
   
   State After Webhook:
   - transaction.status = "completed"
   - transaction.processed_at = "2025-01-27 12:00:00"
   - trip.payment_status = "paid"
   - driver_wallet.balance += 17.34
   - user_coupon_usages record created
   - coupon.used_count += 1
```

**Transaction Completion Process:**
```
1. Update transaction status to "completed"
2. Update trip payment_status to "paid"
3. Credit driver wallet with earnings (17.34)
4. Record coupon usage (if coupon was used)
5. Increment coupon usage count
```

**Key Points:**
- Webhook is received asynchronously
- Transaction is updated automatically
- Driver wallet is credited immediately
- Coupon usage is recorded
- All operations are atomic (database transaction)

---

### Phase 8: User Callback

```
8. User is redirected back to app
   GET /api/v1/payments/callback/100?status=SUCCESS&paymentId=PAY-12345
   
   What happens:
   1. Transaction status is verified from gateway
   2. If webhook already processed, returns current status
   3. If not processed, completes transaction
   
   Response:
   {
     "success": true,
     "data": {
       "transaction": {
         "id": 100,
         "status": "completed",
         "payment_status": "paid"
       },
       "status": "completed",
       "payment_status": "paid"
     }
   }
```

**Key Points:**
- User redirected after payment
- Status is verified from gateway
- Handles cases where webhook hasn't arrived yet
- Frontend can show payment success/failure

---

### Phase 9: Trip Start

```
9. Driver starts trip
   POST /api/v1/trips/1/start
   
   State:
   - trip.status = "started"
   - trip.started_at = "2025-01-28 10:00:00"
   - trip.payment_status = "paid" (unchanged)
```

**Key Points:**
- Trip can be started after payment is confirmed
- Payment status remains "paid"
- Driver can start trip when ready

---

### Phase 10: Trip Completion

```
10. Driver completes trip
    POST /api/v1/trips/1/complete
    
    State:
    - trip.status = "completed"
    - trip.completed_at = "2025-01-28 11:00:00"
    - trip.payment_status = "paid" (unchanged)
    
    Note: Payment was already processed in Phase 7
    Driver wallet was already credited
    No additional payment processing needed
```

**Key Points:**
- Trip completion doesn't trigger payment
- Payment is already completed
- Driver wallet already credited
- Trip status changes to "completed"

---

## 💰 Payment Flow States

### Transaction States:
```
PENDING → PROCESSING → COMPLETED/FAILED
                     ↓
                  REFUNDED (if refunded)
```

### Trip Payment States:
```
UNPAID → PENDING → PAID
                 ↓
              REFUNDED (if refunded)
```

---

## 🔄 Alternative Flows

### Flow A: Payment Failure

```
1. User initiates payment (same as Phase 5)
2. User completes payment on gateway
3. Payment fails
4. Webhook received with status "FAILED"
5. Transaction status = "failed"
6. Trip payment_status = "unpaid"
7. User can retry payment
   POST /api/v1/transactions/100/retry
   (creates new transaction)
```

### Flow B: Refund

```
1. Transaction is completed (Phase 7)
2. Admin or user initiates refund
   POST /api/v1/transactions/100/refund
   
   Request:
   {
     "amount": 20.40,  // full refund, or partial
     "reason": "Customer cancellation"
   }
   
3. Refund processed:
   - Gateway refund is processed
   - Driver wallet is debited (proportional)
   - Refund transaction is created
   - Original transaction status = "refunded"
   - Trip payment_status = "refunded"
```

### Flow C: Trip Cancellation

```
If trip cancelled before payment:
- No transaction exists
- Trip status = "cancelled"
- Payment status = "unpaid"

If trip cancelled after payment:
- Transaction exists and completed
- Refund can be processed (see Flow B)
- Trip status = "cancelled"
- Payment status = "refunded" (if refunded)
```

---

## 💼 Driver Wallet Flow

### Earnings Credit:
```
When payment completes (webhook):
1. Driver wallet is credited with driver_earnings
2. Wallet balance increases
3. Wallet transaction record created (type: "credit")
4. Total earnings updated
```

### Withdrawal:
```
1. Driver requests withdrawal
   POST /api/v1/drivers/wallet/withdraw
   
   Request:
   {
     "amount": 50.00,
     "bank_name": "Bank Name",
     "account_number": "1234567890"
   }
   
2. Withdrawal request created:
   - Amount moved to pending_balance
   - Available balance decreases
   - Wallet transaction created (type: "debit", status: "pending")
   
3. Admin processes withdrawal:
   - Pending balance decreases
   - Transaction status = "completed"
   - Funds transferred to driver
```

---

## 📊 State Summary

### Trip States:
| State | Description | Payment Status | Transaction Status |
|-------|-------------|----------------|-------------------|
| pending | Trip created, waiting for offers | unpaid | - |
| accepted | Offer accepted, transaction created | pending | pending |
| started | Driver started trip | paid | processing/completed |
| completed | Trip completed | paid | completed |
| cancelled | Trip cancelled | unpaid/refunded | -/refunded |

### Transaction States:
| State | Description | Next Actions |
|-------|-------------|--------------|
| pending | Transaction created, not yet processed | Initiate payment |
| processing | Payment initiated, gateway processing | Wait for webhook |
| completed | Payment successful, wallet credited | - |
| failed | Payment failed | Retry payment |
| refunded | Payment refunded | - |

---

## 🔐 Security Considerations

1. **Authorization:**
   - Users can only initiate payments for their trips
   - Drivers can only access their own wallet
   - Webhooks verify transaction identifiers

2. **Idempotency:**
   - Transaction completion is idempotent
   - Prevents duplicate wallet credits
   - Prevents duplicate coupon usage

3. **Data Integrity:**
   - All operations use database transactions
   - Atomic updates prevent race conditions
   - Balance updates are consistent

---

## 🧪 Testing Scenarios

### Happy Path:
1. ✅ Create trip
2. ✅ Apply coupon
3. ✅ Accept offer (transaction created)
4. ✅ Initiate payment
5. ✅ Complete payment (webhook)
6. ✅ Wallet credited
7. ✅ Start trip
8. ✅ Complete trip

### Error Scenarios:
1. ✅ Payment fails (webhook)
2. ✅ Payment retry
3. ✅ Refund processing
4. ✅ Trip cancellation before payment
5. ✅ Trip cancellation after payment

---

## 📚 Related Documentation

- **Payment System Design:** `docs/PAYMENT_SYSTEM_DESIGN.md`
- **Payment Implementation:** `docs/PAYMENT_SYSTEM_IMPLEMENTATION_COMPLETE.md`
- **QiCard Gateway:** `docs/QICARD_GATEWAY_IMPLEMENTATION.md`
- **Backend Review:** `docs/PAYMENT_SYSTEM_BACKEND_REVIEW.md`

---

## 🎯 API Endpoints Reference

### Trip Endpoints:
- `POST /api/v1/trips` - Create trip
- `GET /api/v1/trips` - List trips
- `GET /api/v1/trips/{id}` - Get trip details
- `POST /api/v1/trips/{id}/start` - Start trip
- `POST /api/v1/trips/{id}/complete` - Complete trip

### Coupon Endpoints:
- `POST /api/v1/coupons/validate` - Validate coupon
- `POST /api/v1/trips/{trip}/apply-coupon` - Apply coupon

### Payment Endpoints:
- `POST /api/v1/payments/initiate` - Initiate payment
- `GET /api/v1/payments/{id}/status` - Get payment status
- `GET /api/v1/payments/callback/{transaction}` - Payment callback
- `POST /api/v1/payments/webhook/{gateway}` - Webhook handler

### Transaction Endpoints:
- `GET /api/v1/transactions` - List transactions
- `GET /api/v1/transactions/{id}` - Get transaction details
- `POST /api/v1/transactions/{id}/retry` - Retry failed payment

### Wallet Endpoints:
- `GET /api/v1/drivers/wallet` - Get wallet balance
- `GET /api/v1/drivers/wallet/transactions` - Get wallet transactions
- `POST /api/v1/drivers/wallet/withdraw` - Request withdrawal

---

**End of Document**

