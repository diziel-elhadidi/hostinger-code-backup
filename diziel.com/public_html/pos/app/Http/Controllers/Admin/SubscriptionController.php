<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Subscription;
use App\Models\Vendor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class SubscriptionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'vendor_id' => ['nullable', 'string'],
            'status'    => ['nullable', Rule::in(['active', 'trial', 'past_due', 'cancelled', 'suspended', 'expired'])],
            'per_page'  => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $subs = Subscription::with(['vendor:id,name,slug', 'plan:id,name,price'])
            ->when($request->vendor_id, fn ($q, $v) => $q->where('vendor_id', $v))
            ->when($request->status,    fn ($q, $v) => $q->where('status', $v))
            ->orderByDesc('created_at')
            ->paginate($request->integer('per_page', 25));

        return response()->json([
            'data' => $subs->map(fn ($s) => $this->format($s)),
            'meta' => [
                'current_page' => $subs->currentPage(),
                'last_page'    => $subs->lastPage(),
                'per_page'     => $subs->perPage(),
                'total'        => $subs->total(),
            ],
        ]);
    }

    public function store(Request $request, string $vendorId): JsonResponse
    {
        $vendor = Vendor::findOrFail($vendorId);

        $data = $request->validate([
            'plan_id'    => ['required', 'string', Rule::exists('plans', 'id')->where('is_active', true)],
            'status'     => ['required', Rule::in(['active', 'trial', 'past_due'])],
            'starts_at'  => ['required', 'date'],
            'expires_at' => ['nullable', 'date', 'after_or_equal:starts_at'],
            'notes'      => ['nullable', 'string', 'max:1000'],
        ]);

        $data['vendor_id']  = $vendor->id;
        $data['created_by'] = $request->user()->id;

        $subscription = Subscription::create($data);
        $subscription->load('plan');

        // Mirror the chosen plan onto the vendor for fast legacy reads.
        $plan = $subscription->plan;
        $vendor->update([
            'plan_id'             => $plan->id,
            'subscription_status' => $data['status'],
            'plan_expires_at'     => $data['expires_at'] ?? null,
            'max_products'        => $plan->max_products,
            'max_users'           => $plan->max_users,
            'max_branches'        => $plan->max_branches,
        ]);

        return response()->json(['data' => $this->format($subscription)], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $subscription = Subscription::with('plan')->findOrFail($id);

        $data = $request->validate([
            'plan_id'    => ['sometimes', 'string', Rule::exists('plans', 'id')->where('is_active', true)],
            'status'     => ['sometimes', Rule::in(['active', 'trial', 'past_due', 'cancelled', 'suspended', 'expired'])],
            'starts_at'  => ['sometimes', 'date'],
            'expires_at' => ['nullable', 'date'],
            'notes'      => ['nullable', 'string', 'max:1000'],
        ]);

        $subscription->update($data);
        $subscription->refresh()->load('plan');

        $vendor = $subscription->vendor;
        $payload = [
            'subscription_status' => $subscription->status,
            'plan_expires_at'     => $subscription->expires_at,
        ];
        if ($subscription->plan) {
            $payload['plan_id']       = $subscription->plan_id;
            $payload['max_products']  = $subscription->plan->max_products;
            $payload['max_users']     = $subscription->plan->max_users;
            $payload['max_branches']  = $subscription->plan->max_branches;
        }
        $vendor->update($payload);

        return response()->json(['data' => $this->format($subscription)]);
    }

    private function format(Subscription $s): array
    {
        return [
            'id'         => $s->id,
            'vendor'     => $s->vendor ? ['id' => $s->vendor->id, 'name' => $s->vendor->name, 'slug' => $s->vendor->slug] : null,
            'plan'       => $s->plan ? [
                'id'           => $s->plan->id,
                'name'         => $s->plan->name,
                'price'        => (float) $s->plan->price,
                'max_products' => $s->plan->max_products,
                'max_users'    => $s->plan->max_users,
                'max_branches' => $s->plan->max_branches,
            ] : null,
            'status'     => $s->status,
            'starts_at'  => $s->starts_at?->toDateTimeString(),
            'expires_at' => $s->expires_at?->toDateTimeString(),
            'notes'      => $s->notes,
            'created_at' => $s->created_at->toDateTimeString(),
        ];
    }
}
