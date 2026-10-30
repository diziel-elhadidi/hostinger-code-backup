<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StockCount\StoreStockCountRequest;
use App\Models\StockCount;
use App\Models\StockMovement;
use App\Services\ActivityLogService;
use App\Services\StockCountService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class StockCountController extends Controller
{
    public function __construct(private readonly StockCountService $service) {}

    public function index(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $filters = $request->validate([
            'branch_id' => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id' => ['nullable', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'status' => ['nullable', Rule::in(['draft', 'posted', 'cancelled'])],
            'search' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $paginator = $this->service->list($filters, $request->user());

        return response()->json([
            'data' => $paginator->map(fn ($c) => $this->payload($c)),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'last_page' => $paginator->lastPage(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function show(Request $request, StockCount $stockCount): JsonResponse
    {
        $this->authorizeStockCount($stockCount, $request);
        $stockCount->load(['items.product:id,name,sku,unit,cost', 'branch:id,name', 'warehouse:id,name,code', 'creator:id,name', 'postedBy:id,name']);

        return response()->json(['data' => $this->payload($stockCount, true), 'message' => 'Success.']);
    }

    public function store(StoreStockCountRequest $request): JsonResponse
    {
        $stockCount = $this->service->create($request->validated(), $request->user());
        app(ActivityLogService::class)->logAction($request->user(), 'stock_count.created', StockCount::class, $stockCount->id);
        return response()->json(['data' => $this->payload($stockCount, true), 'message' => 'Stock count created.'], 201);
    }

    public function post(Request $request, StockCount $stockCount): JsonResponse
    {
        $this->authorizeStockCount($stockCount, $request);
        $stockCount = $this->service->post($stockCount, $request->user());
        app(ActivityLogService::class)->logAction($request->user(), 'stock_count.posted', StockCount::class, $stockCount->id);

        return response()->json(['data' => $this->payload($stockCount, true), 'message' => 'Stock count posted. Variance applied.']);
    }

    private function authorizeStockCount(StockCount $stockCount, Request $request): void
    {
        abort_if($stockCount->vendor_id !== $request->user()->vendor_id, 404);
    }

    private function payload(StockCount $c, bool $withItems = false): array
    {
        $data = [
            'id' => $c->id,
            'reference' => $c->reference,
            'status' => $c->status,
            'notes' => $c->notes,
            'posted_at' => $c->posted_at?->toDateTimeString(),
            'branch' => $c->branch ? ['id' => $c->branch->id, 'name' => $c->branch->name] : null,
            'warehouse' => $c->warehouse ? ['id' => $c->warehouse->id, 'name' => $c->warehouse->name, 'code' => $c->warehouse->code] : null,
            'created_by' => $c->creator ? ['id' => $c->creator->id, 'name' => $c->creator->name] : null,
            'posted_by' => $c->postedBy ? ['id' => $c->postedBy->id, 'name' => $c->postedBy->name] : null,
            'created_at' => $c->created_at?->toDateTimeString(),
            'last_movement_at' => $this->lastMovementAt($c),
        ];

        if ($withItems && $c->relationLoaded('items')) {
            $data['items'] = $c->items->map(fn ($i) => [
                'id' => $i->id,
                'product' => $i->product ? ['id' => $i->product->id, 'name' => $i->product->name, 'sku' => $i->product->sku, 'unit' => $i->product->unit] : null,
                'system_qty' => (float) $i->system_qty,
                'counted_qty' => (float) $i->counted_qty,
                'variance_qty' => (float) $i->variance_qty,
                'unit_cost' => $i->product ? (float) $i->product->cost : null,
            ])->values();
        }

        return $data;
    }

    private function lastMovementAt(StockCount $c): ?string
    {
        $last = StockMovement::where('vendor_id', $c->vendor_id)
            ->where('warehouse_id', $c->warehouse_id)
            ->max('created_at');

        return $last ? (string) $last : null;
    }
}
