<?php

namespace App\Http\Requests\StockAdjustment;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreStockAdjustmentRequest extends FormRequest
{
    public function authorize(): bool { return true; }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;

        return [
            'branch_id'    => ['required', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id' => ['required', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'reference'    => ['required', 'string', 'max:100', Rule::unique('stock_adjustments')->where('vendor_id', $vendorId)],
            'adjustment_type' => ['required', Rule::in(['adjustment_in', 'adjustment_out', 'stock_count', 'damaged'])],
            'date'            => ['required', 'date'],
            'notes'           => ['nullable', 'string', 'max:1000'],
            'items'           => ['required', 'array', 'min:1'],
            'items.*.product_id' => [
                'required', 'string',
                Rule::exists('products', 'id')->where('vendor_id', $vendorId)->where('is_active', true),
            ],
            'items.*.qty'  => ['required', 'numeric', 'min:0.01'],
            'items.*.note' => ['nullable', 'string', 'max:255'],
        ];
    }
}
