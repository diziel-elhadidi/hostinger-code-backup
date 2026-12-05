<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\BillingPayment;
use App\Models\Vendor;
use App\Services\BillingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class BillingPaymentController extends Controller
{
    public function __construct(private readonly BillingService $billing) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'vendor_id' => ['nullable', 'string'],
            'status'    => ['nullable', Rule::in(['pending', 'paid', 'failed'])],
            'method'    => ['nullable', Rule::in(['card', 'cash', 'online', 'stripe'])],
            'per_page'  => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $payments = BillingPayment::with(['vendor:id,name,slug', 'subscription:id,plan_id,status'])
            ->when($request->vendor_id, fn ($q, $v) => $q->where('vendor_id', $v))
            ->when($request->status,    fn ($q, $v) => $q->where('status', $v))
            ->when($request->method,    fn ($q, $v) => $q->where('method', $v))
            ->orderByDesc('created_at')
            ->paginate($request->integer('per_page', 25));

        $summary = $this->summary();

        return response()->json([
            'data'    => $payments->map(fn ($p) => $this->format($p)),
            'meta'    => [
                'current_page' => $payments->currentPage(),
                'last_page'    => $payments->lastPage(),
                'per_page'     => $payments->perPage(),
                'total'        => $payments->total(),
            ],
            'summary' => $summary,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'vendor_id'       => ['required', 'string', Rule::exists('vendors', 'id')],
            'subscription_id' => ['nullable', 'string', Rule::exists('subscriptions', 'id')],
            'invoice_id'      => ['nullable', 'string', Rule::exists('billing_invoices', 'id')],
            'amount'          => ['required', 'numeric', 'min:0.01'],
            'method'          => ['required', Rule::in(['card', 'cash', 'online', 'stripe'])],
            'notes'           => ['nullable', 'string', 'max:1000'],
        ]);

        $data['status']     = 'pending';
        $data['created_by'] = $request->user()->id;

        $payment = BillingPayment::create($data);
        $payment->load(['vendor:id,name,slug', 'subscription:id,plan_id,status']);

        return response()->json(['data' => $this->format($payment)], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $payment = BillingPayment::findOrFail($id);

        $data = $request->validate([
            'action' => ['sometimes', Rule::in(['mark_paid', 'mark_failed'])],
            'notes'  => ['nullable', 'string', 'max:1000'],
            'method' => ['sometimes', Rule::in(['card', 'cash', 'online', 'stripe'])],
        ]);

        if (($data['action'] ?? null) === 'mark_paid') {
            $payment = $this->billing->markPaid($payment);
        } elseif (($data['action'] ?? null) === 'mark_failed') {
            $payment = $this->billing->markFailed($payment);
        } else {
            $payment->update(array_filter([
                'notes'  => $data['notes'] ?? null,
                'method' => $data['method'] ?? null,
            ], fn ($v) => $v !== null));
        }

        $payment->load(['vendor:id,name,slug', 'subscription:id,plan_id,status']);

        return response()->json(['data' => $this->format($payment)]);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function format(BillingPayment $p): array
    {
        return [
            'id'              => $p->id,
            'vendor'          => $p->vendor ? ['id' => $p->vendor->id, 'name' => $p->vendor->name, 'slug' => $p->vendor->slug] : null,
            'subscription_id' => $p->subscription_id,
            'invoice_id'      => $p->invoice_id,
            'amount'          => (float) $p->amount,
            'method'          => $p->method,
            'status'          => $p->status,
            'paid_at'         => $p->paid_at?->toDateTimeString(),
            'notes'           => $p->notes,
            'created_at'      => $p->created_at->toDateTimeString(),
        ];
    }

    private function summary(): array
    {
        $row = BillingPayment::selectRaw('
            SUM(CASE WHEN status = "paid" THEN amount ELSE 0 END) as collected,
            SUM(CASE WHEN status = "pending" THEN amount ELSE 0 END) as pending,
            SUM(CASE WHEN status = "failed" THEN amount ELSE 0 END) as failed,
            COUNT(CASE WHEN status = "pending" THEN 1 END) as pending_count,
            COUNT(CASE WHEN status = "failed" THEN 1 END) as failed_count
        ')->first();

        return [
            'collected'     => (float) ($row->collected ?? 0),
            'pending'       => (float) ($row->pending ?? 0),
            'failed'        => (float) ($row->failed ?? 0),
            'pending_count' => (int) ($row->pending_count ?? 0),
            'failed_count'  => (int) ($row->failed_count ?? 0),
        ];
    }
}
