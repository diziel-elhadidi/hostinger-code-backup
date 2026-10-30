<?php

namespace App\Console\Commands;

use App\Models\GoodsReceipt;
use App\Models\Supplier;
use App\Models\SupplierLedgerEntry;
use App\Models\SupplierPayment;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class ReconcileSupplierLedger extends Command
{
    protected $signature   = 'suppliers:reconcile-ledger {--vendor_id= : Limit to a specific vendor}';
    protected $description = 'Validate supplier ledger integrity: balances, duplicates, and missing entries.';

    public function handle(): int
    {
        $vendorId = $this->option('vendor_id');

        $suppliersQuery = Supplier::query()
            ->when($vendorId, fn ($q) => $q->where('vendor_id', $vendorId))
            ->orderBy('vendor_id')
            ->orderBy('name');

        $mismatches = 0;

        foreach ($suppliersQuery->cursor() as $supplier) {
            $mismatches += $this->checkSupplier($supplier);
        }

        $mismatches += $this->checkDuplicateEntries($vendorId);

        if ($mismatches === 0) {
            $this->info('Supplier ledger reconciliation passed. No mismatches found.');
            return Command::SUCCESS;
        }

        $this->error("Reconciliation complete. {$mismatches} mismatch(es) found.");
        return Command::FAILURE;
    }

    private function checkSupplier(Supplier $supplier): int
    {
        $mismatches = 0;

        // 1. Current balance = sum(credit) - sum(debit)
        $agg = SupplierLedgerEntry::where('vendor_id', $supplier->vendor_id)
            ->where('supplier_id', $supplier->id)
            ->selectRaw('SUM(credit) as total_credit, SUM(debit) as total_debit')
            ->first();

        $computedBalance = (float) ($agg->total_credit ?? 0) - (float) ($agg->total_debit ?? 0);
        $lastBalance     = (float) (SupplierLedgerEntry::where('vendor_id', $supplier->vendor_id)
            ->where('supplier_id', $supplier->id)
            ->orderByDesc('entry_date')
            ->orderByDesc('created_at')
            ->value('balance_after') ?? 0);

        if (abs($computedBalance - $lastBalance) > 0.01) {
            $this->warn("[{$supplier->vendor_id}] Supplier '{$supplier->name}' ({$supplier->id}): computed balance {$computedBalance} ≠ last balance_after {$lastBalance}");
            $mismatches++;
        }

        // 2. Posted GoodsReceipts with this supplier must have a ledger entry
        GoodsReceipt::where('vendor_id', $supplier->vendor_id)
            ->where('supplier_id', $supplier->id)
            ->where('status', 'posted')
            ->chunk(200, function ($receipts) use ($supplier, &$mismatches) {
                foreach ($receipts as $receipt) {
                    $exists = SupplierLedgerEntry::where('vendor_id', $receipt->vendor_id)
                        ->where('reference_type', GoodsReceipt::class)
                        ->where('reference_id', $receipt->id)
                        ->exists();

                    if (! $exists) {
                        $this->warn("[{$supplier->vendor_id}] GoodsReceipt {$receipt->id} (ref:{$receipt->reference}) has no ledger entry.");
                        $mismatches++;
                    }
                }
            });

        // 3. Payments must have a ledger entry
        SupplierPayment::where('vendor_id', $supplier->vendor_id)
            ->where('supplier_id', $supplier->id)
            ->chunk(200, function ($payments) use ($supplier, &$mismatches) {
                foreach ($payments as $payment) {
                    $exists = SupplierLedgerEntry::where('vendor_id', $payment->vendor_id)
                        ->where('reference_type', SupplierPayment::class)
                        ->where('reference_id', $payment->id)
                        ->exists();

                    if (! $exists) {
                        $this->warn("[{$supplier->vendor_id}] Payment {$payment->id} has no ledger entry.");
                        $mismatches++;
                    }
                }
            });

        return $mismatches;
    }

    private function checkDuplicateEntries(?string $vendorId): int
    {
        $query = SupplierLedgerEntry::query()
            ->whereNotNull('reference_type')
            ->whereNotNull('reference_id')
            ->when($vendorId, fn ($q) => $q->where('vendor_id', $vendorId))
            ->selectRaw('vendor_id, supplier_id, type, reference_type, reference_id, COUNT(*) as cnt')
            ->groupBy('vendor_id', 'supplier_id', 'type', 'reference_type', 'reference_id')
            ->having('cnt', '>', 1);

        $dups = $query->get();
        foreach ($dups as $dup) {
            $this->warn("Duplicate ledger entry: vendor={$dup->vendor_id} supplier={$dup->supplier_id} type={$dup->type} ref={$dup->reference_type}#{$dup->reference_id} count={$dup->cnt}");
        }

        return $dups->count();
    }
}
