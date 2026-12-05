# Payment System Design - Coupons, Transactions & Driver Wallet

**Date:** 2025-01-27  
**Status:** Design Document  
**Scope:** Complete payment system with coupons, transactions, and driver wallet

---

## Executive Summary

This document outlines the design for implementing a comprehensive payment system in the Jeeteak platform, including:
- **Coupon System**: Discount codes for users
- **Transaction Management**: Payment processing between users and drivers
- **Third-Party Payment Integration**: Support for external payment gateways
- **Driver Wallet**: Earnings management for drivers

---

## 1. System Architecture Overview

### 1.1 Core Components

```
┌─────────────────────────────────────────────────────────────┐
│                    Payment System Architecture               │
└─────────────────────────────────────────────────────────────┘

┌──────────────┐      ┌──────────────┐      ┌──────────────┐
│   Coupon     │      │ Transaction  │      │ Driver Wallet│
│   System     │─────▶│   Service    │─────▶│   Service    │
└──────────────┘      └──────────────┘      └──────────────┘
      │                      │                      │
      │                      ▼                      │
      │              ┌──────────────┐              │
      │              │ Third-Party  │              │
      │              │   Payment    │              │
      │              │   Gateway    │              │
      │              └──────────────┘              │
      │                      │                      │
      └──────────────────────┴──────────────────────┘
                            │
                            ▼
                    ┌──────────────┐
                    │   Trip       │
                    │   Service    │
                    └──────────────┘
```

### 1.2 Data Flow

1. **User creates trip** → Trip created with `base_price`
2. **User applies coupon** (optional) → Coupon validated, discount calculated
3. **Driver accepts trip** → Transaction initiated
4. **Payment processed** → Third-party gateway handles payment
5. **Transaction completed** → Driver wallet credited (after platform fee)
6. **Trip completed** → Final settlement

---

## 2. Database Schema Design

### 2.1 Coupons Table

```sql
coupons
├── id (bigint, primary key)
├── code (string, unique, indexed)
├── type (enum: percentage, fixed_amount)
├── value (decimal 10,2) - discount value
├── min_order_amount (decimal 10,2, nullable)
├── max_discount (decimal 10,2, nullable) - for percentage coupons
├── usage_limit (integer, nullable) - total usage limit
├── used_count (integer, default 0)
├── user_limit (integer, default 1) - per user usage limit
├── valid_from (datetime)
├── valid_until (datetime)
├── is_active (boolean, default true)
├── applicable_to (enum: all, specific_vehicle_types) - nullable
├── vehicle_types (json, nullable) - if applicable_to is specific
├── description (text, nullable)
├── created_by (foreign key → users.id, nullable)
├── created_at (timestamp)
└── updated_at (timestamp)
```

**Indexes:**
- `code` (unique)
- `is_active`, `valid_from`, `valid_until` (composite)
- `created_by`

### 2.2 User Coupon Usage Table

```sql
user_coupon_usages
├── id (bigint, primary key)
├── user_id (foreign key → users.id)
├── coupon_id (foreign key → coupons.id)
├── trip_id (foreign key → trips.id, nullable)
├── transaction_id (foreign key → transactions.id, nullable)
├── discount_amount (decimal 10,2)
├── used_at (timestamp)
├── created_at (timestamp)
└── updated_at (timestamp)
```

**Indexes:**
- `user_id`, `coupon_id` (composite)
- `trip_id`
- `transaction_id`

### 2.3 Transactions Table

```sql
transactions
├── id (bigint, primary key)
├── transaction_number (string, unique, indexed) - e.g., TXN-20250127-001
├── trip_id (foreign key → trips.id, nullable)
├── user_id (foreign key → users.id)
├── driver_id (foreign key → drivers.id, nullable)
├── type (enum: payment, refund, withdrawal, deposit, commission)
├── status (enum: pending, processing, completed, failed, cancelled, refunded)
├── amount (decimal 10,2)
├── currency (string, default 'USD')
├── platform_fee (decimal 10,2, default 0) - percentage or fixed
├── platform_fee_amount (decimal 10,2, default 0) - calculated fee
├── driver_earnings (decimal 10,2, default 0) - amount driver receives
├── coupon_id (foreign key → coupons.id, nullable)
├── discount_amount (decimal 10,2, default 0)
├── final_amount (decimal 10,2) - amount after discount
├── payment_method (enum: credit_card, debit_card, wallet, bank_transfer, cash)
├── payment_gateway (string, nullable) - e.g., 'stripe', 'paypal'
├── payment_gateway_transaction_id (string, nullable)
├── payment_gateway_response (json, nullable) - full gateway response
├── description (text, nullable)
├── metadata (json, nullable) - additional data
├── processed_at (timestamp, nullable)
├── failed_at (timestamp, nullable)
├── failure_reason (text, nullable)
├── created_at (timestamp)
└── updated_at (timestamp)
```

**Indexes:**
- `transaction_number` (unique)
- `trip_id`
- `user_id`
- `driver_id`
- `status`
- `type`
- `payment_gateway_transaction_id`
- `created_at`

### 2.4 Driver Wallets Table

```sql
driver_wallets
├── id (bigint, primary key)
├── driver_id (foreign key → drivers.id, unique)
├── balance (decimal 10,2, default 0)
├── pending_balance (decimal 10,2, default 0) - pending withdrawals
├── total_earnings (decimal 10,2, default 0) - lifetime earnings
├── total_withdrawn (decimal 10,2, default 0)
├── currency (string, default 'USD')
├── is_active (boolean, default true)
├── last_transaction_at (timestamp, nullable)
├── created_at (timestamp)
└── updated_at (timestamp)
```

**Indexes:**
- `driver_id` (unique)
- `is_active`

### 2.5 Wallet Transactions Table

```sql
wallet_transactions
├── id (bigint, primary key)
├── wallet_id (foreign key → driver_wallets.id)
├── transaction_id (foreign key → transactions.id, nullable)
├── type (enum: credit, debit)
├── amount (decimal 10,2)
├── balance_before (decimal 10,2)
├── balance_after (decimal 10,2)
├── description (text, nullable)
├── reference_type (string, nullable) - e.g., 'Trip', 'Withdrawal'
├── reference_id (bigint, nullable) - ID of related entity
├── status (enum: pending, completed, failed, cancelled)
├── created_at (timestamp)
└── updated_at (timestamp)
```

**Indexes:**
- `wallet_id`
- `transaction_id`
- `type`
- `status`
- `created_at`

### 2.6 Payment Gateway Configurations Table

```sql
payment_gateway_configs
├── id (bigint, primary key)
├── gateway_name (string) - e.g., 'stripe', 'paypal'
├── is_active (boolean, default true)
├── is_default (boolean, default false)
├── config (json) - API keys, secrets, etc.
├── webhook_secret (string, nullable)
├── supported_currencies (json, nullable)
├── supported_payment_methods (json, nullable)
├── created_at (timestamp)
└── updated_at (timestamp)
```

**Indexes:**
- `gateway_name`, `is_active` (composite)
- `is_default`

---

## 3. Business Logic & Flow

### 3.1 Coupon System Flow

#### 3.1.1 Coupon Validation Rules

1. **Code Validation:**
   - Check if coupon exists and is active
   - Check if coupon is within validity period (`valid_from` to `valid_until`)
   - Check if total usage limit not exceeded (`used_count < usage_limit`)
   - Check if user hasn't exceeded per-user limit
   - Check if trip amount meets minimum order requirement
   - Check if coupon applies to trip's vehicle type (if applicable)

2. **Discount Calculation:**
   - **Percentage Coupon:**
     ```
     discount = (trip_amount * percentage) / 100
     if max_discount exists and discount > max_discount:
         discount = max_discount
     ```
   - **Fixed Amount Coupon:**
     ```
     discount = min(coupon_value, trip_amount)
     ```

3. **Final Amount:**
   ```
   final_amount = max(0, trip_amount - discount)
   ```

#### 3.1.2 Coupon Usage Tracking

- When coupon is applied: Create `user_coupon_usages` record
- Increment `coupons.used_count`
- Link to transaction when payment is processed

### 3.2 Transaction Flow

#### 3.2.1 Payment Transaction Lifecycle

```
1. PENDING
   └─> Transaction created when trip is accepted
   
2. PROCESSING
   └─> Payment sent to third-party gateway
   
3. COMPLETED
   └─> Payment confirmed by gateway
   └─> Driver wallet credited
   └─> Trip status updated
   
4. FAILED
   └─> Payment failed at gateway
   └─> Transaction marked as failed
   └─> Trip can be retried or cancelled
   
5. REFUNDED
   └─> Full or partial refund processed
   └─> Driver wallet debited (if already credited)
```

#### 3.2.2 Transaction Creation

**When Trip is Accepted:**
1. Calculate final amount (trip price - coupon discount)
2. Calculate platform fee
3. Calculate driver earnings
4. Create transaction with status `PENDING`
5. Link coupon usage if applicable

**Transaction Amounts:**
```
final_amount = trip_price - discount_amount (what user pays)
platform_fee_amount = base_price * (platform_fee / 100) (calculated from base_price, before discount)
driver_earnings = base_price - platform_fee_amount (calculated from base_price, before discount)
```

**Note:** Platform fee and driver earnings are calculated from `base_price` (before discount) to ensure drivers receive earnings based on the original trip price, while discounts only affect what the user pays.

#### 3.2.3 Payment Processing

**Third-Party Integration:**
1. Initialize payment with gateway
2. Get payment URL/redirect
3. User completes payment
4. Gateway sends webhook callback
5. Verify webhook signature
6. Update transaction status
7. Credit driver wallet if successful

**Payment Gateway Interface:**
```php
interface PaymentGatewayInterface {
    public function initiatePayment(Transaction $transaction): PaymentResponse;
    public function verifyPayment(string $transactionId): PaymentVerification;
    public function processWebhook(array $payload): WebhookResult;
    public function refund(Transaction $transaction, ?float $amount = null): RefundResult;
}
```

### 3.3 Driver Wallet Flow

#### 3.3.1 Wallet Operations

**Credit (Earnings):**
- When trip payment is completed
- Amount: `driver_earnings` from transaction
- Create `wallet_transaction` record
- Update `driver_wallets.balance`
- Update `driver_wallets.total_earnings`

**Debit (Withdrawal):**
- Driver requests withdrawal
- Create withdrawal transaction
- Move amount to `pending_balance`
- Process bank transfer (manual or automated)
- Update `total_withdrawn` when completed

#### 3.3.2 Wallet Balance Calculation

```
available_balance = balance - pending_balance
total_earnings = sum of all credits
total_withdrawn = sum of all successful withdrawals
```

### 3.4 Trip Integration

#### 3.4.1 Trip Payment Fields

Add to `trips` table:
- `final_price` (decimal 10,2) - price after coupon
- `coupon_id` (foreign key → coupons.id, nullable)
- `discount_amount` (decimal 10,2, default 0)
- `transaction_id` (foreign key → transactions.id, nullable)
- `payment_status` (enum: unpaid, pending, paid, refunded)

#### 3.4.2 Trip Payment Flow

1. **Trip Created:**
   - User creates trip with `base_price`
   - `payment_status` = `unpaid`

2. **Coupon Applied (Optional):**
   - User applies coupon code
   - Validate coupon
   - Calculate discount
   - Update trip: `final_price`, `coupon_id`, `discount_amount`

3. **Trip Accepted:**
   - Driver accepts trip
   - Create transaction
   - `payment_status` = `pending`
   - Redirect user to payment gateway

4. **Payment Completed:**
   - Webhook received from gateway
   - Transaction status = `completed`
   - Trip `payment_status` = `paid`
   - Credit driver wallet
   - Trip can proceed

5. **Trip Completed:**
   - Driver completes trip
   - No additional payment processing needed

6. **Refund (if cancelled):**
   - If trip cancelled after payment
   - Process refund through gateway
   - Debit driver wallet (if already credited)
   - Update transaction status = `refunded`
   - Trip `payment_status` = `refunded`

---

## 4. API Endpoints Design

### 4.1 Coupon Endpoints

```
GET    /api/v1/coupons                    - List available coupons (public)
GET    /api/v1/coupons/{code}/validate    - Validate coupon code
POST   /api/v1/coupons                    - Create coupon (SuperAdmin only)
PUT    /api/v1/coupons/{id}               - Update coupon (SuperAdmin only)
DELETE /api/v1/coupons/{id}               - Delete coupon (SuperAdmin only)
GET    /api/v1/coupons/{id}/usage         - Get coupon usage stats (SuperAdmin only)
```

### 4.2 Transaction Endpoints

```
GET    /api/v1/transactions               - List transactions (User/Driver/Admin)
GET    /api/v1/transactions/{id}          - Get transaction details
POST   /api/v1/transactions/{id}/retry    - Retry failed payment
POST   /api/v1/transactions/{id}/refund   - Request refund (Admin only)
GET    /api/v1/trips/{id}/transaction     - Get transaction for trip
```

### 4.3 Wallet Endpoints

```
GET    /api/v1/drivers/wallet             - Get driver wallet (Driver only)
GET    /api/v1/drivers/wallet/transactions - Get wallet transaction history
POST   /api/v1/drivers/wallet/withdraw    - Request withdrawal (Driver only)
GET    /api/v1/drivers/wallet/withdrawals - Get withdrawal history
```

### 4.4 Payment Gateway Endpoints

```
POST   /api/v1/payments/initiate          - Initiate payment for trip
POST   /api/v1/payments/webhook/{gateway} - Webhook endpoint for gateway
GET    /api/v1/payments/{id}/status      - Check payment status
```

---

## 5. Service Layer Design

### 5.1 CouponService

**Methods:**
- `validateCoupon(string $code, float $tripAmount, ?VehicleType $vehicleType): CouponValidationResult`
- `applyCoupon(Trip $trip, string $code): CouponApplicationResult`
- `calculateDiscount(Coupon $coupon, float $amount): float`
- `recordUsage(User $user, Coupon $coupon, Trip $trip, float $discount): void`
- `getAvailableCoupons(?VehicleType $vehicleType = null): Collection`
- `createCoupon(array $data): Coupon`
- `updateCoupon(Coupon $coupon, array $data): Coupon`

### 5.2 TransactionService

**Methods:**
- `createPaymentTransaction(Trip $trip, ?Coupon $coupon = null): Transaction`
- `processPayment(Transaction $transaction, array $paymentData): PaymentResult`
- `completeTransaction(Transaction $transaction, array $gatewayResponse): void`
- `failTransaction(Transaction $transaction, string $reason): void`
- `refundTransaction(Transaction $transaction, ?float $amount = null): RefundResult`
- `getUserTransactions(User $user, array $filters = []): Collection`
- `getDriverTransactions(Driver $driver, array $filters = []): Collection`

### 5.3 WalletService

**Methods:**
- `getOrCreateWallet(Driver $driver): DriverWallet`
- `creditWallet(Driver $driver, Transaction $transaction, float $amount): WalletTransaction`
- `debitWallet(Driver $driver, float $amount, string $description): WalletTransaction`
- `requestWithdrawal(Driver $driver, float $amount, array $bankDetails): WithdrawalRequest`
- `processWithdrawal(WithdrawalRequest $request): void`
- `getWalletBalance(Driver $driver): WalletBalance`
- `getWalletTransactions(Driver $driver, array $filters = []): Collection`

### 5.4 PaymentGatewayService

**Methods:**
- `initiatePayment(Transaction $transaction): PaymentResponse`
- `verifyPayment(string $gatewayTransactionId): PaymentVerification`
- `processWebhook(string $gateway, array $payload): WebhookResult`
- `refund(Transaction $transaction, ?float $amount = null): RefundResult`
- `getSupportedGateways(): Collection`

---

## 6. Enums

### 6.1 CouponType

```php
enum CouponType: string {
    case Percentage = 'percentage';
    case FixedAmount = 'fixed_amount';
}
```

### 6.2 TransactionType

```php
enum TransactionType: string {
    case Payment = 'payment';
    case Refund = 'refund';
    case Withdrawal = 'withdrawal';
    case Deposit = 'deposit';
    case Commission = 'commission';
}
```

### 6.3 TransactionStatus

```php
enum TransactionStatus: string {
    case Pending = 'pending';
    case Processing = 'processing';
    case Completed = 'completed';
    case Failed = 'failed';
    case Cancelled = 'cancelled';
    case Refunded = 'refunded';
}
```

### 6.4 PaymentMethod

```php
enum PaymentMethod: string {
    case CreditCard = 'credit_card';
    case DebitCard = 'debit_card';
    case Wallet = 'wallet';
    case BankTransfer = 'bank_transfer';
    case Cash = 'cash';
}
```

### 6.5 PaymentStatus (for trips)

```php
enum PaymentStatus: string {
    case Unpaid = 'unpaid';
    case Pending = 'pending';
    case Paid = 'paid';
    case Refunded = 'refunded';
}
```

### 6.6 WalletTransactionType

```php
enum WalletTransactionType: string {
    case Credit = 'credit';
    case Debit = 'debit';
}
```

### 6.7 WalletTransactionStatus

```php
enum WalletTransactionStatus: string {
    case Pending = 'pending';
    case Completed = 'completed';
    case Failed = 'failed';
    case Cancelled = 'cancelled';
}
```

---

## 7. Security Considerations

### 7.1 Payment Security

1. **Webhook Verification:**
   - Verify webhook signatures from payment gateways
   - Use HMAC or RSA signature verification
   - Store webhook secrets securely

2. **Transaction Security:**
   - Never expose payment gateway credentials in API responses
   - Use HTTPS for all payment endpoints
   - Implement rate limiting on payment endpoints
   - Log all payment operations for audit

3. **Coupon Security:**
   - Validate coupon usage limits server-side
   - Prevent coupon code enumeration
   - Rate limit coupon validation endpoints

### 7.2 Wallet Security

1. **Balance Integrity:**
   - Use database transactions for all wallet operations
   - Implement optimistic locking to prevent race conditions
   - Audit all wallet transactions

2. **Withdrawal Security:**
   - Require bank account verification
   - Implement withdrawal limits
   - Require 2FA for large withdrawals
   - Manual approval for first withdrawal

---

## 8. Error Handling

### 8.1 Coupon Errors

- `CouponNotFoundException` - Coupon code doesn't exist
- `CouponExpiredException` - Coupon validity period expired
- `CouponUsageLimitExceededException` - Usage limit reached
- `CouponMinimumAmountException` - Trip amount below minimum
- `CouponNotApplicableException` - Coupon doesn't apply to vehicle type

### 8.2 Transaction Errors

- `TransactionNotFoundException` - Transaction doesn't exist
- `PaymentProcessingException` - Payment gateway error
- `InsufficientFundsException` - User doesn't have enough funds
- `RefundNotAllowedException` - Refund not allowed for this transaction

### 8.3 Wallet Errors

- `WalletNotFoundException` - Driver wallet doesn't exist
- `InsufficientWalletBalanceException` - Not enough balance for withdrawal
- `WithdrawalLimitExceededException` - Withdrawal amount exceeds limit

---

## 9. Testing Strategy

### 9.1 Unit Tests

- Coupon validation logic
- Discount calculation
- Transaction amount calculations
- Wallet balance operations

### 9.2 Integration Tests

- Payment gateway integration
- Webhook processing
- End-to-end payment flow
- Refund processing

### 9.3 Test Scenarios

1. **Coupon Scenarios:**
   - Valid coupon application
   - Expired coupon
   - Usage limit exceeded
   - Minimum amount not met
   - Vehicle type mismatch

2. **Payment Scenarios:**
   - Successful payment
   - Failed payment
   - Payment retry
   - Refund processing
   - Partial refund

3. **Wallet Scenarios:**
   - Wallet credit on payment
   - Wallet debit on withdrawal
   - Concurrent transactions
   - Balance calculation

---

## 10. Implementation Phases

### Phase 1: Foundation (Week 1)
- Create database migrations
- Create models and enums
- Implement basic coupon validation
- Create wallet structure

### Phase 2: Core Features (Week 2)
- Implement transaction service
- Integrate payment gateway interface
- Implement wallet service
- Create API endpoints

### Phase 3: Integration (Week 3)
- Integrate with trip lifecycle
- Implement webhook handlers
- Add refund functionality
- Testing and bug fixes

### Phase 4: Advanced Features (Week 4)
- Withdrawal system
- Admin dashboard integration
- Reporting and analytics
- Performance optimization

---

## 11. Configuration

### 11.1 Platform Fee Configuration

Store in `config/payment.php`:
```php
return [
    'platform_fee_percentage' => env('PLATFORM_FEE_PERCENTAGE', 15),
    'platform_fee_fixed' => env('PLATFORM_FEE_FIXED', 0),
    'currency' => env('PAYMENT_CURRENCY', 'USD'),
    'default_gateway' => env('DEFAULT_PAYMENT_GATEWAY', 'stripe'),
];
```

### 11.2 Payment Gateway Configuration

Store gateway-specific configs in `payment_gateway_configs` table:
- API keys
- Webhook secrets
- Supported currencies
- Supported payment methods

---

## 12. Monitoring & Analytics

### 12.1 Key Metrics

- Transaction success rate
- Average transaction amount
- Platform fee revenue
- Driver earnings distribution
- Coupon usage statistics
- Wallet balance trends
- Withdrawal processing time

### 12.2 Logging

- All payment operations
- Webhook events
- Wallet transactions
- Coupon applications
- Failed transactions with reasons

---

## 13. Future Enhancements

1. **Multi-Currency Support:**
   - Currency conversion
   - Multi-currency wallets

2. **Subscription System:**
   - Driver subscriptions
   - Premium features

3. **Loyalty Program:**
   - Points system
   - Rewards redemption

4. **Split Payments:**
   - Multiple payment methods
   - Installment payments

5. **Escrow System:**
   - Hold payments until trip completion
   - Automatic release

---

## Conclusion

This design provides a comprehensive foundation for implementing a robust payment system with coupon support, transaction management, and driver wallet functionality. The system is designed to be scalable, secure, and maintainable while supporting future enhancements.

