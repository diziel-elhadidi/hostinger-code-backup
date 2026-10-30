<?php

namespace App\Http\Requests\Product;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreProductRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;

        return [
            'category_id'         => ['nullable', 'string', Rule::exists('categories', 'id')->where('vendor_id', $vendorId)],
            'name'                => ['required', 'string', 'max:255'],
            'sku'                 => ['nullable', 'string', 'max:100', Rule::unique('products', 'sku')->where('vendor_id', $vendorId)],
            'barcode'             => ['nullable', 'string', 'max:100', Rule::unique('products', 'barcode')->where('vendor_id', $vendorId)],
            'price'               => ['required', 'numeric', 'gt:0'],
            'cost'                => ['nullable', 'numeric', 'min:0'],
            'unit'                => ['nullable', 'string', 'max:50'],
            'low_stock_threshold' => ['nullable', 'integer', 'min:0'],
            'track_stock'         => ['boolean'],
            'is_active'           => ['boolean'],
            'is_published'        => ['boolean'],
            'is_online'           => ['boolean'],
            'description'         => ['nullable', 'string', 'max:5000'],
            'image'               => ['nullable', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:2048'],
        ];
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('sku') && $this->sku === '') {
            $this->merge(['sku' => null]);
        }
        if ($this->has('barcode') && $this->barcode === '') {
            $this->merge(['barcode' => null]);
        }
        if ($this->has('category_id') && $this->category_id === '') {
            $this->merge(['category_id' => null]);
        }
        if ($this->has('unit') && $this->unit === '') {
            $this->merge(['unit' => null]);
        }
    }
}
