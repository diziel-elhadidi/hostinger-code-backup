<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\OrderItem;
use App\Services\DashboardService;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PdfController extends Controller
{
    public function __construct(private readonly DashboardService $dashboard) {}

    // ── GET /export/pdf/sales ─────────────────────────────────────────────────

    public function salesReport(Request $request): Response
    {
        $filters = $this->validateReportFilters($request);
        $user    = $request->user();
        $vendor  = $user->vendor;
        $currency = $vendor->currency ?? 'USD';

        $dateFrom = $filters['date_from'] ?? now()->startOfMonth()->toDateString();
        $dateTo   = $filters['date_to']   ?? now()->toDateString();

        // Summary KPIs
        $summary = $this->dashboard->summary($filters, $user)['summary'];

        // Orders (up to 500 rows — reasonable PDF limit)
        $orders = Order::with(['branch:id,name', 'customer:id,name', 'payments:order_id,method,amount'])
            ->where('vendor_id', $user->vendor_id)
            ->whereNotNull('paid_at')
            ->when($filters['branch_id'] ?? null,     fn ($q, $v) => $q->where('branch_id', $v))
            ->when($filters['payment_method'] ?? null, fn ($q, $v) =>
                $q->whereHas('payments', fn ($pq) => $pq->where('method', $v))
            )
            ->whereDate('paid_at', '>=', $dateFrom)
            ->whereDate('paid_at', '<=', $dateTo)
            ->orderBy('paid_at')
            ->limit(500)
            ->get();

        // Top products
        $products = OrderItem::join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.vendor_id', $user->vendor_id)
            ->whereNotNull('orders.paid_at')
            ->when($filters['branch_id'] ?? null, fn ($q, $v) => $q->where('orders.branch_id', $v))
            ->when($filters['payment_method'] ?? null, fn ($q, $v) =>
                $q->whereExists(fn ($sq) =>
                    $sq->from('payments')->whereColumn('payments.order_id', 'orders.id')->where('payments.method', $v)
                )
            )
            ->whereDate('orders.paid_at', '>=', $dateFrom)
            ->whereDate('orders.paid_at', '<=', $dateTo)
            ->groupBy('order_items.product_id', 'order_items.product_name')
            ->selectRaw('order_items.product_name, SUM(order_items.quantity) AS total_qty, SUM(order_items.total) AS total_revenue')
            ->orderByDesc('total_revenue')
            ->limit(10)
            ->get();

        $branchName = null;
        if ($filters['branch_id'] ?? null) {
            $branchName = \App\Models\Branch::find($filters['branch_id'])?->name;
        }

        $pdf = Pdf::loadView('pdf.sales-report', compact(
            'vendor', 'currency', 'summary', 'orders', 'products',
            'dateFrom', 'dateTo', 'branchName',
        ) + ['paymentMethod' => $filters['payment_method'] ?? null])
            ->setPaper('a4', 'landscape');

        $filename = 'sales-report-' . now()->format('Y-m-d') . '.pdf';

        return $pdf->download($filename);
    }

    // ── GET /export/pdf/orders ────────────────────────────────────────────────

    public function ordersReport(Request $request): Response
    {
        $filters = $request->validate([
            'search'    => ['nullable', 'string', 'max:100'],
            'status'    => ['nullable', 'string'],
            'date_from' => ['nullable', 'date'],
            'date_to'   => ['nullable', 'date', 'after_or_equal:date_from'],
        ]);

        $user     = $request->user();
        $vendor   = $user->vendor;
        $currency = $vendor->currency ?? 'USD';

        $orders = Order::with(['user:id,name', 'customer:id,name'])
            ->withCount('items')
            ->where('vendor_id', $user->vendor_id)
            ->when($filters['search'] ?? null, fn ($q, $s) =>
                $q->where(fn ($inner) => $inner
                    ->where('reference', 'like', "%{$s}%")
                    ->orWhereHas('customer', fn ($cq) => $cq->where('name', 'like', "%{$s}%"))
                )
            )
            ->when(
                isset($filters['status']) && $filters['status'] && $filters['status'] !== 'all',
                fn ($q) => $q->where('status', $filters['status'])
            )
            ->when($filters['date_from'] ?? null, fn ($q, $v) => $q->whereDate('created_at', '>=', $v))
            ->when($filters['date_to']   ?? null, fn ($q, $v) => $q->whereDate('created_at', '<=', $v))
            ->orderByDesc('created_at')
            ->limit(500)
            ->get();

        $pdf = Pdf::loadView('pdf.orders', [
            'vendor'    => $vendor,
            'currency'  => $currency,
            'orders'    => $orders,
            'dateFrom'  => $filters['date_from'] ?? null,
            'dateTo'    => $filters['date_to']   ?? null,
            'status'    => $filters['status']    ?? null,
        ])->setPaper('a4', 'landscape');

        $filename = 'orders-' . now()->format('Y-m-d') . '.pdf';

        return $pdf->download($filename);
    }

    // ── GET /orders/{id}/invoice ──────────────────────────────────────────────

    public function invoice(Request $request, string $id): Response
    {
        $order = Order::with([
            'vendor',
            'branch:id,name',
            'user:id,name',
            'customer:id,name,phone',
            'items',
            'payments',
            'refunds.user:id,name',
        ])
            ->where('vendor_id', $request->user()->vendor_id)
            ->findOrFail($id);

        $vendor   = $order->vendor;
        $currency = $vendor->currency ?? 'USD';

        $trackingUrl = ($order->tracking_token && $vendor?->slug)
            ? url("/track/{$vendor->slug}/{$order->tracking_token}")
            : null;

        $pdf = Pdf::loadView('pdf.invoice', compact('order', 'vendor', 'currency', 'trackingUrl'))
            ->setPaper('a4', 'portrait');

        $filename = 'invoice-' . $order->reference . '.pdf';

        return $pdf->download($filename);
    }

    // ── Shared validation ─────────────────────────────────────────────────────

    private function validateReportFilters(Request $request): array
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
}
