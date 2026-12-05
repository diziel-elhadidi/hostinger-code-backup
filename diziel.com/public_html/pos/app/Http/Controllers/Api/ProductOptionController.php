<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductOption;
use App\Models\ProductOptionValue;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ProductOptionController extends Controller
{
    /**
     * GET /products/{product}/options
     * Returns all options (with values) for a product.
     */
    public function index(Request $request, string $productId): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;
        $product  = $this->resolveProduct($productId, $vendorId);

        $options = $product->options()->with('values')->get();

        return response()->json(['data' => $this->formatOptions($options)]);
    }

    /**
     * PUT /products/{product}/options
     * Full replace of options for a product (dashboard save).
     *
     * Payload:
     * {
     *   "options": [
     *     {
     *       "name": "Size",
     *       "type": "select",
     *       "is_required": true,
     *       "sort_order": 0,
     *       "values": [
     *         { "value": "Small", "price_delta": 0, "sku_suffix": null, "sort_order": 0 }
     *       ]
     *     }
     *   ]
     * }
     */
    public function sync(Request $request, string $productId): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;
        $product  = $this->resolveProduct($productId, $vendorId);

        $validated = $request->validate([
            'options'                      => ['required', 'array'],
            'options.*.name'               => ['required', 'string', 'max:100'],
            'options.*.type'               => ['sometimes', 'string', 'in:select,multi'],
            'options.*.is_required'        => ['sometimes', 'boolean'],
            'options.*.sort_order'         => ['sometimes', 'integer', 'min:0'],
            'options.*.values'             => ['required', 'array', 'min:1'],
            'options.*.values.*.value'     => ['required', 'string', 'max:100'],
            'options.*.values.*.price_delta' => ['sometimes', 'numeric'],
            'options.*.values.*.sku_suffix'  => ['nullable', 'string', 'max:50'],
            'options.*.values.*.sort_order'  => ['sometimes', 'integer', 'min:0'],
        ]);

        DB::transaction(function () use ($validated, $product, $vendorId) {
            // Delete existing and recreate (simpler than diffing ULIDs from frontend)
            $product->options()->each(fn ($o) => $o->values()->delete());
            $product->options()->delete();

            foreach ($validated['options'] as $idx => $optData) {
                $option = ProductOption::create([
                    'vendor_id'  => $vendorId,
                    'product_id' => $product->id,
                    'name'       => $optData['name'],
                    'type'       => $optData['type'] ?? 'select',
                    'is_required'=> $optData['is_required'] ?? true,
                    'sort_order' => $optData['sort_order'] ?? $idx,
                ]);

                foreach ($optData['values'] as $vIdx => $valData) {
                    ProductOptionValue::create([
                        'vendor_id'         => $vendorId,
                        'product_option_id' => $option->id,
                        'value'             => $valData['value'],
                        'price_delta'       => $valData['price_delta'] ?? 0,
                        'sku_suffix'        => $valData['sku_suffix'] ?? null,
                        'sort_order'        => $valData['sort_order'] ?? $vIdx,
                    ]);
                }
            }
        });

        $options = $product->fresh()->options()->with('values')->get();

        return response()->json(['data' => $this->formatOptions($options), 'message' => 'Options saved.']);
    }

    /**
     * DELETE /products/{product}/options
     * Removes all options for a product.
     */
    public function destroy(Request $request, string $productId): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;
        $product  = $this->resolveProduct($productId, $vendorId);

        $product->options()->each(fn ($o) => $o->values()->delete());
        $product->options()->delete();

        return response()->json(['message' => 'Options removed.']);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function resolveProduct(string $productId, string $vendorId): Product
    {
        $product = Product::where('vendor_id', $vendorId)->find($productId);

        if (! $product) {
            abort(404, 'Product not found.');
        }

        return $product;
    }

    private function formatOptions(\Illuminate\Support\Collection $options): array
    {
        return $options->map(fn ($opt) => [
            'id'          => $opt->id,
            'name'        => $opt->name,
            'type'        => $opt->type,
            'is_required' => $opt->is_required,
            'sort_order'  => $opt->sort_order,
            'values'      => $opt->values->map(fn ($v) => [
                'id'          => $v->id,
                'value'       => $v->value,
                'price_delta' => (float) $v->price_delta,
                'sku_suffix'  => $v->sku_suffix,
                'sort_order'  => $v->sort_order,
            ])->values()->all(),
        ])->values()->all();
    }
}
