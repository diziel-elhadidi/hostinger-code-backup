<?php

namespace App\Http\Requests\Api;

use App\Models\Vendor;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class UpdateVendorStoreSettingsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $storeName = trim((string) $this->input('store_name', ''));
        $slug = trim((string) $this->input('slug', ''));

        if ($slug === '' && $storeName !== '') {
            $slug = Str::slug($storeName);
        }

        $this->merge([
            'store_name' => $storeName !== '' ? $storeName : null,
            'slug' => $slug !== '' ? strtolower($slug) : null,
        ]);
    }

    public function rules(): array
    {
        /** @var Vendor|null $vendor */
        $vendor = $this->attributes->get('vendor');

        return [
            'store_name' => ['nullable', 'string', 'max:191'],
            'slug' => [
                'nullable',
                'string',
                'max:100',
                'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/',
                Rule::unique('vendors', 'slug')->ignore($vendor?->id, 'id'),
            ],
            'store_description' => ['nullable', 'string', 'max:2000'],
            'is_store_active' => ['nullable', 'boolean'],
            'meta_title' => ['nullable', 'string', 'max:191'],
            'meta_description' => ['nullable', 'string', 'max:500'],
            'about_title' => ['nullable', 'string', 'max:191'],
            'about_content' => ['nullable', 'string', 'max:4000'],
            'contact_phone' => ['nullable', 'string', 'max:50'],
            'contact_email' => ['nullable', 'email', 'max:191'],
            'contact_address' => ['nullable', 'string', 'max:255'],
        ];
    }
}
