<?php

namespace App\Exports;

use App\Models\Product;
use Illuminate\Database\Eloquent\Builder;
use Maatwebsite\Excel\Concerns\FromQuery;
use Maatwebsite\Excel\Concerns\ShouldAutoSize;
use Maatwebsite\Excel\Concerns\WithHeadings;
use Maatwebsite\Excel\Concerns\WithMapping;

class ProductsExport implements FromQuery, WithHeadings, WithMapping, ShouldAutoSize
{
    public function __construct(
        private readonly string $vendorId,
        private readonly bool $templateOnly = false,
    ) {
    }

    public function query(): Builder
    {
        return Product::query()
            ->with('category:id,name')
            ->where('vendor_id', $this->vendorId)
            ->when($this->templateOnly, fn (Builder $q) => $q->whereRaw('1 = 0'))
            ->orderBy('name');
    }

    public function headings(): array
    {
        return [
            'sku',
            'name',
            'category_name',
            'price',
            'cost',
            'unit',
            'barcode',
            'track_stock',
            'is_active',
            'low_stock_threshold',
        ];
    }

    public function map($product): array
    {
        if ($this->templateOnly) {
            return array_fill(0, 10, '');
        }

        return [
            (string) ($product->sku ?? ''),
            (string) $product->name,
            (string) ($product->category?->name ?? ''),
            (float) $product->price,
            $product->cost !== null ? (float) $product->cost : '',
            (string) ($product->unit ?? 'piece'),
            (string) ($product->barcode ?? ''),
            $product->track_stock ? '1' : '0',
            $product->is_active ? '1' : '0',
            $product->low_stock_threshold ?? '',
        ];
    }
}

