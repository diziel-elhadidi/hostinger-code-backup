<?php

namespace App\Services;

use App\Models\BillingPayment;
use App\Models\PlatformFinanceCategory;
use App\Models\PlatformFinanceEntry;
use App\Models\Vendor;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class PlatformFinanceService
{
    /**
     * Auto-record revenue when a vendor billing payment is marked paid.
     */
    public function recordFromBillingPayment(BillingPayment $payment): ?PlatformFinanceEntry
    {
        if ($payment->status !== 'paid') {
            return null;
        }

        if (PlatformFinanceEntry::query()->where('billing_payment_id', $payment->id)->exists()) {
            return PlatformFinanceEntry::query()->where('billing_payment_id', $payment->id)->first();
        }

        $category = PlatformFinanceCategory::query()
            ->where('type', 'revenue')
            ->where('slug', 'subscriptions')
            ->where('is_active', true)
            ->first();

        if (! $category) {
            return null;
        }

        $payment->loadMissing('vendor');

        return PlatformFinanceEntry::create([
            'type'               => 'revenue',
            'category_id'        => $category->id,
            'amount'             => $payment->amount,
            'currency'           => 'USD',
            'title'              => 'Subscription payment — '.($payment->vendor?->name ?? 'Vendor'),
            'description'        => 'Auto-recorded from billing payment #'.Str::limit($payment->id, 8, ''),
            'entry_date'         => ($payment->paid_at ?? now())->toDateString(),
            'status'             => 'confirmed',
            'vendor_id'          => $payment->vendor_id,
            'billing_payment_id' => $payment->id,
            'reference'          => $payment->invoice_id ? 'invoice:'.Str::limit($payment->invoice_id, 8, '') : null,
            'payment_method'     => $this->mapBillingMethod($payment->method),
            'recurring'          => 'none',
            'notes'              => $payment->notes,
            'created_by'         => $payment->created_by,
        ]);
    }

    /**
     * @return array{
     *     revenue_total: float,
     *     expense_total: float,
     *     net_profit: float,
     *     pending_revenue: float,
     *     pending_expense: float,
     *     revenue_by_category: array<int, array{category_id: string, name: string, slug: string, total: float}>,
     *     expense_by_category: array<int, array{category_id: string, name: string, slug: string, total: float}>,
     *     monthly: array<int, array{month: string, revenue: float, expense: float, net: float}>
     * }
     */
    public function summary(?string $from = null, ?string $to = null): array
    {
        $fromDate = $from ? Carbon::parse($from)->startOfDay() : now()->startOfYear();
        $toDate = $to ? Carbon::parse($to)->endOfDay() : now()->endOfDay();

        $base = PlatformFinanceEntry::query()
            ->whereBetween('entry_date', [$fromDate->toDateString(), $toDate->toDateString()])
            ->whereIn('status', ['confirmed', 'pending']);

        $revenueConfirmed = (clone $base)->where('type', 'revenue')->where('status', 'confirmed')->sum('amount');
        $expenseConfirmed = (clone $base)->where('type', 'expense')->where('status', 'confirmed')->sum('amount');
        $pendingRevenue = (clone $base)->where('type', 'revenue')->where('status', 'pending')->sum('amount');
        $pendingExpense = (clone $base)->where('type', 'expense')->where('status', 'pending')->sum('amount');

        $revenueByCategory = PlatformFinanceEntry::query()
            ->select('category_id', DB::raw('SUM(amount) as total'))
            ->where('type', 'revenue')
            ->where('status', 'confirmed')
            ->whereBetween('entry_date', [$fromDate->toDateString(), $toDate->toDateString()])
            ->groupBy('category_id')
            ->get();

        $expenseByCategory = PlatformFinanceEntry::query()
            ->select('category_id', DB::raw('SUM(amount) as total'))
            ->where('type', 'expense')
            ->where('status', 'confirmed')
            ->whereBetween('entry_date', [$fromDate->toDateString(), $toDate->toDateString()])
            ->groupBy('category_id')
            ->get();

        $categoryMap = PlatformFinanceCategory::query()
            ->whereIn('id', $revenueByCategory->pluck('category_id')->merge($expenseByCategory->pluck('category_id'))->unique())
            ->get()
            ->keyBy('id');

        $formatByCategory = fn ($rows) => $rows->map(fn ($row) => [
            'category_id' => $row->category_id,
            'name'        => $categoryMap[$row->category_id]?->name ?? '—',
            'slug'        => $categoryMap[$row->category_id]?->slug ?? '',
            'total'       => round((float) $row->total, 2),
        ])->sortByDesc('total')->values()->all();

        $driver = DB::getDriverName();
        $monthExpr = $driver === 'sqlite'
            ? "strftime('%Y-%m', entry_date)"
            : "DATE_FORMAT(entry_date, '%Y-%m')";

        $monthly = PlatformFinanceEntry::query()
            ->selectRaw("{$monthExpr} as month")
            ->selectRaw("SUM(CASE WHEN type = 'revenue' AND status = 'confirmed' THEN amount ELSE 0 END) as revenue")
            ->selectRaw("SUM(CASE WHEN type = 'expense' AND status = 'confirmed' THEN amount ELSE 0 END) as expense")
            ->whereBetween('entry_date', [$fromDate->copy()->subMonths(11)->startOfMonth()->toDateString(), $toDate->toDateString()])
            ->groupBy('month')
            ->orderBy('month')
            ->get()
            ->map(fn ($row) => [
                'month'   => $row->month,
                'revenue' => round((float) $row->revenue, 2),
                'expense' => round((float) $row->expense, 2),
                'net'     => round((float) $row->revenue - (float) $row->expense, 2),
            ])
            ->values()
            ->all();

        return [
            'revenue_total'       => round((float) $revenueConfirmed, 2),
            'expense_total'       => round((float) $expenseConfirmed, 2),
            'net_profit'          => round((float) $revenueConfirmed - (float) $expenseConfirmed, 2),
            'pending_revenue'     => round((float) $pendingRevenue, 2),
            'pending_expense'     => round((float) $pendingExpense, 2),
            'revenue_by_category' => $formatByCategory($revenueByCategory),
            'expense_by_category' => $formatByCategory($expenseByCategory),
            'monthly'             => $monthly,
            'period'              => [
                'from' => $fromDate->toDateString(),
                'to'   => $toDate->toDateString(),
            ],
        ];
    }

    public function formatEntry(PlatformFinanceEntry $entry): array
    {
        $entry->loadMissing(['category:id,type,name,slug,color', 'vendor:id,name,slug', 'creator:id,name']);

        return [
            'id'                 => $entry->id,
            'type'               => $entry->type,
            'category'           => $entry->category ? [
                'id'    => $entry->category->id,
                'type'  => $entry->category->type,
                'name'  => $entry->category->name,
                'slug'  => $entry->category->slug,
                'color' => $entry->category->color,
            ] : null,
            'amount'             => (float) $entry->amount,
            'currency'           => $entry->currency,
            'title'              => $entry->title,
            'description'        => $entry->description,
            'entry_date'         => $entry->entry_date->toDateString(),
            'status'             => $entry->status,
            'vendor'             => $entry->vendor ? [
                'id'   => $entry->vendor->id,
                'name' => $entry->vendor->name,
                'slug' => $entry->vendor->slug,
            ] : null,
            'billing_payment_id' => $entry->billing_payment_id,
            'reference'          => $entry->reference,
            'payment_method'     => $entry->payment_method,
            'recurring'          => $entry->recurring,
            'notes'              => $entry->notes,
            'created_by'         => $entry->creator ? [
                'id'   => $entry->creator->id,
                'name' => $entry->creator->name,
            ] : null,
            'created_at'         => $entry->created_at->toDateTimeString(),
            'updated_at'         => $entry->updated_at->toDateTimeString(),
        ];
    }

    public function validateCategoryForType(string $categoryId, string $type): PlatformFinanceCategory
    {
        $category = PlatformFinanceCategory::query()->where('is_active', true)->find($categoryId);
        if (! $category) {
            throw ValidationException::withMessages(['category_id' => ['Invalid category.']]);
        }
        if ($category->type !== $type) {
            throw ValidationException::withMessages(['category_id' => ['Category type does not match entry type.']]);
        }

        return $category;
    }

    private function mapBillingMethod(?string $method): ?string
    {
        return match ($method) {
            'stripe' => 'stripe',
            'card'   => 'card',
            'online' => 'online',
            'cash'   => 'cash',
            default  => 'other',
        };
    }
}
