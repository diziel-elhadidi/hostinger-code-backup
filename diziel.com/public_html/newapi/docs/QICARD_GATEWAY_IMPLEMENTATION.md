# QiCard Payment Gateway Implementation

**Date:** 2025-01-27  
**Status:** ✅ **IMPLEMENTED**

---

## Overview

QiCard Payment Gateway has been fully integrated into the Jeeteak payment system. This implementation provides complete payment processing, status checking, refunds, and webhook handling.

---

## Implementation Details

### 1. Gateway Service

**File:** `app/Services/Payment/Gateways/QiCardGatewayService.php`

**Features:**
- ✅ Create payment
- ✅ Get payment status (by payment ID or request ID)
- ✅ Cancel payment
- ✅ Refund payment (full or partial)
- ✅ Process webhook notifications
- ✅ Status mapping (QiCard → Internal status)

### 2. Configuration

**File:** `config/payment.php`

QiCard configuration added:
```php
'qicard' => [
    'base_url' => env('QICARD_BASE_URL', 'https://uat-sandbox-3ds-api.qi.iq/api/v1/'),
    'terminal_id' => env('QICARD_TERMINAL_ID'),
    'username' => env('QICARD_USERNAME'),
    'password' => env('QICARD_PASSWORD'),
    'api_key' => env('QICARD_API_KEY'),
],
```

### 3. Environment Variables

Add to `.env`:
```env
# QiCard Payment Gateway
QICARD_BASE_URL=https://uat-sandbox-3ds-api.qi.iq/api/v1/
QICARD_TERMINAL_ID=your_terminal_id
QICARD_USERNAME=your_username
QICARD_PASSWORD=your_password
QICARD_API_KEY=your_api_key  # Optional, if using API key auth

# Set QiCard as default gateway
DEFAULT_PAYMENT_GATEWAY=qicard
```

### 4. Integration Points

#### TransactionService
- Updated `processPayment()` to use QiCard gateway
- Updated `refundTransaction()` to process refunds through QiCard
- Added `getGatewayService()` method for gateway selection

#### PaymentController
- `initiate()` - Creates payment and returns form URL
- `webhook()` - Handles QiCard webhook notifications
- `callback()` - Handles user redirect after payment

---

## API Endpoints

### Create Payment
```
POST /api/v1/payments/initiate
```

**Request:**
```json
{
  "trip_id": 1,
  "payment_method": "credit_card",
  "payment_gateway": "qicard"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Payment initiated successfully",
  "data": {
    "transaction": {...},
    "payment_data": {...},
    "form_url": "https://payment-gateway.com/form/...",
    "redirect_url": "https://payment-gateway.com/form/..."
  }
}
```

### Payment Webhook
```
POST /api/v1/payments/webhook/qicard
```

QiCard sends payment status updates to this endpoint. The system automatically:
- Updates transaction status
- Credits driver wallet (if payment successful)
- Records coupon usage

### Payment Callback
```
GET /api/v1/payments/callback/{transaction}
```

User is redirected here after completing payment on QiCard payment form.

---

## Payment Flow

1. **User initiates payment:**
   - POST `/api/v1/payments/initiate`
   - System creates transaction
   - QiCard payment is created
   - Returns `form_url`

2. **User redirected to payment form:**
   - Frontend redirects user to `form_url`
   - User enters card details on QiCard secure form
   - User completes payment

3. **Payment processing:**
   - QiCard processes payment
   - Webhook sent to `/api/v1/payments/webhook/qicard`
   - User redirected to `finishPaymentUrl` (callback)

4. **Transaction completion:**
   - System receives webhook
   - Updates transaction status
   - Credits driver wallet (if successful)
   - Records coupon usage

---

## QiCard Payment Statuses

| QiCard Status | Internal Status | Description |
|--------------|-----------------|-------------|
| CREATED | pending | Payment created |
| FORM_SHOWED | processing | Payment form displayed |
| AUTHENTICATION_REQUIRED | processing | 3DS authentication required |
| AUTHENTICATION_STARTED | processing | Authentication in progress |
| AUTHENTICATED | processing | Authentication completed |
| INITIALIZED | processing | Payment initialized |
| STARTED | processing | Payment processing started |
| SUCCESS | completed | Payment successful |
| FAILED | failed | Payment failed |
| ERROR | failed | Payment error |
| AUTHENTICATION_FAILED | failed | Authentication failed |
| EXPIRED | failed | Payment expired |

---

## Features

### 1. Payment Creation
- Generates unique `requestId` (uses transaction number)
- Includes customer information
- Sets up callback and webhook URLs
- Returns payment form URL for redirect

### 2. Status Checking
- Can check by payment ID or request ID
- Automatic status mapping
- Updates transaction accordingly

### 3. Refunds
- Full or partial refunds
- Supports refund reason
- Updates transaction records

### 4. Webhook Processing
- Automatic transaction status updates
- Wallet crediting on success
- Error handling and logging

### 5. Security
- Basic Auth or API Key authentication
- Terminal ID header required
- Webhook signature verification (ready for implementation)

---

## Testing

### Test Card (from QiCard documentation)
- **PAN (Card Number):** 5213720304238582
- **CVV:** 642
- **Exp:** 01-2032

### Sandbox URL
```
https://uat-sandbox-3ds-api.qi.iq/api/v1/
```

---

## Error Handling

The implementation includes comprehensive error handling:
- Gateway communication errors
- Invalid responses
- Transaction not found
- Status mapping errors

All errors are logged for debugging.

---

## Next Steps

1. **Add Webhook Signature Verification:**
   - Implement signature verification using QiCard's public key
   - Verify webhook authenticity before processing

2. **Add Retry Logic:**
   - Retry failed gateway requests
   - Handle network timeouts

3. **Add Status Polling:**
   - Poll payment status if webhook fails
   - Background job for status updates

4. **Production Configuration:**
   - Update base URL to production
   - Configure production credentials
   - Set up production webhook URL

---

## Files Created/Modified

### Created:
- `app/Services/Payment/Gateways/QiCardGatewayService.php`

### Modified:
- `app/Services/Payment/TransactionService.php`
- `app/Http/Controllers/Payment/PaymentController.php`
- `config/payment.php`
- `routes/api/v1/routes.php`

---

## Documentation References

- QiCard API Documentation: See `docs/postman-collection.yaml`
- Payment System Design: `docs/PAYMENT_SYSTEM_DESIGN.md`
- Implementation Status: `docs/PAYMENT_SYSTEM_IMPLEMENTATION_COMPLETE.md`

---

## Support

For QiCard API support, refer to:
- QiCard API Terms of Service
- QiCard Support Portal
- API Documentation in Postman collection

