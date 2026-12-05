<?php

namespace App\Services;

use App\Models\GoodsReceipt;
use App\Models\Supplier;
use App\Models\SupplierLedgerEntry;
use App\Models\SupplierPayment;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class SupplierLedgerService
{
    /**
     * Return the latest balance_after for a supplier (0 if no entries).
     */
    public function currentBalance(string $vendorId, string $supplierId): float
    {
        $last = SupplierLedgerEntry::where('vendor_id', $vendorId)
            ->where('supplier_id', $supplierId)
            ->orderByDesc('entry_date')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->value('balance_after');

        return (float) ($last ?? 0);
    }

    /**
     * Create an opening-balance ledger entry.
     * Safe to call only when no prior entries exist for this supplier.
     */
    public function recordOpeningBalance(Supplier $supplier, ?string $createdBy = null): ?SupplierLedgerEntry
    {
        $amount = (float) $supplier->opening_balance;
        if ($amount <= 0) {
            return null;
        }

        $prev = $this->currentBalance($supplier->vendor_id, $supplier->id);

        return SupplierLedgerEntry::create([
            'vendor_id'    => $supplier->vendor_id,
            'supplier_id'  => $supplier->id,
            'type'         => 'opening_balance',
            'description'  => 'Opening balance',
            'credit'       => $amount,
            'debit'        => 0,
            'balance_after'=> $prev + $amount,
            'entry_date'   => now(),
            'created_by'   => $createdBy,
        ]);
    }

    /**
     * Create a ledger entry for a posted GoodsReceipt.
     * Idempotent: will not create a duplicate if one already exists.
     */
    public function recordGoodsReceipt(GoodsReceipt $receipt, ?string $createdBy = null): ?SupplierLedgerEntry
    {
        if (! $receipt->supplier_id) {
            return null;
        }

        $exists = SupplierLedgerEntry::where('vendor_id', $receipt->vendor_id)
            ->where('reference_type', GoodsReceipt::class)
            ->where('reference_id', $receipt->id)
            ->where('type', 'goods_receipt')
            ->exists();

        if ($exists) {
            return null;
        }

        $amount = (float) $receipt->total;
        $prev   = $this->currentBalance($receipt->vendor_id, $receipt->supplier_id);

        return SupplierLedgerEntry::create([
            'vendor_id'      => $receipt->vendor_id,
            'supplier_id'    => $receipt->supplier_id,
            'type'           => 'goods_receipt',
            'reference_type' => GoodsReceipt::class,
            'reference_id'   => $receipt->id,
            'description'    => "GR#{$receipt->reference}",
            'credit'         => $amount,
            'debit'          => 0,
            'balance_after'  => $prev + $amount,
            'entry_date'     => $receipt->posted_at ?? now(),
            'created_by'     => $createdBy,
        ]);
    }

    /**
     * Record a supplier payment (debit reduces balance owed).
     */
    public function recordPayment(SupplierPayment $payment): SupplierLedgerEntry
    {
        $amount = (float) $payment->amount;
        $prev   = $this->currentBalance($payment->vendor_id, $payment->supplier_id);

        return SupplierLedgerEntry::create([
            'vendor_id'      => $payment->vendor_id,
            'supplier_id'    => $payment->supplier_id,
            'type'           => 'payment',
            'reference_type' => SupplierPayment::class,
            'reference_id'   => $payment->id,
            'description'    => $payment->reference ? "Payment ref: {$payment->reference}" : 'Supplier payment',
            'debit'          => $amount,
            'credit'         => 0,
            'balance_after'  => max(0, $prev - $amount),
            'entry_date'     => $payment->paid_at ?? now(),
            'created_by'     => $payment->created_by,
        ]);
    }

    /**
     * Paginated ledger for a single supplier.
     */
    public function supplierLedger(Supplier $supplier, array $filters): array
    {
        $query = SupplierLedgerEntry::where('vendor_id', $supplier->vendor_id)
            ->where('supplier_id', $supplier->id)
            ->when($filters['date_from'] ?? null, fn ($q, $v) => $q->whereDate('entry_date', '>=', $v))
            ->when($filters['date_to']   ?? null, fn ($q, $v) => $q->whereDate('entry_date', '<=', $v))
            ->when($filters['type']      ?? null, fn ($q, $v) => $q->where('type', $v))
            ->orderBy('entry_date')
            ->orderBy('created_at');

        $totals = (clone $query)->selectRaw('SUM(debit) as total_debit, SUM(credit) as total_credit')->first();

        $paginator = $query->paginate($filters['per_page'] ?? 20, ['*'], 'page', $filters['page'] ?? 1);

        return [
            'supplier'        => $supplier,
            'opening_balance' => (float) $supplier->opening_balance,
            'current_balance' => $this->currentBalance($supplier->vendor_id, $supplier->id),
            'total_debit'     => (float) ($totals->total_debit ?? 0),
            'total_credit'    => (float) ($totals->total_credit ?? 0),
            'entries'         => $paginator,
        ];
    }

    /**
     * Paginated global ledger across all suppliers.
     */
    public function globalLedger(string $vendorId, array $filters): LengthAwarePaginator
    {
        return SupplierLedgerEntry::with('supplier:id,name')
            ->where('vendor_id', $vendorId)
            ->when($filters['supplier_id'] ?? null, fn ($q, $v) => $q->where('supplier_id', $v))
            ->when($filters['date_from']   ?? null, fn ($q, $v) => $q->whereDate('entry_date', '>=', $v))
            ->when($filters['date_to']     ?? null, fn ($q, $v) => $q->whereDate('entry_date', '<=', $v))
            ->when($filters['type']        ?? null, fn ($q, $v) => $q->where('type', $v))
            ->orderByDesc('entry_date')
            ->orderByDesc('created_at')
            ->paginate($filters['per_page'] ?? 20, ['*'], 'page', $filters['page'] ?? 1);
    }

    /**
     * Supplier aging report as_of a date.
     *
     * Aging is approximated from ledger entry age (no invoice allocation).
     * Each credit entry that has not been fully offset by debits is aged
     * by its entry_date vs the as_of date.
     */
    public function aging(string $vendorId, array $filters): Collection
    {
        $asOf       = $filters['as_of'] ?? now()->toDateString();
        $supplierId = $filters['supplier_id'] ?? null;

        $suppliers = Supplier::where('vendor_id', $vendorId)
            ->where('is_active', true)
            ->when($supplierId, fn ($q, $v) => $q->where('id', $v))
            ->get(['id', 'name']);

        return $suppliers->map(function (Supplier $supplier) use ($vendorId, $asOf) {
            $balance = $this->currentBalance($vendorId, $supplier->id);

            if ($balance <= 0) {
                return null;
            }

            // Collect credit entries in chronological order, age each one
            $credits = SupplierLedgerEntry::where('vendor_id', $vendorId)
                ->where('supplier_id', $supplier->id)
                ->where('credit', '>', 0)
                ->whereDate('entry_date', '<=', $asOf)
                ->orderBy('entry_date')
                ->get(['entry_date', 'credit']);

            $debits = SupplierLedgerEntry::where('vendor_id', $vendorId)
                ->where('supplier_id', $supplier->id)
                ->where('debit', '>', 0)
                ->whereDate('entry_date', '<=', $asOf)
                ->sum('debit');

            // FIFO offset: apply debits against oldest credits first
            $remainingDebit = (float) $debits;
            $buckets = ['current' => 0, '1_30' => 0, '31_60' => 0, '61_90' => 0, 'over_90' => 0];

            foreach ($credits as $credit) {
                $creditAmount = (float) $credit->credit;
                if ($remainingDebit >= $creditAmount) {
                    $remainingDebit -= $creditAmount;
                    continue;
                }
                $outstanding = $creditAmount - $remainingDebit;
                $remainingDebit = 0;

                $days = (int) \Carbon\Carbon::parse($credit->entry_date)->diffInDays($asOf);

                $bucket = match (true) {
                    $days <= 0  => 'current',
                    $days <= 30 => '1_30',
                    $days <= 60 => '31_60',
                    $days <= 90 => '61_90',
                    default     => 'over_90',
                };

                $buckets[$bucket] += $outstanding;
            }

            return [
                'supplier_id'   => $supplier->id,
                'supplier_name' => $supplier->name,
                'current'       => round($buckets['current'], 4),
                '1_30'          => round($buckets['1_30'], 4),
                '31_60'         => round($buckets['31_60'], 4),
                '61_90'         => round($buckets['61_90'], 4),
                'over_90'       => round($buckets['over_90'], 4),
                'total_balance' => round(array_sum($buckets), 4),
            ];
        })->filter()->values();
    }

    /**
     * Create a payment and its ledger entry atomically.
     */
    public function createPayment(Supplier $supplier, array $data, User $user): SupplierPayment
    {
        return DB::transaction(function () use ($supplier, $data, $user) {
            $payment = SupplierPayment::create([
                'vendor_id'      => $supplier->vendor_id,
                'supplier_id'    => $supplier->id,
                'amount'         => $data['amount'],
                'payment_method' => $data['payment_method'] ?? null,
                'reference'      => $data['reference'] ?? null,
                'notes'          => $data['notes'] ?? null,
                'paid_at'        => $data['paid_at'] ?? now(),
                'created_by'     => $user->id,
            ]);

            $this->recordPayment($payment);

            return $payment;
        });
    }

    /**
     * Check if a supplier has any ledger entries (used to decide opening balance edit rules).
     */
    public function hasEntries(string $vendorId, string $supplierId): bool
    {
        return SupplierLedgerEntry::where('vendor_id', $vendorId)
            ->where('supplier_id', $supplierId)
            ->exists();
    }
}
