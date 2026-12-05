<?php

namespace App\Http\Requests\Menu;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class SaveMenuProductsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;

        return [
            'products'                  => ['required', 'array'],
            'products.*.product_id'     => [
                'required', 'string',
                Rule::exists('products', 'id')->where('vendor_id', $vendorId),
            ],
            'products.*.menu_price'     => ['nullable', 'numeric', 'min:0'],
            'products.*.is_visible'     => ['sometimes', 'boolean'],
            'products.*.display_order'  => ['nullable', 'integer', 'min:0'],
        ];
    }
}
