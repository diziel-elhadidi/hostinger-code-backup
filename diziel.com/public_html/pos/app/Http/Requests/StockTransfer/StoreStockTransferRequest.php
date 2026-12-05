<?php

namespace App\Http\Requests\StockTransfer;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreStockTransferRequest extends FormRequest
{
    public function authorize(): bool { return true; }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;
        $fromBranchId = $this->input('from_branch_id');
        $toBranchId = $this->input('to_branch_id');

        return [
            'from_branch_id' => ['required', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'from_warehouse_id' => [
                'required',
                'string',
                Rule::exists('warehouses', 'id')
                    ->where('vendor_id', $vendorId)
                    ->where(function ($q) use ($fromBranchId) {
                        if ($fromBranchId) {
                            $q->where('branch_id', $fromBranchId);
                        }
                    }),
            ],
            'to_branch_id' => ['required', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'to_warehouse_id' => [
                'required',
                'string',
                'different:from_warehouse_id',
                Rule::exists('warehouses', 'id')
                    ->where('vendor_id', $vendorId)
                    ->where(function ($q) use ($toBranchId) {
                        if ($toBranchId) {
                            $q->where('branch_id', $toBranchId);
                        }
                    }),
            ],
            'reference' => ['required', 'string', 'max:100', Rule::unique('stock_transfers')->where('vendor_id', $vendorId)],
            'notes' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.product_id' => [
                'required',
                'string',
                Rule::exists('products', 'id')->where('vendor_id', $vendorId)->where('is_active', true),
            ],
            'items.*.qty' => ['required', 'numeric', 'min:0.01'],
            'items.*.unit_cost' => ['required', 'numeric', 'min:0'],
        ];
    }
}
