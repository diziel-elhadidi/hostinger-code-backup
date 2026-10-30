<?php

namespace App\Exports;

use App\Models\Category;
use Illuminate\Database\Eloquent\Builder;
use Maatwebsite\Excel\Concerns\FromQuery;
use Maatwebsite\Excel\Concerns\ShouldAutoSize;
use Maatwebsite\Excel\Concerns\WithHeadings;
use Maatwebsite\Excel\Concerns\WithMapping;

class CategoriesExport implements FromQuery, WithHeadings, WithMapping, ShouldAutoSize
{
    public function __construct(
        private readonly string $vendorId,
        private readonly bool $templateOnly = false,
    ) {
    }

    public function query(): Builder
    {
        return Category::query()
            ->with('parent:id,name')
            ->where('vendor_id', $this->vendorId)
            ->when($this->templateOnly, fn (Builder $q) => $q->whereRaw('1 = 0'))
            ->orderBy('sort_order')
            ->orderBy('name');
    }

    public function headings(): array
    {
        return [
            'name',
            'parent_name',
            'sort_order',
            'is_active',
        ];
    }

    public function map($category): array
    {
        if ($this->templateOnly) {
            return array_fill(0, 4, '');
        }

        return [
            (string) $category->name,
            (string) ($category->parent?->name ?? ''),
            (int) $category->sort_order,
            $category->is_active ? '1' : '0',
        ];
    }
}

