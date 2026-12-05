<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Supplier\StoreSupplierRequest;
use App\Http\Requests\Supplier\UpdateSupplierRequest;
use App\Models\Supplier;
use App\Services\SupplierService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SupplierController extends Controller
{
    public function __construct(private readonly SupplierService $service) {}

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'search'    => ['nullable', 'string', 'max:100'],
            'is_active' => ['nullable', 'boolean'],
            'per_page'  => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $paginator = $this->service->list($filters, $request->user());

        return response()->json([
            'data' => $paginator->map(fn ($s) => $this->payload($s)),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'per_page'     => $paginator->perPage(),
                'total'        => $paginator->total(),
                'last_page'    => $paginator->lastPage(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function show(Request $request, Supplier $supplier): JsonResponse
    {
        $this->authorizeSupplier($supplier, $request);

        return response()->json(['data' => $this->payload($supplier), 'message' => 'Success.']);
    }

    public function store(StoreSupplierRequest $request): JsonResponse
    {
        $supplier = $this->service->create($request->validated(), $request->user());

        return response()->json(['data' => $this->payload($supplier), 'message' => 'Supplier created.'], 201);
    }

    public function update(UpdateSupplierRequest $request, Supplier $supplier): JsonResponse
    {
        $this->authorizeSupplier($supplier, $request);

        $supplier = $this->service->update($supplier, $request->validated());

        return response()->json(['data' => $this->payload($supplier), 'message' => 'Supplier updated.']);
    }

    public function destroy(Request $request, Supplier $supplier): JsonResponse
    {
        $this->authorizeSupplier($supplier, $request);

        $this->service->delete($supplier);

        return response()->json(['message' => 'Supplier deleted.']);
    }

    private function authorizeSupplier(Supplier $supplier, Request $request): void
    {
        abort_if($supplier->vendor_id !== $request->user()->vendor_id, 404);
    }

    private function payload(Supplier $s): array
    {
        return [
            'id'              => $s->id,
            'name'            => $s->name,
            'phone'           => $s->phone,
            'email'           => $s->email,
            'address'         => $s->address,
            'tax_no'          => $s->tax_no,
            'opening_balance' => (float) $s->opening_balance,
            'is_active'       => $s->is_active,
            'notes'           => $s->notes,
            'created_at'      => $s->created_at?->toDateTimeString(),
        ];
    }
}
