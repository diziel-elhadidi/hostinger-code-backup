<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Invoice;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class InvoiceController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'vendor_id' => ['nullable', 'string'],
            'status'    => ['nullable', Rule::in(['open', 'paid', 'void', 'overdue'])],
            'per_page'  => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $invoices = Invoice::with(['vendor:id,name,slug', 'subscription:id,plan_id,status'])
            ->when($request->vendor_id, fn ($q, $v) => $q->where('vendor_id', $v))
            ->when($request->status,    fn ($q, $v) => $q->where('status', $v))
            ->orderByDesc('created_at')
            ->paginate($request->integer('per_page', 25));

        return response()->json([
            'data' => $invoices->map(fn ($i) => $this->format($i)),
            'meta' => [
                'current_page' => $invoices->currentPage(),
                'last_page'    => $invoices->lastPage(),
                'per_page'     => $invoices->perPage(),
                'total'        => $invoices->total(),
            ],
            'summary' => $this->summary(),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'vendor_id'       => ['required', 'string', Rule::exists('vendors', 'id')],
            'subscription_id' => ['nullable', 'string', Rule::exists('subscriptions', 'id')],
            'amount'          => ['required', 'numeric', 'min:0.01'],
            'due_date'        => ['required', 'date'],
            'notes'           => ['nullable', 'string', 'max:1000'],
        ]);

        $data['status'] = 'open';

        $invoice = Invoice::create($data);
        $invoice->load(['vendor:id,name,slug', 'subscription:id,plan_id,status']);

        return response()->json(['data' => $this->format($invoice)], 201);
    }

    public function update(Request $request, string $id): JsonResponse
    {
        $invoice = Invoice::findOrFail($id);

        $data = $request->validate([
            'status'   => ['sometimes', Rule::in(['open', 'paid', 'void', 'overdue'])],
            'due_date' => ['sometimes', 'date'],
            'notes'    => ['nullable', 'string', 'max:1000'],
            'amount'   => ['sometimes', 'numeric', 'min:0.01'],
        ]);

        if (isset($data['status']) && $data['status'] === 'paid' && ! $invoice->paid_at) {
            $data['paid_at'] = now();
        }

        $invoice->update($data);
        $invoice->load(['vendor:id,name,slug', 'subscription:id,plan_id,status']);

        return response()->json(['data' => $this->format($invoice)]);
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private function format(Invoice $i): array
    {
        return [
            'id'              => $i->id,
            'vendor'          => $i->vendor ? ['id' => $i->vendor->id, 'name' => $i->vendor->name, 'slug' => $i->vendor->slug] : null,
            'subscription_id' => $i->subscription_id,
            'amount'          => (float) $i->amount,
            'due_date'        => $i->due_date->toDateString(),
            'paid_at'         => $i->paid_at?->toDateTimeString(),
            'status'          => $i->status,
            'notes'           => $i->notes,
            'created_at'      => $i->created_at->toDateTimeString(),
        ];
    }

    private function summary(): array
    {
        $row = Invoice::selectRaw('
            COUNT(CASE WHEN status = "open" THEN 1 END) as open_count,
            COUNT(CASE WHEN status = "overdue" THEN 1 END) as overdue_count,
            COUNT(CASE WHEN status = "paid" THEN 1 END) as paid_count,
            SUM(CASE WHEN status IN ("open","overdue") THEN amount ELSE 0 END) as outstanding,
            SUM(CASE WHEN status = "paid" THEN amount ELSE 0 END) as collected
        ')->first();

        return [
            'open_count'    => (int) ($row->open_count ?? 0),
            'overdue_count' => (int) ($row->overdue_count ?? 0),
            'paid_count'    => (int) ($row->paid_count ?? 0),
            'outstanding'   => (float) ($row->outstanding ?? 0),
            'collected'     => (float) ($row->collected ?? 0),
        ];
    }
}
