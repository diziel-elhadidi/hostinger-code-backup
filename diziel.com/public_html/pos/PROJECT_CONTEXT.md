# POS SaaS System — Project Context (Updated)

## Overview

This is a full SaaS POS + Inventory + Financial system built with:

* Laravel (Backend API)
* React + Tailwind (Frontend)
* Multi-tenant architecture (vendor-based isolation)

The system is production-ready and designed for real-world commercial usage.

---

## Core Architecture

Vendor (Tenant)
├── Branches
│     ├── Warehouses
│
├── User Devices (session security)
├── Products
├── Categories
├── Customers
├── Orders
├── Inventory
├── Costing (WAC + FIFO)
├── Financial Reports
├── Billing & Subscriptions

---
---

## 🌐 Storefront (Ecommerce System) — CRITICAL EXTENSION

### Overview

The system includes a **fully integrated vendor-based online store (Storefront)**.

This is NOT a separate system.

```text
POS + Storefront = ONE SYSTEM
```

### Store Content Management (About / Contact)

Storefront content pages are managed from dashboard (`/dashboard/store`) and saved on the existing `vendors` tenant record.

Managed fields:

* `about_title`
* `about_content`
* `contact_phone`
* `contact_email`
* `contact_address`

Rules:

* no separate CMS backend
* no separate storefront content database
* keep tenant isolation through existing vendor resolution

---

## 🔴 Core Rule (VERY IMPORTANT)

DO NOT:

* create separate ecommerce backend
* duplicate products table
* duplicate inventory
* create separate order system
* bypass costing logic

ALL online sales MUST:

* use existing OrderService
* use existing inventory system
* use existing costing (FIFO/WAC)

---

## 🧩 Storefront Architecture

### Route Structure

```text
/store/{vendorSlug}
```

Each vendor has its own public store.

---

## 📦 Products (Shared)

Products are shared between:

* POS
* Storefront

Extended fields:

```text
is_online → visible in store
is_published → active in admin
description → storefront content
```

Images:

```text
product_images table (multi-image support)
```

---

## 🧾 Orders (Unified)

Orders are NOT duplicated.

Extended with:

```text
channel = pos | online
```

---

### Online Order Rules

* created from storefront
* processed by same backend logic
* stock deducted normally
* FIFO layers consumed
* costing stored per order item

---

## 📦 Inventory (Shared)

* same warehouses
* same stock balances
* same FIFO layers

```text
NO separate ecommerce inventory allowed
```

---

## 🛒 Cart System

Frontend-only:

```text
storefrontCartStore
```

* stored in localStorage
* isolated from POS cart

---

## 🌐 Public API

```text
/api/store/{vendorSlug}
```

Store info (`GET /api/store/{vendorSlug}`) includes `display_name` (public label: `store_name` when set, otherwise `name`) for header/hero copy alongside `logo_url`.

Endpoints:

* GET /products
* GET /categories
* GET /products/{id}
* POST /orders
* GET /orders/{id}

No authentication required.

---

## 🎨 Vendor Branding System

Each vendor controls:

* primary_color
* secondary_color
* logo
* store_theme (storefront layout preset)

Applied dynamically via:

```css
--primary
--primary-hover
--primary-bg
--primary-border
```

Storefront theme source of truth:

* allowed theme IDs are defined in backend config (`config/storefront_themes.php`)
* dashboard themes page reads available themes from `GET /api/vendor/branding`
* `store_theme` validation is constrained to configured IDs only
* adding a new React storefront theme requires including it in the frontend loader and rebuilding assets
* `uomo` supports variant IDs (`uomo-home-*`) for imported home presets while sharing the same runtime layout component
* `uomo-home-*` IDs are treated as valid runtime theme IDs even if theme discovery list is unavailable

---

### UI Rules (STRICT)

Use ONLY:

```text
bg-bg
bg-card
text-text
text-muted-foreground
bg-primary
hover:bg-primary-hover
border-primary-border
```

DO NOT use:

```text
bg-white
text-black
gray-* / zinc-* / hardcoded colors
```

---

## 🧠 UX Design Direction

Target:

```text
Shopify / Apple-level UX
```

Includes:

* product cards with hover effects
* quick add to cart
* smooth animations
* mobile-first layout
* sticky cart behavior

---

## 📄 Storefront Pages

* Home (hero + featured)
* Products listing
* Product details
* Cart
* Checkout
* Order success

---

## 🧾 Checkout Rules

* guest checkout allowed
* minimal friction
* uses existing order creation

---

## 🔐 Security & Isolation

* vendor_slug determines tenant
* all queries must be scoped by vendor_id
* no cross-vendor access

---

## ⚠️ Constraints

Before implementing ANY change:

Ask:

```text
Will this duplicate logic?
Will this break POS?
Will this affect costing?
```

If YES → DO NOT implement.

---

## 🚀 Current State

✔ Storefront fully functional
✔ Orders unified
✔ Inventory synced
✔ Vendor branding applied (multipart **logo** uploads use `POST /api/vendor/branding`; PHP does not populate `$_FILES` on typical `PUT` multipart requests)
✔ UI upgraded (modern baseline)

---

## 🧭 Next Steps (Storefront)

### Phase 1 (DONE)

* Core backend integration
* Storefront pages
* Basic UI

### Phase 2 (CURRENT)

* UI/UX enhancement
* animations
* mobile optimization

### Phase 3

* online payments
* delivery system
* order tracking UI

### Phase 4

* recommendations
* SEO optimization
* marketing tools

---


## Completed Features

### POS System

* Product selection
* Cart system
* Discounts & taxes
* Payment handling (cash/card)
* Order creation
* Branch + warehouse validation

---

### Orders

* Order creation
* Refund system (stock + costing aware)
* Order history
* Order details panel
* Fulfillment lifecycle status with per-vendor default (`preparing` / `ready` / `completed` / `cancelled`)

---

### Inventory System

* Multi-warehouse support
* Stock tracking per warehouse
* Stock movements (audit trail)
* Low stock detection
* Inventory ledger (/inventory/movements)
* Inventory balances table (materialized stock)

---

### Inventory Operations

* Goods Receipt (purchase)
* Stock Adjustments
* Stock Transfers (FIFO-aware)
* Stock Counts (variance handling)

---

### Costing System (CRITICAL)

#### Weighted Average Cost (WAC)

* Stored in `inventory_balances.average_cost`
* Updated on inbound operations
* Used as fallback for missing FIFO layers

#### FIFO Costing (Advanced)

* Cost layers stored in `inventory_cost_layers`
* Consumption tracked in `inventory_cost_layer_consumptions`
* Sales consume oldest layers first
* Remaining quantity tracked per layer

#### Costing Rules

* Cost is per product per warehouse
* No historical recalculation
* All movements store:

  * unit_cost
  * total_cost
  * avg_cost_after

#### Special Cases

* Transfers:

  * Source consumes FIFO layers
  * Destination recreates layers with same cost
* Refunds:

  * Restores stock as new FIFO layer using original cost
* Stock Count:

  * Gain → creates layer (avg cost)
  * Loss → reduces stock only

---

### Financial Reports

Implemented (API + `/reports/financial` UI + Excel exports under `reports.export`).

Endpoints (relative to `api/` prefix):

* `GET /reports/financial/pnl`
* `GET /reports/financial/sales`
* `GET /reports/financial/inventory`
* `GET /reports/financial/fifo-profit`
* `GET /reports/financial/summary`

Key Metrics:

* Revenue
* Cost of Goods Sold (COGS)
* Gross Profit
* Gross Margin
* Inventory Valuation

Data Source Rules:

* Revenue = `SUM(orders.total)` for the scoped period, or `SUM(order_items.total)` when a **product** filter is applied (line-level basis).
* COGS = `SUM(order_items.cost_of_goods_sold)` (persisted at sale time; aligns with sale `stock_movements` in reconciliation).
* FIFO profit rows use `SUM(inventory_cost_layer_consumptions.total_cost)` per order line when present; otherwise the persisted line COGS.

No recalculation of costing inside report queries.

**Refunds:** Reports only read stored order and line amounts. They do not recompute refund economics. Paid orders that were later refunded may still appear in historical ranges with their **posted** `total` and line `cost_of_goods_sold`; use the refunds module and order status for operational refund reporting.

**Automated tests:** `tests/Feature/FinancialReportsTest.php` exercises all five financial endpoints (filters, empty data, zero revenue margin, FIFO consumption vs COGS fallback, tenant isolation). Tests use `RefreshDatabase` with SQLite in-memory; migrations that used MySQL-only `ALTER ... MODIFY` for enums are skipped on non-MySQL drivers, and `vendor_id` nullability on `users` uses `Schema::change()` on SQLite (requires `doctrine/dbal` in dev).

---

### Import / Export (Products, Categories)

Planned module scope:

* Excel exports for products and categories (vendor-scoped rows only)
* Excel import with per-row validation and error reporting
* Duplicate handling by SKU (skip or update)
* Automatic `vendor_id` assignment on import
* Category mapping by category name (same vendor only)
* UI actions for template download, file upload, and validation feedback

Safety constraints:

* Keep existing product/category CRUD behavior unchanged
* Enforce strict tenant isolation (`vendor_id`) for all import/export operations

---

### Reports & Analytics

* Inventory reports (/reports/inventory)
* Financial reports (/reports/financial)
* Export (Excel / PDF)
* Summary dashboards

---

### Authentication & Permissions

* Laravel Sanctum
* User device sessions track metadata (`ip_address`, `city`, `country`, fingerprint, `device_token`, `device_key`) on login with safe geolocation fallback.
* Middleware enforces blocked-device access with `device_token` as primary identifier and fingerprint fallback for legacy clients.

#### RBAC (Roles & Permissions) — Enterprise Module

The system runs an enterprise-grade RBAC module designed to be operation-based, multi-tenant safe, and future-proof.

**Permission catalog** — `config/permissions.php` is the single source of truth. Permission keys follow `module.resource.operation` (e.g. `products.create`, `orders.refund`, `inventory.transfer`). Each key has a label, description and module group; the catalog is synced into the `permissions` table by `App\Services\PermissionRegistryService`.

**Schema:**

* `permissions` — extended with `module`, `label`, `description`, `is_legacy`.
* `roles` — vendor-scoped (`vendor_id` nullable; super-admin scope = `null`), with `description`, `is_system`, `is_protected`, unique `(vendor_id, name)`.
* `role_user` — many-to-many user ↔ role (multi-role supported).
* `permission_role` — role ↔ permission.
* `permission_user` — direct user permissions (additive overrides; `granted` flag).

**Default vendor roles** are auto-provisioned on vendor creation (`App\Services\VendorRoleService`):

* `Owner` (protected, all vendor permissions, cannot be edited or deleted)
* `Manager`, `Cashier`, `Inventory Manager`, `Store Manager`

**Effective permission resolution** (`App\Traits\HasRoles`):

1. Super admin → unrestricted
2. Owner role → expands to every vendor permission in the catalog
3. Roles → permissions from `permission_role`
4. Direct user permissions (`permission_user`) added on top
5. Legacy alias expansion (e.g. `products.manage` → `products.view/create/update/delete`) keeps older roles working

**API:**

* `GET /api/permissions` — grouped catalog (modules + aliases) for the role editor UI.
* `GET /api/roles`, `GET /api/roles/{id}` — read (perm: `roles.view` or `roles.manage` or `users.manage` or `employees.*`).
* `POST /api/roles`, `PUT /api/roles/{id}`, `DELETE /api/roles/{id}`, `POST /api/roles/{id}/clone` — write (perm: `roles.manage` or `users.manage`).
* `POST /api/users/{id}/roles` — replace assigned roles on a user.
* `auth/me` returns `permissions` (effective), `direct_permissions`, `role_objects`, `roles`, `is_super_admin`, `features`.

**Safety guarantees (enforced server-side):**

* Owner role is immutable & non-deletable (controller + policy + service all enforce).
* Cannot create a role named `Owner`, `Super Admin`, or `SuperAdmin`.
* Cannot assign cross-vendor roles or permissions outside the catalog.
* Cannot delete a role still assigned to employees (`role_in_use`).
* Cannot delete the last Owner of a workspace (`last_owner`).
* Vendor isolation enforced everywhere via `where('vendor_id', $user->vendor_id)`.
* Permission middleware (`permission:roles.manage,...`) gates routes; OR semantics across keys.
* All role mutations are logged through `ActivityLogService` (`roles.create/update/delete/clone`, `users.roles_updated`).

**Frontend:**

* `/dashboard/settings/roles` — list, clone, delete-with-confirmation, owner-locked card.
* `/dashboard/settings/roles/create` — full module-grouped permission editor with search, per-module select-all, sticky save bar, descriptions.
* `/dashboard/settings/roles/:id/edit` — same editor; Owner role displayed read-only.
* Multi-role employee form with optional **Advanced: direct permissions** section (inherited permissions are visualised but not editable).
* `useAuthStore` mirrors the backend alias map (`PERMISSION_ALIASES`) so `can()` and `canAny()` resolve legacy keys identically to the server.

**Tests:** `tests/Feature/RbacRolesAndPermissionsTest.php` covers catalog sync, Owner protection, role CRUD, clone, vendor isolation, cross-vendor blocking, forbidden access, direct permission overrides, legacy alias expansion, and `auth/me` payload shape.

---

### SaaS System

* Vendors (tenants)
* **Vendor account status** (`vendors.status`: `active` | `suspended` | `inactive`), kept in sync with `is_active` for legacy queries. Tenant API routes (after `resolve.vendor`) use `ensure.vendor.active` middleware so only `active` accounts can use the POS API; login is rejected for non-active accounts. Admins manage vendors via `GET/PUT /api/admin/vendors`, default vendor list pagination shows **active** accounts unless `account_status=all` (or a specific status) is passed.
* Feature-based tenant access (`features` + `vendor_features`)
* Subscription plans
* Limits enforcement:

  * max_products
  * max_users
  * max_branches

Feature gating notes:

* Admin can create vendor + owner and assign allowed feature keys.
* API feature middleware can block feature-restricted routes with `403 feature_not_enabled`.
* Frontend sidebar and route visibility can be narrowed by vendor feature assignments.
* Backward compatibility: vendors without assigned feature rows are treated as full-access.

---

### Billing System

* Invoices
* Payments
* Subscription lifecycle
* Auto-renewal with grace period

---

### Performance & Scalability

* DB indexing on critical columns
* Query optimization (no N+1)
* Caching with scoped invalidation
* Slow query logging
* Read/write DB split (future-ready)
* Background jobs (exports)

---

### Data Integrity & Audit

* Stock movements are immutable
* FIFO consumption is tracked
* Reconciliation command:

php artisan inventory:reconcile-costing

Validates:

* stock balances vs movements
* FIFO layers vs balances
* COGS vs movements

---

## Development Rules

* Do NOT rebuild existing modules
* Always extend current architecture
* Maintain multi-tenant isolation
* Do NOT duplicate business logic
* Do NOT recalculate historical cost
* All cost must be derived from stored data

---

## Current State

The system is:

* Full POS + Inventory + Costing + Financial system
* Production-ready
* Audit-capable
* Scalable

---

## Next Steps

1. Monitoring & Observability
2. Broaden automated coverage (beyond financial reports)
3. Financial analytics (advanced KPIs)
4. Optional: Full accounting module (GL integration)

---

## Goal

Build a scalable SaaS ERP system that:

* supports multiple businesses
* provides real financial insights
* ensures auditability and accuracy
* is ready for commercial deployment
