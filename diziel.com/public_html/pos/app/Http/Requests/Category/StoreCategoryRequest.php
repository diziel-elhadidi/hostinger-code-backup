<?php

namespace App\Http\Requests\Category;

use App\Rules\MaxCategoryDepth;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreCategoryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;

        return [
            'name'       => ['required', 'string', 'max:255'],
            'parent_id'  => [
                'nullable',
                'string',
                Rule::exists('categories', 'id')->where('vendor_id', $vendorId),
                new MaxCategoryDepth($vendorId),
            ],
            'sort_order' => ['nullable', 'integer', 'min:0'],
            'is_active'  => ['boolean'],
        ];
    }
}
