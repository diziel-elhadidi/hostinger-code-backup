<?php

namespace App\Http\Requests\Admin;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class IndexOrganizationAdminsRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->hasAdminAccess() ?? false;
    }

    /**
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'organization_id' => [
                Rule::prohibitedIf(fn () => $this->user()?->isOrganizationStaff()),
                'nullable',
                'integer',
                'exists:organizations,id',
                Rule::requiredIf(fn () => $this->user()?->isSuperAdmin()),
            ],
            'status' => ['sometimes', 'string', Rule::in(['active', 'blocked', 'all'])],
            'search' => ['sometimes', 'nullable', 'string', 'max:255'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ];
    }
}
