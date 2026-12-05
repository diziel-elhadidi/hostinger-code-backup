<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Refund;
use App\Services\DashboardService;
use App\Support\InventoryCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ReportsController extends Controller
{
    public function __construct(
        private readonly DashboardService $dashboard,
        private readonly InventoryCache $inventoryCache
    ) {}

    // ── Shared filter validation ──────────────────────────────────────────────

    private function validateFilters(Request $request): array
    {
        return $request->validate([
            'date_from'      => ['nullable', 'date'],
            'date_to'        => ['nullable', 'date', 'after_or_equal:date_from'],
            'branch_id'      => ['nullable', 'string',
                Rule::exists('branches', 'id')->where('vendor_id', $request->user()->vendor_id),
            ],
            'payment_method' => ['nullable', 'string', 'in:cash,card,other'],
        ]);
    }

    // ── GET /reports/summary ─────────────────────────────────────────────────

    public function summary(Request $request): JsonResponse
    {
        $filters = $this->validateFilters($request);
        $result  = $this->dashboard->summary($filters, $request->user());

        return response()->json([
            'data'    => $result,
            'message' => 'Success.',
        ]);
    }

    // ── GET /reports/sales ───────────────────────────────────────────────────

    public function sales(Request $request): JsonResponse
    {
        $filters  = $this->validateFilters($request);
        $vendorId = $request->user()->vendor_id;

        $dateFrom = $filters['date_from'] ?? now()->startOfMonth()->toDateString();
        $dateTo   = $filters['date_to']   ?? now()->toDateString();

        $cacheFilters = array_merge($filters, ['per_page' => $request->integer('per_page', 20)]);
        $payload = $this->inventoryCache->rememberVendor('reports.sales', $vendorId, $cacheFilters, 45, function () use ($filters, $vendorId, $dateFrom, $dateTo, $request) {
            $orders = Order::with(['customer:id,name', 'branch:id,name', 'payments:order_id,method,amount'])
            ->where('vendor_id', $vendorId)
            ->whereNotNull('paid_at')
            ->when($filters['branch_id'] ?? null,      fn ($q) => $q->where('branch_id', $filters['branch_id']))
            ->when($filters['payment_method'] ?? null,  fn ($q) =>
                $q->whereHas('payments', fn ($pq) => $pq->where('method', $filters['payment_method']))
            )
            ->whereBetween('paid_at', [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59'])
            ->orderByDesc('paid_at')
            ->paginate($request->integer('per_page', 20));

            return [
            'data' => $orders->through(fn (Order $o) => [
                'id'             => $o->id,
                'reference'      => $o->reference,
                'status'         => $o->status,
                'subtotal'       => (float) $o->subtotal,
                'discount'       => (float) $o->discount,
                'tax'            => (float) $o->tax,
                'total'          => (float) $o->total,
                'payment_method' => $o->payments->first()?->method,
                'customer'       => $o->customer ? ['id' => $o->customer->id, 'name' => $o->customer->name] : null,
                'branch'         => $o->branch   ? ['id' => $o->branch->id,   'name' => $o->branch->name]   : null,
                'paid_at'        => $o->paid_at?->toDateTimeString(),
            ])->items(),
            'meta' => [
                'current_page' => $orders->currentPage(),
                'last_page'    => $orders->lastPage(),
                'per_page'     => $orders->perPage(),
                'total'        => $orders->total(),
            ],
            'message' => 'Success.',
        ];
        });

        return response()->json($payload);
    }

    // ── GET /reports/products ────────────────────────────────────────────────

    public function products(Request $request): JsonResponse
    {
        $filters  = $this->validateFilters($request);
        $vendorId = $request->user()->vendor_id;

        $dateFrom = $filters['date_from'] ?? now()->startOfMonth()->toDateString();
        $dateTo   = $filters['date_to']   ?? now()->toDateString();

        $payload = $this->inventoryCache->rememberVendor('reports.products', $vendorId, $filters, 45, function () use ($filters, $vendorId, $dateFrom, $dateTo) {
            $products = OrderItem::join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.vendor_id', $vendorId)
            ->whereNotNull('orders.paid_at')
            ->when($filters['branch_id'] ?? null,     fn ($q) => $q->where('orders.branch_id', $filters['branch_id']))
            ->when($filters['payment_method'] ?? null, fn ($q) =>
                $q->whereExists(fn ($sq) =>
                    $sq->from('payments')
                       ->whereColumn('payments.order_id', 'orders.id')
                       ->where('payments.method', $filters['payment_method'])
                )
            )
            ->whereBetween('orders.paid_at', [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59'])
            ->groupBy('order_items.product_id', 'order_items.product_name')
            ->selectRaw('
                order_items.product_id,
                order_items.product_name,
                SUM(order_items.quantity) AS total_qty,
                SUM(order_items.total)    AS total_revenue
            ')
            ->orderByDesc('total_revenue')
            ->limit(20)
            ->get();

            $maxRevenue = $products->max('total_revenue') ?: 1;
            return [
            'data' => $products->map(fn ($row) => [
                'product_id'    => $row->product_id,
                'product_name'  => $row->product_name,
                'total_qty'     => (float) $row->total_qty,
                'total_revenue' => round((float) $row->total_revenue, 2),
                'share'         => round((float) $row->total_revenue / $maxRevenue * 100),
            ]),
            'message' => 'Success.',
        ];
        });

        return response()->json($payload);
    }

}
