# Trip Lifecycle - Complete Documentation with Payments and Transactions

**Date:** 2025-01-XX  
**Version:** 2.0  
**Status:** Complete Documentation

---

## Table of Contents

1. [Introduction](#introduction)
2. [Trip Lifecycle Stages](#trip-lifecycle-stages)
3. [Trip Creation Flow](#trip-creation-flow)
4. [Trip Offer System](#trip-offer-system)
5. [Payment and Transaction Flow](#payment-and-transaction-flow)
6. [Status Transition APIs](#status-transition-apis)
7. [Complete API Reference](#complete-api-reference)
8. [Payment Gateway Integration](#payment-gateway-integration)
9. [Events and Listeners](#events-and-listeners)
10. [Error Handling](#error-handling)
11. [Database Schema](#database-schema)
12. [Example Flows](#example-flows)

---

## Introduction

### Purpose

This document provides a comprehensive guide to the complete trip lifecycle in the Jeeteak backend system, including all payment processing, transaction management, and related operations. It serves as a reference for developers, system integrators, and stakeholders.

### Overview

The Jeeteak trip system is a bidding-based transportation platform where:

1. **Users** create trip requests with pickup/destination details and a base price
2. **Drivers** browse available trips and make competitive offers
3. **Users** accept a driver's offer, creating a binding agreement
4. **Payment transactions** are created and processed through payment gateways
5. **Trips** progress through stages: pending → accepted → started → completed
6. **Drivers** receive earnings credited to their wallets upon payment completion
7. **Coupons** can be applied to reduce trip costs
8. **Refunds** can be processed for completed transactions

### Key Concepts

- **Trip**: A transportation request created by a user
- **Trip Offer**: A driver's bid on a trip with a proposed price
- **Transaction**: A payment record tracking money flow (payment, refund, withdrawal)
- **Payment Gateway**: Third-party service (QiCard) that processes payments
- **Wallet**: Driver's account balance where earnings are credited
- **Coupon**: Discount code that can reduce trip costs

---

## Trip Lifecycle Stages

### Status Flow Diagram

```mermaid
stateDiagram-v2
    [*] --> Pending: User creates trip
    Pending --> Accepted: User accepts offer
    Pending --> Cancelled: User/Driver cancels
    
    Accepted --> Started: Driver/User starts trip
    Accepted --> Cancelled: User/Driver cancels
    
    Started --> Completed: Driver completes trip
    Started --> Cancelled: User/Driver cancels
    
    Completed --> [*]
    Cancelled --> [*]
```

### Status Definitions

| Status | Description | Who Sets It | When | Can Transition To |
|--------|-------------|-------------|------|-------------------|
| **Pending** | Trip created, waiting for driver offers | System | User creates trip | `accepted`, `cancelled` |
| **Accepted** | Offer accepted, driver assigned | System | User accepts an offer | `started`, `cancelled` |
| **Started** | Trip in progress | System | Driver or User starts trip | `completed`, `cancelled` |
| **Completed** | Trip finished successfully | System | Driver completes trip | None (final state) |
| **Cancelled** | Trip cancelled | System | User or Driver cancels | None (final state) |

### Payment Status

Trips also have a `payment_status` field that tracks payment state independently:

| Payment Status | Description | When Set |
|----------------|-------------|----------|
| **unpaid** | No payment initiated | Initial state |
| **pending** | Payment transaction created, awaiting gateway | Transaction created |
| **paid** | Payment completed successfully | Payment gateway confirms |
| **refunded** | Payment refunded (full or partial) | Refund processed |

---

## Trip Creation Flow

### API Endpoint

**POST** `/api/v1/trips`

### Authorization

- ✅ Must be authenticated
- ✅ Must be a regular **user** (not driver or admin)
- ❌ Drivers and SuperAdmins cannot create trips

### Request Body

```json
{
  "trip_title": "Airport Transfer",
  "pickup_address": "123 Main St, City",
  "pickup_lat": 40.7128,
  "pickup_lng": -74.0060,
  "pickup_date": "2025-01-15T10:00:00Z",
  "destination_address": "456 Airport Rd, City",
  "destination_lat": 40.6413,
  "destination_lng": -73.7781,
  "destination_date": "2025-01-15T11:00:00Z",
  "vehicle_type_id": 1,
  "base_price": 50.00,
  "scheduled_at": "2025-01-15T10:00:00Z",
  "description": "Need ride to airport",
  "notes": "Have 2 large suitcases",
  "weight": "50kg",
  "material": "Luggage"
}
```

### Required Fields

- `pickup_address` (string, max:255)
- `destination_address` (string, max:255)
- `vehicle_type_id` (integer, must exist and be active)
- `base_price` (decimal, min:0)
- `scheduled_at` (datetime, must be in future)

### Optional Fields

- `trip_title` (string, nullable)
- `pickup_lat`, `pickup_lng` (decimal, coordinates)
- `destination_lat`, `destination_lng` (decimal, coordinates)
- `pickup_date`, `destination_date` (datetime)
- `description` (text, max:1000)
- `notes` (text, max:1000)
- `weight` (string)
- `material` (string)

### Business Rules

1. Trip status automatically set to `pending`
2. `user_id` automatically set from authenticated user
3. `scheduled_at` must be in the future
4. `vehicle_type_id` must reference an active vehicle type
5. `payment_status` defaults to `unpaid`

### Process Flow

```mermaid
sequenceDiagram
    participant User
    participant API
    participant TripService
    participant DB
    participant EventSystem
    
    User->>API: POST /trips (trip data)
    API->>API: Validate (StoreTripRequest)
    API->>API: Check: User only (not driver/admin)
    API->>TripService: create(tripData)
    TripService->>DB: BEGIN TRANSACTION
    TripService->>DB: Create Trip (status: pending)
    DB-->>TripService: Trip Created
    TripService->>EventSystem: Dispatch TripCreated event
    TripService->>DB: COMMIT
    TripService-->>API: Trip with relationships
    API-->>User: 201 Created + TripResource
```

### Events Dispatched

- **TripCreated**: Dispatched after trip creation
  - Triggers: Cache clearing, notifications, statistics updates

### Response

```json
{
  "success": true,
  "message": "Trip created successfully",
  "data": {
    "id": 1,
    "trip_title": "Airport Transfer",
    "status": "pending",
    "user": { ... },
    "vehicle_type": { ... },
    "pickup_address": "123 Main St, City",
    "destination_address": "456 Airport Rd, City",
    "base_price": "50.00",
    "payment_status": "unpaid",
    "created_at": "2025-01-10T10:00:00Z"
  }
}
```

---

## Trip Offer System

### Overview

Drivers can create offers on pending trips that match their vehicle types. Each driver can have only one pending offer per trip at a time.

### Offer Status Flow

```mermaid
stateDiagram-v2
    [*] --> Pending: Driver creates offer
    Pending --> Accepted: User accepts THIS offer
    Pending --> Rejected: User accepts ANOTHER offer
    Pending --> Withdrawn: Driver withdraws offer
    
    Accepted --> [*]
    Rejected --> [*]
    Withdrawn --> [*]
```

### Offer Statuses

| Status | Description | When Set |
|--------|-------------|----------|
| **Pending** | Offer created, awaiting acceptance | Driver creates offer |
| **Accepted** | User accepted this offer | User accepts offer |
| **Rejected** | Another offer was accepted | System auto-rejects |
| **Withdrawn** | Driver withdrew the offer | Driver withdraws |

### Creating an Offer

**POST** `/api/v1/trips/{trip}/offers`

#### Authorization

- ✅ Must be authenticated
- ✅ Must be a **driver** with verified, active vehicles
- ✅ Trip must be in `pending` status
- ✅ Trip's vehicle type must match driver's vehicle types
- ❌ Cannot have existing pending offer for same trip

#### Request Body

```json
{
  "offered_price": 45.00,
  "vehicle_id": 5,
  "notes": "I can pick you up 10 minutes early"
}
```

#### Required Fields

- `offered_price` (decimal, min:0)
- `vehicle_id` (integer, must belong to driver and be verified/active)

#### Optional Fields

- `notes` (string, max:1000)

#### Business Rules

1. Driver can only have **one pending offer** per trip
2. If driver already has pending offer, must update or withdraw first
3. Vehicle must belong to the driver
4. Vehicle must be verified and active
5. Trip must be in `pending` status
6. If `offered_price` equals trip's `base_price`, it's considered an "approval"

#### Process Flow

```mermaid
sequenceDiagram
    participant Driver
    participant API
    participant TripOfferService
    participant DB
    participant EventSystem
    
    Driver->>API: POST /trips/{trip}/offers
    API->>API: Validate (StoreTripOfferRequest)
    API->>API: Check: Driver, trip pending, no duplicate offer
    API->>TripOfferService: create(trip, driver, data)
    TripOfferService->>DB: BEGIN TRANSACTION
    TripOfferService->>DB: Check for existing pending offer
    alt No existing offer
        TripOfferService->>DB: Create TripOffer (status: pending)
        DB-->>TripOfferService: Offer Created
        TripOfferService->>EventSystem: Dispatch TripOfferCreated event
        TripOfferService->>DB: COMMIT
        TripOfferService-->>API: Offer with relationships
        API-->>Driver: 201 Created + TripOfferResource
    else Existing offer found
        TripOfferService->>DB: ROLLBACK
        TripOfferService-->>API: Error: Already has pending offer
        API-->>Driver: 422 Validation Error
    end
```

### Accepting an Offer

**POST** `/api/v1/trips/{trip}/accept-offer`

#### Authorization

- ✅ Must be trip **owner**
- ✅ Trip must be in `pending` status
- ✅ Offer must exist and be in `pending` status
- ✅ Offer must belong to the trip

#### Request Body

```json
{
  "offer_id": 3
}
```

#### What Happens

1. Trip status → `accepted`
2. `accepted_driver_id` set to offer's driver
3. `accepted_vehicle_id` set to offer's vehicle
4. `accepted_at` timestamp recorded
5. Selected offer status → `accepted`
6. **All other pending offers** → `rejected` (atomic operation)
7. Payment transaction created (if not exists)
8. `final_price` set (equals `base_price` if no coupon)
9. Trip payment status → `pending`

#### Process Flow

```mermaid
sequenceDiagram
    participant User
    participant API
    participant TripService
    participant TripModel
    participant TransactionService
    participant DB
    participant EventSystem
    
    User->>API: POST /trips/{trip}/accept-offer
    API->>API: Validate (AcceptOfferRequest)
    API->>API: Check: User owns trip, trip pending
    API->>TripService: acceptOffer(trip, offer, user)
    TripService->>TripModel: acceptOffer(offer)
    TripModel->>DB: BEGIN TRANSACTION
    TripModel->>DB: Update Trip (status: accepted, driver, vehicle)
    TripModel->>DB: Update Offer (status: accepted)
    TripModel->>DB: Reject all other pending offers
    TripModel->>DB: COMMIT
    TripModel-->>TripService: true
    TripService->>TripService: Set final_price if not set
    TripService->>TransactionService: createPaymentTransaction(trip, coupon)
    TransactionService->>DB: BEGIN TRANSACTION
    TransactionService->>DB: Create Transaction (status: pending)
    TransactionService->>DB: Update Trip (payment_status: pending)
    TransactionService->>DB: COMMIT
    TransactionService-->>TripService: Transaction created
    TripService->>EventSystem: Dispatch TripAccepted event
    TripService->>EventSystem: Dispatch TripOfferAccepted event
    TripService-->>API: Trip with relationships
    API-->>User: 200 OK + TripResource
```

### Withdrawing an Offer

**POST** `/api/v1/trips/{trip}/offers/{offer}/withdraw`

#### Authorization

- ✅ Must be offer **owner** (driver)
- ✅ Offer must be in `pending` status

#### Process Flow

1. Offer status → `withdrawn`
2. TripOfferRejected event dispatched

---

## Payment and Transaction Flow

### Overview

The payment system handles:
1. Transaction creation when offer is accepted
2. Payment initiation with payment gateway
3. Payment processing via gateway
4. Payment completion and driver wallet crediting
5. Coupon application and discount calculation
6. Refund processing

### Transaction Types

| Type | Description | When Created |
|------|-------------|--------------|
| **payment** | Trip payment from user | When offer accepted |
| **refund** | Refund to user | When refund processed |
| **withdrawal** | Driver withdrawal request | When driver requests payout |
| **deposit** | Driver deposit | Future use |
| **commission** | Platform commission | Future use |

### Transaction Statuses

| Status | Description | When Set |
|--------|-------------|----------|
| **pending** | Transaction created, not yet processed | Initial state |
| **processing** | Payment initiated with gateway | Payment processing started |
| **completed** | Payment confirmed by gateway | Gateway confirms success |
| **failed** | Payment failed | Gateway reports failure |
| **cancelled** | Transaction cancelled | Manual cancellation |
| **refunded** | Transaction refunded | Refund processed |

### Transaction Creation

When an offer is accepted, a payment transaction is automatically created:

#### Process

1. **Calculate amounts:**
   - `amount` = trip's `base_price`
   - `discount_amount` = coupon discount (if coupon applied)
   - `final_amount` = `base_price` - `discount_amount`
   - `platform_fee` = configured percentage (default: 15%)
   - `platform_fee_amount` = `base_price * platform_fee / 100` (calculated from base price, before discount)
   - `driver_earnings` = `base_price - platform_fee_amount` (calculated from base price, before discount)

2. **Create transaction:**
   - `transaction_number` = auto-generated (format: `TXN-YYYYMMDD-XXXXXXXX`)
   - `type` = `payment`
   - `status` = `pending`
   - `trip_id`, `user_id`, `driver_id` set
   - `coupon_id` set if coupon applied

3. **Update trip:**
   - `payment_status` = `pending`

#### Transaction Fields

| Field | Description | Example |
|-------|-------------|---------|
| `transaction_number` | Unique transaction ID | `TXN-20250110-ABC12345` |
| `amount` | Original trip price | `50.00` |
| `discount_amount` | Coupon discount | `5.00` |
| `final_amount` | Price after discount | `45.00` |
| `platform_fee` | Platform fee percentage | `15.00` |
| `platform_fee_amount` | Calculated fee (from base_price) | `7.50` |
| `driver_earnings` | Driver receives (from base_price) | `42.50` |
| `currency` | Currency code | `USD` |

### Payment Initiation

**POST** `/api/v1/payments/initiate`

#### Authorization

- ✅ Must be authenticated
- ✅ Must be trip **owner**
- ✅ Trip must be in `accepted` status

#### Request Body

```json
{
  "trip_id": 1,
  "payment_method": "credit_card",
  "payment_gateway": "qicard",
  "finish_url": "https://app.example.com/payment/success",
  "notification_url": "https://api.example.com/payments/webhook/qicard",
  "locale": "en"
}
```

#### Required Fields

- `trip_id` (integer)
- `payment_method` (enum: `credit_card`, `debit_card`, `wallet`)
- `payment_gateway` (enum: `qicard`)

#### Optional Fields

- `finish_url` (string, custom redirect URL)
- `notification_url` (string, custom webhook URL)
- `locale` (enum: `en`, `ar`)

#### Process Flow

```mermaid
sequenceDiagram
    participant User
    participant API
    participant PaymentController
    participant TransactionService
    participant GatewayService
    participant PaymentGateway
    
    User->>API: POST /payments/initiate
    API->>API: Validate (InitiatePaymentRequest)
    API->>API: Check: User owns trip, trip accepted
    API->>PaymentController: initiate(request)
    PaymentController->>TransactionService: getById or createPaymentTransaction
    alt Transaction exists
        TransactionService-->>PaymentController: Existing transaction
    else No transaction
        TransactionService->>DB: Create Transaction
        TransactionService-->>PaymentController: New transaction
    end
    PaymentController->>TransactionService: processPayment(transaction, data)
    TransactionService->>DB: Update transaction (status: processing)
    TransactionService->>GatewayService: createPayment(transaction, options)
    GatewayService->>PaymentGateway: API Call (create payment)
    PaymentGateway-->>GatewayService: Payment form URL + payment ID
    GatewayService-->>TransactionService: Gateway response
    TransactionService->>DB: Update transaction (gateway IDs, response)
    TransactionService-->>PaymentController: Payment initiation data
    PaymentController-->>API: Transaction + form_url
    API-->>User: 200 OK + redirect URL
```

#### Response

```json
{
  "success": true,
  "message": "Payment initiated successfully",
  "data": {
    "transaction": {
      "id": 1,
      "transaction_number": "TXN-20250110-ABC12345",
      "status": "processing",
      "amount": "50.00",
      "final_amount": "45.00",
      "currency": "USD"
    },
    "form_url": "https://gateway.example.com/payment/ABC123",
    "redirect_url": "https://gateway.example.com/payment/ABC123"
  }
}
```

### Payment Gateway Processing

The user is redirected to the payment gateway's form URL where they complete payment. The gateway then:

1. Processes the payment
2. Redirects user back to callback URL
3. Sends webhook notification to server

### Payment Callback

**GET** `/api/v1/payments/callback/{transaction}`

#### Process

1. User redirected from gateway with payment status
2. Server updates transaction based on callback data
3. If payment successful, transaction completed
4. User redirected to finish URL

### Payment Webhook

**POST** `/api/v1/payments/webhook/{gateway}`

#### Process

```mermaid
sequenceDiagram
    participant Gateway
    participant API
    participant PaymentController
    participant TransactionService
    participant WalletService
    participant CouponService
    participant DB
    
    Gateway->>API: POST /payments/webhook/qicard
    API->>PaymentController: webhook(request, gateway)
    PaymentController->>PaymentController: Validate webhook signature
    PaymentController->>DB: Find transaction by requestId/paymentId
    alt Transaction found
        PaymentController->>PaymentController: Map gateway status
        alt Status: completed
            PaymentController->>TransactionService: completeTransaction(transaction, payload)
            TransactionService->>DB: BEGIN TRANSACTION
            TransactionService->>DB: Update transaction (status: completed)
            TransactionService->>DB: Update trip (payment_status: paid)
            TransactionService->>WalletService: creditWallet(driver, transaction, earnings)
            WalletService->>DB: Update driver wallet (balance += earnings)
            WalletService->>DB: Create wallet transaction
            TransactionService->>CouponService: recordUsage(user, coupon, trip, discount)
            CouponService->>DB: Create coupon usage record
            CouponService->>DB: Increment coupon used_count
            TransactionService->>DB: COMMIT
            TransactionService-->>PaymentController: Success
        else Status: failed
            PaymentController->>TransactionService: failTransaction(transaction, reason)
            TransactionService->>DB: Update transaction (status: failed)
            TransactionService->>DB: Update trip (payment_status: unpaid)
        end
        PaymentController-->>API: 200 OK
    else Transaction not found
        PaymentController-->>API: 200 OK (acknowledge, prevent retries)
    end
    API-->>Gateway: 200 OK
```

#### Webhook Payload (QiCard)

```json
{
  "paymentId": "PAY123456",
  "requestId": "TXN-20250110-ABC12345",
  "status": "SUCCESS",
  "amount": 45.00,
  "message": "Payment completed"
}
```

### Payment Completion

When payment is completed:

1. **Transaction updated:**
   - `status` → `completed`
   - `processed_at` → current timestamp
   - `payment_gateway_transaction_id` → gateway payment ID
   - `payment_gateway_response` → full gateway response

2. **Trip updated:**
   - `payment_status` → `paid`

3. **Driver wallet credited:**
   - Wallet balance increased by `driver_earnings`
   - `total_earnings` incremented
   - Wallet transaction record created

4. **Coupon usage recorded:**
   - `UserCouponUsage` record created
   - Coupon `used_count` incremented

### Coupon Application

**POST** `/api/v1/trips/{trip}/apply-coupon`

#### Authorization

- ✅ Must be trip **owner**
- ✅ Trip must be in `pending` or `accepted` status

#### Request Body

```json
{
  "code": "SAVE10"
}
```

#### Process

1. Validate coupon:
   - Coupon exists and is active
   - Not expired
   - Usage limit not exceeded
   - Minimum order amount met
   - Vehicle type applicable (if specified)
   - User usage limit not exceeded

2. Calculate discount:
   - Percentage: `discount = amount * (discount_percentage / 100)`
   - Fixed: `discount = discount_amount`

3. Update trip:
   - `final_price` = `base_price - discount_amount`
   - Coupon ID stored in transaction (when created)

4. If transaction exists, update it:
   - Recalculate `discount_amount` and `final_amount`
   - Recalculate `platform_fee_amount` and `driver_earnings`

### Refund Processing

**POST** `/api/v1/transactions/{transaction}/refund`

#### Authorization

- ✅ Must be authenticated
- ✅ Must be transaction owner or SuperAdmin
- ✅ Transaction must be `completed`

#### Request Body

```json
{
  "amount": 45.00,
  "reason": "Trip cancelled by user"
}
```

#### Process Flow

```mermaid
sequenceDiagram
    participant Admin
    participant API
    participant TransactionService
    participant GatewayService
    participant WalletService
    participant DB
    
    Admin->>API: POST /transactions/{id}/refund
    API->>API: Validate: Transaction completed
    API->>TransactionService: refundTransaction(transaction, amount, reason)
    TransactionService->>DB: BEGIN TRANSACTION
    alt Full refund
        TransactionService->>GatewayService: refundPayment(gateway_id, amount)
        GatewayService->>PaymentGateway: API Call (refund)
        PaymentGateway-->>GatewayService: Refund confirmation
        TransactionService->>WalletService: debitWallet(driver, refund_amount)
        WalletService->>DB: Update wallet (balance -= refund)
        TransactionService->>DB: Create refund transaction
        TransactionService->>DB: Update original transaction (status: refunded)
        TransactionService->>DB: Update trip (payment_status: refunded)
    else Partial refund
        TransactionService->>GatewayService: refundPayment(gateway_id, amount)
        TransactionService->>WalletService: debitWallet(driver, proportional_refund)
        TransactionService->>DB: Create refund transaction
        TransactionService->>DB: Update original transaction (status: refunded)
        TransactionService->>DB: Trip payment_status remains "paid"
    end
    TransactionService->>DB: COMMIT
    TransactionService-->>API: Refund transaction
    API-->>Admin: 200 OK + Refund transaction
```

#### Business Rules

1. Only `completed` transactions can be refunded
2. Refund amount cannot exceed original `final_amount`
3. Driver wallet is debited proportionally
4. Full refund sets trip `payment_status` to `refunded`
5. Partial refund keeps trip `payment_status` as `paid`

---

## Status Transition APIs

### Accept Offer

**POST** `/api/v1/trips/{trip}/accept-offer`

- **Who**: Trip owner
- **Required**: Trip in `pending` status
- **Result**: Trip → `accepted`, payment transaction created

### Start Trip

**POST** `/api/v1/trips/{trip}/start`

- **Who**: Trip owner or accepted driver
- **Required**: Trip in `accepted` status
- **Result**: Trip → `started`

### Complete Trip

**POST** `/api/v1/trips/{trip}/complete`

- **Who**: Accepted driver only
- **Required**: Trip in `started` status
- **Result**: Trip → `completed`
- **Note**: Payment completion is handled separately via webhook

### Cancel Trip

**POST** `/api/v1/trips/{trip}/cancel`

- **Who**: Trip owner or accepted driver
- **Required**: Trip in `pending`, `accepted`, or `started` status
- **Result**: Trip → `cancelled`
- **Optional**: `cancellation_reason` field

---

## Complete API Reference

### Trip Endpoints

| Method | Endpoint | Description | Auth | Who Can Use |
|--------|----------|-------------|------|-------------|
| GET | `/trips` | List trips | Yes | All (filtered by role) |
| GET | `/trips/available` | Available trips for driver | Yes | Drivers only |
| POST | `/trips` | Create trip | Yes | Users only |
| GET | `/trips/{trip}` | Get trip details | Yes | Owner, Accepted Driver, Admin |
| PUT | `/trips/{trip}` | Update trip | Yes | Owner (pending only) |
| DELETE | `/trips/{trip}` | Delete trip | Yes | Owner (pending only), Admin |
| POST | `/trips/{trip}/accept-offer` | Accept offer | Yes | Owner (pending trip) |
| POST | `/trips/{trip}/start` | Start trip | Yes | Owner or Accepted Driver |
| POST | `/trips/{trip}/complete` | Complete trip | Yes | Accepted Driver only |
| POST | `/trips/{trip}/cancel` | Cancel trip | Yes | Owner or Accepted Driver |

### Trip Offer Endpoints

| Method | Endpoint | Description | Auth | Who Can Use |
|--------|----------|-------------|------|-------------|
| GET | `/trips/{trip}/offers` | List offers | Yes | Owner, Accepted Driver, Admin |
| POST | `/trips/{trip}/offers` | Create offer | Yes | Drivers (pending trip) |
| GET | `/trips/{trip}/offers/{offer}` | Get offer | Yes | Owner, Offer Owner, Admin |
| PUT | `/trips/{trip}/offers/{offer}` | Update offer | Yes | Offer Owner (pending) |
| DELETE | `/trips/{trip}/offers/{offer}` | Delete offer | Yes | Offer Owner (pending) |
| POST | `/trips/{trip}/offers/{offer}/withdraw` | Withdraw offer | Yes | Offer Owner (pending) |

### Payment Endpoints

| Method | Endpoint | Description | Auth | Who Can Use |
|--------|----------|-------------|------|-------------|
| POST | `/payments/initiate` | Initiate payment | Yes | Trip owner |
| GET | `/payments/{id}/status` | Get payment status | Yes | Transaction owner |
| GET | `/payments/callback/{transaction}` | Payment callback | No | Public (redirect) |
| POST | `/payments/webhook/{gateway}` | Payment webhook | No | Public (gateway) |

### Transaction Endpoints

| Method | Endpoint | Description | Auth | Who Can Use |
|--------|----------|-------------|------|-------------|
| GET | `/transactions` | List transactions | Yes | Owner (user/driver) |
| GET | `/transactions/{id}` | Get transaction | Yes | Owner |
| POST | `/transactions/{id}/retry` | Retry failed payment | Yes | Transaction owner |
| GET | `/trips/{trip}/transaction` | Get trip transaction | Yes | Trip owner |

### Coupon Endpoints

| Method | Endpoint | Description | Auth | Who Can Use |
|--------|----------|-------------|------|-------------|
| GET | `/coupons` | List available coupons | Yes | All |
| POST | `/coupons/validate` | Validate coupon code | Yes | All |
| POST | `/trips/{trip}/apply-coupon` | Apply coupon to trip | Yes | Trip owner |

---

## Payment Gateway Integration

### Supported Gateways

- **QiCard**: Primary payment gateway

### Gateway Configuration

Gateway settings stored in `payment_gateway_configs` table:
- API credentials
- Merchant ID
- Secret keys
- Environment (sandbox/production)

### Payment Flow

1. **Initiation**: Server creates payment request with gateway
2. **Redirect**: User redirected to gateway payment form
3. **Processing**: User completes payment on gateway
4. **Callback**: Gateway redirects user back with status
5. **Webhook**: Gateway sends server notification (more reliable)

### Gateway Service Interface

All gateways implement:
- `createPayment(Transaction, options)`: Create payment request
- `getPaymentStatus(paymentId)`: Check payment status
- `refundPayment(paymentId, amount, reason)`: Process refund
- `processWebhook(payload, signature)`: Validate and process webhook
- `mapStatus(gatewayStatus)`: Map gateway status to internal status

### Error Handling

- Gateway API failures logged
- Transaction status updated to `failed`
- User notified of payment failure
- Failed transactions can be retried

---

## Events and Listeners

### Trip Events

| Event | Dispatched When | Listeners |
|-------|----------------|-----------|
| **TripCreated** | Trip created | SendTripNotifications, ClearTripCache |
| **TripUpdated** | Trip updated | ClearTripCache |
| **TripAccepted** | Offer accepted | SendTripNotifications, ClearTripCache |
| **TripStarted** | Trip started | SendTripNotifications, LogTripActivity |
| **TripCompleted** | Trip completed | SendTripNotifications, UpdateUserStatistics, UpdateDriverStatistics, LogTripActivity |
| **TripCancelled** | Trip cancelled | SendTripNotifications, LogTripActivity |

### Trip Offer Events

| Event | Dispatched When | Listeners |
|-------|----------------|-----------|
| **TripOfferCreated** | Offer created | SendTripNotifications |
| **TripOfferAccepted** | Offer accepted | SendTripNotifications, ClearTripCache |
| **TripOfferRejected** | Offer rejected/withdrawn | SendTripNotifications |

### Listener Actions

- **SendTripNotifications**: Sends email/SMS/push notifications
- **ClearTripCache**: Invalidates cached trip data
- **UpdateUserStatistics**: Updates user's trip counts, ratings
- **UpdateDriverStatistics**: Updates driver's trip counts, earnings, ratings
- **LogTripActivity**: Records activity logs for audit

---

## Error Handling

### Common Error Scenarios

| Error | HTTP Code | Description | Recovery |
|-------|-----------|-------------|----------|
| Trip not found | 404 | Trip ID doesn't exist | Verify trip ID |
| Unauthorized | 403 | User doesn't have permission | Check authorization rules |
| Invalid status transition | 422 | Status change not allowed | Check current status |
| Duplicate offer | 422 | Driver already has pending offer | Update or withdraw existing offer |
| Payment failed | 422 | Gateway payment failed | Retry payment or contact support |
| Transaction not found | 404 | Transaction ID doesn't exist | Verify transaction ID |
| Insufficient balance | 422 | Driver wallet insufficient for refund | Check wallet balance |
| Coupon invalid | 422 | Coupon expired/invalid | Use different coupon |

### Error Response Format

```json
{
  "success": false,
  "message": "Error message key",
  "errors": {
    "field": ["Validation error message"]
  }
}
```

### Retry Mechanisms

- Failed payments can be retried via `POST /transactions/{id}/retry`
- Creates new transaction for retry
- Original failed transaction remains for audit

---

## Database Schema

### trips Table

| Column | Type | Description | Index |
|--------|------|-------------|-------|
| `id` | bigint | Primary key | Primary |
| `user_id` | bigint | Trip owner | FK, Index |
| `trip_title` | string | Trip title | |
| `status` | enum | pending, accepted, started, completed, cancelled | Index |
| `pickup_address` | string | Pickup location | |
| `pickup_lat` | decimal(10,8) | Pickup latitude | |
| `pickup_lng` | decimal(11,8) | Pickup longitude | |
| `pickup_date` | timestamp | Pickup date/time | |
| `destination_address` | string | Destination location | |
| `destination_lat` | decimal(10,8) | Destination latitude | |
| `destination_lng` | decimal(11,8) | Destination longitude | |
| `destination_date` | timestamp | Destination date/time | |
| `vehicle_type_id` | bigint | Required vehicle type | FK, Index |
| `base_price` | decimal(10,2) | Original trip price | |
| `final_price` | decimal(10,2) | Price after discount | |
| `scheduled_at` | timestamp | Scheduled time | Index |
| `description` | text | Trip description | |
| `notes` | text | Additional notes | |
| `weight` | text | Cargo weight | |
| `material` | text | Cargo material | |
| `accepted_driver_id` | bigint | Accepted driver | FK, Index |
| `accepted_vehicle_id` | bigint | Accepted vehicle | FK, Index |
| `accepted_at` | timestamp | Acceptance timestamp | |
| `started_at` | timestamp | Start timestamp | |
| `completed_at` | timestamp | Completion timestamp | Index |
| `cancelled_at` | timestamp | Cancellation timestamp | Index |
| `cancelled_by` | bigint | Who cancelled | FK, Index |
| `cancellation_reason` | text | Cancellation reason | |
| `payment_status` | enum | unpaid, pending, paid, refunded | |
| `created_at` | timestamp | Creation timestamp | |
| `updated_at` | timestamp | Update timestamp | |

**Composite Indexes:**
- `(user_id, status)`
- `(status, vehicle_type_id)`
- `(status, scheduled_at)`

### trip_offers Table

| Column | Type | Description | Index |
|--------|------|-------------|-------|
| `id` | bigint | Primary key | Primary |
| `trip_id` | bigint | Related trip | FK, Index |
| `driver_id` | bigint | Offering driver | FK, Index |
| `vehicle_id` | bigint | Offered vehicle | FK |
| `offered_price` | decimal(10,2) | Driver's bid | |
| `notes` | text | Offer notes | |
| `status` | enum | pending, accepted, rejected, withdrawn | Index |
| `expires_at` | timestamp | Offer expiration | |
| `accepted_at` | timestamp | Acceptance timestamp | |
| `rejected_at` | timestamp | Rejection timestamp | |
| `created_at` | timestamp | Creation timestamp | |
| `updated_at` | timestamp | Update timestamp | |

### transactions Table

| Column | Type | Description | Index |
|--------|------|-------------|-------|
| `id` | bigint | Primary key | Primary |
| `transaction_number` | string | Unique transaction ID | Unique |
| `trip_id` | bigint | Related trip | FK, Index |
| `user_id` | bigint | Paying user | FK, Index |
| `driver_id` | bigint | Earning driver | FK, Index |
| `type` | enum | payment, refund, withdrawal, deposit, commission | Index |
| `status` | enum | pending, processing, completed, failed, cancelled, refunded | Index |
| `amount` | decimal(10,2) | Original amount | |
| `currency` | string(3) | Currency code | |
| `platform_fee` | decimal(5,2) | Platform fee percentage | |
| `platform_fee_amount` | decimal(10,2) | Calculated fee | |
| `driver_earnings` | decimal(10,2) | Driver receives | |
| `coupon_id` | bigint | Applied coupon | FK |
| `discount_amount` | decimal(10,2) | Discount applied | |
| `final_amount` | decimal(10,2) | Amount after discount | |
| `payment_method` | enum | credit_card, debit_card, wallet | |
| `payment_gateway` | string | Gateway name | |
| `payment_gateway_transaction_id` | string | Gateway payment ID | Index |
| `payment_gateway_response` | json | Full gateway response | |
| `description` | text | Transaction description | |
| `metadata` | json | Additional data | |
| `processed_at` | timestamp | Processing timestamp | |
| `failed_at` | timestamp | Failure timestamp | |
| `failure_reason` | text | Failure reason | |
| `created_at` | timestamp | Creation timestamp | |
| `updated_at` | timestamp | Update timestamp | |

**Composite Indexes:**
- `(user_id, status, type)`
- `(driver_id, status)`
- `(status, created_at)`
- `(trip_id, type)`

### Relationships

- `trips.user_id` → `users.id`
- `trips.vehicle_type_id` → `vehicle_types.id`
- `trips.accepted_driver_id` → `drivers.id`
- `trips.accepted_vehicle_id` → `vehicles.id`
- `trips.cancelled_by` → `users.id`
- `trip_offers.trip_id` → `trips.id`
- `trip_offers.driver_id` → `drivers.id`
- `trip_offers.vehicle_id` → `vehicles.id`
- `transactions.trip_id` → `trips.id`
- `transactions.user_id` → `users.id`
- `transactions.driver_id` → `drivers.id`
- `transactions.coupon_id` → `coupons.id`

---

## Example Flows

### Complete End-to-End Flow

#### Scenario: User creates trip, driver makes offer, user accepts, payment processed, trip completed

```mermaid
sequenceDiagram
    participant User
    participant Driver
    participant API
    participant DB
    participant Gateway
    participant Wallet
    
    Note over User,Wallet: Phase 1: Trip Creation
    User->>API: POST /trips (trip details)
    API->>DB: Create Trip (status: pending)
    DB-->>API: Trip created
    API-->>User: 201 Created
    
    Note over User,Wallet: Phase 2: Driver Makes Offer
    Driver->>API: POST /trips/{trip}/offers (price: 45.00)
    API->>DB: Create TripOffer (status: pending)
    DB-->>API: Offer created
    API-->>Driver: 201 Created
    
    Note over User,Wallet: Phase 3: User Accepts Offer
    User->>API: POST /trips/{trip}/accept-offer (offer_id)
    API->>DB: BEGIN TRANSACTION
    API->>DB: Update Trip (status: accepted, driver, vehicle)
    API->>DB: Update Offer (status: accepted)
    API->>DB: Reject other offers
    API->>DB: Create Transaction (status: pending)
    API->>DB: COMMIT
    API-->>User: 200 OK
    
    Note over User,Wallet: Phase 4: Payment Initiation
    User->>API: POST /payments/initiate (trip_id, gateway: qicard)
    API->>DB: Update Transaction (status: processing)
    API->>Gateway: Create payment request
    Gateway-->>API: Payment form URL
    API-->>User: 200 OK + form_url
    
    Note over User,Wallet: Phase 5: Payment Processing
    User->>Gateway: Complete payment on gateway
    Gateway->>API: POST /payments/webhook/qicard (status: SUCCESS)
    API->>DB: BEGIN TRANSACTION
    API->>DB: Update Transaction (status: completed)
    API->>DB: Update Trip (payment_status: paid)
    API->>Wallet: Credit driver wallet (earnings: 38.25)
    API->>DB: Create wallet transaction
    API->>DB: Record coupon usage
    API->>DB: COMMIT
    API-->>Gateway: 200 OK
    
    Note over User,Wallet: Phase 6: Trip Start
    Driver->>API: POST /trips/{trip}/start
    API->>DB: Update Trip (status: started)
    API-->>Driver: 200 OK
    
    Note over User,Wallet: Phase 7: Trip Completion
    Driver->>API: POST /trips/{trip}/complete
    API->>DB: Update Trip (status: completed)
    API-->>Driver: 200 OK
```

### API Call Sequence Example

#### 1. Create Trip

```http
POST /api/v1/trips
Authorization: Bearer {token}
Content-Type: application/json

{
  "pickup_address": "123 Main St",
  "destination_address": "456 Airport Rd",
  "vehicle_type_id": 1,
  "base_price": 50.00,
  "scheduled_at": "2025-01-15T10:00:00Z"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Trip created successfully",
  "data": {
    "id": 1,
    "status": "pending",
    "base_price": "50.00",
    "payment_status": "unpaid"
  }
}
```

#### 2. Driver Creates Offer

```http
POST /api/v1/trips/1/offers
Authorization: Bearer {driver_token}
Content-Type: application/json

{
  "offered_price": 45.00,
  "vehicle_id": 5,
  "notes": "Can pick up early"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Offer created successfully",
  "data": {
    "id": 3,
    "status": "pending",
    "offered_price": "45.00"
  }
}
```

#### 3. User Accepts Offer

```http
POST /api/v1/trips/1/accept-offer
Authorization: Bearer {user_token}
Content-Type: application/json

{
  "offer_id": 3
}
```

**Response:**
```json
{
  "success": true,
  "message": "Offer accepted successfully",
  "data": {
    "id": 1,
    "status": "accepted",
    "accepted_driver_id": 2,
    "payment_status": "pending"
  }
}
```

#### 4. Initiate Payment

```http
POST /api/v1/payments/initiate
Authorization: Bearer {user_token}
Content-Type: application/json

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
    "transaction": {
      "id": 1,
      "transaction_number": "TXN-20250110-ABC12345",
      "status": "processing",
      "final_amount": "45.00"
    },
    "form_url": "https://gateway.qicard.com/payment/PAY123"
  }
}
```

#### 5. Payment Webhook (from gateway)

```http
POST /api/v1/payments/webhook/qicard
Content-Type: application/json

{
  "paymentId": "PAY123",
  "requestId": "TXN-20250110-ABC12345",
  "status": "SUCCESS",
  "amount": 45.00
}
```

**Response:**
```json
{
  "status": "ok"
}
```

#### 6. Start Trip

```http
POST /api/v1/trips/1/start
Authorization: Bearer {driver_token}
```

**Response:**
```json
{
  "success": true,
  "message": "Trip started successfully",
  "data": {
    "id": 1,
    "status": "started",
    "started_at": "2025-01-15T10:05:00Z"
  }
}
```

#### 7. Complete Trip

```http
POST /api/v1/trips/1/complete
Authorization: Bearer {driver_token}
```

**Response:**
```json
{
  "success": true,
  "message": "Trip completed successfully",
  "data": {
    "id": 1,
    "status": "completed",
    "completed_at": "2025-01-15T11:00:00Z"
  }
}
```

---

## Summary

This document provides a complete reference for the trip lifecycle system, including:

✅ **Trip Management**: Creation, updates, status transitions  
✅ **Offer System**: Creation, acceptance, withdrawal  
✅ **Payment Processing**: Transaction creation, gateway integration, completion  
✅ **Wallet Management**: Driver earnings, withdrawals  
✅ **Coupon System**: Application, validation, usage tracking  
✅ **Refund Processing**: Full and partial refunds  
✅ **Events & Listeners**: Notifications, statistics, caching  
✅ **API Reference**: Complete endpoint documentation  
✅ **Database Schema**: Table structures and relationships  
✅ **Example Flows**: End-to-end scenarios  

The system is designed for scalability, reliability, and maintainability with proper transaction handling, error management, and audit trails.

---

**Document Version:** 2.0  
**Last Updated:** 2025-01-XX  
**Maintained By:** Development Team

