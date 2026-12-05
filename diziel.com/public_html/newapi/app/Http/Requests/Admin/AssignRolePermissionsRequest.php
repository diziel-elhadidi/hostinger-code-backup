<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\Concerns\AuthorizesOrganizationAdmin;
use App\Models\Role;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AssignRolePermissionsRequest extends FormRequest
{
    use AuthorizesOrganizationAdmin;

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return $this->authorizeTenantOrSuperAdmin();
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $role = $this->route('role');
        $role = $role instanceof Role ? $role : Role::findOrFail($role);

        return [
            'permission_ids' => ['required', 'array'],
            'permission_ids.*' => [
                'integer',
                Rule::exists('permissions', 'id')->where(function ($q) use ($role) {
                    if ($role->organization_id) {
                        $q->where('organization_id', $role->organization_id);
                    } else {
                        $q->whereNull('organization_id');
                    }
                }),
            ],
        ];
    }

    /**
     * Get custom messages for validator errors.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'permission_ids.required' => trans('validation.required', ['attribute' => trans('messages.permission_ids')]),
            'permission_ids.array' => trans('validation.array', ['attribute' => trans('messages.permission_ids')]),
            'permission_ids.*.exists' => trans('validation.exists', ['attribute' => trans('messages.permission')]),
        ];
    }
}
