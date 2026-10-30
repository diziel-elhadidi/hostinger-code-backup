<?php

namespace App\Http\Requests\Customer;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateCustomerRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $vendorId  = $this->user()->vendor_id;
        $customerId = $this->route('customer');

        return [
            'name'      => ['sometimes', 'required', 'string', 'max:255'],
            'phone'     => [
                'nullable', 'string', 'max:30',
                Rule::unique('customers')
                    ->where('vendor_id', $vendorId)
                    ->whereNull('deleted_at')
                    ->ignore($customerId),
            ],
            'email'     => ['nullable', 'email', 'max:255'],
            'notes'     => ['nullable', 'string', 'max:1000'],
            'is_active' => ['boolean'],
        ];
    }

    public function messages(): array
    {
        return [
            'phone.unique' => 'A customer with this phone number already exists.',
        ];
    }
}
