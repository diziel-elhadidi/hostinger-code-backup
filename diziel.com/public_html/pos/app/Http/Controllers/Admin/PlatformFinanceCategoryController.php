<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\PlatformFinanceCategory;
use App\Models\PlatformFinanceEntry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class PlatformFinanceCategoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'type' => ['nullable', Rule::in(['revenue', 'expense'])],
        ]);

        $categories = PlatformFinanceCategory::query()
            ->when($request->type, fn ($q, $t) => $q->where('type', $t))
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get()
            ->map(fn (PlatformFinanceCategory $c) => $this->format($c));

        return response()->json(['data' => $categories]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'type'        => ['required', Rule::in(['revenue', 'expense'])],
            'name'        => ['required', 'string', 'max:120'],
            'slug'        => ['nullable', 'string', 'max:80', 'alpha_dash'],
            'description' => ['nullable', 'string', 'max:500'],
            'color'       => ['nullable', 'string', 'max:20'],
            'is_active'   => ['sometimes', 'boolean'],
            'sort_order'  => ['nullable', 'integer', 'min:0', 'max:9999'],
        ]);

        $slug = $data['slug'] ?? Str::slug($data['name']);
        if (PlatformFinanceCategory::query()->where('type', $data['type'])->where('slug', $slug)->exists()) {
            $slug = $slug.'-'.Str::lower(Str::random(4));
        }

        $category = PlatformFinanceCategory::create([
            'type'        => $data['type'],
            'name'        => $data['name'],
            'slug'        => $slug,
            'description' => $data['description'] ?? null,
            'color'       => $data['color'] ?? null,
            'is_system'   => false,
            'is_active'   => $data['is_active'] ?? true,
            'sort_order'  => $data['sort_order'] ?? 500,
        ]);

        return response()->json(['data' => $this->format($category)], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $category = PlatformFinanceCategory::findOrFail($id);

        $data = $request->validate([
            'name'        => ['sometimes', 'required', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:500'],
            'color'       => ['nullable', 'string', 'max:20'],
            'is_active'   => ['sometimes', 'boolean'],
            'sort_order'  => ['nullable', 'integer', 'min:0', 'max:9999'],
        ]);

        if ($category->is_system && array_key_exists('name', $data)) {
            unset($data['name']);
        }

        $category->update($data);

        return response()->json(['data' => $this->format($category->fresh())]);
    }

    public function destroy(string $id): JsonResponse
    {
        $category = PlatformFinanceCategory::findOrFail($id);

        if ($category->is_system) {
            return response()->json(['message' => 'System categories cannot be deleted.'], 422);
        }

        if ($category->entries()->exists()) {
            return response()->json(['message' => 'Category has entries. Deactivate it instead or reassign entries.'], 422);
        }

        $category->delete();

        return response()->json(['message' => 'Category deleted.']);
    }

    private function format(PlatformFinanceCategory $c): array
    {
        return [
            'id'          => $c->id,
            'type'        => $c->type,
            'name'        => $c->name,
            'slug'        => $c->slug,
            'description' => $c->description,
            'color'       => $c->color,
            'is_system'   => $c->is_system,
            'is_active'   => $c->is_active,
            'sort_order'  => $c->sort_order,
            'entries_count' => $c->entries_count ?? null,
        ];
    }
}
