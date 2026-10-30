<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Warehouse\StoreWarehouseRequest;
use App\Http\Requests\Warehouse\UpdateWarehouseRequest;
use App\Models\Warehouse;
use App\Services\WarehouseService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WarehouseController extends Controller
{
    public function __construct(private readonly WarehouseService $service) {}

    public function index(Request $request): JsonResponse
    {
        $vendorId = $request->user()->vendor_id;

        $filters = $request->validate([
            'branch_id' => ['nullable', 'string'],
            'is_active' => ['nullable', 'boolean'],
            'search'    => ['nullable', 'string', 'max:100'],
            'per_page'  => ['nullable', 'integer', 'min:1', 'max:200'],
        ]);

        $paginator = $this->service->list($filters, $request->user());

        return response()->json([
            'data' => $paginator->map(fn ($w) => $this->payload($w)),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'per_page'     => $paginator->perPage(),
                'total'        => $paginator->total(),
                'last_page'    => $paginator->lastPage(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function store(StoreWarehouseRequest $request): JsonResponse
    {
        $warehouse = $this->service->create($request->validated(), $request->user());

        return response()->json([
            'data'    => $this->payload($warehouse),
            'message' => 'Warehouse created.',
        ], 201);
    }

    public function show(Request $request, Warehouse $warehouse): JsonResponse
    {
        $this->authorize($warehouse, $request);
        $warehouse->load('branch:id,name');

        return response()->json(['data' => $this->payload($warehouse), 'message' => 'Success.']);
    }

    public function update(UpdateWarehouseRequest $request, Warehouse $warehouse): JsonResponse
    {
        $this->authorize($warehouse, $request);

        $warehouse = $this->service->update($warehouse, $request->validated());

        return response()->json(['data' => $this->payload($warehouse), 'message' => 'Warehouse updated.']);
    }

    public function setDefault(Request $request, Warehouse $warehouse): JsonResponse
    {
        $this->authorize($warehouse, $request);

        $warehouse = $this->service->setDefault($warehouse);

        return response()->json(['data' => $this->payload($warehouse), 'message' => 'Default warehouse updated.']);
    }

    public function destroy(Request $request, Warehouse $warehouse): JsonResponse
    {
        $this->authorize($warehouse, $request);

        $this->service->delete($warehouse);

        return response()->json(['message' => 'Warehouse deleted.']);
    }

    private function authorize(Warehouse $warehouse, Request $request): void
    {
        abort_if($warehouse->vendor_id !== $request->user()->vendor_id, 404);
    }

    private function payload(Warehouse $w): array
    {
        return [
            'id'         => $w->id,
            'code'       => $w->code,
            'name'       => $w->name,
            'type'       => $w->type,
            'is_default' => (bool) $w->is_default,
            'is_active'  => (bool) $w->is_active,
            'notes'      => $w->notes,
            'branch'     => $w->branch ? ['id' => $w->branch->id, 'name' => $w->branch->name] : null,
            'created_at' => $w->created_at?->toDateTimeString(),
        ];
    }
}
