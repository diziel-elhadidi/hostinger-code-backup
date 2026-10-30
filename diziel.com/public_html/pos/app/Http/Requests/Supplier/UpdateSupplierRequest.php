<?php

namespace App\Http\Requests\Supplier;

use Illuminate\Foundation\Http\FormRequest;

class UpdateSupplierRequest extends FormRequest
{
    public function authorize(): bool { return true; }

    public function rules(): array
    {
        return [
            'name'            => ['sometimes', 'required', 'string', 'max:191'],
            'phone'           => ['nullable', 'string', 'max:50'],
            'email'           => ['nullable', 'email', 'max:191'],
            'address'         => ['nullable', 'string', 'max:500'],
            'tax_no'          => ['nullable', 'string', 'max:100'],
            'opening_balance' => ['nullable', 'numeric', 'min:0'],
            'is_active'       => ['sometimes', 'boolean'],
            'notes'           => ['nullable', 'string', 'max:1000'],
        ];
    }
}
