<?php

namespace App\Http\Requests\StockAdjustment;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateStockAdjustmentRequest extends FormRequest
{
    public function authorize(): bool { return true; }

    public function rules(): array
    {
        $vendorId     = $this->user()->vendor_id;
        $adjustmentId = $this->route('adjustment')?->id;

        return [
            'branch_id'    => ['sometimes', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id' => ['sometimes', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'reference'    => [
                'sometimes', 'string', 'max:100',
                Rule::unique('stock_adjustments')->where('vendor_id', $vendorId)->ignore($adjustmentId),
            ],
            'adjustment_type' => ['sometimes', Rule::in(['adjustment_in', 'adjustment_out', 'stock_count', 'damaged'])],
            'date'            => ['sometimes', 'date'],
            'notes'           => ['nullable', 'string', 'max:1000'],
            'items'           => ['sometimes', 'array', 'min:1'],
            'items.*.product_id' => [
                'required_with:items', 'string',
                Rule::exists('products', 'id')->where('vendor_id', $vendorId)->where('is_active', true),
            ],
            'items.*.qty'  => ['required_with:items', 'numeric', 'min:0.01'],
            'items.*.note' => ['nullable', 'string', 'max:255'],
        ];
    }
}
