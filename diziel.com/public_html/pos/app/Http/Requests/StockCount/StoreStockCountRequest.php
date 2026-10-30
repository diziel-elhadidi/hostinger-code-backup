<?php

namespace App\Http\Requests\StockCount;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreStockCountRequest extends FormRequest
{
    public function authorize(): bool { return true; }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;
        $branchId = $this->input('branch_id');

        return [
            'branch_id' => ['required', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id' => [
                'required',
                'string',
                Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)->where('branch_id', $branchId),
            ],
            'reference' => ['required', 'string', 'max:100', Rule::unique('stock_counts')->where('vendor_id', $vendorId)],
            'notes' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => [
                'required',
                'string',
                Rule::exists('products', 'id')->where('vendor_id', $vendorId)->where('is_active', true),
            ],
            'items.*.counted_qty' => ['required', 'numeric', 'min:0'],
        ];
    }
}
