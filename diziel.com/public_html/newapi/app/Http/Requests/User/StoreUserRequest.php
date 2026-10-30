<?php

namespace App\Http\Requests\User;

use App\Enums\UserType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreUserRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->user()?->hasAdminAccess() ?? false;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
            'type' => ['required', Rule::enum(UserType::class)],
            'phone' => [
                Rule::requiredIf(fn () => $this->input('type') === UserType::Admin->value),
                'nullable',
                'string',
                'max:20',
                Rule::unique('users', 'phone')->where('type', $this->input('type')),
            ],
            'photo' => ['nullable', 'image', 'mimes:jpeg,jpg,png,gif,webp', 'max:5120'], // 5MB max
            'date_of_birth' => ['nullable', 'date', 'before:today'],
            'gender' => ['nullable', 'in:male,female,other'],
            'address' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:255'],
            'state' => ['nullable', 'string', 'max:255'],
            'postal_code' => ['nullable', 'string', 'max:20'],
            'country' => ['nullable', 'string', 'max:50'],
            'role_ids' => ['nullable', 'array'],
            'role_ids.*' => ['integer', 'exists:roles,id'],
            'organization_id' => [
                Rule::prohibitedIf(fn () => $this->user()?->isOrganizationStaff()),
                'nullable',
                'integer',
                'exists:organizations,id',
                Rule::requiredIf(function () {
                    if (! $this->user()?->isSuperAdmin()) {
                        return false;
                    }
                    $type = $this->input('type');

                    return in_array($type, [UserType::Admin->value, UserType::TenantAdmin->value], true);
                }),
            ],
        ];
    }
}
