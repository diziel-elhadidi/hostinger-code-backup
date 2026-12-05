<?php

namespace App\Http\Requests\Vehicle;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreVehicleTypeRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $user = $this->user();

        return (bool) ($user?->isSuperAdmin());
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $nameUnique = Rule::unique('vehicle_types', 'name')->whereNull('organization_id');
        $nameArUnique = Rule::unique('vehicle_types', 'name_ar')->whereNull('organization_id');

        return [
            'name' => ['required', 'string', 'max:100', $nameUnique],
            'name_ar' => ['required', 'string', 'max:100', $nameArUnique],
            'status' => ['nullable', 'string', Rule::in(['active', 'inactive'])],
            'order' => ['nullable', 'integer', 'min:0'],
        ];
    }
}
