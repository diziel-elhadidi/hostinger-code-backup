<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Supplier;
use App\Services\SupplierLedgerService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SupplierLedgerController extends Controller
{
    public function __construct(private readonly SupplierLedgerService $service) {}

    /** GET /suppliers/{supplier}/ledger */
    public function show(Request $request, Supplier $supplier): JsonResponse
    {
        abort_if($supplier->vendor_id !== $request->user()->vendor_id, 404);

        $filters = $request->validate([
            'date_from' => ['nullable', 'date'],
            'date_to'   => ['nullable', 'date'],
            'type'      => ['nullable', 'string', 'in:opening_balance,goods_receipt,payment,adjustment,refund'],
            'page'      => ['nullable', 'integer', 'min:1'],
            'per_page'  => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $result  = $this->service->supplierLedger($supplier, $filters);
        $entries = $result['entries'];

        return response()->json([
            'data' => [
                'supplier' => [
                    'id'   => $supplier->id,
                    'name' => $supplier->name,
                ],
                'opening_balance' => $result['opening_balance'],
                'current_balance' => $result['current_balance'],
                'totals' => [
                    'total_debit'  => $result['total_debit'],
                    'total_credit' => $result['total_credit'],
                ],
                'entries' => $entries->map(fn ($e) => $this->entryPayload($e)),
                'meta'    => [
                    'current_page' => $entries->currentPage(),
                    'per_page'     => $entries->perPage(),
                    'total'        => $entries->total(),
                    'last_page'    => $entries->lastPage(),
                ],
            ],
            'message' => 'Success.',
        ]);
    }

    /** GET /suppliers/ledger */
    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'supplier_id' => ['nullable', 'string'],
            'date_from'   => ['nullable', 'date'],
            'date_to'     => ['nullable', 'date'],
            'type'        => ['nullable', 'string', 'in:opening_balance,goods_receipt,payment,adjustment,refund'],
            'page'        => ['nullable', 'integer', 'min:1'],
            'per_page'    => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $paginator = $this->service->globalLedger($request->user()->vendor_id, $filters);

        return response()->json([
            'data' => $paginator->map(fn ($e) => $this->entryPayload($e)),
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'per_page'     => $paginator->perPage(),
                'total'        => $paginator->total(),
                'last_page'    => $paginator->lastPage(),
            ],
            'message' => 'Success.',
        ]);
    }

    /** GET /suppliers/aging */
    public function aging(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'as_of'       => ['nullable', 'date'],
            'supplier_id' => ['nullable', 'string'],
        ]);

        $rows = $this->service->aging($request->user()->vendor_id, $filters);

        return response()->json([
            'data'    => $rows,
            'message' => 'Success.',
            'note'    => 'Aging uses FIFO-offset ledger-entry approximation; no invoice-level allocation.',
        ]);
    }

    /** POST /suppliers/{supplier}/payments */
    public function storePayment(Request $request, Supplier $supplier): JsonResponse
    {
        abort_if($supplier->vendor_id !== $request->user()->vendor_id, 404);

        $data = $request->validate([
            'amount'         => ['required', 'numeric', 'min:0.0001'],
            'payment_method' => ['nullable', 'string', 'max:100'],
            'reference'      => ['nullable', 'string', 'max:191'],
            'notes'          => ['nullable', 'string', 'max:1000'],
            'paid_at'        => ['nullable', 'date'],
        ]);

        $payment = $this->service->createPayment($supplier, $data, $request->user());

        return response()->json([
            'data'    => $this->paymentPayload($payment),
            'message' => 'Payment recorded.',
        ], 201);
    }

    private function entryPayload($e): array
    {
        return [
            'id'             => $e->id,
            'supplier_id'    => $e->supplier_id,
            'supplier_name'  => $e->supplier?->name ?? null,
            'type'           => $e->type,
            'reference_type' => $e->reference_type,
            'reference_id'   => $e->reference_id,
            'description'    => $e->description,
            'debit'          => (float) $e->debit,
            'credit'         => (float) $e->credit,
            'balance_after'  => (float) $e->balance_after,
            'entry_date'     => $e->entry_date?->toDateTimeString(),
            'created_at'     => $e->created_at?->toDateTimeString(),
        ];
    }

    private function paymentPayload($p): array
    {
        return [
            'id'             => $p->id,
            'supplier_id'    => $p->supplier_id,
            'amount'         => (float) $p->amount,
            'payment_method' => $p->payment_method,
            'reference'      => $p->reference,
            'notes'          => $p->notes,
            'paid_at'        => $p->paid_at?->toDateTimeString(),
            'created_at'     => $p->created_at?->toDateTimeString(),
        ];
    }
}
