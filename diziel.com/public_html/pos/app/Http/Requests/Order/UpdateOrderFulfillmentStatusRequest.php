<?php

namespace App\Http\Requests\Order;

use App\Support\OrderFulfillmentStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateOrderFulfillmentStatusRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'fulfillment_status' => ['sometimes', 'required_without:payment_status', 'string', Rule::in(OrderFulfillmentStatus::values())],
            'payment_status' => ['sometimes', 'required_without:fulfillment_status', 'string', Rule::in(['pending', 'paid'])],
        ];
    }
}
