<?php

namespace App\Http\Requests\Refund;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreRefundRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;

        return [
            'reason'         => ['required', 'string', 'max:500'],
            'payment_method' => ['required', Rule::in(['cash', 'card', 'wallet', 'voucher', 'other'])],

            'items'                    => ['required', 'array', 'min:1'],
            'items.*.order_item_id'    => ['required', 'string', Rule::exists('order_items', 'id')],
            'items.*.quantity'         => ['required', 'numeric', 'min:0.01'],
        ];
    }
}
