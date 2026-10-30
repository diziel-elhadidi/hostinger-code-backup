<?php

namespace App\Http\Requests\GoodsReceipt;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreGoodsReceiptRequest extends FormRequest
{
    public function authorize(): bool { return true; }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;

        return [
            'branch_id'           => ['required', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id'        => ['required', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'supplier_id'         => ['nullable', 'string', Rule::exists('suppliers', 'id')->where('vendor_id', $vendorId)],
            'reference'           => ['required', 'string', 'max:100', Rule::unique('goods_receipts')->where('vendor_id', $vendorId)],
            'supplier_invoice_no' => ['nullable', 'string', 'max:100'],
            'date'                => ['required', 'date'],
            'notes'               => ['nullable', 'string', 'max:1000'],
            'items'               => ['required', 'array', 'min:1'],
            'items.*.product_id'  => [
                'required', 'string',
                Rule::exists('products', 'id')->where('vendor_id', $vendorId)->where('is_active', true),
            ],
            'items.*.qty'         => ['required', 'numeric', 'min:0.01'],
            'items.*.unit_cost'   => ['required', 'numeric', 'min:0'],
        ];
    }
}
