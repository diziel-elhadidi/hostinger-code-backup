<?php

namespace App\Http\Requests\Role;

use App\Support\PermissionCatalog;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreRoleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->hasPermission('roles.manage') ?? false;
    }

    public function rules(): array
    {
        $vendorId = $this->user()?->vendor_id;
        $vendorPermissionKeys = PermissionCatalog::vendorKeys();

        return [
            'name' => [
                'required', 'string', 'max:64',
                'not_in:Owner,Super Admin,SuperAdmin',
                Rule::unique('roles', 'name')
                    ->where(fn ($q) => $q->where('vendor_id', $vendorId))
                    ->whereNull('deleted_at'),
            ],
            'description'   => ['sometimes', 'nullable', 'string', 'max:500'],
            'permissions'   => ['present', 'array'],
            'permissions.*' => ['string', Rule::in($vendorPermissionKeys)],
        ];
    }

    public function messages(): array
    {
        return [
            'name.not_in'   => 'This role name is reserved.',
            'name.unique'   => 'A role with this name already exists.',
            'permissions.*' => 'One or more selected permissions are invalid.',
        ];
    }

    /**
     * @return array<int, string>
     */
    public function permissionKeys(): array
    {
        return array_values(array_filter((array) $this->input('permissions', []), fn ($v) => is_string($v) && $v !== ''));
    }
}
