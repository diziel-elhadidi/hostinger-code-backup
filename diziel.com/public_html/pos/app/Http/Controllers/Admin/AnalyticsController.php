<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\AnalyticsDailyVendor;
use App\Models\Order;
use App\Models\Vendor;
use App\Models\VendorStat;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AnalyticsController extends Controller
{
    public function summary(Request $request): JsonResponse
    {
        $days = min(90, max(7, (int) $request->integer('chart_days', 14)));

        $totalOrders = Order::query()->count();
        $totalRevenue = (float) Order::query()->sum('total');

        $topVendors = Order::query()
            ->select('vendor_id', DB::raw('COUNT(*) as orders_count'), DB::raw('SUM(total) as revenue'))
            ->groupBy('vendor_id')
            ->orderByDesc('revenue')
            ->limit(10)
            ->get()
            ->map(function ($row) {
                $vendor = Vendor::query()->find($row->vendor_id);

                return [
                    'vendor_id'    => $row->vendor_id,
                    'vendor_name'  => $vendor?->name ?? '—',
                    'orders_count' => (int) $row->orders_count,
                    'revenue'      => round((float) $row->revenue, 2),
                ];
            });

        $activeStores = Vendor::query()
            ->where(function ($q) {
                $q->where('status', 'active')
                    ->orWhere(function ($q2) {
                        $q2->whereNull('status')->where('is_active', true);
                    });
            })
            ->count();

        $storesOpenedRecently = VendorStat::query()
            ->where('last_store_open_at', '>=', now()->subDays(30))
            ->count();

        $dailyPlatform = AnalyticsDailyVendor::query()
            ->select('stat_date', DB::raw('SUM(orders_count) as orders_count'), DB::raw('SUM(revenue) as revenue'))
            ->where('stat_date', '>=', now()->subDays($days)->toDateString())
            ->groupBy('stat_date')
            ->orderBy('stat_date')
            ->get()
            ->map(fn ($r) => [
                'date'         => $r->stat_date->toDateString(),
                'orders_count' => (int) $r->orders_count,
                'revenue'      => round((float) $r->revenue, 2),
            ]);

        return response()->json([
            'data' => [
                'total_orders'             => $totalOrders,
                'total_revenue'            => round($totalRevenue, 2),
                'active_stores'            => $activeStores,
                'stores_opened_last_30d'   => $storesOpenedRecently,
                'top_vendors'              => $topVendors,
                'daily_platform'           => $dailyPlatform,
            ],
            'message' => 'Success.',
        ]);
    }
}
