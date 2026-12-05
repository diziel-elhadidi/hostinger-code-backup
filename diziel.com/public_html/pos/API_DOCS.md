# POS SaaS API Documentation (Production)

## Base URL

https://diziel.com/pos/public/api

---

# Authentication

## Required Headers

Authorization: Bearer TOKEN  
Accept: application/json  
X-Device-Token: UUID_FROM_APP

Flutter must generate a device token once and store it locally.

Example:

{
  "X-Device-Token": "device-uuid"
}

---

## Login

POST /auth/login

Request:

{
  "email": "admin@demo.com",
  "password": "password"
}

Response:

{
  "user": {
    "id": "ulid",
    "name": "Admin",
    "email": "admin@demo.com",
    "vendor_id": "ulid",
    "subscription_status": "active",
    "roles": ["Owner"],
    "permissions": ["*"],
    "features": ["inventory", "reports"]
  },
  "token": "xxxx"
}

---

## Get Current User

GET /auth/me

---

## Logout

POST /auth/logout

---

# Standard Response

## Success

{
  "data": {},
  "message": "Success"
}

## Error

{
  "message": "Error message",
  "code": "error_code"
}

---

# Important Status Codes

| Code | Meaning |
|---|---|
| 401 | Unauthorized |
| 402 | Subscription expired |
| 403 | Forbidden / blocked |
| 404 | Not found |
| 422 | Validation error |

---

# Store Settings (Vendor Dashboard)

Manage storefront identity/settings for the current authenticated vendor.

## Get Store Settings

GET /vendor/store-settings

Response:

{
  "data": {
    "store_name": "Demo Coffee",
    "slug": "demo-coffee",
    "store_description": "Specialty coffee and bakery.",
    "is_store_active": true,
    "meta_title": "Demo Coffee Store",
    "meta_description": "Order coffee online from Demo Coffee.",
    "primary_color": "#111827",
    "secondary_color": "#4f46e5",
    "logo_url": "https://.../logo.png"
  }
}

## Update Store Settings

PUT /vendor/store-settings

Request (all fields optional; slug auto-generated from store_name when omitted):

{
  "store_name": "Demo Coffee Store",
  "slug": "demo-coffee-store",
  "store_description": "Fresh coffee, pastries, and beans.",
  "is_store_active": true,
  "meta_title": "Demo Coffee Online Store",
  "meta_description": "Shop fresh coffee online."
}

Validation:

- slug must be unique
- slug must be kebab-case (URL-safe)
- max slug length: 100

---
# Storefront (Public Store API)

These endpoints are used for the customer-facing online store.

No authentication required unless stated.

---

## Get Store Info

GET /store/{slug}

Response:

{
"data": {
"store_name": "Demo Coffee",
"slug": "demo-coffee",
"logo_url": "...",
"primary_color": "#111827",
"is_active": true,
"theme": "uomo-1"
}
}

---

## Get Store Products

GET /store/{slug}/products

Response:

{
"data": [
{
"id": "ulid",
"name": "Latte",
"price": 5,
"image": "...",
"is_featured": true,
"options": [
{
"id": "ulid",
"name": "Size",
"is_required": true,
"values": [
{ "id": "ulid", "value": "Small", "price_delta": 0 },
{ "id": "ulid", "value": "Large", "price_delta": 2 }
]
}
]
}
]
}

---

## Get Single Product

GET /store/{slug}/products/{id}

---

## Create Online Order

POST /store/{slug}/checkout

Request:

{
"customer": {
"name": "John",
"phone": "0100000000",
"address": "Cairo"
},
"items": [
{
"product_id": "ulid",
"qty": 1,
"option_value_ids": ["ulid"]
}
]
}

IMPORTANT:

* price is NOT trusted from frontend
* backend recalculates final price

---

## Order Success

GET /store/{slug}/order/{reference}

Response:

{
"data": {
"reference": "ORD-123",
"status": "preparing",
"total": 20,
"items": [
{
"name": "Latte",
"options": [
{ "name": "Size", "value": "Large" }
]
}
]
}
}

---

## Order Tracking

GET /store/{slug}/order/{reference}/tracking

Response:

{
"data": {
"status": "preparing",
"timeline": [
"pending",
"preparing",
"ready",
"completed"
]
}
}

---

# Device Security

Devices are used for login tracking and security only.

## List Devices

GET /settings/devices

## Block Device

POST /settings/devices/{id}/block

## Unblock Device

POST /settings/devices/{id}/unblock

## Logout Specific Device

POST /settings/devices/{id}/logout

## Logout All Devices

POST /settings/devices/logout-all

If device is blocked:

{
  "message": "Device blocked",
  "code": "device_blocked"
}

Status: 403

Flutter must clear token and redirect to login.

---

# POS Flow

1. Login
2. Load branches
3. Select branch
4. Load warehouses for selected branch
5. Select warehouse
6. Load products
7. Create order

Important:

Orders require:

- branch_id
- warehouse_id

Orders do NOT require device_id anymore.

---

# Branches

GET /branches

Response:

{
  "data": [
    {
      "id": "ulid",
      "name": "Main Branch",
      "location": "Cairo"
    }
  ]
}

---

# Warehouses

GET /warehouses

Optional query:

?branch_id=ulid

Response:

{
  "data": [
    {
      "id": "ulid",
      "branch_id": "ulid",
      "name": "Main Warehouse",
      "type": "main",
      "is_default": true,
      "is_active": true
    }
  ]
}

---

# Products

GET /products

Response:

{
  "data": [
    {
      "id": "ulid",
      "name": "Espresso",
      "sku": "COF-001",
      "barcode": "123456789",
      "price": 3.5,
      "category_id": "ulid",
      "stock": 20
    }
  ]
}

## Create Product

POST /products

Supports ecommerce fields:

- `description` (text)
- `is_online` (boolean)
- `is_published` (boolean)
- `image` (file, optional)

## Update Product

PUT /products/{id}

Supports partial updates for ecommerce fields and image.

## Delete Product

DELETE /products/{id}

---

# Categories

GET /categories

POST /categories

PUT /categories/{id}

DELETE /categories/{id}

---

# Orders

## Create Order

POST /orders

Request:

{
  "branch_id": "ulid",
  "warehouse_id": "ulid",
  "customer_id": "ulid",
  "payment_method": "cash",
  "discount": 0,
  "items": [
    {
      "product_id": "ulid",
      "qty": 2,
      "price": 3.5
    }
  ]
}

Response:

{
  "data": {
    "id": "ulid",
    "reference": "ORD-xxxx",
    "total": 7.00,
    "status": "paid"
  },
  "message": "Order created successfully"
}

## List Orders

GET /orders

Filters:

?date_from=2026-04-01&date_to=2026-04-30&customer_id=ulid

## Order Details

GET /orders/{id}

## Refund Order

POST /orders/{id}/refund

## Invoice / Receipt

GET /orders/{id}/invoice

---

# Customers

GET /customers

POST /customers

PUT /customers/{id}

DELETE /customers/{id}

Customer details include:

- total orders
- total spent
- points
- last order
- recent orders

---

# Inventory

## Stock by Warehouse

GET /inventory/warehouses

Filters:

?branch_id=ulid&warehouse_id=ulid&product_id=ulid

## Inventory Movements

GET /inventory/movements

Filters:

?warehouse_id=ulid&product_id=ulid&movement_type=sale_issue&date_from=2026-04-01&date_to=2026-04-30

## FIFO Cost Layers

GET /inventory/cost-layers

## FIFO Layer Consumptions

GET /inventory/cost-layers/{id}/consumptions

---

# Suppliers

GET /suppliers

POST /suppliers

PUT /suppliers/{id}

DELETE /suppliers/{id}

---

# Goods Receipts

GET /receipts

POST /receipts

Required:

{
  "supplier_id": "ulid",
  "branch_id": "ulid",
  "warehouse_id": "ulid",
  "items": [
    {
      "product_id": "ulid",
      "qty": 10,
      "unit_cost": 5
    }
  ]
}

POST /receipts/{id}/post

---

# Stock Adjustments

GET /adjustments

POST /adjustments

Required:

{
  "branch_id": "ulid",
  "warehouse_id": "ulid",
  "type": "adjustment_in",
  "reason": "Manual correction",
  "items": [
    {
      "product_id": "ulid",
      "qty": 5
    }
  ]
}

POST /adjustments/{id}/post

---

# Stock Transfers

GET /transfers

POST /transfers

Request:

{
  "from_branch_id": "ulid",
  "from_warehouse_id": "ulid",
  "to_branch_id": "ulid",
  "to_warehouse_id": "ulid",
  "items": [
    {
      "product_id": "ulid",
      "qty": 5
    }
  ]
}

Actions:

POST /transfers/{id}/approve

POST /transfers/{id}/post

POST /transfers/{id}/receive

Statuses:

- draft
- approved
- in_transit
- received
- cancelled

---

# Stock Counts

GET /stock-counts

POST /stock-counts

Request:

{
  "branch_id": "ulid",
  "warehouse_id": "ulid",
  "items": [
    {
      "product_id": "ulid",
      "system_qty": 10,
      "counted_qty": 8
    }
  ]
}

POST /stock-counts/{id}/post

---

# Notifications

## Get Notifications

GET /notifications

## Get Unread Count

GET /notifications/unread-count

Response:

{
"data": {
"count": 3
}
}

---

## Mark as Read

POST /notifications/{id}/read

---

## Mark All as Read

POST /notifications/read-all

---

## Notification Types

* order_created
* order_ready
* order_completed
* order_cancelled

---


# Reports

## Dashboard Summary

GET /reports/summary

## Sales Report

GET /reports/sales

## Products Report

GET /reports/products

---

# Inventory Reports

GET /reports/inventory

Available report types:

- stock
- movements
- transfers
- counts

---

# Financial Reports

## P&L

GET /reports/financial/pnl

## Sales Analysis

GET /reports/financial/sales

## Inventory Valuation

GET /reports/financial/inventory

## FIFO Profit

GET /reports/financial/fifo-profit

## Financial Summary

GET /reports/financial/summary

Filters:

?date_from=2026-04-01&date_to=2026-04-30&branch_id=ulid&warehouse_id=ulid&product_id=ulid

---

# Export

## Products

GET /export/products

## Categories

GET /export/categories

## Sales Report

GET /export/reports/sales

## Products Report

GET /export/reports/products

## Financial Reports

GET /export/reports/financial/pnl

GET /export/reports/financial/sales

GET /export/reports/financial/inventory

GET /export/reports/financial/fifo-profit

---

# Import

## Products Import

POST /import/products

Form Data:

file: products.xlsx  
duplicates: skip | update

## Categories Import

POST /import/categories

Form Data:

file: categories.xlsx  
duplicates: skip | update

---

# Permissions

Flutter must hide UI based on permissions.

Examples:

- products.view
- products.manage
- customers.view
- orders.view
- inventory.view
- inventory.movements.view
- reports.view
- reports.export
- transfers.view
- stock-counts.view

If forbidden:

{
  "message": "Forbidden",
  "code": "forbidden"
}

Status: 403

---

# Features

Vendor features control available modules.

Examples:

- customers
- catalog
- inventory
- purchasing
- reports
- device_sessions

Dashboard is always available and is NOT a feature.

---

# Subscription Handling

If subscription expired:

{
  "message": "Subscription expired",
  "code": "subscription_expired"
}

Status: 402

Flutter must block app usage and show subscription expired screen.

---

# Flutter Storage Requirements

Flutter must store:

- auth token
- device token
- selected branch_id
- selected warehouse_id
- user permissions
- vendor features

Do NOT store device_id.

---

# Flutter Required Startup Flow

1. Generate/load device token
2. Login
3. Save token
4. Load /auth/me
5. Load branches
6. Select branch
7. Load warehouses by branch
8. Select warehouse
9. Start POS

---

# Notes

- All API calls require Authorization header except login.
- All business data is scoped by vendor_id.
- Orders use warehouse_id for stock deduction and costing.
- Device sessions are only for security, not order creation.
- FIFO/WAC costing is handled by backend.

# Store Themes

## Get Available Themes

GET /store/themes

Response:

{
"data": [
{
"id": "default",
"name": "Default Theme",
"preview": "/themes/default.png"
},
{
"id": "uomo-1",
"name": "Uomo Theme",
"preview": "/themes/uomo-1.png"
}
]
}

---

## Update Theme

PUT /vendor/store-settings

Request:

{
"store_theme": "uomo-1"
}

---
# Important Store Notes

* Products must have:
  is_online = true to appear in store
* Featured products use:
  is_featured = true
* Options (size, color) are required before adding to cart
* Backend validates all prices
* Same product with different options = separate cart lines
* Store theme is loaded dynamically per vendor
