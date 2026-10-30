<?php

namespace App\Http\Requests\Menu;

use App\Models\VendorMenu;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateMenuRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;
        $menuId   = VendorMenu::where('vendor_id', $vendorId)->value('id');

        return [
            'slug' => [
                'sometimes', 'string', 'max:120', 'regex:/^[a-z0-9][a-z0-9\-]*$/',
                Rule::unique('vendor_menus', 'slug')->ignore($menuId),
            ],
            'name'             => ['sometimes', 'nullable', 'string', 'max:255'],
            'primary_color'    => ['sometimes', 'string', 'max:9'],
            'background_color' => ['sometimes', 'string', 'max:9'],
            'text_color'       => ['sometimes', 'string', 'max:9'],
            'theme_id'         => ['sometimes', 'integer', 'min:1', 'max:50'],
            'phones'           => ['sometimes', 'array', 'max:10'],
            'phones.*'         => ['string', 'max:40'],
            'address'          => ['sometimes', 'nullable', 'string', 'max:255'],
            'description'      => ['sometimes', 'nullable', 'string', 'max:2000'],
            'instagram_url'    => ['sometimes', 'nullable', 'string', 'max:255'],
            'whatsapp_number'  => ['sometimes', 'nullable', 'string', 'max:40'],
            'facebook_url'     => ['sometimes', 'nullable', 'string', 'max:255'],
            'snapchat_url'     => ['sometimes', 'nullable', 'string', 'max:255'],
            'website_url'      => ['sometimes', 'nullable', 'string', 'max:255'],
            'show_prices'      => ['sometimes', 'boolean'],
            'currency'         => ['sometimes', 'string', 'max:8'],
            'is_active'        => ['sometimes', 'boolean'],
        ];
    }

    public function messages(): array
    {
        return [
            'slug.regex'  => 'The slug may only contain lowercase letters, numbers and dashes.',
            'slug.unique' => 'This menu link is already taken. Choose another.',
        ];
    }
}
