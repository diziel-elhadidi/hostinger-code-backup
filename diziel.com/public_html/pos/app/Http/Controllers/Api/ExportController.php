<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Product;
use App\Models\Supplier;
use App\Services\FinancialReportsService;
use App\Services\SupplierLedgerService;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use OpenSpout\Writer\XLSX\Writer;
use OpenSpout\Common\Entity\Row;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ExportController extends Controller
{
    public function __construct(
        private readonly FinancialReportsService $financialReports,
        private readonly SupplierLedgerService $supplierLedger,
    ) {}

    public function inventory(Request $request): StreamedResponse
    {
        $filters = $request->validate([
            'branch_id'   => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $request->user()->vendor_id)],
            'category_id' => ['nullable', 'string', Rule::exists('categories', 'id')->where('vendor_id', $request->user()->vendor_id)],
            'search'      => ['nullable', 'string', 'max:100'],
        ]);

        $vendorId = $request->user()->vendor_id;
        $branchId = $filters['branch_id'] ?? null;

        $filename = 'inventory-' . now()->toDateString() . '.csv';

        return response()->streamDownload(function () use ($vendorId, $branchId, $filters) {
            $handle = fopen('php://output', 'w');

            fputcsv($handle, ['Name', 'SKU', 'Barcode', 'Category', 'Unit', 'Price', 'Cost', 'Current Stock', 'Low Stock Threshold', 'Status']);

            Product::where('vendor_id', $vendorId)
                ->where('track_stock', true)
                ->with('category:id,name')
                ->withSum(
                    ['stockMovements as current_stock' => fn ($q) => $q->when($branchId, fn ($q) => $q->where('branch_id', $branchId))],
                    'quantity'
                )
                ->when($filters['category_id'] ?? null, fn ($q, $id) => $q->where('category_id', $id))
                ->when(
                    $filters['search'] ?? null,
                    fn ($q, $s) => $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")->orWhere('sku', $s))
                )
                ->orderBy('name')
                ->chunk(500, function ($products) use ($handle) {
                    foreach ($products as $p) {
                        $stock  = (float) ($p->current_stock ?? 0);
                        $status = match (true) {
                            $stock <= 0                                                        => 'out',
                            $p->low_stock_threshold !== null && $stock <= $p->low_stock_threshold => 'low',
                            default                                                            => 'ok',
                        };

                        fputcsv($handle, [
                            $p->name,
                            $p->sku,
                            $p->barcode ?? '',
                            $p->category->name ?? '',
                            $p->unit,
                            $p->price,
                            $p->cost,
                            $stock,
                            $p->low_stock_threshold ?? '',
                            $status,
                        ]);
                    }
                });

            fclose($handle);
        }, $filename, [
            'Content-Type'        => 'text/csv',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
        ]);
    }

    // ── XLSX report exports ───────────────────────────────────────────────────

    public function reportSales(Request $request): StreamedResponse
    {
        $filters = $request->validate([
            'date_from'      => ['nullable', 'date'],
            'date_to'        => ['nullable', 'date', 'after_or_equal:date_from'],
            'branch_id'      => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $request->user()->vendor_id)],
            'payment_method' => ['nullable', 'string', 'in:cash,card,other'],
        ]);

        $vendorId = $request->user()->vendor_id;
        $dateFrom = $filters['date_from'] ?? now()->startOfMonth()->toDateString();
        $dateTo   = $filters['date_to']   ?? now()->toDateString();

        $filename = 'sales-' . now()->toDateString() . '.xlsx';
        $tmp      = tempnam(sys_get_temp_dir(), 'sales_');

        $writer = new Writer();
        $writer->openToFile($tmp);

        $writer->addRow(Row::fromValues(['Reference', 'Date', 'Branch', 'Cashier', 'Customer', 'Payment', 'Subtotal', 'Discount', 'Tax', 'Total', 'Status']));

        Order::with(['branch:id,name', 'user:id,name', 'customer:id,name', 'payments:order_id,method,amount'])
            ->withCount('items')
            ->where('vendor_id', $vendorId)
            ->whereNotNull('paid_at')
            ->when($filters['branch_id']      ?? null, fn ($q, $v) => $q->where('branch_id', $v))
            ->when($filters['payment_method'] ?? null, fn ($q, $v) =>
                $q->whereHas('payments', fn ($pq) => $pq->where('method', $v))
            )
            ->whereDate('paid_at', '>=', $dateFrom)
            ->whereDate('paid_at', '<=', $dateTo)
            ->orderBy('paid_at')
            ->chunk(500, function ($orders) use ($writer) {
                foreach ($orders as $o) {
                    $writer->addRow(Row::fromValues([
                        $o->reference,
                        $o->paid_at->toDateTimeString(),
                        $o->branch->name    ?? '',
                        $o->user->name      ?? '',
                        $o->customer->name  ?? 'Walk-in',
                        $o->payments->first()?->method ?? '',
                        (float) $o->subtotal,
                        (float) $o->discount,
                        (float) $o->tax,
                        (float) $o->total,
                        $o->status,
                    ]));
                }
            });

        $writer->close();

        return $this->xlsxDownload($tmp, $filename);
    }

    public function reportProducts(Request $request): StreamedResponse
    {
        $filters = $request->validate([
            'date_from'      => ['nullable', 'date'],
            'date_to'        => ['nullable', 'date', 'after_or_equal:date_from'],
            'branch_id'      => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $request->user()->vendor_id)],
            'payment_method' => ['nullable', 'string', 'in:cash,card,other'],
        ]);

        $vendorId = $request->user()->vendor_id;
        $dateFrom = $filters['date_from'] ?? now()->startOfMonth()->toDateString();
        $dateTo   = $filters['date_to']   ?? now()->toDateString();

        $filename = 'products-' . now()->toDateString() . '.xlsx';
        $tmp      = tempnam(sys_get_temp_dir(), 'products_');

        $writer = new Writer();
        $writer->openToFile($tmp);

        $writer->addRow(Row::fromValues(['#', 'Product', 'Units Sold', 'Revenue']));

        $rows = OrderItem::join('orders', 'orders.id', '=', 'order_items.order_id')
            ->where('orders.vendor_id', $vendorId)
            ->whereNotNull('orders.paid_at')
            ->when($filters['branch_id']      ?? null, fn ($q, $v) => $q->where('orders.branch_id', $v))
            ->when($filters['payment_method'] ?? null, fn ($q, $v) =>
                $q->whereExists(fn ($sq) =>
                    $sq->from('payments')
                       ->whereColumn('payments.order_id', 'orders.id')
                       ->where('payments.method', $v)
                )
            )
            ->whereDate('orders.paid_at', '>=', $dateFrom)
            ->whereDate('orders.paid_at', '<=', $dateTo)
            ->groupBy('order_items.product_id', 'order_items.product_name')
            ->selectRaw('order_items.product_name, SUM(order_items.quantity) AS total_qty, SUM(order_items.total) AS total_revenue')
            ->orderByDesc('total_revenue')
            ->get();

        foreach ($rows as $i => $row) {
            $writer->addRow(Row::fromValues([
                $i + 1,
                $row->product_name,
                (float) $row->total_qty,
                round((float) $row->total_revenue, 2),
            ]));
        }

        $writer->close();

        return $this->xlsxDownload($tmp, $filename);
    }

    public function financialPnl(Request $request): StreamedResponse
    {
        $filters  = $this->financialReports->validateFilters($request);
        $vendorId = $request->user()->vendor_id;
        $pnl      = $this->financialReports->pnl($vendorId, $filters);

        $filename = 'financial-pnl-' . now()->toDateString() . '.xlsx';
        $tmp      = tempnam(sys_get_temp_dir(), 'fin_pnl_');
        $writer   = new Writer();
        $writer->openToFile($tmp);
        $writer->addRow(Row::fromValues(['Metric', 'Value']));
        foreach ([
            ['Revenue', $pnl['revenue']],
            ['COGS', $pnl['cost_of_goods_sold']],
            ['Gross profit', $pnl['gross_profit']],
            ['Gross margin %', $pnl['gross_margin'] ?? ''],
            ['Revenue basis', $pnl['revenue_basis']],
        ] as $row) {
            $writer->addRow(Row::fromValues($row));
        }
        $writer->close();

        return $this->xlsxDownload($tmp, $filename);
    }

    public function financialSalesLines(Request $request): StreamedResponse
    {
        $filters  = $this->financialReports->validateFilters($request);
        $vendorId = $request->user()->vendor_id;

        $filename = 'financial-sales-lines-' . now()->toDateString() . '.xlsx';
        $tmp      = tempnam(sys_get_temp_dir(), 'fin_sales_');
        $writer   = new Writer();
        $writer->openToFile($tmp);
        $writer->addRow(Row::fromValues([
            'Order ID', 'Product', 'Qty', 'Sale price', 'Revenue', 'Unit cost', 'Total cost', 'Profit', 'Margin %',
        ]));

        foreach ($this->financialReports->orderItemsSalesDetailQuery($vendorId, $filters)->cursor() as $row) {
            $revenue   = (float) $row->total;
            $totalCost = (float) $row->total_cost;
            $profit    = round($revenue - $totalCost, 2);
            $margin    = $revenue > 0 ? round(($profit / $revenue) * 100, 4) : '';
            $writer->addRow(Row::fromValues([
                $row->order_id,
                $row->product_name,
                (float) $row->quantity,
                (float) $row->unit_price,
                round($revenue, 2),
                (float) $row->unit_cost,
                round($totalCost, 4),
                $profit,
                $margin,
            ]));
        }

        $writer->close();

        return $this->xlsxDownload($tmp, $filename);
    }

    public function financialInventory(Request $request): StreamedResponse
    {
        $filters  = $this->financialReports->validateFilters($request);
        $vendorId = $request->user()->vendor_id;

        $filename = 'financial-inventory-valuation-' . now()->toDateString() . '.xlsx';
        $tmp      = tempnam(sys_get_temp_dir(), 'fin_inv_');
        $writer   = new Writer();
        $writer->openToFile($tmp);
        $writer->addRow(Row::fromValues([
            'Product', 'SKU', 'Warehouse', 'Branch', 'Qty on hand', 'Average cost', 'Total value',
        ]));

        foreach ($this->financialReports->inventoryValuationQuery($vendorId, $filters)->cursor() as $bal) {
            $qty = (float) $bal->on_hand_qty;
            $avg = (float) $bal->average_cost;
            $writer->addRow(Row::fromValues([
                $bal->product?->name ?? '',
                $bal->product?->sku ?? '',
                $bal->warehouse?->name ?? '',
                $bal->branch?->name ?? '',
                $qty,
                $avg,
                round($qty * $avg, 4),
            ]));
        }

        $writer->close();

        return $this->xlsxDownload($tmp, $filename);
    }

    public function financialFifoProfit(Request $request): StreamedResponse
    {
        $filters  = $this->financialReports->validateFilters($request);
        $vendorId = $request->user()->vendor_id;

        $filename = 'financial-fifo-profit-' . now()->toDateString() . '.xlsx';
        $tmp      = tempnam(sys_get_temp_dir(), 'fin_fifo_');
        $writer   = new Writer();
        $writer->openToFile($tmp);
        $writer->addRow(Row::fromValues([
            'Order ID', 'Product', 'Qty', 'Sale price', 'Line revenue', 'FIFO cost', 'Profit',
        ]));

        foreach ($this->financialReports->fifoProfitDetailQuery($vendorId, $filters)->cursor() as $row) {
            $rev = (float) $row->line_revenue;
            $cst = (float) $row->actual_fifo_cost;
            $writer->addRow(Row::fromValues([
                $row->order_id,
                $row->product_name,
                (float) $row->quantity,
                (float) $row->unit_price,
                round($rev, 2),
                round($cst, 4),
                round($rev - $cst, 2),
            ]));
        }

        $writer->close();

        return $this->xlsxDownload($tmp, $filename);
    }

    /** GET /export/suppliers/{supplier}/ledger */
    public function supplierLedger(Request $request, Supplier $supplier): StreamedResponse
    {
        abort_if($supplier->vendor_id !== $request->user()->vendor_id, 404);

        $filters = $request->validate([
            'date_from' => ['nullable', 'date'],
            'date_to'   => ['nullable', 'date'],
            'type'      => ['nullable', 'string'],
        ]);

        $filters['per_page'] = 9999;
        $result   = $this->supplierLedger->supplierLedger($supplier, $filters);
        $entries  = $result['entries']->items();

        $filename = 'supplier-ledger-' . $supplier->id . '-' . now()->toDateString() . '.xlsx';
        $tmp      = tempnam(sys_get_temp_dir(), 'sup_led_');
        $writer   = new Writer();
        $writer->openToFile($tmp);
        $writer->addRow(Row::fromValues(['Date', 'Type', 'Reference', 'Description', 'Debit', 'Credit', 'Balance After']));

        foreach ($entries as $e) {
            $writer->addRow(Row::fromValues([
                $e->entry_date?->toDateTimeString(),
                $e->type,
                $e->reference_id ?? '',
                $e->description ?? '',
                (float) $e->debit,
                (float) $e->credit,
                (float) $e->balance_after,
            ]));
        }

        $writer->close();

        return $this->xlsxDownload($tmp, $filename);
    }

    /** GET /export/suppliers/ledger */
    public function suppliersLedger(Request $request): StreamedResponse
    {
        $filters = $request->validate([
            'supplier_id' => ['nullable', 'string'],
            'date_from'   => ['nullable', 'date'],
            'date_to'     => ['nullable', 'date'],
            'type'        => ['nullable', 'string'],
        ]);

        $filters['per_page'] = 9999;
        $paginator = $this->supplierLedger->globalLedger($request->user()->vendor_id, $filters);

        $filename = 'suppliers-ledger-' . now()->toDateString() . '.xlsx';
        $tmp      = tempnam(sys_get_temp_dir(), 'sups_led_');
        $writer   = new Writer();
        $writer->openToFile($tmp);
        $writer->addRow(Row::fromValues(['Date', 'Supplier', 'Type', 'Reference', 'Description', 'Debit', 'Credit', 'Balance After']));

        foreach ($paginator->items() as $e) {
            $writer->addRow(Row::fromValues([
                $e->entry_date?->toDateTimeString(),
                $e->supplier?->name ?? '',
                $e->type,
                $e->reference_id ?? '',
                $e->description ?? '',
                (float) $e->debit,
                (float) $e->credit,
                (float) $e->balance_after,
            ]));
        }

        $writer->close();

        return $this->xlsxDownload($tmp, $filename);
    }

    /** GET /export/suppliers/aging */
    public function suppliersAging(Request $request): StreamedResponse
    {
        $filters = $request->validate([
            'as_of'       => ['nullable', 'date'],
            'supplier_id' => ['nullable', 'string'],
        ]);

        $rows     = $this->supplierLedger->aging($request->user()->vendor_id, $filters);
        $filename = 'suppliers-aging-' . now()->toDateString() . '.xlsx';
        $tmp      = tempnam(sys_get_temp_dir(), 'sups_age_');
        $writer   = new Writer();
        $writer->openToFile($tmp);
        $writer->addRow(Row::fromValues(['Supplier', 'Current', '1-30 Days', '31-60 Days', '61-90 Days', 'Over 90 Days', 'Total Balance']));

        foreach ($rows as $row) {
            $writer->addRow(Row::fromValues([
                $row['supplier_name'],
                $row['current'],
                $row['1_30'],
                $row['31_60'],
                $row['61_90'],
                $row['over_90'],
                $row['total_balance'],
            ]));
        }

        $writer->close();

        return $this->xlsxDownload($tmp, $filename);
    }

    private function xlsxDownload(string $tmpPath, string $filename): StreamedResponse
    {
        return response()->streamDownload(function () use ($tmpPath) {
            $fp = fopen($tmpPath, 'rb');
            fpassthru($fp);
            fclose($fp);
            @unlink($tmpPath);
        }, $filename, [
            'Content-Type'        => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
        ]);
    }

    // ── Legacy CSV exports ────────────────────────────────────────────────────

    public function sales(Request $request): StreamedResponse
    {
        $filters = $request->validate([
            'branch_id' => ['nullable', 'string', Rule::exists('branches', 'id')->where('vendor_id', $request->user()->vendor_id)],
            'date_from' => ['nullable', 'date'],
            'date_to'   => ['nullable', 'date', 'after_or_equal:date_from'],
        ]);

        $vendorId = $request->user()->vendor_id;
        $filename = 'sales-' . now()->toDateString() . '.csv';

        return response()->streamDownload(function () use ($vendorId, $filters) {
            $handle = fopen('php://output', 'w');

            fputcsv($handle, ['Reference', 'Date', 'Branch', 'Cashier', 'Customer', 'Items', 'Subtotal', 'Discount', 'Tax', 'Total', 'Status']);

            Order::with([
                'branch:id,name',
                'user:id,name',
                'customer:id,name',
            ])
                ->withCount('items')
                ->where('vendor_id', $vendorId)
                ->whereNotNull('paid_at')
                ->when($filters['branch_id'] ?? null, fn ($q, $v) => $q->where('branch_id', $v))
                ->when($filters['date_from']  ?? null, fn ($q, $v) => $q->whereDate('paid_at', '>=', $v))
                ->when($filters['date_to']    ?? null, fn ($q, $v) => $q->whereDate('paid_at', '<=', $v))
                ->orderBy('paid_at')
                ->chunk(500, function ($orders) use ($handle) {
                    foreach ($orders as $o) {
                        fputcsv($handle, [
                            $o->reference,
                            $o->paid_at->toDateTimeString(),
                            $o->branch->name  ?? '',
                            $o->user->name    ?? '',
                            $o->customer->name ?? 'Walk-in',
                            $o->items_count,
                            $o->subtotal,
                            $o->discount,
                            $o->tax,
                            $o->total,
                            $o->status,
                        ]);
                    }
                });

            fclose($handle);
        }, $filename, [
            'Content-Type'        => 'text/csv',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
        ]);
    }
}
