<?php

namespace App\Http\Requests\Api;

use App\Support\OrderFulfillmentStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateVendorSettingsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'default_order_status' => ['sometimes', 'string', Rule::in(OrderFulfillmentStatus::values())],
            'reservations_enabled' => ['sometimes', 'boolean'],
        ];
    }
}
