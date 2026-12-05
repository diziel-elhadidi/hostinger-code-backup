<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\Concerns\AuthorizesOrganizationAdmin;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AssignRoleToUserRequest extends FormRequest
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
        $target = $this->route('user');

        return [
            'role_id' => [
                'required',
                'integer',
                Rule::exists('roles', 'id')->where(function ($q) use ($target) {
                    if ($target->organization_id) {
                        $q->where('organization_id', $target->organization_id);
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
            'role_id.required' => trans('validation.required', ['attribute' => trans('messages.role')]),
            'role_id.exists' => trans('validation.exists', ['attribute' => trans('messages.role')]),
        ];
    }
}
