<?php

namespace App\Http\Requests\Payment;

use App\Enums\Coupon\ApplicableTo;
use App\Enums\Coupon\Type;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreCouponRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->user()?->isSuperAdmin() ?? false;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'code' => ['required', 'string', 'max:50', 'unique:coupons,code'],
            'type' => ['required', Rule::enum(Type::class)],
            'value' => ['required', 'numeric', 'min:0'],
            'min_order_amount' => ['nullable', 'numeric', 'min:0'],
            'max_discount' => ['nullable', 'required_if:type,percentage', 'numeric', 'min:0'],
            'usage_limit' => ['nullable', 'integer', 'min:1'],
            'user_limit' => ['nullable', 'integer', 'min:1'],
            'valid_from' => ['required', 'date'],
            'valid_until' => ['required', 'date', 'after:valid_from'],
            'is_active' => ['nullable', 'boolean'],
            'applicable_to' => ['nullable', Rule::enum(ApplicableTo::class)],
            'vehicle_types' => ['nullable', 'array', 'required_if:applicable_to,specific_vehicle_types', 'prohibited_if:applicable_to,store'],
            'vehicle_types.*' => ['string'],
            'description' => ['nullable', 'string', 'max:500'],
        ];
    }
}
