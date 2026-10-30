<?php

namespace App\Services;

use App\Models\AnalyticsDailyVendor;
use App\Models\Order;
use App\Models\VendorStat;
use Illuminate\Support\Facades\DB;

class AnalyticsRollupService
{
    public function recordOrderCreated(Order $order): void
    {
        $vendorId = $order->vendor_id;
        $total    = round((float) $order->total, 2);
        $day      = ($order->created_at ?? now())->format('Y-m-d');
        $created  = $order->created_at ?? now();

        DB::transaction(function () use ($vendorId, $total, $day, $created): void {
            $daily = AnalyticsDailyVendor::query()
                ->where('stat_date', $day)
                ->where('vendor_id', $vendorId)
                ->lockForUpdate()
                ->first();

            if ($daily) {
                $daily->orders_count = $daily->orders_count + 1;
                $daily->revenue      = round((float) $daily->revenue + $total, 2);
                $daily->save();
            } else {
                AnalyticsDailyVendor::create([
                    'stat_date'    => $day,
                    'vendor_id'    => $vendorId,
                    'orders_count' => 1,
                    'revenue'      => $total,
                ]);
            }

            $stat = VendorStat::query()
                ->where('vendor_id', $vendorId)
                ->lockForUpdate()
                ->first();

            if ($stat) {
                $stat->total_orders   = $stat->total_orders + 1;
                $stat->total_revenue  = round((float) $stat->total_revenue + $total, 2);
                $stat->last_order_at  = $created;
                $stat->save();
            } else {
                VendorStat::create([
                    'vendor_id'     => $vendorId,
                    'total_orders'  => 1,
                    'total_revenue' => $total,
                    'last_order_at' => $created,
                ]);
            }
        });
    }

    public function touchStoreOpened(string $vendorId): void
    {
        $now = now();

        DB::transaction(function () use ($vendorId, $now): void {
            $stat = VendorStat::query()
                ->where('vendor_id', $vendorId)
                ->lockForUpdate()
                ->first();

            if ($stat) {
                $stat->last_store_open_at = $now;
                $stat->save();
            } else {
                VendorStat::create([
                    'vendor_id'           => $vendorId,
                    'total_orders'        => 0,
                    'total_revenue'       => 0,
                    'last_store_open_at'  => $now,
                ]);
            }
        });
    }
}
