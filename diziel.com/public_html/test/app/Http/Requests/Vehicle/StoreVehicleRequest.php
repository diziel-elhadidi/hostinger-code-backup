<?php

namespace App\Http\Requests\Vehicle;

use App\Enums\Vehicle\PartType;
use App\Enums\Vehicle\Status;
use App\Enums\Vehicle\VerificationStatus;
use App\Models\Driver;
use App\Models\Vehicle;
use App\Traits\AuthorizesDriverAccess;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Form request for creating a new vehicle.
 *
 * Allows drivers to create their own vehicles or super admins to create for any driver.
 * Supports creating a single vehicle (old format) or head+trailer together (new format).
 */
class StoreVehicleRequest extends FormRequest
{
    use AuthorizesDriverAccess;

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $user = $this->user();

        // If user is not authenticated, deny access
        if (! $user) {
            return false;
        }

        // SuperAdmins can always create vehicles for any driver
        if ($user->isSuperAdmin()) {
            return true;
        }

        // Check if creating head+trailer or single vehicle
        // For head+trailer format, driver_id should be at root level (vehicle level)
        // For single vehicle format, driver_id is at root level
        $driverId = $this->input('driver_id');
        
        // Fallback to nested driver_id only if root level doesn't exist (backward compatibility)
        if (! $driverId && ($this->has('head') || $this->has('trailer'))) {
            $driverId = $this->input('head.driver_id') ?? $this->input('trailer.driver_id');
        }

        // If user is Driver, check if they're creating a vehicle for themselves
        if ($user->isDriver()) {
            if (! $driverId) {
                return false;
            }
            // get driver by id with user
            $driver = Driver::with('user')->find($driverId);
            // if user is not the user of the driver, return false
            if (! $driver || $driver->user_id !== $user->id) {
                return false;
            }
            if (! $driver || ! $this->canAccessDriver($driver)) {
                return false;
            }

            return true;
        }

        // If driver_id is not provided, we can't authorize yet (validation will catch this)
        if (! $driverId) {
            return false;
        }

        $driver = Driver::find($driverId);

        // If driver doesn't exist, we can't authorize (validation will catch this)
        if (! $driver) {
            return false;
        }

        // Check if driver is creating vehicle for themselves
        return $this->canAccessDriver($driver);
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, \Illuminate\Contracts\Validation\ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        // Check if request contains head and trailer (new format)
        $hasHead = $this->has('head');
        $hasTrailer = $this->has('trailer');

        if ($hasHead && $hasTrailer) {
            // New format: creating head + trailer together
            return $this->getHeadTrailerRules();
        } elseif ($hasHead || $hasTrailer) {
            // Only one of them provided - invalid
            return [
                'head' => ['required_without:trailer', 'array'],
                'trailer' => ['required_without:head', 'array'],
            ];
        } else {
            // Old format: single vehicle creation
            return $this->getSingleVehicleRules();
        }
    }

    /**
     * Get validation rules for single vehicle (old format).
     */
    protected function getSingleVehicleRules(): array
    {
        $partType = $this->input('part_type', PartType::Regular->value);
        $rules = [
            'driver_id' => ['nullable', 'integer', 'exists:drivers,id'],
            'make' => ['nullable', 'string', 'max:100'],
            'model' => ['nullable', 'string', 'max:100'],
            'year' => ['nullable', 'integer', 'min:1900', 'max:'.(date('Y') + 1)],
            'color' => ['nullable', 'string', 'max:50'],
            'license_plate' => ['nullable', 'string', 'max:20', 'unique:vehicles,license_plate'],
            'vin' => ['nullable', 'string', 'size:17', 'unique:vehicles,vin'],
            'chassis_number' => ['nullable', 'string', 'max:50'],
            'engine_number' => ['nullable', 'string', 'max:50'],
            'vehicle_type_id' => ['nullable', 'integer', Rule::exists('vehicle_types', 'id')->where('status', 'active')],
            'part_type' => ['nullable', 'string', 'in:'.implode(',', array_column(PartType::cases(), 'value'))],
            'head_id' => [
                'nullable',
                'integer',
                'exists:vehicles,id',
                function ($attribute, $value, $fail) {
                    if ($value) {
                        $head = Vehicle::find($value);
                        if ($head && $head->part_type !== PartType::Head->value) {
                            $fail(trans('validation.vehicle_head_must_be_head_type'));
                        }
                    }
                },
            ],
            'fuel_type' => ['nullable', 'string', 'max:50'],
            'transmission' => ['nullable', 'string', 'in:automatic,manual,cvt'],
            'doors' => ['nullable', 'integer', 'min:2', 'max:10'],
            'seats' => ['nullable', 'integer', 'min:1', 'max:50'],
            'number_of_axles' => ['nullable', 'integer', 'min:2', 'max:10'],
            'max_load' => ['nullable', 'numeric', 'min:0', 'max:999999.99'],
            'length' => ['nullable', 'numeric', 'min:0', 'max:9999.99'],
            'is_primary' => ['nullable', 'boolean'],
            'status' => ['nullable', 'string', 'in:'.implode(',', array_column(Status::cases(), 'value'))],
            'verification_status' => ['nullable', 'string', 'in:'.implode(',', array_column(VerificationStatus::cases(), 'value'))],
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
            'photos.license_front' => ['nullable', 'file', 'image', 'max:10240'],
            'photos.license_back' => ['nullable', 'file', 'image', 'max:10240'],
            'photos.four_sides' => ['nullable', 'array'],
            'photos.four_sides.*' => ['nullable', 'file', 'image', 'max:10240'],
            'photos.*' => ['nullable', 'file', 'image', 'max:10240'],
            'features' => ['nullable', 'array'],
            'notes' => ['nullable', 'string'],
        ];

        // Additional validation based on part_type
        if ($partType === PartType::Head->value) {
            // Head requires engine_number, chassis_number, number_of_axles, max_load, length
            $rules['engine_number'] = ['nullable', 'string', 'max:50'];
            $rules['chassis_number'] = ['nullable', 'string', 'max:50'];
            $rules['number_of_axles'] = ['nullable', 'integer', 'min:2', 'max:10'];
            $rules['max_load'] = ['nullable', 'numeric', 'min:0', 'max:999999.99'];
            $rules['length'] = ['nullable', 'numeric', 'min:0', 'max:9999.99'];
            $rules['photos.license_front'] = ['nullable', 'file', 'image', 'max:10240'];
            $rules['photos.license_back'] = ['nullable', 'file', 'image', 'max:10240'];
            $rules['head_id'] = ['prohibited']; // Head cannot have head_id
        } elseif ($partType === PartType::Trailer->value) {
            // Trailer requires chassis_number, number_of_axles, max_load, length, head_id
            // Trailer does NOT have engine_number
            $rules['chassis_number'] = ['nullable', 'string', 'max:50'];
            $rules['number_of_axles'] = ['nullable', 'integer', 'min:2', 'max:10'];
            $rules['max_load'] = ['nullable', 'numeric', 'min:0', 'max:999999.99'];
            $rules['length'] = ['nullable', 'numeric', 'min:0', 'max:9999.99'];
            $rules['head_id'] = [
                'nullable',
                'integer',
                'exists:vehicles,id',
                function ($attribute, $value, $fail) {
                    if ($value) {
                        $head = Vehicle::find($value);
                        if (! $head || $head->part_type !== PartType::Head->value) {
                            $fail(trans('validation.vehicle_head_must_be_head_type'));
                        }
                        // Check if head belongs to same driver
                        if ($head && $head->driver_id !== (int) $this->input('driver_id')) {
                            $fail(trans('validation.vehicle_head_must_same_driver'));
                        }
                    }
                },
            ];
            $rules['engine_number'] = ['prohibited']; // Trailers cannot have engine_number
            $rules['photos.license_front'] = ['nullable', 'file', 'image', 'max:10240'];
            $rules['photos.license_back'] = ['nullable', 'file', 'image', 'max:10240'];
        }

        return $rules;
    }

    /**
     * Get validation rules for head + trailer (new format).
     * Vehicle-level fields (driver_id, color, make, vehicle_type_id) are at root level.
     */
    protected function getHeadTrailerRules(): array
    {
        // Vehicle-level fields (apply to entire vehicle, not just head or trailer)
        $vehicleLevelRules = [
            'driver_id' => ['nullable', 'integer', 'exists:drivers,id'],
            'color' => ['nullable', 'string', 'max:50'],
            'make' => ['nullable', 'string', 'max:100'],
            'vehicle_type_id' => ['nullable', 'integer', Rule::exists('vehicle_types', 'id')->where('status', 'active')],
        ];

        $headBaseRules = [
            'head' => ['nullable', 'array'],
            // Prohibit vehicle-level fields in head (they should be at root level)
            'head.driver_id' => ['prohibited'],
            'head.color' => ['prohibited'],
            'head.make' => ['prohibited'],
            'head.vehicle_type_id' => ['prohibited'],
            // Head-specific fields
            'head.model' => ['nullable', 'string', 'max:100'],
            'head.year' => ['nullable', 'integer', 'min:1900', 'max:'.(date('Y') + 1)],
            'head.license_plate' => [
                'nullable',
                'string',
                'max:20',
                'unique:vehicles,license_plate',
                function ($attribute, $value, $fail) {
                    $trailerLicensePlate = $this->input('trailer.license_plate');
                    if ($value && $trailerLicensePlate && $value === $trailerLicensePlate) {
                        $fail(trans('validation.vehicle_head_trailer_license_plate_different'));
                    }
                },
            ],
            'head.vin' => ['nullable', 'string', 'size:17', 'unique:vehicles,vin'],
            'head.chassis_number' => ['nullable', 'string', 'max:50'],
            'head.engine_number' => ['nullable', 'string', 'max:50'],
            'head.fuel_type' => ['nullable', 'string', 'max:50'],
            'head.transmission' => ['nullable', 'string', 'in:automatic,manual,cvt'],
            'head.doors' => ['nullable', 'integer', 'min:2', 'max:10'],
            'head.seats' => ['nullable', 'integer', 'min:1', 'max:50'],
            'head.number_of_axles' => ['nullable', 'integer', 'min:2', 'max:10'],
            'head.max_load' => ['nullable', 'numeric', 'min:0', 'max:999999.99'],
            'head.length' => ['nullable', 'numeric', 'min:0', 'max:9999.99'],
            'head.is_primary' => ['nullable', 'boolean'],
            'head.status' => ['nullable', 'string', 'in:'.implode(',', array_column(Status::cases(), 'value'))],
            'head.verification_status' => ['nullable', 'string', 'in:'.implode(',', array_column(VerificationStatus::cases(), 'value'))],
            'head.registration_number' => ['nullable', 'string', 'max:50'],
            'head.registration_expiry' => ['nullable', 'date', 'after:today'],
            'head.registration_state' => ['nullable', 'string', 'max:50'],
            'head.insurance_provider' => ['nullable', 'string', 'max:100'],
            'head.insurance_policy_number' => ['nullable', 'string', 'max:50'],
            'head.insurance_expiry' => ['nullable', 'date', 'after:today'],
            'head.inspection_date' => ['nullable', 'date'],
            'head.inspection_expiry' => ['nullable', 'date', 'after:today'],
            'head.inspection_certificate' => ['nullable', 'string', 'max:255'],
            'head.mileage' => ['nullable', 'integer', 'min:0'],
            'head.condition_rating' => ['nullable', 'numeric', 'min:0', 'max:5'],
            'head.last_maintenance_date' => ['nullable', 'date'],
            'head.next_maintenance_due' => ['nullable', 'date', 'after:today'],
            'head.photos' => ['nullable', 'array'],
            'head.photos.license_front' => ['nullable', 'file', 'image', 'max:10240'],
            'head.photos.license_back' => ['nullable', 'file', 'image', 'max:10240'],
            'head.photos.four_sides' => ['nullable', 'array'],
            'head.photos.four_sides.*' => ['nullable', 'file', 'image', 'max:10240'],
            'head.features' => ['nullable', 'array'],
            'head.notes' => ['nullable', 'string'],
        ];

        $trailerBaseRules = [
            'trailer' => ['nullable', 'array'],
            // Prohibit vehicle-level fields in trailer (they should be at root level)
            'trailer.driver_id' => ['prohibited'],
            'trailer.color' => ['prohibited'],
            'trailer.make' => ['prohibited'],
            'trailer.vehicle_type_id' => ['prohibited'],
            // Trailer-specific fields
            'trailer.model' => ['nullable', 'string', 'max:100'],
            'trailer.year' => ['nullable', 'integer', 'min:1900', 'max:'.(date('Y') + 1)],
            'trailer.license_plate' => [
                'nullable',
                'string',
                'max:20',
                'unique:vehicles,license_plate',
                function ($attribute, $value, $fail) {
                    $headLicensePlate = $this->input('head.license_plate');
                    if ($value && $headLicensePlate && $value === $headLicensePlate) {
                        $fail(trans('validation.vehicle_head_trailer_license_plate_different'));
                    }
                },
            ],
            'trailer.vin' => ['nullable', 'string', 'size:17', 'unique:vehicles,vin'],
            'trailer.chassis_number' => ['nullable', 'string', 'max:50'],
            'trailer.fuel_type' => ['nullable', 'string', 'max:50'],
            'trailer.transmission' => ['nullable', 'string', 'in:automatic,manual,cvt'],
            'trailer.doors' => ['nullable', 'integer', 'min:2', 'max:10'],
            'trailer.seats' => ['nullable', 'integer', 'min:1', 'max:50'],
            'trailer.number_of_axles' => ['nullable', 'integer', 'min:2', 'max:10'],
            'trailer.max_load' => ['nullable', 'numeric', 'min:0', 'max:999999.99'],
            'trailer.length' => ['nullable', 'numeric', 'min:0', 'max:9999.99'],
            'trailer.is_primary' => ['nullable', 'boolean'],
            'trailer.status' => ['nullable', 'string', 'in:'.implode(',', array_column(Status::cases(), 'value'))],
            'trailer.verification_status' => ['nullable', 'string', 'in:'.implode(',', array_column(VerificationStatus::cases(), 'value'))],
            'trailer.registration_number' => ['nullable', 'string', 'max:50'],
            'trailer.registration_expiry' => ['nullable', 'date', 'after:today'],
            'trailer.registration_state' => ['nullable', 'string', 'max:50'],
            'trailer.insurance_provider' => ['nullable', 'string', 'max:100'],
            'trailer.insurance_policy_number' => ['nullable', 'string', 'max:50'],
            'trailer.insurance_expiry' => ['nullable', 'date', 'after:today'],
            'trailer.inspection_date' => ['nullable', 'date'],
            'trailer.inspection_expiry' => ['nullable', 'date', 'after:today'],
            'trailer.inspection_certificate' => ['nullable', 'string', 'max:255'],
            'trailer.mileage' => ['nullable', 'integer', 'min:0'],
            'trailer.condition_rating' => ['nullable', 'numeric', 'min:0', 'max:5'],
            'trailer.last_maintenance_date' => ['nullable', 'date'],
            'trailer.next_maintenance_due' => ['nullable', 'date', 'after:today'],
            'trailer.photos' => ['nullable', 'array'],
            'trailer.photos.license_front' => ['nullable', 'file', 'image', 'max:10240'],
            'trailer.photos.license_back' => ['nullable', 'file', 'image', 'max:10240'],
            'trailer.photos.four_sides' => ['nullable', 'array'],
            'trailer.photos.four_sides.*' => ['nullable', 'file', 'image', 'max:10240'],
            'trailer.features' => ['nullable', 'array'],
            'trailer.notes' => ['nullable', 'string'],
        ];

        // Trailer cannot have engine_number
        $trailerBaseRules['trailer.engine_number'] = ['prohibited'];

        // Merge vehicle-level rules with head and trailer rules
        return array_merge($vehicleLevelRules, $headBaseRules, $trailerBaseRules);
    }

    /**
     * Prepare the data for validation.
     */
    protected function prepareForValidation(): void
    {
        // If head and trailer format, ensure part_type is not set at root level
        if ($this->has('head') && $this->has('trailer')) {
            // Remove any root-level part_type if exists
            if ($this->has('part_type')) {
                $this->offsetUnset('part_type');
            }
        } elseif (! $this->has('part_type')) {
            // Set default part_type if not provided (single vehicle format)
            $this->merge(['part_type' => PartType::Regular->value]);
        }
    }

    /**
     * Get custom validation messages.
     *
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            // Vehicle-level fields
            'driver_id.required' => trans('validation.vehicle_driver_required'),
            'driver_id.exists' => trans('validation.vehicle_driver_not_found'),
            'make.required' => trans('validation.vehicle_make_required'),
            'vehicle_type_id.required' => trans('validation.vehicle_type_required'),
            'vehicle_type_id.exists' => trans('validation.vehicle_type_not_found'),
            // Prohibited fields in head/trailer
            'head.driver_id.prohibited' => trans('validation.vehicle_driver_at_vehicle_level'),
            'head.color.prohibited' => trans('validation.vehicle_color_at_vehicle_level'),
            'head.make.prohibited' => trans('validation.vehicle_make_at_vehicle_level'),
            'head.vehicle_type_id.prohibited' => trans('validation.vehicle_type_at_vehicle_level'),
            'trailer.driver_id.prohibited' => trans('validation.vehicle_driver_at_vehicle_level'),
            'trailer.color.prohibited' => trans('validation.vehicle_color_at_vehicle_level'),
            'trailer.make.prohibited' => trans('validation.vehicle_make_at_vehicle_level'),
            'trailer.vehicle_type_id.prohibited' => trans('validation.vehicle_type_at_vehicle_level'),
            // Head and trailer specific fields
            'head.make.required' => trans('validation.vehicle_make_required'),
            'trailer.make.required' => trans('validation.vehicle_make_required'),
            'model.required' => trans('validation.vehicle_model_required'),
            'head.model.required' => trans('validation.vehicle_model_required'),
            'trailer.model.required' => trans('validation.vehicle_model_required'),
            'year.required' => trans('validation.vehicle_year_required'),
            'head.year.required' => trans('validation.vehicle_year_required'),
            'trailer.year.required' => trans('validation.vehicle_year_required'),
            'license_plate.required' => trans('validation.vehicle_license_plate_required'),
            'license_plate.unique' => trans('validation.vehicle_license_plate_unique'),
            'head.license_plate.required' => trans('validation.vehicle_license_plate_required'),
            'head.license_plate.unique' => trans('validation.vehicle_license_plate_unique'),
            'trailer.license_plate.required' => trans('validation.vehicle_license_plate_required'),
            'trailer.license_plate.unique' => trans('validation.vehicle_license_plate_unique'),
            'vin.unique' => trans('validation.vehicle_vin_unique'),
            'vin.size' => trans('validation.vehicle_vin_size'),
            'head.vin.unique' => trans('validation.vehicle_vin_unique'),
            'head.vin.size' => trans('validation.vehicle_vin_size'),
            'trailer.vin.unique' => trans('validation.vehicle_vin_unique'),
            'trailer.vin.size' => trans('validation.vehicle_vin_size'),
        ];
    }
}
