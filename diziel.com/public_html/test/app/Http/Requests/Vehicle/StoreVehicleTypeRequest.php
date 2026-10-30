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
        // Only SuperAdmin can create vehicle types
        return $this->user()?->isSuperAdmin() ?? false;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:100', 'unique:vehicle_types,name'],
            'name_ar' => ['required', 'string', 'max:100', 'unique:vehicle_types,name_ar'],
            'status' => ['nullable', 'string', Rule::in(['active', 'inactive'])],
            'order' => ['nullable', 'integer', 'min:0'],
        ];
    }
}
