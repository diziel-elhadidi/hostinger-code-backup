<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Feature;
use App\Models\Plan;
use App\Models\Role;
use App\Models\Subscription;
use App\Models\User;
use App\Models\Vendor;
use App\Services\VendorAdminFinancialService;
use App\Services\VendorRoleService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Support\Str;

class VendorController extends Controller
{
    public function __construct(
        private readonly VendorRoleService $roleService,
        private readonly VendorAdminFinancialService $financials,
    ) {}

    public function create(): JsonResponse
    {
        $plans = Plan::query()
            ->where('is_active', true)
            ->orderBy('price')
            ->get(['id', 'name', 'slug', 'price', 'max_users', 'max_branches', 'max_products']);

        $features = Feature::query()
            ->where('key', '!=', 'dashboard')
            ->orderBy('name')
            ->get(['id', 'key', 'name']);

        $modules = collect(config('permissions.modules', []))
            ->sortBy('order')
            ->map(fn ($m, $key) => [
                'key'         => $key,
                'label'       => $m['label'],
                'description' => $m['description'] ?? '',
                'icon'        => $m['icon'] ?? 'Box',
                'order'       => $m['order'] ?? 999,
                'permissions' => collect($m['permissions'] ?? [])
                    ->map(fn ($p, $pKey) => [
                        'key'         => $pKey,
                        'label'       => $p['label'],
                        'description' => $p['description'] ?? '',
                    ])
                    ->values()
                    ->all(),
            ])
            ->values()
            ->all();

        return response()->json([
            'data' => [
                'plans' => $plans,
                'features' => $features,
                'modules' => $modules,
                'statuses' => ['active', 'inactive', 'suspended'],
                'currencies' => [
                    'USD', 'EUR',
                    'AED', 'BHD', 'DJF', 'DZD', 'EGP', 'IQD', 'ILS', 'JOD', 'KWD', 'KMF',
                    'LBP', 'LYD', 'MAD', 'MRU', 'OMR', 'QAR', 'SAR', 'SDG', 'SOS', 'SYP', 'TND', 'YER',
                ],
            ],
        ]);
    }

    public function features(): JsonResponse
    {
        $features = Feature::query()
            ->where('key', '!=', 'dashboard')
            ->orderBy('name')
            ->get(['id', 'key', 'name']);

        return response()->json(['data' => $features]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255', 'unique:users,email'],
            'password' => ['nullable', 'string', 'min:8', 'max:255'],
            'basic' => ['nullable', 'array'],
            'basic.name' => ['nullable', 'string', 'max:255'],
            'basic.email' => ['nullable', 'email', 'max:255'],
            'basic.phone' => ['nullable', 'string', 'max:50'],
            'basic.country' => ['nullable', 'string', 'max:100'],
            'basic.currency' => ['nullable', 'string', 'size:3'],
            'basic.status' => ['nullable', Rule::in(['active', 'inactive', 'suspended'])],
            'owner' => ['nullable', 'array'],
            'owner.name' => ['nullable', 'string', 'max:255'],
            'owner.email' => ['nullable', 'email', 'max:255', 'unique:users,email'],
            'owner.password' => ['nullable', 'string', 'min:8', 'max:255'],
            'plan_id' => ['nullable', 'string', Rule::exists('plans', 'id')],
            'plan' => ['nullable', 'array'],
            'plan.max_users' => ['nullable', 'integer', 'min:1'],
            'plan.max_branches' => ['nullable', 'integer', 'min:1'],
            'plan.max_products' => ['nullable', 'integer', 'min:1'],
            'features' => ['nullable', 'array'],
            'features.*' => ['string', Rule::exists('features', 'key')],
        ]);

        $vendorName = $data['basic']['name'] ?? $data['name'] ?? null;
        $ownerEmail = $data['owner']['email'] ?? $data['email'] ?? null;
        $ownerPassword = $data['owner']['password'] ?? $data['password'] ?? null;
        $ownerName = $data['owner']['name'] ?? null;

        if (! $vendorName || ! $ownerEmail || ! $ownerPassword) {
            return response()->json([
                'message' => 'Vendor name, owner email, and owner password are required.',
                'code' => 'validation_required_fields',
            ], 422);
        }

        $vendor = DB::transaction(function () use ($data) {
            $basic = $data['basic'] ?? [];
            $plan = $data['plan'] ?? [];
            $vendorName = $basic['name'] ?? $data['name'];
            $ownerEmail = $data['owner']['email'] ?? $data['email'];
            $ownerPassword = $data['owner']['password'] ?? $data['password'];
            $ownerName = $data['owner']['name'] ?? null;
            $status = $basic['status'] ?? 'active';
            $planId = $data['plan_id'] ?? null;
            $planModel = $planId ? Plan::find($planId) : null;

            $maxUsers = $plan['max_users'] ?? $planModel?->max_users;
            $maxBranches = $plan['max_branches'] ?? $planModel?->max_branches;
            $maxProducts = $plan['max_products'] ?? $planModel?->max_products;

            $vendor = Vendor::create([
                'name' => $vendorName,
                'slug' => $this->uniqueSlug($vendorName),
                'plan_id' => $planModel?->id,
                'billing_email' => $basic['email'] ?? null,
                'phone' => $basic['phone'] ?? null,
                'country' => $basic['country'] ?? null,
                'currency' => strtoupper((string) ($basic['currency'] ?? 'USD')),
                'status' => $status,
                'is_active' => $status === 'active',
                'max_users' => $maxUsers,
                'max_branches' => $maxBranches,
                'max_products' => $maxProducts,
            ]);

            $owner = User::create([
                'vendor_id' => $vendor->id,
                'name' => $ownerName ?: ($vendorName . ' Owner'),
                'email' => $ownerEmail,
                'password' => Hash::make($ownerPassword),
                'is_active' => true,
            ]);

            // Provision the catalog default roles (Owner, Manager, Cashier,
            // Inventory Manager, Store Manager) — Owner gets every vendor permission.
            $this->roleService->provisionDefaults($vendor);

            $ownerRole = Role::query()
                ->where('vendor_id', $vendor->id)
                ->where('name', 'Owner')
                ->first();

            if ($ownerRole) {
                $owner->roles()->syncWithoutDetaching([$ownerRole->id]);
            }

            // If features not specified, enable all available features by default.
            $featureKeys = isset($data['features']) && is_array($data['features'])
                ? collect($data['features'])->filter()->values()->all()
                : Feature::pluck('key')->all();

            if ($featureKeys !== []) {
                $vendor->features()->sync($featureKeys);
            }

            return $vendor;
        });

        $vendor = $this->financials->reloadWithFinancials($vendor);
        $vendor->load(['plan:id,name,slug,price', 'latestSubscription']);

        return response()->json(['data' => $this->formatDetail($vendor)], 201);
    }

    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'search'                => ['nullable', 'string', 'max:100'],
            'plan_id'               => ['nullable', 'string', Rule::exists('plans', 'id')],
            /** Legacy: subscription row filter (same as subscription_status). */
            'status'                => ['nullable', Rule::in(['active', 'trial', 'past_due', 'cancelled', 'suspended'])],
            'subscription_status'   => ['nullable', Rule::in(['active', 'trial', 'past_due', 'cancelled', 'suspended'])],
            /** Vendor account lifecycle: omit or empty = active accounts only; `all` = no filter. */
            'account_status'        => ['nullable', Rule::in(['all', 'active', 'suspended', 'inactive'])],
        ]);

        $subscriptionTable = (new Subscription())->getTable();

        $subscriptionFilter = $request->input('subscription_status', $request->input('status'));

        $query = Vendor::with([
            'plan:id,name,slug,price',
            // Qualify columns — latestOfMany() joins a subquery that also exposes vendor_id.
            'latestSubscription' => fn ($q) => $q->select([
                "{$subscriptionTable}.id",
                "{$subscriptionTable}.vendor_id",
                "{$subscriptionTable}.status",
                "{$subscriptionTable}.expires_at",
            ]),
        ])
            ->withCount(['users', 'branches', 'products', 'orders']);

        $query = $this->financials->applyAggregates($query)
            ->when($request->search, function ($q, $s) {
                $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")->orWhere('slug', 'like', "%{$s}%"));
            })
            ->when($request->plan_id, fn ($q, $id) => $q->where('plan_id', $id))
            ->when($subscriptionFilter, fn ($q, $v) => $q->where('subscription_status', $v));

        $accountStatus = $request->input('account_status');
        if ($accountStatus !== 'all') {
            if ($accountStatus === null || $accountStatus === '' || $accountStatus === 'active') {
                $query->where(function ($w) {
                    $w->where('vendors.status', 'active')
                        ->orWhere(function ($w2) {
                            $w2->whereNull('vendors.status')->where('vendors.is_active', true);
                        });
                });
            } else {
                // suspended | inactive — exact match on status column
                $query->where('vendors.status', $accountStatus);
            }
        }

        $vendors = $query->orderByDesc('created_at')
            ->paginate($request->integer('per_page', 25));

        return response()->json([
            'data' => $vendors->map(fn ($v) => $this->formatList($v)),
            'meta' => [
                'current_page' => $vendors->currentPage(),
                'last_page'    => $vendors->lastPage(),
                'per_page'     => $vendors->perPage(),
                'total'        => $vendors->total(),
            ],
            'summary' => $this->summary(),
        ]);
    }

    public function show(string $id): JsonResponse
    {
        $vendor = Vendor::with([
            'plan:id,name,slug,price,max_products,max_users,max_branches',
            'latestSubscription.plan:id,name,price,max_products,max_users,max_branches',
        ])
            ->withTrashed()
            ->findOrFail($id);

        $vendor = $this->financials->reloadWithFinancials($vendor);
        $vendor->load([
            'plan:id,name,slug,price,max_products,max_users,max_branches',
            'latestSubscription.plan:id,name,price,max_products,max_users,max_branches',
        ]);
        $vendor->loadMissing('features');

        $data = $this->formatDetail($vendor);
        $data['assigned_feature_keys'] = $vendor->features->pluck('key')->values()->all();

        return response()->json(['data' => $data]);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $vendor = Vendor::findOrFail($id);

        if ($request->input('plan_id') === '') {
            $request->merge(['plan_id' => null]);
        }

        $data = $request->validate([
            'name'                => ['sometimes', 'required', 'string', 'max:255'],
            'phone'               => ['sometimes', 'nullable', 'string', 'max:50'],
            'country'             => ['sometimes', 'nullable', 'string', 'max:100'],
            'currency'            => ['sometimes', 'nullable', 'string', 'size:3'],
            /** Vendor account lifecycle (distinct from subscription_status). */
            'status'              => ['sometimes', Rule::in(['active', 'suspended', 'inactive'])],
            'plan_id'             => ['sometimes', 'nullable', 'string', Rule::exists('plans', 'id')],
            'subscription_status' => ['sometimes', Rule::in(['active', 'trial', 'past_due', 'cancelled', 'suspended'])],
            'plan_expires_at'     => ['nullable', 'date'],
            'trial_ends_at'       => ['nullable', 'date'],
            'max_branches'        => ['nullable', 'integer', 'min:1'],
            'max_users'           => ['nullable', 'integer', 'min:1'],
            'max_products'        => ['nullable', 'integer', 'min:1'],
            'billing_email'       => ['nullable', 'email', 'max:255'],
            'notes'               => ['nullable', 'string', 'max:5000'],
            'is_active'           => ['sometimes', 'boolean'],
            'features'            => ['sometimes', 'array'],
            'features.*'          => ['string', Rule::exists('features', 'key')],
        ]);

        $featureKeys = null;
        if (array_key_exists('features', $data)) {
            $featureKeys = collect($data['features'])->filter()->values()->all();
            unset($data['features']);
        }

        if (array_key_exists('status', $data)) {
            $data['is_active'] = $data['status'] === 'active';
        }

        if (! empty($data['plan_id'])) {
            $plan = Plan::find($data['plan_id']);
            if ($plan) {
                $data['max_products'] = $plan->max_products;
                $data['max_users']      = $plan->max_users;
                $data['max_branches']   = $plan->max_branches;
            }
        }

        if (isset($data['currency'])) {
            $data['currency'] = strtoupper((string) $data['currency']);
        }

        DB::transaction(function () use ($vendor, $data, $featureKeys) {
            $vendor->update($data);
            if (is_array($featureKeys)) {
                $vendor->features()->sync($featureKeys);
            }
        });

        $vendor->refresh();
        $vendor = $this->financials->reloadWithFinancials($vendor);
        $vendor->load(['plan', 'latestSubscription', 'features']);

        $detail = $this->formatDetail($vendor);
        $detail['assigned_feature_keys'] = $vendor->features->pluck('key')->values()->all();

        return response()->json(['data' => $detail]);
    }

    public function toggleStatus(string $id): JsonResponse
    {
        $vendor = Vendor::findOrFail($id);
        $current = $vendor->effectiveAccountStatus();
        $next = $current === 'active' ? 'suspended' : 'active';

        $vendor->update([
            'status' => $next,
            'is_active' => $next === 'active',
        ]);

        $vendor = $this->financials->reloadWithFinancials($vendor);
        $vendor->load(['plan:id,name,slug,price', 'latestSubscription']);

        return response()->json(['data' => $this->formatDetail($vendor)]);
    }

    public function destroy(string $id): JsonResponse
    {
        $vendor = Vendor::findOrFail($id);
        $vendor->delete();

        return response()->json(['message' => 'Vendor archived successfully.']);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function formatList(Vendor $v): array
    {
        $financials = $this->financials->formatListFinancials($v);

        return [
            'id'                  => $v->id,
            'name'                => $v->name,
            'slug'                => $v->slug,
            'plan'                => $v->plan ? [
                'id'   => $v->plan->id,
                'name' => $v->plan->name,
                'slug' => $v->plan->slug,
            ] : null,
            /** Stored on vendor row (filters / edit form). */
            'subscription_status' => $v->subscription_status,
            'status'              => $v->effectiveAccountStatus(),
            /** Computed for UI — see subscriptionDisplayPayload(). */
            'subscription_display' => $this->subscriptionDisplayPayload($v->latestSubscription, $v),
            'is_active'           => $v->is_active,
            'billing_email'       => $v->billing_email,
            'phone'               => $v->phone,
            'country'             => $v->country,
            'users_count'         => $v->users_count,
            'branches_count'      => $v->branches_count,
            'products_count'      => $v->products_count,
            'orders_count'        => $v->orders_count,
            'financials'          => $financials,
            /** @deprecated Use financials.sales_net — kept for backward compatibility. */
            'orders_total'        => $financials['sales_net'],
            'created_at'          => $v->created_at->toDateTimeString(),
        ];
    }

    private function formatDetail(Vendor $v): array
    {
        $v->loadMissing('latestSubscription.plan:id,name,price,max_products,max_users,max_branches');
        $sub = $v->latestSubscription;

        return array_merge($this->formatList($v), [
            'timezone'        => $v->timezone,
            'currency'        => $v->currency,
            'plan_expires_at' => $v->plan_expires_at?->toDateTimeString(),
            'trial_ends_at'   => $v->trial_ends_at?->toDateTimeString(),
            'max_branches'    => $v->max_branches,
            'max_users'       => $v->max_users,
            'max_products'    => $v->max_products,
            'billing_email'   => $v->billing_email,
            'notes'                => $v->notes,
            'owner'                => $this->resolveOwner($v),
            'financials'           => $this->financials->formatDetailFinancials($v),
            'updated_at'           => $v->updated_at->toDateTimeString(),
            'current_subscription' => $sub ? [
                'id'             => $sub->id,
                'plan'           => $sub->plan ? ['id' => $sub->plan->id, 'name' => $sub->plan->name, 'price' => (float) $sub->plan->price] : null,
                'status'         => $sub->status,
                'display_status' => $sub->effectiveDisplayStatus(),
                'expiring_soon'  => $sub->isExpiringSoon(7),
                'starts_at'      => $sub->starts_at?->toDateTimeString(),
                'expires_at'     => $sub->expires_at?->toDateTimeString(),
            ] : null,
        ]);
    }

    /**
     * @return array{status: string, expiring_soon: bool, expires_at: string|null}
     */
    private function subscriptionDisplayPayload(?Subscription $sub, Vendor $v): array
    {
        if ($sub) {
            return [
                'status'         => $sub->effectiveDisplayStatus(),
                'expiring_soon'  => $sub->isExpiringSoon(7),
                'expires_at'     => $sub->expires_at?->toDateTimeString(),
            ];
        }

        $stored = $v->subscription_status;

        if ($v->plan_expires_at && $v->plan_expires_at->isPast()) {
            if (in_array($stored, ['active', 'trial', 'past_due'], true)) {
                return [
                    'status'        => 'expired',
                    'expiring_soon' => false,
                    'expires_at'    => $v->plan_expires_at->toDateTimeString(),
                ];
            }
        }

        $expiringSoon = false;
        if ($v->plan_expires_at?->isFuture()
            && in_array($stored, ['active', 'trial'], true)
            && $v->plan_expires_at->lte(now()->addDays(7))) {
            $expiringSoon = true;
        }

        return [
            'status'        => $stored,
            'expiring_soon' => $expiringSoon,
            'expires_at'    => $v->plan_expires_at?->toDateTimeString(),
        ];
    }

    private function summary(): array
    {
        $all = Vendor::selectRaw('
            COUNT(*) as total,
            SUM(is_active = 1) as active,
            SUM(is_active = 0) as inactive,
            SUM(subscription_status = "trial") as trial,
            SUM(subscription_status = "past_due") as past_due
        ')->first();

        $accountActive = Vendor::query()->where(function ($w) {
            $w->where('vendors.status', 'active')
                ->orWhere(function ($w2) {
                    $w2->whereNull('vendors.status')->where('vendors.is_active', true);
                });
        })->count();

        $accountSuspended = Vendor::query()->where('vendors.status', 'suspended')->count();
        $accountInactive = Vendor::query()->where('vendors.status', 'inactive')->count();

        return array_merge([
            'total'    => (int) $all->total,
            'active'   => (int) $all->active,
            'inactive' => (int) $all->inactive,
            'trial'    => (int) $all->trial,
            'past_due' => (int) $all->past_due,
            'account_active'    => $accountActive,
            'account_suspended' => $accountSuspended,
            'account_inactive'  => $accountInactive,
        ], $this->financials->platformSummary());
    }

    private function resolveOwner(Vendor $v): ?array
    {
        $owner = User::query()
            ->where('vendor_id', $v->id)
            ->whereHas('roles', fn ($q) => $q->where('name', 'Owner')->where('vendor_id', $v->id))
            ->first();

        if (! $owner) {
            $owner = User::query()->where('vendor_id', $v->id)->orderBy('created_at')->first();
        }

        if (! $owner) {
            return null;
        }

        return [
            'id'        => $owner->id,
            'name'      => $owner->name,
            'email'     => $owner->email,
            'is_active' => $owner->is_active,
        ];
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name);
        $slug = $base !== '' ? $base : 'vendor';
        $suffix = 1;
        while (Vendor::query()->where('slug', $slug)->exists()) {
            $suffix++;
            $slug = ($base !== '' ? $base : 'vendor') . '-' . $suffix;
        }

        return $slug;
    }
}
