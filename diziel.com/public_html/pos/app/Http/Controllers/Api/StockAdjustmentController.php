<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StockAdjustment\StoreStockAdjustmentRequest;
use App\Http\Requests\StockAdjustment\UpdateStockAdjustmentRequest;
use App\Models\StockAdjustment;
use App\Services\ActivityLogService;
use App\Services\StockAdjustmentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class StockAdjustmentController extends Controller
{
    public function __construct(private readonly StockAdjustmentService $service) {}

    public function index(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $filters = $request->validate([
            'branch_id'       => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id'    => ['nullable', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'status'          => ['nullable', Rule::in(['draft', 'approved', 'posted', 'cancelled'])],
            'adjustment_type' => ['nullable', Rule::in(['adjustment_in', 'adjustment_out', 'stock_count', 'damaged'])],
            'date_from'       => ['nullable', 'date'],
            'date_to'         => ['nullable', 'date', 'after_or_equal:date_from'],
            'per_page'        => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $paginator = $this->service->list($filters, $request->user());

        return response()->json([
            'data' => $paginator->map(fn ($a) => $this->payload($a)),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'per_page'     => $paginator->perPage(),
                'total'        => $paginator->total(),
                'last_page'    => $paginator->lastPage(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function show(Request $request, StockAdjustment $adjustment): JsonResponse
    {
        $this->authorize($adjustment, $request);
        $adjustment->load(['items.product:id,name,sku,unit', 'branch:id,name', 'warehouse:id,name,code', 'user:id,name', 'approvedBy:id,name']);

        return response()->json(['data' => $this->payload($adjustment, true), 'message' => 'Success.']);
    }

    public function store(StoreStockAdjustmentRequest $request): JsonResponse
    {
        $adjustment = $this->service->create($request->validated(), $request->user());
        app(ActivityLogService::class)->logAction($request->user(), 'stock_adjustment.created', StockAdjustment::class, $adjustment->id);

        return response()->json(['data' => $this->payload($adjustment, true), 'message' => 'Stock adjustment created.'], 201);
    }

    public function update(UpdateStockAdjustmentRequest $request, StockAdjustment $adjustment): JsonResponse
    {
        $this->authorize($adjustment, $request);

        $adjustment = $this->service->update($adjustment, $request->validated(), $request->user());

        return response()->json(['data' => $this->payload($adjustment, true), 'message' => 'Stock adjustment updated.']);
    }

    public function approve(Request $request, StockAdjustment $adjustment): JsonResponse
    {
        $this->authorize($adjustment, $request);

        $adjustment = $this->service->approve($adjustment, $request->user());

        return response()->json(['data' => $this->payload($adjustment), 'message' => 'Adjustment approved.']);
    }

    public function post(Request $request, StockAdjustment $adjustment): JsonResponse
    {
        $this->authorize($adjustment, $request);

        $adjustment = $this->service->post($adjustment, $request->user());
        app(ActivityLogService::class)->logAction($request->user(), 'stock_adjustment.posted', StockAdjustment::class, $adjustment->id);

        return response()->json(['data' => $this->payload($adjustment, true), 'message' => 'Adjustment posted. Stock updated.']);
    }

    public function cancel(Request $request, StockAdjustment $adjustment): JsonResponse
    {
        $this->authorize($adjustment, $request);

        $adjustment = $this->service->cancel($adjustment);

        return response()->json(['data' => $this->payload($adjustment), 'message' => 'Adjustment cancelled.']);
    }

    public function destroy(Request $request, StockAdjustment $adjustment): JsonResponse
    {
        $this->authorize($adjustment, $request);

        $this->service->delete($adjustment);

        return response()->json(['message' => 'Adjustment deleted.']);
    }

    private function authorize(StockAdjustment $adjustment, Request $request): void
    {
        abort_if($adjustment->vendor_id !== $request->user()->vendor_id, 404);
    }

    private function payload(StockAdjustment $a, bool $withItems = false): array
    {
        $data = [
            'id'              => $a->id,
            'reference'       => $a->reference,
            'adjustment_type' => $a->adjustment_type,
            'status'          => $a->status,
            'date'            => $a->date?->toDateString(),
            'notes'           => $a->notes,
            'approved_at'     => $a->approved_at?->toDateTimeString(),
            'posted_at'       => $a->posted_at?->toDateTimeString(),
            'branch'          => $a->branch ? ['id' => $a->branch->id, 'name' => $a->branch->name] : null,
            'warehouse'       => $a->warehouse ? ['id' => $a->warehouse->id, 'name' => $a->warehouse->name, 'code' => $a->warehouse->code] : null,
            'user'            => $a->user ? ['id' => $a->user->id, 'name' => $a->user->name] : null,
            'approved_by'     => $a->approvedBy ? ['id' => $a->approvedBy->id, 'name' => $a->approvedBy->name] : null,
            'created_at'      => $a->created_at?->toDateTimeString(),
        ];

        if ($withItems && $a->relationLoaded('items')) {
            $data['items'] = $a->items->map(fn ($i) => [
                'id'              => $i->id,
                'product'         => $i->product ? ['id' => $i->product->id, 'name' => $i->product->name, 'sku' => $i->product->sku, 'unit' => $i->product->unit] : null,
                'qty'             => (float) $i->qty,
                'quantity_before' => (float) $i->quantity_before,
                'quantity_after'  => (float) $i->quantity_after,
                'note'            => $i->note,
            ])->values();
        }

        return $data;
    }
}
