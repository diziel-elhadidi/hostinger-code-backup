<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\FinancialReportsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FinancialReportsController extends Controller
{
    public function __construct(
        private readonly FinancialReportsService $reports
    ) {}

    public function pnl(Request $request): JsonResponse
    {
        $filters  = $this->reports->validateFilters($request);
        $vendorId = $request->user()->vendor_id;
        $metrics  = $this->reports->pnl($vendorId, $filters);

        return response()->json([
            'data' => array_merge($metrics, ['filters' => $this->publicFilters($filters)]),
            'message' => 'Success.',
        ]);
    }

    public function sales(Request $request): JsonResponse
    {
        $filters  = $this->reports->validateFilters($request);
        $vendorId = $request->user()->vendor_id;
        $perPage  = $request->integer('per_page', 30);
        $perPage  = min(max($perPage, 1), 200);

        $page = $this->reports->salesBreakdownPaginator($vendorId, $filters, $perPage);

        $data = collect($page->items())->map(function ($row) {
            $revenue   = (float) $row->total;
            $totalCost = (float) $row->total_cost;
            $profit    = round($revenue - $totalCost, 2);
            $margin    = $revenue > 0 ? round(($profit / $revenue) * 100, 4) : null;

            return [
                'id'          => $row->id,
                'order_id'    => $row->order_id,
                'product'     => [
                    'id'   => $row->product_id,
                    'name' => $row->product_name,
                ],
                'qty'          => (float) $row->quantity,
                'sale_price'   => (float) $row->unit_price,
                'revenue'      => round($revenue, 2),
                'unit_cost'    => (float) $row->unit_cost,
                'total_cost'   => round($totalCost, 4),
                'profit'       => $profit,
                'margin_percent' => $margin,
            ];
        })->values()->all();

        return response()->json([
            'data'    => $data,
            'meta'    => [
                'current_page' => $page->currentPage(),
                'last_page'    => $page->lastPage(),
                'per_page'     => $page->perPage(),
                'total'        => $page->total(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function inventory(Request $request): JsonResponse
    {
        $filters  = $this->reports->validateFilters($request);
        $vendorId = $request->user()->vendor_id;
        $perPage  = min(max($request->integer('per_page', 50), 1), 200);

        $page = $this->reports->inventoryValuationPaginator($vendorId, $filters, $perPage);

        $data = collect($page->items())->map(function ($bal) {
            $qty  = (float) $bal->on_hand_qty;
            $avg  = (float) $bal->average_cost;
            $val  = round($qty * $avg, 4);

            return [
                'product' => [
                    'id'   => $bal->product_id,
                    'name' => $bal->product?->name,
                    'sku'  => $bal->product?->sku,
                ],
                'warehouse' => [
                    'id'   => $bal->warehouse_id,
                    'name' => $bal->warehouse?->name,
                    'code' => $bal->warehouse?->code,
                ],
                'branch' => [
                    'id'   => $bal->branch_id,
                    'name' => $bal->branch?->name,
                ],
                'qty_on_hand'   => $qty,
                'average_cost'  => $avg,
                'total_value'   => $val,
            ];
        })->values()->all();

        return response()->json([
            'data'    => $data,
            'meta'    => [
                'current_page' => $page->currentPage(),
                'last_page'    => $page->lastPage(),
                'per_page'     => $page->perPage(),
                'total'        => $page->total(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function fifoProfit(Request $request): JsonResponse
    {
        $filters  = $this->reports->validateFilters($request);
        $vendorId = $request->user()->vendor_id;
        $perPage  = min(max($request->integer('per_page', 30), 1), 200);

        $page = $this->reports->fifoProfitPaginator($vendorId, $filters, $perPage);

        $data = collect($page->items())->map(function ($row) {
            $revenue = (float) $row->line_revenue;
            $fifo    = (float) $row->actual_fifo_cost;
            $profit  = round($revenue - $fifo, 2);

            return [
                'id'               => $row->id,
                'order_id'         => $row->order_id,
                'product'          => [
                    'id'   => $row->product_id,
                    'name' => $row->product_name,
                ],
                'qty'              => (float) $row->quantity,
                'sale_price'       => (float) $row->unit_price,
                'line_revenue'     => round($revenue, 2),
                'actual_fifo_cost' => round($fifo, 4),
                'profit'           => $profit,
            ];
        })->values()->all();

        return response()->json([
            'data'    => $data,
            'meta'    => [
                'current_page' => $page->currentPage(),
                'last_page'    => $page->lastPage(),
                'per_page'     => $page->perPage(),
                'total'        => $page->total(),
            ],
            'message' => 'Success.',
        ]);
    }

    public function summary(Request $request): JsonResponse
    {
        $filters  = $this->reports->validateFilters($request);
        $vendorId = $request->user()->vendor_id;
        $summary  = $this->reports->summary($vendorId, $filters);

        return response()->json([
            'data' => array_merge($summary, ['filters' => $this->publicFilters($filters)]),
            'message' => 'Success.',
        ]);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    private function publicFilters(array $filters): array
    {
        return array_filter([
            'date_from'    => $filters['date_from'] ?? null,
            'date_to'      => $filters['date_to'] ?? null,
            'branch_id'    => $filters['branch_id'] ?? null,
            'warehouse_id' => $filters['warehouse_id'] ?? null,
            'product_id'   => $filters['product_id'] ?? null,
        ], fn ($v) => $v !== null && $v !== '');
    }
}
