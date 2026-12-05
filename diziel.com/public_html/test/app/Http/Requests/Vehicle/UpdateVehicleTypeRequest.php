<?php

namespace App\Http\Requests\Vehicle;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateVehicleTypeRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        // Only SuperAdmin can update vehicle types
        return $this->user()?->isSuperAdmin() ?? false;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $vehicleType = $this->route('vehicleType');

        return [
            'name' => ['sometimes', 'required', 'string', 'max:100', Rule::unique('vehicle_types', 'name')->ignore($vehicleType)],
            'name_ar' => ['sometimes', 'required', 'string', 'max:100', Rule::unique('vehicle_types', 'name_ar')->ignore($vehicleType)],
            'status' => ['sometimes', 'required', 'string', Rule::in(['active', 'inactive'])],
            'order' => ['sometimes', 'nullable', 'integer', 'min:0'],
        ];
    }
}
