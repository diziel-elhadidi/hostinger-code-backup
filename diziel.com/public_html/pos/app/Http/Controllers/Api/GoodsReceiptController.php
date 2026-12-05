<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\GoodsReceipt\StoreGoodsReceiptRequest;
use App\Http\Requests\GoodsReceipt\UpdateGoodsReceiptRequest;
use App\Models\GoodsReceipt;
use App\Services\GoodsReceiptService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class GoodsReceiptController extends Controller
{
    public function __construct(private readonly GoodsReceiptService $service) {}

    public function index(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $filters = $request->validate([
            'branch_id'    => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id' => ['nullable', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'supplier_id'  => ['nullable', 'string', Rule::exists('suppliers', 'id')->where('vendor_id', $vendorId)],
            'status'       => ['nullable', Rule::in(['draft', 'posted', 'cancelled'])],
            'date_from'    => ['nullable', 'date'],
            'date_to'      => ['nullable', 'date', 'after_or_equal:date_from'],
            'search'       => ['nullable', 'string', 'max:100'],
            'per_page'     => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $paginator = $this->service->list($filters, $request->user());

        return response()->json([
            'data' => $paginator->map(fn ($r) => $this->payload($r)),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'per_page'     => $paginator->perPage(),
                'total'        => $paginator->total(),
                'last_page'    => $paginator->lastPage(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function show(Request $request, GoodsReceipt $receipt): JsonResponse
    {
        $this->authorize($receipt, $request);
        $receipt->load(['items.product:id,name,sku,unit', 'supplier:id,name', 'branch:id,name', 'user:id,name']);

        return response()->json(['data' => $this->payload($receipt, true), 'message' => 'Success.']);
    }

    public function store(StoreGoodsReceiptRequest $request): JsonResponse
    {
        $receipt = $this->service->create($request->validated(), $request->user());

        return response()->json(['data' => $this->payload($receipt, true), 'message' => 'Goods receipt created.'], 201);
    }

    public function update(UpdateGoodsReceiptRequest $request, GoodsReceipt $receipt): JsonResponse
    {
        $this->authorize($receipt, $request);

        $receipt = $this->service->update($receipt, $request->validated(), $request->user());

        return response()->json(['data' => $this->payload($receipt, true), 'message' => 'Goods receipt updated.']);
    }

    public function post(Request $request, GoodsReceipt $receipt): JsonResponse
    {
        $this->authorize($receipt, $request);

        $receipt = $this->service->post($receipt, $request->user());

        return response()->json(['data' => $this->payload($receipt, true), 'message' => 'Goods receipt posted. Stock updated.']);
    }

    public function cancel(Request $request, GoodsReceipt $receipt): JsonResponse
    {
        $this->authorize($receipt, $request);

        $receipt = $this->service->cancel($receipt);

        return response()->json(['data' => $this->payload($receipt), 'message' => 'Goods receipt cancelled.']);
    }

    public function destroy(Request $request, GoodsReceipt $receipt): JsonResponse
    {
        $this->authorize($receipt, $request);

        $this->service->delete($receipt);

        return response()->json(['message' => 'Goods receipt deleted.']);
    }

    private function authorize(GoodsReceipt $receipt, Request $request): void
    {
        abort_if($receipt->vendor_id !== $request->user()->vendor_id, 404);
    }

    private function payload(GoodsReceipt $r, bool $withItems = false): array
    {
        $data = [
            'id'                  => $r->id,
            'reference'           => $r->reference,
            'supplier_invoice_no' => $r->supplier_invoice_no,
            'date'                => $r->date?->toDateString(),
            'notes'               => $r->notes,
            'status'              => $r->status,
            'total'               => (float) $r->total,
            'posted_at'           => $r->posted_at?->toDateTimeString(),
            'supplier'            => $r->supplier ? ['id' => $r->supplier->id, 'name' => $r->supplier->name] : null,
            'branch'              => $r->branch ? ['id' => $r->branch->id, 'name' => $r->branch->name] : null,
            'warehouse'           => $r->warehouse ? ['id' => $r->warehouse->id, 'name' => $r->warehouse->name, 'code' => $r->warehouse->code] : null,
            'user'                => $r->user ? ['id' => $r->user->id, 'name' => $r->user->name] : null,
            'created_at'          => $r->created_at?->toDateTimeString(),
        ];

        if ($withItems && $r->relationLoaded('items')) {
            $data['items'] = $r->items->map(fn ($i) => [
                'id'        => $i->id,
                'product'   => $i->product ? ['id' => $i->product->id, 'name' => $i->product->name, 'sku' => $i->product->sku, 'unit' => $i->product->unit] : null,
                'qty'       => (float) $i->qty,
                'unit_cost' => (float) $i->unit_cost,
                'total'     => (float) $i->total,
            ])->values();
        }

        return $data;
    }
}
