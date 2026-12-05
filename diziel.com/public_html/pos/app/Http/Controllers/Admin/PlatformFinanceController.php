<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\PlatformFinanceEntry;
use App\Services\PlatformFinanceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PlatformFinanceController extends Controller
{
    public function __construct(private readonly PlatformFinanceService $finance) {}

    public function summary(Request $request): JsonResponse
    {
        $request->validate([
            'from' => ['nullable', 'date'],
            'to'   => ['nullable', 'date', 'after_or_equal:from'],
        ]);

        return response()->json([
            'data' => $this->finance->summary($request->input('from'), $request->input('to')),
        ]);
    }

    public function indexEntries(Request $request): JsonResponse
    {
        $request->validate([
            'type'        => ['nullable', Rule::in(['revenue', 'expense'])],
            'category_id' => ['nullable', 'string'],
            'vendor_id'   => ['nullable', 'string'],
            'status'      => ['nullable', Rule::in(['confirmed', 'pending', 'void'])],
            'from'        => ['nullable', 'date'],
            'to'          => ['nullable', 'date', 'after_or_equal:from'],
            'search'      => ['nullable', 'string', 'max:100'],
            'per_page'    => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $entries = PlatformFinanceEntry::with(['category:id,type,name,slug,color', 'vendor:id,name,slug'])
            ->when($request->type, fn ($q, $t) => $q->where('type', $t))
            ->when($request->category_id, fn ($q, $id) => $q->where('category_id', $id))
            ->when($request->vendor_id, fn ($q, $id) => $q->where('vendor_id', $id))
            ->when($request->status, fn ($q, $s) => $q->where('status', $s))
            ->when($request->from, fn ($q, $d) => $q->whereDate('entry_date', '>=', $d))
            ->when($request->to, fn ($q, $d) => $q->whereDate('entry_date', '<=', $d))
            ->when($request->search, function ($q, $s) {
                $q->where(fn ($w) => $w
                    ->where('title', 'like', "%{$s}%")
                    ->orWhere('reference', 'like', "%{$s}%")
                    ->orWhere('notes', 'like', "%{$s}%"));
            })
            ->orderByDesc('entry_date')
            ->orderByDesc('created_at')
            ->paginate($request->integer('per_page', 25));

        return response()->json([
            'data' => $entries->map(fn ($e) => $this->finance->formatEntry($e)),
            'meta' => [
                'current_page' => $entries->currentPage(),
                'last_page'    => $entries->lastPage(),
                'per_page'     => $entries->perPage(),
                'total'        => $entries->total(),
            ],
        ]);
    }

    public function storeEntry(Request $request): JsonResponse
    {
        $data = $request->validate([
            'type'           => ['required', Rule::in(['revenue', 'expense'])],
            'category_id'    => ['required', 'string', Rule::exists('platform_finance_categories', 'id')],
            'amount'         => ['required', 'numeric', 'min:0.01'],
            'currency'       => ['nullable', 'string', 'size:3'],
            'title'          => ['required', 'string', 'max:255'],
            'description'    => ['nullable', 'string', 'max:2000'],
            'entry_date'     => ['required', 'date'],
            'status'         => ['nullable', Rule::in(['confirmed', 'pending'])],
            'vendor_id'      => ['nullable', 'string', Rule::exists('vendors', 'id')],
            'reference'      => ['nullable', 'string', 'max:120'],
            'payment_method' => ['nullable', Rule::in(['cash', 'card', 'bank_transfer', 'online', 'stripe', 'other'])],
            'recurring'      => ['nullable', Rule::in(['none', 'monthly', 'yearly'])],
            'notes'          => ['nullable', 'string', 'max:5000'],
        ]);

        $this->finance->validateCategoryForType($data['category_id'], $data['type']);

        $entry = PlatformFinanceEntry::create([
            'type'           => $data['type'],
            'category_id'    => $data['category_id'],
            'amount'         => $data['amount'],
            'currency'       => strtoupper($data['currency'] ?? 'USD'),
            'title'          => $data['title'],
            'description'    => $data['description'] ?? null,
            'entry_date'     => $data['entry_date'],
            'status'         => $data['status'] ?? 'confirmed',
            'vendor_id'      => $data['vendor_id'] ?? null,
            'reference'      => $data['reference'] ?? null,
            'payment_method' => $data['payment_method'] ?? null,
            'recurring'      => $data['recurring'] ?? 'none',
            'notes'          => $data['notes'] ?? null,
            'created_by'     => $request->user()->id,
        ]);

        return response()->json(['data' => $this->finance->formatEntry($entry)], 201);
    }

    public function showEntry(string $id): JsonResponse
    {
        $entry = PlatformFinanceEntry::findOrFail($id);

        return response()->json(['data' => $this->finance->formatEntry($entry)]);
    }

    public function updateEntry(Request $request, string $id): JsonResponse
    {
        $entry = PlatformFinanceEntry::findOrFail($id);

        if ($entry->billing_payment_id) {
            return response()->json([
                'message' => 'Entries linked to billing payments cannot be edited. Void and create a manual adjustment if needed.',
            ], 422);
        }

        $data = $request->validate([
            'category_id'    => ['sometimes', 'string', Rule::exists('platform_finance_categories', 'id')],
            'amount'         => ['sometimes', 'numeric', 'min:0.01'],
            'currency'       => ['nullable', 'string', 'size:3'],
            'title'          => ['sometimes', 'string', 'max:255'],
            'description'    => ['nullable', 'string', 'max:2000'],
            'entry_date'     => ['sometimes', 'date'],
            'status'         => ['sometimes', Rule::in(['confirmed', 'pending', 'void'])],
            'vendor_id'      => ['nullable', 'string', Rule::exists('vendors', 'id')],
            'reference'      => ['nullable', 'string', 'max:120'],
            'payment_method' => ['nullable', Rule::in(['cash', 'card', 'bank_transfer', 'online', 'stripe', 'other'])],
            'recurring'      => ['nullable', Rule::in(['none', 'monthly', 'yearly'])],
            'notes'          => ['nullable', 'string', 'max:5000'],
        ]);

        if (isset($data['category_id'])) {
            $this->finance->validateCategoryForType($data['category_id'], $entry->type);
        }

        if (isset($data['currency'])) {
            $data['currency'] = strtoupper($data['currency']);
        }

        $entry->update($data);

        return response()->json(['data' => $this->finance->formatEntry($entry->fresh())]);
    }

    public function voidEntry(string $id): JsonResponse
    {
        $entry = PlatformFinanceEntry::findOrFail($id);
        $entry->update(['status' => 'void']);

        return response()->json(['data' => $this->finance->formatEntry($entry->fresh())]);
    }
}
