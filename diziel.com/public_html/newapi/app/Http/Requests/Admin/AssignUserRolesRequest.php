<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\Concerns\AuthorizesOrganizationAdmin;
use App\Models\Role;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class AssignUserRolesRequest extends FormRequest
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
        return [
            'role_ids' => ['required', 'array'],
            'role_ids.*' => ['integer', 'exists:roles,id'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $target = $this->route('user');
            $ids = $this->input('role_ids', []);
            if (! is_array($ids) || $ids === []) {
                return;
            }

            $expectedOrg = $target->organization_id;
            $validCount = Role::whereIn('id', $ids)
                ->where(function ($q) use ($expectedOrg) {
                    if ($expectedOrg) {
                        $q->where('organization_id', $expectedOrg);
                    } else {
                        $q->whereNull('organization_id');
                    }
                })
                ->count();

            if ($validCount !== count($ids)) {
                $validator->errors()->add(
                    'role_ids',
                    trans('validation.exists', ['attribute' => trans('messages.role')])
                );
            }
        });
    }

    /**
     * Get custom messages for validator errors.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'role_ids.required' => trans('validation.required', ['attribute' => trans('messages.role_ids')]),
            'role_ids.array' => trans('validation.array', ['attribute' => trans('messages.role_ids')]),
            'role_ids.*.exists' => trans('validation.exists', ['attribute' => trans('messages.role')]),
        ];
    }
}
