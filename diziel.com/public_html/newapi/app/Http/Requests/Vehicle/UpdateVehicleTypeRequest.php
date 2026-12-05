<?php

namespace App\Http\Requests\Vehicle;

use App\Models\VehicleType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateVehicleTypeRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return (bool) $this->user()?->isSuperAdmin();
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $vehicleType = $this->route('vehicleType');
        $orgId = $vehicleType instanceof VehicleType ? $vehicleType->organization_id : null;

        $nameUnique = Rule::unique('vehicle_types', 'name')->ignore($vehicleType);
        $nameArUnique = Rule::unique('vehicle_types', 'name_ar')->ignore($vehicleType);
        if ($orgId !== null) {
            $nameUnique = $nameUnique->where('organization_id', $orgId);
            $nameArUnique = $nameArUnique->where('organization_id', $orgId);
        } else {
            $nameUnique = $nameUnique->whereNull('organization_id');
            $nameArUnique = $nameArUnique->whereNull('organization_id');
        }

        return [
            'name' => ['sometimes', 'required', 'string', 'max:100', $nameUnique],
            'name_ar' => ['sometimes', 'required', 'string', 'max:100', $nameArUnique],
            'status' => ['sometimes', 'required', 'string', Rule::in(['active', 'inactive'])],
            'order' => ['sometimes', 'nullable', 'integer', 'min:0'],
        ];
    }
}
