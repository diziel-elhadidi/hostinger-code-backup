<?php

namespace App\Http\Requests\Admin;

use App\Enums\OrganizationType;
use App\Models\Organization;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateOrganizationRequest extends FormRequest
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
        $organization = $this->route('organization');
        $organizationId = $organization instanceof Organization ? $organization->id : $organization;

        $rules = [
            'name' => ['sometimes', 'string', 'max:255'],
            'phone' => ['sometimes', 'string', 'regex:/^[0-9+\-\s()]+$/', 'min:10', 'max:20', Rule::unique('organizations', 'phone')->ignore($organizationId)],
            'email' => ['nullable', 'email', 'max:255'],
            'password' => ['nullable', 'string', 'min:8', 'confirmed'],
            'id_card_image' => array_merge(['nullable'], self::FILE_RULE),
            'utility_receipt' => array_merge(['nullable'], self::FILE_RULE),
            'commercial_register' => array_merge(['nullable'], self::FILE_RULE),
            'tax_card' => array_merge(['nullable'], self::FILE_RULE),
            'address' => ['nullable', 'string', 'max:500'],
            'governorate_id' => ['nullable', 'integer', 'exists:governorates,id'],
            'type' => ['sometimes', 'string', Rule::in(array_map(fn ($c) => $c->value, OrganizationType::cases()))],
            'status' => ['nullable', 'string', Rule::in(['active', 'inactive'])],
        ];

        $type = $this->input('type');
        $effectiveType = $type ?? ($organization instanceof Organization ? $organization->type?->value : null);
        $requiredFiles = OrganizationType::requiredFilesFor($effectiveType);

        foreach ($requiredFiles as $field) {
            $rules[$field][] = Rule::requiredIf(
                fn () => ! $organization instanceof Organization || empty($organization->getAttribute($field))
            );
        }

        return $rules;
    }
}
