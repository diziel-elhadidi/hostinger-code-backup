<?php

namespace App\Http\Requests\User;

use App\Support\PermissionCatalog;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreUserRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Backwards compatible: accepts either a single `role_id` (legacy) or
     * an array of `role_ids` (new multi-role payload). Direct user
     * permissions are optional and validated against the catalogue.
     */
    public function rules(): array
    {
        $vendorId = $this->user()->vendor_id;
        $vendorPermissionKeys = PermissionCatalog::vendorKeys();

        return [
            'name'  => ['required', 'string', 'max:255'],
            'email' => [
                'required',
                'email',
                Rule::unique('users', 'email')->where('vendor_id', $vendorId)->whereNull('deleted_at'),
            ],
            'password' => ['required', 'string', 'min:8'],

            'role_id'    => ['required_without:role_ids', 'string', Rule::exists('roles', 'id')->where('vendor_id', $vendorId)],
            'role_ids'   => ['sometimes', 'array', 'min:1'],
            'role_ids.*' => ['string', Rule::exists('roles', 'id')->where('vendor_id', $vendorId)],

            'direct_permissions'   => ['sometimes', 'array'],
            'direct_permissions.*' => ['string', Rule::in($vendorPermissionKeys)],

            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<int, string>
     */
    public function roleIds(): array
    {
        if ($this->has('role_ids')) {
            return array_values(array_filter((array) $this->input('role_ids', []), fn ($v) => is_string($v) && $v !== ''));
        }

        $single = $this->input('role_id');

        return is_string($single) && $single !== '' ? [$single] : [];
    }

    /**
     * @return array<int, string>
     */
    public function directPermissionKeys(): array
    {
        return array_values(array_filter((array) $this->input('direct_permissions', []), fn ($v) => is_string($v) && $v !== ''));
    }
}
