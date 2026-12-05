<?php

namespace App\Http\Requests\Category;

use App\Rules\MaxCategoryDepth;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateCategoryRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $vendorId   = $this->user()->vendor_id;
        $categoryId = $this->route('category');

        return [
            'name'       => ['sometimes', 'string', 'max:255'],
            'parent_id'  => [
                'nullable',
                'string',
                Rule::exists('categories', 'id')->where('vendor_id', $vendorId),
                Rule::notIn([$categoryId]),
                new MaxCategoryDepth($vendorId, movingCategoryId: $categoryId),
            ],
            'sort_order' => ['nullable', 'integer', 'min:0'],
            'is_active'  => ['boolean'],
        ];
    }

    public function messages(): array
    {
        return [
            'parent_id.not_in' => 'A category cannot be its own parent.',
        ];
    }
}
