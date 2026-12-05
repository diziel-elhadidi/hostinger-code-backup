<?php

namespace App\Http\Requests\GoodsReceipt;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateGoodsReceiptRequest extends FormRequest
{
    public function authorize(): bool { return true; }

    public function rules(): array
    {
        $vendorId  = $this->user()->vendor_id;
        $receiptId = $this->route('receipt')?->id;

        return [
            'branch_id'           => ['sometimes', 'string', Rule::exists('branches', 'id')->where('vendor_id', $vendorId)],
            'warehouse_id'        => ['sometimes', 'string', Rule::exists('warehouses', 'id')->where('vendor_id', $vendorId)],
            'supplier_id'         => ['nullable', 'string', Rule::exists('suppliers', 'id')->where('vendor_id', $vendorId)],
            'reference'           => [
                'sometimes', 'string', 'max:100',
                Rule::unique('goods_receipts')->where('vendor_id', $vendorId)->ignore($receiptId),
            ],
            'supplier_invoice_no' => ['nullable', 'string', 'max:100'],
            'date'                => ['sometimes', 'date'],
            'notes'               => ['nullable', 'string', 'max:1000'],
            'items'               => ['sometimes', 'array', 'min:1'],
            'items.*.product_id'  => [
                'required_with:items', 'string',
                Rule::exists('products', 'id')->where('vendor_id', $vendorId)->where('is_active', true),
            ],
            'items.*.qty'         => ['required_with:items', 'numeric', 'min:0.01'],
            'items.*.unit_cost'   => ['required_with:items', 'numeric', 'min:0'],
        ];
    }
}
