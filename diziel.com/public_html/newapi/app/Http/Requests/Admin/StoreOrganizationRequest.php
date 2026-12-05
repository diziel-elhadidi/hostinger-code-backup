<?php

namespace App\Http\Requests\Admin;

use App\Enums\OrganizationType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreOrganizationRequest extends FormRequest
{
    private const FILE_RULE = ['image', 'mimes:jpeg,jpg,png,pdf', 'max:5120'];

    public function authorize(): bool
    {
        return $this->user()?->isSuperAdmin() ?? false;
    }

    /**
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $rules = [
            'name' => ['required', 'string', 'max:255'],
            'phone' => ['required', 'string', 'regex:/^[0-9+\-\s()]+$/', 'min:10', 'max:20', 'unique:organizations,phone'],
            'email' => ['nullable', 'email', 'max:255'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'id_card_image' => array_merge(['nullable'], self::FILE_RULE),
            'utility_receipt' => array_merge(['nullable'], self::FILE_RULE),
            'commercial_register' => array_merge(['nullable'], self::FILE_RULE),
            'tax_card' => array_merge(['nullable'], self::FILE_RULE),
            'address' => ['nullable', 'string', 'max:500'],
            'governorate_id' => ['nullable', 'integer', 'exists:governorates,id'],
            'type' => ['required', 'string', Rule::in(array_map(fn ($c) => $c->value, OrganizationType::cases()))],
            'status' => ['nullable', 'string', Rule::in(['active', 'inactive'])],
        ];

        $requiredFiles = OrganizationType::requiredFilesFor($this->input('type'));
        foreach ($requiredFiles as $field) {
            $rules[$field] = array_merge(['required'], self::FILE_RULE);
        }

        return $rules;
    }

}
