<?php

namespace App\Http\Requests\Api;

use App\Support\OrderFulfillmentStatus;
use App\Support\StoreThemes;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateVendorBrandingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if (! config('branding.custom_domain_enabled')) {
            return;
        }
        if ($this->has('branding_domain') && $this->input('branding_domain') === '') {
            $this->merge(['branding_domain' => null]);
        }
    }

    public function rules(): array
    {
        $vendorId = $this->user()?->vendor_id;

        $rules = [
            'primary_color' => ['sometimes', 'nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'secondary_color' => ['sometimes', 'nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'theme_mode' => ['sometimes', 'nullable', 'string', 'in:light,dark'],
            'store_theme' => [
                'sometimes',
                'nullable',
                'string',
                'max:50',
                static function (string $attribute, mixed $value, \Closure $fail): void {
                    $themeId = StoreThemes::normalize((string) $value);
                    if ($themeId === '' || $themeId === 'default' || $themeId === 'uomo') {
                        return;
                    }

                    if (preg_match('/^uomo-home-\d+$/', $themeId) === 1) {
                        return;
                    }

                    if (! in_array($themeId, StoreThemes::ids(), true)) {
                        $fail('The selected storefront theme is invalid.');
                    }
                },
            ],
            'logo' => ['sometimes', 'nullable', 'image', 'mimes:jpeg,jpg,png,webp', 'max:2048'],
            'remove_logo' => ['sometimes', 'boolean'],
            'default_order_status' => ['sometimes', 'string', Rule::in(OrderFulfillmentStatus::values())],
        ];

        if (config('branding.custom_domain_enabled')) {
            $rules['branding_domain'] = [
                'sometimes',
                'nullable',
                'string',
                'max:253',
                Rule::unique('vendors', 'branding_domain')->ignore($vendorId, 'id'),
            ];
        }

        return $rules;
    }
}
