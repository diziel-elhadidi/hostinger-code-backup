<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\Concerns\AuthorizesOrganizationAdmin;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class StorePermissionRequest extends FormRequest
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
        $orgId = $this->targetOrganizationId();

        return [
            'name' => ['required', 'string', 'max:255'],
            'slug' => [
                'nullable', 'string', 'max:255',
                Rule::unique('permissions', 'slug')->where(function ($q) use ($orgId) {
                    if ($orgId === null) {
                        $q->whereNull('organization_id');
                    } else {
                        $q->where('organization_id', $orgId);
                    }
                }),
            ],
            'group' => ['nullable', 'string', 'max:100'],
            'description' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * @return int|null Platform template when null; otherwise owning organization.
     */
    public function targetOrganizationId(): ?int
    {
        if ($this->user()?->isOrganizationStaff()) {
            return $this->user()->organization_id;
        }

        $v = $this->input('organization_id');

        return $v !== null && $v !== '' ? (int) $v : null;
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
            'name.required' => trans('validation.required', ['attribute' => trans('messages.permission_name')]),
            'slug.unique' => trans('validation.unique', ['attribute' => trans('messages.permission_slug')]),
        ];
    }
}
