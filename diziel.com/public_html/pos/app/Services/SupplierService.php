<?php

namespace App\Services;

use App\Models\Supplier;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class SupplierService
{
    public function __construct(private readonly SupplierLedgerService $ledger) {}
    public function list(array $filters, User $user): LengthAwarePaginator
    {
        return Supplier::where('vendor_id', $user->vendor_id)
            ->when($filters['search'] ?? null, fn ($q, $s) =>
                $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")
                    ->orWhere('phone', 'like', "%{$s}%")
                    ->orWhere('email', 'like', "%{$s}%"))
            )
            ->when(isset($filters['is_active']), fn ($q) =>
                $q->where('is_active', (bool) $filters['is_active'])
            )
            ->orderBy('name')
            ->paginate($filters['per_page'] ?? 20);
    }

    public function create(array $data, User $user): Supplier
    {
        return DB::transaction(function () use ($data, $user) {
            $supplier = Supplier::create(array_merge($data, ['vendor_id' => $user->vendor_id]));

            if ((float) ($supplier->opening_balance ?? 0) > 0) {
                $this->ledger->recordOpeningBalance($supplier, $user->id);
            }

            return $supplier;
        });
    }

    public function update(Supplier $supplier, array $data): Supplier
    {
        return DB::transaction(function () use ($supplier, $data) {
            $oldBalance = (float) $supplier->opening_balance;
            $newBalance = isset($data['opening_balance']) ? (float) $data['opening_balance'] : $oldBalance;

            $supplier->update($data);

            // If opening_balance changed and ledger entries already exist, create an adjustment
            if ($newBalance !== $oldBalance && $this->ledger->hasEntries($supplier->vendor_id, $supplier->id)) {
                $diff = $newBalance - $oldBalance;
                \App\Models\SupplierLedgerEntry::create([
                    'vendor_id'   => $supplier->vendor_id,
                    'supplier_id' => $supplier->id,
                    'type'        => 'adjustment',
                    'description' => 'Opening balance adjustment',
                    'debit'       => $diff < 0 ? abs($diff) : 0,
                    'credit'      => $diff > 0 ? $diff : 0,
                    'balance_after' => $this->ledger->currentBalance($supplier->vendor_id, $supplier->id) + $diff,
                    'entry_date'  => now(),
                ]);
            } elseif ($newBalance !== $oldBalance && ! $this->ledger->hasEntries($supplier->vendor_id, $supplier->id) && $newBalance > 0) {
                // No entries yet but opening balance was set — create it now
                $this->ledger->recordOpeningBalance($supplier->fresh());
            }

            return $supplier->fresh();
        });
    }

    public function delete(Supplier $supplier): void
    {
        $supplier->delete();
    }
}
