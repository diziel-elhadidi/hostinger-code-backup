<?php

namespace App\Console\Commands;

use App\Events\LowStockDetected;
use App\Models\Product;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class CheckLowStock extends Command
{
    protected $signature   = 'inventory:check-low-stock';
    protected $description = 'Detect products below their low stock threshold and fire LowStockDetected events.';

    public function handle(): int
    {
        // One query: all (product, branch) pairs where current stock <= threshold.
        // Uses a LEFT JOIN on an aggregate subquery so products with zero movements
        // (stock = 0) are included.
        $items = DB::table('products')
            ->join('branches', function ($join) {
                $join->on('branches.vendor_id', '=', 'products.vendor_id')
                     ->whereNull('branches.deleted_at')
                     ->where('branches.is_active', true);
            })
            ->leftJoinSub(
                DB::table('stock_movements')
                    ->selectRaw('product_id, branch_id, SUM(quantity) as stock_qty')
                    ->groupBy('product_id', 'branch_id'),
                'agg',
                fn ($join) => $join->on('agg.product_id', '=', 'products.id')
                                   ->on('agg.branch_id',  '=', 'branches.id')
            )
            ->where('products.track_stock', true)
            ->whereNotNull('products.low_stock_threshold')
            ->whereNull('products.deleted_at')
            ->whereRaw('COALESCE(agg.stock_qty, 0) <= products.low_stock_threshold')
            ->select(
                'products.id  as product_id',
                'branches.id  as branch_id',
                DB::raw('COALESCE(agg.stock_qty, 0) as current_stock')
            )
            ->get();

        if ($items->isEmpty()) {
            $this->info('No low stock items found.');
            return self::SUCCESS;
        }

        // Load product models in one query.
        $products = Product::whereIn('id', $items->pluck('product_id')->unique())
            ->get()
            ->keyBy('id');

        $count = 0;

        foreach ($items as $item) {
            $product = $products[$item->product_id] ?? null;

            if (! $product) {
                continue;
            }

            LowStockDetected::dispatch($product, $item->branch_id, (float) $item->current_stock);
            $count++;
        }

        $this->info("Dispatched {$count} low stock event(s).");

        return self::SUCCESS;
    }
}
