<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Plan;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class PlanController extends Controller
{
    public function index(): JsonResponse
    {
        $plans = Plan::orderBy('price')->get()->map(fn ($p) => $this->format($p));

        return response()->json(['data' => $plans]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name'         => ['required', 'string', 'max:100'],
            'price'        => ['required', 'numeric', 'min:0'],
            'max_products' => ['nullable', 'integer', 'min:1'],
            'max_users'    => ['nullable', 'integer', 'min:1'],
            'max_branches' => ['nullable', 'integer', 'min:1'],
            'description'  => ['nullable', 'string', 'max:1000'],
            'is_active'    => ['boolean'],
        ]);

        $data['slug'] = $this->uniqueSlug($data['name']);

        $plan = Plan::create($data);

        return response()->json(['data' => $this->format($plan)], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $plan = Plan::findOrFail($id);

        $data = $request->validate([
            'name'         => ['sometimes', 'required', 'string', 'max:100'],
            'price'        => ['sometimes', 'required', 'numeric', 'min:0'],
            'max_products' => ['nullable', 'integer', 'min:1'],
            'max_users'    => ['nullable', 'integer', 'min:1'],
            'max_branches' => ['nullable', 'integer', 'min:1'],
            'description'  => ['nullable', 'string', 'max:1000'],
            'is_active'    => ['boolean'],
        ]);

        $plan->update($data);

        return response()->json(['data' => $this->format($plan->fresh())]);
    }

    public function destroy(string $id): JsonResponse
    {
        $plan = Plan::withCount(['subscriptions', 'vendors'])->findOrFail($id);

        if ($plan->subscriptions_count > 0) {
            return response()->json([
                'message' => "Cannot delete plan — {$plan->subscriptions_count} subscription(s) are using it.",
            ], 422);
        }

        if ($plan->vendors_count > 0) {
            return response()->json([
                'message' => "Cannot delete plan — {$plan->vendors_count} vendor(s) are assigned to it.",
            ], 422);
        }

        $plan->delete();

        return response()->json(['message' => 'Plan deleted.']);
    }

    private function format(Plan $p): array
    {
        return [
            'id'           => $p->id,
            'name'         => $p->name,
            'slug'         => $p->slug,
            'price'        => (float) $p->price,
            'max_products' => $p->max_products,
            'max_users'    => $p->max_users,
            'max_branches' => $p->max_branches,
            'description'  => $p->description,
            'is_active'    => $p->is_active,
            'created_at'   => $p->created_at->toDateTimeString(),
        ];
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name);
        $slug = $base;
        $i    = 2;

        while (Plan::where('slug', $slug)->exists()) {
            $slug = "{$base}-{$i}";
            $i++;
        }

        return $slug;
    }
}
