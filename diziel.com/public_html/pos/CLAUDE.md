# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

---

## Project Overview

**Vendora** — Multi-tenant Laravel + React POS SaaS. Each vendor (restaurant/shop) gets isolated data, their own storefront, and a dashboard for orders, inventory, staff, and reporting.

---

## Commands

**On Windows, run Vite builds with PowerShell — the `npm run build` script uses Linux env var syntax and fails on Windows:**

```powershell
# Frontend
$env:NODE_OPTIONS="--max-old-space-size=1536"; npx vite build   # production build
npm run dev                                                       # Vite dev server
npm run dev:full                                                  # PHP server + Vite together

# Backend
composer run dev    # PHP server + queue + log tail + Vite (full local stack)
composer run test   # PHPUnit (clears config cache first)
php artisan test --filter=ReservationTest   # single test class
php artisan migrate
php artisan db:seed
```

Tests use in-memory SQLite. Config: `phpunit.xml` with `.env.testing`.

---

## Architecture

### Multi-Tenancy (Row-Level Isolation)

Single database. Every tenant table has `vendor_id` (ULID, cascade-delete on vendor removal).

**There is no automatic tenant scoping.** Controllers must manually filter every query by `vendor_id`. The `ResolveVendor` middleware loads `Vendor` from the authenticated user and makes it available via `app(Vendor::class)`.

### Auth Flow

- **Dashboard users**: Laravel Sanctum tokens. POST `/api/auth/login` → token. GET `/api/auth/me` returns `user` with `permissions`, `features`, `subscription_status`, `currency`, `reservations_enabled`.
- **Admin**: Separate token namespace. POST `/api/admin/login`.
- **Storefront**: Public routes, no auth.

### Middleware Chain (tenant routes)

`auth:sanctum` → `resolve.vendor` → `ensure.vendor.active` → `check.subscription` → `permission:key` / `feature:key`

`CheckSubscription` auto-expires subscriptions and emits a warning notification once per vendor per day (cached).

### API Conventions

- **Tenant API** (auth required): `/api/{resource}` — standard CRUD, returns JSON.
- **Storefront API** (public): `/api/store/{vendorSlug}/*` — returns branding, products, categories, accepts orders/reservations.
- **Admin API**: `/api/admin/*` — not scoped to user's vendor.
- Permission guard syntax: `middleware('permission:orders.create,orders.view')` — ANY match grants access.
- Feature guard syntax: `middleware('feature:catalog,inventory')`.

### RBAC & Permissions

Single source of truth: `config/permissions.php`. Format: `module.resource.operation` (e.g. `products.manage`, `orders.create`).

Legacy aliases expand at check time (both backend and frontend). For example, `products.manage` expands to `products.view + products.create + products.update + products.delete`.

**Frontend**: `useAuthStore().can('perm')` / `.canAny(['perm1','perm2'])` / `.hasFeature('catalog')`. Super admin (`user.is_super_admin`) bypasses all checks.

**Backend**: `middleware('permission:key')` on routes, or `$this->authorize(...)` in controllers.

### Service Layer

Business logic lives in `app/Services/`. Key services:

| Service | Purpose |
|---|---|
| `NotificationService` | Creates `VendorNotification` rows per active user |
| `FirebaseService` | GA4 Measurement Protocol + FCM push |
| `FifoCostingService` | FIFO cost layer management |
| `OrderService` / `StorefrontOrderService` | Order creation and status transitions |
| `SubscriptionRenewalService` | Auto-expiry logic |
| `PermissionRegistryService` | Syncs `config/permissions.php` to DB |

### Frontend Architecture

**React Router** with layout-based routing in `resources/js/app.tsx`:

| Layout | Used for |
|---|---|
| `AppLayout` | Dashboard (sidebar, topbar, notifications) |
| `PosLayout` | Full-screen POS terminal |
| `StorefrontLayout` | Public storefront |
| `AdminLayout` | Super-admin panel |
| `AuthLayout` | Login only |

All dashboard pages are lazy-loaded (`React.lazy`). Guards: `ProtectedRoute`, `SubscriptionGuard`, `RequirePermission`, `RequireFeature`.

**State (Zustand, persisted to localStorage)**:
- `authStore` — user, token, permission helpers, admin user/token
- `themeStore` — `mode` (light/dark), `preset` (navy/blue/green/…), applies `data-theme` + `.dark` to `<html>`
- `notifyToastStore`, `cartStore`, `storefrontCartStore`, `vendorBrandingStore`

**API**: React Query (TanStack) + axios. Query client in `resources/js/lib/queryClient.ts`.

**i18n**: i18next. Languages: `ar` (Arabic, RTL, default) and `en`. Locales at `resources/js/locales/{ar,en}.json`. Language and direction persisted to localStorage `vendora_lang`.

### Storefront Theme System

Themes are dynamically imported modules: `resources/js/storefront/themes/{theme}/index.ts`.

Each theme exports: `Layout`, `HomePage`, `ProductsPage`, `ProductDetailPage`, `CategoryPage`, `CartPage`, `CheckoutPage`, `OrderSuccessPage`, `OrderTrackingPage`, etc.

`ThemeContext` provides `vendor`, `theme`, and `components` to all storefront pages. Vendor colors (`--vendor-primary`, `--vendor-secondary`) are injected as inline CSS variables by `vendorThemeCss.ts`.

**Never hardcode colors in storefront components.** Use CSS variables or Tailwind tokens so all themes stay consistent.

---

## Key Patterns to Follow

### Adding a new tenant feature

1. Migration with `vendor_id` FK (cascade delete).
2. Model — no global scope; vendor filtering is explicit.
3. Routes in `routes/api.php` under the tenant group with appropriate `permission:` middleware.
4. Controller — always resolve vendor: `$vendor = app(Vendor::class);` then filter queries by `$vendor->id`.
5. FormRequest for validation.
6. Frontend page (lazy-loaded), guarded with `RequirePermission` / `RequireFeature`.
7. Add permission keys to `config/permissions.php` and run `php artisan permissions:sync`.
8. Add i18n keys to both `en.json` and `ar.json`.

### Notification pattern

```php
app(NotificationService::class)->notifyVendor($vendor->id, 'order.new', [
    'title' => 'New Order',
    'message' => "Order #{$order->reference} received",
    'data' => ['order_id' => $order->id],
]);
```

### Analytics pattern (Firebase GA4)

```php
app(FirebaseService::class)->logEvent('order_completed', [
    'vendor_id' => $vendor->id,
    'order_total' => $order->total,
]);
```

---

## Workflow Rules

Before coding any feature:
1. Define DB structure
2. Define API endpoints
3. Define UI/UX
4. Implement in small steps

- Do NOT generate large code blindly
- Every query must respect `vendor_id`
- Premium SaaS UI — no generic admin look
- Keyboard-friendly POS UX
