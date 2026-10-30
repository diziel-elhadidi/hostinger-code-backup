<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StockTransfer\StoreStockTransferRequest;
use App\Models\StockTransfer;
use App\Services\ActivityLogService;
use App\Services\StockTransferService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class TransferController extends Controller
{
    public function __construct(private readonly StockTransferService $service) {}

    public function index(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $filters = $request->validate([
            'from_branch_id' => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'to_branch_id' => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'from_warehouse_id' => ['nullable', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'to_warehouse_id' => ['nullable', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'status' => ['nullable', Rule::in(['draft', 'approved', 'in_transit', 'received', 'cancelled'])],
            'search' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $paginator = $this->service->list($filters, $request->user());

        return response()->json([
            'data' => $paginator->map(fn ($t) => $this->payload($t)),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'last_page' => $paginator->lastPage(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function show(Request $request, StockTransfer $transfer): JsonResponse
    {
        $this->authorizeTransfer($transfer, $request);
        $transfer->load([
            'items.product:id,name,sku,unit',
            'fromBranch:id,name',
            'toBranch:id,name',
            'fromWarehouse:id,name,code',
            'toWarehouse:id,name,code',
            'creator:id,name',
            'postedBy:id,name',
            'receivedBy:id,name',
        ]);

        return response()->json([
            'data' => $this->payload($transfer, true),
            'message' => 'Success.',
        ]);
    }

    public function store(StoreStockTransferRequest $request): JsonResponse
    {
        $transfer = $this->service->create($request->validated(), $request->user());
        app(ActivityLogService::class)->logAction($request->user(), 'stock_transfer.created', StockTransfer::class, $transfer->id);

        return response()->json([
            'data' => $this->payload($transfer, true),
            'message' => 'Stock transfer created.',
        ], 201);
    }

    public function approve(Request $request, StockTransfer $transfer): JsonResponse
    {
        $this->authorizeTransfer($transfer, $request);
        $transfer = $this->service->approve($transfer);
        app(ActivityLogService::class)->logAction($request->user(), 'stock_transfer.approved', StockTransfer::class, $transfer->id);

        return response()->json([
            'data' => $this->payload($transfer, true),
            'message' => 'Stock transfer approved.',
        ]);
    }

    public function post(Request $request, StockTransfer $transfer): JsonResponse
    {
        $this->authorizeTransfer($transfer, $request);
        $transfer = $this->service->post($transfer, $request->user());
        app(ActivityLogService::class)->logAction($request->user(), 'stock_transfer.posted', StockTransfer::class, $transfer->id);

        return response()->json([
            'data' => $this->payload($transfer, true),
            'message' => 'Stock transfer posted. Source stock deducted.',
        ]);
    }

    public function receive(Request $request, StockTransfer $transfer): JsonResponse
    {
        $this->authorizeTransfer($transfer, $request);
        $transfer = $this->service->receive($transfer, $request->user());
        app(ActivityLogService::class)->logAction($request->user(), 'stock_transfer.received', StockTransfer::class, $transfer->id);

        return response()->json([
            'data' => $this->payload($transfer, true),
            'message' => 'Stock transfer received. Destination stock increased.',
        ]);
    }

    private function authorizeTransfer(StockTransfer $transfer, Request $request): void
    {
        abort_if($transfer->vendor_id !== $request->user()->vendor_id, 404);
    }

    private function payload(StockTransfer $t, bool $withItems = false): array
    {
        $data = [
            'id' => $t->id,
            'reference' => $t->reference,
            'status' => $t->status,
            'notes' => $t->notes,
            'approved_at' => $t->approved_at?->toDateTimeString(),
            'posted_at' => $t->posted_at?->toDateTimeString(),
            'received_at' => $t->received_at?->toDateTimeString(),
            'from_branch' => $t->fromBranch ? ['id' => $t->fromBranch->id, 'name' => $t->fromBranch->name] : null,
            'from_warehouse' => $t->fromWarehouse ? ['id' => $t->fromWarehouse->id, 'name' => $t->fromWarehouse->name, 'code' => $t->fromWarehouse->code] : null,
            'to_branch' => $t->toBranch ? ['id' => $t->toBranch->id, 'name' => $t->toBranch->name] : null,
            'to_warehouse' => $t->toWarehouse ? ['id' => $t->toWarehouse->id, 'name' => $t->toWarehouse->name, 'code' => $t->toWarehouse->code] : null,
            'created_by' => $t->creator ? ['id' => $t->creator->id, 'name' => $t->creator->name] : null,
            'posted_by' => $t->postedBy ? ['id' => $t->postedBy->id, 'name' => $t->postedBy->name] : null,
            'received_by' => $t->receivedBy ? ['id' => $t->receivedBy->id, 'name' => $t->receivedBy->name] : null,
            'created_at' => $t->created_at?->toDateTimeString(),
        ];

        if ($withItems && $t->relationLoaded('items')) {
            $data['items'] = $t->items->map(fn ($i) => [
                'id' => $i->id,
                'product' => $i->product ? [
                    'id' => $i->product->id,
                    'name' => $i->product->name,
                    'sku' => $i->product->sku,
                    'unit' => $i->product->unit,
                ] : null,
                'qty' => (float) $i->qty,
                'unit_cost' => (float) $i->unit_cost,
            ])->values();
        }

        return $data;
    }
}
