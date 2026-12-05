<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\StockMovement;
use App\Services\InventoryService;
use App\Services\ActivityLogService;
use App\Support\InventoryCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class InventoryController extends Controller
{
    public function __construct(
        private readonly InventoryService $inventoryService,
        private readonly InventoryCache $inventoryCache
    ) {}

    public function stock(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'branch_id'   => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $request->user()->vendor_id)],
            'category_id' => ['nullable', 'string', Rule::exists('categories', 'id')->where('vendor_id', $request->user()->vendor_id)],
            'search'      => ['nullable', 'string', 'max:100'],
            'per_page'    => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $payload = $this->inventoryCache->rememberVendor('inventory.stock', $request->user()->vendor_id, $filters, 45, function () use ($filters, $request) {
            $paginator = $this->inventoryService->currentStock($filters, $request->user());

            return [
                'data' => $paginator->through(fn ($p) => [
                    'id'                  => $p->id,
                    'name'                => $p->name,
                    'sku'                 => $p->sku,
                    'unit'                => $p->unit,
                    'category'            => $p->category ? ['id' => $p->category->id, 'name' => $p->category->name] : null,
                    'current_stock'       => (float) ($p->current_stock ?? 0),
                    'low_stock_threshold' => $p->low_stock_threshold,
                    'stock_status'        => $this->stockStatus($p),
                ])->items(),
                'meta' => [
                    'current_page' => $paginator->currentPage(),
                    'per_page'     => $paginator->perPage(),
                    'total'        => $paginator->total(),
                    'last_page'    => $paginator->lastPage(),
                ],
                'message' => 'Success.',
            ];
        });

        return response()->json($payload);
    }

    public function lowStock(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'branch_id' => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $request->user()->vendor_id)],
        ]);

        $payload = $this->inventoryCache->rememberVendor('inventory.low_stock', $request->user()->vendor_id, $filters, 45, function () use ($filters, $request) {
            $products = $this->inventoryService->lowStock($filters, $request->user());
            return [
                'data' => $products->map(fn ($p) => [
                    'id'                  => $p->id,
                    'name'                => $p->name,
                    'sku'                 => $p->sku,
                    'unit'                => $p->unit,
                    'current_stock'       => (float) ($p->current_stock ?? 0),
                    'low_stock_threshold' => $p->low_stock_threshold,
                    'shortage'            => max(0, $p->low_stock_threshold - (float) ($p->current_stock ?? 0)),
                    'stock_status'        => $this->stockStatus($p),
                ]),
                'meta'    => ['total' => $products->count()],
                'message' => 'Success.',
            ];
        });

        return response()->json($payload);
    }

    public function movements(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'branch_id'    => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $request->user()->vendor_id)],
            'warehouse_id' => ['nullable', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $request->user()->vendor_id)],
            'product_id'   => ['nullable', 'string', Rule::exists('products', 'id')->where('vendor_id', $request->user()->vendor_id)],
            'type'         => ['nullable', Rule::in(['sale', 'return', 'purchase', 'adjustment', 'transfer_in', 'transfer_out', 'adjustment_in', 'adjustment_out', 'stock_count', 'damaged'])],
            'date_from'    => ['nullable', 'date'],
            'date_to'      => ['nullable', 'date', 'after_or_equal:date_from'],
            'per_page'     => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $payload = $this->inventoryCache->rememberVendor('inventory.movements', $request->user()->vendor_id, $filters, 30, function () use ($filters, $request) {
            $paginator = $this->inventoryService->movements($filters, $request->user());

            return [
                'data' => $paginator->through(fn ($m) => [
                    'id'              => $m->id,
                    'type'            => $m->type,
                    'quantity'        => (float) $m->quantity,
                    'quantity_before' => (float) $m->quantity_before,
                    'quantity_after'  => (float) $m->quantity_after,
                    'note'            => $m->note,
                    'reference_type'  => $m->reference_type ? class_basename($m->reference_type) : null,
                    'reference_id'    => $m->reference_id,
                    'warehouse'       => $m->warehouse ? ['id' => $m->warehouse->id, 'name' => $m->warehouse->name, 'code' => $m->warehouse->code] : null,
                    'product'         => $m->product ? ['id' => $m->product->id, 'name' => $m->product->name, 'sku' => $m->product->sku] : null,
                    'user'            => $m->user ? ['id' => $m->user->id, 'name' => $m->user->name] : null,
                    'created_at'      => $m->created_at?->toDateTimeString(),
                ])->items(),
                'meta' => [
                    'current_page' => $paginator->currentPage(),
                    'per_page'     => $paginator->perPage(),
                    'total'        => $paginator->total(),
                    'last_page'    => $paginator->lastPage(),
                ],
                'message' => 'Success.',
            ];
        });

        return response()->json($payload);
    }

    public function adjust(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $data = $request->validate([
            'product_id'     => ['required', 'string',
                Rule::exists('products', 'id')
                    ->where('vendor_id', $vendorId)
                    ->where('track_stock', true),
            ],
            'branch_id'      => ['required', 'string',
                Rule::exists('branches', 'id')->where('vendor_id', $vendorId),
            ],
            'warehouse_id'   => ['nullable', 'string',
                Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId),
            ],
            'quantity'       => ['required', 'numeric', 'not_in:0'],
            'note'           => ['nullable', 'string', 'max:500'],
            'allow_negative' => ['sometimes', 'boolean'],
        ]);

        $movement = $this->inventoryService->adjust($data, $request->user());
        app(ActivityLogService::class)->logAction(
            $request->user(),
            'inventory.adjustment',
            StockMovement::class,
            $movement->id
        );

        return response()->json(['data' => $this->movementPayload($movement), 'message' => 'Adjustment recorded.'], 201);
    }

    public function purchase(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $data = $request->validate([
            'product_id' => ['required', 'string',
                Rule::exists('products', 'id')
                    ->where('vendor_id', $vendorId)
                    ->where('track_stock', true),
            ],
            'branch_id'    => ['required', 'string',
                Rule::exists('branches', 'id')->where('vendor_id', $vendorId),
            ],
            'warehouse_id' => ['nullable', 'string',
                Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId),
            ],
            'unit_cost'    => ['nullable', 'numeric', 'min:0'],
            'quantity'     => ['required', 'numeric', 'min:0.01'],
            'note'         => ['nullable', 'string', 'max:500'],
        ]);

        $movement = $this->inventoryService->purchase($data, $request->user());
        app(ActivityLogService::class)->logAction(
            $request->user(),
            'inventory.purchase',
            StockMovement::class,
            $movement->id
        );

        return response()->json(['data' => $this->movementPayload($movement), 'message' => 'Purchase recorded.'], 201);
    }

    public function warehouseStock(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $filters = $request->validate([
            'branch_id'    => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id' => ['nullable', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'product_id'   => ['nullable', 'string', Rule::exists('products', 'id')->where('vendor_id', $vendorId)],
            'search'       => ['nullable', 'string', 'max:100'],
            'low_stock'    => ['nullable', 'boolean'],
            'per_page'     => ['nullable', 'integer', 'min:1', 'max:200'],
        ]);

        $payload = $this->inventoryCache->rememberVendor('inventory.warehouses', $request->user()->vendor_id, $filters, 45, function () use ($filters, $request) {
            $paginator = $this->inventoryService->warehouseStock($filters, $request->user());
            return [
            'data' => $paginator->through(fn ($b) => [
                'id'                  => $b->id,
                'on_hand_qty'         => (float) $b->on_hand_qty,
                'reserved_qty'        => (float) $b->reserved_qty,
                'available_qty'       => $b->available_qty,
                'average_cost'        => (float) $b->average_cost,
                'last_movement_at'    => $b->last_movement_at?->toDateTimeString(),
                'product'             => $b->product ? [
                    'id'                  => $b->product->id,
                    'name'                => $b->product->name,
                    'sku'                 => $b->product->sku,
                    'unit'                => $b->product->unit,
                    'low_stock_threshold' => $b->product->low_stock_threshold,
                ] : null,
                'warehouse'           => $b->warehouse ? [
                    'id'   => $b->warehouse->id,
                    'name' => $b->warehouse->name,
                    'code' => $b->warehouse->code,
                    'type' => $b->warehouse->type,
                ] : null,
                'branch'              => $b->branch ? ['id' => $b->branch->id, 'name' => $b->branch->name] : null,
            ])->items(),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'per_page'     => $paginator->perPage(),
                'total'        => $paginator->total(),
                'last_page'    => $paginator->lastPage(),
            ],
            'message' => 'Success.',
        ];
        });

        return response()->json($payload);
    }

    public function audit(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $filters = $request->validate([
            'branch_id'    => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id' => ['nullable', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
        ]);

        $payload = $this->inventoryCache->rememberVendor('inventory.audit', $request->user()->vendor_id, $filters, 45, function () use ($filters, $request) {
            return [
                'data'    => $this->inventoryService->audit($filters, $request->user()),
                'message' => 'Success.',
            ];
        });

        return response()->json($payload);
    }

    public function costLayers(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;
        $filters = $request->validate([
            'branch_id' => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id' => ['nullable', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'product_id' => ['nullable', 'string', Rule::exists('products', 'id')->where('vendor_id', $vendorId)],
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date', 'after_or_equal:date_from'],
            'search' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $payload = $this->inventoryCache->rememberVendor('inventory.cost_layers', $vendorId, $filters, 30, function () use ($filters, $request) {
            $paginator = $this->inventoryService->costLayers($filters, $request->user());
            $now = now();

            return [
                'data' => $paginator->through(function ($layer) use ($now) {
                    $remainingQty = (float) $layer->remaining_qty;
                    $originalQty = (float) $layer->original_qty;
                    $ratio = $originalQty > 0 ? ($remainingQty / $originalQty) : 0;
                    $status = $remainingQty <= 0 ? 'exhausted' : ($ratio >= 0.9999 ? 'full' : 'partial');

                    return [
                        'id' => $layer->id,
                        'product' => $layer->product ? ['id' => $layer->product->id, 'name' => $layer->product->name, 'sku' => $layer->product->sku] : null,
                        'warehouse' => $layer->warehouse ? ['id' => $layer->warehouse->id, 'name' => $layer->warehouse->name, 'code' => $layer->warehouse->code] : null,
                        'branch' => $layer->branch ? ['id' => $layer->branch->id, 'name' => $layer->branch->name] : null,
                        'original_qty' => $originalQty,
                        'remaining_qty' => $remainingQty,
                        'unit_cost' => (float) $layer->unit_cost,
                        'total_value' => round($remainingQty * (float) $layer->unit_cost, 4),
                        'created_at' => $layer->created_at?->toDateTimeString(),
                        'age_days' => $layer->created_at ? $layer->created_at->diffInDays($now) : 0,
                        'reference_type' => $layer->reference_type ? class_basename($layer->reference_type) : 'opening_balance',
                        'reference_id' => $layer->reference_id,
                        'status' => $status,
                    ];
                })->items(),
                'meta' => [
                    'current_page' => $paginator->currentPage(),
                    'per_page' => $paginator->perPage(),
                    'total' => $paginator->total(),
                    'last_page' => $paginator->lastPage(),
                ],
                'message' => 'Success.',
            ];
        });

        return response()->json($payload);
    }

    public function costLayerConsumptions(Request $request, string $layer): JsonResponse
    {
        $payload = $this->inventoryCache->rememberVendor('inventory.cost_layer_consumptions', $request->user()->vendor_id, ['layer_id' => $layer], 30, function () use ($request, $layer) {
            $paginator = $this->inventoryService->layerConsumptions($layer, $request->user());
            return [
                'data' => $paginator->through(fn ($row) => [
                    'id' => $row->id,
                    'consumed_qty' => (float) $row->consumed_qty,
                    'unit_cost' => (float) $row->unit_cost,
                    'total_cost' => (float) $row->total_cost,
                    'created_at' => $row->created_at?->toDateTimeString(),
                    'order_id' => $row->order_id,
                    'order_item_id' => $row->order_item_id,
                    'stock_movement_id' => $row->stock_movement_id,
                    'reference_type' => $row->stockMovement?->reference_type ? class_basename($row->stockMovement->reference_type) : null,
                    'reference_id' => $row->stockMovement?->reference_id,
                ])->items(),
                'meta' => [
                    'current_page' => $paginator->currentPage(),
                    'per_page' => $paginator->perPage(),
                    'total' => $paginator->total(),
                    'last_page' => $paginator->lastPage(),
                ],
                'message' => 'Success.',
            ];
        });

        return response()->json($payload);
    }

    private function movementPayload(\App\Models\StockMovement $m): array
    {
        return [
            'id'              => $m->id,
            'type'            => $m->type,
            'quantity'        => (float) $m->quantity,
            'quantity_before' => (float) $m->quantity_before,
            'quantity_after'  => (float) $m->quantity_after,
            'note'            => $m->note,
            'created_at'      => $m->created_at?->toDateTimeString(),
        ];
    }

    private function stockStatus(mixed $product): string
    {
        $stock = (float) ($product->current_stock ?? 0);

        if ($stock <= 0) {
            return 'out';
        }

        if ($product->low_stock_threshold !== null && $stock <= $product->low_stock_threshold) {
            return 'low';
        }

        return 'ok';
    }

}
