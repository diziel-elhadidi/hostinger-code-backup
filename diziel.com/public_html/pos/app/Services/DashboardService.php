<?php

namespace App\Services;

use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Refund;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

class DashboardService
{
    public function summary(array $filters, User $user): array
    {
        $vendorId = $user->vendor_id;
        $branchId = $filters['branch_id'] ?? null;
        $dateFrom = $filters['date_from'] ?? now()->startOfMonth()->toDateString();
        $dateTo   = $filters['date_to']   ?? now()->toDateString();

        $cacheKey = 'dashboard.' . md5("{$vendorId}.{$branchId}.{$dateFrom}.{$dateTo}");

        return Cache::remember($cacheKey, now()->addMinutes(5), function () use ($vendorId, $branchId, $dateFrom, $dateTo) {
            return [
                'period' => [
                    'date_from' => $dateFrom,
                    'date_to'   => $dateTo,
                ],
                'summary'        => $this->getSummary($vendorId, $branchId, $dateFrom, $dateTo),
                'top_products'   => $this->getTopProducts($vendorId, $branchId, $dateFrom, $dateTo),
                'top_customers'  => $this->getTopCustomers($vendorId, $branchId, $dateFrom, $dateTo),
                'sales_per_day'  => $this->getSalesPerDay($vendorId, $branchId, $dateFrom, $dateTo),
            ];
        });
    }

    // ─────────────────────────────────────────────
    // Metrics
    // ─────────────────────────────────────────────

    private function getSummary(string $vendorId, ?string $branchId, string $dateFrom, string $dateTo): array
    {
        $row = Order::where('vendor_id', $vendorId)
            ->whereNotNull('paid_at')
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->whereDate('paid_at', '>=', $dateFrom)
            ->whereDate('paid_at', '<=', $dateTo)
            ->selectRaw('COUNT(*) as total_orders, COALESCE(SUM(total), 0) as total_sales')
            ->first();

        $totalRefunds = Refund::where('vendor_id', $vendorId)
            ->where('status', 'completed')
            ->when($branchId, fn ($q) => $q->whereHas('order', fn ($q) => $q->where('branch_id', $branchId)))
            ->whereDate('created_at', '>=', $dateFrom)
            ->whereDate('created_at', '<=', $dateTo)
            ->sum('total');

        $totalOrders  = (int)   $row->total_orders;
        $totalSales   = (float) $row->total_sales;
        $totalRefunds = (float) $totalRefunds;

        return [
            'total_orders'    => $totalOrders,
            'total_sales'     => round($totalSales, 2),
            'total_refunds'   => round($totalRefunds, 2),
            'net_revenue'     => round($totalSales - $totalRefunds, 2),
            'avg_order_value' => $totalOrders > 0 ? round($totalSales / $totalOrders, 2) : 0,
        ];
    }

    private function getTopProducts(string $vendorId, ?string $branchId, string $dateFrom, string $dateTo, int $limit = 10): Collection
    {
        return OrderItem::join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.vendor_id', $vendorId)
            ->whereNotNull('orders.paid_at')
            ->when($branchId, fn ($q) => $q->where('orders.branch_id', $branchId))
            ->whereDate('orders.paid_at', '>=', $dateFrom)
            ->whereDate('orders.paid_at', '<=', $dateTo)
            ->groupBy('order_items.product_id', 'order_items.product_name')
            ->selectRaw('
                order_items.product_id,
                order_items.product_name,
                SUM(order_items.quantity)  AS total_qty,
                SUM(order_items.total)     AS total_revenue
            ')
            ->orderByDesc('total_revenue')
            ->limit($limit)
            ->get()
            ->map(fn ($row) => [
                'product_id'    => $row->product_id,
                'product_name'  => $row->product_name,
                'total_qty'     => (float) $row->total_qty,
                'total_revenue' => round((float) $row->total_revenue, 2),
            ]);
    }

    private function getTopCustomers(string $vendorId, ?string $branchId, string $dateFrom, string $dateTo, int $limit = 5): Collection
    {
        return Order::join('customers', 'customers.id', '=', 'orders.customer_id')
            ->where('orders.vendor_id', $vendorId)
            ->whereNotNull('orders.paid_at')
            ->whereNotNull('orders.customer_id')
            ->when($branchId, fn ($q) => $q->where('orders.branch_id', $branchId))
            ->whereDate('orders.paid_at', '>=', $dateFrom)
            ->whereDate('orders.paid_at', '<=', $dateTo)
            ->whereNull('customers.deleted_at')
            ->groupBy('orders.customer_id', 'customers.name')
            ->selectRaw('
                orders.customer_id,
                customers.name  AS customer_name,
                COUNT(orders.id) AS orders_count,
                SUM(orders.total) AS total_spent
            ')
            ->orderByDesc('total_spent')
            ->limit($limit)
            ->get()
            ->map(fn ($row) => [
                'customer_id'   => $row->customer_id,
                'customer_name' => $row->customer_name,
                'orders_count'  => (int)   $row->orders_count,
                'total_spent'   => round((float) $row->total_spent, 2),
            ]);
    }

    private function getSalesPerDay(string $vendorId, ?string $branchId, string $dateFrom, string $dateTo): Collection
    {
        $rows = Order::where('vendor_id', $vendorId)
            ->whereNotNull('paid_at')
            ->when($branchId, fn ($q) => $q->where('branch_id', $branchId))
            ->whereDate('paid_at', '>=', $dateFrom)
            ->whereDate('paid_at', '<=', $dateTo)
            ->selectRaw('DATE(paid_at) as date, COUNT(*) as orders_count, COALESCE(SUM(total), 0) as total_sales')
            ->groupByRaw('DATE(paid_at)')
            ->orderBy('date')
            ->get()
            ->keyBy('date');

        // Fill in every date in the range with zero values so the chart has no gaps.
        return collect($this->dateRange($dateFrom, $dateTo))->map(fn ($date) => [
            'date'         => $date,
            'orders_count' => (int)   ($rows[$date]->orders_count ?? 0),
            'total_sales'  => (float) ($rows[$date]->total_sales  ?? 0),
        ]);
    }

    // ─────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────

    private function dateRange(string $from, string $to): array
    {
        $dates  = [];
        $cursor = now()->parse($from)->startOfDay();
        $end    = now()->parse($to)->startOfDay();

        while ($cursor->lte($end)) {
            $dates[] = $cursor->toDateString();
            $cursor->addDay();
        }

        return $dates;
    }
}
