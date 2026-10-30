<?php

namespace App\Services;

use App\Models\InventoryBalance;
use App\Models\Order;
use App\Models\OrderItem;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Read-only financial analytics built from persisted orders, order line COGS,
 * inventory balances, and FIFO layer consumption rows (no costing recalculation).
 */
class FinancialReportsService
{
    public function validateFilters(\Illuminate\Http\Request $request): array
    {
        $vendorId = $request->user()->vendor_id;

        return $request->validate([
            'date_from'    => ['nullable', 'date'],
            'date_to'      => ['nullable', 'date', 'after_or_equal:date_from'],
            'branch_id'    => ['nullable', 'string', \Illuminate\Validation\Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id' => ['nullable', 'string', \Illuminate\Validation\Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'product_id'   => ['nullable', 'string', \Illuminate\Validation\Rule::exists('products', 'id')->where('vendor_id', $vendorId)],
        ]);
    }

    public function dateBounds(array $filters): array
    {
        $from = $filters['date_from'] ?? now()->startOfMonth()->toDateString();
        $to   = $filters['date_to']   ?? now()->toDateString();

        return [$from . ' 00:00:00', $to . ' 23:59:59'];
    }

    /** Base paid orders query — vendor scoped, date range, optional branch / warehouse / product. */
    public function ordersBaseQuery(string $vendorId, array $filters, array $paidBetween): Builder
    {
        [$start, $end] = $paidBetween;

        return Order::query()
            ->where('orders.vendor_id', $vendorId)
            ->whereNotNull('orders.paid_at')
            ->whereBetween('orders.paid_at', [$start, $end])
            ->when($filters['branch_id'] ?? null, fn (Builder $q, string $id) => $q->where('orders.branch_id', $id))
            ->when($filters['warehouse_id'] ?? null, function (Builder $q) use ($vendorId, $filters) {
                $wid = $filters['warehouse_id'];
                $q->whereExists(function ($sub) use ($vendorId, $wid) {
                    $sub->select(DB::raw('1'))
                        ->from('stock_movements')
                        ->whereColumn('stock_movements.reference_id', 'orders.id')
                        ->where('stock_movements.reference_type', Order::class)
                        ->where('stock_movements.vendor_id', $vendorId)
                        ->where('stock_movements.warehouse_id', $wid)
                        ->where('stock_movements.type', 'sale');
                });
            })
            ->when($filters['product_id'] ?? null, fn (Builder $q, string $pid) =>
                $q->whereHas('items', fn (Builder $iq) => $iq->where('product_id', $pid)));
    }

    public function orderItemsBaseQuery(string $vendorId, array $filters, array $paidBetween): Builder
    {
        [$start, $end] = $paidBetween;

        return OrderItem::query()
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.vendor_id', $vendorId)
            ->whereNotNull('orders.paid_at')
            ->whereBetween('orders.paid_at', [$start, $end])
            ->when($filters['branch_id'] ?? null, fn (Builder $q, string $id) => $q->where('orders.branch_id', $id))
            ->when($filters['product_id'] ?? null, fn (Builder $q, string $pid) => $q->where('order_items.product_id', $pid))
            ->when($filters['warehouse_id'] ?? null, function (Builder $q) use ($vendorId, $filters) {
                $wid = $filters['warehouse_id'];
                $q->whereExists(function ($sub) use ($vendorId, $wid) {
                    $sub->select(DB::raw('1'))
                        ->from('stock_movements')
                        ->whereColumn('stock_movements.reference_id', 'orders.id')
                        ->where('stock_movements.reference_type', Order::class)
                        ->where('stock_movements.vendor_id', $vendorId)
                        ->whereColumn('stock_movements.product_id', 'order_items.product_id')
                        ->where('stock_movements.warehouse_id', $wid)
                        ->where('stock_movements.type', 'sale');
                });
            });
    }

    /**
     * @return array{revenue: float, cost_of_goods_sold: float, gross_profit: float, gross_margin: ?float, revenue_basis: string}
     */
    public function pnl(string $vendorId, array $filters): array
    {
        $bounds = $this->dateBounds($filters);
        $productId = $filters['product_id'] ?? null;

        if ($productId) {
            $revenue = (float) (clone $this->orderItemsBaseQuery($vendorId, $filters, $bounds))
                ->sum('order_items.total');
            $cogs = (float) (clone $this->orderItemsBaseQuery($vendorId, $filters, $bounds))
                ->sum(DB::raw('COALESCE(order_items.cost_of_goods_sold, 0)'));
            $basis = 'line_items';
        } else {
            $revenue = (float) $this->ordersBaseQuery($vendorId, $filters, $bounds)->sum('orders.total');
            $cogs = (float) $this->orderItemsBaseQuery($vendorId, $filters, $bounds)
                ->sum(DB::raw('COALESCE(order_items.cost_of_goods_sold, 0)'));
            $basis = 'order_total';
        }

        $grossProfit = round($revenue - $cogs, 4);
        $grossMargin = $revenue > 0 ? round($grossProfit / $revenue, 6) : null;

        return [
            'revenue'              => round($revenue, 2),
            'cost_of_goods_sold'   => round($cogs, 4),
            'gross_profit'         => round($grossProfit, 2),
            'gross_margin'         => $grossMargin !== null ? round((float) $grossMargin * 100, 4) : null,
            'gross_margin_ratio'   => $grossMargin,
            'revenue_basis'        => $basis,
        ];
    }

    public function orderItemsSalesDetailQuery(string $vendorId, array $filters): Builder
    {
        $bounds = $this->dateBounds($filters);

        return $this->orderItemsBaseQuery($vendorId, $filters, $bounds)
            ->select([
                'order_items.id',
                'order_items.order_id',
                'order_items.product_id',
                'order_items.product_name',
                'order_items.unit_price',
                'order_items.quantity',
                'order_items.total',
                'order_items.unit_cost',
                DB::raw('COALESCE(order_items.cost_of_goods_sold, 0) as total_cost'),
            ])
            ->orderByDesc('orders.paid_at')
            ->orderBy('order_items.id');
    }

    public function salesBreakdownPaginator(string $vendorId, array $filters, int $perPage): \Illuminate\Contracts\Pagination\LengthAwarePaginator
    {
        return $this->orderItemsSalesDetailQuery($vendorId, $filters)->paginate($perPage);
    }

    public function fifoProfitDetailQuery(string $vendorId, array $filters): \Illuminate\Database\Query\Builder
    {
        $bounds = $this->dateBounds($filters);

        $fifoSub = DB::table('inventory_cost_layer_consumptions')
            ->select('order_item_id', DB::raw('SUM(total_cost) as fifo_cost'))
            ->where('vendor_id', $vendorId)
            ->whereNotNull('order_item_id')
            ->groupBy('order_item_id');

        return DB::table('order_items')
            ->join('orders', 'orders.id', '=', 'order_items.order_id')
            ->leftJoinSub($fifoSub, 'fifo_agg', function ($join) {
                $join->on('fifo_agg.order_item_id', '=', 'order_items.id');
            })
            ->where('orders.vendor_id', $vendorId)
            ->whereNotNull('orders.paid_at')
            ->whereBetween('orders.paid_at', $bounds)
            ->when($filters['branch_id'] ?? null, fn ($q, string $id) => $q->where('orders.branch_id', $id))
            ->when($filters['product_id'] ?? null, fn ($q, string $pid) => $q->where('order_items.product_id', $pid))
            ->when($filters['warehouse_id'] ?? null, function ($q) use ($vendorId, $filters) {
                $wid = $filters['warehouse_id'];
                $q->whereExists(function ($sub) use ($vendorId, $wid) {
                    $sub->select(DB::raw('1'))
                        ->from('inventory_cost_layer_consumptions as iclc')
                        ->whereColumn('iclc.order_item_id', 'order_items.id')
                        ->where('iclc.vendor_id', $vendorId)
                        ->where('iclc.warehouse_id', $wid);
                });
            })
            ->select([
                'order_items.id',
                'order_items.order_id',
                'order_items.product_id',
                'order_items.product_name',
                'order_items.unit_price',
                'order_items.quantity',
                'order_items.total as line_revenue',
                DB::raw('COALESCE(fifo_agg.fifo_cost, order_items.cost_of_goods_sold, 0) as actual_fifo_cost'),
            ])
            ->orderByDesc('orders.paid_at')
            ->orderBy('order_items.id');
    }

    public function fifoProfitPaginator(string $vendorId, array $filters, int $perPage): \Illuminate\Contracts\Pagination\LengthAwarePaginator
    {
        return $this->fifoProfitDetailQuery($vendorId, $filters)->paginate($perPage);
    }

    public function inventoryValuationQuery(string $vendorId, array $filters): Builder
    {
        return InventoryBalance::query()
            ->where('inventory_balances.vendor_id', $vendorId)
            ->with(['product:id,name,sku', 'warehouse:id,name,code', 'branch:id,name'])
            ->when($filters['branch_id'] ?? null, fn (Builder $b, string $id) => $b->where('inventory_balances.branch_id', $id))
            ->when($filters['warehouse_id'] ?? null, fn (Builder $b, string $id) => $b->where('inventory_balances.warehouse_id', $id))
            ->when($filters['product_id'] ?? null, fn (Builder $b, string $id) => $b->where('inventory_balances.product_id', $id))
            ->orderBy('inventory_balances.product_id')
            ->orderBy('inventory_balances.warehouse_id');
    }

    public function inventoryValuationPaginator(string $vendorId, array $filters, int $perPage): \Illuminate\Contracts\Pagination\LengthAwarePaginator
    {
        return $this->inventoryValuationQuery($vendorId, $filters)->paginate($perPage);
    }

    /**
     * @return array<string, mixed>
     */
    public function summary(string $vendorId, array $filters): array
    {
        $pnl = $this->pnl($vendorId, $filters);
        $bounds = $this->dateBounds($filters);

        $lineAgg = $this->orderItemsBaseQuery($vendorId, $filters, $bounds)
            ->selectRaw('
                order_items.product_id as product_id,
                MAX(order_items.product_name) as product_name,
                SUM(order_items.total) as revenue,
                SUM(COALESCE(order_items.cost_of_goods_sold, 0)) as cogs
            ')
            ->groupBy('order_items.product_id')
            ->get();

        $withMargin = $lineAgg->map(function ($row) {
            $rev = (float) $row->revenue;
            $cogs = (float) $row->cogs;
            $profit = round($rev - $cogs, 2);
            $margin = $rev > 0 ? round(($profit / $rev) * 100, 4) : null;

            return [
                'product_id'   => $row->product_id,
                'product_name' => $row->product_name,
                'revenue'      => round($rev, 2),
                'cogs'         => round($cogs, 4),
                'profit'       => $profit,
                'margin_percent' => $margin,
            ];
        });

        $topProfitable = $withMargin->sortByDesc('profit')->values()->take(10)->all();
        $worstMargin = $withMargin
            ->filter(fn ($r) => $r['revenue'] >= 0.01 && $r['margin_percent'] !== null)
            ->sortBy('margin_percent')
            ->values()
            ->take(10)
            ->all();

        return [
            'total_revenue'            => $pnl['revenue'],
            'total_cogs'               => $pnl['cost_of_goods_sold'],
            'total_profit'             => $pnl['gross_profit'],
            'revenue_basis'            => $pnl['revenue_basis'],
            'top_profitable_products'  => $topProfitable,
            'worst_margin_products'    => $worstMargin,
        ];
    }
}
