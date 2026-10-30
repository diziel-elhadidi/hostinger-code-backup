<?php

namespace App\Services;

use App\Models\BillingPayment;
use App\Models\Invoice;
use App\Models\Refund;
use App\Models\Vendor;
use Illuminate\Database\Eloquent\Builder;

class VendorAdminFinancialService
{
    /**
     * Reload a vendor with financial aggregates and standard counts.
     */
    public function reloadWithFinancials(Vendor $vendor): Vendor
    {
        return $this->applyAggregates(
            Vendor::query()->whereKey($vendor->id)
        )
            ->withCount(['users', 'branches', 'products', 'orders'])
            ->firstOrFail();
    }

    /**
     * Eager-load financial aggregates on a vendor query (no N+1).
     */
    public function applyAggregates(Builder $query): Builder
    {
        return $query
            ->withCount([
                'orders as paid_orders_count' => fn ($q) => $q->whereNotNull('paid_at'),
            ])
            ->withSum([
                'orders as paid_orders_total' => fn ($q) => $q->whereNotNull('paid_at'),
            ], 'total')
            ->withSum([
                'refunds as refunds_total_sum' => fn ($q) => $q->where('status', 'completed'),
            ], 'total')
            ->withSum([
                'billingPayments as billing_collected_sum' => fn ($q) => $q->where('status', 'paid'),
            ], 'amount')
            ->withSum([
                'billingPayments as billing_pending_sum' => fn ($q) => $q->where('status', 'pending'),
            ], 'amount')
            ->withSum([
                'invoices as invoices_outstanding_sum' => fn ($q) => $q->whereIn('status', ['open', 'overdue']),
            ], 'amount')
            ->withSum([
                'invoices as invoices_paid_sum' => fn ($q) => $q->where('status', 'paid'),
            ], 'amount');
    }

    /**
     * Compact financial payload for list rows.
     *
     * @return array{
     *     billing_collected: float,
     *     billing_pending: float,
     *     invoices_outstanding: float,
     *     sales_gross: float,
     *     sales_refunds: float,
     *     sales_net: float,
     *     paid_orders_count: int
     * }
     */
    public function formatListFinancials(Vendor $vendor): array
    {
        $gross = (float) ($vendor->paid_orders_total ?? 0);
        $refunds = (float) ($vendor->refunds_total_sum ?? 0);

        return [
            'billing_collected'    => round((float) ($vendor->billing_collected_sum ?? 0), 2),
            'billing_pending'      => round((float) ($vendor->billing_pending_sum ?? 0), 2),
            'invoices_outstanding' => round((float) ($vendor->invoices_outstanding_sum ?? 0), 2),
            'sales_gross'          => round($gross, 2),
            'sales_refunds'        => round($refunds, 2),
            'sales_net'              => round(max(0, $gross - $refunds), 2),
            'paid_orders_count'    => (int) ($vendor->paid_orders_count ?? 0),
        ];
    }

    /**
     * Full financial payload for vendor detail (includes recent ledger rows).
     */
    public function formatDetailFinancials(Vendor $vendor): array
    {
        $list = $this->formatListFinancials($vendor);

        $recentPayments = BillingPayment::query()
            ->where('vendor_id', $vendor->id)
            ->orderByDesc('created_at')
            ->limit(5)
            ->get(['id', 'amount', 'method', 'status', 'paid_at', 'created_at']);

        $recentInvoices = Invoice::query()
            ->where('vendor_id', $vendor->id)
            ->orderByDesc('created_at')
            ->limit(5)
            ->get(['id', 'amount', 'status', 'due_date', 'paid_at', 'created_at']);

        return array_merge($list, [
            'invoices_paid' => round((float) ($vendor->invoices_paid_sum ?? 0), 2),
            'recent_payments' => $recentPayments->map(fn (BillingPayment $p) => [
                'id'         => $p->id,
                'amount'     => (float) $p->amount,
                'method'     => $p->method,
                'status'     => $p->status,
                'paid_at'    => $p->paid_at?->toDateTimeString(),
                'created_at' => $p->created_at->toDateTimeString(),
            ])->values()->all(),
            'recent_invoices' => $recentInvoices->map(fn (Invoice $i) => [
                'id'         => $i->id,
                'amount'     => (float) $i->amount,
                'status'     => $i->status,
                'due_date'   => $i->due_date->toDateString(),
                'paid_at'    => $i->paid_at?->toDateTimeString(),
                'created_at' => $i->created_at->toDateTimeString(),
            ])->values()->all(),
        ]);
    }

    /**
     * Platform-wide billing totals for admin vendor list summary cards.
     *
     * @return array{
     *     billing_collected: float,
     *     billing_pending: float,
     *     invoices_outstanding: float,
     *     sales_net: float
     * }
     */
    public function platformSummary(): array
    {
        $billing = BillingPayment::query()->selectRaw('
            COALESCE(SUM(CASE WHEN status = "paid" THEN amount ELSE 0 END), 0) as collected,
            COALESCE(SUM(CASE WHEN status = "pending" THEN amount ELSE 0 END), 0) as pending
        ')->first();

        $invoices = Invoice::query()->selectRaw('
            COALESCE(SUM(CASE WHEN status IN ("open", "overdue") THEN amount ELSE 0 END), 0) as outstanding
        ')->first();

        $salesGross = (float) Vendor::query()
            ->join('orders', 'orders.vendor_id', '=', 'vendors.id')
            ->whereNotNull('orders.paid_at')
            ->sum('orders.total');

        $refunds = (float) Refund::query()
            ->where('status', 'completed')
            ->sum('total');

        return [
            'billing_collected'    => round((float) ($billing->collected ?? 0), 2),
            'billing_pending'      => round((float) ($billing->pending ?? 0), 2),
            'invoices_outstanding' => round((float) ($invoices->outstanding ?? 0), 2),
            'sales_net'            => round(max(0, $salesGross - $refunds), 2),
        ];
    }
}
