<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Category\StoreCategoryRequest;
use App\Http\Requests\Category\UpdateCategoryRequest;
use App\Http\Resources\CategoryResource;
use App\Models\Category;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

class CategoryController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $categories = Category::with(['parent', 'children'])
            ->withCount('products')
            ->where('vendor_id', $request->user()->vendor_id)
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get();

        return CategoryResource::collection($categories);
    }

    public function tree(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $tree = Cache::remember(
            "categories.tree.{$vendorId}",
            now()->addDay(),
            function () use ($vendorId) {
                $categories = Category::where('vendor_id', $vendorId)
                    ->orderBy('sort_order')
                    ->orderBy('name')
                    ->get();

                return $this->buildTree($categories);
            }
        );

        return response()->json(['data' => $tree, 'message' => 'Success.']);
    }

    public function show(Request $request, string $category): CategoryResource|JsonResponse
    {
        $category = Category::with(['parent', 'children'])
            ->withCount('products')
            ->where('vendor_id', $request->user()->vendor_id)
            ->find($category);

        if (! $category) {
            return response()->json(['message' => 'Category not found.', 'code' => 'not_found'], 404);
        }

        return new CategoryResource($category);
    }

    public function store(StoreCategoryRequest $request): CategoryResource
    {
        $category = Category::create(
            array_merge($request->validated(), ['vendor_id' => $request->user()->vendor_id])
        );

        return new CategoryResource($category->load('parent'));
    }

    public function update(UpdateCategoryRequest $request, string $category): CategoryResource|JsonResponse
    {
        $category = Category::where('vendor_id', $request->user()->vendor_id)->find($category);

        if (! $category) {
            return response()->json(['message' => 'Category not found.', 'code' => 'not_found'], 404);
        }

        $category->update($request->validated());

        return new CategoryResource($category->load('parent'));
    }

    public function destroy(Request $request, string $category): JsonResponse
    {
        $category = Category::withCount('products')
            ->where('vendor_id', $request->user()->vendor_id)
            ->find($category);

        if (! $category) {
            return response()->json(['message' => 'Category not found.', 'code' => 'not_found'], 404);
        }

        if ($category->products_count > 0) {
            return response()->json(['message' => 'Cannot delete a category that has products.', 'code' => 'has_products'], 422);
        }

        $category->children()->update(['parent_id' => $category->parent_id]);
        $category->delete();

        return response()->json(['data' => null, 'message' => 'Category deleted.']);
    }

    private function buildTree(Collection $all, ?string $parentId = null): array
    {
        return $all
            ->where('parent_id', $parentId)
            ->map(fn ($category) => [
                'id'         => $category->id,
                'name'       => $category->name,
                'sort_order' => $category->sort_order,
                'is_active'  => $category->is_active,
                'children'   => $this->buildTree($all, $category->id),
            ])
            ->values()
            ->all();
    }
}
