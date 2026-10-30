<?php

namespace App\Http\Requests\Vehicle;

use App\Enums\Vehicle\PartType;
use App\Enums\Vehicle\Status;
use App\Models\Driver;
use App\Models\Vehicle;
use App\Traits\AuthorizesDriverAccess;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Form request for updating a vehicle.
 *
 * Allows drivers to update their own vehicles or super admins to update any vehicle.
 */
class UpdateVehicleRequest extends FormRequest
{
    use AuthorizesDriverAccess;

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $vehicle = $this->route('vehicle');

        if (! $vehicle instanceof Vehicle) {
            return false;
        }

        $user = $this->user();

        // Check access to current vehicle's driver
        if (! $this->canAccessDriver($vehicle->driver)) {
            return false;
        }

        // If driver_id is being changed, verify new driver (SuperAdmin: any; TenantAdmin: same org only)
        $newDriverId = $this->input('driver_id');
        if ($newDriverId && (int) $newDriverId !== (int) $vehicle->driver_id) {
            $newDriver = Driver::find($newDriverId);
            if (! $newDriver) {
                return false;
            }
            if ($user->isSuperAdmin()) {
                // ok
            } elseif ($user->isOrganizationStaff()
                && $newDriver->organization_id
                && (int) $newDriver->organization_id === (int) $user->organization_id) {
                // ok
            } else {
                return false;
            }
        }

        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $vehicle = $this->route('vehicle');

        return [
            'driver_id' => [
                'nullable',
                'integer',
                'exists:drivers,id',
                function ($attribute, $value, $fail) {
                    $user = $this->user();
                    if (! $value || ! $user) {
                        return;
                    }
                    if ($user->isSuperAdmin()) {
                        return;
                    }
                    if ($user->isOrganizationStaff()) {
                        $newDriver = Driver::find($value);
                        if ($newDriver && $newDriver->organization_id
                            && (int) $newDriver->organization_id === (int) $user->organization_id) {
                            return;
                        }
                    }
                    $fail(trans('validation.only_superadmin_can_change_driver'));
                },
            ],
            'make' => ['sometimes', 'required', 'string', 'max:100'],
            'model' => ['sometimes', 'required', 'string', 'max:100'],
            'year' => ['sometimes', 'required', 'integer', 'min:1900', 'max:'.(date('Y') + 1)],
            'color' => ['nullable', 'string', 'max:50'],
            'license_plate' => [
                'sometimes',
                'required',
                'string',
                'max:20',
                Rule::unique('vehicles', 'license_plate')->ignore($vehicle->id),
            ],
            'vin' => [
                'nullable',
                'string',
                'size:17',
                Rule::unique('vehicles', 'vin')->ignore($vehicle->id),
            ],
            'chassis_number' => ['sometimes', 'required', 'string', 'max:50'],
            'engine_number' => ['sometimes', 'required', 'string', 'max:50'],
            'vehicle_type_id' => ['sometimes', 'required', 'integer', Rule::exists('vehicle_types', 'id')->where('status', 'active')],
            'part_type' => ['sometimes', 'required', 'string', 'in:'.implode(',', array_column(PartType::cases(), 'value'))],
            'head_id' => [
                'nullable',
                'integer',
                'exists:vehicles,id',
                function ($attribute, $value, $fail) use ($vehicle) {
                    if ($value) {
                        $head = Vehicle::find($value);
                        if ($head && $head->part_type !== PartType::Head->value) {
                            $fail(trans('validation.vehicle_head_must_be_head_type'));
                        }
                        // Get the driver_id (either new from request or current vehicle driver_id)
                        $driverId = $this->input('driver_id', $vehicle->driver_id);
                        // Check if head belongs to same driver
                        if ($head && $head->driver_id !== (int) $driverId) {
                            $fail(trans('validation.vehicle_head_must_same_driver'));
                        }
                        // Cannot set head_id to itself
                        if ($value == $vehicle->id) {
                            $fail(trans('validation.vehicle_cannot_be_own_head'));
                        }
                    }
                },
            ],
            'fuel_type' => ['nullable', 'string', 'max:50'],
            'transmission' => ['nullable', 'string', 'in:automatic,manual,cvt'],
            'doors' => ['nullable', 'integer', 'min:2', 'max:10'],
            'seats' => ['nullable', 'integer', 'min:1', 'max:50'],
            'number_of_axles' => ['sometimes', 'required', 'integer', 'min:2', 'max:10'],
            'max_load' => ['sometimes', 'required', 'numeric', 'min:0', 'max:999999.99'],
            'length' => ['sometimes', 'required', 'numeric', 'min:0', 'max:9999.99'],
            'is_primary' => ['nullable', 'boolean'],
            'status' => ['nullable', 'string', 'in:'.implode(',', array_column(Status::cases(), 'value'))],
            'registration_number' => ['nullable', 'string', 'max:50'],
            'registration_expiry' => ['nullable', 'date', 'after:today'],
            'registration_state' => ['nullable', 'string', 'max:50'],
            'insurance_provider' => ['nullable', 'string', 'max:100'],
            'insurance_policy_number' => ['nullable', 'string', 'max:50'],
            'insurance_expiry' => ['nullable', 'date', 'after:today'],
            'inspection_date' => ['nullable', 'date'],
            'inspection_expiry' => ['nullable', 'date', 'after:today'],
            'inspection_certificate' => ['nullable', 'string', 'max:255'],
            'mileage' => ['nullable', 'integer', 'min:0'],
            'condition_rating' => ['nullable', 'numeric', 'min:0', 'max:5'],
            'last_maintenance_date' => ['nullable', 'date'],
            'next_maintenance_due' => [
                'nullable',
                'date',
                'after:today',
                function ($attribute, $value, $fail) {
                    $lastMaintenanceDate = $this->input('last_maintenance_date');
                    if ($lastMaintenanceDate && $value && strtotime($value) < strtotime($lastMaintenanceDate)) {
                        $fail(trans('validation.next_maintenance_due_after_last_maintenance'));
                    }
                },
            ],
            'photos' => ['nullable', 'array'],
            'photos.license_front' => ['sometimes', 'required', 'string', 'url'],
            'photos.license_back' => ['sometimes', 'required', 'string', 'url'],
            'photos.four_sides' => ['nullable', 'array'],
            'photos.four_sides.*' => ['nullable', 'string', 'url'],
            'photos.*' => ['nullable', 'string', 'url'],
            'features' => ['nullable', 'array'],
            'notes' => ['nullable', 'string'],
            'head' => ['nullable', 'array'],
            'head.model' => ['sometimes', 'required', 'string', 'max:100'],
            'head.year' => ['sometimes', 'required', 'integer', 'min:1900', 'max:' . (date('Y') + 1)],
            'head.license_plate' => ['sometimes', 'required', 'string', 'max:20'],
            'head.chassis_number' => ['sometimes', 'required', 'string', 'max:50'],
            'head.engine_number' => ['sometimes', 'required', 'string', 'max:50'],
            'head.number_of_axles' => ['sometimes', 'required', 'integer', 'min:2', 'max:10'],
            'head.max_load' => ['sometimes', 'required', 'numeric', 'min:0', 'max:999999.99'],
            'head.length' => ['sometimes', 'required', 'numeric', 'min:0', 'max:9999.99'],
            'trailer' => ['nullable', 'array'],
            'trailer.model' => ['sometimes', 'required', 'string', 'max:100'],
            'trailer.year' => ['sometimes', 'required', 'integer', 'min:1900', 'max:' . (date('Y') + 1)],
            'trailer.license_plate' => ['sometimes', 'required', 'string', 'max:20'],
            'trailer.chassis_number' => ['sometimes', 'required', 'string', 'max:50'],
            'trailer.number_of_axles' => ['sometimes', 'required', 'integer', 'min:2', 'max:10'],
            'trailer.max_load' => ['sometimes', 'required', 'numeric', 'min:0', 'max:999999.99'],
            'trailer.length' => ['sometimes', 'required', 'numeric', 'min:0', 'max:9999.99'],
        ];

        // Additional validation based on part_type
        $partType = $this->input('part_type', $vehicle->part_type->value);

        if ($partType === PartType::Head->value) {
            // Head requires engine_number, chassis_number, number_of_axles, max_load, length
            if ($this->has('engine_number')) {
                $rules['engine_number'] = ['required', 'string', 'max:50'];
            }
            if ($this->has('chassis_number')) {
                $rules['chassis_number'] = ['required', 'string', 'max:50'];
            }
            if ($this->has('number_of_axles')) {
                $rules['number_of_axles'] = ['required', 'integer', 'min:2', 'max:10'];
            }
            if ($this->has('max_load')) {
                $rules['max_load'] = ['required', 'numeric', 'min:0', 'max:999999.99'];
            }
            if ($this->has('length')) {
                $rules['length'] = ['required', 'numeric', 'min:0', 'max:9999.99'];
            }
            // Head cannot have head_id
            if ($this->has('head_id')) {
                $rules['head_id'] = ['prohibited'];
            }
        } elseif ($partType === PartType::Trailer->value) {
            // Trailer requires chassis_number, number_of_axles, max_load, length, head_id
            // Trailer does NOT have engine_number
            if ($this->has('chassis_number')) {
                $rules['chassis_number'] = ['required', 'string', 'max:50'];
            }
            if ($this->has('number_of_axles')) {
                $rules['number_of_axles'] = ['required', 'integer', 'min:2', 'max:10'];
            }
            if ($this->has('max_load')) {
                $rules['max_load'] = ['required', 'numeric', 'min:0', 'max:999999.99'];
            }
            if ($this->has('length')) {
                $rules['length'] = ['required', 'numeric', 'min:0', 'max:9999.99'];
            }
            if ($this->has('head_id')) {
                $rules['head_id'] = [
                    'required',
                    'integer',
                    'exists:vehicles,id',
                    function ($attribute, $value, $fail) use ($vehicle) {
                        if ($value) {
                            $head = Vehicle::find($value);
                            if (! $head || $head->part_type !== PartType::Head->value) {
                                $fail(trans('validation.vehicle_head_must_be_head_type'));
                            }
                            // Get the driver_id (either new from request or current vehicle driver_id)
                            $driverId = $this->input('driver_id', $vehicle->driver_id);
                            // Check if head belongs to same driver
                            if ($head && $head->driver_id !== (int) $driverId) {
                                $fail(trans('validation.vehicle_head_must_same_driver'));
                            }
                            // Cannot set head_id to itself
                            if ($value == $vehicle->id) {
                                $fail(trans('validation.vehicle_cannot_be_own_head'));
                            }
                        }
                    },
                ];
            }
            // Trailers cannot have engine_number
            if ($this->has('engine_number')) {
                $rules['engine_number'] = ['prohibited'];
            }
        }

        return $rules;
    }
}
