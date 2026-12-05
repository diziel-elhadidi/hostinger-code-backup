<?php

namespace App\Http\Requests\User;

use App\Support\PermissionCatalog;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateUserRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;
        $userId   = $this->route('user');
        $vendorPermissionKeys = PermissionCatalog::vendorKeys();

        return [
            'name'  => ['sometimes', 'string', 'max:255'],
            'email' => [
                'sometimes',
                'email',
                Rule::unique('users', 'email')
                    ->where('vendor_id', $vendorId)
                    ->whereNull('deleted_at')
                    ->ignore($userId),
            ],
            'password'  => ['sometimes', 'nullable', 'string', 'min:8'],

            'role_id'    => ['sometimes', 'string', Rule::exists('roles', 'id')->where('vendor_id', $vendorId)],
            'role_ids'   => ['sometimes', 'array'],
            'role_ids.*' => ['string', Rule::exists('roles', 'id')->where('vendor_id', $vendorId)],

            'direct_permissions'   => ['sometimes', 'array'],
            'direct_permissions.*' => ['string', Rule::in($vendorPermissionKeys)],

            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * Returns the canonical role IDs requested by the payload, or null if
     * the field was not present (callers should leave roles untouched).
     *
     * @return array<int, string>|null
     */
    public function roleIds(): ?array
    {
        if ($this->has('role_ids')) {
            return array_values(array_filter((array) $this->input('role_ids', []), fn ($v) => is_string($v) && $v !== ''));
        }

        if ($this->has('role_id')) {
            $single = $this->input('role_id');
            return is_string($single) && $single !== '' ? [$single] : [];
        }

        return null;
    }

    /**
     * @return array<int, string>|null
     */
    public function directPermissionKeys(): ?array
    {
        if (! $this->has('direct_permissions')) {
            return null;
        }

        return array_values(array_filter((array) $this->input('direct_permissions', []), fn ($v) => is_string($v) && $v !== ''));
    }
}
