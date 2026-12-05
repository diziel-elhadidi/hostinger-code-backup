<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\Concerns\AuthorizesOrganizationAdmin;
use App\Models\Role;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class UpdateRoleRequest extends FormRequest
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
        $orgId = $role->organization_id;

        return [
            'name' => [
                'sometimes', 'required', 'string', 'max:255',
                Rule::unique('roles', 'name')
                    ->ignore($role->id)
                    ->where(function ($q) use ($orgId) {
                        if ($orgId === null) {
                            $q->whereNull('organization_id');
                        } else {
                            $q->where('organization_id', $orgId);
                        }
                    }),
            ],
            'slug' => [
                'sometimes', 'nullable', 'string', 'max:255',
                Rule::unique('roles', 'slug')
                    ->ignore($role->id)
                    ->where(function ($q) use ($orgId) {
                        if ($orgId === null) {
                            $q->whereNull('organization_id');
                        } else {
                            $q->where('organization_id', $orgId);
                        }
                    }),
            ],
            'description' => ['sometimes', 'nullable', 'string', 'max:1000'],
            'is_active' => ['sometimes', 'nullable', 'boolean'],
        ];
    }

    /**
     * Prepare the data for validation.
     */
    protected function prepareForValidation(): void
    {
        if ($this->has('name') && ! $this->has('slug')) {
            $this->merge([
                'slug' => Str::slug($this->input('name')),
            ]);
        }
    }

    /**
     * Get custom messages for validator errors.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'name.required' => trans('validation.required', ['attribute' => trans('messages.role_name')]),
            'name.unique' => trans('validation.unique', ['attribute' => trans('messages.role_name')]),
            'slug.unique' => trans('validation.unique', ['attribute' => trans('messages.role_slug')]),
        ];
    }
}
