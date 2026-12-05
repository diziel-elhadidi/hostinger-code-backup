<?php

namespace App\Http\Requests\Branch;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateBranchRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;
        $branchId = $this->route('branch');

        return [
            'name'      => [
                'sometimes',
                'required',
                'string',
                'max:255',
                Rule::unique('branches', 'name')->where('vendor_id', $vendorId)->ignore($branchId),
            ],
            'location'  => ['nullable', 'string', 'max:2000'],
            'is_main'   => ['sometimes', 'boolean'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }
}
